import React, { useId } from 'react';

interface VesperMarkProps {
  size?: number;
  spinning?: boolean;
  mode?: 'idle' | 'thinking' | 'streaming';
  boxed?: boolean;
  className?: string;
}

const MARK_OUTER =
  'M 294 98 C 430 155, 588 228, 602 288 C 618 355, 480 455, 336 565 C 318 580, 290 655, 238 800 L 798 792 C 848 792, 868 808, 855 828 C 840 852, 795 876, 755 894 L 193 855 L 294 98 Z';
const MARK_INNER =
  'M 335 162 C 440 205, 520 250, 527 290 C 535 335, 445 415, 295 520 C 288 525, 282 522, 283 513 L 335 162 Z';

const FULL_BARS = [
  [160, 22],
  [212, 24],
  [266, 24],
  [320, 25],
  [375, 25],
  [430, 26],
  [486, 26],
];
const COMPACT_BARS = [
  [178, 44],
  [286, 46],
  [398, 48],
];

export const VesperMark: React.FC<VesperMarkProps> = ({
  size = 24,
  spinning = false,
  mode,
  boxed = false,
  className = '',
}) => {
  const effectiveMode = mode ?? (spinning ? 'streaming' : 'idle');
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const maskId = `vesperMarkMask-${uid}`;
  const clipId = `vesperMarkClip-${uid}`;
  const gradId = `vesperMarkBox-${uid}`;

  const bars = size < 30 ? COMPACT_BARS : FULL_BARS;
  const scale = boxed ? 18 / 796 : 26 / 796;
  const markColor = boxed ? '#FAFAFA' : 'var(--accent)';
  const animationClass =
    effectiveMode === 'streaming'
      ? 'animate-spin'
      : effectiveMode === 'thinking'
        ? 'animate-pulse'
        : '';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      shapeRendering="geometricPrecision"
      xmlns="http://www.w3.org/2000/svg"
      className={`${animationClass} ${className}`.trim()}
      style={
        effectiveMode === 'streaming'
          ? { animationDuration: '4s' }
          : effectiveMode === 'thinking'
            ? { animationDuration: '1.6s' }
            : undefined
      }
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={MARK_INNER} />
        </clipPath>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
          <rect width="32" height="32" fill="#000000" />
          <g transform={`translate(16 16) scale(${scale}) translate(-530.5 -496)`}>
            <path fill="#FFFFFF" d={MARK_OUTER} />
            <g clipPath={`url(#${clipId})`}>
              <g transform="rotate(-14 400 350)" fill="#000000">
                {bars.map(([y, h]) => (
                  <rect key={y} x="200" y={y} width="400" height={h} />
                ))}
              </g>
            </g>
          </g>
        </mask>
        {boxed && (
          <linearGradient id={gradId} x1="4" y1="2" x2="28" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6b8fff" />
            <stop offset="100%" stopColor="#3b5cf6" />
          </linearGradient>
        )}
      </defs>

      {boxed && (
        <>
          <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${gradId})`} />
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

      <rect width="32" height="32" fill={markColor} mask={`url(#${maskId})`} />
    </svg>
  );
};
