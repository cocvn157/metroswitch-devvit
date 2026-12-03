import React from 'react';
import {
  DIR_DELTA,
  LINE_IDS,
  LINE_META,
  formatCoordLabel,
  getTileConnections,
  type Dir,
  type LineId,
  type MetroPuzzle,
  type SimulationResult,
  type TileDef,
} from '../../shared/metroEngine';

interface MetroBoardProps {
  puzzle: MetroPuzzle;
  switchStates: number[][];
  simulation: SimulationResult;
  cursor: { row: number; col: number };
  hintCoord: { row: number; col: number } | null;
  animTick: number | null;
  disabled: boolean;
  onToggleSwitch: (row: number, col: number) => void;
  onSelectCursor: (row: number, col: number) => void;
}

const EDGE_POINT: Record<Dir, readonly [number, number]> = {
  N: [50, 0],
  E: [100, 50],
  S: [50, 100],
  W: [0, 50],
};

function getSegmentPath(a: Dir, b: Dir): string {
  const pair = [a, b].sort().join('');
  if (pair === 'NS') return 'M 50 0 L 50 100';
  if (pair === 'EW') return 'M 0 50 L 100 50';
  // Vignelli 45-degree chamfered subway corners
  if (pair === 'EN') return 'M 50 0 L 50 28 L 72 50 L 100 50';
  if (pair === 'NW') return 'M 50 0 L 50 28 L 28 50 L 0 50';
  if (pair === 'ES') return 'M 50 100 L 50 72 L 72 50 L 100 50';
  if (pair === 'SW') return 'M 50 100 L 50 72 L 28 50 L 0 50';
  const [x1, y1] = EDGE_POINT[a];
  const [x2, y2] = EDGE_POINT[b];
  return `M ${x1} ${y1} L ${x2} ${y2}`;
}

function getTurnoutLabel(tile: Extract<TileDef, { kind: 'turnout' }>, state: number): string {
  const active = state === 0 ? tile.branch0 : tile.branch1;
  return `Turnout ${tile.stem}→${active}`;
}

function getSwitchAriaLabel(
  tile: TileDef,
  state: number,
  row: number,
  col: number
): string {
  const coord = formatCoordLabel(row, col);
  if (tile.kind === 'turnout') {
    return `Switch ${coord}: ${getTurnoutLabel(tile, state)}. Press Enter to toggle.`;
  }
  if (tile.kind === 'double_curve') {
    return `Dual-elbow switch ${coord}: ${state === 0 ? 'NE/SW' : 'NW/SE'}. Press Enter to rotate.`;
  }
  if (tile.kind === 'cross_switch') {
    return `Crossover switch ${coord}: ${state === 0 ? 'Diamond Crossing' : 'Diverted Curves'}. Press Enter to toggle.`;
  }
  return `Tile ${coord}`;
}

export const MetroBoard: React.FC<MetroBoardProps> = ({
  puzzle,
  switchStates,
  simulation,
  cursor,
  hintCoord,
  animTick,
  disabled,
  onToggleSwitch,
  onSelectCursor,
}) => {
  // Pre-index trace steps per cell for crisp SVG route rendering
  const cellTraces = React.useMemo(() => {
    const map = new Map<
      string,
      Array<{ lineId: LineId; entryEdge: Dir; exitEdge: Dir; tick: number; derailedHere: boolean }>
    >();

    for (const id of LINE_IDS) {
      const trace = simulation.lines[id];
      for (let i = 0; i < trace.steps.length; i++) {
        const s = trace.steps[i];
        const key = `${s.row},${s.col}`;
        const arr = map.get(key) ?? [];
        const isLast = i === trace.steps.length - 1;
        const derailedHere =
          isLast &&
          (trace.derailed || trace.collided) &&
          s.entryEdge === s.exitEdge;
        arr.push({
          lineId: id,
          entryEdge: s.entryEdge,
          exitEdge: s.exitEdge,
          tick: s.tick,
          derailedHere,
        });
        map.set(key, arr);
      }
    }
    return map;
  }, [simulation]);

  // Pre-index collisions per cell
  const cellCollisions = React.useMemo(() => {
    const map = new Map<string, { tick: number; lines: LineId[] }>();
    for (const c of simulation.collisions) {
      map.set(`${c.row},${c.col}`, { tick: c.tick, lines: c.lines });
    }
    return map;
  }, [simulation]);

  // Pre-index perimeter portals & terminals per cell
  const cellGates = React.useMemo(() => {
    const map = new Map<
      string,
      Array<{
        kind: 'start' | 'terminal';
        lineId: LineId;
        edge: Dir;
        stationCode: string;
        arrived: boolean;
      }>
    >();
    for (const id of LINE_IDS) {
      const spec = puzzle.lines[id];
      const trace = simulation.lines[id];
      const sk = `${spec.start.row},${spec.start.col}`;
      const sArr = map.get(sk) ?? [];
      sArr.push({
        kind: 'start',
        lineId: id,
        edge: spec.start.edge,
        stationCode: spec.start.stationCode,
        arrived: false,
      });
      map.set(sk, sArr);

      const tk = `${spec.terminal.row},${spec.terminal.col}`;
      const tArr = map.get(tk) ?? [];
      tArr.push({
        kind: 'terminal',
        lineId: id,
        edge: spec.terminal.edge,
        stationCode: spec.terminal.stationCode,
        arrived: trace.arrived && !trace.collided,
      });
      map.set(tk, tArr);
    }
    return map;
  }, [puzzle, simulation]);

  // Active train tokens at current animTick
  const activeTrainsAtTick = React.useMemo(() => {
    if (animTick === null) return new Map<string, LineId[]>();
    const map = new Map<string, LineId[]>();
    for (const id of LINE_IDS) {
      const trace = simulation.lines[id];
      if (trace.steps.length === 0) continue;
      const step =
        trace.steps.find((s) => s.tick === animTick) ??
        (animTick > trace.steps[trace.steps.length - 1].tick && !trace.arrived
          ? trace.steps[trace.steps.length - 1]
          : null);
      if (step) {
        const key = `${step.row},${step.col}`;
        const arr = map.get(key) ?? [];
        arr.push(id);
        map.set(key, arr);
      }
    }
    return map;
  }, [animTick, simulation]);

  const colLetters = ['A', 'B', 'C', 'D', 'E', 'F'];

  return (
    <div className="metro-map-frame">
      {/* Top column labels */}
      <div className="metro-col-headers" aria-hidden="true">
        {colLetters.map((letter) => (
          <span key={letter} className="metro-axis-label mono">
            {letter}
          </span>
        ))}
      </div>

      <div className="metro-board-with-rows">
        {/* Left row labels */}
        <div className="metro-row-headers" aria-hidden="true">
          {[1, 2, 3, 4, 5, 6].map((num) => (
            <span key={num} className="metro-axis-label mono">
              {num}
            </span>
          ))}
        </div>

        {/* 6x6 Interactive Junction Grid */}
        <div
          className="metro-grid"
          role="grid"
          aria-label="MetroSwitch 6 by 6 subway junction map"
        >
          {puzzle.grid.map((rowTiles, r) =>
            rowTiles.map((tile, c) => {
              const state = switchStates[r]?.[c] ?? 0;
              const isSwitch = !tile.locked;
              const isCursor = cursor.row === r && cursor.col === c;
              const isHint = hintCoord?.row === r && hintCoord?.col === c;
              const traces = cellTraces.get(`${r},${c}`) ?? [];
              const collision = cellCollisions.get(`${r},${c}`);
              const gates = cellGates.get(`${r},${c}`) ?? [];
              const trainsHere = activeTrainsAtTick.get(`${r},${c}`) ?? [];

              const activeConns = getTileConnections(tile, state);
              const inactiveConns = isSwitch
                ? getTileConnections(tile, state === 0 ? 1 : 0)
                : [];

              const cellClass = [
                'metro-cell',
                tile.kind === 'pillar' ? 'is-pillar' : '',
                tile.kind === 'empty' ? 'is-empty' : '',
                isSwitch ? 'is-switch' : 'is-fixed',
                isCursor ? 'is-cursor' : '',
                isHint ? 'is-hint' : '',
                collision ? 'is-collision' : '',
              ]
                .filter(Boolean)
                .join(' ');

              const CellTag = isSwitch ? 'button' : 'div';

              return (
                <CellTag
                  key={`${r}-${c}`}
                  {...(isSwitch
                    ? {
                        type: 'button' as const,
                        disabled,
                        onClick: () => onToggleSwitch(r, c),
                        onFocus: () => onSelectCursor(r, c),
                        'aria-label': getSwitchAriaLabel(tile, state, r, c),
                      }
                    : {
                        role: 'gridcell',
                        onClick: () => onSelectCursor(r, c),
                        'aria-label': getSwitchAriaLabel(tile, state, r, c),
                      })}
                  className={cellClass}
                >
                  {/* Perimeter Start Portal or Destination Terminal Badge */}
                  {gates.map((gate) => {
                    const meta = LINE_META[gate.lineId];
                    return (
                      <div
                        key={`${gate.kind}-${gate.lineId}`}
                        className={`gate-badge edge-${gate.edge} ${
                          gate.kind === 'terminal' ? 'is-terminal' : 'is-start'
                        } ${gate.arrived ? 'is-arrived' : ''}`}
                        style={
                          {
                            '--line-color': meta.color,
                            '--line-soft': meta.softColor,
                          } as React.CSSProperties
                        }
                        title={
                          gate.kind === 'start'
                            ? `${meta.name} Entry (${gate.stationCode})`
                            : `${meta.name} Terminal (${gate.stationCode})`
                        }
                      >
                        <span className="gate-stub" aria-hidden="true" />
                        <span className="gate-pill mono">
                          {gate.stationCode}
                        </span>
                      </div>
                    );
                  })}

                  {/* Track & Switch SVG */}
                  <svg
                    className="tile-svg"
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                  >
                    {/* Maintenance Pillar */}
                    {tile.kind === 'pillar' && (
                      <g>
                        <rect
                          x="14"
                          y="14"
                          width="72"
                          height="72"
                          rx="6"
                          fill="#23211F"
                        />
                        <path
                          d="M24 76 L76 24 M24 52 L52 24 M48 76 L76 48"
                          stroke="#4A4640"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <rect
                          x="14"
                          y="14"
                          width="72"
                          height="72"
                          rx="6"
                          fill="none"
                          stroke="#111111"
                          strokeWidth="2"
                        />
                      </g>
                    )}

                    {/* Inactive alternate branch preview for switches */}
                    {inactiveConns.map(([a, b], idx) => (
                      <path
                        key={`ghost-${idx}`}
                        d={getSegmentPath(a, b)}
                        fill="none"
                        stroke="#D4CFC5"
                        strokeWidth="7"
                        strokeDasharray="6 6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ))}

                    {/* Base steel rails */}
                    {activeConns.map(([a, b], idx) => (
                      <g key={`rail-${idx}`}>
                        <path
                          d={getSegmentPath(a, b)}
                          fill="none"
                          stroke="#3B3834"
                          strokeWidth="12"
                          strokeLinecap="butt"
                          strokeLinejoin="round"
                        />
                        <path
                          d={getSegmentPath(a, b)}
                          fill="none"
                          stroke="#ECE9E2"
                          strokeWidth="4"
                          strokeLinecap="butt"
                          strokeLinejoin="round"
                        />
                      </g>
                    ))}

                    {/* Live colored metro route traces */}
                    {traces.map((tr, idx) => {
                      const meta = LINE_META[tr.lineId];
                      if (tr.derailedHere) {
                        const [ex, ey] = EDGE_POINT[tr.entryEdge];
                        return (
                          <g key={`trace-${tr.lineId}-${idx}`}>
                            <path
                              d={`M ${ex} ${ey} L 50 50`}
                              fill="none"
                              stroke={meta.color}
                              strokeWidth="8"
                              strokeLinecap="round"
                            />
                            <path
                              d="M 38 38 L 62 62 M 62 38 L 38 62"
                              stroke="#B91C1C"
                              strokeWidth="4.5"
                              strokeLinecap="round"
                            />
                          </g>
                        );
                      }
                      return (
                        <path
                          key={`trace-${tr.lineId}-${idx}`}
                          d={getSegmentPath(tr.entryEdge, tr.exitEdge)}
                          fill="none"
                          stroke={meta.color}
                          strokeWidth="8.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      );
                    })}

                    {/* Mechanical switch collars & pivot indicators */}
                    {tile.kind === 'turnout' && (
                      <g>
                        <circle
                          cx="50"
                          cy="50"
                          r="12"
                          fill="#FFFFFF"
                          stroke="#111111"
                          strokeWidth="2.5"
                        />
                        {(() => {
                          const targetDir = state === 0 ? tile.branch0 : tile.branch1;
                          const [dr, dc] = DIR_DELTA[targetDir];
                          return (
                            <line
                              x1="50"
                              y1="50"
                              x2={50 + dc * 10}
                              y2={50 + dr * 10}
                              stroke="#111111"
                              strokeWidth="3"
                              strokeLinecap="round"
                            />
                          );
                        })()}
                      </g>
                    )}

                    {tile.kind === 'double_curve' && (
                      <g>
                        <circle
                          cx="50"
                          cy="50"
                          r="12"
                          fill="#FFFFFF"
                          stroke="#111111"
                          strokeWidth="2.5"
                        />
                        <path
                          d={state === 0 ? 'M 43 43 L 57 57' : 'M 57 43 L 43 57'}
                          stroke="#111111"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </g>
                    )}

                    {tile.kind === 'cross_switch' && (
                      <g
                        transform={
                          state === 0 ? 'rotate(0 50 50)' : 'rotate(45 50 50)'
                        }
                      >
                        <rect
                          x="40"
                          y="40"
                          width="20"
                          height="20"
                          rx="3"
                          fill="#FFFFFF"
                          stroke="#111111"
                          strokeWidth="2.5"
                        />
                        <circle cx="50" cy="50" r="3" fill="#111111" />
                      </g>
                    )}

                    {/* Fixed diamond crossing plate */}
                    {tile.kind === 'fixed' && tile.shape === 'diamond' && (
                      <rect
                        x="43"
                        y="43"
                        width="14"
                        height="14"
                        fill="none"
                        stroke="#111111"
                        strokeWidth="2"
                      />
                    )}

                    {/* Collision marker */}
                    {collision && (
                      <g>
                        <circle
                          cx="50"
                          cy="50"
                          r="18"
                          fill="#DC2626"
                          stroke="#FFFFFF"
                          strokeWidth="2.5"
                        />
                        <text
                          x="50"
                          y="55"
                          textAnchor="middle"
                          fill="#FFFFFF"
                          fontSize="13"
                          fontWeight="600"
                          fontFamily="IBM Plex Mono, monospace"
                        >
                          T{collision.tick}
                        </text>
                      </g>
                    )}

                    {/* Live Animated Train Capsules */}
                    {trainsHere.map((lineId, idx) => {
                      const meta = LINE_META[lineId];
                      const offset =
                        trainsHere.length > 1 ? (idx === 0 ? -12 : 12) : 0;
                      return (
                        <g
                          key={`train-${lineId}`}
                          transform={`translate(${offset}, ${offset})`}
                        >
                          <circle
                            cx="50"
                            cy="50"
                            r="16"
                            fill={meta.color}
                            stroke="#FFFFFF"
                            strokeWidth="3"
                          />
                          <circle
                            cx="50"
                            cy="50"
                            r="16"
                            fill="none"
                            stroke="#111111"
                            strokeWidth="1.2"
                          />
                          <text
                            x="50"
                            y="55.5"
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="15"
                            fontWeight="600"
                            fontFamily="IBM Plex Sans, sans-serif"
                          >
                            {meta.code}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* Corner screw markers on switch plates */}
                  {isSwitch && (
                    <span className="switch-badge mono" aria-hidden="true">
                      SW
                    </span>
                  )}
                </CellTag>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
