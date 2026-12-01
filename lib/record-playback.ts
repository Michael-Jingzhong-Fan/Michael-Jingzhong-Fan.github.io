import type { RecordInput, ResourceDefinition } from './records';
import { resolveRecordField, type RecordDesign } from './record-design';
/** Cards and activity must use the same selected audio and fallback rules. */
export function selectRecordPlayback(
  resource: ResourceDefinition,
  record: RecordInput,
  design?: RecordDesign,
): { kind: 'upload' | 'preview' | 'soundcloud'; url: string } | null {
  const field = resolveRecordField(resource, design, 'audio', record.values);
  const value = field ? record.values[field.id] : undefined;
  if (typeof value === 'string' && value) return { kind: 'upload', url: value };
  // An explicit field binding never silently selects a different source.
  if (design?.bindings?.audio) return null;
  const external = record.catalog?.playback;
  return external ? { kind: external.kind, url: external.url } : null;
}
