export function Weave({ size, mono = false }: { size: number; mono?: boolean }) {
  const small = size <= 16;
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill="currentColor">
    <path d={small ? "M0 6h5l7 16-3 6zM16 18l3-6 5 12-3 4z" : "M0 6h5l7 16-3 6zM16 20l3-7 6 13-4 2z"} />
    <path fill={mono ? "currentColor" : "var(--accent-signal)"} d={small ? "M8 28h5L23 4h-5zM20 28h5l7-22h-5z" : "M8 28h5L23 5h-5zM20 28h5l7-22h-5z"} />
  </svg>;
}
