import React from 'react';

interface HeliumLogoProps {
  className?: string;
  animated?: boolean;
}

/**
 * Transparent-background Helium "H" ribbon mark sized edge-to-edge
 * for in-app chrome (title bar, tabs, splash, welcome, watermark).
 * The dark squircle raster image is kept exclusively for the desktop/favicon icon.
 */
export const HeliumLogo: React.FC<HeliumLogoProps> = ({ className = 'w-5 h-5', animated = false }) => {
  const gradId = React.useId().replace(/:/g, '');
  return (
    <svg
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${className}${animated ? ' animate-helium-logo-settle' : ''}`}
      aria-label="Helium logo"
    >
      <defs>
        <linearGradient id={gradId} x1="12%" y1="20%" x2="88%" y2="80%">
          <stop offset="0%" stopColor="#3DA9FF" />
          <stop offset="48%" stopColor="#8EC7F5" />
          <stop offset="100%" stopColor="#C4CBD2" />
        </linearGradient>
      </defs>
      {/* Left upper pillar */}
      <path
        d="M15 16 C15 9.9 19.9 5 26 5 C32.1 5 37 9.9 37 16 V44 C28 48.2 20.5 53.5 15 60 V16 Z"
        fill={`url(#${gradId})`}
        className={animated ? 'animate-helium-part-left' : undefined}
      />
      {/* Right lower pillar */}
      <path
        d="M63 56 C72 51.8 79.5 46.5 85 40 V84 C85 90.1 80.1 95 74 95 C67.9 95 63 90.1 63 84 V56 Z"
        fill={`url(#${gradId})`}
        className={animated ? 'animate-helium-part-right' : undefined}
      />
      {/* Sweeping continuous ribbon joining left bottom to right top */}
      <path
        d="M15 84 C15 90.1 19.9 95 26 95 C32.1 95 37 90.1 37 84 V71.5 C37 64.5 41.2 59.8 48.5 56.5 L57.5 52.3 C74.5 44.5 85 35.8 85 21 V16 C85 9.9 80.1 5 74 5 C67.9 5 63 9.9 63 16 V24.5 C63 31.5 58.8 36.2 51.5 39.5 L42.5 43.7 C25.5 51.5 15 60.2 15 75 V84 Z"
        fill={`url(#${gradId})`}
        className={animated ? 'animate-helium-part-ribbon' : undefined}
      />
    </svg>
  );
};
