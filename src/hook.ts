#!/usr/bin/env node
/**
 * tokwave Claude Code hook
 *
 * Install in ~/.claude/settings.json:
 * {
 *   "hooks": {
 *     "PostToolUse": [{ "matcher": "", "hooks": [{ "type": "command", "command": "tokwave-hook" }] }],
 *     "PreToolUse":  [{ "matcher": "", "hooks": [{ "type": "command", "command": "tokwave-hook" }] }]
 *   }
 * }
 *
 * Or via npx: npx tokwave-hook
 *
 * Receives Claude Code hook JSON on stdin, records token events.
 */

import { appendEvent, TokenEvent } from './store';

interface HookInput {
  session_id?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: Record<string, unknown>;
  event_type?: string;
  // Claude Code passes usage info in some events
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
}

async function main() {
  let raw = '';

  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    raw += chunk;
  }

  let input: HookInput = {};
  try {
    input = JSON.parse(raw);
  } catch {
    // not JSON, ignore
    process.exit(0);
  }

  const now = Date.now();
  const usage = input.usage;
  const totalTokens =
    (usage?.input_tokens ?? 0) +
    (usage?.output_tokens ?? 0) +
    (usage?.cache_read_input_tokens ?? 0) +
    (usage?.cache_creation_input_tokens ?? 0);

  // Compute tok/s using a simple 1s window estimate
  // (actual rate computed in CLI from the ring buffer)
  const event: TokenEvent = {
    ts: now,
    tokens: totalTokens,
    toks_per_sec: 0, // computed in renderer from history
    tool: input.tool_name,
    event_type: input.event_type ?? 'unknown',
    session_id: input.session_id,
  };

  appendEvent(event);

  // Pass through — hook must not block Claude Code
  // Output nothing → Claude Code continues normally
  process.exit(0);
}

main().catch(() => process.exit(0));
