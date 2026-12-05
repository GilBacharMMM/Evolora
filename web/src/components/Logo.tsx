// The four-leaf sprout (REQ-12.7, D-114): one leaf per element, in softer shades that sit well
// together (fire, air, earth, water).
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <path d="M50 92V52" stroke="#6B7A3A" strokeWidth="6" strokeLinecap="round" />
      <path d="M50 52C50 32 62 20 82 20c0 20-12 32-32 32z" fill="#D06A45" />
      <path d="M50 52C50 32 38 20 18 20c0 20 12 32 32 32z" fill="#3C9AA4" />
      <path d="M50 66c0-14 9-22 26-22 0 14-9 22-26 22z" fill="#4B77BF" />
      <path d="M50 66c0-14-9-22-26-22 0 14 9 22 26 22z" fill="#8CA04A" />
    </svg>
  )
}
