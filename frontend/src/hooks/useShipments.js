import { useCallback, useEffect, useState } from "react";

const PAGE_SIZE = 10;

// Owns everything that talks to the shipments API: the list (with newest-first
// pagination), adding a shipment and deleting one. It holds no UI concerns
// (no dialogs, alerts or form state), so App decides how to present results.
export default function useShipments() {
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Page 1 is always the newest page.
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const API_URL = import.meta.env.VITE_API_BASE_URL;
  const API_KEY = import.meta.env.VITE_API_KEY;

  const fetchShipments = useCallback(
    async (targetPage = 1) => {
      try {
        setLoading(true);
        const url = new URL(API_URL);
        url.searchParams.set("page", String(targetPage));
        url.searchParams.set("pageSize", String(PAGE_SIZE));

        const response = await fetch(url.toString(), {
          headers: { "x-api-key": API_KEY },
        });
        if (!response.ok) {
          throw new Error(`API error: ${response.statusText}`);
        }

        const responseData = await response.json();
        const shipmentList = responseData.shipments || [];
        const pagination = responseData.pagination || null;

        setShipments(shipmentList);
        setPage(pagination?.page || targetPage);
        setTotalPages(pagination?.totalPages || 1);
        setError(null);
      } catch (err) {
        console.error("Failed to fetch shipments:", err);
        setError("Could not load shipments. Please check your API deployment.");
      } finally {
        setLoading(false);
      }
    },
    [API_URL, API_KEY],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchShipments(1);
  }, [fetchShipments]);

  // Sends a new shipment to the API. Throws on failure so the caller can show
  // the error.
  const addShipment = async (shipment) => {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": API_KEY },
      body: JSON.stringify(shipment),
    });

    if (!response.ok) throw new Error("Failed to add tracking number");
  };

  // Deletes a shipment, then reloads the list. Throws on failure.
  // onDeleted runs after the API confirms the delete and before the reload.
  const deleteShipment = async (trackingNumber, onDeleted) => {
    const response = await fetch(`${API_URL}/${trackingNumber}`, {
      method: "DELETE",
      headers: { "x-api-key": API_KEY },
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || "Failed to delete shipment");
    }

    onDeleted();
    // If that was the only shipment on this page, step back a page.
    const nextPage = shipments.length === 1 && page > 1 ? page - 1 : page;
    await fetchShipments(nextPage);
  };

  return {
    shipments,
    loading,
    error,
    page,
    totalPages,
    fetchShipments,
    addShipment,
    deleteShipment,
  };
}
