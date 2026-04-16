// Claude.app Chat Export Script
// Run this in the DevTools console (right-click -> Inspect Element -> Console)
// after enabling DevTools via developer_settings.json
//
// Usage: paste this entire script into the console and press Enter.
// It will fetch your conversation list, then show a selection UI so you
// can pick which conversations to export. Downloads a combined .md and .json.

(async function exportClaudeChats() {
  const ORG_ID_MATCH = document.cookie.match(/lastActiveOrg=([^;]+)/);
  if (!ORG_ID_MATCH) {
    const bootstrap = await fetch('/api/bootstrap').then(r => r.json());
    var ORG_ID = bootstrap.account.memberships[0]?.organization.uuid;
  } else {
    var ORG_ID = ORG_ID_MATCH[1];
  }

  if (!ORG_ID) {
    console.error('Could not determine organization ID');
    return;
  }

  console.log(`Organization: ${ORG_ID}`);

  // Fetch conversation list
  async function getConversations(cursor) {
    const url = cursor
      ? `/api/organizations/${ORG_ID}/chat_conversations?cursor=${cursor}&limit=50`
      : `/api/organizations/${ORG_ID}/chat_conversations?limit=50`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch conversations: ${res.status}`);
    return res.json();
  }

  // Fetch a single conversation's messages
  async function getConversation(id) {
    const res = await fetch(`/api/organizations/${ORG_ID}/chat_conversations/${id}`);
    if (!res.ok) throw new Error(`Failed to fetch conversation ${id}: ${res.status}`);
    return res.json();
  }

  // Convert a conversation to markdown
  function toMarkdown(conv) {
    const lines = [];
    const date = new Date(conv.created_at).toISOString().split('T')[0];
    lines.push(`# ${conv.name || 'Untitled'}`);
    lines.push(`_Created: ${date}_\n`);

    if (conv.chat_messages) {
      for (const msg of conv.chat_messages) {
        const role = msg.sender === 'human' ? 'Human' : 'Assistant';
        lines.push(`## ${role}\n`);

        if (typeof msg.text === 'string') {
          lines.push(msg.text);
        } else if (Array.isArray(msg.content)) {
          for (const block of msg.content) {
            if (block.type === 'text') {
              lines.push(block.text);
            } else if (block.type === 'tool_use') {
              lines.push(`\`\`\`json\n// Tool: ${block.name}\n${JSON.stringify(block.input, null, 2)}\n\`\`\``);
            } else if (block.type === 'tool_result') {
              lines.push(`> Tool result`);
            } else if (block.type === 'image') {
              lines.push(`[Image: ${block.source?.type || 'embedded'}]`);
            }
          }
        }
        lines.push('');
      }
    }
    return lines.join('\n');
  }

  // Sanitize filename
  function sanitize(name) {
    return (name || 'untitled')
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
  }

  // Collect all conversations
  console.log('Fetching conversation list...');
  let allConvs = [];
  let cursor = null;
  let page = 0;

  do {
    const data = await getConversations(cursor);
    const convs = Array.isArray(data) ? data : (data.conversations || data.chat_conversations || []);
    allConvs.push(...convs);
    cursor = data.cursor || data.next_cursor || null;
    page++;
    console.log(`Page ${page}: ${convs.length} conversations (${allConvs.length} total)`);

    if (cursor) await new Promise(r => setTimeout(r, 200));
  } while (cursor);

  // Sort by most recently interacted with
  allConvs.sort((a, b) => {
    const dateA = new Date(a.updated_at || a.created_at);
    const dateB = new Date(b.updated_at || b.created_at);
    return dateB - dateA;
  });

  console.log(`Found ${allConvs.length} conversations. Showing selection UI...`);

  // --- Selection UI ---

  const selectedIds = await new Promise((resolve) => {
    // Overlay backdrop
    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(0, 0, 0, 0.6);
      display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    `;

    // Modal container
    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #1e1e1e; color: #e0e0e0;
      border-radius: 12px; padding: 24px;
      width: 640px; max-height: 80vh;
      display: flex; flex-direction: column;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
    `;

    // Header
    const header = document.createElement('div');
    header.style.cssText = 'margin-bottom: 16px;';

    const title = document.createElement('div');
    title.style.cssText = 'font-size: 18px; font-weight: 600; margin-bottom: 4px;';
    title.textContent = 'Export Conversations';

    const subtitle = document.createElement('div');
    subtitle.style.cssText = 'font-size: 13px; color: #888;';
    subtitle.textContent = `${allConvs.length} conversations found. Select which to export.`;

    header.append(title, subtitle);

    // Toolbar: Select All + search + count
    const toolbar = document.createElement('div');
    toolbar.style.cssText = `
      display: flex; align-items: center; gap: 12px;
      margin-bottom: 12px; padding-bottom: 12px;
      border-bottom: 1px solid #333;
    `;

    const selectAllBtn = document.createElement('button');
    selectAllBtn.textContent = 'Select All';
    selectAllBtn.style.cssText = `
      background: #333; color: #e0e0e0; border: 1px solid #555;
      border-radius: 6px; padding: 6px 14px; cursor: pointer;
      font-size: 13px; white-space: nowrap;
    `;

    const searchInput = document.createElement('input');
    searchInput.type = 'text';
    searchInput.placeholder = 'Filter conversations...';
    searchInput.style.cssText = `
      flex: 1; background: #2a2a2a; color: #e0e0e0;
      border: 1px solid #444; border-radius: 6px;
      padding: 6px 12px; font-size: 13px; outline: none;
    `;

    const selectedCount = document.createElement('span');
    selectedCount.style.cssText = 'font-size: 13px; color: #888; white-space: nowrap;';

    toolbar.append(selectAllBtn, searchInput, selectedCount);

    // Scrollable conversation list
    const list = document.createElement('div');
    list.style.cssText = `
      flex: 1; overflow-y: auto; margin-bottom: 16px;
      border: 1px solid #333; border-radius: 8px;
    `;

    // Build rows
    const checkboxes = [];
    const rowEntries = [];

    for (const conv of allConvs) {
      const id = conv.uuid || conv.id;
      const name = conv.name || 'Untitled';
      const date = new Date(conv.updated_at || conv.created_at);
      const dateStr = date.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
      });
      const msgCount = conv.chat_message_count
        ?? conv.message_count
        ?? conv.chat_messages?.length
        ?? null;

      const row = document.createElement('label');
      row.style.cssText = `
        display: flex; align-items: center; gap: 12px;
        padding: 10px 14px; cursor: pointer;
        border-bottom: 1px solid #2a2a2a;
      `;
      row.addEventListener('mouseenter', () => row.style.background = '#2a2a2a');
      row.addEventListener('mouseleave', () => row.style.background = 'transparent');

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = id;
      cb.style.cssText = 'flex-shrink: 0; width: 16px; height: 16px; cursor: pointer;';

      const info = document.createElement('div');
      info.style.cssText = 'flex: 1; min-width: 0;';

      const titleEl = document.createElement('div');
      titleEl.textContent = name;
      titleEl.style.cssText = `
        font-size: 14px; white-space: nowrap;
        overflow: hidden; text-overflow: ellipsis;
      `;

      const meta = document.createElement('div');
      meta.style.cssText = 'font-size: 12px; color: #777; margin-top: 2px;';
      meta.textContent = msgCount != null
        ? `${dateStr}  --  ${msgCount} message${msgCount !== 1 ? 's' : ''}`
        : dateStr;

      info.append(titleEl, meta);
      row.append(cb, info);
      list.appendChild(row);

      cb.addEventListener('change', updateCount);
      checkboxes.push(cb);
      rowEntries.push({ row, name: name.toLowerCase(), cb });
    }

    function updateCount() {
      const count = checkboxes.filter(c => c.checked).length;
      selectedCount.textContent = `${count} selected`;
      exportBtn.disabled = count === 0;
      exportBtn.style.opacity = count === 0 ? '0.4' : '1';
    }

    // Select All toggle
    let allSelected = false;
    selectAllBtn.addEventListener('click', () => {
      allSelected = !allSelected;
      for (const { row, cb } of rowEntries) {
        if (row.style.display !== 'none') {
          cb.checked = allSelected;
        }
      }
      selectAllBtn.textContent = allSelected ? 'Deselect All' : 'Select All';
      updateCount();
    });

    // Search filter
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.toLowerCase();
      for (const { row, name } of rowEntries) {
        row.style.display = name.includes(q) ? '' : 'none';
      }
    });

    // Footer buttons
    const footer = document.createElement('div');
    footer.style.cssText = 'display: flex; justify-content: flex-end; gap: 10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.cssText = `
      background: transparent; color: #aaa; border: 1px solid #555;
      border-radius: 6px; padding: 8px 20px; cursor: pointer; font-size: 14px;
    `;

    const exportBtn = document.createElement('button');
    exportBtn.textContent = 'Export Selected';
    exportBtn.disabled = true;
    exportBtn.style.cssText = `
      background: #c96442; color: #fff; border: none;
      border-radius: 6px; padding: 8px 20px; cursor: pointer;
      font-size: 14px; font-weight: 500; opacity: 0.4;
    `;

    cancelBtn.addEventListener('click', () => {
      overlay.remove();
      resolve(null);
    });

    exportBtn.addEventListener('click', () => {
      const ids = checkboxes.filter(c => c.checked).map(c => c.value);
      overlay.remove();
      resolve(ids);
    });

    footer.append(cancelBtn, exportBtn);
    modal.append(header, toolbar, list, footer);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    updateCount();
    searchInput.focus();
  });

  // User cancelled
  if (!selectedIds || selectedIds.length === 0) {
    console.log('Export cancelled.');
    return;
  }

  // Filter to selected conversations
  const toExport = allConvs.filter(c => selectedIds.includes(c.uuid || c.id));
  console.log(`Exporting ${toExport.length} conversations...`);

  // Fetch each conversation and convert to markdown
  const markdownFiles = [];
  for (let i = 0; i < toExport.length; i++) {
    const conv = toExport[i];
    const id = conv.uuid || conv.id;
    try {
      console.log(`[${i + 1}/${toExport.length}] ${conv.name || 'Untitled'}`);
      const full = await getConversation(id);
      const md = toMarkdown(full);
      const date = new Date(conv.created_at).toISOString().split('T')[0];
      const filename = `${date} - ${sanitize(conv.name)}.md`;
      markdownFiles.push({ filename, content: md, raw: full });

      if (i % 5 === 4) await new Promise(r => setTimeout(r, 500));
    } catch (e) {
      console.warn(`Failed to fetch ${id}: ${e.message}`);
    }
  }

  if (markdownFiles.length === 0) {
    console.log('No conversations to export.');
    return;
  }

  // Load JSZip if not already available
  if (typeof JSZip === 'undefined') {
    console.log('Loading JSZip...');
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Failed to load JSZip'));
      document.head.appendChild(script);
    });
  }

  // Build ZIP with one .md and one .json per conversation
  const zip = new JSZip();
  const folder = zip.folder('claude-chats-export');

  for (const file of markdownFiles) {
    const baseName = file.filename.replace(/\.md$/, '');
    folder.file(file.filename, file.content);
    folder.file(`${baseName}.json`, JSON.stringify(file.raw, null, 2));
  }

  console.log(`Zipping ${markdownFiles.length} conversations...`);
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `claude-chats-export-${new Date().toISOString().split('T')[0]}.zip`;
  a.click();
  URL.revokeObjectURL(url);

  console.log(`Done! Downloaded ZIP with ${markdownFiles.length} conversations (md + json each).`);
})();
