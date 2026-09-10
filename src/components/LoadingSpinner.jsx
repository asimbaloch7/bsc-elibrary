export function LoadingSpinner({ label = 'Loading…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function LoadingScreen({ label }) {
  return (
    <div className="loading-screen">
      <LoadingSpinner label={label} />
    </div>
  );
}
