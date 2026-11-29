import { NextRequest } from 'next/server';
import { backend } from '@/lib/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function proxy(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  if (path.some((s) => !/^[-a-zA-Z0-9]+$/.test(s)))
    return Response.json({ error: 'Invalid path' }, { status: 400 });
  const headers = new Headers();
  for (const name of [
    'cookie',
    'origin',
    'content-type',
    'accept',
    'authorization',
    'range',
    'if-range',
  ]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  let body: Uint8Array | undefined;
  if (req.body && !['GET', 'HEAD'].includes(req.method)) {
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    const uploadLimit = path.join('/') === 'admin/assets' ? 65 * 1024 * 1024 : 14 * 1024 * 1024;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > uploadLimit) {
          await reader.cancel();
          return Response.json({ error: 'Request exceeds the upload limit' }, { status: 413 });
        }
        chunks.push(value);
      }
    } catch {
      return Response.json({ error: 'Cannot read request body' }, { status: 400 });
    } finally {
      reader.releaseLock();
    }
    body = new Uint8Array(length);
    let i = 0;
    for (const chunk of chunks) {
      body.set(chunk, i);
      i += chunk.length;
    }
  }
  try {
    const target = path.join('/') === 'health' ? '/health/ready' : `/api/${path.join('/')}`;
    const upstream = await fetch(`${backend()}${target}${req.nextUrl.search}`, {
      method: req.method,
      headers,
      body: body as BodyInit | undefined,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(30000)]),
    });
    const outgoing = new Headers({
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    for (const name of [
      'content-type',
      'set-cookie',
      'retry-after',
      'x-request-id',
      'content-disposition',
      'allow',
      'content-range',
      'accept-ranges',
      'content-length',
      'etag',
    ]) {
      const value = upstream.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers: outgoing });
  } catch {
    return Response.json(
      { error: 'The Rust service is unavailable. Please try again.' },
      { status: 503 },
    );
  }
}
export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE };
