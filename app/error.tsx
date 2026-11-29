'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <div className="container inner-page">
      <h1>
        A momentary <em>detour.</em>
      </h1>
      <p>
        The content service couldn’t load this page. Your browser-local workspace is unaffected.
      </p>
      <button className="button gold" onClick={reset}>
        Try again ↗
      </button>
    </div>
  );
}
