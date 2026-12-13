import { useState } from "react";
import ShipmentForm from "./components/ShipmentForm";
import ShipmentCard from "./components/ShipmentCard";
import { getStatusDot, getLabelGeneratedDate } from "./utils/shipmentHelpers";
import useShipments from "./hooks/useShipments";

export default function App() {
  const {
    shipments,
    loading,
    error,
    page,
    totalPages,
    fetchShipments,
    addShipment,
    deleteShipment,
  } = useShipments();

  // Expandable Dropdowns
  const [expandedShipments, setExpandedShipments] = useState(new Set());

  // Delete confirmation state
  const [deleteConfirmation, setDeleteConfirmation] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const toggleRow = (trackingNumber) => {
    const newExpanded = new Set(expandedShipments);
    if (newExpanded.has(trackingNumber)) {
      newExpanded.delete(trackingNumber);
    } else {
      newExpanded.add(trackingNumber);
    }
    setExpandedShipments(newExpanded);
  };

  const handleDeleteConfirm = async () => {
    if (!deleteConfirmation) return;

    setIsDeleting(true);

    try {
      await deleteShipment(deleteConfirmation.trackingNumber, () => {
        alert("Shipment deleted successfully");
        setDeleteConfirmation(null);
      });
    } catch (err) {
      alert(`Error deleting shipment: ${err.message}`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteRequest = (shipment) => {
    setDeleteConfirmation(shipment);
  };

  return (
    <div className="min-h-screen bg-page text-fg py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="max-w-7xl mx-auto">
        <header className="mb-10 text-center">
          <h1 className="text-4xl font-extrabold tracking-tight text-fg sm:text-5xl">
            Where Is My Order?
          </h1>
          <p className="mt-3 text-lg text-fg-2">
            Real-time inbound and outbound shipments
          </p>
        </header>

        {/* Control Panel */}
        <ShipmentForm
          loading={loading}
          onRefresh={() => fetchShipments(page)}
          onAddShipment={addShipment}
          // New shipment is the newest, so it lands on page 1.
          onAdded={() => fetchShipments(1)}
        />

        {/* Load/Error/Empty States */}
        {loading && shipments.length === 0 && (
          <div className="flex justify-center items-center py-20">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
          </div>
        )}

        {error && (
          <div className="bg-card border border-line p-4 rounded-lg mb-8">
            <p className="text-sm text-negative">{error}</p>
          </div>
        )}

        {!loading && !error && shipments.length === 0 && (
          <div className="text-center py-20 bg-card rounded-xl border border-line">
            <p className="text-lg text-fg-2">No tracked shipments found.</p>
            <p className="text-sm text-fg-3 mt-1">
              Use the form above to register your first package.
            </p>
          </div>
        )}

        {/* Main Table */}
        {!error && shipments.length > 0 && !loading && (
          <>
            <div className="bg-card rounded-xl border border-line overflow-hidden relative">
              <div className="overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                <table className="min-w-full divide-y divide-line text-sm sm:text-base">
                  <thead className="bg-deep/50">
                    <tr>
                      <th
                        scope="col"
                        className="w-12 px-4 py-4 text-center"
                      ></th>
                      <th
                        scope="col"
                        className="px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Carrier & Tracking
                      </th>
                      <th
                        scope="col"
                        className="hidden sm:table-cell px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Direction
                      </th>
                      <th
                        scope="col"
                        className="px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Status
                      </th>
                      <th
                        scope="col"
                        className="px-3 sm:px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Est. Delivery
                      </th>
                      <th
                        scope="col"
                        className="hidden lg:table-cell px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Label Gen.
                      </th>
                      <th
                        scope="col"
                        className="hidden md:table-cell px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Shipped On
                      </th>
                      <th
                        scope="col"
                        className="hidden md:table-cell px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Delivered On
                      </th>
                      <th
                        scope="col"
                        className="hidden lg:table-cell px-6 py-4 text-left text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Last Activity
                      </th>
                      <th
                        scope="col"
                        className="px-3 sm:px-6 py-4 text-center text-xs font-semibold text-fg-3 uppercase tracking-wider"
                      >
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-transparent">
                    {shipments.map((shipment) => (
                      <ShipmentCard
                        key={shipment.trackingNumber}
                        shipment={shipment}
                        isExpanded={expandedShipments.has(
                          shipment.trackingNumber,
                        )}
                        onToggleExpand={toggleRow}
                        onDelete={handleDeleteRequest}
                        getStatusDot={getStatusDot}
                        getLabelGeneratedDate={getLabelGeneratedDate}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination Controls */}
            <div className="mt-6 flex items-center justify-center gap-4">
              <button
                onClick={() => fetchShipments(page - 1)}
                disabled={loading || page <= 1}
                className="px-5 py-2 bg-raised hover:bg-raised-hover disabled:opacity-50 disabled:cursor-not-allowed text-fg-2 rounded-full text-sm font-semibold transition-colors border border-line"
              >
                Previous
              </button>
              <span className="text-sm text-fg-2 tabular-nums">
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => fetchShipments(page + 1)}
                disabled={loading || page >= totalPages}
                className="px-5 py-2 bg-raised hover:bg-raised-hover disabled:opacity-50 disabled:cursor-not-allowed text-fg-2 rounded-full text-sm font-semibold transition-colors border border-line"
              >
                Next
              </button>
            </div>
          </>
        )}

        {/* Delete Confirmation Modal */}
        {deleteConfirmation && (
          <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
            <div className="bg-raised border border-line rounded-lg max-w-md w-full p-6">
              <h2 className="text-xl font-bold text-fg mb-4">
                Delete Shipment?
              </h2>
              <p className="text-fg-2 mb-6">
                Are you sure you want to delete shipment{" "}
                <span className="font-semibold text-fg">
                  {deleteConfirmation.trackingNumber}
                </span>
                ? This action cannot be undone.
              </p>
              <div className="space-y-2 mb-6 text-sm text-fg-2">
                <p>
                  <span className="font-medium text-fg-3">Carrier:</span>{" "}
                  {deleteConfirmation.carrier}
                </p>
                <p>
                  <span className="font-medium text-fg-3">Direction:</span>{" "}
                  {deleteConfirmation.direction}
                </p>
                <p>
                  <span className="font-medium text-fg-3">Status:</span>{" "}
                  {deleteConfirmation.statusDescription}
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeleteConfirmation(null)}
                  disabled={isDeleting}
                  className="flex-1 px-4 py-2 bg-raised hover:bg-raised-hover disabled:bg-raised disabled:opacity-50 text-fg border border-line rounded-md font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  disabled={isDeleting}
                  className="flex-1 px-4 py-2 bg-negative hover:bg-negative/90 disabled:bg-negative disabled:opacity-50 text-page rounded-md font-medium transition-colors"
                >
                  {isDeleting ? "Deleting..." : "Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
