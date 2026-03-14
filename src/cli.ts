#!/usr/bin/env node
/**
 * tokwave — live token/s waveform terminal UI
 *
 * Run: npx tokwave   (or: tokwave after npm install -g tokwave)
 *
 * Shows:
 *  - Audio-style waveform of token/s over time
 *  - Rolling tok/s rate
 *  - Session total tokens
 *  - Current tool being called
 *  - Sparkline burn history
 */

/* eslint-disable @typescript-eslint/no-require-imports */
const blessed = require('blessed');
const contrib = require('blessed-contrib');

import { readEvents, TokenEvent, STORE_PATH } from './store';
import * as fs from 'fs';

const REFRESH_MS = 500;
const WAVE_WIDTH = 120;

// ── blessed screen setup ───────────────────────────────────────────────────

const screen = blessed.screen({
  smartCSR: true,
  title: 'tokwave — Claude Code token visualizer',
});

const grid = new contrib.grid({ rows: 12, cols: 12, screen });

// Waveform (main visual)
const wave = grid.set(0, 0, 6, 12, contrib.line, {
  style: {
    line: 'cyan',
    text: 'white',
    baseline: 'black',
  },
  xLabelPadding: 3,
  xPadding: 5,
  showLegend: true,
  wholeNumbersOnly: false,
  label: ' tokwave — tok/s over time ',
});

// Sparkline for burn rate
const spark = grid.set(6, 0, 2, 6, contrib.sparkline, {
  label: ' token burn rate ',
  tags: true,
  style: { fg: 'yellow' },
});

// Stats box
const stats = grid.set(6, 6, 2, 6, blessed.box, {
  label: ' session stats ',
  tags: true,
  border: { type: 'line' },
  style: { border: { fg: 'green' } },
  content: 'Loading...',
});

// Tool log
const toolLog = grid.set(8, 0, 4, 12, contrib.log, {
  label: ' tool calls ',
  tags: true,
  style: {
    fg: 'white',
    border: { fg: 'magenta' },
  },
});

// ── state ─────────────────────────────────────────────────────────────────

let lastEvents: TokenEvent[] = [];
let lastMtime = 0;

// ── helpers ───────────────────────────────────────────────────────────────

function computeToksPerSec(events: TokenEvent[], windowMs = 1000): number[] {
  if (events.length === 0) return [];

  const now = Date.now();
  const oldest = now - WAVE_WIDTH * 1000;

  // Build time buckets: one per second for last WAVE_WIDTH seconds
  const buckets = new Array<number>(WAVE_WIDTH).fill(0);

  for (const e of events) {
    const age = now - e.ts;
    if (age > WAVE_WIDTH * 1000) continue;
    const bucket = WAVE_WIDTH - 1 - Math.floor(age / 1000);
    if (bucket >= 0 && bucket < WAVE_WIDTH) {
      buckets[bucket] += e.tokens;
    }
  }

  return buckets;
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

// ── render ────────────────────────────────────────────────────────────────

function render() {
  // Only re-read if file changed
  try {
    const stat = fs.statSync(STORE_PATH);
    if (stat.mtimeMs === lastMtime) {
      screen.render();
      return;
    }
    lastMtime = stat.mtimeMs;
  } catch {
    // file doesn't exist yet
  }

  const events = readEvents();
  lastEvents = events;

  const buckets = computeToksPerSec(events);
  const labels = buckets.map((_, i) => {
    const secsAgo = WAVE_WIDTH - 1 - i;
    return secsAgo % 10 === 0 ? `-${secsAgo}s` : '';
  });

  // Waveform
  const waveData = {
    title: 'tok/s',
    x: labels,
    y: buckets,
    style: { line: 'cyan' },
  };
  wave.setData([waveData]);

  // Sparkline (last 20 values)
  const sparkData = buckets.slice(-20);
  spark.setData(['tok/s'], [sparkData]);

  // Stats
  const totalTokens = events.reduce((sum, e) => sum + e.tokens, 0);
  const recentBuckets = buckets.slice(-5);
  const currentRate = recentBuckets.reduce((a, b) => a + b, 0) / 5;
  const lastTool = [...events].reverse().find((e) => e.tool)?.tool ?? 'idle';
  const sessionId = events[events.length - 1]?.session_id ?? 'unknown';

  stats.setContent(
    `{green-fg}Total tokens:{/green-fg}  ${formatNumber(totalTokens)}\n` +
      `{yellow-fg}Current rate:{/yellow-fg}  ${currentRate.toFixed(0)} tok/s\n` +
      `{cyan-fg}Active tool:{/cyan-fg}   ${lastTool}\n` +
      `{white-fg}Session:{/white-fg}       ${sessionId.substring(0, 16)}...`
  );

  // Tool log — show last 20 tool events
  const toolEvents = events
    .filter((e) => e.tool)
    .slice(-20);

  // Only log new ones
  for (const e of toolEvents) {
    const time = new Date(e.ts).toLocaleTimeString();
    const toks = formatNumber(e.tokens);
    toolLog.log(
      `{grey-fg}${time}{/grey-fg} {yellow-fg}${e.tool ?? ''}{/yellow-fg} {cyan-fg}+${toks} tok{/cyan-fg}`
    );
  }

  screen.render();
}

// ── keybinds ──────────────────────────────────────────────────────────────

screen.key(['escape', 'q', 'C-c'], () => {
  process.exit(0);
});

screen.key(['c'], () => {
  // Clear events
  try { fs.unlinkSync(STORE_PATH); } catch { /* ignore */ }
  toolLog.log('{red-fg}cleared{/red-fg}');
  screen.render();
});

// ── start ─────────────────────────────────────────────────────────────────

toolLog.log('{green-fg}tokwave started{/green-fg} — watching for Claude Code token events');
toolLog.log(`{grey-fg}store: ${STORE_PATH}{/grey-fg}`);
toolLog.log('{grey-fg}press q to quit, c to clear{/grey-fg}');

setInterval(render, REFRESH_MS);
render();
screen.render();
