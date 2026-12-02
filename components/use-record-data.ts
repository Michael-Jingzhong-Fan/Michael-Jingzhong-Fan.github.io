'use client';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { request, ApiError } from '@/lib/api';
import { resourceSchema, appRecord } from '@/lib/records';
const resultSchema = z.object({
  resource: resourceSchema,
  records: z.array(appRecord),
  total: z.number(),
  canCreate: z.boolean(),
  canManage: z.boolean(),
  peopleDirectories: z.array(z.object({ id: z.uuid(), name: z.string() })).default([]),
});
type Result = z.infer<typeof resultSchema>;
export function useRecordData(
  siteId: string,
  resourceId: string | undefined,
  query: string,
  offset: number,
  epoch: number,
  filters = '',
) {
  const [data, setData] = useState<Result | null>(null),
    [loadError, setLoadError] = useState(''),
    [needsSignIn, setNeedsSignIn] = useState(false);
  useEffect(() => {
    if (!resourceId) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void request(
        `sites/${siteId}/resources/${resourceId}?q=${encodeURIComponent(query)}&offset=${offset}&limit=50&${filters}`,
        { signal: controller.signal },
      )
        .then((v) => {
          if (!controller.signal.aborted) {
            setData(resultSchema.parse(v));
            setLoadError('');
            setNeedsSignIn(false);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setLoadError(e.message);
            setNeedsSignIn(e instanceof ApiError && e.status === 401);
          }
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [siteId, resourceId, query, offset, epoch, filters]);
  return { data, loadError, needsSignIn };
}
