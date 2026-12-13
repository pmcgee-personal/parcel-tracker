// The one place that decides whether a shipment can be deleted.
// Only shipments that have not reached delivery can be deleted:
// NY (Not Yet In System), AC (Accepted) and IT (In Transit).
// The list handler sends the result to the UI as `canDelete`, and the delete
// handler enforces the same rule on the server.

const DELETABLE_STATUSES = Object.freeze(new Set(["NY", "AC", "IT"]));

function canDeleteShipment(shipment) {
  return DELETABLE_STATUSES.has(shipment?.statusCode);
}

module.exports = {
  DELETABLE_STATUSES,
  canDeleteShipment,
};
