import * as React from "react";

export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  const gradId = React.useId();
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E1B4B" />
          <stop offset="100%" stopColor="#312E81" />
        </linearGradient>
      </defs>
      <rect width="36" height="36" rx="9" fill={`url(#${gradId})`} />
      {/* Cloche top knob */}
      <circle cx="18" cy="9.5" r="1.75" fill="#38BDF8" />
      {/* Geometric serving dome / cloche */}
      <path
        d="M9 22C9 16.477 13.029 12 18 12C22.971 12 27 16.477 27 22"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Electric cyan platter bar */}
      <rect x="6.5" y="23.5" width="23" height="3.2" rx="1.6" fill="#0EA5E9" />
      {/* AI sparkle / pulse inside dome */}
      <path
        d="M18 15L19.1 17.4L21.5 18.5L19.1 19.6L18 22L16.9 19.6L14.5 18.5L16.9 17.4L18 15Z"
        fill="#38BDF8"
      />
    </svg>
  );
}
