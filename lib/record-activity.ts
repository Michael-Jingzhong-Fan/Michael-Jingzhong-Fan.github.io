import { textAnchorSchema } from './text-anchors';
import { z } from 'zod';
import { text } from './contracts';
import { activityFeatures } from './records';
export const personalState = z.strictObject({
  revision: z.number().int().nonnegative(),
  notes: text(0, 2000).default(''),
  saved: z.boolean(),
  status: z.enum(['', 'planned', 'in-progress', 'completed', 'on-hold', 'dropped']),
  progress: z.number().int().min(0).max(1000000),
  rating: z.number().min(0).max(10).nullable(),
  vote: z.number().int().min(-1).max(1),
  rsvp: z.boolean(),
});
export const commentSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  author: z.string(),
  body: z.string(),
  quote: z.string().nullable(),
  anchor: textAnchorSchema.nullable().optional(),
  timestampMs: z.number().int().min(0).max(86400000).nullable().optional(),
  depth: z.number().int().min(0).max(4),
  deleted: z.boolean(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  votes: z.number(),
  ownVote: z.number(),
  canDelete: z.boolean(),
});
export const activitySchema = z.object({
  features: z.array(z.enum(activityFeatures)),
  comments: z.array(commentSchema).max(100),
  total: z.number().int().nonnegative(),
  personal: personalState,
  canParticipate: z.boolean(),
  canManage: z.boolean(),
  closed: z.boolean(),
  revision: z.number().int().positive(),
  acceptedCommentId: z.uuid().nullable(),
  votes: z.number(),
  attendees: z.number().int().nonnegative(),
  ratingCount: z.number().int().nonnegative(),
  averageRating: z.number().nullable(),
});
export type Activity = z.infer<typeof activitySchema>;
export const featureLabels: Record<(typeof activityFeatures)[number], string> = {
  discussion: 'Replies and discussion',
  voting: 'Voting',
  tracking: 'Personal lists, progress and ratings',
  rsvp: 'Event responses',
  annotations: 'Inline passage annotations',
  answers: 'Accepted answers',
  ranking: 'Relative ranking and computed ratings',
  timestamps: 'Timestamped media comments',
};
