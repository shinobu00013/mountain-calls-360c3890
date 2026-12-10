// When the Mountain Calls: The ASCII Roguelike
// A deterministic, seeded roguelike. Climb five floors of the mountain,
// fight its creatures, gather gear, and plant your flag on the summit.
// Default run: a scripted autoplay demo (fully deterministic, seeded RNG).
// Pass --play for an interactive game, --seed N for a different mountain,
// --svg <path> to export the final map as an SVG screenshot.

import { writeFileSync } from "node:fs";

export type Tile = "#" | "." | ">" | "^" | "F";
export type EnemyKind = "goblin" | "wolf" | "spirit" | "warden";
export type ItemKind = "potion" | "torch" | "pick" | "charm";

export interface Pos {
  x: number;
  y: number;
}

export interface Enemy extends Pos {
  kind: EnemyKind;
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  glyph: string;
  name: string;
  xp: number;
}

export interface Item extends Pos {
  kind: ItemKind;
  glyph: string;
  name: string;
}

export interface Hero extends Pos {
  hp: number;
  maxHp: number;
  atk: number;
  def: number;
  level: number;
  xp: number;
  potions: number;
  sight: number;
  kills: number;
}

export interface FloorMap {
  w: number;
  h: number;
  tiles: Tile[][];
  rooms: { x: number; y: number; w: number; h: number }[];
}

// --- Seeded RNG (mulberry32): every run with the same seed is identical. ---
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ri(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

// --- Map generation: rooms joined by L corridors, plus a summit floor. ---
export function genFloor(
  rng: () => number,
  floor: number,
  w = 60,
  h = 22,
): FloorMap {
  const tiles: Tile[][] = Array.from({ length: h }, () =>
    Array<Tile>(w).fill("#"),
  );
  const rooms: FloorMap["rooms"] = [];
  const attempts = 60;
  for (let i = 0; i < attempts && rooms.length < 9; i++) {
    const rw = ri(rng, 5, 11);
    const rh = ri(rng, 4, 7);
    const rx = ri(rng, 1, w - rw - 2);
    const ry = ri(rng, 1, h - rh - 2);
    let overlap = false;
    for (const r of rooms) {
      if (
        rx < r.x + r.w + 1 &&
        rx + rw + 1 > r.x &&
        ry < r.y + r.h + 1 &&
        ry + rh + 1 > r.y
      ) {
        overlap = true;
        break;
      }
    }
    if (overlap) continue;
    rooms.push({ x: rx, y: ry, w: rw, h: rh });
    for (let y = ry; y < ry + rh; y++) {
      for (let x = rx; x < rx + rw; x++) tiles[y][x] = ".";
    }
  }
  // Connect rooms in order with L-shaped corridors.
  for (let i = 1; i < rooms.length; i++) {
    const a = rooms[i - 1];
    const b = rooms[i];
    let cx = a.x + Math.floor(a.w / 2);
    let cy = a.y + Math.floor(a.h / 2);
    const tx = b.x + Math.floor(b.w / 2);
    const ty = b.y + Math.floor(b.h / 2);
    while (cx !== tx) {
      tiles[cy][cx] = ".";
      cx += Math.sign(tx - cx);
    }
    while (cy !== ty) {
      tiles[cy][cx] = ".";
      cy += Math.sign(ty - cy);
    }
    tiles[cy][cx] = ".";
  }
  // Stairs down on every floor but the summit; the summit holds the peak.
  if (floor < 5) {
    const last = rooms[rooms.length - 1];
    const sx = last.x + Math.floor(last.w / 2);
    const sy = last.y + Math.floor(last.h / 2);
    tiles[sy][sx] = ">";
  } else {
    const last = rooms[rooms.length - 1];
    const sx = last.x + Math.floor(last.w / 2);
    const sy = last.y + Math.floor(last.h / 2);
    tiles[sy][sx] = "^";
    tiles[sy][sx - 1] = "F";
  }
  return { w, h, tiles, rooms };
}

export function isWalkable(t: Tile): boolean {
  return t === "." || t === ">" || t === "^" || t === "F";
}

export function randomFloorPos(
  rng: () => number,
  map: FloorMap,
  avoid: Pos[],
): Pos {
  for (let i = 0; i < 500; i++) {
    const room = pick(rng, map.rooms);
    const x = ri(rng, room.x, room.x + room.w - 1);
    const y = ri(rng, room.y, room.y + room.h - 1);
    if (!isWalkable(map.tiles[y][x])) continue;
    if (avoid.some((p) => p.x === x && p.y === y)) continue;
    return { x, y };
  }
  return { x: 1, y: 1 };
}

// --- Bestiary: the mountain's creatures scale with the floor. ---
export function spawnEnemy(
  rng: () => number,
  floor: number,
  pos: Pos,
): Enemy {
  const roll = rng();
  // No random Wardens: the summit holds exactly one, the boss placed by
  // enterFloor beside the peak. Random Wardens made the peak unreachable
  // behind a wall of bosses the hero could never outlast.
  if (roll < 0.4) {
    return {
      ...pos,
      kind: "goblin",
      hp: 6 + floor,
      maxHp: 6 + floor,
      atk: 2 + Math.floor(floor / 2),
      def: 0,
      glyph: "g",
      name: "cave goblin",
      xp: 6,
    };
  }
  if (roll < 0.75) {
    return {
      ...pos,
      kind: "wolf",
      hp: 8 + floor,
      maxHp: 8 + floor,
      atk: 3 + Math.floor(floor / 3),
      def: 1,
      glyph: "w",
      name: "mountain wolf",
      xp: 9,
    };
  }
  return {
    ...pos,
    kind: "spirit",
    hp: 11 + floor * 2,
    maxHp: 11 + floor * 2,
    atk: 3 + Math.floor(floor / 3),
    def: 1,
    glyph: "s",
    name: "stone spirit",
    xp: 14,
  };
}

export function spawnItem(rng: () => number, pos: Pos): Item {
  const roll = rng();
  if (roll < 0.35)
    return { ...pos, kind: "potion", glyph: "!", name: "healing draught" };
  if (roll < 0.6)
    return { ...pos, kind: "torch", glyph: "*", name: "pine torch" };
  if (roll < 0.85)
    return { ...pos, kind: "pick", glyph: "/", name: "climbing pick" };
  return { ...pos, kind: "charm", glyph: "?", name: "summit charm" };
}

// --- Field of view: what the hero can see from where they stand. ---
export function computeSeen(
  map: FloorMap,
  hero: Hero,
): boolean[][] {
  const seen: boolean[][] = Array.from({ length: map.h }, () =>
    Array<boolean>(map.w).fill(false),
  );
  const r = hero.sight;
  for (let y = Math.max(0, hero.y - r); y <= Math.min(map.h - 1, hero.y + r); y++) {
    for (let x = Math.max(0, hero.x - r); x <= Math.min(map.w - 1, hero.x + r); x++) {
      const dx = x - hero.x;
      const dy = y - hero.y;
      if (dx * dx + dy * dy > r * r + r) continue;
      if (hasLineOfSight(map, hero.x, hero.y, x, y)) seen[y][x] = true;
    }
  }
  return seen;
}

export function hasLineOfSight(
  map: FloorMap,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0;
  let y = y0;
  for (let guard = 0; guard < 200; guard++) {
    if (x === x1 && y === y1) return true;
    if (!(x === x0 && y === y0) && map.tiles[y][x] === "#") return false;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
  }
  return true;
}

// --- Rendering: the ASCII map, the HUD, and an SVG export of the map. ---
export function renderMap(
  map: FloorMap,
  hero: Hero,
  enemies: Enemy[],
  items: Item[],
  explored: boolean[][],
  seen: boolean[][],
): string[] {
  const lines: string[] = [];
  for (let y = 0; y < map.h; y++) {
    let row = "";
    for (let x = 0; x < map.w; x++) {
      if (!explored[y][x]) {
        row += " ";
        continue;
      }
      if (hero.x === x && hero.y === y) {
        row += "@";
        continue;
      }
      const enemy = enemies.find((e) => e.x === x && e.y === y);
      if (enemy && seen[y][x]) {
        row += enemy.glyph;
        continue;
      }
      const item = items.find((i) => i.x === x && i.y === y);
      if (item && seen[y][x]) {
        row += item.glyph;
        continue;
      }
      const t = map.tiles[y][x];
      if (!seen[y][x] && t === ".") row += ",";
      else row += t;
    }
    lines.push(row);
  }
  return lines;
}

export const COLOR: Record<string, string> = {
  "@": "#ffd75e",
  g: "#7ee787",
  w: "#a5d6ff",
  s: "#d2a8ff",
  B: "#ff7b72",
  "!": "#ff9bce",
  "*": "#ffa657",
  "/": "#e3b341",
  "?": "#79c0ff",
  ">": "#39c5cf",
  "^": "#ffd75e",
  F: "#ff7b72",
  "#": "#6e7681",
  ".": "#c9d1d9",
  ",": "#484f58",
};

export function mapToSvg(
  rows: string[],
  hud: string[],
  title: string,
): string {
  const cw = 9.6;
  const lh = 17;
  const pad = 16;
  const width = Math.ceil(60 * cw + pad * 2);
  const height = Math.ceil((rows.length + hud.length + 2) * lh + pad * 2);
  const esc = (s: string): string =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let body = `<text x="${pad}" y="${pad + lh}" font-family="monospace" font-size="14" fill="#e6edf3">${esc(title)}</text>`;
  rows.forEach((row, yi) => {
    let x = pad;
    let cur: string | null = null;
    let buf = "";
    const flush = () => {
      if (buf.length > 0) {
        body += `<text x="${x.toFixed(1)}" y="${pad + (yi + 2) * lh}" font-family="monospace" font-size="14" fill="${cur ?? "#c9d1d9"}">${esc(buf)}</text>`;
        x += buf.length * cw;
        buf = "";
      }
    };
    for (const ch of row) {
      const c = COLOR[ch] ?? "#c9d1d9";
      if (c !== cur) {
        flush();
        cur = c;
      }
      buf += ch;
    }
    flush();
  });
  hud.forEach((line, i) => {
    body += `<text x="${pad}" y="${pad + (rows.length + 2 + i) * lh}" font-family="monospace" font-size="13" fill="#8b949e">${esc(line)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#0d1117"/>${body}</svg>\n`;
}

export function writeSvg(path: string, rows: string[], hud: string[], title: string): void {
  writeFileSync(path, mapToSvg(rows, hud, title), "utf8");
}

// --- Pathfinding: breadth-first search over walkable tiles. ---
export function bfsPath(
  map: FloorMap,
  from: Pos,
  to: Pos,
  blocked: Set<string>,
  avoidTile?: Tile,
): Pos[] | null {
  const key = (p: Pos): string => `${p.x},${p.y}`;
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map<string, Pos>();
  const seenSet = new Set<string>([key(from)]);
  const queue: Pos[] = [from];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) break;
    if (cur.x === to.x && cur.y === to.y) {
      const path: Pos[] = [];
      let node: Pos | undefined = cur;
      while (node && !(node.x === from.x && node.y === from.y)) {
        path.unshift(node);
        node = prev.get(key(node));
      }
      return path;
    }
    const dirs = [
      { x: 0, y: -1 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ];
    for (const d of dirs) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (nx < 0 || ny < 0 || nx >= map.w || ny >= map.h) continue;
      if (!isWalkable(map.tiles[ny][nx])) continue;
      if (
        avoidTile &&
        map.tiles[ny][nx] === avoidTile &&
        !(nx === to.x && ny === to.y)
      ) {
        continue;
      }
      const k = `${nx},${ny}`;
      if (seenSet.has(k)) continue;
      if (blocked.has(k) && !(nx === to.x && ny === to.y)) continue;
      seenSet.add(k);
      prev.set(k, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}

export interface Game {
  rng: () => number;
  seed: number;
  floor: number;
  map: FloorMap;
  hero: Hero;
  enemies: Enemy[];
  items: Item[];
  explored: boolean[][];
  log: string[];
  turns: number;
  over: boolean;
  won: boolean;
  endReason: string;
  // The hero's committed objective: one target at a time, kept until it is
  // done or gone, so the hero never ping-pongs between two goals whose
  // visibility toggles per tile.
  objective: Objective | null;
}

export function newHero(start: Pos): Hero {
  return {
    ...start,
    hp: 40,
    maxHp: 40,
    atk: 7,
    def: 2,
    level: 1,
    xp: 0,
    potions: 0,
    sight: 8,
    kills: 0,
  };
}

export function enterFloor(game: Game, floor: number): void {
  game.floor = floor;
  game.map = genFloor(game.rng, floor);
  const first = game.map.rooms[0];
  const start = {
    x: first.x + Math.floor(first.w / 2),
    y: first.y + Math.floor(first.h / 2),
  };
  if (floor === 1) {
    game.hero = newHero(start);
  } else {
    game.hero.x = start.x;
    game.hero.y = start.y;
    game.hero.hp = Math.min(game.hero.maxHp, game.hero.hp + 10);
    game.log.push("You catch your breath on the trail down. (+10 HP)");
  }
  game.enemies = [];
  game.items = [];
  const avoid: Pos[] = [start];
  // Keep the landing clear: nothing spawns right on top of the hero.
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      avoid.push({ x: start.x + dx, y: start.y + dy });
    }
  }
  const enemyCount = 4 + floor;
  for (let i = 0; i < enemyCount; i++) {
    const pos = randomFloorPos(game.rng, game.map, avoid);
    game.enemies.push(spawnEnemy(game.rng, floor, pos));
    avoid.push(pos);
  }
  if (floor === 5) {
    // The Mountain Warden waits on the summit.
    const peak = findTile(game.map, "^");
    if (peak) {
      game.enemies.push({
        x: peak.x,
        y: peak.y - 1,
        kind: "warden",
        hp: 30,
        maxHp: 30,
        atk: 5,
        def: 3,
        glyph: "B",
        name: "Mountain Warden",
        xp: 40,
      });
    }
  }
  const itemCount = 4;
  for (let i = 0; i < itemCount; i++) {
    const pos = randomFloorPos(game.rng, game.map, avoid);
    game.items.push(spawnItem(game.rng, pos));
    avoid.push(pos);
  }
  game.explored = Array.from({ length: game.map.h }, () =>
    Array<boolean>(game.map.w).fill(false),
  );
  game.objective = null;
  game.log.push(`— Floor ${floor}: ${floorName(floor)} —`);
}

export function floorName(floor: number): string {
  return [
    "the Pine Trail",
    "the Scree Slopes",
    "the Mist Caves",
    "the Frozen Ridge",
    "the Summit",
  ][floor - 1];
}

export function findTile(map: FloorMap, t: Tile): Pos | null {
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (map.tiles[y][x] === t) return { x, y };
    }
  }
  return null;
}

export function refreshExplored(game: Game): void {
  const seen = computeSeen(game.map, game.hero);
  for (let y = 0; y < game.map.h; y++) {
    for (let x = 0; x < game.map.w; x++) {
      if (seen[y][x]) game.explored[y][x] = true;
    }
  }
}

export function gainXp(game: Game, amount: number): void {
  game.hero.xp += amount;
  const need = game.hero.level * 20;
  if (game.hero.xp >= need) {
    game.hero.level += 1;
    game.hero.xp -= need;
    game.hero.maxHp += 4;
    game.hero.hp = Math.min(game.hero.maxHp, game.hero.hp + 4);
    game.hero.atk += 1;
    game.log.push(
      `You grow stronger — level ${game.hero.level}! (+4 max HP, +1 attack)`,
    );
  }
}

export function applyItem(game: Game, item: Item): void {
  const h = game.hero;
  if (item.kind === "potion") {
    h.hp = Math.min(h.maxHp, h.hp + 16);
    game.log.push(`You drink a healing draught. (+16 HP, now ${h.hp}/${h.maxHp})`);
  } else if (item.kind === "torch") {
    h.sight = Math.min(14, h.sight + 3);
    game.log.push(`You light a pine torch. (sight ${h.sight})`);
  } else if (item.kind === "pick") {
    h.atk += 2;
    game.log.push(`You take up a climbing pick. (attack ${h.atk})`);
  } else {
    h.maxHp += 4;
    h.hp = Math.min(h.maxHp, h.hp + 4);
    game.log.push(`A summit charm warms you. (+4 max HP, now ${h.hp}/${h.maxHp})`);
  }
  h.potions += item.kind === "potion" ? 1 : 0;
}

export function heroStep(game: Game, dx: number, dy: number): void {
  const h = game.hero;
  const nx = h.x + dx;
  const ny = h.y + dy;
  if (nx < 0 || ny < 0 || nx >= game.map.w || ny >= game.map.h) return;
  const tile = game.map.tiles[ny][nx];
  if (!isWalkable(tile)) return;
  const enemy = game.enemies.find((e) => e.x === nx && e.y === ny);
  if (enemy) {
    const dmg = Math.max(1, h.atk - enemy.def + ri(game.rng, 0, 2));
    enemy.hp -= dmg;
    game.log.push(`You strike the ${enemy.name} for ${dmg}. (${Math.max(0, enemy.hp)}/${enemy.maxHp})`);
    if (enemy.hp <= 0) {
      game.enemies = game.enemies.filter((e) => e !== enemy);
      h.kills += 1;
      gainXp(game, enemy.xp);
      game.log.push(`The ${enemy.name} falls. (+${enemy.xp} XP)`);
      if (enemy.kind === "warden") {
        h.hp = Math.min(h.maxHp, h.hp + 12);
        game.log.push(
          "The mountain stills. You catch your breath on the summit. (+12 HP)",
        );
      }
    }
    return;
  }
  h.x = nx;
  h.y = ny;
  const item = game.items.find((i) => i.x === nx && i.y === ny);
  if (item) {
    game.items = game.items.filter((i) => i !== item);
    applyItem(game, item);
  }
  if (tile === ">") {
    game.log.push("You find the trail down and descend...");
    enterFloor(game, game.floor + 1);
    refreshExplored(game);
    return;
  }
  if (tile === "^") {
    const wardenAlive = game.enemies.some((e) => e.kind === "warden");
    if (wardenAlive) {
      game.log.push("The Mountain Warden bars the summit! Defeat it first.");
      h.x -= dx;
      h.y -= dy;
      return;
    }
    game.over = true;
    game.won = true;
    game.endReason = "You plant your flag on the summit. The mountain is yours.";
    return;
  }
}

export function enemiesTurn(game: Game): void {
  const h = game.hero;
  const blocked = new Set<string>(
    game.enemies.map((e) => `${e.x},${e.y}`),
  );
  blocked.add(`${h.x},${h.y}`);
  blocked.add(`${h.x},${h.y}`);
  for (const e of [...game.enemies]) {
    if (game.over) break;
    const dist = Math.max(Math.abs(e.x - h.x), Math.abs(e.y - h.y));
    if (dist === 1) {
      const dmg = Math.max(1, e.atk - h.def + ri(game.rng, 0, 2));
      h.hp -= dmg;
      game.log.push(`The ${e.name} hits you for ${dmg}. (${Math.max(0, h.hp)}/${h.maxHp})`);
      if (h.hp <= 0) {
        game.over = true;
        game.won = false;
        game.endReason = `Slain by a ${e.name} on floor ${game.floor}. The mountain keeps you.`;
      }
      continue;
    }
    let step: Pos | null = null;
    if (dist <= 8) {
      const path = bfsPath(game.map, e, { x: h.x, y: h.y }, blocked);
      if (path && path.length > 1) step = path[0];
      else if (path && path.length === 1) step = null;
    } else {
      const dirs = [
        { x: 0, y: -1 },
        { x: 0, y: 1 },
        { x: -1, y: 0 },
        { x: 1, y: 0 },
      ];
      const d = pick(game.rng, dirs);
      const nx = e.x + d.x;
      const ny = e.y + d.y;
      if (
        nx >= 0 && ny >= 0 && nx < game.map.w && ny < game.map.h &&
        isWalkable(game.map.tiles[ny][nx]) &&
        !blocked.has(`${nx},${ny}`)
      ) {
        step = { x: nx, y: ny };
      }
    }
    if (step) {
      blocked.delete(`${e.x},${e.y}`);
      e.x = step.x;
      e.y = step.y;
      blocked.add(`${e.x},${e.y}`);
    }
  }
}

// --- Autoplay: a steady climber with one committed objective at a time. ---
// The hero picks a single objective — the Warden on the summit floor, a
// potion when hurt, the nearest item, a visible enemy, or the stairs — and
// sticks to it until it is done or gone. Switching targets every turn made
// the hero ping-pong between two goals whose visibility toggled per tile.
export interface Objective {
  kind: "item" | "enemy" | "goal" | "warden";
  x: number;
  y: number;
}

export function autoplayStep(game: Game): void {
  const h = game.hero;
  const blocked = new Set<string>();
  const wardenAlive =
    game.floor === 5 && game.enemies.some((e) => e.kind === "warden");
  const avoidPeak: Tile | undefined = wardenAlive ? "^" : undefined;
  const byDist = (a: Pos, b: Pos): number =>
    Math.abs(a.x - h.x) + Math.abs(a.y - h.y) -
    (Math.abs(b.x - h.x) + Math.abs(b.y - h.y));
  const spotsNextTo = (p: Pos): Pos[] =>
    [
      { x: p.x + 1, y: p.y },
      { x: p.x - 1, y: p.y },
      { x: p.x, y: p.y + 1 },
      { x: p.x, y: p.y - 1 },
    ].filter(
      (q) =>
        q.x >= 0 && q.y >= 0 && q.x < game.map.w && q.y < game.map.h &&
        isWalkable(game.map.tiles[q.y][q.x]) &&
        game.map.tiles[q.y][q.x] !== "^",
    );
  const stepToward = (to: Pos): boolean => {
    const path = bfsPath(game.map, h, to, blocked, avoidPeak);
    if (path && path.length > 0) {
      heroStep(game, Math.sign(path[0].x - h.x), Math.sign(path[0].y - h.y));
      return true;
    }
    return false;
  };

  // 1. Attack anything right next to you.
  const adj = game.enemies.find(
    (e) => Math.max(Math.abs(e.x - h.x), Math.abs(e.y - h.y)) === 1,
  );
  if (adj) {
    heroStep(game, Math.sign(adj.x - h.x), Math.sign(adj.y - h.y));
    return;
  }

  // 2. Drop a committed objective that no longer exists — or a fight the
  // hero can no longer afford. A hero at critical health breaks off a
  // hunt and runs for the stairs instead of dying on the spot.
  const obj = game.objective;
  if (obj) {
    if (
      obj.kind === "item" &&
      !game.items.some((i) => i.x === obj.x && i.y === obj.y)
    ) {
      game.objective = null;
    } else if (
      obj.kind === "enemy" &&
      (!game.enemies.some((e) => e.x === obj.x && e.y === obj.y) ||
        h.hp <= h.maxHp * 0.3)
    ) {
      game.objective = null;
    } else if (
      obj.kind === "warden" &&
      !game.enemies.some((e) => e.x === obj.x && e.y === obj.y)
    ) {
      game.objective = null;
    }
  }

  // 3. Choose a fresh objective: a potion when hurt, the Warden on the
  // summit floor, then the nearest item, a visible enemy, the stairs.
  // At critical health the hero stops hunting and runs for the stairs
  // (descending heals) instead of picking a new fight.
  if (!game.objective) {
    const seen = computeSeen(game.map, h);
    const warden = game.enemies.find((e) => e.kind === "warden");
    const visibleItems = game.items.filter((i) => seen[i.y][i.x]);
    visibleItems.sort(byDist);
    const potion = visibleItems.find((i) => i.kind === "potion");
    const critical = h.hp <= h.maxHp * 0.3;
    if (potion && h.hp <= h.maxHp * 0.6) {
      game.objective = { kind: "item", x: potion.x, y: potion.y };
    } else if (wardenAlive && warden) {
      game.objective = { kind: "warden", x: warden.x, y: warden.y };
    } else if (!critical && visibleItems.length > 0) {
      game.objective = {
        kind: "item",
        x: visibleItems[0].x,
        y: visibleItems[0].y,
      };
    } else if (h.hp > h.maxHp * 0.4 && game.floor < 5) {
      const visibleEnemies = game.enemies.filter((e) => seen[e.y][e.x]);
      visibleEnemies.sort(byDist);
      if (visibleEnemies.length > 0) {
        game.objective = {
          kind: "enemy",
          x: visibleEnemies[0].x,
          y: visibleEnemies[0].y,
        };
      }
    }
    if (!game.objective) {
      const goal =
        game.floor < 5 ? findTile(game.map, ">") : findTile(game.map, "^");
      if (goal) game.objective = { kind: "goal", x: goal.x, y: goal.y };
    }
  }

  // 4. Pursue the objective. For a foe, step to a tile next to it; the
  // bump is the attack.
  const o = game.objective;
  if (o) {
    if (o.kind === "item" || o.kind === "goal") {
      if (stepToward(o)) return;
      game.objective = null;
    } else {
      for (const spot of spotsNextTo(o)) {
        if (stepToward(spot)) return;
      }
      game.objective = null;
    }
  }

  // 5. Nothing to pursue: go clear the nearest foe anywhere on the floor,
  // else wander one step instead of waiting forever.
  const foes = [...game.enemies].sort(byDist);
  for (const foe of foes) {
    for (const spot of spotsNextTo(foe)) {
      if (stepToward(spot)) return;
    }
  }
  const dirs = [
    { x: 0, y: -1 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 1, y: 0 },
  ].filter(
    (d) =>
      h.x + d.x >= 0 && h.y + d.y >= 0 && h.x + d.x < game.map.w &&
      h.y + d.y < game.map.h &&
      isWalkable(game.map.tiles[h.y + d.y][h.x + d.x]),
  );
  if (dirs.length > 0) {
    const d = dirs[ri(game.rng, 0, dirs.length - 1)];
    heroStep(game, d.x, d.y);
  }
}

export function hudLines(game: Game): string[] {
  const h = game.hero;
  const bar = (cur: number, max: number, n: number): string => {
    const safe = Math.max(0, Math.min(max, cur));
    const filled = Math.round((safe / max) * n);
    return "█".repeat(filled) + "░".repeat(n - filled);
  };
  return [
    `HP ${bar(h.hp, h.maxHp, 12)} ${Math.max(0, h.hp)}/${h.maxHp}   ATK ${h.atk}  DEF ${h.def}  LV ${h.level}  XP ${h.xp}/${h.level * 20}`,
    `Floor ${game.floor}/5 — ${floorName(game.floor)}   Kills ${h.kills}   Turns ${game.turns}   Sight ${h.sight}`,
  ];
}

export function printSnapshot(game: Game, heading: string): void {
  refreshExplored(game);
  const seen = computeSeen(game.map, game.hero);
  const rows = renderMap(
    game.map,
    game.hero,
    game.enemies,
    game.items,
    game.explored,
    seen,
  );
  console.log(`\n${heading}`);
  console.log("+" + "-".repeat(game.map.w) + "+");
  for (const row of rows) console.log(`|${row}|`);
  console.log("+" + "-".repeat(game.map.w) + "+");
  for (const line of hudLines(game)) console.log(line);
  const recent = game.log.slice(-6);
  for (const line of recent) console.log(`  ${line}`);
}

export function runAutoplay(seed: number, svgPath?: string): Game {
  const rng = mulberry32(seed);
  const game: Game = {
    rng,
    seed,
    floor: 1,
    map: genFloor(rng, 1),
    hero: newHero({ x: 1, y: 1 }),
    enemies: [],
    items: [],
    explored: [],
    log: [],
    turns: 0,
    over: false,
    won: false,
    endReason: "",
    objective: null,
  };
  enterFloor(game, 1);
  refreshExplored(game);
  console.log("WHEN THE MOUNTAIN CALLS — an ASCII roguelike");
  console.log("Climb five floors, defeat the Mountain Warden, plant your flag.");
  console.log("@ you   g goblin   w wolf   s spirit   B Warden   ! potion   * torch   / pick   ? charm   > stairs   ^ summit");
  printSnapshot(game, `Floor 1: ${floorName(1)}`);
  let lastFloor = 1;
  const MAX_TURNS = 3000;
  while (!game.over && game.turns < MAX_TURNS) {
    game.turns += 1;
    autoplayStep(game);
    if (game.over) break;
    enemiesTurn(game);
    refreshExplored(game);
    if (game.floor !== lastFloor) {
      lastFloor = game.floor;
      printSnapshot(game, `Floor ${game.floor}: ${floorName(game.floor)}`);
    }
  }
  if (!game.over) {
    game.over = true;
    game.won = false;
    game.endReason = "Lost in the mountain mists after 3000 turns.";
  }
  printSnapshot(game, game.won ? "THE SUMMIT" : "THE MOUNTAIN KEEPS YOU");
  console.log(`\n${game.endReason}`);
  console.log(
    `RESULT: ${game.won ? "WIN" : "LOSS"}  |  turns ${game.turns}  |  floor ${game.floor}/5  |  kills ${game.hero.kills}  |  level ${game.hero.level}  |  seed ${seed}`,
  );
  if (svgPath) {
    refreshExplored(game);
    const seen = computeSeen(game.map, game.hero);
    const rows = renderMap(
      game.map,
      game.hero,
      game.enemies,
      game.items,
      game.explored,
      seen,
    );
    writeSvg(svgPath, rows, hudLines(game), "When the Mountain Calls — final map");
    console.log(`Screenshot saved to ${svgPath}`);
  }
  return game;
}

// --- Interactive play: WASD / arrow keys, '.' to wait, 'q' to quit. ---
export function runInteractive(seed: number): void {
  const rng = mulberry32(seed);
  const game: Game = {
    rng,
    seed,
    floor: 1,
    map: genFloor(rng, 1),
    hero: newHero({ x: 1, y: 1 }),
    enemies: [],
    items: [],
    explored: [],
    log: [],
    turns: 0,
    over: false,
    won: false,
    endReason: "",
    objective: null,
  };
  enterFloor(game, 1);
  refreshExplored(game);
  const draw = (): void => {
    process.stdout.write("\x1b[2J\x1b[H");
    console.log("WHEN THE MOUNTAIN CALLS — WASD/arrows to move, . to wait, q to quit");
    printSnapshot(game, `Floor ${game.floor}: ${floorName(game.floor)}`);
  };
  draw();
  const stdin = process.stdin;
  stdin.setRawMode?.(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  let pendingEscape = "";
  stdin.on("data", (chunk: string) => {
    for (const ch of chunk) {
      if (pendingEscape.length > 0) {
        pendingEscape += ch;
        if (pendingEscape === "\x1b[A") {
          heroStep(game, 0, -1);
          pendingEscape = "";
        } else if (pendingEscape === "\x1b[B") {
          heroStep(game, 0, 1);
          pendingEscape = "";
        } else if (pendingEscape === "\x1b[C") {
          heroStep(game, 1, 0);
          pendingEscape = "";
        } else if (pendingEscape === "\x1b[D") {
          heroStep(game, -1, 0);
          pendingEscape = "";
        }
        if (pendingEscape.length >= 3) pendingEscape = "";
        continue;
      }
      if (ch === "\x1b") {
        pendingEscape = ch;
        continue;
      }
      if (ch === "q" || ch === "\u0003") {
        stdin.setRawMode?.(false);
        stdin.pause();
        console.log("\nYou turn back down the trail. The mountain waits.");
        process.exit(0);
      }
      const moves: Record<string, [number, number]> = {
        w: [0, -1],
        s: [0, 1],
        a: [-1, 0],
        d: [1, 0],
        ".": [0, 0],
      };
      const mv = moves[ch];
      if (mv && !game.over) {
        game.turns += 1;
        if (mv[0] !== 0 || mv[1] !== 0) heroStep(game, mv[0], mv[1]);
        if (!game.over) enemiesTurn(game);
        refreshExplored(game);
        draw();
        if (game.over) {
          stdin.setRawMode?.(false);
          stdin.pause();
          console.log(`\n${game.endReason}`);
          console.log(
            `RESULT: ${game.won ? "WIN" : "LOSS"}  |  turns ${game.turns}  |  floor ${game.floor}/5  |  kills ${game.hero.kills}  |  level ${game.hero.level}`,
          );
          process.exit(0);
        }
      }
    }
  });
}

export function parseArgs(argv: string[]): {
  seed: number;
  play: boolean;
  svg?: string;
} {
  let seed = 20261216;
  let play = false;
  let svg: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--seed" && argv[i + 1]) {
      seed = Number.parseInt(argv[i + 1], 10) || seed;
      i++;
    } else if (argv[i] === "--play") {
      play = true;
    } else if (argv[i] === "--svg" && argv[i + 1]) {
      svg = argv[i + 1];
      i++;
    }
  }
  return { seed, play, svg };
}

export function main(): void {
  const { seed, play, svg } = parseArgs(process.argv.slice(2));
  if (play) {
    if (!process.stdin.isTTY) {
      console.error("--play needs a terminal. Run without --play for the autoplay demo.");
      process.exit(2);
    }
    runInteractive(seed);
  } else {
    runAutoplay(seed, svg);
  }
}

main();

