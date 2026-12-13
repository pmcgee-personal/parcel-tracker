// One set of outline icons: 24px grid, 1.5 stroke, drawn in currentColor so
// each icon takes the colour of the text around it. Default size is 16px.

const Icon = ({ className, children }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.5}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const ChevronDownIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
);

export const ChevronRightIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
);

export const HomeIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <path d="M4 11 12 4l8 7" />
    <path d="M6 9.5V19a1 1 0 0 0 1 1h3v-5h4v5h3a1 1 0 0 0 1-1V9.5" />
  </Icon>
);

export const TruckIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <path d="M3 6.5h11V16H3z" />
    <path d="M14 9.5h4l3 3.5V16h-7" />
    <circle cx="7" cy="17.5" r="1.75" />
    <circle cx="17" cy="17.5" r="1.75" />
  </Icon>
);

export const RefreshIcon = ({ className = "h-4 w-4", animated = false }) => (
  <Icon className={`${className} ${animated ? "animate-spin" : ""}`}>
    <path d="M20 11a8 8 0 0 0-14.5-4.4L4 8" />
    <path d="M4 4v4h4" />
    <path d="M4 13a8 8 0 0 0 14.5 4.4L20 16" />
    <path d="M20 20v-4h-4" />
  </Icon>
);

export const ArrowDownIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v8" />
    <path d="m8.5 12.5 3.5 3.5 3.5-3.5" />
  </Icon>
);

export const ArrowUpIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 16V8" />
    <path d="m8.5 11.5 3.5-3.5 3.5 3.5" />
  </Icon>
);

export const AlertCircleIcon = ({ className = "h-4 w-4" }) => (
  <Icon className={className}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 8v4.5" />
    <path d="M12 16h.01" />
  </Icon>
);
