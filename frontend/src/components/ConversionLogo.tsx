import React from "react";

interface ConversionLogoProps {
  variant?: "dark" | "light";
  compact?: boolean;
}

export function ConversionLogo({
  variant = "dark",
  compact = false,
}: ConversionLogoProps) {
  const isDarkSurface = variant === "dark";

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <span
        className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] ${
          isDarkSurface ? "bg-white text-[#0E0E10]" : "bg-[#0E0E10] text-white"
        }`}
        aria-hidden="true"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M3.5 14.5L8.2 10.2L12.6 13.4L20.5 6.5"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M3.5 18.5L8.2 14.2L12.6 17.4L20.5 10.5"
            stroke="#1649FF"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {!compact && (
        <span
          className={`font-display text-[15px] font-bold tracking-[0.06em] uppercase ${
            isDarkSurface ? "text-white" : "text-[#0E0E10]"
          }`}
        >
          Conversion
        </span>
      )}
    </div>
  );
}
