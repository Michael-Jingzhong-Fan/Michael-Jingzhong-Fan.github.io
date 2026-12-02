import type { ResourceDefinition } from './records';
import type { CatalogueKind } from './catalogue';
export type CatalogueChoice = CatalogueKind | 'none';
/** Explicit section setup wins; legacy sections retain a conservative field-based default. */
export function catalogueKind(resource: ResourceDefinition): CatalogueChoice {
  if (resource.lookup) return resource.lookup;
  if (resource.project || resource.people || resource.conversations || resource.game) return 'none';
  if (resource.fields.some((f) => f.id === 'difficulty') && resource.fields.some((f) => f.editor))
    return 'problem';
  if (resource.fields.some((f) => ['lyrics', 'audio', 'artist'].includes(f.id))) return 'music';
  if (resource.fields.some((f) => ['watched', 'director'].includes(f.id))) return 'film';
  if (resource.fields.some((f) => f.type === 'image' || f.type === 'gallery')) return 'image';
  return 'none';
}
