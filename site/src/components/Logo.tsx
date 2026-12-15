/** Undercut mark: the inside line (red) pits first and comes out ahead of the outside line. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 16v16a21 21 0 0 0 42 0V22" stroke="currentColor" strokeWidth="6" />
      <path d="M24 24v8a8 8 0 0 0 16 0V8" stroke="var(--red, #ff3b30)" strokeWidth="6" />
    </svg>
  );
}
