const {
  PutCommand,
  UpdateCommand,
  GetCommand,
} = require("@aws-sdk/lib-dynamodb");
const {
  verifyShipEngineSignature,
} = require("../../lib/verifyShipEngineSignature");
const {
  docClient,
  SHIPMENTS_TABLE,
  EVENTS_TABLE,
  queryEventIdentities,
} = require("../../lib/ddb");
const {
  mapTrackingEvent,
  dedupeIncomingEvents,
  isOutForDeliveryEvent,
} = require("../../lib/events");
const {
  getCarrierCalendarDate,
  getLocalDateString,
  parseCarrierTimestamp,
} = require("../../lib/dates");
const { withRetry } = require("../../lib/dynamodbRetry");
const { OperationTracker } = require("../../lib/operationTracker");
const { generateRequestId } = require("../../lib/http");
const { sendNtfyNotification } = require("../../lib/ntfy");
const { buildPushNotification } = require("../../lib/notifications");

// Helper function to evaluate and send push notifications
async function sendPushNotification(
  data,
  direction,
  source,
  skipOfdNotification,
) {
  const trackingNumber = data.tracking_number;
  const statusCode = data.status_code;

  // 1. Evaluate notification rules
  const isDelivered = statusCode === "DE";
  const isException = statusCode === "EX";
  const isOutForDelivery = isOutForDeliveryEvent(data);

  // Exit early if we already sent an OFD today for this package
  if (isOutForDelivery && skipOfdNotification) {
    console.log(
      `Duplicate 'Out for Delivery' notification skipped for ${trackingNumber} to prevent spam.`,
    );
    return;
  }

  // Exit early if it doesn't match our criteria
  if (!isDelivered && !isException && !isOutForDelivery) {
    return;
  }

  const kind = isDelivered
    ? "delivered"
    : isException
      ? "exception"
      : "outForDelivery";

  // Wording/emoji differ by direction so inbound vs outbound is obvious at a glance.
  const { title, message, priority, tags } = buildPushNotification({
    kind,
    direction,
    source,
    trackingNumber,
  });

  const sent = await sendNtfyNotification(process.env.NTFY_URL, message, {
    title,
    priority,
    tags,
  });
  if (sent) {
    console.log(`Successfully sent push notification for ${trackingNumber}`);
  }
}

// Step 1: verify the request genuinely came from ShipEngine, then parse and
// validate the body. Returns { errorResponse } to send straight back, or
// { data, trackingNumber } to continue. A malformed JSON body throws, so the
// handler's catch turns it into a 500 exactly as before.
async function verifyAndParseRequest(event, requestId) {
  // Verify the request genuinely came from ShipEngine before trusting any of
  // its contents. Bypass only for local testing (events/event.json has no
  // signature headers); never set WEBHOOK_VERIFY_DISABLED in a deployment.
  if (process.env.WEBHOOK_VERIFY_DISABLED === "true") {
    console.warn(`[${requestId}] WEBHOOK_VERIFY_DISABLED is set`);
  } else {
    const verification = await verifyShipEngineSignature(event);
    if (!verification.ok) {
      console.warn(
        `[${requestId}] Rejected webhook (${verification.status}): ${verification.reason}`,
      );
      return {
        errorResponse: {
          statusCode: verification.status,
          headers: {
            "Content-Type": "application/json",
            "X-Robots-Tag": "noindex, nofollow",
          },
          body: JSON.stringify({ message: "Unauthorized", requestId }),
        },
      };
    }
  }

  if (!event.body) {
    console.warn(`[${requestId}] Missing request body`);
    return {
      errorResponse: {
        statusCode: 400,
        body: JSON.stringify({ message: "Missing request body", requestId }),
      },
    };
  }

  const payload = JSON.parse(event.body);
  const data = payload.data;

  if (!data) {
    console.warn(`[${requestId}] Missing data object in request body`);
    return {
      errorResponse: {
        statusCode: 400,
        body: JSON.stringify({
          message: "Request body is missing the 'data' object",
          requestId,
        }),
      },
    };
  }

  const trackingNumber = data.tracking_number;
  if (!trackingNumber) {
    console.warn(`[${requestId}] Missing tracking_number in data`);
    return {
      errorResponse: {
        statusCode: 400,
        body: JSON.stringify({
          message: "Missing tracking_number within the 'data' object",
          requestId,
        }),
      },
    };
  }

  return { data, trackingNumber };
}

// Step 2: load the shipment's current state and compare the stored estimated
// delivery date with the incoming one. A failed fetch is recorded on the
// tracker and tolerated (the webhook still gets processed with no history).
async function loadShipmentAndDetectDateChange(
  data,
  trackingNumber,
  requestId,
  tracker,
) {
  let existingEdd = null;
  let direction = null;
  let source = null;
  let lastOfdDate = null; // To track when we last sent an OFD alert

  const getResult = await withRetry(
    new GetCommand({
      TableName: SHIPMENTS_TABLE,
      Key: { trackingNumber },
    }),
    docClient,
    null,
    {
      requestId,
      operationName: "FetchShipment",
    },
  );

  tracker.recordFetch(
    getResult.success,
    getResult.error,
    getResult.attempt,
    getResult.errorType,
    getResult.isTransient,
  );

  if (getResult.success && getResult.data?.Item) {
    existingEdd = getResult.data.Item.estimatedDeliveryDate || null;
    direction = getResult.data.Item.direction || null;
    source = getResult.data.Item.source || null;
    lastOfdDate = getResult.data.Item.lastOfdDate || null; // NEW
  } else if (!getResult.success) {
    console.warn(
      `[${requestId}] Could not retrieve existing shipment (transient=${getResult.isTransient}):`,
      getResult.errorType,
    );
  }

  const incomingEddRaw = data.estimated_delivery_date || null;
  const incomingEdd = incomingEddRaw
    ? parseCarrierTimestamp(incomingEddRaw).toISOString()
    : null;

  const existingDateString = getCarrierCalendarDate(existingEdd);
  const incomingDateString = getCarrierCalendarDate(incomingEdd);

  // A genuine change of CALENDAR date (not just a timestamp-format flip).
  const dateChanged = Boolean(
    existingDateString &&
    incomingDateString &&
    existingDateString !== incomingDateString,
  );

  return {
    existingEdd,
    direction,
    source,
    lastOfdDate,
    incomingEdd,
    existingDateString,
    incomingDateString,
    dateChanged,
  };
}

// Step 3: build the DynamoDB Update for the shipment row. Pure apart from the
// clock and a log line. Returns the command params plus whether the
// out-for-delivery push should be skipped (already sent today).
function buildShipmentUpdate({
  data,
  trackingNumber,
  incomingEdd,
  existingEdd,
  existingDateString,
  incomingDateString,
  dateChanged,
  lastOfdDate,
  isOutForDelivery,
}) {
  // Find the most recent event from the incoming webhook payload.
  // Copy before sorting so we don't mutate the original payload array.
  const latestEvent = data.events
    ? [...data.events].sort(
        (a, b) => new Date(b.occurred_at) - new Date(a.occurred_at),
      )[0]
    : undefined;

  const todayStr = getLocalDateString();
  let skipOfdNotification = false;

  // Base Update parameters
  let updateExpression =
    "SET statusCode = :sc, carrierDetailCode = :cdc, statusDetailCode = :sdc, statusDescription = :sd, carrierStatusCode = :csc, carrierStatusDescription = :csd, shipDate = :sdDate, estimatedDeliveryDate = :edd, actualDeliveryDate = :ad, exceptionDescription = :ed, updatedAt = :u, lastEventTimestamp = :let, lastStaleNotificationAt = :null";

  let expressionAttributeValues = {
    ":sc": data.status_code || "UNKNOWN",
    ":cdc": data.carrier_detail_code || null,
    ":sdc": data.status_detail_code || null,
    ":sd": data.status_description || "No description",
    ":csc": data.carrier_status_code || null,
    ":csd": data.carrier_status_description || null,
    ":sdDate": data.ship_date || null,
    ":edd": incomingEdd,
    ":ad": data.actual_delivery_date || null,
    ":ed": data.exception_description || null,
    ":u": new Date().toISOString(),
    ":let": latestEvent
      ? latestEvent.occurred_at
      : data.last_event?.occurred_at || null,
    ":null": null,
  };

  // If it is Out For Delivery, determine if we should notify, and update the DB flag if we do
  let conditionExpression = null;
  if (isOutForDelivery) {
    if (lastOfdDate === todayStr) {
      skipOfdNotification = true; // We already sent one today
    } else {
      // First time today: Update the DB atomically so we know for next time
      // Use atomic condition to prevent race condition: only update if lastOfdDate is NOT today
      updateExpression += ", lastOfdDate = :todayStr";
      expressionAttributeValues[":todayStr"] = todayStr;
      // Atomic check: only allow this update if lastOfdDate is different from today OR doesn't exist
      conditionExpression =
        "(attribute_not_exists(lastOfdDate) OR lastOfdDate <> :todayStr)";
    }
  }

  // If the CALENDAR dates differ, dynamically add the history append logic
  if (dateChanged) {
    console.log(
      `Detected EDD date change via webhook from ${existingDateString} to ${incomingDateString}. Logging history.`,
    );
    updateExpression +=
      ", estimatedDeliveryHistory = list_append(if_not_exists(estimatedDeliveryHistory, :empty_list), :new_history)";
    expressionAttributeValues[":empty_list"] = [];
    expressionAttributeValues[":new_history"] = [
      {
        date: existingEdd,
        recordedAt: new Date().toISOString(),
      },
    ];
  }

  const shipmentParams = {
    TableName: SHIPMENTS_TABLE,
    Key: { trackingNumber },
    UpdateExpression: updateExpression,
    ExpressionAttributeValues: expressionAttributeValues,
  };

  // Add atomic condition for OFD dedup if needed
  if (conditionExpression) {
    shipmentParams.ConditionExpression = conditionExpression;
  }

  return { shipmentParams, skipOfdNotification };
}

// Step 4: write the payload's events. Events already stored (recognised by
// identity) are skipped up front; the rest are written concurrently, each with
// its own conditional put and per-event tracking. Returns the counts used in
// the response.
async function writeEvents({ data, trackingNumber, requestId, tracker }) {
  const trackingEvents = data.events || [];

  // Recognise events this shipment already has before writing. The conditional
  // put below only catches an exact occurredAt collision, and the webhook and
  // GET /v1/tracking feeds disagree on that value, so the same carrier scan
  // would otherwise land twice under two different sort keys. See eventIdentity
  // in src/lib/events.js for why the comparison is on carrier_occurred_at.
  let existingEvents = [];
  try {
    existingEvents = await queryEventIdentities(trackingNumber);
  } catch (error) {
    // Non-fatal: fall through to writing everything and let the conditional put
    // catch exact-key duplicates. Worst case is the previous behaviour.
    console.warn(
      `[${requestId}] Could not load existing events for dedup: ${error.name || error.message}`,
    );
  }

  const { toWrite: validEvents, duplicates: knownDuplicatesCount } =
    dedupeIncomingEvents(trackingEvents, existingEvents);

  // Write events concurrently with per-event tracking. Each keeps its conditional put
  // so duplicates (same occurredAt) are skipped — BatchWrite can't express that condition.
  const eventWritePromises = validEvents.map((trackingEvent, index) =>
    (async () => {
      const writeResult = await withRetry(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: mapTrackingEvent(trackingNumber, trackingEvent),
          ConditionExpression: "attribute_not_exists(occurredAt)",
        }),
        docClient,
        null,
        {
          requestId,
          operationName: `WriteEvent[${index}]`,
        },
      );

      // Track the event write
      if (writeResult.errorType === "ConditionalCheckFailedException") {
        // This is an expected duplicate, log as info
        console.info(
          `[${requestId}] op=WriteEvent[${index}] error=ConditionalCheckFailedException type=expected reason=duplicate`,
        );
        tracker.recordEventWrite(
          index,
          true,
          null,
          writeResult.attempt,
          "duplicate",
          false,
        );
        return { status: "duplicate", index };
      } else if (writeResult.success) {
        tracker.recordEventWrite(
          index,
          true,
          null,
          writeResult.attempt,
          null,
          false,
        );
        return { status: "new", index };
      } else {
        // Actual write failure
        tracker.recordEventWrite(
          index,
          false,
          writeResult.error,
          writeResult.attempt,
          writeResult.errorType,
          writeResult.isTransient,
        );
        return { status: "failed", index, error: writeResult.errorType };
      }
    })(),
  );

  const results = await Promise.all(eventWritePromises);

  const newEventsCount = results.filter((r) => r.status === "new").length;
  // Duplicates now come from two places: those recognised up front by identity,
  // and those the conditional put rejected on an exact occurredAt collision.
  const duplicateEventsCount =
    results.filter((r) => r.status === "duplicate").length +
    knownDuplicatesCount;
  const failedEventsCount = results.filter((r) => r.status === "failed").length;

  return { newEventsCount, duplicateEventsCount, failedEventsCount };
}

// Step 5a: log the outcome and build the HTTP response. 500 only if there were
// permanent failures, 207 for partial success, 200 when everything succeeded.
function buildWebhookResponse({
  trackingNumber,
  requestId,
  tracker,
  newEventsCount,
  duplicateEventsCount,
  failedEventsCount,
}) {
  const trackerSummary = tracker.getSummary();
  const hasEventFailures = failedEventsCount > 0;
  const hasPermanentFailures = tracker.hadPermanentFailures();

  if (hasEventFailures) {
    console.warn(
      `[${requestId}] Partial webhook processing for ${trackingNumber}: ${newEventsCount} new, ${duplicateEventsCount} duplicates, ${failedEventsCount} failed`,
    );
  } else {
    console.log(
      `[${requestId}] Successfully processed webhook for ${trackingNumber}: ${newEventsCount} new, ${duplicateEventsCount} duplicates`,
    );
  }

  // Determine response status: 500 only if permanent failures, 207 for partial, 200 for all success
  const statusCode = hasPermanentFailures ? 500 : hasEventFailures ? 207 : 200;

  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "X-Robots-Tag": "noindex, nofollow",
    },
    body: JSON.stringify({
      message:
        statusCode === 200
          ? "Webhook processed successfully"
          : statusCode === 207
            ? "Webhook processed with partial failures"
            : "Webhook processing failed",
      shipment: trackingNumber,
      newEventsAdded: newEventsCount,
      duplicatesIgnored: duplicateEventsCount,
      failedEventWrites: failedEventsCount,
      requestId,
      operationResults: trackerSummary,
    }),
  };
}

// Step 5b: build the response for an unexpected error. Transient AWS errors
// (5xx/429) become 503 so ShipEngine retries; everything else is a 500.
function buildErrorResponse(error, requestId) {
  const errorType =
    error.code || error.name || error.constructor.name || "UnknownError";
  const isTransient =
    error.$metadata?.httpStatusCode >= 500 ||
    error.$metadata?.httpStatusCode === 429;

  console.error(
    `[${requestId}] Error handling webhook: error=${errorType} type=${isTransient ? "transient" : "permanent"} message=${error.message}`,
  );

  const statusCode = isTransient ? 503 : 500;

  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "X-Robots-Tag": "noindex, nofollow",
    },
    body: JSON.stringify({
      message:
        statusCode === 503
          ? "Service temporarily unavailable - please retry"
          : "Internal Server Error",
      requestId,
    }),
  };
}

exports.handler = async (event) => {
  const requestId = generateRequestId();
  let tracker; // Will be initialized once we have the tracking number
  // Avoid logging the full event: webhook bodies contain shipment PII
  // (signers, geolocation). Per-step logs below reference the tracking number.
  try {
    // Step 1: verify the signature and validate the request
    const request = await verifyAndParseRequest(event, requestId);
    if (request.errorResponse) return request.errorResponse;
    const { data, trackingNumber } = request;

    tracker = new OperationTracker(requestId, trackingNumber);

    // Step 2: load the existing shipment and compare estimated delivery dates
    const {
      existingEdd,
      direction,
      source,
      lastOfdDate,
      incomingEdd,
      existingDateString,
      incomingDateString,
      dateChanged,
    } = await loadShipmentAndDetectDateChange(
      data,
      trackingNumber,
      requestId,
      tracker,
    );

    const isOutForDelivery = isOutForDeliveryEvent(data);

    // Step 3: build the Update parameters
    const update = buildShipmentUpdate({
      data,
      trackingNumber,
      incomingEdd,
      existingEdd,
      existingDateString,
      incomingDateString,
      dateChanged,
      lastOfdDate,
      isOutForDelivery,
    });
    const { shipmentParams } = update;
    let skipOfdNotification = update.skipOfdNotification;

    // Apply the update (the push below only fires if it succeeds)
    console.log(
      `[${requestId}] Updating shipment details for: ${trackingNumber}`,
    );

    const updateResult = await withRetry(
      new UpdateCommand(shipmentParams),
      docClient,
      null,
      {
        requestId,
        operationName: "UpdateShipment",
      },
    );

    tracker.recordUpdate(
      updateResult.success,
      updateResult.error,
      updateResult.attempt,
      updateResult.errorType,
      updateResult.isTransient,
    );

    if (!updateResult.success) {
      // If the OFD condition fails (duplicate from concurrent request), that's ok
      // We still process events and skip the notification
      if (
        updateResult.errorType === "ConditionalCheckFailedException" &&
        isOutForDelivery
      ) {
        console.info(
          `[${requestId}] op=UpdateShipment error=ConditionalCheckFailedException type=expected reason=ofd_dedup_race`,
        );
        skipOfdNotification = true;
        // Re-throw to skip further processing since this is a duplicate
        throw new Error(
          `Duplicate OFD notification for ${trackingNumber} (already processed today)`,
        );
      }
      // For other errors, log and re-throw
      console.error(
        `[${requestId}] op=UpdateShipment error=${updateResult.errorType} type=${updateResult.isTransient ? "transient" : "permanent"} attempt=${updateResult.attempt}`,
      );
      throw (
        updateResult.error ||
        new Error(`Update failed: ${updateResult.errorType}`)
      );
    }

    // ==============================================================
    // TRIGGER NOTIFICATION AFTER SUCCESSFUL SHIPMENT UPDATE
    // ==============================================================
    await sendPushNotification(data, direction, source, skipOfdNotification);

    // Step 4: write the events
    const { newEventsCount, duplicateEventsCount, failedEventsCount } =
      await writeEvents({ data, trackingNumber, requestId, tracker });

    // Step 5: build the response
    return buildWebhookResponse({
      trackingNumber,
      requestId,
      tracker,
      newEventsCount,
      duplicateEventsCount,
      failedEventsCount,
    });
  } catch (error) {
    return buildErrorResponse(error, requestId);
  }
};
