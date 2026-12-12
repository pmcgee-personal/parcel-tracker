// Wording for push notifications sent from the webhook handler.
//
// Inbound (packages coming TO you) and outbound (packages you sent to someone
// else) must be instantly distinguishable on a lock screen, so direction drives
// the emoji, the Title, the ntfy tag emoji, and the body wording.
//
// ntfy header values (Title/Priority/Tags) must stay ASCII/Latin-1: undici's
// fetch throws on anything above code point 255 before the request is sent.
// Emoji therefore live in the message body (UTF-8 safe) and in ntfy *tag
// shortcodes* (plain-ASCII names that ntfy turns into emoji itself).

const DIRECTIONS = {
  inbound: { label: "Inbound", emoji: "📥", tag: "inbox_tray" },
  outbound: { label: "Outbound", emoji: "📤", tag: "outbox_tray" },
};

// Per-direction wording. `pkg` is e.g. "Modern Toss package LT327089000GB".
const WORDING = {
  inbound: {
    delivered: (pkg) => `Your ${pkg} has arrived.`,
    outForDelivery: (pkg) => `Your ${pkg} is out for delivery to you today!`,
    exception: (pkg) => `Your ${pkg} hit an exception.`,
  },
  outbound: {
    delivered: (pkg) => `Your ${pkg} was delivered to the recipient.`,
    outForDelivery: (pkg) =>
      `Your ${pkg} is out for delivery to the recipient today.`,
    exception: (pkg) =>
      `Your ${pkg} hit an exception on its way to the recipient.`,
  },
};

const KINDS = {
  delivered: {
    title: "Delivered",
    tag: "white_check_mark",
    priority: "default",
  },
  outForDelivery: {
    title: "Out for Delivery",
    tag: "truck",
    priority: "default",
  },
  exception: { title: "Exception", tag: "warning", priority: "high" },
};

// kind: "delivered" | "outForDelivery" | "exception"
// direction: "Inbound" | "Outbound" | null (older shipments may have none)
function buildPushNotification({ kind, direction, source, trackingNumber }) {
  const k = KINDS[kind];
  const dir = DIRECTIONS[String(direction || "").toLowerCase()];

  const pkg = [source, "package", trackingNumber].filter(Boolean).join(" ");

  // Unknown direction: neutral wording, no direction emoji.
  if (!dir) {
    return {
      title: k.title,
      message: `Your ${pkg}: ${k.title.toLowerCase()}.`,
      priority: k.priority,
      tags: k.tag,
    };
  }

  const key = dir.label.toLowerCase();
  return {
    title: `${dir.label} ${k.title}`,
    message: `${dir.emoji} ${dir.label.toUpperCase()} - ${WORDING[key][kind](pkg)}`,
    priority: k.priority,
    tags: `${dir.tag},${k.tag}`,
  };
}

// --- Operational pushes (not tied to a shipment event or direction) ---------
//
// Emoji are written as \u escapes so an editor can't mangle the code points.
// Headers stay Latin-1 (see above); the emoji lives only in the message body.

// Title/Priority/Tags for the stale-shipment push.
const STALE_PUSH_HEADERS = Object.freeze({
  title: "No Events",
  priority: "default",
  tags: "hourglass",
});

// trackingNumbers: array of tracking numbers with no recent events.
function buildStaleNotification(trackingNumbers) {
  return {
    ...STALE_PUSH_HEADERS,
    message: `\u23F3 No events for ${trackingNumbers.length} shipment(s): ${trackingNumbers.join(", ")}`,
  };
}

// Sent when a shipment was deleted locally but ShipEngine could not be told
// to stop sending webhooks for it.
function buildWebhookStopFailureNotification(trackingNumber) {
  return {
    title: "Parcel Tracker Alert",
    priority: "high",
    tags: "warning",
    message: `\u26A0\uFE0F Parcel Tracker: Failed to stop tracking webhooks for ${trackingNumber}. The shipment was deleted locally, but carrier webhooks may still send updates.`,
  };
}

module.exports = {
  buildPushNotification,
  STALE_PUSH_HEADERS,
  buildStaleNotification,
  buildWebhookStopFailureNotification,
};
