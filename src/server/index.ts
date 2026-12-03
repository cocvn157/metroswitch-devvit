import express from 'express';
import { createServer, getServerPort, redis, reddit, context } from '@devvit/web/server';
import {
  buildSpoilerFreeShareCard,
  generateDailyPuzzle,
  getPrevUtcDateKey,
  getUtcDateKey,
  verifyMetroSolution,
} from '../../shared/metroEngine.js';

const app = express();
app.use(express.json());

export interface LeaderboardEntry {
  username: string;
  movesUsed: number;
  parMoves: number;
  elapsedSec: number;
  hintsUsed: number;
  streak: number;
}

app.get('/api/state', async (_req, res) => {
  try {
    const dateKey = getUtcDateKey();
    const puzzle = generateDailyPuzzle(dateKey);
    const user = await reddit.getCurrentUser().catch(() => null);
    const username = user?.username || 'redditor';

    const streakKey = `metroswitch:streak:${username}`;
    const lastSolvedKey = `metroswitch:last_solved:${username}`;
    const solvedKey = `metroswitch:solved:${dateKey}:${username}`;
    const lbKey = `metroswitch:leaderboard:${dateKey}`;

    const [streakRaw, lastSolved, solvedRaw, lbRaw] = await Promise.all([
      redis.get(streakKey),
      redis.get(lastSolvedKey),
      redis.get(solvedKey),
      redis.get(lbKey),
    ]);

    const prevDay = getPrevUtcDateKey(dateKey);
    let streak = parseInt(streakRaw || '0', 10);
    if (lastSolved && lastSolved !== dateKey && lastSolved !== prevDay) {
      streak = 0;
    }

    const leaderboard: LeaderboardEntry[] = lbRaw ? JSON.parse(lbRaw) : [];

    res.json({
      mode: 'devvit',
      username,
      dateKey,
      puzzle,
      streak,
      todayResult: solvedRaw ? JSON.parse(solvedRaw) : null,
      leaderboard: leaderboard.slice(0, 10),
    });
  } catch (err) {
    console.error('GET /api/state error:', err);
    res.status(500).json({ error: 'Failed to load daily MetroSwitch state' });
  }
});

app.post('/api/submit', async (req, res) => {
  try {
    const {
      switchStates,
      movesUsed,
      elapsedSec,
      hintsUsed,
    } = req.body as {
      switchStates: number[][];
      movesUsed: number;
      elapsedSec: number;
      hintsUsed?: number;
    };

    const dateKey = getUtcDateKey();
    const puzzle = generateDailyPuzzle(dateKey);
    const verification = verifyMetroSolution(puzzle, switchStates);

    if (!verification.valid) {
      res.status(400).json({
        error: verification.reason || 'Submitted switch configuration has collisions or incomplete routes',
        collisions: verification.result.collisions,
      });
      return;
    }

    const user = await reddit.getCurrentUser().catch(() => null);
    const username = user?.username || 'redditor';
    const streakKey = `metroswitch:streak:${username}`;
    const lastSolvedKey = `metroswitch:last_solved:${username}`;
    const solvedKey = `metroswitch:solved:${dateKey}:${username}`;
    const lbKey = `metroswitch:leaderboard:${dateKey}`;

    const [alreadySolved, lastSolved, streakRaw, lbRaw] = await Promise.all([
      redis.get(solvedKey),
      redis.get(lastSolvedKey),
      redis.get(streakKey),
      redis.get(lbKey),
    ]);

    let streak = parseInt(streakRaw || '0', 10);
    if (!alreadySolved) {
      const prevDay = getPrevUtcDateKey(dateKey);
      streak = lastSolved === prevDay ? streak + 1 : 1;
      await Promise.all([
        redis.set(streakKey, String(streak)),
        redis.set(lastSolvedKey, dateKey),
      ]);
    }

    const safeMoves = Math.max(puzzle.parMoves, Math.floor(Number(movesUsed) || puzzle.parMoves));
    const safeElapsed = Math.max(1, Math.floor(Number(elapsedSec) || 1));
    const safeHints = Math.max(0, Math.floor(Number(hintsUsed) || 0));

    const resultRecord = {
      movesUsed: safeMoves,
      parMoves: puzzle.parMoves,
      elapsedSec: safeElapsed,
      hintsUsed: safeHints,
      streak,
      solvedAt: new Date().toISOString(),
    };

    if (!alreadySolved) {
      await redis.set(solvedKey, JSON.stringify(resultRecord));
    }

    const leaderboard: LeaderboardEntry[] = lbRaw ? JSON.parse(lbRaw) : [];
    const existingIdx = leaderboard.findIndex((e) => e.username === username);
    const entry: LeaderboardEntry = {
      username,
      movesUsed: safeMoves,
      parMoves: puzzle.parMoves,
      elapsedSec: safeElapsed,
      hintsUsed: safeHints,
      streak,
    };

    if (existingIdx >= 0) {
      const prev = leaderboard[existingIdx];
      const isBetter =
        entry.hintsUsed < prev.hintsUsed ||
        (entry.hintsUsed === prev.hintsUsed && entry.movesUsed < prev.movesUsed) ||
        (entry.hintsUsed === prev.hintsUsed &&
          entry.movesUsed === prev.movesUsed &&
          entry.elapsedSec < prev.elapsedSec);
      if (isBetter) {
        leaderboard[existingIdx] = entry;
      }
    } else {
      leaderboard.push(entry);
    }

    leaderboard.sort(
      (a, b) =>
        a.hintsUsed - b.hintsUsed ||
        a.movesUsed - b.movesUsed ||
        a.elapsedSec - b.elapsedSec
    );
    await redis.set(lbKey, JSON.stringify(leaderboard.slice(0, 50)));

    if (context.subredditName && username !== 'redditor') {
      await reddit
        .setUserFlair({
          subredditName: context.subredditName,
          username,
          text: `${streak}d MetroSwitch Streak`,
        })
        .catch(() => {});
    }

    const shareCard = buildSpoilerFreeShareCard({
      puzzle,
      movesUsed: safeMoves,
      hintsUsed: safeHints,
      elapsedSec: safeElapsed,
      streak,
      simulation: verification.result,
    });

    res.json({
      ok: true,
      streak,
      shareCard,
      leaderboard: leaderboard.slice(0, 10),
    });
  } catch (err) {
    console.error('POST /api/submit error:', err);
    res.status(500).json({ error: 'Failed to submit MetroSwitch solution' });
  }
});

app.post('/api/share-comment', async (req, res) => {
  try {
    const { shareCard } = req.body as { shareCard?: string };
    if (!shareCard || !context.postId) {
      res.status(400).json({ error: 'Missing shareCard or postId' });
      return;
    }
    await reddit.submitComment({
      id: context.postId,
      text: shareCard,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('POST /api/share-comment error:', err);
    res.status(500).json({ error: 'Failed to post Reddit comment' });
  }
});

async function createMetroSwitchPost() {
  const dateKey = getUtcDateKey();
  const daily = generateDailyPuzzle(dateKey);
  return reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: `MetroSwitch #${daily.puzzleNumber} — Daily 6×6 Subway Routing (${dateKey})`,
    entry: 'default',
  });
}

app.post('/internal/on-app-install', async (_req, res) => {
  try {
    const post = await createMetroSwitchPost();
    res.json({ status: 'ok', postId: post.id, url: post.url });
  } catch (err) {
    console.error('POST /internal/on-app-install error:', err);
    res.status(500).json({ error: 'Failed to create MetroSwitch post on install' });
  }
});

app.post('/internal/menu/post-create', async (_req, res) => {
  try {
    const post = await createMetroSwitchPost();
    const shortId = post.id.replace(/^t3_/, '');
    res.json({
      navigateTo:
        post.url || `https://reddit.com/r/${context.subredditName}/comments/${shortId}`,
    });
  } catch (err) {
    console.error('POST /internal/menu/post-create error:', err);
    res.status(400).json({ status: 'error', message: 'Failed to create post' });
  }
});

const server = createServer(app);
server.on('error', (err) => console.error(`Server error: ${err.stack}`));
server.listen(getServerPort());
