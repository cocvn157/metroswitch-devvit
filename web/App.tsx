import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  HelpCircle,
  Lightbulb,
  Play,
  RotateCcw,
  Send,
  TrainFront,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  LINE_IDS,
  LINE_META,
  buildSpoilerFreeShareCard,
  cloneSwitchGrid,
  extractInitialSwitchStates,
  formatCoordLabel,
  formatElapsedTime,
  generateDailyPuzzle,
  generatePracticePuzzle,
  getPrevUtcDateKey,
  getRecentUtcDateKeys,
  getSmartHint,
  getUtcDateKey,
  simulateMetro,
  type MetroPuzzle,
  type SmartHint,
} from '../shared/metroEngine';
import { MetroBoard } from './components/MetroBoard';
import { playTone } from './utils/sound';

interface LeaderboardRow {
  username: string;
  movesUsed: number;
  parMoves: number;
  elapsedSec: number;
  hintsUsed: number;
  streak: number;
}

type ActiveMode = 'daily' | 'easy' | 'master';

const STORAGE_STREAK = 'metroswitch_streak_v1';
const STORAGE_LAST_SOLVED = 'metroswitch_last_solved_v1';
const STORAGE_SOLVED_PREFIX = 'metroswitch_solved_v1_';
const STORAGE_LOCAL_LB = 'metroswitch_local_lb_v1';

function readLocalStreak(todayKey: string): number {
  try {
    const raw = localStorage.getItem(STORAGE_STREAK);
    const last = localStorage.getItem(STORAGE_LAST_SOLVED);
    const prev = getPrevUtcDateKey(todayKey, 1);
    let streak = parseInt(raw || '0', 10) || 0;
    if (last && last !== todayKey && last !== prev) {
      streak = 0;
    }
    return streak;
  } catch {
    return 0;
  }
}

function recordLocalSolve(
  dateKey: string,
  movesUsed: number,
  parMoves: number,
  elapsedSec: number,
  hintsUsed: number
): number {
  try {
    const solvedKey = `${STORAGE_SOLVED_PREFIX}${dateKey}`;
    const already = localStorage.getItem(solvedKey);
    const currentStreak = readLocalStreak(dateKey);
    const last = localStorage.getItem(STORAGE_LAST_SOLVED);
    const prev = getPrevUtcDateKey(dateKey, 1);

    let nextStreak = currentStreak;
    if (!already) {
      nextStreak = last === prev ? currentStreak + 1 : 1;
      localStorage.setItem(STORAGE_STREAK, String(nextStreak));
      localStorage.setItem(STORAGE_LAST_SOLVED, dateKey);
      localStorage.setItem(
        solvedKey,
        JSON.stringify({
          movesUsed,
          parMoves,
          elapsedSec,
          hintsUsed,
          solvedAt: new Date().toISOString(),
        })
      );
    }
    return nextStreak;
  } catch {
    return 1;
  }
}

function isLocalDateSolved(dateKey: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${STORAGE_SOLVED_PREFIX}${dateKey}`));
  } catch {
    return false;
  }
}

function readLocalLeaderboard(dateKey: string): LeaderboardRow[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_LOCAL_LB}_${dateKey}`);
    return raw ? (JSON.parse(raw) as LeaderboardRow[]) : [];
  } catch {
    return [];
  }
}

function writeLocalLeaderboard(dateKey: string, row: LeaderboardRow): LeaderboardRow[] {
  try {
    const list = readLocalLeaderboard(dateKey);
    const idx = list.findIndex((e) => e.username === row.username);
    if (idx >= 0) {
      list[idx] = row;
    } else {
      list.push(row);
    }
    list.sort(
      (a, b) =>
        a.hintsUsed - b.hintsUsed ||
        a.movesUsed - b.movesUsed ||
        a.elapsedSec - b.elapsedSec
    );
    const trimmed = list.slice(0, 10);
    localStorage.setItem(`${STORAGE_LOCAL_LB}_${dateKey}`, JSON.stringify(trimmed));
    return trimmed;
  } catch {
    return [row];
  }
}

export function App() {
  const todayKey = useMemo(() => getUtcDateKey(), []);
  const archiveDates = useMemo(() => getRecentUtcDateKeys(7, todayKey), [todayKey]);

  const [mode, setMode] = useState<ActiveMode>('daily');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [practiceSeed, setPracticeSeed] = useState<number>(0);

  const puzzle: MetroPuzzle = useMemo(() => {
    if (mode === 'daily') {
      return generateDailyPuzzle(selectedDateKey);
    }
    return generatePracticePuzzle(mode, practiceSeed);
  }, [mode, selectedDateKey, practiceSeed]);

  const [switchStates, setSwitchStates] = useState<number[][]>(() =>
    extractInitialSwitchStates(puzzle)
  );
  const [history, setHistory] = useState<number[][][]>(() => [
    extractInitialSwitchStates(puzzle),
  ]);
  const [cursor, setCursor] = useState<{ row: number; col: number }>(
    () => puzzle.switchCoords[0] ?? { row: 0, col: 0 }
  );

  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [hintsUsed, setHintsUsed] = useState<number>(0);
  const [activeHint, setActiveHint] = useState<SmartHint | null>(null);
  const [isSolved, setIsSolved] = useState<boolean>(false);
  const [animTick, setAnimTick] = useState<number | null>(null);
  const [dispatchStatus, setDispatchStatus] = useState<string | null>(null);

  const [backendMode, setBackendMode] = useState<'devvit' | 'standalone'>('standalone');
  const [username, setUsername] = useState<string>('dispatcher');
  const [streak, setStreak] = useState<number>(() => readLocalStreak(todayKey));
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>(() =>
    readLocalLeaderboard(todayKey)
  );
  const [shareCardText, setShareCardText] = useState<string>('');
  const [copiedShare, setCopiedShare] = useState<boolean>(false);
  const [commentNotice, setCommentNotice] = useState<string | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [showArchive, setShowArchive] = useState<boolean>(false);

  const animTimerRef = useRef<number | null>(null);

  const clearDispatchAnimation = useCallback(() => {
    if (animTimerRef.current !== null) {
      window.clearInterval(animTimerRef.current);
      animTimerRef.current = null;
    }
    setAnimTick(null);
  }, []);

  // Reset board state when puzzle changes
  useEffect(() => {
    clearDispatchAnimation();
    const initial = extractInitialSwitchStates(puzzle);
    setSwitchStates(initial);
    setHistory([cloneSwitchGrid(initial)]);
    setCursor(puzzle.switchCoords[0] ?? { row: 0, col: 0 });
    setElapsedSec(0);
    setHintsUsed(0);
    setActiveHint(null);
    setIsSolved(false);
    setDispatchStatus(null);
    setShareCardText('');
    setCopiedShare(false);
    setCommentNotice(null);
  }, [puzzle, clearDispatchAnimation]);

  // Fetch Devvit server state on mount (strictly guarded to avoid 404 console errors on static web)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname;
    const devvitHint =
      host.endsWith('devvit.net') || window.location.search.includes('devvit=1');
    if (!devvitHint) return;

    let cancelled = false;
    fetch('/api/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || data.mode !== 'devvit') return;
        setBackendMode('devvit');
        if (data.username) setUsername(data.username);
        if (typeof data.streak === 'number') setStreak(data.streak);
        if (Array.isArray(data.leaderboard)) setLeaderboard(data.leaderboard);
      })
      .catch(() => {
        // Standalone GitHub Pages / Vite dev preview
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Elapsed timer
  useEffect(() => {
    if (isSolved || showHelp || showArchive) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isSolved, showHelp, showArchive]);

  // Live route simulation based on current switch states
  const simulation = useMemo(
    () => simulateMetro(puzzle, switchStates),
    [puzzle, switchStates]
  );

  const movesUsed = Math.max(0, history.length - 1);

  const toggleSwitchAt = useCallback(
    (row: number, col: number) => {
      if (isSolved || animTick !== null) return;
      const tile = puzzle.grid[row][col];
      if (tile.locked) return;

      setCursor({ row, col });
      setActiveHint(null);
      setDispatchStatus(null);

      setSwitchStates((prev) => {
        const next = cloneSwitchGrid(prev);
        next[row][col] = next[row][col] === 0 ? 1 : 0;
        setHistory((h) => [...h, cloneSwitchGrid(next)]);
        return next;
      });
      playTone(soundEnabled, 'switch');
    },
    [isSolved, animTick, puzzle, soundEnabled]
  );

  const handleUndo = useCallback(() => {
    if (isSolved || animTick !== null || history.length <= 1) return;
    const nextHistory = history.slice(0, -1);
    setHistory(nextHistory);
    setSwitchStates(cloneSwitchGrid(nextHistory[nextHistory.length - 1]));
    setActiveHint(null);
    setDispatchStatus(null);
    playTone(soundEnabled, 'undo');
  }, [isSolved, animTick, history, soundEnabled]);

  const handleReset = useCallback(() => {
    if (animTick !== null) return;
    const initial = extractInitialSwitchStates(puzzle);
    setSwitchStates(initial);
    setHistory([cloneSwitchGrid(initial)]);
    setActiveHint(null);
    setIsSolved(false);
    setDispatchStatus(null);
    setShareCardText('');
    playTone(soundEnabled, 'undo');
  }, [animTick, puzzle, soundEnabled]);

  const handleHint = useCallback(() => {
    if (isSolved || animTick !== null) return;
    const hint = getSmartHint(puzzle, switchStates);
    if (!hint) {
      setDispatchStatus('All lines already have a collision-free route. Dispatch trains.');
      return;
    }
    setActiveHint(hint);
    setCursor({ row: hint.row, col: hint.col });
    setHintsUsed((prev) => prev + 1);
    playTone(soundEnabled, 'hint');
  }, [isSolved, animTick, puzzle, switchStates, soundEnabled]);

  const finalizeVictory = useCallback(
    (finalMoves: number) => {
      setIsSolved(true);
      playTone(soundEnabled, 'solve');

      let nextStreak = streak;
      if (mode === 'daily' && selectedDateKey === todayKey) {
        nextStreak = recordLocalSolve(
          todayKey,
          finalMoves,
          puzzle.parMoves,
          elapsedSec,
          hintsUsed
        );
        setStreak(nextStreak);
      }

      const card = buildSpoilerFreeShareCard({
        puzzle,
        movesUsed: finalMoves,
        hintsUsed,
        elapsedSec,
        streak: nextStreak,
        simulation,
      });
      setShareCardText(card);

      if (backendMode === 'devvit' && mode === 'daily' && selectedDateKey === todayKey) {
        fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            switchStates,
            movesUsed: finalMoves,
            elapsedSec,
            hintsUsed,
          }),
        })
          .then((r) => r.json())
          .then((data) => {
            if (data.ok) {
              if (typeof data.streak === 'number') setStreak(data.streak);
              if (data.shareCard) setShareCardText(data.shareCard);
              if (Array.isArray(data.leaderboard)) setLeaderboard(data.leaderboard);
            }
          })
          .catch(() => {});
      } else if (mode === 'daily') {
        const updatedLb = writeLocalLeaderboard(selectedDateKey, {
          username,
          movesUsed: finalMoves,
          parMoves: puzzle.parMoves,
          elapsedSec,
          hintsUsed,
          streak: nextStreak,
        });
        setLeaderboard(updatedLb);
      }
    },
    [
      soundEnabled,
      streak,
      mode,
      selectedDateKey,
      todayKey,
      puzzle,
      elapsedSec,
      hintsUsed,
      simulation,
      backendMode,
      switchStates,
      username,
    ]
  );

  const handleDispatch = useCallback(() => {
    if (animTick !== null || isSolved) return;
    const totalTicks = Math.max(1, simulation.maxTick);
    let currentTick = 1;
    setAnimTick(1);
    setDispatchStatus(null);
    playTone(soundEnabled, 'tick');

    animTimerRef.current = window.setInterval(() => {
      currentTick += 1;
      if (currentTick > totalTicks) {
        clearDispatchAnimation();
        if (simulation.isSolved) {
          finalizeVictory(movesUsed);
        } else {
          playTone(soundEnabled, 'collision');
          if (simulation.collisions.length > 0) {
            const c = simulation.collisions[0];
            setDispatchStatus(
              `Collision at ${formatCoordLabel(c.row, c.col)} on tick ${c.tick}`
            );
          } else {
            const failed = LINE_IDS.map((id) => simulation.lines[id]).find(
              (t) => !t.arrived
            );
            setDispatchStatus(
              failed?.failReason ?? 'One or more lines failed to reach terminal'
            );
          }
        }
        return;
      }
      setAnimTick(currentTick);
      playTone(soundEnabled, 'tick');
    }, 155);
  }, [
    animTick,
    isSolved,
    simulation,
    soundEnabled,
    clearDispatchAnimation,
    finalizeVictory,
    movesUsed,
  ]);

  // Cleanup interval on unmount
  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearInterval(animTimerRef.current);
      }
    };
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showHelp || showArchive) {
        if (e.key === 'Escape') {
          setShowHelp(false);
          setShowArchive(false);
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        setCursor((c) => ({ row: Math.max(0, c.row - 1), col: c.col }));
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setCursor((c) => ({ row: Math.min(5, c.row + 1), col: c.col }));
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        setCursor((c) => ({ row: c.row, col: Math.max(0, c.col - 1) }));
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setCursor((c) => ({ row: c.row, col: Math.min(5, c.col + 1) }));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        toggleSwitchAt(cursor.row, cursor.col);
      } else if (e.key === ' ') {
        e.preventDefault();
        handleDispatch();
      } else if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        handleUndo();
      } else if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        handleHint();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        handleReset();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showHelp,
    showArchive,
    cursor,
    toggleSwitchAt,
    handleDispatch,
    handleUndo,
    handleHint,
    handleReset,
  ]);

  const handleCopyShare = async () => {
    if (!shareCardText) return;
    try {
      await navigator.clipboard.writeText(shareCardText);
      setCopiedShare(true);
      window.setTimeout(() => setCopiedShare(false), 2000);
    } catch {
      setCommentNotice('Clipboard unavailable in this browser');
    }
  };

  const handlePostRedditComment = async () => {
    if (!shareCardText) return;
    if (backendMode !== 'devvit') {
      await handleCopyShare();
      setCommentNotice('Copied card; Reddit comment posting runs inside Devvit');
      return;
    }
    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shareCard: shareCardText }),
      });
      if (!res.ok) throw new Error('Failed');
      setCommentNotice('Posted score card to thread comments');
    } catch {
      setCommentNotice('Could not post comment right now');
    }
  };

  const modeSubtitle =
    mode === 'daily'
      ? `MetroSwitch #${puzzle.puzzleNumber} · ${selectedDateKey}`
      : `Practice ${mode === 'easy' ? 'Easy' : 'Master'} · #${practiceSeed + 1}`;

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="22" height="22">
              <path
                d="M4 10H15L21 16H28"
                fill="none"
                stroke="#DC2626"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M15 4V28"
                fill="none"
                stroke="#0D9488"
                strokeWidth="3.5"
                strokeLinecap="round"
              />
              <circle
                cx="15"
                cy="10"
                r="3.2"
                fill="#FFFFFF"
                stroke="#111111"
                strokeWidth="2"
              />
              <circle cx="25" cy="24" r="3.5" fill="#D97706" />
            </svg>
          </div>
          <div>
            <h1 className="brand-title">MetroSwitch Daily</h1>
            <p className="brand-sub mono">{modeSubtitle}</p>
          </div>
        </div>

        <nav className="topbar-controls" aria-label="Game modes and tools">
          <div className="mode-group" role="tablist" aria-label="Puzzle mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'daily' && selectedDateKey === todayKey}
              className={`mode-btn ${
                mode === 'daily' && selectedDateKey === todayKey ? 'is-active' : ''
              }`}
              onClick={() => {
                setMode('daily');
                setSelectedDateKey(todayKey);
              }}
            >
              Today
            </button>
            <button
              type="button"
              className={`mode-btn ${
                mode === 'daily' && selectedDateKey !== todayKey ? 'is-active' : ''
              }`}
              onClick={() => setShowArchive(true)}
            >
              <Calendar size={16} strokeWidth={1.75} />
              <span>Archive</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'easy'}
              className={`mode-btn ${mode === 'easy' ? 'is-active' : ''}`}
              onClick={() => setMode('easy')}
            >
              Easy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'master'}
              className={`mode-btn ${mode === 'master' ? 'is-active' : ''}`}
              onClick={() => setMode('master')}
            >
              Master
            </button>
          </div>

          <div className="meta-actions">
            <div className="streak-readout mono" title="Daily UTC streak">
              <Award size={16} strokeWidth={1.75} />
              <span>{streak}d streak</span>
            </div>
            <button
              type="button"
              className="icon-btn"
              aria-label="How to play"
              onClick={() => setShowHelp(true)}
            >
              <HelpCircle size={16} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="icon-btn"
              aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
              onClick={() => setSoundEnabled((s) => !s)}
            >
              {soundEnabled ? (
                <Volume2 size={16} strokeWidth={1.75} />
              ) : (
                <VolumeX size={16} strokeWidth={1.75} />
              )}
            </button>
          </div>
        </nav>
      </header>

      {/* Main 2-Column Workspace */}
      <main className="workspace">
        {/* Left Column: Transit Map & Controls */}
        <section className="card map-panel" aria-label="Subway junction map">
          {/* Telemetry Header */}
          <div className="telemetry-bar">
            <div className="line-pills">
              {LINE_IDS.map((id) => {
                const meta = LINE_META[id];
                const trace = simulation.lines[id];
                const statusText = trace.collided
                  ? `Collision ${trace.failCoord ? formatCoordLabel(trace.failCoord.row, trace.failCoord.col) : ''}`
                  : trace.arrived
                    ? `${trace.arrivedTick}t`
                    : trace.failCoord
                      ? `Stop ${formatCoordLabel(trace.failCoord.row, trace.failCoord.col)}`
                      : 'Blocked';

                return (
                  <div
                    key={id}
                    className={`line-status-chip ${
                      trace.arrived && !trace.collided
                        ? 'is-routed'
                        : trace.collided || trace.derailed
                          ? 'is-alert'
                          : ''
                    }`}
                  >
                    <span
                      className="line-dot mono"
                      style={{ backgroundColor: meta.color }}
                    >
                      {meta.code}
                    </span>
                    <span className="line-name">{meta.name}</span>
                    <span className="line-tick mono">{statusText}</span>
                  </div>
                );
              })}
            </div>

            <div className="par-metrics mono">
              <span>
                Moves {movesUsed}/{puzzle.parMoves}
              </span>
              <span className="metric-sep">·</span>
              <span>{formatElapsedTime(elapsedSec)}</span>
            </div>
          </div>

          {/* 6x6 Vignelli Subway Map */}
          <MetroBoard
            puzzle={puzzle}
            switchStates={switchStates}
            simulation={simulation}
            cursor={cursor}
            hintCoord={activeHint ? { row: activeHint.row, col: activeHint.col } : null}
            animTick={animTick}
            disabled={isSolved || animTick !== null}
            onToggleSwitch={toggleSwitchAt}
            onSelectCursor={(row, col) => setCursor({ row, col })}
          />

          {/* Tactile Control Bar */}
          <div className="control-bar">
            <button
              type="button"
              className={`btn btn-primary ${simulation.isSolved ? 'is-ready' : ''}`}
              disabled={animTick !== null || isSolved}
              onClick={handleDispatch}
            >
              <Play size={16} strokeWidth={1.75} />
              <span>
                {animTick !== null
                  ? `Running tick ${animTick}/${simulation.maxTick}`
                  : isSolved
                    ? 'All lines arrived'
                    : 'Dispatch trains'}
              </span>
              <kbd className="keycap mono">Space</kbd>
            </button>

            <div className="secondary-controls">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isSolved || animTick !== null || history.length <= 1}
                onClick={handleUndo}
              >
                <Undo2 size={16} strokeWidth={1.75} />
                <span>Undo</span>
                <kbd className="keycap mono">Z</kbd>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={isSolved || animTick !== null}
                onClick={handleHint}
              >
                <Lightbulb size={16} strokeWidth={1.75} />
                <span>Hint</span>
                <kbd className="keycap mono">H</kbd>
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                disabled={animTick !== null}
                onClick={handleReset}
              >
                <RotateCcw size={16} strokeWidth={1.75} />
                <span>Reset</span>
                <kbd className="keycap mono">R</kbd>
              </button>

              {mode !== 'daily' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setPracticeSeed((s) => s + 1)}
                >
                  <span>Next</span>
                  <ChevronRight size={16} strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          {/* Inline Hint or Collision Notice */}
          {activeHint && (
            <div className="notice notice-hint" role="status">
              <Lightbulb size={16} strokeWidth={1.75} />
              <span>{activeHint.explanation}</span>
            </div>
          )}

          {dispatchStatus && !activeHint && (
            <div className="notice notice-alert" role="status">
              <AlertTriangle size={16} strokeWidth={1.75} />
              <span>{dispatchStatus}</span>
            </div>
          )}
        </section>

        {/* Right Column: Share / Briefing + Standings */}
        <aside className="sidebar">
          {isSolved ? (
            <section className="card panel-block share-panel" aria-label="Dispatch cleared">
              <div className="panel-header">
                <div className="panel-title-row">
                  <TrainFront size={16} strokeWidth={1.75} />
                  <h2>Route cleared</h2>
                </div>
                <span className="status-tag mono">0 Collision</span>
              </div>

              <div className="stat-row">
                <div className="stat-box">
                  <span className="stat-label">Switches</span>
                  <span className="stat-value mono">
                    {movesUsed}/{puzzle.parMoves}
                  </span>
                </div>
                <div className="stat-box">
                  <span className="stat-label">Time</span>
                  <span className="stat-value mono">
                    {formatElapsedTime(elapsedSec)}
                  </span>
                </div>
                <div className="stat-box">
                  <span className="stat-label">Hints</span>
                  <span className="stat-value mono">{hintsUsed}</span>
                </div>
              </div>

              <pre className="share-preview mono">{shareCardText}</pre>

              <div className="share-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handlePostRedditComment}
                >
                  <Send size={16} strokeWidth={1.75} />
                  <span>Post to comments</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleCopyShare}
                >
                  {copiedShare ? (
                    <Check size={16} strokeWidth={1.75} />
                  ) : (
                    <Copy size={16} strokeWidth={1.75} />
                  )}
                  <span>{copiedShare ? 'Copied' : 'Copy card'}</span>
                </button>
              </div>

              {commentNotice && <p className="quiet-note">{commentNotice}</p>}
            </section>
          ) : (
            <section className="card panel-block" aria-label="Switch legend">
              <div className="panel-header">
                <h2>Dispatch brief</h2>
                <span className="quiet-meta mono">
                  Par {puzzle.parMoves} {puzzle.parMoves === 1 ? 'move' : 'moves'}
                </span>
              </div>
              <p className="brief-copy">
                Flip junction switches so Express Red, Circle Teal, and Shuttle Gold
                reach their matching terminals with zero simultaneous-tick collisions.
              </p>

              <ul className="legend-list">
                <li className="legend-item">
                  <span className="legend-swatch">
                    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
                      <path d="M4 16H28" stroke="#3B3834" strokeWidth="3.5" />
                      <path
                        d="M16 16L22 10L22 4"
                        stroke="#B8B3A8"
                        strokeWidth="2.5"
                        strokeDasharray="3 3"
                        fill="none"
                      />
                      <circle
                        cx="16"
                        cy="16"
                        r="4.5"
                        fill="#FFFFFF"
                        stroke="#111111"
                        strokeWidth="1.8"
                      />
                    </svg>
                  </span>
                  <div>
                    <div className="legend-name">Turnout junction</div>
                    <div className="legend-desc">Toggles blade between straight and 45° bend</div>
                  </div>
                </li>
                <li className="legend-item">
                  <span className="legend-swatch">
                    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
                      <path
                        d="M16 4V11L21 16H28M4 16H11L16 21V28"
                        stroke="#3B3834"
                        strokeWidth="3"
                        fill="none"
                      />
                      <circle
                        cx="16"
                        cy="16"
                        r="4.5"
                        fill="#FFFFFF"
                        stroke="#111111"
                        strokeWidth="1.8"
                      />
                    </svg>
                  </span>
                  <div>
                    <div className="legend-name">Dual-elbow turntable</div>
                    <div className="legend-desc">Rotates paired 90° curves by 90 degrees</div>
                  </div>
                </li>
                <li className="legend-item">
                  <span className="legend-swatch">
                    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
                      <path d="M16 4V28M4 16H28" stroke="#3B3834" strokeWidth="3" />
                      <rect
                        x="12"
                        y="12"
                        width="8"
                        height="8"
                        rx="1.5"
                        fill="#FFFFFF"
                        stroke="#111111"
                        strokeWidth="1.8"
                      />
                    </svg>
                  </span>
                  <div>
                    <div className="legend-name">Diamond crossover</div>
                    <div className="legend-desc">Switches between straight cross and dual divert</div>
                  </div>
                </li>
                <li className="legend-item">
                  <span className="legend-swatch">
                    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
                      <rect
                        x="6"
                        y="6"
                        width="20"
                        height="20"
                        rx="3"
                        fill="#23211F"
                      />
                      <path
                        d="M9 23L23 9"
                        stroke="#6B675E"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                  <div>
                    <div className="legend-name">Maintenance pillar</div>
                    <div className="legend-desc">Blocked support column; trains derail on contact</div>
                  </div>
                </li>
              </ul>
            </section>
          )}

          {/* Standings Panel */}
          <section className="card panel-block" aria-label="Daily standings">
            <div className="panel-header">
              <h2>{mode === 'daily' ? 'Daily standings' : 'Today standings'}</h2>
              <span className="quiet-meta mono">
                {backendMode === 'devvit' ? 'Subreddit' : 'Local'}
              </span>
            </div>

            {leaderboard.length === 0 ? (
              <p className="quiet-note">
                No dispatches recorded for this board yet. Clear today's network to log the
                first run.
              </p>
            ) : (
              <ol className="lb-list">
                {leaderboard.map((row, idx) => (
                  <li key={`${row.username}-${idx}`} className="lb-row">
                    <span className="lb-rank mono">{idx + 1}.</span>
                    <span className="lb-user">{row.username}</span>
                    <span className="lb-score mono">
                      {row.movesUsed}/{row.parMoves} · {formatElapsedTime(row.elapsedSec)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </aside>
      </main>

      {/* Archive Modal (7 Days) */}
      {showArchive && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Daily puzzle archive"
          onClick={() => setShowArchive(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>7-day puzzle archive</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close archive"
                onClick={() => setShowArchive(false)}
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
            <div className="archive-list">
              {archiveDates.map((dKey, idx) => {
                const p = generateDailyPuzzle(dKey);
                const solved = isLocalDateSolved(dKey);
                const isSelected = mode === 'daily' && selectedDateKey === dKey;
                return (
                  <button
                    key={dKey}
                    type="button"
                    className={`archive-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      setMode('daily');
                      setSelectedDateKey(dKey);
                      setShowArchive(false);
                    }}
                  >
                    <div className="archive-info">
                      <span className="archive-num mono">MetroSwitch #{p.puzzleNumber}</span>
                      <span className="archive-date mono">
                        {idx === 0 ? `${dKey} (Today)` : dKey}
                      </span>
                    </div>
                    <div className="archive-meta mono">
                      <span>Par {p.parMoves}</span>
                      {solved && (
                        <span className="archive-done">
                          <Check size={14} strokeWidth={2} />
                        </span>
                      )}
                      <ChevronLeft
                        size={14}
                        strokeWidth={1.75}
                        style={{ transform: 'rotate(180deg)' }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* How to Play Modal */}
      {showHelp && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="How to play MetroSwitch Daily"
          onClick={() => setShowHelp(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>How to play MetroSwitch Daily</h2>
              <button
                type="button"
                className="icon-btn"
                aria-label="Close help"
                onClick={() => setShowHelp(false)}
              >
                <X size={16} strokeWidth={1.75} />
              </button>
            </div>
            <div className="help-body">
              <p>
                Route all three commuter lines from their start portals (R1, T1, G1) to
                their matching destination terminals (R2, T2, G2) on the 6×6 junction map.
              </p>
              <ul>
                <li>
                  Click any bordered <strong>SW</strong> switch tile (or use Arrow/WASD +
                  Enter) to toggle its blades or rotate curves.
                </li>
                <li>
                  All three trains depart simultaneously at Tick 1 and advance one cell per
                  tick. Trains may cross the same diamond interlocking on{' '}
                  <strong>different ticks</strong>, but arriving at the same cell on the{' '}
                  <strong>same tick</strong> causes a collision.
                </li>
                <li>
                  Press <strong>Dispatch trains</strong> (or Space) to run the simulation
                  and lock in your score against today&apos;s switch par.
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
