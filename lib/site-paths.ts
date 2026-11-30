import { z } from 'zod';
import { address } from './contracts';

export const sitePath = z
  .string()
  .max(300)
  .regex(/^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/)
  .refine(
    (p) =>
      p === '/' ||
      p
        .slice(1)
        .split('/')
        .every((s) => address.safeParse(s).success),
  );
export const siteLink = z
  .string()
  .max(2000)
  .refine((s) => {
    if (sitePath.safeParse(s).success) return true;
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && !u.username && !u.password && !/[\s\u0000-\u001f]/.test(s);
    } catch {
      return false;
    }
  }, 'Use a local page path or HTTPS URL');
