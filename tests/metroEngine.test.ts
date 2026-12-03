import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  LINE_IDS,
  buildSpoilerFreeShareCard,
  cloneSwitchGrid,
  extractInitialSwitchStates,
  findAllValidSolutionMasks,
  formatCoordLabel,
  formatElapsedTime,
  generateDailyPuzzle,
  generatePracticePuzzle,
  getExitEdgeForTile,
  getPrevUtcDateKey,
  getPuzzleNumberFromDateKey,
  getRecentUtcDateKeys,
  getSmartHint,
  getTileConnections,
  getUtcDateKey,
  simulateMetro,
  solveMinimumSwitches,
  verifyMetroSolution,
  type MetroPuzzle,
  type TileDef,
} from '../shared/metroEngine';

function applyHintMovesToSolve(puzzle: MetroPuzzle): {
  states: number[][];
  moves: number;
} {
  const states = extractInitialSwitchStates(puzzle);
  let moves = 0;
  for (let step = 0; step < 16; step++) {
    const sim = simulateMetro(puzzle, states);
    if (sim.isSolved) break;
    const hint = getSmartHint(puzzle, states);
    if (!hint) break;
    states[hint.row][hint.col] = hint.targetState;
    moves++;
  }
  return { states, moves };
}

describe('MetroSwitch Engine — Core Utilities & Date Math', () => {
  it('formats coordinates as A1-F6', () => {
    expect(formatCoordLabel(0, 0)).toBe('A1');
    expect(formatCoordLabel(2, 3)).toBe('D3');
    expect(formatCoordLabel(5, 5)).toBe('F6');
  });

  it('formats elapsed seconds as MM:SS', () => {
    expect(formatElapsedTime(0)).toBe('00:00');
    expect(formatElapsedTime(65)).toBe('01:05');
    expect(formatElapsedTime(602)).toBe('10:02');
  });

  it('computes UTC date keys and sequential puzzle numbers cleanly', () => {
    expect(getUtcDateKey(new Date(Date.UTC(2026, 10, 1)))).toBe('2026-11-01');
    expect(getPuzzleNumberFromDateKey('2026-11-01')).toBe(1);
    expect(getPuzzleNumberFromDateKey('2026-12-03')).toBe(33);
    expect(getPrevUtcDateKey('2026-12-01', 1)).toBe('2026-11-30');
    expect(getRecentUtcDateKeys(7, '2026-12-03')).toEqual([
      '2026-12-03',
      '2026-12-02',
      '2026-12-01',
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
      '2026-11-27',
    ]);
  });

  it('computes tile connections and exit edges for all tile kinds', () => {
    const pillar: TileDef = { kind: 'pillar', locked: true };
    expect(getTileConnections(pillar, 0)).toEqual([]);
    expect(getExitEdgeForTile(pillar, 0, 'W')).toBeNull();

    const turnout: TileDef = {
      kind: 'turnout',
      locked: false,
      stem: 'W',
      branch0: 'E',
      branch1: 'N',
      initialState: 0,
    };
    expect(getExitEdgeForTile(turnout, 0, 'W')).toBe('E');
    expect(getExitEdgeForTile(turnout, 0, 'N')).toBeNull();
    expect(getExitEdgeForTile(turnout, 1, 'W')).toBe('N');
    expect(getExitEdgeForTile(turnout, 1, 'E')).toBeNull();

    const dbl: TileDef = { kind: 'double_curve', locked: false, initialState: 0 };
    expect(getExitEdgeForTile(dbl, 0, 'N')).toBe('E');
    expect(getExitEdgeForTile(dbl, 0, 'S')).toBe('W');
    expect(getExitEdgeForTile(dbl, 1, 'N')).toBe('W');
    expect(getExitEdgeForTile(dbl, 1, 'S')).toBe('E');

    const cross: TileDef = {
      kind: 'cross_switch',
      locked: false,
      altMode: 'nw_se',
      initialState: 0,
    };
    expect(getExitEdgeForTile(cross, 0, 'N')).toBe('S');
    expect(getExitEdgeForTile(cross, 0, 'W')).toBe('E');
    expect(getExitEdgeForTile(cross, 1, 'N')).toBe('W');
    expect(getExitEdgeForTile(cross, 1, 'S')).toBe('E');
  });
});

describe('MetroSwitch Engine — Simultaneous Tick Collision Detection', () => {
  function makeTestBoard(): MetroPuzzle {
    const grid: TileDef[][] = Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => ({ kind: 'empty', locked: true }) as TileDef)
    );
    // Red enters (2,0) from W -> goes E across row 2 to (2,5) E
    for (let c = 0; c < 6; c++) {
      grid[2][c] = { kind: 'fixed', locked: true, shape: 'straight_h' };
    }
    // Teal enters (0,2) from N -> goes S down col 2 to (5,2) S
    for (let r = 0; r < 6; r++) {
      grid[r][2] = { kind: 'fixed', locked: true, shape: 'straight_v' };
    }
    // Diamond at (2,2): both Red and Teal arrive at tick 3!
    grid[2][2] = { kind: 'fixed', locked: true, shape: 'diamond' };

    // Gold enters (5,0) from W -> goes E along row 5
    for (let c = 0; c < 6; c++) {
      grid[5][c] = { kind: 'fixed', locked: true, shape: 'straight_h' };
    }
    grid[5][2] = { kind: 'fixed', locked: true, shape: 'diamond' };

    return {
      id: 'collision-test',
      dateKey: '2026-12-03',
      puzzleNumber: 33,
      difficulty: 'daily',
      size: 6,
      parMoves: 1,
      switchCoords: [],
      grid,
      lines: {
        red: {
          id: 'red',
          name: 'Express Red',
          code: 'R',
          color: '#DC2626',
          softColor: '#FEE2E2',
          start: { row: 2, col: 0, edge: 'W', stationCode: 'R1' },
          terminal: { row: 2, col: 5, edge: 'E', stationCode: 'R2' },
        },
        teal: {
          id: 'teal',
          name: 'Circle Teal',
          code: 'T',
          color: '#0D9488',
          softColor: '#CCFBF1',
          start: { row: 0, col: 2, edge: 'N', stationCode: 'T1' },
          terminal: { row: 5, col: 2, edge: 'S', stationCode: 'T2' },
        },
        gold: {
          id: 'gold',
          name: 'Shuttle Gold',
          code: 'G',
          color: '#D97706',
          softColor: '#FEF3C7',
          start: { row: 5, col: 0, edge: 'W', stationCode: 'G1' },
          terminal: { row: 5, col: 5, edge: 'E', stationCode: 'G2' },
        },
      },
      solutionCount: 0,
    };
  }

  it('detects vertex collision when two trains enter the same diamond cell on the same tick', () => {
    const puzzle = makeTestBoard();
    const states = extractInitialSwitchStates(puzzle);
    const sim = simulateMetro(puzzle, states);
    expect(sim.isSolved).toBe(false);
    expect(sim.collisions.length).toBeGreaterThanOrEqual(1);
    expect(sim.collisions[0]).toMatchObject({
      tick: 3,
      row: 2,
      col: 2,
      kind: 'vertex',
    });
    expect(sim.collisions[0].lines).toEqual(['red', 'teal']);
  });

  it('allows crossing the same diamond cell safely on different ticks', () => {
    const puzzle = makeTestBoard();
    // Move Teal start one row closer? No, make Teal start at (0,3) instead so tick timing differs,
    // or shift Red start to col 0 and Teal start at (0,1) -> wait: test Gold & Teal at (5,2):
    // Teal arrives at (5,2) at tick 6, Gold arrives at (5,2) at tick 3 -> different ticks!
    // Let's move Red to row 1 so Red doesn't collide with Teal at (2,2).
    for (let c = 0; c < 6; c++) {
      puzzle.grid[1][c] = { kind: 'fixed', locked: true, shape: 'straight_h' };
    }
    puzzle.grid[1][2] = { kind: 'fixed', locked: true, shape: 'diamond' };
    puzzle.lines.red.start = { row: 1, col: 0, edge: 'W', stationCode: 'R1' };
    puzzle.lines.red.terminal = { row: 1, col: 5, edge: 'E', stationCode: 'R2' };

    const sim = simulateMetro(puzzle, extractInitialSwitchStates(puzzle));
    expect(sim.isSolved).toBe(true);
    expect(sim.collisions).toHaveLength(0);
    expect(sim.lines.red.arrivedTick).toBe(6);
    expect(sim.lines.teal.arrivedTick).toBe(6);
    expect(sim.lines.gold.arrivedTick).toBe(6);
  });

  it('detects head-on swap collisions between adjacent cells on consecutive ticks', () => {
    const puzzle = makeTestBoard();
    // Red: (2,0) W->E -> (2,1) -> (2,2) -> ...
    // Teal: starts at (2,3) E->W -> (2,2) -> (2,1) -> ...
    // Tick 1: Red@(2,0), Teal@(2,3). Tick 2: Red@(2,1), Teal@(2,2). Tick 3: Red@(2,2), Teal@(2,1) -> HEAD-ON SWAP!
    puzzle.grid[2][2] = { kind: 'fixed', locked: true, shape: 'straight_h' };
    puzzle.lines.teal.start = { row: 2, col: 3, edge: 'E', stationCode: 'T1' };
    puzzle.lines.teal.terminal = { row: 2, col: 0, edge: 'W', stationCode: 'T2' };

    const sim = simulateMetro(puzzle, extractInitialSwitchStates(puzzle));
    expect(sim.isSolved).toBe(false);
    const headon = sim.collisions.find((c) => c.kind === 'headon');
    expect(headon).toBeDefined();
    expect(headon?.tick).toBe(3);
  });

  it('detects maintenance pillar derailment cleanly', () => {
    const puzzle = makeTestBoard();
    puzzle.grid[2][1] = { kind: 'pillar', locked: true };
    const sim = simulateMetro(puzzle, extractInitialSwitchStates(puzzle));
    expect(sim.isSolved).toBe(false);
    expect(sim.lines.red.derailed).toBe(true);
    expect(sim.lines.red.failReason).toContain('Maintenance pillar');
    expect(sim.lines.red.failCoord).toEqual({ row: 2, col: 1 });
  });

  it('detects wrong perimeter gate exit cleanly', () => {
    const puzzle = makeTestBoard();
    // Curve Red upward at (1,1) to exit at (0,1) N instead of terminal
    puzzle.grid[2][1] = { kind: 'fixed', locked: true, shape: 'curve_nw' };
    puzzle.grid[1][1] = { kind: 'fixed', locked: true, shape: 'straight_v' };
    puzzle.grid[0][1] = { kind: 'fixed', locked: true, shape: 'straight_v' };
    const sim = simulateMetro(puzzle, extractInitialSwitchStates(puzzle));
    expect(sim.isSolved).toBe(false);
    expect(sim.lines.red.derailed).toBe(true);
    expect(sim.lines.red.failReason).toContain('Exited wrong perimeter gate');
  });

  it('detects open turnout blade derailment cleanly', () => {
    const puzzle = makeTestBoard();
    // Place a turnout at (2,1) whose active branch is N instead of E, while Red enters from W -> Wait:
    // If stem='E', branch0='S', branch1='N', and state=0, entering from W hits an open switch blade!
    puzzle.grid[2][1] = {
      kind: 'turnout',
      locked: false,
      stem: 'E',
      branch0: 'S',
      branch1: 'N',
      initialState: 0,
    };
    const sim = simulateMetro(puzzle, extractInitialSwitchStates(puzzle));
    expect(sim.isSolved).toBe(false);
    expect(sim.lines.red.derailed).toBe(true);
    expect(sim.lines.red.failReason).toContain('Open switch or dead rail');
    expect(sim.lines.red.failCoord).toEqual({ row: 2, col: 1 });
  });
});

describe('MetroSwitch Engine — Daily Puzzles (14 Consecutive Days)', () => {
  const dailyDates = Array.from({ length: 14 }, (_, idx) =>
    getPrevUtcDateKey('2026-12-09', idx)
  );

  it('generates deterministic daily puzzles identically across repeated calls', () => {
    const a = generateDailyPuzzle('2026-12-03');
    const b = generateDailyPuzzle('2026-12-03');
    expect(a).toEqual(b);
    expect(a.dateKey).toBe('2026-12-03');
    expect(a.size).toBe(6);
    expect(a.switchCoords.length).toBeGreaterThanOrEqual(5);
  });

  it.each(dailyDates)(
    'daily puzzle %s is unsolved initially, strictly solvable at parMoves with 0 collisions',
    (dateKey) => {
      const puzzle = generateDailyPuzzle(dateKey);
      const initial = extractInitialSwitchStates(puzzle);
      const initialSim = simulateMetro(puzzle, initial);

      expect(initialSim.isSolved).toBe(false);
      expect(puzzle.parMoves).toBeGreaterThanOrEqual(4);
      expect(puzzle.parMoves).toBeLessThanOrEqual(7);

      const solved = solveMinimumSwitches(puzzle, initial);
      expect(solved.solvable).toBe(true);
      expect(solved.minMoves).toBe(puzzle.parMoves);

      const validMasks = findAllValidSolutionMasks(puzzle);
      expect(validMasks.length).toBeGreaterThanOrEqual(1);
      expect(validMasks.length).toBeLessThanOrEqual(12);

      // Follow smart hints step by step and confirm exact parMoves reach collision-free solution
      const { states, moves } = applyHintMovesToSolve(puzzle);
      expect(moves).toBe(puzzle.parMoves);

      const verified = verifyMetroSolution(puzzle, states);
      expect(verified.valid).toBe(true);
      expect(verified.result.collisions).toHaveLength(0);
      for (const id of LINE_IDS) {
        expect(verified.result.lines[id].arrived).toBe(true);
        expect(verified.result.lines[id].derailed).toBe(false);
        expect(verified.result.lines[id].collided).toBe(false);
      }
    }
  );
});

describe('MetroSwitch Engine — Practice Easy & Master Modes', () => {
  const seeds = [0, 1, 2, 3, 4];

  it.each(seeds)('generates valid Easy practice puzzle #%i', (seed) => {
    const puzzle = generatePracticePuzzle('easy', seed);
    const initial = extractInitialSwitchStates(puzzle);
    expect(simulateMetro(puzzle, initial).isSolved).toBe(false);
    expect(puzzle.parMoves).toBeGreaterThanOrEqual(3);
    expect(puzzle.parMoves).toBeLessThanOrEqual(4);

    const { states, moves } = applyHintMovesToSolve(puzzle);
    expect(moves).toBe(puzzle.parMoves);
    expect(verifyMetroSolution(puzzle, states).valid).toBe(true);
  });

  it.each(seeds)('generates valid Master practice puzzle #%i', (seed) => {
    const puzzle = generatePracticePuzzle('master', seed);
    const initial = extractInitialSwitchStates(puzzle);
    expect(simulateMetro(puzzle, initial).isSolved).toBe(false);
    expect(puzzle.parMoves).toBeGreaterThanOrEqual(5);
    expect(puzzle.parMoves).toBeLessThanOrEqual(8);

    const { states, moves } = applyHintMovesToSolve(puzzle);
    expect(moves).toBe(puzzle.parMoves);
    expect(verifyMetroSolution(puzzle, states).valid).toBe(true);
  });
});

describe('MetroSwitch Engine — Hint, Undo Invariants & Share Card', () => {
  it('smart hint always decreases remaining optimal moves by exactly 1', () => {
    const puzzle = generateDailyPuzzle('2026-12-03');
    let states = extractInitialSwitchStates(puzzle);

    for (let step = 0; step < puzzle.parMoves; step++) {
      const before = solveMinimumSwitches(puzzle, states);
      const hint = getSmartHint(puzzle, states);
      expect(hint).not.toBeNull();
      expect(hint!.remainingOptimalMoves).toBe(before.minMoves);

      states = cloneSwitchGrid(states);
      states[hint!.row][hint!.col] = hint!.targetState;

      const after = solveMinimumSwitches(puzzle, states);
      expect(after.minMoves).toBe(before.minMoves - 1);
    }

    expect(getSmartHint(puzzle, states)).toBeNull();
    expect(simulateMetro(puzzle, states).isSolved).toBe(true);
  });

  it('undo invariant restores exact prior switch state and simulation outcome', () => {
    const puzzle = generateDailyPuzzle('2026-12-04');
    const initial = extractInitialSwitchStates(puzzle);
    const history: number[][][] = [cloneSwitchGrid(initial)];

    const sw0 = puzzle.switchCoords[0];
    const sw1 = puzzle.switchCoords[1];

    const step1 = cloneSwitchGrid(initial);
    step1[sw0.row][sw0.col] = step1[sw0.row][sw0.col] === 0 ? 1 : 0;
    history.push(cloneSwitchGrid(step1));

    const step2 = cloneSwitchGrid(step1);
    step2[sw1.row][sw1.col] = step2[sw1.row][sw1.col] === 0 ? 1 : 0;
    history.push(cloneSwitchGrid(step2));

    // Pop twice -> exact equality with initial
    history.pop();
    const popped1 = history[history.length - 1];
    expect(popped1).toEqual(step1);
    history.pop();
    const restored = history[history.length - 1];
    expect(restored).toEqual(initial);
    expect(simulateMetro(puzzle, restored)).toEqual(simulateMetro(puzzle, initial));
  });

  it('builds a zero-spoiler Reddit share card with Par and 0 Collision stats', () => {
    const puzzle = generateDailyPuzzle('2026-12-03');
    const { states, moves } = applyHintMovesToSolve(puzzle);
    const sim = simulateMetro(puzzle, states);

    const card = buildSpoilerFreeShareCard({
      puzzle,
      movesUsed: moves,
      hintsUsed: 0,
      elapsedSec: 42,
      streak: 3,
      simulation: sim,
    });

    expect(card).toContain(`MetroSwitch #${puzzle.puzzleNumber}`);
    expect(card).toContain(`Par ${moves}/${puzzle.parMoves}`);
    expect(card).toContain('0 Collision');
    expect(card).toContain('00:42');
    expect(card).toContain('0 Hints');
    expect(card).toContain('3d Streak');
    expect(card).toContain('R:');
    expect(card).toContain('T:');
    expect(card).toContain('G:');
    // Must not reveal switch coordinates
    for (const sw of puzzle.switchCoords) {
      expect(card).not.toContain(formatCoordLabel(sw.row, sw.col));
    }
  });

  it('ensures every switch tile has valid distinct start/terminal portals on distinct cells', () => {
    const puzzle = generateDailyPuzzle('2026-12-05');
    const seen = new Set<string>();
    for (const id of LINE_IDS) {
      const line = puzzle.lines[id];
      const sk = `${line.start.row},${line.start.col}`;
      const tk = `${line.terminal.row},${line.terminal.col}`;
      expect(seen.has(sk)).toBe(false);
      seen.add(sk);
      expect(seen.has(tk)).toBe(false);
      seen.add(tk);
    }
  });

  it('produces 7 distinct daily archive puzzles with monotonically decreasing numbers', () => {
    const keys = getRecentUtcDateKeys(7, '2026-12-03');
    const puzzles = keys.map((k) => generateDailyPuzzle(k));
    const ids = new Set(puzzles.map((p) => p.id));
    expect(ids.size).toBe(7);
    for (let i = 1; i < puzzles.length; i++) {
      expect(puzzles[i - 1].puzzleNumber - puzzles[i].puzzleNumber).toBe(1);
    }
  });

  it('guarantees daily puzzles include multiple interactive switch tiles and pillars', () => {
    const puzzle = generateDailyPuzzle('2026-12-06');
    let switches = 0;
    let pillars = 0;
    for (const row of puzzle.grid) {
      for (const tile of row) {
        if (!tile.locked) switches++;
        if (tile.kind === 'pillar') pillars++;
      }
    }
    expect(switches).toBe(puzzle.switchCoords.length);
    expect(switches).toBeGreaterThanOrEqual(5);
    expect(pillars).toBeGreaterThanOrEqual(3);
  });

  it('tracks arrivedCount accurately on partial solves', () => {
    const puzzle = generateDailyPuzzle('2026-12-03');
    const states = extractInitialSwitchStates(puzzle);
    const initialSim = simulateMetro(puzzle, states);
    expect(initialSim.arrivedCount).toBeLessThan(3);

    const solved = applyHintMovesToSolve(puzzle);
    const finalSim = simulateMetro(puzzle, solved.states);
    expect(finalSim.arrivedCount).toBe(3);
  });

  it('verifies every non-locked tile on switchCoords matches switchCoords registry', () => {
    const puzzle = generateDailyPuzzle('2026-12-07');
    const coordSet = new Set(puzzle.switchCoords.map((c) => `${c.row},${c.col}`));
    for (let r = 0; r < puzzle.size; r++) {
      for (let c = 0; c < puzzle.size; c++) {
        const tile = puzzle.grid[r][c];
        expect(!tile.locked).toBe(coordSet.has(`${r},${c}`));
      }
    }
  });
});
