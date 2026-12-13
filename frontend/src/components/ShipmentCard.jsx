import React from "react";
import PropTypes from "prop-types";
import { timeSince } from "../utils/timeUtils";
import {
  EstimatedDeliveryWithHistory,
  DeliveredOnWithDrift,
} from "../DriftIndicator";
import EventTimeline from "./EventTimeline";
import { getCarrierName } from "../utils/shipmentHelpers";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  HomeIcon,
  TruckIcon,
} from "./icons";

// The URL comes from the carrier via the API; only ever link http(s) so a
// malformed or malicious value (e.g. javascript:) can't become a clickable href.
const getSafeTrackingUrl = (url) => {
  if (!url) return null;
  try {
    const { protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? url : null;
  } catch {
    return null;
  }
};

export default function ShipmentCard({
  shipment,
  isExpanded,
  onToggleExpand,
  onDelete,
  getStatusDot,
  getLabelGeneratedDate,
}) {
  const trackingUrl = getSafeTrackingUrl(shipment.trackingUrl);

  return (
    <React.Fragment>
      <tr
        className={`hover:bg-raised/40 transition-colors ${
          isExpanded ? "bg-raised/60" : ""
        }`}
      >
        {/* Expand Toggle */}
        <td className="px-4 py-4 whitespace-nowrap text-center text-sm font-medium">
          <button
            onClick={() => onToggleExpand(shipment.trackingNumber)}
            className="text-fg-3 hover:text-fg transition-colors rounded"
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? "Collapse shipment details"
                : "Expand shipment details"
            }
          >
            {isExpanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
          </button>
        </td>

        {/* Tracking Info */}
        <td className="px-3 sm:px-4 py-4 whitespace-nowrap">
          <div>
            <div className="font-mono tabular-nums text-xs sm:text-sm font-medium text-fg break-all sm:break-normal">
              {trackingUrl ? (
                <a
                  href={trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-fg hover:text-accent underline decoration-fg/25 hover:decoration-accent underline-offset-2 transition-colors"
                  aria-label={`Track ${shipment.trackingNumber} on the carrier site (opens in a new tab)`}
                >
                  {shipment.trackingNumber}
                </a>
              ) : (
                shipment.trackingNumber
              )}
            </div>
            <div className="text-xs text-fg-3 mt-0.5">
              {getCarrierName(shipment.carrier)}{" "}
              {shipment.serviceLevel && (
                <span className="text-fg-3">· {shipment.serviceLevel}</span>
              )}
            </div>
          </div>
        </td>

        {/* Direction */}
        <td className="hidden sm:table-cell px-4 py-4 whitespace-nowrap">
          <span
            className="inline-flex items-center gap-x-2 py-1 text-xs font-medium text-fg-2"
            aria-label={`Shipment direction: ${shipment.direction}`}
          >
            {shipment.direction === "Inbound" ? (
              <HomeIcon className="h-4 w-4 text-fg-3" />
            ) : (
              <TruckIcon className="h-4 w-4 text-fg-3" />
            )}
            {shipment.direction}
          </span>
        </td>

        {/* Status */}
        <td className="px-3 sm:px-4 py-4 whitespace-nowrap">
          <span
            className="inline-flex items-center gap-2 py-1 text-xs font-medium text-fg"
            aria-label={`Status: ${shipment.statusDescription}`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${getStatusDot(shipment.statusCode)}`}
            />
            {shipment.statusDescription}
          </span>
        </td>

        {/* Est Delivery (Mobile + Desktop, With Drift Component) */}
        <td className="px-3 sm:px-4 py-4 whitespace-nowrap text-sm tabular-nums text-fg-2">
          <EstimatedDeliveryWithHistory shipment={shipment} />
        </td>

        {/* Label Gen. */}
        <td className="hidden xl:table-cell px-4 py-4 whitespace-nowrap text-sm tabular-nums text-fg-2">
          {getLabelGeneratedDate(shipment) || "—"}
        </td>

        {/* Shipped On */}
        <td className="hidden md:table-cell px-4 py-4 whitespace-nowrap text-sm tabular-nums text-fg-2">
          {shipment.shipDate
            ? new Date(shipment.shipDate).toLocaleDateString(undefined, {
                month: "short",
                day: "numeric",
              })
            : "—"}
        </td>

        {/* Delivered On (With Drift Component) */}
        <td className="hidden md:table-cell px-4 py-4 whitespace-nowrap text-sm tabular-nums text-fg-2">
          <DeliveredOnWithDrift shipment={shipment} />
        </td>

        {/* Last Activity */}
        <td className="hidden xl:table-cell px-4 py-4 whitespace-nowrap text-sm text-fg-3">
          {shipment.lastEventTimestamp
            ? timeSince(shipment.lastEventTimestamp)
            : "No events recorded"}
        </td>

        {/* Delete Button */}
        <td className="px-3 sm:px-4 py-4 whitespace-nowrap text-center">
          {/* canDelete comes from the API. If it is missing, hide Delete. */}
          {shipment.canDelete === true ? (
            <button
              onClick={() => onDelete(shipment)}
              className="text-negative hover:text-negative/80 transition-colors rounded text-sm font-medium"
              aria-label={`Delete shipment ${shipment.trackingNumber}`}
            >
              Delete
            </button>
          ) : (
            <span className="text-fg-3/60 text-sm">—</span>
          )}
        </td>
      </tr>

      {/* Expanded History Row */}
      {isExpanded && (
        <tr className="bg-deep/60 border-t border-b border-line">
          <td colSpan={10} className="px-4 py-5">
            {/* Stays at the left edge and no wider than the visible card, so the
                timeline is fully on screen even when the table scrolls sideways. */}
            <div className="sticky left-0 w-[min(calc(100vw-6rem),76rem)]">
              <EventTimeline events={shipment.events || []} />
            </div>
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}

ShipmentCard.propTypes = {
  shipment: PropTypes.shape({
    trackingNumber: PropTypes.string.isRequired,
    trackingUrl: PropTypes.string,
    carrier: PropTypes.string.isRequired,
    serviceLevel: PropTypes.string,
    direction: PropTypes.oneOf(["Inbound", "Outbound"]).isRequired,
    statusCode: PropTypes.string.isRequired,
    statusDescription: PropTypes.string.isRequired,
    canDelete: PropTypes.bool,
    estimatedDeliveryDate: PropTypes.string,
    actualDeliveryDate: PropTypes.string,
    shipDate: PropTypes.string,
    lastEventTimestamp: PropTypes.string,
    events: PropTypes.arrayOf(
      PropTypes.shape({
        occurredAt: PropTypes.string.isRequired,
        carrierOccurredAt: PropTypes.string,
        description: PropTypes.string,
        cityLocality: PropTypes.string,
        stateProvince: PropTypes.string,
        countryCode: PropTypes.string,
      }),
    ),
    estimatedDeliveryHistory: PropTypes.arrayOf(
      PropTypes.shape({
        date: PropTypes.string.isRequired,
      }),
    ),
  }).isRequired,
  isExpanded: PropTypes.bool.isRequired,
  onToggleExpand: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  getStatusDot: PropTypes.func.isRequired,
  getLabelGeneratedDate: PropTypes.func.isRequired,
};
