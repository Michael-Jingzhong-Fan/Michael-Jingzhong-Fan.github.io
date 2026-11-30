import definitions from './capabilities.json';
export type CapabilityKind = keyof typeof definitions;
export const capabilityKinds = Object.keys(definitions) as [CapabilityKind, ...CapabilityKind[]];
export const capabilities = definitions;
export function canContain(kind: string) {
  return kind in definitions && definitions[kind as CapabilityKind].container;
}

export const buttonActions = definitions.button.actions;
export const actionKinds = Object.keys(buttonActions) as [
  keyof typeof buttonActions,
  ...(keyof typeof buttonActions)[],
];
