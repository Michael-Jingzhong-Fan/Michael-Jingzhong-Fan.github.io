import Link from 'next/link';
export default function NotFound() {
  return (
    <div className="container inner-page">
      <h1>
        A little <em>off the map.</em>
      </h1>
      <p>This page isn’t in the collection.</p>
      <Link href="/" className="button gold">
        Back to the beginning ↗
      </Link>
    </div>
  );
}
