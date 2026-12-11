const test = require("node:test");
const assert = require("node:assert/strict");
const { LIST_EVENT_FIELDS } = require("../src/lib/events");

// Fields the frontend reads (EventTimeline.jsx and getLabelGeneratedDate).
const FIELDS_THE_UI_NEEDS = [
  "occurredAt",
  "carrierOccurredAt",
  "description",
  "cityLocality",
  "stateProvince",
  "countryCode",
];

// Stored on every event but never shown; must not be sent to the browser.
const SENSITIVE_FIELDS = [
  "postalCode",
  "signer",
  "latitude",
  "longitude",
  "companyName",
];

test("list response includes every event field the dashboard reads", () => {
  for (const field of FIELDS_THE_UI_NEEDS) {
    assert.ok(LIST_EVENT_FIELDS.includes(field), `missing ${field}`);
  }
});

test("list response excludes sensitive event fields", () => {
  for (const field of SENSITIVE_FIELDS) {
    assert.ok(
      !LIST_EVENT_FIELDS.includes(field),
      `${field} must not be returned`,
    );
  }
});
