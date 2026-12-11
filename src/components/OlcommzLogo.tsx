import React from 'react';

interface OlcommzLogoProps {
  compact?: boolean;
}

export function OlcommzLogo({ compact = false }: OlcommzLogoProps) {
  if (compact) {
    return (
      <div className="flex items-center gap-2.5 select-none">
        <svg
          width="28"
          height="24"
          viewBox="0 0 120 104"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <polygon points="60,4 16,84 44,72 60,42" fill="#D32F2F" />
          <polygon points="60,4 104,84 76,72 60,42" fill="#1976D2" />
          <polygon points="16,84 104,84 76,72 44,72" fill="#436B1E" />
          <polygon points="60,42 76,72 44,72" fill="#E0F2FE" />
          <polygon points="60,4 44,72 60,42" fill="#EF5350" opacity="0.5" />
        </svg>
        <span className="font-display text-base font-extrabold tracking-wide text-[#436B1E] whitespace-nowrap">
          OLCOMMZ
        </span>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center select-none">
      <svg
        width="64"
        height="56"
        viewBox="0 0 120 104"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Olcommz International Logo"
        className="mb-1.5"
      >
        {/* Left Crimson Red Facet */}
        <polygon points="60,6 14,88 43,72 60,40" fill="#C62828" />
        <polygon points="60,6 43,72 34,77 56,18" fill="#E53935" />
        {/* Right Royal Blue Facet */}
        <polygon points="60,6 106,88 77,72 60,40" fill="#1565C0" />
        <polygon points="60,6 77,72 86,77 64,18" fill="#1E88E5" />
        {/* Bottom Olive Green Facet */}
        <polygon points="14,88 106,88 77,72 43,72" fill="#436B1E" />
        <polygon points="28,84 92,84 77,72 43,72" fill="#558B2F" />
        {/* Center Triangular Prism Highlight */}
        <polygon points="60,40 77,72 43,72" fill="#FFFFFF" />
        <polygon points="60,40 69,72 43,72" fill="#E0F2FE" opacity="0.65" />
      </svg>
      <div
        className="font-sans text-[27px] font-bold leading-none tracking-[0.04em] text-[#436B1E]"
        style={{ fontFamily: '"DM Sans", sans-serif' }}
      >
        OLCOMMZ
      </div>
      <div className="mt-1 text-[9.5px] font-medium tracking-[0.39em] text-[#4B5563] pl-[0.39em]">
        INTERNATIONAL
      </div>
    </div>
  );
}
