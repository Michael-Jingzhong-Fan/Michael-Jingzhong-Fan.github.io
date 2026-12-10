import type { SiteDefinition, SitePage } from './site-builder';

export type SpacePoint = { x: number; y: number; z: number };
export type SpaceRoom = SpacePoint & { id: string; level: number; ports: Record<string, number> };
export type SpaceConnection = {
  id: string;
  from: string;
  to: string;
  points: SpacePoint[];
  fromPort: number;
  toPort: number;
};
export type PalaceSpace = { rooms: SpaceRoom[]; connections: SpaceConnection[] };
type Graph = {
  nodes: { page: SitePage; depth: number; parentId: string }[];
  edges: { from: string; to: string }[];
};
export const roomSpacing = 24,
  floorSpacing = 6,
  spaceRoomSize = 12;
const directions = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;
export function portPosition(port: number) {
  const wall = Math.floor(port / 3),
    along = [-4, 0, 4][port % 3],
    [dx, dz] = directions[wall];
  return {
    x: dx * 6 + (wall === 0 ? along : wall === 2 ? -along : 0),
    z: dz * 6 + (wall === 1 ? along : wall === 3 ? -along : 0),
    wall,
    along,
    yaw: (-wall * Math.PI) / 2,
  };
}
const key = (p: { x: number; z: number; y?: number }) => `${p.x},${p.y || 0},${p.z}`;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const cache = new Map<string, PalaceSpace>();
/** Cache geometry only: page writing, embeds and permissions never enter this cache. */
export function solvePalaceSpace(graph: Graph, previous?: PalaceSpace): PalaceSpace {
  const signature = JSON.stringify([
    graph.nodes
      .map((n) => [n.page.id, n.depth, n.parentId, n.page.spatial])
      .sort((a, b) => compare(String(a[0]), String(b[0]))),
    graph.edges.map((e) => [e.from, e.to]).sort(),
    previous?.rooms.map((r) => [r.id, r.x, r.z, r.ports]),
  ]);
  const old = cache.get(signature);
  if (old) return old;
  const result = computeSpace(graph, previous);
  cache.set(signature, result);
  if (cache.size > 12) cache.delete(cache.keys().next().value!);
  return result;
}
/** Existing valid anchors are hard constraints. Only new or colliding rooms are allocated. */
function computeSpace(graph: Graph, previous?: PalaceSpace): PalaceSpace {
  const rooms: SpaceRoom[] = [],
    occupied = new Set<string>();
  const nodes = [...graph.nodes].sort(
    (a, b) =>
      (previous?.rooms.some((r) => r.id === a.page.id) ? 0 : 1) -
        (previous?.rooms.some((r) => r.id === b.page.id) ? 0 : 1) ||
      a.depth - b.depth ||
      compare(a.page.id, b.page.id),
  );
  const pending: typeof nodes = [];
  for (const node of nodes) {
    const old = previous?.rooms.find((r) => r.id === node.page.id),
      saved = node.page.spatial;
    const x = old ? old.x / roomSpacing : saved?.x,
      z = old ? old.z / roomSpacing : saved?.z;
    const position = { x: x || 0, z: z || 0, y: node.depth };
    if (x !== undefined && z !== undefined && !occupied.has(key(position))) {
      occupied.add(key(position));
      rooms.push({
        id: node.page.id,
        x: x * roomSpacing,
        z: z * roomSpacing,
        y: node.depth * floorSpacing,
        level: node.depth,
        ports: { ...(old?.ports || saved?.ports) },
      });
    } else pending.push(node);
  }
  for (const node of pending) {
    const parent = rooms.find((r) => r.id === node.parentId),
      x = (parent?.x || 0) / roomSpacing,
      z = (parent?.z || 0) / roomSpacing;
    const candidates = [{ x, z }];
    for (let radius = 1; radius <= nodes.length + 1; radius++) {
      for (let a = -radius; a <= radius; a++) {
        candidates.push({ x: x + a, z: z - radius }, { x: x + a, z: z + radius });
        if (Math.abs(a) < radius)
          candidates.push({ x: x - radius, z: z + a }, { x: x + radius, z: z + a });
      }
      if (candidates.some((p) => !occupied.has(key({ ...p, y: node.depth })))) break;
    }
    const free = candidates.filter((p) => !occupied.has(key({ ...p, y: node.depth })));
    free.sort(
      (a, b) =>
        Math.abs(a.x - x) + Math.abs(a.z - z) - (Math.abs(b.x - x) + Math.abs(b.z - z)) ||
        a.z - b.z ||
        a.x - b.x,
    );
    // Keep a root at the origin; child stairs preferably head north rather than stack rooms.
    const chosen =
      parent && free.some((p) => p.x === x && p.z === z - 1)
        ? free.find((p) => p.x === x && p.z === z - 1)!
        : free[0];
    occupied.add(key({ ...chosen, y: node.depth }));
    rooms.push({
      id: node.page.id,
      x: chosen.x * roomSpacing,
      z: chosen.z * roomSpacing,
      y: node.depth * floorSpacing,
      level: node.depth,
      ports: {},
    });
  }
  rooms.sort((a, b) => compare(a.id, b.id));
  const pairs = new Map<string, { from: string; to: string }>();
  for (const edge of graph.edges) {
    const [from, to] = [edge.from, edge.to].sort(compare);
    pairs.set(JSON.stringify([from, to]), { from, to });
  }
  const used = new Map<string, Set<number>>(rooms.map((r) => [r.id, new Set()]));
  // Reserve surviving ports first so adding an alphabetically earlier link cannot move old doors.
  for (const room of rooms)
    for (const [target, port] of Object.entries(room.ports)) {
      if (!pairs.has(JSON.stringify([room.id, target].sort(compare)))) delete room.ports[target];
      else used.get(room.id)!.add(port);
    }
  function assign(room: SpaceRoom, other: SpaceRoom, opposite?: number) {
    if (Object.hasOwn(room.ports, other.id)) return room.ports[other.id];
    const desired =
      opposite === undefined
        ? Math.atan2(other.x - room.x, room.z - other.z)
        : (opposite * Math.PI) / 2;
    const candidates = Array.from({ length: 12 }, (_, i) => i);
    candidates.sort((a, b) => {
      const score = (p: number) => {
        const w = Math.floor(p / 3),
          d = Math.abs(
            Math.atan2(
              Math.sin((w * Math.PI) / 2 - desired),
              Math.cos((w * Math.PI) / 2 - desired),
            ),
          );
        return (used.get(room.id)!.has(p) ? 100 : 0) + d * 4 + Math.abs((p % 3) - 1);
      };
      return score(a) - score(b) || a - b;
    });
    const port = candidates[0];
    Object.defineProperty(room.ports, other.id, {
      value: port,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    used.get(room.id)!.add(port);
    return port;
  }
  const connections = [...pairs.entries()]
    .sort(([a], [b]) => compare(a, b))
    .map(([id, pair]) => {
      const from = rooms.find((r) => r.id === pair.from)!,
        to = rooms.find((r) => r.id === pair.to)!;
      const fromPort = assign(from, to),
        toPort = assign(to, from, (Math.floor(fromPort / 3) + 2) % 4);
      return {
        id,
        ...pair,
        fromPort,
        toPort,
        points: routeRooms(rooms, from, to, fromPort, toPort),
      };
    });
  return { rooms, connections };
}

/** Bounded A*: cardinal corridors and real stair flights, avoiding all room volumes. */
function routeRooms(
  rooms: SpaceRoom[],
  from: SpaceRoom,
  to: SpaceRoom,
  fromPort: number,
  toPort: number,
): SpacePoint[] {
  const a = portPosition(fromPort),
    b = portPosition(toPort);
  const endpoint = (room: SpaceRoom, port: ReturnType<typeof portPosition>) => ({
    x: room.x + port.x,
    y: room.y,
    z: room.z + port.z,
  });
  const startFace = endpoint(from, a),
    endFace = endpoint(to, b);
  type Cell = { x: number; z: number; y: number };
  const outside = (room: SpaceRoom, port: ReturnType<typeof portPosition>): Cell => ({
    x: Math.round((room.x + port.x + directions[port.wall][0] * 2) / 4),
    z: Math.round((room.z + port.z + directions[port.wall][1] * 2) / 4),
    y: room.level,
  });
  const start = outside(from, a),
    end = outside(to, b),
    goal = key(end);
  const blocked = (c: Cell) =>
    rooms.some(
      (r) => r.level === c.y && Math.abs(r.x - c.x * 4) < 7 && Math.abs(r.z - c.z * 4) < 7,
    );
  const heuristic = (c: Cell) =>
    Math.abs(c.x - end.x) + Math.abs(c.z - end.z) + Math.abs(c.y - end.y) * 1.2;
  const open = [{ ...start, g: 0, f: heuristic(start) }],
    costs = new Map([[key(start), 0]]),
    parents = new Map<string, Cell>();
  const margin = 12,
    minX = Math.min(start.x, end.x) - margin,
    maxX = Math.max(start.x, end.x) + margin,
    minZ = Math.min(start.z, end.z) - margin,
    maxZ = Math.max(start.z, end.z) + margin;
  const earlier = (a: (typeof open)[number], b: (typeof open)[number]) =>
    a.f < b.f || (a.f === b.f && a.g > b.g);
  const push = (node: (typeof open)[number]) => {
    open.push(node);
    let at = open.length - 1;
    while (at > 0) {
      const p = Math.floor((at - 1) / 2);
      if (!earlier(open[at], open[p])) break;
      [open[p], open[at]] = [open[at], open[p]];
      at = p;
    }
  };
  const pop = () => {
    const top = open[0],
      last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let at = 0;
      while (at * 2 + 1 < open.length) {
        let child = at * 2 + 1;
        if (child + 1 < open.length && earlier(open[child + 1], open[child])) child++;
        if (!earlier(open[child], open[at])) break;
        [open[at], open[child]] = [open[child], open[at]];
        at = child;
      }
    }
    return top;
  };
  let reached = false,
    explored = 0;
  while (open.length && explored++ < 40000) {
    const current = pop(),
      currentKey = key(current);
    if (current.g !== costs.get(currentKey)) continue;
    if (currentKey === goal) {
      reached = true;
      break;
    }
    for (const [dx, dz] of directions)
      for (const dy of [0, -1, 1]) {
        const length = dy ? 2 : 1,
          next = { x: current.x + dx * length, z: current.z + dz * length, y: current.y + dy };
        if (
          next.x < minX ||
          next.x > maxX ||
          next.z < minZ ||
          next.z > maxZ ||
          next.y < Math.min(start.y, end.y) - 1 ||
          next.y > Math.max(start.y, end.y) + 1 ||
          blocked(next)
        )
          continue;
        if (
          dy &&
          [0, 0.25, 0.5, 0.75, 1].some((t) =>
            [current.y, next.y].some((y) =>
              blocked({ x: current.x + dx * length * t, z: current.z + dz * length * t, y }),
            ),
          )
        )
          continue;
        const g = current.g + (dy ? 3.2 : 1),
          k = key(next);
        if (g >= (costs.get(k) ?? Infinity)) continue;
        costs.set(k, g);
        parents.set(k, current);
        push({ ...next, g, f: g + heuristic(next) });
      }
  }
  if (!reached)
    throw Error(
      'These room anchors cannot be connected within the routing area. Reorganise the room placements.',
    );
  const cells: Cell[] = [end];
  while (key(cells[0]) !== key(start)) cells.unshift(parents.get(key(cells[0]))!);
  const points = [
    startFace,
    ...cells.map((c) => ({ x: c.x * 4, y: c.y * floorSpacing, z: c.z * 4 })),
    endFace,
  ];
  return points.filter((p, i) => !i || key(p) !== key(points[i - 1]));
}
export function anchorPalaceSpace(site: SiteDefinition, space: PalaceSpace): SiteDefinition {
  return {
    ...site,
    pages: site.pages.map((p) => {
      const r = space.rooms.find((r) => r.id === p.id)!;
      return {
        ...p,
        spatial: { x: r.x / roomSpacing, z: r.z / roomSpacing, ports: { ...r.ports } },
      };
    }),
  };
}

export const passageHeading = (a: SpacePoint, b: SpacePoint) => Math.atan2(a.x - b.x, a.z - b.z);
export function roomPassage(space: PalaceSpace, from: string, to: string, origin?: SpacePoint) {
  const connection = space.connections.find(
    (c) => (c.from === from && c.to === to) || (c.from === to && c.to === from),
  );
  if (!connection) throw Error('There is no passage between these rooms.');
  const points = (
    connection.from === from ? connection.points : [...connection.points].reverse()
  ).map((p) => ({ ...p }));
  const room = space.rooms.find((r) => r.id === to)!,
    port = portPosition(room.ports[from]),
    end = points.at(-1)!;
  points.push({
    x: end.x + Math.sin(port.yaw) * 1.35,
    y: end.y,
    z: end.z + Math.cos(port.yaw) * 1.35,
  });
  if (origin) points.unshift(origin);
  const length = points
    .slice(1)
    .reduce(
      (n, p, i) => n + Math.hypot(p.x - points[i].x, p.y - points[i].y, p.z - points[i].z),
      0,
    );
  return { points, length };
}
export function passagePose(points: SpacePoint[], distance: number) {
  let remaining = distance;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (remaining <= length || i === points.length - 1) {
      const t = Math.min(1, remaining / Math.max(0.001, length));
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: a.z + (b.z - a.z) * t,
        yaw: passageHeading(a, b),
      };
    }
    remaining -= length;
  }
  throw Error('A passage needs at least two points.');
}

/** Merge shared passage edges and leave open landings at bends and junctions. */
export function corridorNetwork(connections: SpaceConnection[]) {
  const frequency = new Map<string, number>();
  for (const c of connections)
    for (const k of new Set(c.points.map(key))) frequency.set(k, (frequency.get(k) || 0) + 1);
  const edges = new Map<string, { a: SpacePoint; b: SpacePoint }>();
  for (const c of connections) {
    const knots = c.points.filter((p, i) => {
      if (!i || i === c.points.length - 1 || (frequency.get(key(p)) || 0) > 1) return true;
      const a = c.points[i - 1],
        b = c.points[i + 1],
        u = [p.x - a.x, p.y - a.y, p.z - a.z],
        v = [b.x - p.x, b.y - p.y, b.z - p.z];
      return (
        Math.abs(u[0] * v[1] - u[1] * v[0]) +
          Math.abs(u[0] * v[2] - u[2] * v[0]) +
          Math.abs(u[1] * v[2] - u[2] * v[1]) >
        0.001
      );
    });
    for (let i = 1; i < knots.length; i++) {
      const a = knots[i - 1],
        b = knots[i],
        k = [key(a), key(b)].sort().join('|');
      edges.set(k, { a, b });
    }
  }
  const at = new Map<string, { point: SpacePoint; directions: SpacePoint[] }>();
  for (const { a, b } of edges.values())
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      const k = key(p),
        entry = at.get(k) || { point: p, directions: [] };
      entry.directions.push({ x: q.x - p.x, y: q.y - p.y, z: q.z - p.z });
      at.set(k, entry);
    }
  const landings = [...at.values()]
    .filter(
      ({ directions: d }) =>
        d.length > 1 &&
        (d.length !== 2 ||
          Math.abs(d[0].x * d[1].z - d[0].z * d[1].x) > 0.001 ||
          Math.abs(d[0].y * d[1].x - d[0].x * d[1].y) > 0.001 ||
          Math.abs(d[0].y * d[1].z - d[0].z * d[1].y) > 0.001),
    )
    .map((e) => e.point);
  const landingKeys = new Set(landings.map(key));
  return {
    landings,
    segments: [...edges.entries()].map(([id, edge]) => ({
      id,
      ...edge,
      trimStart: landingKeys.has(key(edge.a)) ? 1.2 : 0,
      trimEnd: landingKeys.has(key(edge.b)) ? 1.2 : 0,
    })),
  };
}
