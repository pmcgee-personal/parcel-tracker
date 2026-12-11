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
  iconColor,
  titleColor,
  driftText,
  IconSVG,
  ariaLabel,
  body,
  footer,
  pulse = false,
}) => {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="relative flex items-center gap-1.5">
      <span className="text-white font-medium">{formattedDate}</span>
      <button
        onClick={() => setShowTooltip((v) => !v)}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        className={`${iconColor} ${pulse ? "animate-pulse" : ""} transition-colors cursor-pointer hover:opacity-80 p-1 rounded`}
        aria-label={ariaLabel}
        aria-expanded={showTooltip}
      >
        {IconSVG}
      </button>
      {showTooltip && (
        <div className="absolute top-6 left-1/2 -translate-x-1/2 flex flex-col w-56 p-3 bg-slate-950 text-xs text-slate-200 rounded-lg shadow-xl border border-slate-700/80 z-50 whitespace-normal break-words">
          <button
            onClick={() => setShowTooltip(false)}
            className="absolute top-1 right-1 text-slate-500 hover:text-slate-300 text-lg leading-none"
            aria-label="Close"
          >
            ×
          </button>
          <p className={`font-bold ${titleColor} mb-1 flex items-center gap-1`}>
            {driftText}
          </p>
          <p className="text-slate-300 leading-relaxed">{body}</p>
          {footer && (
            <>
              <div className="border-t border-slate-800 my-1.5"></div>
              <p className="text-[10px] text-slate-500">{footer}</p>
            </>
          )}
          <div className="absolute bottom-full left-1/2 -translate-x-1/2 w-0 h-0 border-l-[6px] border-r-[6px] border-b-[6px] border-transparent border-b-slate-950"></div>
        </div>
      )}
    </div>
  );
};

DriftBadge.propTypes = {
  formattedDate: PropTypes.string.isRequired,
  iconColor: PropTypes.string.isRequired,
  titleColor: PropTypes.string.isRequired,
  driftText: PropTypes.string.isRequired,
  IconSVG: PropTypes.node.isRequired,
  ariaLabel: PropTypes.string.isRequired,
  body: PropTypes.node.isRequired,
  footer: PropTypes.node,
  pulse: PropTypes.bool,
};

const ROSE = {
  iconColor: "text-rose-400 hover:text-rose-300",
  titleColor: "text-rose-400",
};
const EMERALD = {
  iconColor: "text-emerald-400 hover:text-emerald-300",
  titleColor: "text-emerald-400",
};
const AMBER = {
  iconColor: "text-amber-400 hover:text-amber-300",
  titleColor: "text-amber-400",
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
    ...ROSE,
    driftText: "Delivery Delayed",
    Icon: ArrowDownIcon,
    pulse: true,
  },
  early: {
    ...EMERALD,
    driftText: "Arriving Early",
    Icon: ArrowUpIcon,
    pulse: true,
  },
  changed: {
    ...AMBER,
    driftText: "Date Changed",
    Icon: AlertCircleIcon,
    pulse: true,
  },
  passed: {
    ...AMBER,
    driftText: "Estimate Passed",
    Icon: AlertCircleIcon,
    pulse: true,
  },
};

export const EstimatedDeliveryWithHistory = ({ shipment }) => {
  const drift = getEstimateDrift(shipment);
  if (!drift) {
    return <span className="text-slate-500">—</span>;
  }

  const formattedCurrentDate = formatDay(shipment.estimatedDeliveryDate);
  const presentation = ESTIMATE_TONES[drift.tone];
  if (!presentation) {
    return <span className="text-slate-300">{formattedCurrentDate}</span>;
  }

  const { iconColor, titleColor, driftText, Icon, pulse } = presentation;
  const formattedOriginalDate = formatDay(drift.originalDate);

  // Never rescheduled, just overdue: nothing to compare against.
  const body =
    drift.reschedules === 0 ? (
      "Estimated delivery date has passed with no new update."
    ) : (
      <>
        Originally scheduled for{" "}
        <strong className="text-white">{formattedOriginalDate}</strong>.
        {drift.isOverdue &&
          ` The current estimate (${formattedCurrentDate}) has passed with no delivery scan.`}
      </>
    );

  return (
    <DriftBadge
      formattedDate={formattedCurrentDate}
      iconColor={iconColor}
      titleColor={titleColor}
      driftText={driftText}
      IconSVG={<Icon />}
      ariaLabel={`${driftText}: originally ${formattedOriginalDate}`}
      body={body}
      footer={trailFooter(drift)}
      pulse={pulse}
    />
  );
};

export const DeliveredOnWithDrift = ({ shipment }) => {
  const drift = getDeliveredDrift(shipment);
  if (!drift) {
    return <span className="text-slate-500">—</span>;
  }

  const formattedActualDate = formatDay(shipment.actualDeliveryDate);
  if (drift.tone === "none") {
    return <span className="text-slate-300">{formattedActualDate}</span>;
  }

  const formattedOriginalDate = formatDay(drift.originalDate);
  const { iconColor, titleColor, driftText, Icon } =
    drift.tone === "late"
      ? { ...ROSE, driftText: "Delivered Late", Icon: ArrowDownIcon }
      : { ...EMERALD, driftText: "Delivered Early", Icon: ArrowUpIcon };

  return (
    <DriftBadge
      formattedDate={formattedActualDate}
      iconColor={iconColor}
      titleColor={titleColor}
      driftText={driftText}
      IconSVG={<Icon />}
      ariaLabel={`${driftText}: originally ${formattedOriginalDate}`}
      body={
        <>
          Originally expected on{" "}
          <strong className="text-white">{formattedOriginalDate}</strong>.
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
