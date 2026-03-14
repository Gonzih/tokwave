#!/usr/bin/env node
/**
 * tokwave MCP server
 *
 * Exposes token usage data as MCP tools + resources so Claude Code
 * can query its own token stats during a session.
 *
 * Install:
 *   claude mcp add tokwave -- npx tokwave-mcp
 *
 * Or in ~/.claude.json:
 *   { "mcpServers": { "tokwave": { "command": "npx", "args": ["tokwave-mcp"] } } }
 *
 * Tools exposed:
 *   get_token_stats    → current session stats
 *   get_waveform       → last N seconds of tok/s buckets
 *   clear_stats        → reset the ring buffer
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { readEvents, clearEvents } from './store';

const server = new Server(
  { name: 'tokwave', version: '1.0.0' },
  { capabilities: { tools: {} } }
);

// ── tool list ─────────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'get_token_stats',
      description:
        'Get current Claude Code session token usage stats: total tokens consumed, current tok/s rate, most active tools.',
      inputSchema: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
    {
      name: 'get_waveform',
      description:
        'Get the last N seconds of token/s data as a time-series array for visualization.',
      inputSchema: {
        type: 'object',
        properties: {
          seconds: {
            type: 'number',
            description: 'How many seconds of history to return (default 60)',
          },
        },
        required: [],
      },
    },
    {
      name: 'clear_stats',
      description: 'Clear all recorded token stats and reset the waveform.',
      inputSchema: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
  ],
}));

// ── tool execution ────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;

  if (name === 'get_token_stats') {
    const events = readEvents();
    const totalTokens = events.reduce((sum, e) => sum + e.tokens, 0);
    const now = Date.now();

    // Current rate: tokens in last 5 seconds
    const recent = events.filter((e) => now - e.ts < 5000);
    const recentTokens = recent.reduce((sum, e) => sum + e.tokens, 0);
    const currentRate = recentTokens / 5;

    // Top tools
    const toolCounts: Record<string, number> = {};
    for (const e of events) {
      if (e.tool) toolCounts[e.tool] = (toolCounts[e.tool] ?? 0) + e.tokens;
    }
    const topTools = Object.entries(toolCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tool, tokens]) => ({ tool, tokens }));

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              total_tokens: totalTokens,
              current_rate_toks_per_sec: Math.round(currentRate),
              event_count: events.length,
              top_tools: topTools,
              oldest_event_ms_ago: events.length
                ? now - events[0].ts
                : null,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'get_waveform') {
    const seconds = (args as { seconds?: number }).seconds ?? 60;
    const events = readEvents();
    const now = Date.now();

    const buckets = new Array<number>(seconds).fill(0);
    for (const e of events) {
      const age = now - e.ts;
      if (age > seconds * 1000) continue;
      const bucket = seconds - 1 - Math.floor(age / 1000);
      if (bucket >= 0 && bucket < seconds) {
        buckets[bucket] += e.tokens;
      }
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              seconds,
              buckets,
              peak: Math.max(...buckets),
              average: buckets.reduce((a, b) => a + b, 0) / seconds,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'clear_stats') {
    clearEvents();
    return {
      content: [{ type: 'text', text: 'Token stats cleared.' }],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

// ── start ─────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch(console.error);
