export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#11161f" />
      <path d="M32 10 L50 20 L32 30 L14 20 Z" stroke="#00e5ff" strokeWidth="2.4" fill="none" />
      <path d="M32 30 L50 40 L32 50 L14 40 Z" stroke="#00e5ff" strokeWidth="2.4" fill="none" />
      <path d="M14 20 L32 30 L14 40" stroke="#00c896" strokeWidth="2.4" fill="none" />
      <path d="M50 20 L32 30 L50 40" stroke="#00c896" strokeWidth="2.4" fill="none" />
      <circle cx="32" cy="30" r="2.8" fill="#00e5ff" />
    </svg>
  );
}
