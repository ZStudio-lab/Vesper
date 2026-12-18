import React from 'react';

interface DotLoaderProps {
  /** 3 dots for thinking/streaming, 4 dots for running tool calls. */
  variant?: 'three' | 'four';
  size?: number;
  color?: string;
  className?: string;
}

/**
 * Morphing dot loader.
 * - 3 dots rest in a row, periodically spin into a circular orbit, then settle back.
 * - 4 dots rest in a square, periodically spin into a circular orbit, then settle back.
 */
export const DotLoader: React.FC<DotLoaderProps> = ({
  variant = 'three',
  size = 22,
  color,
  className = '',
}) => {
  const count = variant === 'four' ? 4 : 3;
  const dotSize = Math.max(2.5, Math.round(size * 0.18 * 100) / 100);

  return (
    <span
      className={`vesper-dot-loader vesper-dot-loader-${count} ${className}`}
      style={{
        width: size,
        height: size,
        // @ts-expect-error CSS custom property
        '--vesper-dot-size': `${dotSize}px`,
        ...(color ? { '--vesper-dot-color': color } : {}),
      }}
      role="status"
      aria-label="Working"
    >
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={`vesper-dot vesper-dot-${count}-${i}`} />
      ))}
    </span>
  );
};
