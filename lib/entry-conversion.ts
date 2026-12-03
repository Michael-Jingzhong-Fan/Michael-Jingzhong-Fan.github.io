import type { RecordInput, ResourceDefinition } from './records';
import { catalogueKind } from './catalogue-kind';
/** Copy compatible authored content only; histories, comments and publication never move. */
export function copyWritingAs(
  record: RecordInput,
  from: ResourceDefinition,
  to: ResourceDefinition,
): RecordInput {
  const values = Object.fromEntries(
    to.fields
      .filter(
        (target) =>
          from.fields.some((source) => source.id === target.id && source.type === target.type) &&
          record.values[target.id] !== undefined,
      )
      .map((field) => [field.id, structuredClone(record.values[field.id])]),
  );
  // A different choice list must be reviewed instead of carrying an invalid selection.
  for (const field of to.fields)
    if (
      field.type === 'select' &&
      typeof values[field.id] === 'string' &&
      !field.options?.includes(values[field.id] as string)
    )
      delete values[field.id];
  return {
    title: record.title,
    body: record.body,
    values,
    sourceUrl: record.sourceUrl,
    ...(record.catalog && record.catalog.kind === catalogueKind(to)
      ? { catalog: structuredClone(record.catalog) }
      : {}),
  };
}
