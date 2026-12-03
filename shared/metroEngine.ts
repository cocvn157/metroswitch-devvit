export type Dir = 'N' | 'E' | 'S' | 'W';

export type LineId = 'red' | 'teal' | 'gold';

export type Difficulty = 'easy' | 'daily' | 'master';

export type FixedShape =
  | 'straight_h'
  | 'straight_v'
  | 'curve_ne'
  | 'curve_nw'
  | 'curve_se'
  | 'curve_sw'
  | 'diamond';

export type TileDef =
  | { kind: 'empty'; locked: true }
  | { kind: 'pillar'; locked: true }
  | { kind: 'fixed'; locked: true; shape: FixedShape }
  | {
      kind: 'turnout';
      locked: false;
      stem: Dir;
      branch0: Dir;
      branch1: Dir;
      initialState: 0 | 1;
    }
  | {
      kind: 'double_curve';
      locked: false;
      initialState: 0 | 1;
    }
  | {
      kind: 'cross_switch';
      locked: false;
      altMode: 'nw_se' | 'ne_sw';
      initialState: 0 | 1;
    };

export interface PortalSpec {
  row: number;
  col: number;
  edge: Dir;
  stationCode: string;
}

export interface LineSpec {
  id: LineId;
  name: string;
  code: 'R' | 'T' | 'G';
  color: string;
  softColor: string;
  start: PortalSpec;
  terminal: PortalSpec;
}

export interface Coord {
  row: number;
  col: number;
}

export interface MetroPuzzle {
  id: string;
  dateKey: string;
  puzzleNumber: number;
  difficulty: Difficulty;
  size: number;
  parMoves: number;
  switchCoords: Coord[];
  grid: TileDef[][];
  lines: Record<LineId, LineSpec>;
  solutionCount: number;
}

export interface TraceStep {
  tick: number;
  row: number;
  col: number;
  entryEdge: Dir;
  exitEdge: Dir;
}

export interface LineTrace {
  id: LineId;
  arrived: boolean;
  arrivedTick: number | null;
  derailed: boolean;
  collided: boolean;
  failReason: string | null;
  failCoord: Coord | null;
  steps: TraceStep[];
}

export interface CollisionEvent {
  tick: number;
  row: number;
  col: number;
  lines: LineId[];
  kind: 'vertex' | 'headon';
}

export interface SimulationResult {
  isSolved: boolean;
  arrivedCount: number;
  maxTick: number;
  collisions: CollisionEvent[];
  lines: Record<LineId, LineTrace>;
}

export interface SmartHint {
  row: number;
  col: number;
  targetState: 0 | 1;
  remainingOptimalMoves: number;
  coordLabel: string;
  explanation: string;
}

export const BOARD_SIZE = 6;

export const LINE_IDS: readonly LineId[] = ['red', 'teal', 'gold'] as const;

export const LINE_META: Record<
  LineId,
  { name: string; code: 'R' | 'T' | 'G'; color: string; softColor: string }
> = {
  red: {
    name: 'Express Red',
    code: 'R',
    color: '#DC2626',
    softColor: '#FEE2E2',
  },
  teal: {
    name: 'Circle Teal',
    code: 'T',
    color: '#0D9488',
    softColor: '#CCFBF1',
  },
  gold: {
    name: 'Shuttle Gold',
    code: 'G',
    color: '#D97706',
    softColor: '#FEF3C7',
  },
};

export const OPPOSITE_DIR: Record<Dir, Dir> = {
  N: 'S',
  S: 'N',
  E: 'W',
  W: 'E',
};

export const DIR_DELTA: Record<Dir, readonly [number, number]> = {
  N: [-1, 0],
  E: [0, 1],
  S: [1, 0],
  W: [0, -1],
};

const ALL_DIRS: readonly Dir[] = ['N', 'E', 'S', 'W'] as const;

// Epoch: 2026-11-01 UTC -> MetroSwitch #1
const EPOCH_UTC_MS = Date.UTC(2026, 10, 1);

export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPrevUtcDateKey(dateKey: string, daysBack = 1): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - daysBack));
  return getUtcDateKey(dt);
}

export function getRecentUtcDateKeys(days = 7, fromDateKey?: string): string[] {
  const anchor = fromDateKey ?? getUtcDateKey();
  const keys: string[] = [];
  for (let i = 0; i < days; i++) {
    keys.push(getPrevUtcDateKey(anchor, i));
  }
  return keys;
}

export function getPuzzleNumberFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const current = Date.UTC(y, m - 1, d);
  const diffDays = Math.floor((current - EPOCH_UTC_MS) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

export function formatCoordLabel(row: number, col: number): string {
  const colChar = String.fromCharCode(65 + col);
  return `${colChar}${row + 1}`;
}

export function formatElapsedTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function cloneSwitchGrid(grid: number[][]): number[][] {
  return grid.map((row) => [...row]);
}

export function extractInitialSwitchStates(puzzle: MetroPuzzle): number[][] {
  return puzzle.grid.map((row) =>
    row.map((tile) => (tile.locked ? 0 : tile.initialState))
  );
}

export function getTileConnections(tile: TileDef, state: number): Array<[Dir, Dir]> {
  switch (tile.kind) {
    case 'empty':
    case 'pillar':
      return [];
    case 'fixed':
      switch (tile.shape) {
        case 'straight_h':
          return [['W', 'E']];
        case 'straight_v':
          return [['N', 'S']];
        case 'curve_ne':
          return [['N', 'E']];
        case 'curve_nw':
          return [['N', 'W']];
        case 'curve_se':
          return [['S', 'E']];
        case 'curve_sw':
          return [['S', 'W']];
        case 'diamond':
          return [
            ['N', 'S'],
            ['W', 'E'],
          ];
      }
    case 'turnout':
      return state === 0 ? [[tile.stem, tile.branch0]] : [[tile.stem, tile.branch1]];
    case 'double_curve':
      return state === 0
        ? [
            ['N', 'E'],
            ['S', 'W'],
          ]
        : [
            ['N', 'W'],
            ['S', 'E'],
          ];
    case 'cross_switch':
      if (state === 0) {
        return [
          ['N', 'S'],
          ['W', 'E'],
        ];
      }
      return tile.altMode === 'nw_se'
        ? [
            ['N', 'W'],
            ['S', 'E'],
          ]
        : [
            ['N', 'E'],
            ['S', 'W'],
          ];
  }
}

export function getExitEdgeForTile(
  tile: TileDef,
  state: number,
  entryEdge: Dir
): Dir | null {
  const conns = getTileConnections(tile, state);
  for (const [a, b] of conns) {
    if (a === entryEdge) return b;
    if (b === entryEdge) return a;
  }
  return null;
}

export function simulateMetro(
  puzzle: MetroPuzzle,
  switchStates: number[][]
): SimulationResult {
  const size = puzzle.size;
  const maxAllowedTicks = size * size;

  interface Runner {
    id: LineId;
    active: boolean;
    arrived: boolean;
    arrivedTick: number | null;
    derailed: boolean;
    collided: boolean;
    failReason: string | null;
    failCoord: Coord | null;
    nextRow: number;
    nextCol: number;
    nextEntry: Dir;
    steps: TraceStep[];
    visited: Set<string>;
  }

  const runners: Record<LineId, Runner> = {
    red: createRunner(puzzle.lines.red),
    teal: createRunner(puzzle.lines.teal),
    gold: createRunner(puzzle.lines.gold),
  };

  function createRunner(spec: LineSpec): Runner {
    return {
      id: spec.id,
      active: true,
      arrived: false,
      arrivedTick: null,
      derailed: false,
      collided: false,
      failReason: null,
      failCoord: null,
      nextRow: spec.start.row,
      nextCol: spec.start.col,
      nextEntry: spec.start.edge,
      steps: [],
      visited: new Set<string>(),
    };
  }

  const collisions: CollisionEvent[] = [];
  let maxTick = 0;

  for (let tick = 1; tick <= maxAllowedTicks; tick++) {
    const activeIds = LINE_IDS.filter((id) => runners[id].active);
    if (activeIds.length === 0) break;
    maxTick = tick;

    const tickPositions = new Map<string, LineId[]>();

    for (const id of activeIds) {
      const r = runners[id];
      const row = r.nextRow;
      const col = r.nextCol;
      const entry = r.nextEntry;

      const posKey = `${row},${col}`;
      const occupants = tickPositions.get(posKey) ?? [];
      occupants.push(id);
      tickPositions.set(posKey, occupants);

      const tile = puzzle.grid[row][col];
      const st = switchStates[row]?.[col] ?? 0;
      const exit = getExitEdgeForTile(tile, st, entry);

      if (!exit) {
        r.derailed = true;
        r.active = false;
        r.failCoord = { row, col };
        r.failReason =
          tile.kind === 'pillar'
            ? `Maintenance pillar at ${formatCoordLabel(row, col)}`
            : `Open switch or dead rail at ${formatCoordLabel(row, col)}`;
        r.steps.push({ tick, row, col, entryEdge: entry, exitEdge: entry });
      } else {
        r.steps.push({ tick, row, col, entryEdge: entry, exitEdge: exit });
      }
    }

    // 1. Vertex collision check (two or more trains in same cell on same tick)
    for (const [posKey, occ] of tickPositions.entries()) {
      if (occ.length >= 2) {
        const [rStr, cStr] = posKey.split(',');
        const row = Number(rStr);
        const col = Number(cStr);
        collisions.push({
          tick,
          row,
          col,
          lines: [...occ],
          kind: 'vertex',
        });
        for (const id of occ) {
          const r = runners[id];
          r.collided = true;
          r.active = false;
          r.failCoord = { row, col };
          r.failReason = `Junction collision at ${formatCoordLabel(row, col)} (Tick ${tick})`;
        }
      }
    }

    // 2. Head-on swap collision check between tick-1 and tick
    if (tick >= 2) {
      for (let i = 0; i < activeIds.length; i++) {
        for (let j = i + 1; j < activeIds.length; j++) {
          const a = runners[activeIds[i]];
          const b = runners[activeIds[j]];
          if (a.collided || b.collided) continue;
          const aPrev = a.steps[tick - 2];
          const aCurr = a.steps[tick - 1];
          const bPrev = b.steps[tick - 2];
          const bCurr = b.steps[tick - 1];
          if (
            aPrev &&
            aCurr &&
            bPrev &&
            bCurr &&
            aPrev.row === bCurr.row &&
            aPrev.col === bCurr.col &&
            aCurr.row === bPrev.row &&
            aCurr.col === bPrev.col
          ) {
            collisions.push({
              tick,
              row: aCurr.row,
              col: aCurr.col,
              lines: [a.id, b.id],
              kind: 'headon',
            });
            a.collided = true;
            a.active = false;
            a.failCoord = { row: aCurr.row, col: aCurr.col };
            a.failReason = `Head-on collision at ${formatCoordLabel(aCurr.row, aCurr.col)} (Tick ${tick})`;
            b.collided = true;
            b.active = false;
            b.failCoord = { row: bCurr.row, col: bCurr.col };
            b.failReason = `Head-on collision at ${formatCoordLabel(bCurr.row, bCurr.col)} (Tick ${tick})`;
          }
        }
      }
    }

    // 3. Advance surviving active trains
    for (const id of activeIds) {
      const r = runners[id];
      if (!r.active) continue;
      const last = r.steps[r.steps.length - 1];
      const term = puzzle.lines[id].terminal;

      if (last.row === term.row && last.col === term.col && last.exitEdge === term.edge) {
        r.arrived = true;
        r.arrivedTick = tick;
        r.active = false;
        continue;
      }

      const [dr, dc] = DIR_DELTA[last.exitEdge];
      const nr = last.row + dr;
      const nc = last.col + dc;

      if (nr < 0 || nr >= size || nc < 0 || nc >= size) {
        r.derailed = true;
        r.active = false;
        r.failCoord = { row: last.row, col: last.col };
        r.failReason = `Exited wrong perimeter gate at ${formatCoordLabel(last.row, last.col)}`;
        continue;
      }

      const nextEntry = OPPOSITE_DIR[last.exitEdge];
      const visitKey = `${nr},${nc},${nextEntry}`;
      if (r.visited.has(visitKey)) {
        r.derailed = true;
        r.active = false;
        r.failCoord = { row: nr, col: nc };
        r.failReason = `Track loop at ${formatCoordLabel(nr, nc)}`;
        continue;
      }
      r.visited.add(visitKey);
      r.nextRow = nr;
      r.nextCol = nc;
      r.nextEntry = nextEntry;
    }
  }

  // If any train didn't finish within maxAllowedTicks, mark stalled
  for (const id of LINE_IDS) {
    const r = runners[id];
    if (r.active) {
      r.derailed = true;
      r.active = false;
      const last = r.steps[r.steps.length - 1];
      r.failCoord = last ? { row: last.row, col: last.col } : null;
      r.failReason = 'Route exceeded maximum track length';
    }
  }

  const arrivedCount = LINE_IDS.filter(
    (id) => runners[id].arrived && !runners[id].collided && !runners[id].derailed
  ).length;
  const isSolved = arrivedCount === 3 && collisions.length === 0;

  return {
    isSolved,
    arrivedCount,
    maxTick,
    collisions,
    lines: {
      red: toLineTrace(runners.red),
      teal: toLineTrace(runners.teal),
      gold: toLineTrace(runners.gold),
    },
  };

  function toLineTrace(r: Runner): LineTrace {
    return {
      id: r.id,
      arrived: r.arrived,
      arrivedTick: r.arrivedTick,
      derailed: r.derailed,
      collided: r.collided,
      failReason: r.failReason,
      failCoord: r.failCoord,
      steps: r.steps,
    };
  }
}

export function verifyMetroSolution(
  puzzle: MetroPuzzle,
  switchStates: number[][]
): { valid: boolean; reason: string | null; result: SimulationResult } {
  const result = simulateMetro(puzzle, switchStates);
  if (result.isSolved) {
    return { valid: true, reason: null, result };
  }
  if (result.collisions.length > 0) {
    const c = result.collisions[0];
    return {
      valid: false,
      reason: `Collision at ${formatCoordLabel(c.row, c.col)} on tick ${c.tick}`,
      result,
    };
  }
  for (const id of LINE_IDS) {
    if (!result.lines[id].arrived) {
      return {
        valid: false,
        reason: result.lines[id].failReason ?? `${LINE_META[id].name} did not reach terminal`,
        result,
      };
    }
  }
  return { valid: false, reason: 'Invalid track state', result };
}

function maskToGrid(puzzle: MetroPuzzle, mask: number): number[][] {
  const grid = Array.from({ length: puzzle.size }, () =>
    Array.from({ length: puzzle.size }, () => 0)
  );
  for (let i = 0; i < puzzle.switchCoords.length; i++) {
    const { row, col } = puzzle.switchCoords[i];
    grid[row][col] = (mask >> i) & 1;
  }
  return grid;
}

function gridToMask(puzzle: MetroPuzzle, states: number[][]): number {
  let mask = 0;
  for (let i = 0; i < puzzle.switchCoords.length; i++) {
    const { row, col } = puzzle.switchCoords[i];
    if ((states[row]?.[col] ?? 0) === 1) {
      mask |= 1 << i;
    }
  }
  return mask;
}

function popcount(n: number): number {
  let x = n >>> 0;
  let c = 0;
  while (x > 0) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

export function findAllValidSolutionMasks(puzzle: MetroPuzzle): number[] {
  const count = puzzle.switchCoords.length;
  const total = 1 << count;
  const solutions: number[] = [];
  const stateGrid = Array.from({ length: puzzle.size }, () =>
    Array.from({ length: puzzle.size }, () => 0)
  );

  for (let mask = 0; mask < total; mask++) {
    for (let i = 0; i < count; i++) {
      const { row, col } = puzzle.switchCoords[i];
      stateGrid[row][col] = (mask >> i) & 1;
    }
    const sim = simulateMetro(puzzle, stateGrid);
    if (sim.isSolved) {
      solutions.push(mask);
    }
  }
  return solutions;
}

export function solveMinimumSwitches(
  puzzle: MetroPuzzle,
  fromStates?: number[][]
): { solvable: boolean; minMoves: number; targetMask: number | null; solutionCount: number } {
  const solutions = findAllValidSolutionMasks(puzzle);
  if (solutions.length === 0) {
    return { solvable: false, minMoves: Infinity, targetMask: null, solutionCount: 0 };
  }
  const currentMask = fromStates
    ? gridToMask(puzzle, fromStates)
    : gridToMask(puzzle, extractInitialSwitchStates(puzzle));

  let bestMask = solutions[0];
  let bestDist = Infinity;
  for (const sol of solutions) {
    const dist = popcount(currentMask ^ sol);
    if (dist < bestDist) {
      bestDist = dist;
      bestMask = sol;
    }
  }
  return {
    solvable: true,
    minMoves: bestDist,
    targetMask: bestMask,
    solutionCount: solutions.length,
  };
}

export function getSmartHint(
  puzzle: MetroPuzzle,
  currentStates: number[][]
): SmartHint | null {
  const solved = solveMinimumSwitches(puzzle, currentStates);
  if (!solved.solvable || solved.targetMask === null || solved.minMoves === 0) {
    return null;
  }

  const currentMask = gridToMask(puzzle, currentStates);
  const diff = currentMask ^ solved.targetMask;

  // Prefer hinting a switch that currently impacts a failing or colliding line
  const currentSim = simulateMetro(puzzle, currentStates);
  const priorityCoords = new Set<string>();
  for (const colEvent of currentSim.collisions) {
    priorityCoords.add(`${colEvent.row},${colEvent.col}`);
  }
  for (const id of LINE_IDS) {
    const trace = currentSim.lines[id];
    if (!trace.arrived) {
      for (const s of trace.steps) {
        priorityCoords.add(`${s.row},${s.col}`);
      }
      if (trace.failCoord) {
        priorityCoords.add(`${trace.failCoord.row},${trace.failCoord.col}`);
      }
    }
  }

  let chosenIdx = -1;
  for (let i = 0; i < puzzle.switchCoords.length; i++) {
    if (((diff >> i) & 1) === 1) {
      const coord = puzzle.switchCoords[i];
      if (priorityCoords.has(`${coord.row},${coord.col}`)) {
        chosenIdx = i;
        break;
      }
      if (chosenIdx === -1) chosenIdx = i;
    }
  }

  if (chosenIdx === -1) return null;
  const { row, col } = puzzle.switchCoords[chosenIdx];
  const targetState = ((solved.targetMask >> chosenIdx) & 1) as 0 | 1;
  const tile = puzzle.grid[row][col];
  const coordLabel = formatCoordLabel(row, col);

  let actionDesc = 'Toggle switch';
  if (tile.kind === 'turnout') {
    actionDesc = `Switch turnout at ${coordLabel} toward ${targetState === 0 ? tile.branch0 : tile.branch1}`;
  } else if (tile.kind === 'double_curve') {
    actionDesc = `Rotate dual-elbow at ${coordLabel}`;
  } else if (tile.kind === 'cross_switch') {
    actionDesc =
      targetState === 0
        ? `Align diamond crossover at ${coordLabel}`
        : `Divert crossover at ${coordLabel}`;
  }

  return {
    row,
    col,
    targetState,
    remainingOptimalMoves: solved.minMoves,
    coordLabel,
    explanation: `${actionDesc} (${solved.minMoves} ${solved.minMoves === 1 ? 'move' : 'moves'} to route all lines)`,
  };
}

export function buildSpoilerFreeShareCard(params: {
  puzzle: MetroPuzzle;
  movesUsed: number;
  hintsUsed: number;
  elapsedSec: number;
  streak: number;
  simulation: SimulationResult;
}): string {
  const { puzzle, movesUsed, hintsUsed, elapsedSec, streak, simulation } = params;
  const label =
    puzzle.difficulty === 'daily'
      ? `MetroSwitch #${puzzle.puzzleNumber}`
      : `MetroSwitch Practice (${puzzle.difficulty.toUpperCase()})`;

  const parStatus =
    movesUsed <= puzzle.parMoves ? `Par ${movesUsed}/${puzzle.parMoves}` : `Moves ${movesUsed}/${puzzle.parMoves}`;
  const collisionCount = simulation.collisions.length;

  const lineSummary = LINE_IDS.map((id) => {
    const meta = LINE_META[id];
    const trace = simulation.lines[id];
    const ticks = trace.arrivedTick ?? '-';
    const mark = trace.arrived && !trace.collided ? 'OK' : 'X';
    return `${meta.code}:${ticks}t[${mark}]`;
  }).join(' ');

  const hintPart = hintsUsed === 0 ? '0 Hints' : `${hintsUsed} ${hintsUsed === 1 ? 'Hint' : 'Hints'}`;
  const streakPart = puzzle.difficulty === 'daily' && streak > 0 ? ` · ${streak}d Streak` : '';

  return [
    `${label} · ${parStatus} · ${collisionCount} Collision`,
    `${lineSummary} · ${formatElapsedTime(elapsedSec)} · ${hintPart}${streakPart}`,
    `Play on r/MetroSwitchDaily`,
  ].join('\n');
}

// ============================================================================
// Deterministic Seeded PRNG & Procedural 6x6 Subway Map Generator
// ============================================================================

function hashSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace<T>(arr: T[], rng: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

interface PerimeterGate {
  row: number;
  col: number;
  edge: Dir;
}

function getAllPerimeterGates(): PerimeterGate[] {
  const gates: PerimeterGate[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    gates.push({ row: 0, col: i, edge: 'N' });
    gates.push({ row: BOARD_SIZE - 1, col: i, edge: 'S' });
    gates.push({ row: i, col: 0, edge: 'W' });
    gates.push({ row: i, col: BOARD_SIZE - 1, edge: 'E' });
  }
  return gates;
}

function curveShapeFromEdges(a: Dir, b: Dir): FixedShape {
  const pair = [a, b].sort().join('');
  if (pair === 'NS') return 'straight_v';
  if (pair === 'EW') return 'straight_h';
  if (pair === 'EN') return 'curve_ne';
  if (pair === 'NW') return 'curve_nw';
  if (pair === 'ES') return 'curve_se';
  return 'curve_sw';
}

interface PathCell {
  row: number;
  col: number;
  entry: Dir;
  exit: Dir;
  tick: number;
}

function canCoexistInCell(
  existing: Array<{ entry: Dir; exit: Dir; tick: number }>,
  entry: Dir,
  exit: Dir,
  tick: number
): boolean {
  if (existing.length === 0) return true;
  if (existing.length >= 2) return false;
  const first = existing[0];
  if (first.tick === tick) return false;
  const used = new Set<Dir>([first.entry, first.exit, entry, exit]);
  // Must use all 4 distinct edges so tile is a valid diamond or double_curve
  return used.size === 4;
}

function carveSinglePath(
  start: PerimeterGate,
  terminal: PerimeterGate,
  occupied: Map<string, Array<{ lineIdx: number; entry: Dir; exit: Dir; tick: number }>>,
  _lineIdx: number,
  rng: () => number,
  minLen: number,
  maxLen: number
): PathCell[] | null {
  interface Frame {
    row: number;
    col: number;
    entry: Dir;
    tick: number;
    cells: PathCell[];
    visitedCells: Set<string>;
  }

  const stack: Frame[] = [
    {
      row: start.row,
      col: start.col,
      entry: start.edge,
      tick: 1,
      cells: [],
      visitedCells: new Set([`${start.row},${start.col}`]),
    },
  ];

  let iterations = 0;
  while (stack.length > 0 && iterations < 400) {
    iterations++;
    const cur = stack.pop()!;
    const { row, col, entry, tick } = cur;

    if (row === terminal.row && col === terminal.col) {
      if (
        entry !== terminal.edge &&
        tick >= minLen &&
        tick <= maxLen
      ) {
        const occ = occupied.get(`${row},${col}`) ?? [];
        if (canCoexistInCell(occ, entry, terminal.edge, tick)) {
          return [
            ...cur.cells,
            { row, col, entry, exit: terminal.edge, tick },
          ];
        }
      }
      continue;
    }

    if (tick >= maxLen) continue;

    const candidates: Array<{ exit: Dir; nr: number; nc: number; score: number }> = [];
    for (const exit of ALL_DIRS) {
      if (exit === entry) continue;
      const [dr, dc] = DIR_DELTA[exit];
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nr >= BOARD_SIZE || nc < 0 || nc >= BOARD_SIZE) continue;
      const key = `${nr},${nc}`;
      if (cur.visitedCells.has(key)) continue;

      const curOcc = occupied.get(`${row},${col}`) ?? [];
      if (!canCoexistInCell(curOcc, entry, exit, tick)) continue;

      const nextEntry = OPPOSITE_DIR[exit];
      const nextOcc = occupied.get(key) ?? [];
      // Head-on swap check with any line that was at (nr,nc) at tick and moves to (row,col) at tick+1
      let swapConflict = false;
      for (const prev of nextOcc) {
        if (prev.tick === tick && prev.exit === nextEntry) {
          swapConflict = true;
          break;
        }
      }
      if (swapConflict) continue;

      const dist = Math.abs(nr - terminal.row) + Math.abs(nc - terminal.col);
      const isCrossing = nextOcc.length === 1 ? -1.4 : 0; // slight preference for intentional crossings
      const straightBonus = exit === OPPOSITE_DIR[entry] ? -0.3 : 0;
      const score = dist + isCrossing + straightBonus + rng() * 2.2;
      candidates.push({ exit, nr, nc, score });
    }

    candidates.sort((a, b) => b.score - a.score); // pop highest priority last
    for (const cand of candidates) {
      const nextVisited = new Set(cur.visitedCells);
      nextVisited.add(`${cand.nr},${cand.nc}`);
      stack.push({
        row: cand.nr,
        col: cand.nc,
        entry: OPPOSITE_DIR[cand.exit],
        tick: tick + 1,
        cells: [...cur.cells, { row, col, entry, exit: cand.exit, tick }],
        visitedCells: nextVisited,
      });
    }
  }

  return null;
}

function buildCandidatePuzzle(
  id: string,
  dateKey: string,
  puzzleNumber: number,
  difficulty: Difficulty,
  seedNum: number
): MetroPuzzle | null {
  const rng = mulberry32(seedNum);
  const allGates = shuffleInPlace(getAllPerimeterGates(), rng);

  // Choose 3 start gates & 3 terminal gates all on distinct cells and well-separated
  const chosenCells = new Set<string>();
  const starts: PerimeterGate[] = [];
  const terminals: PerimeterGate[] = [];

  for (const g of allGates) {
    const k = `${g.row},${g.col}`;
    if (chosenCells.has(k)) continue;
    // Avoid corners for portals/terminals when possible or ensure spacing
    if (starts.length < 3) {
      starts.push(g);
      chosenCells.add(k);
    } else if (terminals.length < 3) {
      const pairStart = starts[terminals.length];
      const manhattan = Math.abs(g.row - pairStart.row) + Math.abs(g.col - pairStart.col);
      if (manhattan >= 5) {
        terminals.push(g);
        chosenCells.add(k);
      }
    }
    if (starts.length === 3 && terminals.length === 3) break;
  }

  if (starts.length < 3 || terminals.length < 3) return null;

  const occupied = new Map<
    string,
    Array<{ lineIdx: number; entry: Dir; exit: Dir; tick: number }>
  >();
  const paths: PathCell[][] = [];

  for (let i = 0; i < 3; i++) {
    const path = carveSinglePath(starts[i], terminals[i], occupied, i, rng, 5, 11);
    if (!path) return null;
    paths.push(path);
    for (const step of path) {
      const k = `${step.row},${step.col}`;
      const arr = occupied.get(k) ?? [];
      arr.push({ lineIdx: i, entry: step.entry, exit: step.exit, tick: step.tick });
      occupied.set(k, arr);
    }
  }

  // Require at least 1 shared crossing cell so lines interact on the map
  let crossingCount = 0;
  for (const entries of occupied.values()) {
    if (entries.length === 2) crossingCount++;
  }
  if (crossingCount === 0 && difficulty !== 'easy') return null;

  // Assign base tiles + potential switch candidates
  const grid: TileDef[][] = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => ({ kind: 'empty', locked: true }) as TileDef)
  );

  interface SwitchCandidate {
    row: number;
    col: number;
    tile: TileDef;
    solvedState: 0 | 1;
    priority: number;
  }
  const switchCandidates: SwitchCandidate[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const occ = occupied.get(`${r},${c}`);
      if (!occ || occ.length === 0) continue;

      if (occ.length === 2) {
        const [p1, p2] = occ;
        const pair1 = [p1.entry, p1.exit].sort().join('');
        const pair2 = [p2.entry, p2.exit].sort().join('');
        const isDiamond =
          (pair1 === 'NS' && pair2 === 'EW') || (pair1 === 'EW' && pair2 === 'NS');

        if (isDiamond) {
          const altMode: 'nw_se' | 'ne_sw' = rng() < 0.5 ? 'nw_se' : 'ne_sw';
          grid[r][c] = { kind: 'fixed', locked: true, shape: 'diamond' };
          switchCandidates.push({
            row: r,
            col: c,
            tile: { kind: 'cross_switch', locked: false, altMode, initialState: 0 },
            solvedState: 0,
            priority: 3,
          });
        } else {
          const isState0 =
            (pair1 === 'EN' && pair2 === 'SW') || (pair1 === 'SW' && pair2 === 'EN');
          const solvedState: 0 | 1 = isState0 ? 0 : 1;
          grid[r][c] = {
            kind: 'double_curve',
            locked: false,
            initialState: solvedState,
          };
          switchCandidates.push({
            row: r,
            col: c,
            tile: {
              kind: 'double_curve',
              locked: false,
              initialState: solvedState,
            },
            solvedState,
            priority: 4,
          });
        }
      } else {
        const { entry, exit } = occ[0];
        const shape = curveShapeFromEdges(entry, exit);
        grid[r][c] = { kind: 'fixed', locked: true, shape };

        // Determine switch variants for this cell
        const altDirs = ALL_DIRS.filter((d) => {
          if (d === entry || d === exit) return false;
          const [dr, dc] = DIR_DELTA[d];
          const nr = r + dr;
          const nc = c + dc;
          return nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE;
        });

        const roll = rng();
        if (altDirs.length > 0 && roll < 0.65) {
          const stem = rng() < 0.5 ? entry : exit;
          const solBranch = stem === entry ? exit : entry;
          const decoyBranch = altDirs[Math.floor(rng() * altDirs.length)];
          const flipOrder = rng() < 0.5;
          const solvedState: 0 | 1 = flipOrder ? 0 : 1;
          switchCandidates.push({
            row: r,
            col: c,
            tile: {
              kind: 'turnout',
              locked: false,
              stem,
              branch0: flipOrder ? solBranch : decoyBranch,
              branch1: flipOrder ? decoyBranch : solBranch,
              initialState: solvedState,
            },
            solvedState,
            priority: 2,
          });
        } else if (shape !== 'straight_h' && shape !== 'straight_v') {
          const isState0 = shape === 'curve_ne' || shape === 'curve_sw';
          const solvedState: 0 | 1 = isState0 ? 0 : 1;
          switchCandidates.push({
            row: r,
            col: c,
            tile: {
              kind: 'double_curve',
              locked: false,
              initialState: solvedState,
            },
            solvedState,
            priority: 2,
          });
        } else {
          const altMode: 'nw_se' | 'ne_sw' = rng() < 0.5 ? 'nw_se' : 'ne_sw';
          switchCandidates.push({
            row: r,
            col: c,
            tile: {
              kind: 'cross_switch',
              locked: false,
              altMode,
              initialState: 0,
            },
            solvedState: 0,
            priority: 1,
          });
        }
      }
    }
  }

  // Place 3 to 5 maintenance pillars on unused cells
  const unusedCells: Coord[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!occupied.has(`${r},${c}`)) {
        unusedCells.push({ row: r, col: c });
      }
    }
  }
  shuffleInPlace(unusedCells, rng);
  const pillarCount = Math.min(unusedCells.length, 3 + Math.floor(rng() * 3));
  for (let i = 0; i < pillarCount; i++) {
    const { row, col } = unusedCells[i];
    grid[row][col] = { kind: 'pillar', locked: true };
  }
  // Add a few subtle decoy straight/curve tracks on remaining unused cells
  const decoyShapes: FixedShape[] = [
    'straight_h',
    'straight_v',
    'curve_ne',
    'curve_nw',
    'curve_se',
    'curve_sw',
  ];
  for (let i = pillarCount; i < unusedCells.length; i++) {
    if (rng() < 0.35) {
      const { row, col } = unusedCells[i];
      grid[row][col] = {
        kind: 'fixed',
        locked: true,
        shape: decoyShapes[Math.floor(rng() * decoyShapes.length)],
      };
    }
  }

  // Pick target number of interactive switches
  const targetSwitchCount = difficulty === 'easy' ? 6 : difficulty === 'daily' ? 8 : 9;
  // Sort by priority desc + random tiebreaker
  switchCandidates.sort((a, b) => b.priority - a.priority || rng() - 0.5);
  const chosenSwitches = switchCandidates.slice(
    0,
    Math.min(targetSwitchCount, switchCandidates.length)
  );
  if (chosenSwitches.length < 5) return null;

  // Apply chosen switch tiles onto grid
  for (const sw of chosenSwitches) {
    grid[sw.row][sw.col] = sw.tile;
  }
  // Sort switchCoords deterministically by row, col
  const switchCoords = chosenSwitches
    .map((s) => ({ row: s.row, col: s.col }))
    .sort((a, b) => a.row - b.row || a.col - b.col);

  const lines: Record<LineId, LineSpec> = {
    red: {
      id: 'red',
      ...LINE_META.red,
      start: { ...starts[0], stationCode: 'R1' },
      terminal: { ...terminals[0], stationCode: 'R2' },
    },
    teal: {
      id: 'teal',
      ...LINE_META.teal,
      start: { ...starts[1], stationCode: 'T1' },
      terminal: { ...terminals[1], stationCode: 'T2' },
    },
    gold: {
      id: 'gold',
      ...LINE_META.gold,
      start: { ...starts[2], stationCode: 'G1' },
      terminal: { ...terminals[2], stationCode: 'G2' },
    },
  };

  const draftPuzzle: MetroPuzzle = {
    id,
    dateKey,
    puzzleNumber,
    difficulty,
    size: BOARD_SIZE,
    parMoves: 0,
    switchCoords,
    grid,
    lines,
    solutionCount: 0,
  };

  const validSolutions = findAllValidSolutionMasks(draftPuzzle);
  if (validSolutions.length === 0 || validSolutions.length > 12) return null;

  const minPar = difficulty === 'easy' ? 3 : difficulty === 'daily' ? 4 : 5;
  const maxPar = difficulty === 'easy' ? 4 : difficulty === 'daily' ? 7 : 8;

  const totalMasks = 1 << switchCoords.length;
  const candidateInitMasks: Array<{ mask: number; par: number; failVariety: number }> = [];

  // Sample masks in deterministic shuffled order
  const allMasks = Array.from({ length: totalMasks }, (_, i) => i);
  shuffleInPlace(allMasks, rng);
  const sampleLimit = Math.min(allMasks.length, 96);

  for (let i = 0; i < sampleLimit; i++) {
    const mask = allMasks[i];
    let minDist = Infinity;
    for (const sol of validSolutions) {
      const d = popcount(mask ^ sol);
      if (d < minDist) minDist = d;
    }
    if (minDist >= minPar && minDist <= maxPar) {
      const sim = simulateMetro(draftPuzzle, maskToGrid(draftPuzzle, mask));
      if (!sim.isSolved) {
        const failVariety = (3 - sim.arrivedCount) + (sim.collisions.length > 0 ? 2 : 0);
        candidateInitMasks.push({ mask, par: minDist, failVariety });
      }
    }
  }

  if (candidateInitMasks.length === 0) return null;

  candidateInitMasks.sort((a, b) => b.failVariety - a.failVariety || b.par - a.par);
  const picked = candidateInitMasks[0];

  // Bake initialState into each switch tile
  for (let i = 0; i < switchCoords.length; i++) {
    const { row, col } = switchCoords[i];
    const tile = grid[row][col];
    if (!tile.locked) {
      tile.initialState = ((picked.mask >> i) & 1) as 0 | 1;
    }
  }

  draftPuzzle.parMoves = picked.par;
  draftPuzzle.solutionCount = validSolutions.length;
  return draftPuzzle;
}

const DAILY_CACHE = new Map<string, MetroPuzzle>();

export function generateDailyPuzzle(dateKey: string = getUtcDateKey()): MetroPuzzle {
  const cached = DAILY_CACHE.get(dateKey);
  if (cached) return cached;

  const puzzleNumber = getPuzzleNumberFromDateKey(dateKey);
  const baseSeed = hashSeed(`metroswitch-daily:${dateKey}`);

  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = buildCandidatePuzzle(
      `daily-${dateKey}`,
      dateKey,
      puzzleNumber,
      'daily',
      baseSeed + attempt * 7919
    );
    if (candidate) {
      DAILY_CACHE.set(dateKey, candidate);
      return candidate;
    }
  }

  throw new Error(`Failed to generate daily MetroSwitch puzzle for ${dateKey}`);
}

export function generatePracticePuzzle(
  difficulty: 'easy' | 'master',
  seedIndex: number
): MetroPuzzle {
  const baseSeed = hashSeed(`metroswitch-practice:${difficulty}:${seedIndex}`);
  for (let attempt = 0; attempt < 200; attempt++) {
    const candidate = buildCandidatePuzzle(
      `practice-${difficulty}-${seedIndex}`,
      getUtcDateKey(),
      seedIndex + 1,
      difficulty,
      baseSeed + attempt * 7919
    );
    if (candidate) {
      return candidate;
    }
  }

  throw new Error(`Failed to generate practice MetroSwitch puzzle (${difficulty}, ${seedIndex})`);
}
