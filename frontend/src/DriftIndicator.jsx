import { useState } from "react";
import PropTypes from "prop-types";
import {
  AlertCircleIcon,
  ArrowDownIcon,
  ArrowUpIcon,
} from "./components/icons";
import { getEstimateDrift, getDeliveredDrift } from "./utils/shipmentHelpers";

// Shared pill + hover/click tooltip used by every drift indicator below.
// Owns its own open/closed state so callers just describe what to show.
const DriftBadge = ({
  formattedDate,
  originalDate,
  iconColor,
  titleColor,
  driftText,
  IconSVG,
  ariaLabel,
  body,
  footer,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="relative">
      <div className="flex items-center gap-2">
        <span className="text-fg font-medium tabular-nums">
          {formattedDate}
        </span>
        <button
          onClick={() => setShowTooltip((v) => !v)}
          onMouseEnter={() => setShowTooltip(true)}
          onMouseLeave={() => setShowTooltip(false)}
          className={`${iconColor} transition-colors cursor-pointer hover:opacity-80 p-1 rounded`}
          aria-label={ariaLabel}
          aria-expanded={showTooltip}
        >
          {IconSVG}
        </button>
      </div>
      {originalDate && (
        <div className="text-xs text-fg-3 tabular-nums">was {originalDate}</div>
      )}
      {showTooltip && (
        <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 flex flex-col w-56 p-3 bg-deep text-xs text-fg-2 rounded-lg border border-line z-50 whitespace-normal break-words">
          <button
            onClick={() => setShowTooltip(false)}
            className="absolute top-1 right-1 text-fg-3 hover:text-fg text-lg leading-none"
            aria-label="Close"
          >
            ×
          </button>
          <p
            className={`font-medium ${titleColor} mb-1 flex items-center gap-1`}
          >
            {driftText}
          </p>
          <p className="text-fg-2 leading-relaxed">{body}</p>
          {footer && (
            <>
              <div className="border-t border-line my-2"></div>
              <p className="text-[10px] text-fg-3">{footer}</p>
            </>
          )}
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-b-[6px] border-transparent border-b-deep"></div>
        </div>
      )}
    </div>
  );
};

DriftBadge.propTypes = {
  formattedDate: PropTypes.string.isRequired,
  originalDate: PropTypes.string,
  iconColor: PropTypes.string.isRequired,
  titleColor: PropTypes.string.isRequired,
  driftText: PropTypes.string.isRequired,
  IconSVG: PropTypes.node.isRequired,
  ariaLabel: PropTypes.string.isRequired,
  body: PropTypes.node.isRequired,
  footer: PropTypes.node,
};

const NEGATIVE = {
  iconColor: "text-negative hover:text-negative/80",
  titleColor: "text-negative",
};
const POSITIVE = {
  iconColor: "text-positive hover:text-positive/80",
  titleColor: "text-positive",
};
const ATTENTION = {
  iconColor: "text-accent hover:text-accent-hover",
  titleColor: "text-accent",
};

const formatDay = (date) =>
  new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

const trailFooter = (drift) =>
  drift.reschedules > 0
    ? `Rescheduled ${drift.reschedules} time${drift.reschedules > 1 ? "s" : ""} by carrier: ${drift.trail
        .map((t) => formatDay(t.date))
        .join(" → ")}.`
    : null;

// tone -> presentation for the in-flight estimate.
const ESTIMATE_TONES = {
  delayed: {
    ...NEGATIVE,
    driftText: "Delivery delayed",
    Icon: ArrowDownIcon,
  },
  early: {
    ...POSITIVE,
    driftText: "Arriving early",
    Icon: ArrowUpIcon,
  },
  changed: {
    ...ATTENTION,
    driftText: "Date changed",
    Icon: AlertCircleIcon,
  },
  passed: {
    ...ATTENTION,
    driftText: "Estimate passed",
    Icon: AlertCircleIcon,
  },
};

export const EstimatedDeliveryWithHistory = ({ shipment }) => {
  const drift = getEstimateDrift(shipment);
  if (!drift) {
    return <span className="text-fg-3">—</span>;
  }

  const formattedCurrentDate = formatDay(shipment.estimatedDeliveryDate);
  const presentation = ESTIMATE_TONES[drift.tone];
  if (!presentation) {
    return <span className="text-fg-2">{formattedCurrentDate}</span>;
  }

  const { iconColor, titleColor, driftText, Icon } = presentation;
  const formattedOriginalDate = formatDay(drift.originalDate);

  // Never rescheduled, just overdue: nothing to compare against.
  const body =
    drift.reschedules === 0 ? (
      "Estimated delivery date has passed with no new update."
    ) : (
      <>
        Originally scheduled for{" "}
        <strong className="text-fg font-medium">{formattedOriginalDate}</strong>
        .
        {drift.isOverdue &&
          ` The current estimate (${formattedCurrentDate}) has passed with no delivery scan.`}
      </>
    );

  return (
    <DriftBadge
      formattedDate={formattedCurrentDate}
      originalDate={
        formattedOriginalDate !== formattedCurrentDate
          ? formattedOriginalDate
          : undefined
      }
      iconColor={iconColor}
      titleColor={titleColor}
      driftText={driftText}
      IconSVG={<Icon />}
      ariaLabel={`${driftText}: originally ${formattedOriginalDate}`}
      body={body}
      footer={trailFooter(drift)}
    />
  );
};

export const DeliveredOnWithDrift = ({ shipment }) => {
  const drift = getDeliveredDrift(shipment);
  if (!drift) {
    return <span className="text-fg-3">—</span>;
  }

  const formattedActualDate = formatDay(shipment.actualDeliveryDate);
  if (drift.tone === "none") {
    return <span className="text-fg-2">{formattedActualDate}</span>;
  }

  const formattedOriginalDate = formatDay(drift.originalDate);
  const { iconColor, titleColor, driftText, Icon } =
    drift.tone === "late"
      ? { ...NEGATIVE, driftText: "Delivered late", Icon: ArrowDownIcon }
      : { ...POSITIVE, driftText: "Delivered early", Icon: ArrowUpIcon };

  return (
    <DriftBadge
      formattedDate={formattedActualDate}
      originalDate={
        formattedOriginalDate !== formattedActualDate
          ? formattedOriginalDate
          : undefined
      }
      iconColor={iconColor}
      titleColor={titleColor}
      driftText={driftText}
      IconSVG={<Icon />}
      ariaLabel={`${driftText}: originally ${formattedOriginalDate}`}
      body={
        <>
          Originally expected on{" "}
          <strong className="text-fg font-medium">
            {formattedOriginalDate}
          </strong>
          .
        </>
      }
      footer={trailFooter(drift)}
    />
  );
};

EstimatedDeliveryWithHistory.propTypes = {
  shipment: PropTypes.shape({
    estimatedDeliveryDate: PropTypes.string,
    actualDeliveryDate: PropTypes.string,
    estimatedDeliveryHistory: PropTypes.arrayOf(
      PropTypes.shape({
        date: PropTypes.string.isRequired,
      }),
    ),
  }).isRequired,
};

DeliveredOnWithDrift.propTypes = {
  shipment: PropTypes.shape({
    actualDeliveryDate: PropTypes.string,
    estimatedDeliveryDate: PropTypes.string,
    estimatedDeliveryHistory: PropTypes.arrayOf(
      PropTypes.shape({
        date: PropTypes.string.isRequired,
      }),
    ),
  }).isRequired,
};
