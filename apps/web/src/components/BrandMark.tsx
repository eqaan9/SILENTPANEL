interface BrandMarkProps {
  size?: number;
  showWordmark?: boolean;
  className?: string;
}

/**
 * Original SilentPanel geometric monolith logo mark.
 * Uses CSS variables so it adapts cleanly across all 7 themes.
 */
export function BrandMark({ size = 28, showWordmark = false, className = '' }: BrandMarkProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 shrink-0 select-none ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          d="M16 2.5L28 9.25V22.75L16 29.5L4 22.75V9.25L16 2.5Z"
          fill="var(--sp-surface)"
          stroke="var(--sp-border-strong)"
          strokeWidth="1.25"
        />
        <path
          d="M16 2.5L28 9.25L16 16L4 9.25L16 2.5Z"
          fill="var(--sp-accent)"
          fillOpacity="0.92"
        />
        <path
          d="M16 16L28 9.25V22.75L16 29.5V16Z"
          fill="var(--sp-accent)"
          fillOpacity="0.42"
        />
        <path
          d="M16 11.25L20.5 13.75V18.75L16 21.25L11.5 18.75V13.75L16 11.25Z"
          fill="var(--sp-bg)"
          fillOpacity="0.88"
        />
        <path
          d="M16 13.5L18.5 14.9L16 16.3L13.5 14.9L16 13.5Z"
          fill="var(--sp-accent)"
        />
      </svg>
      {showWordmark && (
        <span
          className="font-display font-bold tracking-tight whitespace-nowrap text-[17px] leading-none"
          style={{ color: 'var(--sp-text)' }}
        >
          Silent<span style={{ color: 'var(--sp-accent)' }}>Panel</span>
        </span>
      )}
    </span>
  );
}
