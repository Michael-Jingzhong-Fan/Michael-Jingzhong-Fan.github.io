import { z } from 'zod';
import { address, text, mediaUrl } from './contracts';
const amountMap = z
  .record(address, z.number().int().min(1).max(1000000))
  .refine((v) => Object.keys(v).length <= 16);
export const gameActionSchema = z.strictObject({
  id: address,
  name: text(1, 80),
  description: text(0, 500),
  category: z.enum(['build', 'train', 'mission', 'work', 'shop', 'craft']),
  seconds: z.number().int().min(0).max(604800),
  costs: amountMap,
  rewards: amountMap,
  requires: amountMap,
  maxCompletions: z.number().int().min(1).max(1000).optional(),
  production: amountMap.optional(),
  imageUrl: mediaUrl.optional(),
  position: z
    .strictObject({ x: z.number().int().min(0).max(9), y: z.number().int().min(0).max(9) })
    .optional(),
});
export const gameDefinition = z
  .strictObject({
    name: text(1, 100),
    description: text(0, 500),
    resources: z
      .array(
        z.strictObject({
          id: address,
          name: text(1, 60),
          kind: z.enum(['currency', 'stat', 'item']),
          initial: z.number().int().min(0).max(1000000),
          cap: z.number().int().min(1).max(1000000),
          perHour: z.number().int().min(0).max(1000000),
        }),
      )
      .min(1)
      .max(16),
    actions: z.array(gameActionSchema).min(1).max(60),
    scoreResource: address,
  })
  .superRefine((d, c) => {
    const ids = new Set(d.resources.map((r) => r.id));
    const error = (message: string) => c.addIssue({ code: 'custom', message });
    if (
      ids.size !== d.resources.length ||
      new Set(d.actions.map((a) => a.id)).size !== d.actions.length
    )
      error('Use distinct resource and action keys');
    if (!ids.has(d.scoreResource)) error('Choose a score resource');
    for (const r of d.resources) if (r.initial > r.cap) error('Initial amounts must fit storage');
    for (const a of d.actions)
      for (const map of [a.costs, a.rewards, a.requires])
        for (const [key, value] of Object.entries(map))
          if (!ids.has(key) || value > d.resources.find((r) => r.id === key)!.cap)
            error('Action amounts must reference a resource and fit its capacity');
    for (const a of d.actions)
      for (const key of Object.keys(a.production || {}))
        if (!ids.has(key)) error('Invalid production resource');
    if (
      d.actions.some((a) => a.production && Object.keys(a.production).length && !a.maxCompletions)
    )
      error('Production upgrades need a completion limit');
  });
export type GameDefinition = z.infer<typeof gameDefinition>;
export type GameAction = z.infer<typeof gameActionSchema>;
export const gameParts = [
  'all',
  'status',
  'actions',
  'map',
  'inventory',
  'journal',
  'leaderboard',
] as const;
export const gameSnapshot = z.object({
  definition: gameDefinition,
  sourceRevision: z.number().int(),
  player: z
    .object({
      revision: z.number().int(),
      balances: z.record(address, z.number()),
      completed: z.record(address, z.number()),
      pending: z.object({ actionId: z.string(), endsAt: z.number() }).nullable(),
      journal: z.array(z.object({ at: z.number(), text: z.string() })),
    })
    .nullable(),
  serverTime: z.number(),
  canPlay: z.boolean(),
  leaderboard: z.array(z.object({ name: z.string(), score: z.number() })),
});
export type GameSnapshot = z.infer<typeof gameSnapshot>;
const r = (
  id: string,
  name: string,
  kind: 'currency' | 'stat' | 'item',
  initial: number,
  cap: number,
  perHour = 0,
) => ({ id, name, kind, initial, cap, perHour });
const a = (
  id: string,
  name: string,
  category: GameAction['category'],
  seconds: number,
  costs: Record<string, number>,
  rewards: Record<string, number>,
  extra: Partial<GameAction> = {},
): GameAction => ({
  id,
  name,
  description: '',
  category,
  seconds,
  costs,
  rewards,
  requires: {},
  ...extra,
});
export const gamePresets: Record<string, GameDefinition> = {
  'castle-strategy': gameDefinition.parse({
    name: 'Rosekeep',
    description: 'Build a keep, gather supplies, recruit a company and explore the borderlands.',
    scoreResource: 'renown',
    resources: [
      r('gold', 'Gold', 'currency', 120, 10000, 30),
      r('wood', 'Wood', 'currency', 80, 10000, 60),
      r('stone', 'Stone', 'currency', 60, 10000, 30),
      r('food', 'Food', 'currency', 60, 10000, 60),
      r('troops', 'Company', 'item', 0, 200),
      r('renown', 'Renown', 'stat', 0, 1000000),
    ],
    actions: [
      a(
        'lumberyard',
        'Build lumberyard',
        'build',
        30,
        { gold: 20, wood: 20 },
        { renown: 5 },
        { production: { wood: 120 }, maxCompletions: 3, position: { x: 1, y: 2 } },
      ),
      a(
        'quarry',
        'Build quarry',
        'build',
        40,
        { gold: 20, wood: 30 },
        { renown: 5 },
        { production: { stone: 90 }, maxCompletions: 3, position: { x: 3, y: 1 } },
      ),
      a(
        'farm',
        'Plant farm',
        'build',
        20,
        { gold: 15, wood: 20 },
        { renown: 3 },
        { production: { food: 120 }, maxCompletions: 3, position: { x: 2, y: 4 } },
      ),
      a(
        'keep',
        'Upgrade keep',
        'build',
        60,
        { gold: 50, wood: 50, stone: 40 },
        { renown: 20 },
        { maxCompletions: 5, position: { x: 4, y: 3 } },
      ),
      a(
        'recruit',
        'Recruit company',
        'train',
        15,
        { gold: 10, food: 10 },
        { troops: 5 },
        { position: { x: 6, y: 3 } },
      ),
      a(
        'scout',
        'Scout the forest',
        'mission',
        10,
        { food: 5 },
        { wood: 10, gold: 5, renown: 1 },
        { position: { x: 7, y: 1 } },
      ),
      a(
        'outpost',
        'Secure abandoned outpost',
        'mission',
        45,
        { food: 20, troops: 5 },
        { gold: 60, stone: 30, renown: 15 },
        { requires: { troops: 10 }, position: { x: 7, y: 5 } },
      ),
      a('trade', 'Trade timber', 'shop', 0, { wood: 20 }, { gold: 10 }),
    ],
  }),
  'city-rpg': gameDefinition.parse({
    name: 'After Hours',
    description:
      'Build a life in a fictional city through work, training, equipment and story missions.',
    scoreResource: 'reputation',
    resources: [
      r('cash', 'Cash', 'currency', 80, 1000000),
      r('energy', 'Energy', 'stat', 100, 100, 30),
      r('strength', 'Strength', 'stat', 0, 10000),
      r('health', 'Health', 'stat', 100, 100, 10),
      r('reputation', 'Reputation', 'stat', 0, 1000000),
      r('equipment', 'Equipment', 'item', 0, 100),
      r('supplies', 'Supplies', 'item', 0, 100),
    ],
    actions: [
      a(
        'shift',
        'Work a shift',
        'work',
        20,
        { energy: 10 },
        { cash: 30, reputation: 1 },
        { position: { x: 1, y: 1 } },
      ),
      a(
        'gym',
        'Train at gym',
        'train',
        10,
        { energy: 15 },
        { strength: 2 },
        { position: { x: 4, y: 2 } },
      ),
      a(
        'courier',
        'Courier run',
        'mission',
        15,
        { energy: 10 },
        { cash: 20, reputation: 3 },
        { position: { x: 7, y: 1 } },
      ),
      a(
        'equipment',
        'Buy equipment',
        'shop',
        0,
        { cash: 50 },
        { equipment: 1 },
        { position: { x: 2, y: 6 } },
      ),
      a('supplies', 'Buy supplies', 'shop', 0, { cash: 10 }, { supplies: 1 }),
      a('recover', 'Use supplies', 'craft', 5, { supplies: 1 }, { health: 30, energy: 20 }),
      a(
        'arena',
        'Enter practice arena',
        'mission',
        30,
        { energy: 20, health: 10 },
        { cash: 60, reputation: 10 },
        { requires: { strength: 4, equipment: 1 }, position: { x: 7, y: 6 } },
      ),
    ],
  }),
};
