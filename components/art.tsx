export function Art({ kind = 'orbit', className = '' }: { kind?: string; className?: string }) {
  return (
    <div aria-hidden="true" className={`art art-${kind} ${className}`}>
      <div className="art-grid" />
      <div className="art-arch" />
      <div className="art-orbit" />
      <div className="art-sphere" />
      <div className="art-floor" />
      <span className="art-caption">IMAGINATION HAS AN ADDRESS.</span>
    </div>
  );
}
