import { z } from 'zod';
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}
export async function request(path: string, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(`/api/${path}`, {
    ...options,
    cache: 'no-store',
    credentials: 'same-origin',
    signal: options.signal
      ? AbortSignal.any([
          options.signal,
          AbortSignal.timeout(path.split('?')[0] === 'admin/assets' ? 180000 : 20000),
        ])
      : AbortSignal.timeout(path.split('?')[0] === 'admin/assets' ? 180000 : 20000),
  });
  if (!response.ok) {
    let message = 'The request could not be completed';
    try {
      const data: unknown = await response.json();
      if (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string')
        message = data.error;
    } catch {}
    throw new ApiError(message, response.status);
  }
  if (
    typeof window !== 'undefined' &&
    /^(auth\/(login|logout)|accounts\/(login|logout|join))$/.test(path.split('?')[0])
  )
    window.dispatchEvent(new Event('in-between:session'));
  return response.status === 204 ? null : response.json();
}
export async function mutate<T>(
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
  method = 'POST',
) {
  return schema.parse(
    await request(path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  );
}
export function download(name: string, value: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
