import * as React from "react";

export function BrandLogo({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="36" height="36" rx="9" fill="#0F3D2E" />
      {/* Serving tray outline */}
      <path
        d="M7 22.5H29C29 24.433 27.433 26 25.5 26H10.5C8.567 26 7 24.433 7 22.5Z"
        fill="#10B981"
      />
      {/* Leaf / analytics curve rising from tray */}
      <path
        d="M11 20C11 14.477 15.477 10 21 10C22.8 10 24.5 10.5 25.8 11.3C24.3 15.8 20.1 19 15.2 19.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="14" r="2" fill="#34D399" />
    </svg>
  );
}
