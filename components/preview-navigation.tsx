'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
export function PreviewNavigation({
  base,
  name,
  pages,
  revision,
}: {
  base: string;
  name: string;
  pages: { path: string; title: string }[];
  revision: number;
}) {
  const path = usePathname(),
    router = useRouter();
  return (
    <nav className="builder-preview-banner preview-navigation" aria-label="Preview navigation">
      <div>
        <strong>PRIVATE SITE DRAFT · {name}</strong>
        <small>Revision {revision}</small>
      </div>
      <div className="actions">
        <Link href={base + '/'}>Website home</Link>
        <Link href="/studio/examples">All examples</Link>
        <Link href="/studio/sites">Website builder</Link>
        <Link href="/studio">Studio</Link>
      </div>
      <label>
        Go to page
        <select
          value={path.slice(base.length) || '/'}
          onChange={(e) => router.push(base + (e.target.value === '/' ? '/' : e.target.value))}
        >
          {pages.map((p) => (
            <option key={p.path} value={p.path}>
              {p.title}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
