import * as React from "react";

/**
 * TrayTrack cloche + leaf emblem matching the dark-emerald smart kitchen brand.
 */
export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  const gradId = React.useId();
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4ADE80" />
          <stop offset="100%" stopColor="#16A34A" />
        </linearGradient>
      </defs>
      {/* Cloche handle */}
      <circle cx="20" cy="8.5" r="2.2" fill={`url(#${gradId})`} />
      {/* Cloche dome */}
      <path
        d="M8.5 23.5C8.5 16.873 13.649 11.5 20 11.5C26.351 11.5 31.5 16.873 31.5 23.5"
        stroke={`url(#${gradId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      {/* Platter base */}
      <rect x="6" y="25.5" width="28" height="3.2" rx="1.6" fill={`url(#${gradId})`} />
      {/* Eco leaf accent */}
      <path
        d="M27.5 17.5C31.5 17.5 34.5 14.5 35 10.5C31 10.5 27.5 13 27.5 17.5Z"
        fill="#2ECC71"
        stroke="#091510"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M26.5 19.5C28.5 17 31 14.5 33.5 12"
        stroke="#091510"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
