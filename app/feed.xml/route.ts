import { entries } from '@/lib/server';
export const dynamic = 'force-dynamic';
const xml = (s: string) =>
  s.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
export async function GET() {
  const root = process.env.SITE_URL || 'https://michaelfan.dev';
  const all = await entries();
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>The In-Between</title><link>${xml(root)}</link><description>Notes from Michael Fan</description>${all.map((e) => `<item><title>${xml(e.title)}</title><link>${xml(root + '/journal/' + e.slug)}</link><guid>${xml(root + '/journal/' + e.slug)}</guid><description>${xml(e.excerpt)}</description><pubDate>${new Date(e.date + 'T12:00:00Z').toUTCString()}</pubDate></item>`).join('')}</channel></rss>`,
    { headers: { 'content-type': 'application/rss+xml; charset=utf-8' } },
  );
}
