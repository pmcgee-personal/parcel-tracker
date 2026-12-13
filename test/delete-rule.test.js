const test = require("node:test");
const assert = require("node:assert/strict");

const {
  canDeleteShipment,
  DELETABLE_STATUSES,
} = require("../src/lib/deleteRule");

test("Delete rule module - NY, AC and IT can be deleted", () => {
  for (const statusCode of ["NY", "AC", "IT"]) {
    assert.equal(canDeleteShipment({ statusCode }), true, statusCode);
  }
});

test("Delete rule module - every other status cannot be deleted", () => {
  for (const statusCode of ["DE", "OFD", "EX", "UN", "AT", "ny", ""]) {
    assert.equal(canDeleteShipment({ statusCode }), false, statusCode);
  }
});

test("Delete rule module - a missing status or missing shipment cannot be deleted", () => {
  assert.equal(canDeleteShipment({}), false);
  assert.equal(canDeleteShipment({ statusCode: undefined }), false);
  assert.equal(canDeleteShipment(undefined), false);
  assert.equal(canDeleteShipment(null), false);
});

test("Delete rule module - the set of deletable statuses is exactly NY, AC, IT", () => {
  assert.deepEqual([...DELETABLE_STATUSES].sort(), ["AC", "IT", "NY"]);
});
