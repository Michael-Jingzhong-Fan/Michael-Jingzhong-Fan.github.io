import { capabilities, type CapabilityKind } from './capabilities';
export type PropertyScope = 'content' | 'layout';
/** One field policy across editing stages. Stages set a default, not an access restriction. */
export function componentPropertyFields(kind: CapabilityKind, scope: PropertyScope) {
  const fields = capabilities[kind].fields as readonly string[];
  return scope === 'layout'
    ? ['settings', ...(fields.includes('layout') ? ['layout'] : [])]
    : fields.filter(
        (key) =>
          key !== 'layout' &&
          !(
            key === 'settings' &&
            ['layout', 'split-pane', 'interface-frame', 'interface-part'].includes(kind)
          ),
      );
}
