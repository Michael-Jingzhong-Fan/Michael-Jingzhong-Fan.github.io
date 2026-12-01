import { z } from 'zod';
import { text, mediaUrl } from './contracts';
export const ingredientSchema = z.strictObject({
  quantity: z.number().finite().min(0).max(1000000).nullable(),
  unit: text(0, 30),
  item: text(1, 200),
});
export const stepSchema = z.strictObject({
  text: text(1, 2000),
  imageUrl: mediaUrl.unwrap().optional(),
  seconds: z.number().int().min(0).max(86400).optional(),
});
export const stageSchema = z.strictObject({ imageUrl: mediaUrl.unwrap(), caption: text(0, 500) });
export const structuredSchemas = {
  ingredients: z.array(ingredientSchema).max(100),
  steps: z.array(stepSchema).max(100),
  gallery: z.array(stageSchema).max(50),
};
export type Ingredient = z.infer<typeof ingredientSchema>;
export type RecipeStep = z.infer<typeof stepSchema>;
export type ArtStage = z.infer<typeof stageSchema>;
export type StructuredValue = Ingredient[] | RecipeStep[] | ArtStage[];
export function scaleQuantity(quantity: number | null, base: number, servings: number) {
  return quantity === null ? null : Math.round(((quantity * servings) / base) * 1000) / 1000;
}
export function geniusLink(raw: unknown) {
  try {
    const u = new URL(String(raw));
    return u.protocol === 'https:' && u.hostname === 'genius.com' && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
