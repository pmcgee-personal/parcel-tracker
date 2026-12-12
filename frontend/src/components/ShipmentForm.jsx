import { useState } from "react";
import PropTypes from "prop-types";
import { RefreshIcon } from "./icons";
import {
  sanitizeTrackingNumber,
  sanitizeCarrier,
  sanitizeTextField,
} from "../utils/sanitize";

export default function ShipmentForm({
  loading,
  onRefresh,
  onAddShipment,
  onAdded,
}) {
  const [tracking, setTracking] = useState("");
  const [carrier, setCarrier] = useState("");
  const [direction, setDirection] = useState("Inbound");
  const [serviceLevel, setServiceLevel] = useState("");
  const [source, setSource] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionMessage, setActionMessage] = useState({ type: "", text: "" });

  const validateForm = () => {
    // Sanitize inputs first
    const sanitizedTracking = sanitizeTrackingNumber(tracking);
    const sanitizedCarrier = sanitizeCarrier(carrier);

    if (!sanitizedTracking) {
      return { valid: false, error: "Tracking number is required" };
    }

    if (sanitizedTracking.length < 3) {
      return {
        valid: false,
        error: "Tracking number must be at least 3 characters",
      };
    }

    if (!sanitizedCarrier) {
      return { valid: false, error: "Carrier selection is required" };
    }

    const sanitizedServiceLevel = sanitizeTextField(serviceLevel, 100);
    if (sanitizedServiceLevel.length > 100) {
      return { valid: false, error: "Service level is too long" };
    }

    const sanitizedSource = sanitizeTextField(source, 100);
    if (sanitizedSource.length > 100) {
      return { valid: false, error: "Source is too long" };
    }

    return { valid: true };
  };

  const isFormValid = validateForm().valid;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validation = validateForm();
    if (!validation.valid) {
      setActionMessage({ type: "error", text: validation.error });
      return;
    }

    setIsSubmitting(true);
    setActionMessage({ type: "", text: "" });

    try {
      // Sanitize all inputs before sending to API
      const sanitizedTracking = sanitizeTrackingNumber(tracking);
      const sanitizedCarrier = sanitizeCarrier(carrier);
      const sanitizedServiceLevel = sanitizeTextField(serviceLevel, 100);
      const sanitizedSource = sanitizeTextField(source, 100);

      await onAddShipment({
        trackingNumber: sanitizedTracking,
        carrier: sanitizedCarrier,
        direction,
        serviceLevel: sanitizedServiceLevel,
        source: sanitizedSource,
      });

      setActionMessage({
        type: "success",
        text: `Successfully added ${sanitizedTracking}`,
      });

      setTracking("");
      setCarrier("");
      setDirection("Inbound");
      setServiceLevel("");
      setSource("");
      await onAdded();
      setTimeout(() => setActionMessage({ type: "", text: "" }), 3000);
    } catch (err) {
      setActionMessage({ type: "error", text: err.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-slate-800/40 p-5 rounded-xl border border-slate-700 mb-8 shadow-lg backdrop-blur-sm">
      <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-end">
        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 flex-1"
        >
          <input
            type="text"
            placeholder="Tracking Number"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
            required
            aria-label="Tracking number (required)"
            aria-required="true"
            className="bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
          />
          <select
            value={carrier}
            onChange={(e) => setCarrier(e.target.value)}
            required
            aria-label="Carrier selection (required)"
            aria-required="true"
            className="bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
          >
            <option value="" disabled>
              Select Carrier
            </option>
            <option value="fedex">FedEx</option>
            <option value="ups">UPS</option>
            <option value="stamps_com">USPS</option>
          </select>
          <input
            type="text"
            placeholder="Service Level"
            value={serviceLevel}
            onChange={(e) => setServiceLevel(e.target.value)}
            aria-label="Service level (optional)"
            className="bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
          />
          <input
            type="text"
            placeholder="Source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            aria-label="Source (optional)"
            className="bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
          />
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value)}
            aria-label="Shipment direction"
            className="bg-slate-900 border border-slate-600 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
          >
            <option value="Inbound">Inbound</option>
            <option value="Outbound">Outbound</option>
          </select>
          <button
            type="submit"
            disabled={isSubmitting || !isFormValid}
            aria-label="Add tracking number"
            className="sm:col-span-2 lg:col-auto bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-lg text-sm font-semibold transition-colors shadow-md whitespace-nowrap"
          >
            {isSubmitting ? "Adding..." : "Add Shipment"}
          </button>
        </form>

        <button
          onClick={() => onRefresh()}
          disabled={loading}
          className="w-full lg:w-auto flex items-center justify-center gap-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-slate-200 px-4 py-2 rounded-lg text-sm font-semibold transition-colors border border-slate-600"
          aria-label="Refresh shipment list"
        >
          <RefreshIcon animated={loading} />
          Refresh Table
        </button>
      </div>

      {actionMessage.text && (
        <div
          className={`mt-4 text-sm px-4 py-2 rounded-md ${
            actionMessage.type === "error"
              ? "bg-rose-900/30 text-rose-400 border border-rose-800"
              : "bg-emerald-900/30 text-emerald-400 border border-emerald-800"
          }`}
        >
          {actionMessage.text}
        </div>
      )}
    </div>
  );
}

ShipmentForm.propTypes = {
  loading: PropTypes.bool.isRequired,
  onRefresh: PropTypes.func.isRequired,
  // Called with the sanitised shipment; must throw on failure.
  onAddShipment: PropTypes.func.isRequired,
  // Called after a successful add (e.g. to reload the list).
  onAdded: PropTypes.func.isRequired,
};
