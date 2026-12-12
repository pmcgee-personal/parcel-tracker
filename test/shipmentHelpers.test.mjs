import test from "node:test";
import assert from "node:assert/strict";
import { getEstimateDrift } from "../frontend/src/utils/shipmentHelpers.js";

// Dates are built in LOCAL time at noon so the tests pass in any timezone
// (getEstimateDrift compares local calendar days).
const dec = (d) => new Date(2026, 11, d, 12).toISOString();
const BEFORE_ALL = new Date(2026, 11, 8, 9); // Dec 8: nothing is overdue yet

test("9 -> 11 -> 9 keeps Dec 9 as the original and reports 'changed'", () => {
  const drift = getEstimateDrift(
    {
      estimatedDeliveryDate: dec(9),
      estimatedDeliveryHistory: [{ date: dec(9) }, { date: dec(11) }],
    },
    BEFORE_ALL,
  );
  assert.equal(drift.tone, "changed");
  assert.equal(drift.reschedules, 2);
  assert.equal(new Date(drift.originalDate).getDate(), 9);
  assert.equal(drift.isOverdue, false);
});

test("estimate pulled in from Dec 11 to Dec 9 is 'early'", () => {
  const drift = getEstimateDrift(
    {
      estimatedDeliveryDate: dec(9),
      estimatedDeliveryHistory: [{ date: dec(11) }],
    },
    BEFORE_ALL,
  );
  assert.equal(drift.tone, "early");
  assert.equal(drift.reschedules, 1);
  assert.equal(new Date(drift.originalDate).getDate(), 11);
});

test("estimate pushed from Dec 9 to Dec 11 is 'delayed'", () => {
  const drift = getEstimateDrift(
    {
      estimatedDeliveryDate: dec(11),
      estimatedDeliveryHistory: [{ date: dec(9) }],
    },
    BEFORE_ALL,
  );
  assert.equal(drift.tone, "delayed");
  assert.equal(drift.reschedules, 1);
  assert.equal(new Date(drift.originalDate).getDate(), 9);
});
