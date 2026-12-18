import React from 'react';

interface VesperMarkProps {
  size?: number;
  spinning?: boolean;
  mode?: 'idle' | 'thinking' | 'streaming';
  boxed?: boolean;
  className?: string;
}

export const VesperMark: React.FC<VesperMarkProps> = ({
  size = 24,
  spinning = false,
  mode,
  boxed = false,
  className = '',
}) => {
  const effectiveMode = mode ?? (spinning ? 'streaming' : 'idle');
  const rays = Array.from({ length: 10 }, (_, i) => i * 36);
  const stroke = boxed ? '#FAF9F5' : 'var(--accent)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      shapeRendering="geometricPrecision"
      xmlns="http://www.w3.org/2000/svg"
      className={`${effectiveMode === 'streaming' ? 'animate-spin' : ''} ${className}`}
      style={effectiveMode === 'streaming' ? { animationDuration: '4s' } : undefined}
    >
      {boxed && (
        <>
          <defs>
            <linearGradient id="vesperMarkBox" x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E48463" />
              <stop offset="100%" stopColor="#C86342" />
            </linearGradient>
          </defs>
          <rect x="1" y="1" width="30" height="30" rx="7.5" fill="url(#vesperMarkBox)" />
          <rect
            x="1.5"
            y="1.5"
            width="29"
            height="29"
            rx="7"
            stroke="#FFFFFF"
            strokeOpacity="0.16"
            strokeWidth="1"
          />
        </>
      )}

      {effectiveMode === 'thinking' && !boxed && (
        <circle
          cx="16"
          cy="16"
          r="13"
          fill="var(--accent)"
          className="vesper-thinking-halo"
        />
      )}

      <g transform="translate(16 16)">
        <g className={effectiveMode === 'thinking' ? 'vesper-thinking-group' : undefined}>
          {rays.map((deg, idx) => (
            <g key={deg} transform={`rotate(${deg})`}>
              <line
                x1="0"
                y1="-3.3"
                x2="0"
                y2={boxed ? '-10.6' : '-12.4'}
                stroke={stroke}
                strokeWidth="2.15"
                strokeLinecap="round"
                className={effectiveMode === 'thinking' ? 'vesper-thinking-ray' : undefined}
                style={
                  effectiveMode === 'thinking'
                    ? { animationDelay: `${idx * 115}ms` }
                    : undefined
                }
              />
            </g>
          ))}
          <circle cx="0" cy="0" r={effectiveMode === 'thinking' ? '2.8' : '2.45'} fill={stroke} />
        </g>
      </g>
    </svg>
  );
};
