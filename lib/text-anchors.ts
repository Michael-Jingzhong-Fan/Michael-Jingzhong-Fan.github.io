import { z } from 'zod';
import { text } from './contracts';
export const textAnchorSchema = z.strictObject({
  source: z.enum(['body', 'lyrics']),
  start: z.number().int().min(0).max(100000),
  exact: text(1, 2000),
  prefix: text(0, 32),
  suffix: text(0, 32),
});
export type TextAnchor = z.infer<typeof textAnchorSchema>;
export function anchorText(
  value: string,
  source: TextAnchor['source'],
  start: number,
  end: number,
): TextAnchor {
  const chars = Array.from(value);
  return textAnchorSchema.parse({
    source,
    start,
    exact: chars.slice(start, end).join(''),
    prefix: chars.slice(Math.max(0, start - 32), start).join(''),
    suffix: chars.slice(end, end + 32).join(''),
  });
}
/** Resolve against revised text. Never silently choose an ambiguous repeated passage. */
export function resolveAnchor(
  value: string,
  anchor: TextAnchor,
): { start: number; end: number } | null {
  const chars = Array.from(value),
    offsets = new Uint32Array(value.length + 1);
  let utf16 = 0;
  chars.forEach((char, index) => {
    offsets[utf16] = index;
    utf16 += char.length;
  });
  offsets[value.length] = chars.length;
  const length = Array.from(anchor.exact).length;
  let cursor = 0,
    count = 0,
    best: { start: number; end: number; score: number } | null = null,
    tied = false;
  while (cursor <= value.length) {
    const found = value.indexOf(anchor.exact, cursor);
    if (found < 0) break;
    cursor = found + 1;
    const start = offsets[found],
      end = start + length;
    const prefix = chars.slice(Math.max(0, start - 32), start).join(''),
      suffix = chars.slice(end, end + 32).join('');
    const score =
      Number(!!anchor.prefix && prefix.endsWith(anchor.prefix)) +
      Number(!!anchor.suffix && suffix.startsWith(anchor.suffix));
    count++;
    if (!best || score > best.score) {
      best = { start, end, score };
      tied = false;
    } else if (score === best.score) tied = true;
  }
  return best && (count === 1 || (!tied && best.score > 0))
    ? { start: best.start, end: best.end }
    : null;
}
