/**
 * Shared in-memory ring buffer for token events.
 * Hook writes via IPC file. CLI reads and renders.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export const STORE_PATH = path.join(os.tmpdir(), 'tokwave-events.jsonl');
export const MAX_EVENTS = 500;

export interface TokenEvent {
  ts: number;          // unix ms
  tokens: number;      // tokens in this event
  toks_per_sec: number;
  tool?: string;       // tool name if PostToolUse
  event_type: string;  // PreToolUse | PostToolUse | UserPromptSubmit
  session_id?: string;
}

export function appendEvent(event: TokenEvent): void {
  const line = JSON.stringify(event) + '\n';
  fs.appendFileSync(STORE_PATH, line);

  // Trim to MAX_EVENTS
  try {
    const content = fs.readFileSync(STORE_PATH, 'utf8');
    const lines = content.split('\n').filter(Boolean);
    if (lines.length > MAX_EVENTS) {
      fs.writeFileSync(STORE_PATH, lines.slice(-MAX_EVENTS).join('\n') + '\n');
    }
  } catch {
    // ignore trim errors
  }
}

export function readEvents(): TokenEvent[] {
  try {
    const content = fs.readFileSync(STORE_PATH, 'utf8');
    return content
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as TokenEvent)
      .sort((a, b) => a.ts - b.ts);
  } catch {
    return [];
  }
}

export function clearEvents(): void {
  try {
    fs.unlinkSync(STORE_PATH);
  } catch {
    // ignore
  }
}
