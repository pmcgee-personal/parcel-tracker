// Pins the exact ntfy push (body + Title/Priority/Tags) sent by the delete
// handler (webhook-stop failure) and the staleness monitor, so moving their
// wording into src/lib/notifications.js can't change what lands on the phone.
process.env.AWS_REGION = "us-west-2";
process.env.NTFY_URL = "https://ntfy.sh/test";
process.env.SECRET_NAME = "test-secret";

const test = require("node:test");
const assert = require("node:assert/strict");

const Module = require("module");
const originalRequire = Module.prototype.require;

class GetCommand {
  constructor(params) {
    this.params = params;
  }
}
class DeleteCommand extends GetCommand {}
class QueryCommand extends GetCommand {}
class UpdateCommand extends GetCommand {}

let staleItems = [];

const mockDocClient = {
  send: async (command) => {
    if (command instanceof GetCommand && command.constructor === GetCommand) {
      return {
        Item: {
          trackingNumber: "TRK12345",
          carrier: "ups",
          statusCode: "IT",
          statusDescription: "In Transit",
        },
      };
    }
    if (command instanceof QueryCommand) return { Items: [] };
    return {};
  },
};

Module.prototype.require = function (id) {
  if (id === "@aws-sdk/lib-dynamodb") {
    return { GetCommand, DeleteCommand, QueryCommand, UpdateCommand };
  }
  if (id === "@aws-sdk/client-secrets-manager") {
    return {
      SecretsManagerClient: function () {
        return {
          send: async () => ({
            SecretString: JSON.stringify({ ShipStationApiKey: "test-key" }),
          }),
        };
      },
      GetSecretValueCommand: GetCommand,
    };
  }
  if (id === "../../lib/ddb") {
    return {
      docClient: mockDocClient,
      SHIPMENTS_TABLE: "Shipments",
      EVENTS_TABLE: "Events",
      scanAll: async () => staleItems,
    };
  }
  return originalRequire.apply(this, arguments);
};

const ntfyCalls = [];
global.fetch = async (url, options) => {
  if (String(url).startsWith("https://ntfy.sh")) {
    ntfyCalls.push({ url, options });
    return { ok: true, status: 200 };
  }
  // ShipEngine stop-tracking: a non-retryable 4xx, so no retry delay.
  return { ok: false, status: 400, clone: () => ({ text: async () => "bad" }) };
};

const { handler: deleteHandler } = require("../src/handlers/delete/index.js");
const {
  handler: stalenessHandler,
} = require("../src/handlers/monitor-staleness/index.js");

test("delete handler: webhook-stop failure push is unchanged", async () => {
  ntfyCalls.length = 0;
  const res = await deleteHandler({
    pathParameters: { trackingNumber: "TRK12345" },
  });
  assert.equal(res.statusCode, 200);
  assert.equal(ntfyCalls.length, 1);
  assert.equal(
    ntfyCalls[0].options.body,
    "\u26A0\uFE0F Parcel Tracker: Failed to stop tracking webhooks for TRK12345. The shipment was deleted locally, but carrier webhooks may still send updates.",
  );
  assert.deepEqual(ntfyCalls[0].options.headers, {
    Title: "Parcel Tracker Alert",
    Priority: "high",
    Tags: "warning",
  });
});

test("staleness monitor: stale-shipment push is unchanged", async () => {
  ntfyCalls.length = 0;
  const old = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
  staleItems = [
    {
      trackingNumber: "STALE001",
      carrier: "ups",
      statusDescription: "In Transit",
      lastEventTimestamp: old,
    },
    {
      trackingNumber: "STALE002",
      carrier: "usps",
      statusDescription: "Accepted",
      lastEventTimestamp: old,
    },
  ];
  const res = await stalenessHandler({});
  assert.equal(res.statusCode, 200);
  assert.equal(ntfyCalls.length, 1);
  assert.equal(
    ntfyCalls[0].options.body,
    "\u23F3 No events for 2 shipment(s): STALE001, STALE002",
  );
  assert.deepEqual(ntfyCalls[0].options.headers, {
    Title: "No Events",
    Priority: "default",
    Tags: "hourglass",
  });
});
