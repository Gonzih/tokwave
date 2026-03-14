#!/bin/bash
# tokwave one-line installer
# Adds the hook to ~/.claude/settings.json and installs the package globally

set -e

echo "🌊 Installing tokwave..."

# Install globally
npm install -g tokwave

# Ensure ~/.claude directory exists
mkdir -p ~/.claude

SETTINGS="$HOME/.claude/settings.json"

# Create settings file if it doesn't exist
if [ ! -f "$SETTINGS" ]; then
  echo '{}' > "$SETTINGS"
fi

# Use node to safely merge hooks into existing settings
node -e "
const fs = require('fs');
const path = '$SETTINGS';
let settings = {};
try { settings = JSON.parse(fs.readFileSync(path, 'utf8')); } catch {}

if (!settings.hooks) settings.hooks = {};

const hookEntry = [{ matcher: '', hooks: [{ type: 'command', command: 'tokwave-hook' }] }];

settings.hooks.PostToolUse = hookEntry;
settings.hooks.PreToolUse  = hookEntry;

fs.writeFileSync(path, JSON.stringify(settings, null, 2));
console.log('✅ Hooks installed in ~/.claude/settings.json');
"

echo ""
echo "✅ tokwave installed!"
echo ""
echo "👉 Start the visualizer:   tokwave"
echo "👉 Add MCP server:         claude mcp add tokwave -- npx tokwave-mcp"
echo ""
echo "Token events will stream in automatically when you use Claude Code."
