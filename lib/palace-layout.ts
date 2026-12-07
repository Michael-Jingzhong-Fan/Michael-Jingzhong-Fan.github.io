import { z } from 'zod';
import { address, text } from './contracts';
export const palaceLayout = z
  .strictObject({
    rooms: z
      .array(
        z.strictObject({
          id: address,
          name: text(1, 80),
          width: z.number().min(6).max(20),
          depth: z.number().min(6).max(20),
          style: z.enum(['gallery', 'garden', 'library']),
        }),
      )
      .min(1)
      .max(12),
    doors: z.array(z.strictObject({ from: address, to: address })).max(24),
    placements: z
      .record(
        z.uuid(),
        z.strictObject({
          room: address,
          x: z.number().min(-9).max(9),
          z: z.number().min(-9).max(9),
          yaw: z
            .number()
            .min(-Math.PI * 2)
            .max(Math.PI * 2),
        }),
      )
      .refine((v) => Object.keys(v).length <= 500),
  })
  .superRefine((v, c) => {
    const ids = new Set(v.rooms.map((r) => r.id));
    const doors = new Set(v.doors.map((d) => [d.from, d.to].sort().join('/')));
    if (
      ids.size !== v.rooms.length ||
      doors.size !== v.doors.length ||
      v.doors.some((d) => d.from === d.to || !ids.has(d.from) || !ids.has(d.to)) ||
      Object.values(v.placements).some((p) => {
        const room = v.rooms.find((r) => r.id === p.room);
        return (
          !room || Math.abs(p.x) > room.width / 2 - 0.5 || Math.abs(p.z) > room.depth / 2 - 0.5
        );
      })
    )
      c.addIssue({
        code: 'custom',
        message: 'Rooms must be unique; doors and memories must use existing rooms',
      });
  });
export type PalaceLayout = z.infer<typeof palaceLayout>;
export const defaultPalace: PalaceLayout = {
  rooms: [
    { id: 'atrium', name: 'The quiet atrium', width: 10, depth: 10, style: 'gallery' },
    { id: 'memories', name: 'The memory room', width: 10, depth: 10, style: 'library' },
    { id: 'ideas', name: 'The idea garden', width: 10, depth: 10, style: 'garden' },
  ],
  doors: [
    { from: 'atrium', to: 'memories' },
    { from: 'memories', to: 'ideas' },
  ],
  placements: {},
};
