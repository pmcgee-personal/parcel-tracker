import { useState } from "react";
import PropTypes from "prop-types";

export default function EventTimeline({ events }) {
  const [sortAsc, setSortAsc] = useState(false);
  return (
    <div className="border border-line rounded-xl overflow-hidden bg-page">
      <div className="bg-card px-5 py-3 border-b border-line flex justify-between items-center">
        <h4 className="text-sm font-medium text-fg-2">
          Tracking events & timeline
        </h4>
        <span className="text-xs text-fg-3 font-medium">
          Total events: {events.length}
        </span>
      </div>
      {events.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-line text-sm">
            <thead className="bg-deep/60">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-medium text-fg-3">
                  <button
                    onClick={() => setSortAsc(!sortAsc)}
                    className="flex items-center gap-2 hover:text-fg transition-colors"
                    title={sortAsc ? "Sort newest first" : "Sort oldest first"}
                  >
                    Occurred at
                    <span className="text-[10px] ml-1">
                      {sortAsc ? "↑ Oldest" : "↓ Newest"}
                    </span>
                  </button>
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-fg-3">
                  Description
                </th>
                <th className="px-5 py-3 text-left text-xs font-medium text-fg-3">
                  Location
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-transparent">
              {/* occurredAt is always present; carrierOccurredAt is legitimately
                nullable and must not be used as a sort key, or a null value
                collapses to the Unix epoch. */}
              {[...events]
                .sort((a, b) =>
                  sortAsc
                    ? new Date(a.occurredAt) - new Date(b.occurredAt)
                    : new Date(b.occurredAt) - new Date(a.occurredAt),
                )
                .map((event, index) => {
                  const location =
                    [event.cityLocality, event.stateProvince]
                      .filter(Boolean)
                      .join(", ") ||
                    event.countryCode ||
                    "";
                  return (
                    <tr
                      key={index}
                      className="hover:bg-raised/40 transition-colors"
                    >
                      <td className="px-5 py-3 whitespace-nowrap text-fg-2 font-mono tabular-nums text-xs">
                        {event.carrierOccurredAt || event.occurredAt
                          ? new Date(
                              event.carrierOccurredAt || event.occurredAt,
                            ).toLocaleString()
                          : "—"}
                      </td>
                      <td className="px-5 py-3 text-fg font-medium text-xs">
                        {event.description}
                      </td>
                      <td className="px-5 py-3 text-fg-2 text-xs">
                        {location || "In transit"}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-6 text-center text-sm text-fg-3">
          No events recorded yet.
        </div>
      )}
    </div>
  );
}

EventTimeline.propTypes = {
  events: PropTypes.arrayOf(
    PropTypes.shape({
      occurredAt: PropTypes.string.isRequired,
      carrierOccurredAt: PropTypes.string,
      description: PropTypes.string,
      cityLocality: PropTypes.string,
      stateProvince: PropTypes.string,
      countryCode: PropTypes.string,
    }),
  ).isRequired,
};
