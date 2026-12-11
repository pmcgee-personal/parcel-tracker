export const getStatusStyle = (code) => {
  switch (code) {
    case "IT": // In Transit
    case "AC": // Accepted
      return "bg-cyan-900/40 text-cyan-400 border border-cyan-800/60";
    case "OFD": // Out for Delivery
      return "bg-amber-900/40 text-amber-400 border border-amber-800/60";
    case "DE": // Delivered
      return "bg-emerald-900/40 text-emerald-400 border border-emerald-800/60";
    case "EX": // Exception
      return "bg-rose-900/40 text-rose-400 border border-rose-800/60";
    default: // Unknown, Not Yet in System, etc.
      return "bg-slate-800 text-slate-300 border border-slate-700";
  }
};

const localDay = (date) => new Date(date).setHours(0, 0, 0, 0);

// The ordered trail of calendar days the carrier has promised, oldest first,
// ending with the current estimate (if any). Consecutive entries that fall on
// the same local day are collapsed, so format flips of the same date never
// count as a reschedule.
//
// The first entry is the ORIGINAL estimate. It must be kept even when it
// equals the current estimate: a carrier that goes Dec 9 -> Dec 11 -> Dec 9
// has a trail of [Dec 9, Dec 11, Dec 9], and its original is Dec 9. (The old
// logic dropped every history entry matching the current date, which threw
// the true original away and reported Dec 11 as "originally scheduled".)
export const getEstimateTrail = (history, currentDate) => {
  const dates = [...(history || []).map((h) => h.date), currentDate].filter(
    Boolean,
  );
  const trail = [];
  for (const date of dates) {
    const day = localDay(date);
    if (Number.isNaN(day)) continue;
    if (trail.length && trail[trail.length - 1].day === day) continue;
    trail.push({ date, day });
  }
  return trail;
};

// Classify drift of an in-flight estimate against the ORIGINAL estimate.
// Returns null when there is no estimate. tone is one of:
//   "delayed" (red)   - later than the original, or past the original date
//   "early"   (green) - current estimate is earlier than the original
//   "changed" (amber) - rescheduled, but net no change
//   "passed"  (amber) - current estimate has passed with no delivery scan,
//                       but we are still inside the original promised date
//   "none"            - never rescheduled, not overdue
export const getEstimateDrift = (shipment, now = new Date()) => {
  const current = shipment.estimatedDeliveryDate;
  if (!current) return null;

  const trail = getEstimateTrail(shipment.estimatedDeliveryHistory, current);
  if (trail.length === 0) return null;

  const originalDay = trail[0].day;
  const currentDay = localDay(current);
  const today = localDay(now);
  const reschedules = trail.length - 1;
  const isOverdue = !shipment.actualDeliveryDate && currentDay < today;

  let tone = "none";
  if (isOverdue) {
    // Red only when we are past the original promise too. An estimate that
    // was pulled in earlier and then missed, while still inside the original
    // window, is not "delayed" against the original.
    tone = today > originalDay ? "delayed" : "passed";
  } else if (currentDay > originalDay) {
    tone = "delayed";
  } else if (currentDay < originalDay) {
    tone = "early";
  } else if (reschedules > 0) {
    tone = "changed";
  }

  return {
    tone,
    isOverdue,
    reschedules,
    trail,
    originalDate: trail[0].date,
  };
};

// Classify a delivered shipment against the original estimate.
// tone is "late", "early", or "none" (on time / nothing to compare).
export const getDeliveredDrift = (shipment) => {
  if (!shipment.actualDeliveryDate) return null;
  const trail = getEstimateTrail(
    shipment.estimatedDeliveryHistory,
    shipment.estimatedDeliveryDate,
  );
  if (trail.length === 0) return { tone: "none", trail, reschedules: 0 };

  const actualDay = localDay(shipment.actualDeliveryDate);
  const originalDay = trail[0].day;
  let tone = "none";
  if (actualDay > originalDay) tone = "late";
  else if (actualDay < originalDay) tone = "early";

  return {
    tone,
    trail,
    reschedules: trail.length - 1,
    originalDate: trail[0].date,
  };
};

export const getLabelGeneratedDate = (shipment) => {
  const events = shipment.events || [];

  const labelEvent = events.find((event) => {
    const desc = (event.description || "").toLowerCase();
    return (
      desc.includes("label created") ||
      desc.includes("shipping label created") ||
      desc.includes("shipper created a label") ||
      desc.includes("label has been created") ||
      desc.includes("billing information received")
    );
  });

  if (!labelEvent || !labelEvent.carrierOccurredAt) {
    return null;
  }

  return new Date(labelEvent.carrierOccurredAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};
