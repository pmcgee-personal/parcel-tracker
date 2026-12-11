const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPushNotification } = require("../src/lib/notifications");

const base = { source: "Modern Toss", trackingNumber: "LT327089000GB" };
const KINDS = ["delivered", "outForDelivery", "exception"];

test("inbound and outbound produce clearly different notifications for every kind", () => {
  for (const kind of KINDS) {
    const inbound = buildPushNotification({
      ...base,
      kind,
      direction: "Inbound",
    });
    const outbound = buildPushNotification({
      ...base,
      kind,
      direction: "Outbound",
    });
    assert.notEqual(inbound.title, outbound.title);
    assert.notEqual(inbound.message, outbound.message);
    assert.notEqual(inbound.tags, outbound.tags);
    assert.ok(inbound.message.startsWith("📥 INBOUND"));
    assert.ok(outbound.message.startsWith("📤 OUTBOUND"));
    assert.ok(inbound.tags.startsWith("inbox_tray,"));
    assert.ok(outbound.tags.startsWith("outbox_tray,"));
  }
});

test("outbound wording says the recipient, inbound says you", () => {
  const out = buildPushNotification({
    ...base,
    kind: "delivered",
    direction: "Outbound",
  });
  const inn = buildPushNotification({
    ...base,
    kind: "delivered",
    direction: "Inbound",
  });
  assert.match(out.message, /delivered to the recipient/);
  assert.match(inn.message, /has arrived/);
});

test("message includes source and tracking number; source is optional", () => {
  const withSource = buildPushNotification({
    ...base,
    kind: "delivered",
    direction: "Inbound",
  });
  assert.match(withSource.message, /Modern Toss package LT327089000GB/);
  const noSource = buildPushNotification({
    kind: "delivered",
    direction: "Inbound",
    trackingNumber: "ABC123",
  });
  assert.match(noSource.message, /Your package ABC123/);
});

test("exceptions are high priority, others default", () => {
  assert.equal(
    buildPushNotification({ ...base, kind: "exception", direction: "Inbound" })
      .priority,
    "high",
  );
  assert.equal(
    buildPushNotification({ ...base, kind: "delivered", direction: "Outbound" })
      .priority,
    "default",
  );
});

test("missing or unknown direction falls back to neutral wording with no direction emoji", () => {
  for (const direction of [null, undefined, "", "Sideways"]) {
    const n = buildPushNotification({
      ...base,
      kind: "outForDelivery",
      direction,
    });
    assert.ok(!/📥|📤|INBOUND|OUTBOUND/.test(n.message));
    assert.equal(n.tags, "truck");
  }
});

test("header values (title, priority, tags) are Latin-1 safe (regression: emoji in a header crashes fetch)", () => {
  for (const kind of KINDS) {
    for (const direction of ["Inbound", "Outbound", null]) {
      const n = buildPushNotification({ ...base, kind, direction });
      for (const [name, value] of Object.entries({
        title: n.title,
        priority: n.priority,
        tags: n.tags,
      })) {
        for (const ch of String(value)) {
          assert.ok(
            ch.charCodeAt(0) <= 255,
            `${name} has non-Latin-1 char ${JSON.stringify(ch)}`,
          );
        }
      }
    }
  }
});
