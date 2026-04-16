# Claude Chat Exporter

A browser console script that exports your [claude.ai](https://claude.ai) conversations as markdown and JSON files, packaged in a ZIP.

> [!CAUTION]
> **Never blindly paste code into your browser's DevTools console.** Any script running in the console has full access to your session -- it can read your cookies, make API calls on your behalf, and exfiltrate your data. Before running this or any console script, **read through the code and understand what it does**. This script is short, single-file, and fully auditable for exactly that reason.

## Features

- Fetches all conversations via Claude's internal API
- Selection UI with checkboxes, search filter, and Select All
- Conversations sorted by most recently interacted with
- Each row shows conversation name, date, and message count
- Exports one `.md` and one `.json` per conversation, bundled in a ZIP
- Handles text, tool use, tool results, and image content blocks

## Usage

1. **Enable DevTools** (Claude desktop app only): create or edit `~/Library/Application Support/Claude/developer_settings.json`:

   ```json
   { "allowDevTools": true }
   ```

   Restart Claude.app after saving. Not needed if using claude.ai in a regular browser.

2. **Open DevTools**: right-click anywhere on claude.ai, click **Inspect Element**, then go to the **Console** tab.

3. **Paste and run**: copy the contents of `claude-chat-exporter.js`, paste into the console, and press Enter.

4. **Select conversations**: a modal will appear listing all your conversations. Use the checkboxes to pick which ones to export, or hit **Select All**. Use the search box to filter by name.

5. **Export**: click **Export Selected**. A ZIP file downloads containing a `claude-chats-export/` folder with two files per conversation:
   - `YYYY-MM-DD - Conversation Name.md` -- readable markdown
   - `YYYY-MM-DD - Conversation Name.json` -- full raw API response

## How It Works

The script runs entirely in your browser. It:

1. Reads your organization ID from cookies (or the bootstrap API)
2. Paginates through `/api/organizations/{orgId}/chat_conversations` to build the full conversation list
3. Shows an in-page selection modal
4. Fetches each selected conversation's full message history
5. Converts messages to markdown, preserving role labels and content block types
6. Dynamically loads [JSZip](https://stuk.github.io/jszip/) to package everything into a single ZIP download

No data leaves your browser. The API calls go directly to claude.ai's own endpoints using your existing session.

## Output Format

### Markdown

Each `.md` file contains:

```markdown
# Conversation Title
_Created: 2025-04-10_

## Human

Message text here

## Assistant

Response text here
```

Tool use blocks render as JSON code blocks. Images render as `[Image: embedded]` placeholders.

### JSON

Each `.json` file contains the raw API response for that conversation, including all metadata, timestamps, and content blocks. Useful for programmatic processing.
