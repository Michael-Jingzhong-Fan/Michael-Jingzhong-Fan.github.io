import test from 'node:test';
import assert from 'node:assert/strict';
import { blankSite, siteSchema } from '../lib/site-builder';
import { pageGraph, stabilizePageSpace } from '../lib/page-graph';
import {
  solvePalaceSpace,
  anchorPalaceSpace,
  roomPassage,
  passagePose,
  portPosition,
  corridorNetwork,
} from '../lib/palace-space';
function fixture() {
  const site = blankSite('spatial', 'Spatial');
  for (const [id, path] of [
    ['notes', '/notes'],
    ['child', '/notes/child'],
    ['other', '/other'],
    ['constructor', '/constructor'],
  ])
    site.pages.push({ ...structuredClone(site.pages[0]), id, path, title: id });
  return site;
}
test('room allocation is deterministic, non-overlapping and keeps surviving room and door anchors when pages or links are added', () => {
  const site = fixture(),
    space = solvePalaceSpace(pageGraph(site));
  const reordered = { ...site, pages: [...site.pages].reverse() };
  assert.deepEqual(solvePalaceSpace(pageGraph(reordered)), space);
  const anchored = anchorPalaceSpace(site, space);
  assert.ok(siteSchema.safeParse(anchored).success);
  const next = structuredClone(anchored);
  next.pages.push({
    ...structuredClone(site.pages[0]),
    id: 'a-new-earlier-page',
    path: '/added',
    title: 'Added',
  });
  const stable = stabilizePageSpace(anchored, next),
    after = solvePalaceSpace(pageGraph(stable));
  for (const room of space.rooms) {
    const r = after.rooms.find((r) => r.id === room.id)!;
    assert.deepEqual([r.x, r.y, r.z], [room.x, room.y, room.z]);
    for (const [target, port] of Object.entries(room.ports)) assert.equal(r.ports[target], port);
  }
  assert.equal(new Set(after.rooms.map((r) => [r.x, r.y, r.z].join(','))).size, after.rooms.length);
  assert.equal(after.rooms.find((r) => r.id === 'child')!.level, 2);
  const conflict = structuredClone(next);
  conflict.pages.at(-1)!.spatial = structuredClone(anchored.pages[0].spatial);
  const repaired = solvePalaceSpace(pageGraph(conflict), space);
  for (const r of space.rooms)
    assert.deepEqual(
      [repaired.rooms.find((x) => x.id === r.id)!.x, repaired.rooms.find((x) => x.id === r.id)!.z],
      [r.x, r.z],
    );
});
test('passages have reciprocal physical thresholds, real stair slopes, clear room volumes and arrival cameras facing away from the return door', () => {
  const space = solvePalaceSpace(pageGraph(fixture()));
  const network = corridorNetwork(space.connections);
  assert.equal(new Set(network.segments.map((s) => s.id)).size, network.segments.length);
  for (const c of space.connections) {
    const from = space.rooms.find((r) => r.id === c.from)!,
      to = space.rooms.find((r) => r.id === c.to)!;
    const a = portPosition(c.fromPort),
      b = portPosition(c.toPort);
    assert.deepEqual(c.points[0], { x: from.x + a.x, y: from.y, z: from.z + a.z });
    assert.deepEqual(c.points.at(-1), { x: to.x + b.x, y: to.y, z: to.z + b.z });
    assert.ok(c.points.some((p, i) => i && p.y !== c.points[i - 1].y));
    for (let i = 1; i < c.points.length; i++) {
      const p = c.points[i - 1],
        q = c.points[i];
      assert.ok(p.x === q.x || p.z === q.z);
      if (p.y !== q.y) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) >= Math.abs(q.y - p.y));
      for (let t = 0.1; t < 1; t += 0.1) {
        const sample = {
          x: p.x + (q.x - p.x) * t,
          y: p.y + (q.y - p.y) * t,
          z: p.z + (q.z - p.z) * t,
        };
        assert.ok(
          !space.rooms.some(
            (r) =>
              sample.y >= r.y &&
              sample.y < r.y + 4 &&
              Math.abs(sample.x - r.x) < 6 &&
              Math.abs(sample.z - r.z) < 6,
          ),
          'Passages must stay outside room volumes.',
        );
      }
    }
    for (const [source, target] of [
      [c.from, c.to],
      [c.to, c.from],
    ]) {
      const passage = roomPassage(space, source, target),
        arrival = passagePose(passage.points, passage.length),
        door = passage.points.at(-2)!;
      const forward = { x: -Math.sin(arrival.yaw), z: -Math.cos(arrival.yaw) };
      assert.ok(
        forward.x * (door.x - arrival.x) + forward.z * (door.z - arrival.z) < -1,
        'The arrival door must be behind the viewer.',
      );
      const r = space.rooms.find((r) => r.id === target)!;
      assert.ok(Math.abs(arrival.x - r.x) < 6 && Math.abs(arrival.z - r.z) < 6);
      assert.equal(arrival.y, r.y);
    }
  }
});
