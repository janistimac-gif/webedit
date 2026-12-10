/* Webedit – odjemalec: razčlenjevalnik HTML, vizualno urejanje, inšpektor, koda. */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', 'command', 'keygen']);
  const RAW_TEXT = new Set(['script', 'style']);
  const NON_SELECTABLE = new Set(['html', 'head', 'meta', 'link', 'script', 'style', 'title', 'base']);
  const NON_EDITABLE = new Set(['html', 'head', 'body', 'script', 'style', 'title', 'meta', 'link', 'base', 'img', 'input', 'textarea', 'select', 'option', 'iframe', 'video', 'audio', 'canvas', 'br', 'hr']);

  const ui = {
    brand: $('.brand'),
    canvas: $('#canvas'),
    fileName: $('#fileName'),
    dirtyDot: $('#dirtyDot'),
    btnSave: $('#btnSave'),
    btnUndo: $('#btnUndo'),
    btnRedo: $('#btnRedo'),
    btnCode: $('#btnCode'),
    btnNew: $('#btnNew'),
    btnRefreshFiles: $('#btnRefreshFiles'),
    btnRoot: $('#btnRoot'),
    fileSearch: $('#fileSearch'),
    fileList: $('#fileList'),
    rootPath: $('#rootPath'),
    canvasEmpty: $('#canvasEmpty'),
    frameWrap: $('#frameWrap'),
    preview: $('#preview'),
    btnOpenTab: $('#btnOpenTab'),
    btnReload: $('#btnReload'),
    btnEmptyFocus: $('#btnEmptyFocus'),
    btnEmptyNew: $('#btnEmptyNew'),
    codeDrawer: $('#codeDrawer'),
    codeEditor: $('#codeEditor'),
    highlight: $('#highlight'),
    lineNumbers: $('#lineNumbers'),
    btnCloseCode: $('#btnCloseCode'),
    inspector: $('#inspector'),
    inspectorBody: $('#inspectorBody'),
    btnDeselect: $('#btnDeselect'),
    tabElement: $('#tabElement'),
    tabAi: $('#tabAi'),
    btnAiSettings: $('#btnAiSettings'),
    aiPanel: $('#aiPanel'),
    aiWarn: $('#aiWarn'),
    aiWarnText: $('#aiWarnText'),
    btnAiSetup: $('#btnAiSetup'),
    aiChat: $('#aiChat'),
    aiScope: $('#aiScope'),
    btnAiClear: $('#btnAiClear'),
    aiInput: $('#aiInput'),
    btnAiStop: $('#btnAiStop'),
    btnAiSend: $('#btnAiSend'),
    aiSetup: $('#aiSetup'),
    aiProvider: $('#aiProvider'),
    aiBaseUrl: $('#aiBaseUrl'),
    aiModel: $('#aiModel'),
    aiModelList: $('#aiModelList'),
    aiOllamaHint: $('#aiOllamaHint'),
    aiKey: $('#aiKey'),
    aiKeyHint: $('#aiKeyHint'),
    btnAiKeyClear: $('#btnAiKeyClear'),
    aiSetupCancel: $('#aiSetupCancel'),
    aiSetupSave: $('#aiSetupSave'),
    statusDot: $('#statusDot'),
    statusText: $('#statusText'),
    statusStats: $('#statusStats'),
    statusRoot: $('#statusRoot'),
    toasts: $('#toasts'),
    modalBackdrop: $('#modalBackdrop'),
    modalTitle: $('#modalTitle'),
    modalText: $('#modalText'),
    modalFieldWrap: $('#modalFieldWrap'),
    modalLabel: $('#modalLabel'),
    modalInput: $('#modalInput'),
    modalCancel: $('#modalCancel'),
    modalOk: $('#modalOk'),
    languageSelect: $('#languageSelect')
  };

  const state = {
    root: '',
    files: [],
    filePath: null,
    source: '',
    savedSource: '',
    dirty: false,
    ast: null,
    nodes: [],
    selectedId: null,
    editingId: null,
    history: [],
    future: [],
    savedAt: null,
    newline: '\n',
    previewScroll: 0,
    device: 'desktop',
    codeOpen: false,
    panel: 'element',
    language: 'sl'
  };

  const AI_PRESET_FALLBACK = {
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen4:35b-a3b-q4_K_M' },
    openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini' },
    anthropic: { baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-5' },
    google: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' }
  };

  const ai = {
    config: null,
    messages: [],
    busy: false,
    controller: null,
    scope: null,
    ollamaDown: false
  };

  const TOK = { accent: '#c8f26b', accentInk: '#131a05', fontUi: 'system-ui, sans-serif' };

  function readTokens() {
    const cs = getComputedStyle(document.documentElement);
    const get = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
    TOK.accent = get('--accent', '#c8f26b');
    TOK.accentInk = get('--accent-ink', '#131a05');
    TOK.fontUi = get('--font-ui', 'system-ui, sans-serif');
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/"/g, '&quot;');
  }

  function byteLength(text) {
    return new TextEncoder().encode(text).length;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
  }

  function formatTime(ts) {
    const locale = { sl: 'sl-SI', hr: 'hr-HR', en: 'en-GB', de: 'de-DE' }[state.language] || 'sl-SI';
    return new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }

  function fileNameOf(path) {
    return String(path || '').split('/').pop();
  }

  function encodePath(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
  }

  function toast(message, kind = 'info') {
    const el = document.createElement('div');
    el.className = 'toast';
    el.dataset.kind = kind;
    el.textContent = message;
    ui.toasts.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 200);
    }, 2600);
  }

  async function api(url, options) {
    const res = await fetch(url, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || tf('apiError', { status: res.status }, `Napaka ${res.status}`));
    return data;
  }

  function pushHistory() {
    if (!state.history.length || state.history[state.history.length - 1] !== state.source) {
      state.history.push(state.source);
      if (state.history.length > 80) state.history.shift();
    }
    state.future.length = 0;
  }

  /* ---------- slog (inline style) ---------- */

  function parseStyleDeclarations(text) {
    const decls = [];
    let buffer = '';
    let depth = 0;
    let quote = null;
    for (const ch of String(text || '')) {
      if (quote) {
        buffer += ch;
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
        buffer += ch;
        continue;
      }
      if (ch === '(') depth += 1;
      if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ';' && depth === 0) {
        if (buffer.trim()) decls.push(buffer.trim());
        buffer = '';
        continue;
      }
      buffer += ch;
    }
    if (buffer.trim()) decls.push(buffer.trim());
    return decls.map((entry) => {
      const idx = entry.indexOf(':');
      if (idx < 0) return { prop: entry.trim(), value: '' };
      return { prop: entry.slice(0, idx).trim(), value: entry.slice(idx + 1).trim() };
    }).filter((decl) => decl.prop);
  }

  function getDecl(text, prop) {
    const found = parseStyleDeclarations(text).find((decl) => decl.prop.toLowerCase() === prop);
    return found ? found.value : '';
  }

  function setDecl(text, prop, value) {
    const decls = parseStyleDeclarations(text).filter((decl) => decl.prop.toLowerCase() !== prop);
    if (value !== '' && value != null) decls.push({ prop, value: String(value).trim() });
    return decls.map((decl) => `${decl.prop}: ${decl.value};`).join(' ');
  }

  function toHex(color) {
    const value = String(color || '').trim();
    if (!value) return '';
    if (/^#[0-9a-f]{3}$/i.test(value)) {
      return `#${value.slice(1).split('').map((ch) => ch + ch).join('')}`;
    }
    if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
    const rgb = value.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (rgb) {
      return `#${[1, 2, 3].map((i) => Number(rgb[i]).toString(16).padStart(2, '0')).join('')}`;
    }
    return '';
  }

  /* ---------- razčlenjevalnik HTML ---------- */

  function walkElements(node, fn) {
    for (const child of node.children || []) {
      if (child.type === 'element') {
        fn(child);
        walkElements(child, fn);
      }
    }
  }

  function parseHTML(source) {
    const root = { type: 'root', children: [], parent: null };
    const stack = [root];
    const elements = [];
    const src = source;
    const n = src.length;
    let i = 0;

    const push = (node) => {
      const parent = stack[stack.length - 1];
      node.parent = parent;
      parent.children.push(node);
      return node;
    };

    const closeElement = (tag, endTagStart, endTagEnd) => {
      for (let k = stack.length - 1; k >= 1; k -= 1) {
        if (stack[k].tag === tag) {
          const el = stack[k];
          el.endTagStart = endTagStart;
          el.endTagEnd = endTagEnd;
          stack.length = k;
          return true;
        }
      }
      return false;
    };

    while (i < n) {
      if (src.startsWith('<!--', i)) {
        const end = src.indexOf('-->', i + 4);
        const stop = end === -1 ? n : end + 3;
        push({ type: 'comment', start: i, end: stop, text: src.slice(i, stop) });
        i = stop;
        continue;
      }

      if (src.startsWith('<![CDATA[', i)) {
        const end = src.indexOf(']]>', i + 9);
        const stop = end === -1 ? n : end + 3;
        push({ type: 'text', start: i, end: stop, text: src.slice(i, stop) });
        i = stop;
        continue;
      }

      if (src[i] === '<' && /[!?]/.test(src[i + 1] || '')) {
        const end = src.indexOf('>', i + 2);
        const stop = end === -1 ? n : end + 1;
        push({ type: /^<!doctype/i.test(src.slice(i, i + 9)) ? 'doctype' : 'comment', start: i, end: stop, text: src.slice(i, stop) });
        i = stop;
        continue;
      }

      if (src[i] === '<' && src[i + 1] === '/') {
        const match = /^<\/([a-zA-Z][^\s/>]*)[^>]*>/.exec(src.slice(i, i + 400));
        if (match) {
          closeElement(match[1].toLowerCase(), i, i + match[0].length);
          i += match[0].length;
        } else {
          const end = src.indexOf('>', i);
          const stop = end === -1 ? n : end + 1;
          push({ type: 'text', start: i, end: stop, text: src.slice(i, stop) });
          i = stop;
        }
        continue;
      }

      if (src[i] === '<' && /[a-zA-Z]/.test(src[i + 1] || '')) {
        const tagStart = i;
        i += 1;
        let tag = '';
        while (i < n && !/[\s/>]/.test(src[i])) {
          tag += src[i];
          i += 1;
        }
        tag = tag.toLowerCase();
        const attrs = [];
        let selfClosing = false;
        let tagEnd = -1;

        while (i < n) {
          while (i < n && /\s/.test(src[i])) i += 1;
          if (i >= n) break;
          if (src[i] === '>') {
            i += 1;
            tagEnd = i;
            break;
          }
          if (src[i] === '/' && src[i + 1] === '>') {
            selfClosing = true;
            i += 2;
            tagEnd = i;
            break;
          }
          if (src[i] === '/') {
            i += 1;
            continue;
          }
          let name = '';
          while (i < n && !/[\s=/>]/.test(src[i])) {
            name += src[i];
            i += 1;
          }
          if (!name) {
            i += 1;
            continue;
          }
          while (i < n && /\s/.test(src[i])) i += 1;
          let hasValue = false;
          let value = '';
          if (src[i] === '=') {
            hasValue = true;
            i += 1;
            while (i < n && /\s/.test(src[i])) i += 1;
            if (src[i] === '"' || src[i] === "'") {
              const quote = src[i];
              i += 1;
              const valueStart = i;
              while (i < n && src[i] !== quote) i += 1;
              value = src.slice(valueStart, i);
              if (src[i] === quote) i += 1;
            } else {
              const valueStart = i;
              while (i < n && !/[\s>]/.test(src[i])) i += 1;
              value = src.slice(valueStart, i);
            }
          }
          attrs.push({ name: name.toLowerCase(), value, hasValue });
        }

        if (tagEnd === -1) tagEnd = n;
        const el = {
          type: 'element',
          tag,
          attrs,
          selfClosing,
          start: tagStart,
          tagEnd,
          contentStart: tagEnd,
          contentEnd: tagEnd,
          endTagStart: null,
          endTagEnd: null,
          end: tagEnd,
          children: [],
          parent: null,
          id: 0
        };
        push(el);
        elements.push(el);

        const isVoid = VOID_ELEMENTS.has(tag) || selfClosing;
        if (!isVoid) {
          stack.push(el);
          if (RAW_TEXT.has(tag)) {
            const re = new RegExp(`</${tag}\\s*>`, 'ig');
            re.lastIndex = i;
            const match = re.exec(src);
            const contentEnd = match ? match.index : n;
            if (contentEnd > i) {
              push({ type: 'text', start: i, end: contentEnd, text: src.slice(i, contentEnd), raw: true });
            }
            if (match) {
              el.endTagStart = match.index;
              el.endTagEnd = match.index + match[0].length;
              el.end = el.endTagEnd;
              i = el.endTagEnd;
            } else {
              el.end = contentEnd;
              i = n;
            }
            stack.pop();
          }
        } else {
          el.end = tagEnd;
        }
        if (tagEnd === n) break;
        continue;
      }

      const nextTag = src.indexOf('<', i);
      const stop = nextTag === -1 ? n : nextTag;
      if (stop === i) {
        push({ type: 'text', start: i, end: i + 1, text: '<' });
        i += 1;
        continue;
      }
      push({ type: 'text', start: i, end: stop, text: src.slice(i, stop) });
      i = stop;
    }

    walkElements(root, (el) => {
      if (el.endTagStart != null) {
        el.contentEnd = el.endTagStart;
        el.end = el.endTagEnd;
      } else {
        const last = el.children[el.children.length - 1];
        el.contentEnd = last ? Math.max(last.end, el.tagEnd) : el.tagEnd;
        el.end = el.contentEnd;
      }
    });

    let nextId = 0;
    walkElements(root, (el) => {
      el.id = nextId;
      nextId += 1;
    });
    const nodes = new Array(nextId);
    walkElements(root, (el) => {
      nodes[el.id] = el;
    });

    return { root, nodes, count: nextId, elements };
  }

  function buildStartTag(tag, attrs, selfClosing) {
    let out = `<${tag}`;
    for (const attr of attrs) {
      out += ` ${attr.name}${attr.hasValue ? `="${escapeAttr(attr.value)}"` : ''}`;
    }
    return out + (selfClosing ? ' />' : '>');
  }

  /* ---------- predogled ---------- */

  let hoverEl = null;
  let activeEdit = null;
  let badgeFrame = 0;
  let quietTimer = 0;
  const attachedDocs = new WeakSet();

  function previewBase() {
    const file = state.filePath || 'index.html';
    const slash = file.lastIndexOf('/');
    const dir = slash >= 0 ? file.slice(0, slash + 1) : '';
    return `/preview/${dir.split('/').filter(Boolean).map(encodeURIComponent).join('/')}${dir ? '/' : ''}`;
  }

  function previewCSS() {
    return `
      [data-oe].oe-hover { outline: 1px dashed ${TOK.accent} !important; outline-offset: -1px !important; }
      [data-oe].oe-selected { outline: 2px solid ${TOK.accent} !important; outline-offset: -2px !important; }
      [data-oe][contenteditable="true"] { outline: 2px solid ${TOK.accent} !important; outline-offset: -2px !important; cursor: text !important; }
      .oe-badge {
        all: initial !important;
        position: fixed !important;
        z-index: 2147483647 !important;
        pointer-events: none !important;
        font-family: ${TOK.fontUi} !important;
        font-size: 10.5px !important;
        font-weight: 650 !important;
        line-height: 1.4 !important;
        letter-spacing: 0 !important;
        background: ${TOK.accent} !important;
        color: ${TOK.accentInk} !important;
        padding: 2px 6px !important;
        border-radius: 3px !important;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28) !important;
        white-space: nowrap !important;
        transform: translateY(calc(-100% - 3px)) !important;
      }
      .oe-badge.oe-below { transform: none !important; }
    `;
  }

  function buildPreviewHTML() {
    const injection = `<base href="${escapeAttr(previewBase())}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${previewCSS()}</style>`;
    let injected = false;

    const serialize = (node) => {
      if (node.type !== 'element') return state.source.slice(node.start, node.end);
      const attrs = node.attrs.map((attr) => ` ${attr.name}${attr.hasValue ? `="${escapeAttr(attr.value)}"` : ''}`).join('');
      let out = `<${node.tag}${attrs} data-oe="${node.id}"`;
      let inject = '';
      if (!injected && node.tag === 'head') {
        inject = injection;
        injected = true;
      }
      if (VOID_ELEMENTS.has(node.tag) || node.selfClosing) return `${out}>${inject}`;
      out += `>${inject}`;
      for (const child of node.children) out += serialize(child);
      return `${out}</${node.tag}>`;
    };

    let html = state.ast.root.children.map(serialize).join('');
    if (!injected) html = injection + html;
    return html;
  }

  function getPreviewScroll() {
    try {
      return state.preview.contentWindow.scrollY || 0;
    } catch {
      return 0;
    }
  }

  function previewEl(id) {
    const doc = ui.preview.contentDocument;
    if (!doc || id == null) return null;
    return doc.querySelector(`[data-oe="${id}"]`);
  }

  function renderPreview({ scroll } = {}) {
    if (!state.filePath) {
      ui.preview.srcdoc = '';
      return;
    }
    state.previewScroll = scroll == null ? getPreviewScroll() : scroll;
    ui.preview.srcdoc = buildPreviewHTML();
  }

  function elementLabel(node) {
    if (!node) return '';
    const idAttr = node.attrs.find((attr) => attr.name === 'id');
    const classAttr = node.attrs.find((attr) => attr.name === 'class');
    let label = node.tag;
    if (idAttr && idAttr.value.trim()) label += `#${idAttr.value.trim().split(/\s+/)[0]}`;
    if (classAttr && classAttr.value.trim()) {
      label += `.${classAttr.value.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')}`;
    }
    return label;
  }

  function updateBadge() {
    if (badgeFrame) return;
    badgeFrame = requestAnimationFrame(() => {
      badgeFrame = 0;
      const doc = ui.preview.contentDocument;
      if (!doc || !doc.body) return;
      let badge = doc.querySelector('.oe-badge');
      const node = state.selectedId != null ? state.nodes[state.selectedId] : null;
      const el = node ? doc.querySelector(`[data-oe="${node.id}"]`) : null;
      if (!el || state.editingId != null) {
        if (badge) badge.remove();
        return;
      }
      if (!badge) {
        badge = doc.createElement('div');
        badge.className = 'oe-badge';
        doc.body.appendChild(badge);
      }
      badge.textContent = elementLabel(node);
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        badge.style.display = 'none';
        return;
      }
      badge.style.display = 'block';
      badge.style.left = `${Math.max(2, rect.left)}px`;
      if (rect.top < 34) {
        badge.classList.add('oe-below');
        badge.style.top = `${rect.bottom + 3}px`;
      } else {
        badge.classList.remove('oe-below');
        badge.style.top = `${rect.top}px`;
      }
    });
  }

  function applySelectionToPreview() {
    const doc = ui.preview.contentDocument;
    if (!doc) return;
    doc.querySelectorAll('.oe-selected,.oe-hover').forEach((el) => el.classList.remove('oe-selected', 'oe-hover'));
    hoverEl = null;
    if (state.selectedId != null) {
      const el = previewEl(state.selectedId);
      if (el) el.classList.add('oe-selected');
    }
    updateBadge();
  }

  function selectElement(id, { scrollIntoView = false } = {}) {
    state.selectedId = id;
    applySelectionToPreview();
    renderInspector();
    updateChrome();
    updateAiContext();
    if (scrollIntoView && id != null) {
      const el = previewEl(id);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function attachPreview() {
    const doc = ui.preview.contentDocument;
    if (!doc || attachedDocs.has(doc)) return;
    attachedDocs.add(doc);
    doc.addEventListener('click', onPreviewClick, true);
    doc.addEventListener('dblclick', onPreviewDblClick, true);
    doc.addEventListener('mouseover', onPreviewOver, true);
    doc.addEventListener('mouseout', onPreviewOut, true);
    doc.addEventListener('submit', (event) => event.preventDefault(), true);
    doc.addEventListener('keydown', onPreviewKeydown, true);
    const win = doc.defaultView;
    if (win) {
      win.addEventListener('scroll', updateBadge, true);
      win.addEventListener('resize', updateBadge);
    }
    applySelectionToPreview();
    setTimeout(updateBadge, 80);
    try {
      doc.defaultView.scrollTo(0, state.previewScroll || 0);
    } catch {
      /* tiho */
    }
  }

  function onPreviewClick(event) {
    if (state.editingId != null) {
      const editing = event.target.closest && event.target.closest('[contenteditable="true"]');
      if (editing) return;
    }
    const link = event.target.closest && event.target.closest('a[href]');
    if ((event.ctrlKey || event.metaKey) && link) {
      event.preventDefault();
      window.open(link.href, '_blank', 'noopener');
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const el = event.target.closest ? event.target.closest('[data-oe]') : null;
    if (!el) {
      selectElement(null);
      return;
    }
    const node = state.nodes[Number(el.dataset.oe)];
    if (!node || NON_SELECTABLE.has(node.tag)) {
      selectElement(null);
      return;
    }
    selectElement(node.id);
  }

  function onPreviewDblClick(event) {
    const el = event.target.closest ? event.target.closest('[data-oe]') : null;
    if (!el) return;
    event.preventDefault();
    event.stopPropagation();
    beginTextEdit(el);
  }

  function onPreviewOver(event) {
    if (state.editingId != null) return;
    const el = event.target.closest ? event.target.closest('[data-oe]') : null;
    if (hoverEl && hoverEl !== el) hoverEl.classList.remove('oe-hover');
    hoverEl = el;
    if (!el) return;
    const node = state.nodes[Number(el.dataset.oe)];
    if (!node || NON_SELECTABLE.has(node.tag)) return;
    el.classList.add('oe-hover');
  }

  function onPreviewOut(event) {
    const el = event.target.closest ? event.target.closest('[data-oe]') : null;
    if (el && el === hoverEl) {
      el.classList.remove('oe-hover');
      hoverEl = null;
    }
  }

  function onPreviewKeydown(event) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      saveFile();
      return;
    }
    if (state.editingId != null) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      selectElement(null);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
  }

  function beginTextEdit(el) {
    if (activeEdit) {
      const previous = activeEdit;
      activeEdit = null;
      previous.finish(true);
    }
    if (state.editingId != null) return;
    const node = state.nodes[Number(el.dataset.oe)];
    if (!node || VOID_ELEMENTS.has(node.tag) || NON_EDITABLE.has(node.tag)) {
      if (node) toast(tr('toastTextNotEditable', 'Tega elementa ni mogoče urejati kot besedilo.'), 'info');
      return;
    }
    state.editingId = node.id;
    el.setAttribute('contenteditable', 'true');
    el.focus({ preventScroll: true });
    try {
      const range = el.ownerDocument.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection = el.ownerDocument.defaultView.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    } catch {
      /* tiho */
    }
    const nodeRef = node;
    const doc = el.ownerDocument;
    const original = state.source.slice(node.contentStart, node.contentEnd);
    updateBadge();

    const finish = (commit) => {
      el.removeEventListener('blur', onBlur);
      el.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointerdown', onParentPointer, true);
      if (activeEdit && activeEdit.nodeId === nodeRef.id) activeEdit = null;
      if (state.editingId !== nodeRef.id) return;
      state.editingId = null;
      el.removeAttribute('contenteditable');
      if (commit) {
        const html = el.innerHTML;
        if (html !== original) {
          applyInnerHTML(nodeRef.id, html, { quiet: true });
        } else {
          selectElement(nodeRef.id);
        }
      } else {
        el.innerHTML = original;
        selectElement(nodeRef.id);
      }
    };

    const onBlur = () => finish(true);
    const onPointerDown = (event) => {
      if (!el.contains(event.target)) finish(true);
    };
    const onParentPointer = (event) => {
      if (event.target !== ui.preview) finish(true);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        finish(true);
      }
    };

    activeEdit = { nodeId: node.id, finish };
    el.addEventListener('blur', onBlur);
    el.addEventListener('keydown', onKey, true);
    doc.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointerdown', onParentPointer, true);
  }

  function scheduleQuietRefresh() {
    clearTimeout(quietTimer);
    quietTimer = setTimeout(() => {
      if (!state.filePath) return;
      renderPreview({ scroll: getPreviewScroll() });
      if (!ui.inspector.contains(document.activeElement)) renderInspector();
      updateChrome();
      updateStats();
    }, 420);
  }

  /* ---------- urejanje izvora ---------- */

  function reparse() {
    const ast = parseHTML(state.source);
    state.ast = ast;
    state.nodes = ast.nodes;
  }

  function commitSource(nextSource, options = {}) {
    if (nextSource === state.source && !options.force) {
      if (options.selectId !== undefined) selectElement(options.selectId);
      return;
    }
    state.source = nextSource;
    state.dirty = state.source !== state.savedSource;
    reparse();

    if (options.selectAtStart != null) {
      const found = state.nodes.find((node) => node && node.start === options.selectAtStart);
      state.selectedId = found ? found.id : null;
    } else if (options.selectId !== undefined) {
      state.selectedId = options.selectId;
    }
    if (state.selectedId != null && !state.nodes[state.selectedId]) state.selectedId = null;

    if (!options.skipCode) updateCodeFromState();
    if (!options.skipPreview) renderPreview();
    if (!options.skipInspector) renderInspector();
    updateChrome();
    updateStats();
    if (options.selectId === undefined && options.selectAtStart == null) applySelectionToPreview();
  }

  function applyInnerHTML(id, html, options = {}) {
    const node = state.nodes[id];
    if (!node) return;
    pushHistory();
    const next = state.source.slice(0, node.contentStart) + html + state.source.slice(node.contentEnd);
    commitSource(next, {
      selectId: id,
      skipPreview: Boolean(options.quiet),
      skipInspector: Boolean(options.quiet)
    });
    if (options.quiet) {
      applySelectionToPreview();
      scheduleQuietRefresh();
    }
  }

  function undo() {
    if (!state.history.length) return;
    const current = state.source;
    const previous = state.history.pop();
    state.future.push(current);
    commitSource(previous, { selectId: state.selectedId, skipCode: false });
    applySelectionToPreview();
    updateChrome();
  }

  function redo() {
    if (!state.future.length) return;
    const current = state.source;
    const next = state.future.pop();
    state.history.push(current);
    commitSource(next, { selectId: state.selectedId, skipCode: false });
    applySelectionToPreview();
    updateChrome();
  }

  function patchAttrValue(id, name, value, options = {}) {
    const node = state.nodes[id];
    if (!node) return;
    const attrs = node.attrs.map((attr) => ({ ...attr }));
    const idx = attrs.findIndex((attr) => attr.name === name);
    if (value == null) {
      if (idx < 0) {
        if (options.refreshInspector) renderInspector();
        return;
      }
      attrs.splice(idx, 1);
    } else if (idx >= 0) {
      attrs[idx] = { name, value: String(value), hasValue: true };
    } else {
      attrs.push({ name, value: String(value), hasValue: true });
    }
    const tag = buildStartTag(node.tag, attrs, node.selfClosing);
    const next = state.source.slice(0, node.start) + tag + state.source.slice(node.tagEnd);
    if (next === state.source) return;
    pushHistory();
    commitSource(next, {
      selectId: id,
      skipPreview: !options.render,
      skipInspector: !options.refreshInspector
    });
    if (options.refreshInspector) applySelectionToPreview();
  }

  function renameAttr(id, oldName, newName) {
    const clean = String(newName || '').trim().toLowerCase();
    const node = state.nodes[id];
    if (!node) return;
    if (!clean) {
      renderInspector();
      return;
    }
    if (clean === oldName) return;
    const attrs = node.attrs.map((attr) => (attr.name === oldName ? { ...attr, name: clean } : { ...attr }));
    const tag = buildStartTag(node.tag, attrs, node.selfClosing);
    const next = state.source.slice(0, node.start) + tag + state.source.slice(node.tagEnd);
    pushHistory();
    commitSource(next, { selectId: id, skipPreview: false, skipInspector: false });
  }

  function applyInlineStyle(id, prop, value) {
    const node = state.nodes[id];
    if (!node) return;
    const el = previewEl(id);
    const current = el ? el.getAttribute('style') || '' : (node.attrs.find((attr) => attr.name === 'style') || {}).value || '';
    const next = setDecl(current, prop, value);
    if (el) {
      if (next) el.setAttribute('style', next);
      else el.removeAttribute('style');
    }
    patchAttrValue(id, 'style', next || null, { render: false });
  }

  function duplicateSelected() {
    const node = state.nodes[state.selectedId];
    if (!node || !node.parent) return;
    pushHistory();
    const slice = state.source.slice(node.start, node.end);
    const insertAt = node.end;
    const next = state.source.slice(0, insertAt) + slice + state.source.slice(insertAt);
    commitSource(next, { selectAtStart: insertAt });
    applySelectionToPreview();
    toast(tr('toastDuplicated', 'Element podvojen'));
  }

  function deleteSelected() {
    const node = state.nodes[state.selectedId];
    if (!node || !node.parent) return;
    if (node.tag === 'html' || node.tag === 'body') {
      toast(tr('toastRootDelete', 'Korenskih elementov ni mogoče izbrisati.'), 'error');
      return;
    }
    pushHistory();
    const parentId = node.parent.type === 'element' ? node.parent.id : null;
    const next = state.source.slice(0, node.start) + state.source.slice(node.end);
    commitSource(next, { selectId: parentId });
    applySelectionToPreview();
    toast(tr('toastDeleted', 'Element izbrisan'));
  }

  function moveSelected(direction) {
    const node = state.nodes[state.selectedId];
    if (!node || !node.parent) return;
    const siblings = node.parent.children.filter((child) => child.type === 'element');
    const index = siblings.indexOf(node);
    const target = siblings[index + direction];
    if (!target) return;
    pushHistory();
    let next;
    let insertAt;
    if (direction < 0) {
      next = state.source.slice(0, target.start) + state.source.slice(node.start, node.end) +
        state.source.slice(target.start, node.start) + state.source.slice(node.end);
      insertAt = target.start;
    } else {
      next = state.source.slice(0, node.start) + state.source.slice(node.end, target.end) +
        state.source.slice(node.start, node.end) + state.source.slice(target.end);
      insertAt = node.start + (target.end - node.end);
    }
    commitSource(next, { selectAtStart: insertAt });
    applySelectionToPreview();
  }

  /* ---------- vmesnik: stanje ---------- */

  function updateChrome() {
    ui.fileName.textContent = state.filePath ? fileNameOf(state.filePath) : 'Ni odprte datoteke';
    ui.fileName.title = state.filePath || 'Ni odprte datoteke';
    ui.dirtyDot.hidden = !state.dirty;
    ui.btnSave.disabled = !state.filePath;
    ui.btnUndo.disabled = state.history.length === 0;
    ui.btnRedo.disabled = state.future.length === 0;
    ui.btnOpenTab.disabled = !state.filePath;
    ui.btnReload.disabled = !state.filePath;
    ui.canvasEmpty.hidden = Boolean(state.filePath);
    ui.frameWrap.hidden = !state.filePath;
    ui.btnDeselect.hidden = state.selectedId == null || state.panel === 'ai';
    ui.btnCode.classList.toggle('is-active', state.codeOpen);
    ui.btnCode.setAttribute('aria-pressed', String(state.codeOpen));
    ui.rootPath.textContent = state.root || '…';
    ui.rootPath.title = state.root || '';
    const currentText = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    const titleName = state.filePath ? fileNameOf(state.filePath) : currentText.appTitle;
    document.title = `${state.dirty ? '● ' : ''}${titleName} — Webedit`;
    updateAiChrome();
    updateLanguageChromium();
  }

  function updateLanguageChromium() {
    const texts = TRANSLATIONS[state.language];
    if (!texts) state.language = 'sl';
    const t = TRANSLATIONS[state.language];

    // Topbar
    const brandName = ui.brand && ui.brand.querySelector('.brand-name');
    if (brandName) brandName.textContent = t.brandName;

    // File tab
    ui.fileName.textContent = state.filePath ? fileNameOf(state.filePath) : t.noFile;
    ui.fileName.title = state.filePath || t.noFile;

    // Buttons
    ui.btnUndo.title = t.undo;
    ui.btnUndo.setAttribute('aria-label', t.undo);
    ui.btnRedo.title = t.redo;
    ui.btnRedo.setAttribute('aria-label', t.redo);
    ui.btnCode.title = t.code;
    ui.btnCode.setAttribute('aria-label', t.code);
    const codeLabel = ui.btnCode.querySelector('span');
    if (codeLabel) codeLabel.textContent = t.code;
    ui.btnSave.title = t.save;
    const saveLabel = ui.btnSave.querySelector('span');
    if (saveLabel) saveLabel.textContent = t.save;
    ui.btnNew.title = t.newFile;
    ui.btnNew.setAttribute('aria-label', t.newFile);
    ui.btnRefreshFiles.title = t.refreshFiles;
    ui.btnRefreshFiles.setAttribute('aria-label', t.refreshFiles);
    ui.btnRoot.title = t.changeRoot;
    ui.fileSearch.placeholder = t.searchPlaceholder;

    // Sidebar
    const sidebarTitle = $('.sidebar-head .panel-title');
    if (sidebarTitle) sidebarTitle.textContent = t.files;

    // Canvas toolbar
    const canvasLabel = $('.canvas-label');
    if (canvasLabel) {
      const labelText = canvasLabel.querySelector('span');
      if (labelText) labelText.textContent = t.canvasPreview;
    }

    // Device switch
    const deviceSwitch = $('.device-switch');
    if (deviceSwitch) {
      deviceSwitch.setAttribute('aria-label', t.previewWidth);
      const buttons = deviceSwitch.querySelectorAll('button');
      if (buttons[0]) {
        buttons[0].setAttribute('aria-label', t.desktop);
        buttons[0].title = t.desktop;
      }
      if (buttons[1]) {
        buttons[1].setAttribute('aria-label', t.tablet);
        buttons[1].title = t.tablet;
      }
      if (buttons[2]) {
        buttons[2].setAttribute('aria-label', t.mobile);
        buttons[2].title = t.mobile;
      }
    }
    if (ui.preview) ui.preview.title = t.previewTitle;
    ui.btnOpenTab.title = t.openTab;
    ui.btnOpenTab.setAttribute('aria-label', t.openTab);
    ui.btnReload.title = t.reloadPreview;
    ui.btnReload.setAttribute('aria-label', t.reloadPreview);
    ui.btnCloseCode.title = t.closeCode;
    ui.btnCloseCode.setAttribute('aria-label', t.closeCode);

    // Code drawer
    const codeDrawer = $('#codeDrawer');
    if (codeDrawer) {
      const codeHead = codeDrawer.querySelector('.code-head');
      if (codeHead) {
        const panelTitle = codeHead.querySelector('.panel-title');
        if (panelTitle) panelTitle.textContent = t.codeDrawerTitle;
        const codeHint = codeHead.querySelector('.code-hint');
        if (codeHint) codeHint.textContent = t.codeDrawerHint;
      }
      const codeEditor = $('#codeEditor');
      if (codeEditor) codeEditor.setAttribute('aria-label', t.codeEditorLabel);
    }

    // Inspector
    const inspector = $('#inspector');
    if (inspector) {
      const inspectorHead = inspector.querySelector('.inspector-head');
      if (inspectorHead) {
        const panelTitle = inspectorHead.querySelector('.panel-title');
        if (panelTitle) panelTitle.textContent = t.inspectorTitle;
      }
      const btnDeselect = $('#btnDeselect');
      if (btnDeselect) {
        btnDeselect.title = t.deselect;
        btnDeselect.setAttribute('aria-label', t.deselect);
      }
      const btnAiSettings = $('#btnAiSettings');
      if (btnAiSettings) {
        btnAiSettings.title = t.aiSettings;
        btnAiSettings.setAttribute('aria-label', t.aiSettings);
      }
    }

    // Empty state
    const canvasEmpty = $('#canvasEmpty');
    if (canvasEmpty) {
      const emptyArt = canvasEmpty.querySelector('.empty-art');
      if (emptyArt) {
        const emptyH2 = canvasEmpty.querySelector('h2');
        if (emptyH2) emptyH2.textContent = t.emptyStateTitle;
        const emptyP = canvasEmpty.querySelector('p');
        if (emptyP) emptyP.textContent = t.emptyStateDesc;
      }
      const emptyActions = canvasEmpty.querySelector('.empty-actions');
      if (emptyActions) {
        const emptyFocusBtn = emptyActions.querySelector('#btnEmptyFocus');
        if (emptyFocusBtn) emptyFocusBtn.textContent = t.emptyFocus;
        const emptyNewBtn = emptyActions.querySelector('#btnEmptyNew');
        if (emptyNewBtn) emptyNewBtn.textContent = t.emptyNew;
      }
    }

    // Status bar
    const rootLabel = $('.root-label');
    if (rootLabel) rootLabel.textContent = t.rootLabel;

    // AI panel
    if (ui.aiScope) {
      const elementOption = ui.aiScope.querySelector('option[value="element"]');
      if (elementOption) elementOption.textContent = t.aiScopeElement;
      const pageOption = ui.aiScope.querySelector('option[value="page"]');
      if (pageOption) pageOption.textContent = t.aiScopePage;
      const scopeLabel = ui.aiScope.closest('.ai-scope');
      const scopeText = scopeLabel ? scopeLabel.querySelector('span') : null;
      if (scopeText) scopeText.textContent = t.aiContext;
    }
    if (ui.btnAiClear) {
      ui.btnAiClear.textContent = t.aiClearShort;
      ui.btnAiClear.title = t.aiClear;
    }
    const aiHint = $('.ai-hint');
    if (aiHint) aiHint.textContent = t.aiHint;
    const aiSendLabel = ui.btnAiSend ? ui.btnAiSend.querySelector('span') : null;
    if (aiSendLabel) aiSendLabel.textContent = t.aiSend;
    if (ui.btnAiStop) ui.btnAiStop.textContent = t.aiStop;
    const aiWarnTitle = $('#aiWarn .ai-warn-text strong');
    if (aiWarnTitle) aiWarnTitle.textContent = t.aiWarnTitle;
    if (ui.btnAiSetup) ui.btnAiSetup.textContent = t.aiWarnSetup;

    // Modal dialogs
    const modalOk = $('#modalOk');
    if (modalOk) modalOk.textContent = t.modalOk;
    const modalCancel = $('#modalCancel');
    if (modalCancel) modalCancel.textContent = t.modalCancel;

    // AI settings modal
    const aiSetupTitle = $('#aiSetupTitle');
    if (aiSetupTitle) aiSetupTitle.textContent = t.aiSetupTitle;
    const aiSetupIntro = $('#aiSetupIntro');
    if (aiSetupIntro) {
      aiSetupIntro.innerHTML = `${escapeHtml(t.aiSetupIntroA)}<code>.webedit-ai.json</code>${escapeHtml(t.aiSetupIntroB)}`;
    }
    const setupLabels = {
      aiProviderLabel: t.aiProviderLabel,
      aiBaseUrlLabel: t.aiBaseUrlLabel,
      aiModelLabel: t.aiModelLabel,
      aiKeyLabel: t.aiKeyLabel
    };
    Object.entries(setupLabels).forEach(([id, text]) => {
      const label = document.getElementById(id);
      if (label) label.textContent = text;
    });
    if (ui.aiProvider) {
      const providerLabels = {
        ollama: t.aiProviderOllama,
        openai: t.aiProviderOpenai,
        anthropic: t.aiProviderAnthropic,
        google: t.aiProviderGoogle
      };
      Array.from(ui.aiProvider.options).forEach((option) => {
        if (providerLabels[option.value]) option.textContent = providerLabels[option.value];
      });
    }
    if (ui.btnAiKeyClear) ui.btnAiKeyClear.textContent = t.aiKeyClear;
    if (ui.aiSetupCancel) ui.aiSetupCancel.textContent = t.aiSetupCancel;
    if (ui.aiSetupSave) ui.aiSetupSave.textContent = t.aiSetupSave;
    if (ui.aiKeyHint && (!ui.aiSetup || ui.aiSetup.hidden)) {
      ui.aiKeyHint.textContent = aiKeyHintText('openai');
    }

    // Language-specific colors
    const colorSchemes = {
      sl: { '--accent': '#c8f26b', '--accent-ink': '#131a05', '--accent-soft': 'rgba(200, 242, 107, 0.11)', '--accent-line': 'rgba(200, 242, 107, 0.34)' },
      hr: { '--accent': '#ffb347', '--accent-ink': '#1a1105', '--accent-soft': 'rgba(255, 183, 71, 0.11)', '--accent-line': 'rgba(255, 183, 71, 0.34)' },
      en: { '--accent': '#3b82f6', '--accent-ink': '#1e293b', '--accent-soft': 'rgba(59, 130, 246, 0.11)', '--accent-line': 'rgba(59, 130, 246, 0.34)' },
      de: { '--accent': '#4f46e5', '--accent-ink': '#1e293b', '--accent-soft': 'rgba(79, 70, 229, 0.11)', '--accent-line': 'rgba(79, 70, 229, 0.34)' }
    };
    const scheme = colorSchemes[state.language] || colorSchemes.sl;
    Object.entries(scheme).forEach(([prop, val]) => document.documentElement.style.setProperty(prop, val));
    document.documentElement.lang = state.language;

    // AI
    updateAiChrome();
    updateAiWarn();
    updateStats();
  }

  const TRANSLATIONS = {
    sl: {
      brandName: 'Webedit',
      noFile: 'Ni odprte datoteke',
      undo: 'Razveljavi (Ctrl+Z)',
      redo: 'Ponovi (Ctrl+Shift+Z)',
      code: 'Koda',
      save: 'Shrani (Ctrl+S)',
      newFile: 'Nova stran',
      refreshFiles: 'Osveži seznam',
      changeRoot: 'Spremeni mapo',
      searchPlaceholder: 'Najdi datoteko',
      canvasPreview: 'Predogled',
      desktop: 'Namizje',
      tablet: 'Tablica',
      mobile: 'Telefon',
      codeDrawerTitle: 'HTML',
      codeDrawerHint: 'Spremembe se sproti prenesejo v predogled · Ctrl+S shrani',
      codeEditorLabel: 'HTML koda',
      inspectorTitle: 'Stranska plošča',
      inspectorEmptyTitle: 'Element ni izbran',
      inspectorEmptyDesc: 'Klikni element na strani za njegovo izberno',
      inspectorTip1: 'Dvoklik za neposredno urejanje besedila',
      inspectorTip2: 'Izberi v inšpektorju za spreminjanje lastnosti',
      codeEditorPlaceholder: 'HTML koda',
      files: 'Datoteke',
      emptyStateTitle: 'Odpri stran za urejanje',
      emptyStateDesc: 'Izberi HTML datoteko s seznama ali ustvari novo',
      emptyFocus: 'Izberi datoteko',
      emptyNew: 'Nova stran',
      statusText: 'Pripravljen',
      statusRoot: 'Koren',
      deselect: 'Prekliči izbiro',
      rootLabel: 'Koren',
      aiSettings: 'Nastavitve AI',
      // AI-specific
      aiWarnText: 'Nastavitve AI niso dosegljive. Preveri, da strežnik teče.',
      aiWarnSetup: 'Nastavi',
      aiClear: 'Počisti pogovor',
      aiScopeElement: 'Izbrani element',
      aiScopePage: 'Celotna stran',
      aiInputPlaceholder: 'Npr. naredi naslov večji, uskladi barve ali dodaj razdelek …',
      aiHint: 'Enter pošlje · Shift+Enter nova vrstica',
      aiSend: 'Pošlji',
      aiStop: 'Ustavi',
      // Device previews
      deviceDesktop: 'Namizje',
      deviceTablet: 'Tablica',
      deviceMobile: 'Telefon',
      appTitle: 'Vizualni urejevalnik strani',
      previewWidth: 'Širina predogleda',
      openTab: 'Odpri predogled v novem zavihku',
      reloadPreview: 'Osveži predogled',
      previewTitle: 'Predogled strani',
      closeCode: 'Zapri urejevalnik kode',
      aiWarnTitle: 'AI še ni nastavljen',
      aiNoFile: 'Najprej odpri datoteko v levem seznamu.',
      aiContext: 'Kontekst',
      aiClearShort: 'Počisti',
      aiWarnNoConfig: 'Nastavitve AI niso dosegljive. Preveri, da strežnik teče.',
      aiWarnOllama: 'Ollama ne teče. Zaženi Ollama in odpri nastavitve AI.',
      aiWarnAnthropic: 'Za Claude vnesi API ključ ali uporabi drugega ponudnika.',
      aiWarnGoogle: 'Za Gemini vnesi API ključ ali uporabi drugega ponudnika.',
      aiWarnOpenai: 'Za OpenAI vnesi API ključ. Za lokalni model (Ollama) ključ ni potreben.',
      statusDirty: 'Neshranjene spremembe',
      statusSaved: 'Shranjeno {time}',
      statsElements: 'elementov',
      filesEmpty: 'V tej mapi ni HTML datotek. Ustvari novo stran s klikom na + zgoraj.',
      filesNoMatches: 'Ni zadetkov.',
      inspNoFileTitle: 'Odpri datoteko',
      inspNoFileDesc: 'Na levi izberi HTML datoteko ali ustvari novo stran. Nato klikaj elemente v predogledu.',
      inspNoSelectionTitle: 'Ni izbranega elementa',
      inspNoSelectionDesc: 'Klikni element v predogledu, da ga urediš. Dvoklik odpre besedilo neposredno na strani.',
      inspFile: 'Datoteka',
      inspElements: 'Elementi',
      inspSize: 'Velikost',
      inspSaved: 'Shranjeno',
      inspNever: 'še ne',
      inspTipClick: 'Klik',
      inspTipClickDesc: 'izberi element',
      inspTipDouble: 'Dvoklik',
      inspTipDoubleDesc: 'urejaj besedilo',
      inspTipEsc: 'Esc',
      inspTipEscDesc: 'prekliči izbiro',
      inspContentSection: 'Vsebina',
      inspContentLabel: 'Besedilo / notranji HTML',
      inspApplyContent: 'Uporabi vsebino',
      inspInlineHint: 'Dvoklik na element v predogledu odpre neposredno urejanje. Ctrl+Enter v polju potrdi.',
      inspNoText: 'Ta element ne vsebuje besedila.',
      inspNotEditable: 'Tega elementa ni mogoče urejati kot besedilo.',
      inspAttrName: 'Ime atributa',
      inspAttrValue: 'Vrednost atributa',
      inspNoValue: 'brez vrednosti',
      inspRemoveAttr: 'Odstrani atribut',
      inspNoAttrs: 'Element nima atributov.',
      inspNoClass: 'brez id / class',
      inspNote: 'Urejaj videz z inline stili. Spremembe se takoj prikažejo in zapišejo v HTML.',
      inspAppearance: 'Videz',
      inspInlineStyle: 'Inline slog',
      inspAttributes: 'Atributi',
      inspAttrNameShort: 'ime',
      inspNewAttrName: 'Nov atribut – ime',
      inspAttrValueShort: 'vrednost',
      inspNewAttrValue: 'Nov atribut – vrednost',
      inspAdd: 'Dodaj',
      inspActions: 'Dejanja',
      inspDuplicate: 'Podvoji',
      inspDelete: 'Izbriši',
      inspUp: 'Gor',
      inspDown: 'Dol',
      inspParent: 'Nadrejeni',
      inspDefault: 'privzeto',
      styleTypography: 'Tipografija',
      styleBackgroundBorder: 'Ozadje in obroba',
      styleLayout: 'Postavitev',
      styleFontSize: 'Velikost pisave',
      styleFontWeight: 'Debelina',
      styleLineHeight: 'Višina vrstice',
      styleLetterSpacing: 'Razmik črk',
      styleTextAlign: 'Poravnava',
      styleColor: 'Barva pisave',
      styleBackgroundColor: 'Barva ozadja',
      styleBorder: 'Obroba',
      styleBorderRadius: 'Zaobljenost',
      styleBoxShadow: 'Senca',
      styleDisplay: 'Prikaz',
      styleWidth: 'Širina',
      styleMaxWidth: 'Najv. širina',
      stylePadding: 'Notranji odmik',
      styleMargin: 'Zunanji odmik',
      styleGap: 'Razmik (gap)',
      aiIntroTitle: 'AI asistent',
      aiIntroText: 'Pomaga pri besedilu, videzu in strukturi strani. Predlagano spremembo uporabiš z enim klikom, razveljaviš pa jo lahko kadarkoli.',
      aiChip1Label: 'Naredi naslov udaren',
      aiChip1Prompt: 'Naredi naslov bolj udaren in preveri, da je tipografija berljiva.',
      aiChip2Label: 'Uskladi barve',
      aiChip2Prompt: 'Predlagaj toplejšo in bolj usklajeno barvno paleto ter poskrbi za dober kontrast.',
      aiChip3Label: 'Dodaj pogosta vprašanja',
      aiChip3Prompt: 'Dodaj razdelek s pogostimi vprašanji in odgovori, prilagojen vsebini strani.',
      aiChip4Label: 'Skrajšaj besedila',
      aiChip4Prompt: 'Skrajšaj predolga besedila, da bodo bolj jedrnata, in ohrani pomen.',
      aiPrepared: 'Pripravil sem predlog spremembe — poglej spodaj.',
      aiTargetElement: 'izbrani element',
      aiTargetPage: 'celotna stran',
      aiSuggestDismissed: 'Predlog zavržen',
      aiSuggestApplied: 'Sprememba uporabljena',
      aiSuggestTitle: 'Predlog spremembe',
      aiApply: 'Uporabi',
      aiApplied: 'Uporabljeno',
      aiShowCode: 'Koda',
      aiHideCode: 'Skrij kodo',
      aiDismiss: 'Zavrni',
      aiWarnTitleKey: 'Potreben je API ključ',
      aiWarnTitleOllama: 'Ollama ne teče',
      toastTextNotEditable: 'Tega elementa ni mogoče urejati kot besedilo.',
      toastDuplicated: 'Element podvojen',
      toastRootDelete: 'Korenskih elementov ni mogoče izbrisati.',
      toastDeleted: 'Element izbrisan',
      toastAttrName: 'Vnesi ime atributa.',
      toastAiSaved: 'Nastavitve AI shranjene.',
      toastAiKeyCleared: 'Shranjeni ključ je odstranjen.',
      toastAiKeyClearFail: 'Ključa ni bilo mogoče odstraniti: {message}',
      toastNeedFile: 'Najprej odpri datoteko.',
      toastNeedSelection: 'Izberi element ali preklopi na celotno stran.',
      toastSuggestionHtml: 'Predlog ni videti kot HTML.',
      toastElementGone: 'Izbranega elementa ni več na strani. Izberi ga znova.',
      toastSuggestionApplied: 'Predlog uporabljen · Ctrl+Z razveljavi',
      toastSaved: 'Shranjeno · prejšnja različica je v .bak',
      saveFailed: 'Shranjevanje ni uspelo: {message}',
      toastFilesFail: 'Seznama datotek ni mogoče naložiti: {message}',
      toastOpenFail: 'Datoteke ni bilo mogoče odpreti: {message}',
      toastCreated: 'Stran je ustvarjena.',
      toastCreateFail: 'Ustvarjanje ni uspelo: {message}',
      toastRootOpened: 'Mapa odprta: {path}',
      toastRootFail: 'Mape ni mogoče odpreti: {message}',
      toastRefreshed: 'Seznam osvežen.',
      toastServerDown: 'Strežnik ni dosegljiv. Zaženi »node server.js« in osveži stran. ({message})',
      apiError: 'Napaka {status}',
      modalOk: 'Potrdi',
      modalCancel: 'Prekliči',
      discardTitle: 'Neshranjene spremembe',
      discardText: 'Spremembe v datoteki {file} še niso shranjene. Ali jih želiš zavreči?',
      discardOk: 'Zavrzi',
      discardStay: 'Ostani',
      newFileTitle: 'Nova stran',
      newFileText: 'Ustvari novo HTML datoteko znotraj izbrane mape.',
      newFileLabel: 'Ime datoteke',
      newFileOk: 'Ustvari',
      rootModalTitle: 'Zamenjaj mapo',
      rootModalText: 'Vnesi celotno pot do mape s svojimi spletnimi stranmi.',
      rootModalLabel: 'Pot do mape',
      rootModalOk: 'Odpri mapo',
      aiErrorGeneric: 'Ponudnik je javil napako.',
      aiParseFail: 'Predloga ni bilo mogoče prebrati kot HTML.',
      aiAborted: 'Prekinjeno.',
      aiUnreachable: 'AI ni dosegljiv: {message}',
      aiSetupTitle: 'Nastavitve AI',
      aiSetupIntroA: 'Ključ se shrani samo na tem računalniku (v ',
      aiSetupIntroB: '). Zahteve pošlješ izbranemu ponudniku — nič drugega ne zapusti naprave. Uporabi lahko tudi lokalni model (npr. Ollama), kjer ključ ni potreben.',
      aiProviderLabel: 'Ponudnik',
      aiProviderOllama: 'Ollama (lokalno, brez ključa)',
      aiProviderOpenai: 'OpenAI-kompatibilno (OpenAI, DeepSeek, Groq …)',
      aiProviderAnthropic: 'Anthropic (Claude)',
      aiProviderGoogle: 'Google (Gemini)',
      aiBaseUrlLabel: 'Naslov API',
      aiModelLabel: 'Model',
      aiKeyLabel: 'API ključ',
      aiKeyHintDefault: 'Za lokalni model (npr. Ollama) ključ ni potreben.',
      aiKeyHintLocal: 'Za lokalni Ollama ključ ni potreben — vse ostane na tem računalniku.',
      aiKeyHintStored: 'Ključ se shrani lokalno. Za Ollama ali drug lokalni strežnik ključ ni potreben.',
      aiKeyHintEnv: 'Ključ je prebran iz okoljske spremenljivke. Shranjevanje tukaj ga ne prepiše.',
      aiKeyPlaceholderStored: 'shranjen ključ — pusti prazno za ohranitev',
      aiKeyClear: 'Izbriši shranjeni ključ',
      aiSetupSave: 'Shrani',
      aiSetupCancel: 'Prekliči',
      aiOllamaChecking: 'Preverjam lokalni Ollama …',
      aiOllamaRunning: 'Ollama teče · nameščeni modeli: {models}',
      aiOllamaNoModels: 'Ollama teče, a nima nameščenih modelov. Zaženi na primer: ollama pull qwen3:latest',
      aiOllamaDown: 'Ollama ne teče. Zaženi Ollama, nato znova odpri te nastavitve.',
      starterIntro: 'To je nova stran. Klikni besedilo v predogledu in ga zamenjaj ali odpri zavihek Koda.',
      starterLink: 'Primer povezave',
      starterUntitled: 'Nova stran'
    },
    hr: {
      brandName: 'Webedit',
      noFile: 'Nema otvorenih datoteka',
      undo: 'Poništi (Ctrl+Z)',
      redo: 'Ponovi (Ctrl+Shift+Z)',
      code: 'Kod',
      save: 'Spremi (Ctrl+S)',
      newFile: 'Nova stran',
      refreshFiles: 'Osveži popis',
      changeRoot: 'Promijeni mapu',
      searchPlaceholder: 'Pronađi datoteku',
      canvasPreview: 'Pregled',
      desktop: 'Desktop',
      tablet: 'Tablet',
      mobile: 'Mobilni',
      codeDrawerTitle: 'HTML',
      codeDrawerHint: 'Promjene se odmah vide u pregledu · Ctrl+S spremi',
      codeEditorLabel: 'HTML kod',
      inspectorTitle: 'Inspektor',
      inspectorEmptyTitle: 'Element nije izabran',
      inspectorEmptyDesc: 'Kliknite element na strani za njegovo izbor',
      inspectorTip1: 'Dvoklik za izravno uređivanje teksta',
      inspectorTip2: 'Odaberite u inspektoru za promjenu svojstava',
      codeEditorPlaceholder: 'HTML kod',
      files: 'Datoteke',
      emptyStateTitle: 'Otvorite stran za uređenje',
      emptyStateDesc: 'Izaberite HTML datoteku iz popisa ili stvorite novu',
      emptyFocus: 'Izaberite datoteku',
      emptyNew: 'Nova stran',
      statusText: 'Spremno',
      statusRoot: 'Korijen',
      deselect: 'Poništi odabir',
      rootLabel: 'Korijen',
      aiSettings: 'Postavke AI',
      aiWarnText: 'Postavke AI nisu dostupne. Provjerite da li je server pokrenut.',
      aiWarnSetup: 'Postavi',
      aiClear: 'Počisti razgovor',
      aiScopeElement: 'Izabrani element',
      aiScopePage: 'Cijela stranica',
      aiInputPlaceholder: 'Npr. povećajte naslov, uskladite boje ili dodajte odjeljak ...',
      aiHint: 'Enter šalje · Shift+Enter nova linija',
      aiSend: 'Pošalji',
      aiStop: 'Zaustavi',
      deviceDesktop: 'Desktop',
      deviceTablet: 'Tablet',
      deviceMobile: 'Mobilni',
      appTitle: 'Vizualni uređivač stranica',
      previewWidth: 'Širina pregleda',
      openTab: 'Otvori pregled u novoj kartici',
      reloadPreview: 'Osvježi pregled',
      previewTitle: 'Pregled stranice',
      closeCode: 'Zatvori uređivač koda',
      aiWarnTitle: 'AI još nije postavljen',
      aiNoFile: 'Prvo otvorite datoteku u lijevom popisu.',
      aiContext: 'Kontekst',
      aiClearShort: 'Očisti',
      aiWarnNoConfig: 'Postavke AI nisu dostupne. Provjerite da li je poslužitelj pokrenut.',
      aiWarnOllama: 'Ollama ne radi. Pokrenite Ollamu i otvorite postavke AI.',
      aiWarnAnthropic: 'Za Claude unesite API ključ ili upotrijebite drugog ponudnika.',
      aiWarnGoogle: 'Za Gemini unesite API ključ ili upotrijebite drugog ponudnika.',
      aiWarnOpenai: 'Za OpenAI unesite API ključ. Za lokalni model (Ollama) ključ nije potreban.',
      statusDirty: 'Nespremljene promjene',
      statusSaved: 'Spremljeno {time}',
      statsElements: 'elemenata',
      filesEmpty: 'U ovoj mapi nema HTML datoteka. Stvorite novu stranicu klikom na + gore.',
      filesNoMatches: 'Nema rezultata.',
      inspNoFileTitle: 'Otvori datoteku',
      inspNoFileDesc: 'Na lijevoj strani odaberite HTML datoteku ili stvorite novu stranicu. Zatim klikajte elemente u pregledu.',
      inspNoSelectionTitle: 'Nije odabran element',
      inspNoSelectionDesc: 'Kliknite element u pregledu da ga uredite. Dvoklik otvara tekst izravno na stranici.',
      inspFile: 'Datoteka',
      inspElements: 'Elementi',
      inspSize: 'Veličina',
      inspSaved: 'Spremljeno',
      inspNever: 'još ne',
      inspTipClick: 'Klik',
      inspTipClickDesc: 'odaberi element',
      inspTipDouble: 'Dvoklik',
      inspTipDoubleDesc: 'uređuj tekst',
      inspTipEsc: 'Esc',
      inspTipEscDesc: 'poništi odabir',
      inspContentSection: 'Sadržaj',
      inspContentLabel: 'Tekst / unutarnji HTML',
      inspApplyContent: 'Primijeni sadržaj',
      inspInlineHint: 'Dvoklik na element u pregledu otvara izravno uređivanje. Ctrl+Enter u polju potvrđuje.',
      inspNoText: 'Ovaj element ne sadrži tekst.',
      inspNotEditable: 'Ovaj element nije moguće uređivati kao tekst.',
      inspAttrName: 'Naziv atributa',
      inspAttrValue: 'Vrijednost atributa',
      inspNoValue: 'bez vrijednosti',
      inspRemoveAttr: 'Ukloni atribut',
      inspNoAttrs: 'Element nema atributa.',
      inspNoClass: 'bez id / class',
      inspNote: 'Uređujte izgled inline stilovima. Promjene se odmah prikazuju i zapisuju u HTML.',
      inspAppearance: 'Izgled',
      inspInlineStyle: 'Inline stil',
      inspAttributes: 'Atributi',
      inspAttrNameShort: 'naziv',
      inspNewAttrName: 'Novi atribut – naziv',
      inspAttrValueShort: 'vrijednost',
      inspNewAttrValue: 'Novi atribut – vrijednost',
      inspAdd: 'Dodaj',
      inspActions: 'Radnje',
      inspDuplicate: 'Dupliciraj',
      inspDelete: 'Izbriši',
      inspUp: 'Gore',
      inspDown: 'Dolje',
      inspParent: 'Nadređeni',
      inspDefault: 'zadano',
      styleTypography: 'Tipografija',
      styleBackgroundBorder: 'Pozadina i obrub',
      styleLayout: 'Raspored',
      styleFontSize: 'Veličina fonta',
      styleFontWeight: 'Debljina',
      styleLineHeight: 'Visina retka',
      styleLetterSpacing: 'Razmak slova',
      styleTextAlign: 'Poravnanje',
      styleColor: 'Boja fonta',
      styleBackgroundColor: 'Boja pozadine',
      styleBorder: 'Obrub',
      styleBorderRadius: 'Zaobljenost',
      styleBoxShadow: 'Sjena',
      styleDisplay: 'Prikaz',
      styleWidth: 'Širina',
      styleMaxWidth: 'Maks. širina',
      stylePadding: 'Unutarnji odmak',
      styleMargin: 'Vanjski odmak',
      styleGap: 'Razmak (gap)',
      aiIntroTitle: 'AI asistent',
      aiIntroText: 'Pomaže s tekstom, izgledom i strukturom stranice. Predloženu promjenu primijenite jednim klikom, a poništiti je možete bilo kada.',
      aiChip1Label: 'Učini naslov upečatljivim',
      aiChip1Prompt: 'Učinite naslov upečatljivijim i provjerite je li tipografija čitljiva.',
      aiChip2Label: 'Uskladi boje',
      aiChip2Prompt: 'Predložite topliju i usklađeniju paletu boja te osigurajte dobar kontrast.',
      aiChip3Label: 'Dodaj česta pitanja',
      aiChip3Prompt: 'Dodajte odjeljak s čestim pitanjima i odgovorima prilagođen sadržaju stranice.',
      aiChip4Label: 'Skrati tekstove',
      aiChip4Prompt: 'Skratite preduge tekstove da budu sažetiji, a sačuvajte značenje.',
      aiPrepared: 'Pripremio sam prijedlog promjene — pogledajte ispod.',
      aiTargetElement: 'odabrani element',
      aiTargetPage: 'cijela stranica',
      aiSuggestDismissed: 'Prijedlog odbačen',
      aiSuggestApplied: 'Promjena primijenjena',
      aiSuggestTitle: 'Prijedlog promjene',
      aiApply: 'Primijeni',
      aiApplied: 'Primijenjeno',
      aiShowCode: 'Kod',
      aiHideCode: 'Sakrij kod',
      aiDismiss: 'Odbaci',
      aiWarnTitleKey: 'Potreban je API ključ',
      aiWarnTitleOllama: 'Ollama ne radi',
      toastTextNotEditable: 'Ovaj element nije moguće uređivati kao tekst.',
      toastDuplicated: 'Element dupliciran',
      toastRootDelete: 'Korijenske elemente nije moguće izbrisati.',
      toastDeleted: 'Element izbrisan',
      toastAttrName: 'Unesite naziv atributa.',
      toastAiSaved: 'Postavke AI su spremljene.',
      toastAiKeyCleared: 'Spremljeni ključ je uklonjen.',
      toastAiKeyClearFail: 'Ključ nije bilo moguće ukloniti: {message}',
      toastNeedFile: 'Prvo otvorite datoteku.',
      toastNeedSelection: 'Odaberite element ili prijeđite na cijelu stranicu.',
      toastSuggestionHtml: 'Prijedlog ne izgleda kao HTML.',
      toastElementGone: 'Odabrani element više nije na stranici. Odaberite ga ponovno.',
      toastSuggestionApplied: 'Prijedlog primijenjen · Ctrl+Z poništava',
      toastSaved: 'Spremljeno · prethodna verzija je u .bak',
      saveFailed: 'Spremanje nije uspjelo: {message}',
      toastFilesFail: 'Popis datoteka nije moguće učitati: {message}',
      toastOpenFail: 'Datoteku nije bilo moguće otvoriti: {message}',
      toastCreated: 'Stranica je stvorena.',
      toastCreateFail: 'Stvaranje nije uspjelo: {message}',
      toastRootOpened: 'Mapa otvorena: {path}',
      toastRootFail: 'Mapu nije moguće otvoriti: {message}',
      toastRefreshed: 'Popis osvježen.',
      toastServerDown: 'Poslužitelj nije dostupan. Pokrenite »node server.js« i osvježite stranicu. ({message})',
      apiError: 'Pogreška {status}',
      modalOk: 'Potvrdi',
      modalCancel: 'Odustani',
      discardTitle: 'Nespremljene promjene',
      discardText: 'Promjene u datoteci {file} još nisu spremljene. Želite li ih odbaciti?',
      discardOk: 'Odbaci',
      discardStay: 'Ostani',
      newFileTitle: 'Nova stranica',
      newFileText: 'Stvorite novu HTML datoteku unutar odabrane mape.',
      newFileLabel: 'Naziv datoteke',
      newFileOk: 'Stvori',
      rootModalTitle: 'Promijeni mapu',
      rootModalText: 'Unesite punu putanju do mape sa svojim web stranicama.',
      rootModalLabel: 'Putanja do mape',
      rootModalOk: 'Otvori mapu',
      aiErrorGeneric: 'Pružatelj je prijavio pogrešku.',
      aiParseFail: 'Prijedlog nije bilo moguće pročitati kao HTML.',
      aiAborted: 'Prekinuto.',
      aiUnreachable: 'AI nije dostupan: {message}',
      aiSetupTitle: 'Postavke AI',
      aiSetupIntroA: 'Ključ se sprema samo na ovom računalu (u ',
      aiSetupIntroB: '). Zahtjevi se šalju odabranom pružatelju — ništa drugo ne napušta uređaj. Možete koristiti i lokalni model (npr. Ollama), gdje ključ nije potreban.',
      aiProviderLabel: 'Pružatelj',
      aiProviderOllama: 'Ollama (lokalno, bez ključa)',
      aiProviderOpenai: 'OpenAI-kompatibilno (OpenAI, DeepSeek, Groq …)',
      aiProviderAnthropic: 'Anthropic (Claude)',
      aiProviderGoogle: 'Google (Gemini)',
      aiBaseUrlLabel: 'Adresa API-ja',
      aiModelLabel: 'Model',
      aiKeyLabel: 'API ključ',
      aiKeyHintDefault: 'Za lokalni model (npr. Ollama) ključ nije potreban.',
      aiKeyHintLocal: 'Za lokalnu Ollamu ključ nije potreban — sve ostaje na ovom računalu.',
      aiKeyHintStored: 'Ključ se sprema lokalno. Za Ollamu ili drugi lokalni poslužitelj ključ nije potreban.',
      aiKeyHintEnv: 'Ključ je pročitan iz okolne varijable. Spremanje ovdje ga ne prepisuje.',
      aiKeyPlaceholderStored: 'spremljen ključ — ostavite prazno za zadržavanje',
      aiKeyClear: 'Izbriši spremljeni ključ',
      aiSetupSave: 'Spremi',
      aiSetupCancel: 'Odustani',
      aiOllamaChecking: 'Provjeravam lokalnu Ollamu …',
      aiOllamaRunning: 'Ollama radi · instalirani modeli: {models}',
      aiOllamaNoModels: 'Ollama radi, ali nema instaliranih modela. Pokrenite npr.: ollama pull qwen3:latest',
      aiOllamaDown: 'Ollama ne radi. Pokrenite Ollamu pa ponovno otvorite ove postavke.',
      starterIntro: 'Ovo je nova stranica. Kliknite tekst u pregledu i zamijenite ga ili otvorite karticu Kod.',
      starterLink: 'Primjer poveznice',
      starterUntitled: 'Nova stranica'
    },
    en: {
      brandName: 'Webedit',
      noFile: 'No file open',
      undo: 'Undo (Ctrl+Z)',
      redo: 'Redo (Ctrl+Shift+Z)',
      code: 'Code',
      save: 'Save (Ctrl+S)',
      newFile: 'New File',
      refreshFiles: 'Refresh files',
      changeRoot: 'Change root',
      searchPlaceholder: 'Find file',
      canvasPreview: 'Preview',
      desktop: 'Desktop',
      tablet: 'Tablet',
      mobile: 'Mobile',
      codeDrawerTitle: 'HTML',
      codeDrawerHint: 'Changes are reflected in preview · Ctrl+S saves',
      codeEditorLabel: 'HTML code',
      inspectorTitle: 'Inspector',
      inspectorEmptyTitle: 'No element selected',
      inspectorEmptyDesc: 'Click an element on the page to select it',
      inspectorTip1: 'Double-click for inline text editing',
      inspectorTip2: 'Select in inspector to change properties',
      codeEditorPlaceholder: 'HTML code',
      files: 'Files',
      emptyStateTitle: 'Open a page to edit',
      emptyStateDesc: 'Select an HTML file from the list or create a new one',
      emptyFocus: 'Select file',
      emptyNew: 'New file',
      statusText: 'Ready',
      statusRoot: 'Root',
      deselect: 'Deselect',
      rootLabel: 'Root',
      aiSettings: 'AI settings',
      aiWarnText: 'AI settings not available. Check if the server is running.',
      aiWarnSetup: 'Setup',
      aiClear: 'Clear conversation',
      aiScopeElement: 'Selected element',
      aiScopePage: 'Full page',
      aiInputPlaceholder: 'e.g. make title bigger, adjust colors, add a section ...',
      aiHint: 'Enter sends · Shift+Enter new line',
      aiSend: 'Send',
      aiStop: 'Stop',
      deviceDesktop: 'Desktop',
      deviceTablet: 'Tablet',
      deviceMobile: 'Mobile',
      appTitle: 'Visual page editor',
      previewWidth: 'Preview width',
      openTab: 'Open preview in new tab',
      reloadPreview: 'Refresh preview',
      previewTitle: 'Page preview',
      closeCode: 'Close code editor',
      aiWarnTitle: 'AI is not configured yet',
      aiNoFile: 'Open a file in the left list first.',
      aiContext: 'Context',
      aiClearShort: 'Clear',
      aiWarnNoConfig: 'AI settings are unavailable. Check that the server is running.',
      aiWarnOllama: 'Ollama is not running. Start Ollama and open the AI settings.',
      aiWarnAnthropic: 'Enter an API key for Claude or use another provider.',
      aiWarnGoogle: 'Enter an API key for Gemini or use another provider.',
      aiWarnOpenai: 'Enter an API key for OpenAI. A local model (Ollama) does not need one.',
      statusDirty: 'Unsaved changes',
      statusSaved: 'Saved {time}',
      statsElements: 'elements',
      filesEmpty: 'There are no HTML files in this folder. Create a new page with + above.',
      filesNoMatches: 'No matches.',
      inspNoFileTitle: 'Open a file',
      inspNoFileDesc: 'Select an HTML file on the left or create a new page. Then click elements in the preview.',
      inspNoSelectionTitle: 'No element selected',
      inspNoSelectionDesc: 'Click an element in the preview to edit it. Double-click opens the text directly on the page.',
      inspFile: 'File',
      inspElements: 'Elements',
      inspSize: 'Size',
      inspSaved: 'Saved',
      inspNever: 'not yet',
      inspTipClick: 'Click',
      inspTipClickDesc: 'select element',
      inspTipDouble: 'Double-click',
      inspTipDoubleDesc: 'edit text',
      inspTipEsc: 'Esc',
      inspTipEscDesc: 'deselect',
      inspContentSection: 'Content',
      inspContentLabel: 'Text / inner HTML',
      inspApplyContent: 'Apply content',
      inspInlineHint: 'Double-click an element in the preview to edit it inline. Ctrl+Enter confirms in the field.',
      inspNoText: 'This element contains no text.',
      inspNotEditable: 'This element cannot be edited as text.',
      inspAttrName: 'Attribute name',
      inspAttrValue: 'Attribute value',
      inspNoValue: 'no value',
      inspRemoveAttr: 'Remove attribute',
      inspNoAttrs: 'The element has no attributes.',
      inspNoClass: 'no id / class',
      inspNote: 'Edit the look with inline styles. Changes appear immediately and are written to the HTML.',
      inspAppearance: 'Appearance',
      inspInlineStyle: 'Inline style',
      inspAttributes: 'Attributes',
      inspAttrNameShort: 'name',
      inspNewAttrName: 'New attribute – name',
      inspAttrValueShort: 'value',
      inspNewAttrValue: 'New attribute – value',
      inspAdd: 'Add',
      inspActions: 'Actions',
      inspDuplicate: 'Duplicate',
      inspDelete: 'Delete',
      inspUp: 'Up',
      inspDown: 'Down',
      inspParent: 'Parent',
      inspDefault: 'default',
      styleTypography: 'Typography',
      styleBackgroundBorder: 'Background & border',
      styleLayout: 'Layout',
      styleFontSize: 'Font size',
      styleFontWeight: 'Weight',
      styleLineHeight: 'Line height',
      styleLetterSpacing: 'Letter spacing',
      styleTextAlign: 'Alignment',
      styleColor: 'Text color',
      styleBackgroundColor: 'Background color',
      styleBorder: 'Border',
      styleBorderRadius: 'Corner radius',
      styleBoxShadow: 'Shadow',
      styleDisplay: 'Display',
      styleWidth: 'Width',
      styleMaxWidth: 'Max width',
      stylePadding: 'Padding',
      styleMargin: 'Margin',
      styleGap: 'Gap',
      aiIntroTitle: 'AI assistant',
      aiIntroText: 'Helps with text, look and page structure. Apply a suggested change with one click, and undo it at any time.',
      aiChip1Label: 'Make the title stand out',
      aiChip1Prompt: 'Make the title more striking and check that the typography is readable.',
      aiChip2Label: 'Harmonize colors',
      aiChip2Prompt: 'Suggest a warmer, more harmonious color palette and ensure good contrast.',
      aiChip3Label: 'Add an FAQ',
      aiChip3Prompt: 'Add a frequently asked questions section tailored to the page content.',
      aiChip4Label: 'Shorten the copy',
      aiChip4Prompt: 'Shorten overly long texts to make them more concise while keeping the meaning.',
      aiPrepared: 'I prepared a suggested change — see below.',
      aiTargetElement: 'selected element',
      aiTargetPage: 'full page',
      aiSuggestDismissed: 'Suggestion dismissed',
      aiSuggestApplied: 'Change applied',
      aiSuggestTitle: 'Suggested change',
      aiApply: 'Apply',
      aiApplied: 'Applied',
      aiShowCode: 'Code',
      aiHideCode: 'Hide code',
      aiDismiss: 'Dismiss',
      aiWarnTitleKey: 'An API key is required',
      aiWarnTitleOllama: 'Ollama is not running',
      toastTextNotEditable: 'This element cannot be edited as text.',
      toastDuplicated: 'Element duplicated',
      toastRootDelete: 'Root elements cannot be deleted.',
      toastDeleted: 'Element deleted',
      toastAttrName: 'Enter an attribute name.',
      toastAiSaved: 'AI settings saved.',
      toastAiKeyCleared: 'The stored key has been removed.',
      toastAiKeyClearFail: 'Could not remove the key: {message}',
      toastNeedFile: 'Open a file first.',
      toastNeedSelection: 'Select an element or switch to the full page.',
      toastSuggestionHtml: 'The suggestion does not look like HTML.',
      toastElementGone: 'The selected element is no longer on the page. Select it again.',
      toastSuggestionApplied: 'Suggestion applied · Ctrl+Z to undo',
      toastSaved: 'Saved · the previous version is in .bak',
      saveFailed: 'Saving failed: {message}',
      toastFilesFail: 'Could not load the file list: {message}',
      toastOpenFail: 'Could not open the file: {message}',
      toastCreated: 'Page created.',
      toastCreateFail: 'Creation failed: {message}',
      toastRootOpened: 'Folder opened: {path}',
      toastRootFail: 'Could not open the folder: {message}',
      toastRefreshed: 'List refreshed.',
      toastServerDown: 'The server is unreachable. Run »node server.js« and reload the page. ({message})',
      apiError: 'Error {status}',
      modalOk: 'Confirm',
      modalCancel: 'Cancel',
      discardTitle: 'Unsaved changes',
      discardText: 'Changes in {file} have not been saved yet. Discard them?',
      discardOk: 'Discard',
      discardStay: 'Stay',
      newFileTitle: 'New page',
      newFileText: 'Create a new HTML file inside the selected folder.',
      newFileLabel: 'File name',
      newFileOk: 'Create',
      rootModalTitle: 'Change folder',
      rootModalText: 'Enter the full path to the folder with your web pages.',
      rootModalLabel: 'Folder path',
      rootModalOk: 'Open folder',
      aiErrorGeneric: 'The provider reported an error.',
      aiParseFail: 'The suggestion could not be read as HTML.',
      aiAborted: 'Stopped.',
      aiUnreachable: 'AI is unreachable: {message}',
      aiSetupTitle: 'AI settings',
      aiSetupIntroA: 'The key is stored only on this computer (in ',
      aiSetupIntroB: '). Requests are sent to the selected provider — nothing else leaves the device. You can also use a local model (e.g. Ollama), which needs no key.',
      aiProviderLabel: 'Provider',
      aiProviderOllama: 'Ollama (local, no key)',
      aiProviderOpenai: 'OpenAI-compatible (OpenAI, DeepSeek, Groq …)',
      aiProviderAnthropic: 'Anthropic (Claude)',
      aiProviderGoogle: 'Google (Gemini)',
      aiBaseUrlLabel: 'API URL',
      aiModelLabel: 'Model',
      aiKeyLabel: 'API key',
      aiKeyHintDefault: 'A local model (e.g. Ollama) does not need a key.',
      aiKeyHintLocal: 'A local Ollama needs no key — everything stays on this computer.',
      aiKeyHintStored: 'The key is stored locally. For Ollama or another local server no key is needed.',
      aiKeyHintEnv: 'The key is read from an environment variable. Saving here does not overwrite it.',
      aiKeyPlaceholderStored: 'stored key — leave empty to keep it',
      aiKeyClear: 'Delete stored key',
      aiSetupSave: 'Save',
      aiSetupCancel: 'Cancel',
      aiOllamaChecking: 'Checking local Ollama …',
      aiOllamaRunning: 'Ollama is running · installed models: {models}',
      aiOllamaNoModels: 'Ollama is running but has no installed models. Run e.g.: ollama pull qwen3:latest',
      aiOllamaDown: 'Ollama is not running. Start Ollama, then open these settings again.',
      starterIntro: 'This is a new page. Click the text in the preview and replace it, or open the Code tab.',
      starterLink: 'Example link',
      starterUntitled: 'New page'
    },
    de: {
      brandName: 'Webedit',
      noFile: 'Keine Datei geöffnet',
      undo: 'Rückgängig (Strg+Z)',
      redo: 'Wiederholen (Strg+Shift+Z)',
      code: 'Code',
      save: 'Speichern (Strg+S)',
      newFile: 'Neue Datei',
      refreshFiles: 'Dateien aktualisieren',
      changeRoot: 'Ordner ändern',
      searchPlaceholder: 'Datei suchen',
      canvasPreview: 'Vorschau',
      desktop: 'Desktop',
      tablet: 'Tablet',
      mobile: 'Mobil',
      codeDrawerTitle: 'HTML',
      codeDrawerHint: 'Änderungen werden in der Vorschau widergespiegelt · Strg+S speichert',
      codeEditorLabel: 'HTML-Code',
      inspectorTitle: 'Inspektor',
      inspectorEmptyTitle: 'Kein Element ausgewählt',
      inspectorEmptyDesc: 'Klicken Sie auf ein Element auf der Seite, um es auszuwählen',
      inspectorTip1: 'Doppelklick für die direkte Texterstellung',
      inspectorTip2: 'Im Inspektor Eigenschaften ändern',
      codeEditorPlaceholder: 'HTML-Code',
      files: 'Dateien',
      emptyStateTitle: 'Zum Bearbeiten öffnen',
      emptyStateDesc: 'Wählen Sie eine HTML-Datei aus der Liste aus oder erstellen Sie eine neue',
      emptyFocus: 'Datei auswählen',
      emptyNew: 'Neue Datei',
      statusText: 'Bereit',
      statusRoot: 'Stammverzeichnis',
      deselect: 'Auswahl aufheben',
      rootLabel: 'Stammverzeichnis',
      aiSettings: 'KI-Einstellungen',
      aiWarnText: 'KI-Einstellungen nicht verfügbar. Prüfen Sie, ob der Server läuft.',
      aiWarnSetup: 'Einstellungen',
      aiClear: 'Gespräch löschen',
      aiScopeElement: 'Ausgewähltes Element',
      aiScopePage: 'Vollständige Seite',
      aiInputPlaceholder: 'z. B. Überschrift größer machen, Farben anpassen, Abschnitt hinzufügen ...',
      aiHint: 'Enter sendet · Shift+Enter neue Zeile',
      aiSend: 'Senden',
      aiStop: 'Stopp',
      deviceDesktop: 'Desktop',
      deviceTablet: 'Tablet',
      deviceMobile: 'Mobil',
      appTitle: 'Visueller Seiten-Editor',
      previewWidth: 'Vorschaubreite',
      openTab: 'Vorschau in neuem Tab öffnen',
      reloadPreview: 'Vorschau aktualisieren',
      previewTitle: 'Seitenvorschau',
      closeCode: 'Code-Editor schließen',
      aiWarnTitle: 'KI ist noch nicht eingerichtet',
      aiNoFile: 'Öffnen Sie zuerst eine Datei in der linken Liste.',
      aiContext: 'Kontext',
      aiClearShort: 'Leeren',
      aiWarnNoConfig: 'KI-Einstellungen sind nicht verfügbar. Prüfen Sie, ob der Server läuft.',
      aiWarnOllama: 'Ollama läuft nicht. Starten Sie Ollama und öffnen Sie die KI-Einstellungen.',
      aiWarnAnthropic: 'Geben Sie einen API-Schlüssel für Claude ein oder verwenden Sie einen anderen Anbieter.',
      aiWarnGoogle: 'Geben Sie einen API-Schlüssel für Gemini ein oder verwenden Sie einen anderen Anbieter.',
      aiWarnOpenai: 'Geben Sie einen API-Schlüssel für OpenAI ein. Ein lokales Modell (Ollama) benötigt keinen.',
      statusDirty: 'Ungespeicherte Änderungen',
      statusSaved: 'Gespeichert {time}',
      statsElements: 'Elemente',
      filesEmpty: 'In diesem Ordner gibt es keine HTML-Dateien. Erstellen Sie oben mit + eine neue Seite.',
      filesNoMatches: 'Keine Treffer.',
      inspNoFileTitle: 'Datei öffnen',
      inspNoFileDesc: 'Wählen Sie links eine HTML-Datei oder erstellen Sie eine neue Seite. Klicken Sie dann Elemente in der Vorschau an.',
      inspNoSelectionTitle: 'Kein Element ausgewählt',
      inspNoSelectionDesc: 'Klicken Sie ein Element in der Vorschau an, um es zu bearbeiten. Doppelklick öffnet den Text direkt auf der Seite.',
      inspFile: 'Datei',
      inspElements: 'Elemente',
      inspSize: 'Größe',
      inspSaved: 'Gespeichert',
      inspNever: 'noch nicht',
      inspTipClick: 'Klick',
      inspTipClickDesc: 'Element auswählen',
      inspTipDouble: 'Doppelklick',
      inspTipDoubleDesc: 'Text bearbeiten',
      inspTipEsc: 'Esc',
      inspTipEscDesc: 'Auswahl aufheben',
      inspContentSection: 'Inhalt',
      inspContentLabel: 'Text / inneres HTML',
      inspApplyContent: 'Inhalt übernehmen',
      inspInlineHint: 'Doppelklick auf ein Element in der Vorschau öffnet die direkte Bearbeitung. Strg+Enter bestätigt im Feld.',
      inspNoText: 'Dieses Element enthält keinen Text.',
      inspNotEditable: 'Dieses Element kann nicht als Text bearbeitet werden.',
      inspAttrName: 'Attributname',
      inspAttrValue: 'Attributwert',
      inspNoValue: 'ohne Wert',
      inspRemoveAttr: 'Attribut entfernen',
      inspNoAttrs: 'Das Element hat keine Attribute.',
      inspNoClass: 'ohne id / class',
      inspNote: 'Bearbeiten Sie das Aussehen mit Inline-Stilen. Änderungen erscheinen sofort und werden ins HTML geschrieben.',
      inspAppearance: 'Aussehen',
      inspInlineStyle: 'Inline-Stil',
      inspAttributes: 'Attribute',
      inspAttrNameShort: 'Name',
      inspNewAttrName: 'Neues Attribut – Name',
      inspAttrValueShort: 'Wert',
      inspNewAttrValue: 'Neues Attribut – Wert',
      inspAdd: 'Hinzufügen',
      inspActions: 'Aktionen',
      inspDuplicate: 'Duplizieren',
      inspDelete: 'Löschen',
      inspUp: 'Nach oben',
      inspDown: 'Nach unten',
      inspParent: 'Übergeordnet',
      inspDefault: 'Standard',
      styleTypography: 'Typografie',
      styleBackgroundBorder: 'Hintergrund & Rahmen',
      styleLayout: 'Layout',
      styleFontSize: 'Schriftgröße',
      styleFontWeight: 'Stärke',
      styleLineHeight: 'Zeilenhöhe',
      styleLetterSpacing: 'Buchstabenabstand',
      styleTextAlign: 'Ausrichtung',
      styleColor: 'Textfarbe',
      styleBackgroundColor: 'Hintergrundfarbe',
      styleBorder: 'Rahmen',
      styleBorderRadius: 'Eckenradius',
      styleBoxShadow: 'Schatten',
      styleDisplay: 'Anzeige',
      styleWidth: 'Breite',
      styleMaxWidth: 'Max. Breite',
      stylePadding: 'Innenabstand',
      styleMargin: 'Außenabstand',
      styleGap: 'Abstand (gap)',
      aiIntroTitle: 'KI-Assistent',
      aiIntroText: 'Hilft bei Text, Aussehen und Seitenstruktur. Übernehmen Sie eine vorgeschlagene Änderung mit einem Klick und machen Sie sie jederzeit rückgängig.',
      aiChip1Label: 'Überschrift hervorheben',
      aiChip1Prompt: 'Machen Sie die Überschrift wirkungsvoller und prüfen Sie, ob die Typografie gut lesbar ist.',
      aiChip2Label: 'Farben abstimmen',
      aiChip2Prompt: 'Schlagen Sie eine wärmere, harmonischere Farbpalette vor und sorgen Sie für guten Kontrast.',
      aiChip3Label: 'FAQ hinzufügen',
      aiChip3Prompt: 'Fügen Sie einen Abschnitt mit häufig gestellten Fragen und Antworten passend zum Seiteninhalt hinzu.',
      aiChip4Label: 'Texte kürzen',
      aiChip4Prompt: 'Kürzen Sie überlange Texte, damit sie prägnanter werden, und behalten Sie die Bedeutung bei.',
      aiPrepared: 'Ich habe einen Änderungsvorschlag vorbereitet — siehe unten.',
      aiTargetElement: 'ausgewähltes Element',
      aiTargetPage: 'gesamte Seite',
      aiSuggestDismissed: 'Vorschlag verworfen',
      aiSuggestApplied: 'Änderung übernommen',
      aiSuggestTitle: 'Änderungsvorschlag',
      aiApply: 'Übernehmen',
      aiApplied: 'Übernommen',
      aiShowCode: 'Code',
      aiHideCode: 'Code ausblenden',
      aiDismiss: 'Verwerfen',
      aiWarnTitleKey: 'API-Schlüssel erforderlich',
      aiWarnTitleOllama: 'Ollama läuft nicht',
      toastTextNotEditable: 'Dieses Element kann nicht als Text bearbeitet werden.',
      toastDuplicated: 'Element dupliziert',
      toastRootDelete: 'Wurzelelemente können nicht gelöscht werden.',
      toastDeleted: 'Element gelöscht',
      toastAttrName: 'Geben Sie einen Attributnamen ein.',
      toastAiSaved: 'KI-Einstellungen gespeichert.',
      toastAiKeyCleared: 'Der gespeicherte Schlüssel wurde entfernt.',
      toastAiKeyClearFail: 'Der Schlüssel konnte nicht entfernt werden: {message}',
      toastNeedFile: 'Öffnen Sie zuerst eine Datei.',
      toastNeedSelection: 'Wählen Sie ein Element oder wechseln Sie zur gesamten Seite.',
      toastSuggestionHtml: 'Der Vorschlag sieht nicht wie HTML aus.',
      toastElementGone: 'Das ausgewählte Element ist nicht mehr auf der Seite. Wählen Sie es erneut.',
      toastSuggestionApplied: 'Vorschlag übernommen · Ctrl+Z macht es rückgängig',
      toastSaved: 'Gespeichert · die vorherige Version liegt in .bak',
      saveFailed: 'Speichern fehlgeschlagen: {message}',
      toastFilesFail: 'Die Dateiliste konnte nicht geladen werden: {message}',
      toastOpenFail: 'Die Datei konnte nicht geöffnet werden: {message}',
      toastCreated: 'Seite erstellt.',
      toastCreateFail: 'Erstellen fehlgeschlagen: {message}',
      toastRootOpened: 'Ordner geöffnet: {path}',
      toastRootFail: 'Der Ordner konnte nicht geöffnet werden: {message}',
      toastRefreshed: 'Liste aktualisiert.',
      toastServerDown: 'Der Server ist nicht erreichbar. Führen Sie »node server.js« aus und laden Sie die Seite neu. ({message})',
      apiError: 'Fehler {status}',
      modalOk: 'Bestätigen',
      modalCancel: 'Abbrechen',
      discardTitle: 'Ungespeicherte Änderungen',
      discardText: 'Änderungen in {file} sind noch nicht gespeichert. Verwerfen?',
      discardOk: 'Verwerfen',
      discardStay: 'Bleiben',
      newFileTitle: 'Neue Seite',
      newFileText: 'Erstellen Sie eine neue HTML-Datei im ausgewählten Ordner.',
      newFileLabel: 'Dateiname',
      newFileOk: 'Erstellen',
      rootModalTitle: 'Ordner wechseln',
      rootModalText: 'Geben Sie den vollständigen Pfad zum Ordner mit Ihren Webseiten ein.',
      rootModalLabel: 'Ordnerpfad',
      rootModalOk: 'Ordner öffnen',
      aiErrorGeneric: 'Der Anbieter hat einen Fehler gemeldet.',
      aiParseFail: 'Der Vorschlag konnte nicht als HTML gelesen werden.',
      aiAborted: 'Abgebrochen.',
      aiUnreachable: 'KI ist nicht erreichbar: {message}',
      aiSetupTitle: 'KI-Einstellungen',
      aiSetupIntroA: 'Der Schlüssel wird nur auf diesem Computer gespeichert (in ',
      aiSetupIntroB: '). Anfragen gehen an den gewählten Anbieter — sonst verlässt nichts das Gerät. Sie können auch ein lokales Modell (z. B. Ollama) nutzen, das keinen Schlüssel braucht.',
      aiProviderLabel: 'Anbieter',
      aiProviderOllama: 'Ollama (lokal, ohne Schlüssel)',
      aiProviderOpenai: 'OpenAI-kompatibel (OpenAI, DeepSeek, Groq …)',
      aiProviderAnthropic: 'Anthropic (Claude)',
      aiProviderGoogle: 'Google (Gemini)',
      aiBaseUrlLabel: 'API-Adresse',
      aiModelLabel: 'Modell',
      aiKeyLabel: 'API-Schlüssel',
      aiKeyHintDefault: 'Ein lokales Modell (z. B. Ollama) braucht keinen Schlüssel.',
      aiKeyHintLocal: 'Ein lokales Ollama braucht keinen Schlüssel — alles bleibt auf diesem Computer.',
      aiKeyHintStored: 'Der Schlüssel wird lokal gespeichert. Für Ollama oder einen anderen lokalen Server ist kein Schlüssel nötig.',
      aiKeyHintEnv: 'Der Schlüssel stammt aus einer Umgebungsvariable. Speichern hier überschreibt ihn nicht.',
      aiKeyPlaceholderStored: 'gespeicherter Schlüssel — leer lassen zum Behalten',
      aiKeyClear: 'Gespeicherten Schlüssel löschen',
      aiSetupSave: 'Speichern',
      aiSetupCancel: 'Abbrechen',
      aiOllamaChecking: 'Lokales Ollama wird geprüft …',
      aiOllamaRunning: 'Ollama läuft · installierte Modelle: {models}',
      aiOllamaNoModels: 'Ollama läuft, hat aber keine installierten Modelle. Führen Sie z. B. aus: ollama pull qwen3:latest',
      aiOllamaDown: 'Ollama läuft nicht. Starten Sie Ollama und öffnen Sie diese Einstellungen erneut.',
      starterIntro: 'Dies ist eine neue Seite. Klicken Sie den Text in der Vorschau an und ersetzen Sie ihn, oder öffnen Sie den Tab Code.',
      starterLink: 'Beispiel-Link',
      starterUntitled: 'Neue Seite'
    }
  };

  function updateLanguage() {
    localStorage.setItem('webedit.language', state.language);
    updateLanguageChromium();
    renderInspector();
    renderFileList();
    renderAiChat();
  }

  function updateStats() {
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    ui.statusStats.textContent = state.filePath
      ? `${state.ast ? state.ast.count : 0} ${t.statsElements} · ${formatBytes(byteLength(state.source))}`
      : '';
    ui.statusRoot.textContent = state.root || '';
    let text = t.statusText;
    let dot = 'idle';
    if (state.filePath) {
      if (state.dirty) {
        text = t.statusDirty;
        dot = 'dirty';
      } else if (state.savedAt) {
        text = String(t.statusSaved).replace('{time}', formatTime(state.savedAt));
        dot = 'saved';
      }
    }
    ui.statusText.textContent = text;
    ui.statusDot.dataset.state = dot;
  }

  /* ---------- inšpektor ---------- */

  function tr(key, fallback) {
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    return t[key] || TRANSLATIONS.sl[key] || fallback || key;
  }

  function tf(key, vars, fallback) {
    let text = tr(key, fallback);
    if (vars) {
      Object.entries(vars).forEach(([name, value]) => {
        text = text.split(`{${name}}`).join(String(value));
      });
    }
    return text;
  }

  const STYLE_GROUPS = [
    {
      titleKey: 'styleTypography',
      fields: [
        { prop: 'font-size', labelKey: 'styleFontSize', kind: 'text' },
        { prop: 'font-weight', labelKey: 'styleFontWeight', kind: 'select', options: ['300', '400', '500', '600', '700', '800'] },
        { prop: 'line-height', labelKey: 'styleLineHeight', kind: 'text' },
        { prop: 'letter-spacing', labelKey: 'styleLetterSpacing', kind: 'text' },
        { prop: 'text-align', labelKey: 'styleTextAlign', kind: 'select', options: ['left', 'center', 'right', 'justify'] },
        { prop: 'color', labelKey: 'styleColor', kind: 'color' }
      ]
    },
    {
      titleKey: 'styleBackgroundBorder',
      fields: [
        { prop: 'background-color', labelKey: 'styleBackgroundColor', kind: 'color' },
        { prop: 'border', labelKey: 'styleBorder', kind: 'text' },
        { prop: 'border-radius', labelKey: 'styleBorderRadius', kind: 'text' },
        { prop: 'box-shadow', labelKey: 'styleBoxShadow', kind: 'text' }
      ]
    },
    {
      titleKey: 'styleLayout',
      fields: [
        { prop: 'display', labelKey: 'styleDisplay', kind: 'select', options: ['block', 'inline', 'inline-block', 'flex', 'grid', 'none'] },
        { prop: 'width', labelKey: 'styleWidth', kind: 'text' },
        { prop: 'max-width', labelKey: 'styleMaxWidth', kind: 'text' },
        { prop: 'padding', labelKey: 'stylePadding', kind: 'text' },
        { prop: 'margin', labelKey: 'styleMargin', kind: 'text' },
        { prop: 'gap', labelKey: 'styleGap', kind: 'text' }
      ]
    }
  ];

  function debounce(fn, wait) {
    let timer = 0;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  function shorten(text, max = 34) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
  }

  function tidyCss(value) {
    return String(value || '').replace(/-?\d*\.\d+/g, (num) => String(Math.round(Number(num))));
  }

  function breadcrumbHTML(node) {
    const chain = [];
    let current = node;
    while (current && current.type === 'element') {
      chain.push(current);
      current = current.parent;
    }
    chain.reverse();
    return chain.map((item, index) => {
      const sep = index > 0 ? '<span class="crumb-sep">›</span>' : '';
      const currentClass = item.id === node.id ? ' is-current' : '';
      return `${sep}<button class="crumb${currentClass}" data-select="${item.id}" title="${escapeAttr(elementLabel(item))}">${escapeHtml(elementLabel(item))}</button>`;
    }).join('');
  }

  function inspectorEmptyHTML() {
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    const stats = state.filePath ? `
      <div class="page-stats">
        <div class="stat-row"><span>${t.inspFile}</span><span title="${escapeAttr(state.filePath)}">${escapeHtml(state.filePath)}</span></div>
        <div class="stat-row"><span>${t.inspElements}</span><span>${state.ast ? state.ast.count : 0}</span></div>
        <div class="stat-row"><span>${t.inspSize}</span><span>${formatBytes(byteLength(state.source))}</span></div>
        <div class="stat-row"><span>${t.inspSaved}</span><span>${state.savedAt ? formatTime(state.savedAt) : t.inspNever}</span></div>
      </div>` : '';
    return `
      <div class="insp-empty">
        <h3>${state.filePath ? t.inspNoSelectionTitle : t.inspNoFileTitle}</h3>
        <p>${state.filePath ? t.inspNoSelectionDesc : t.inspNoFileDesc}</p>
        <ul class="tip-list">
          <li><kbd>${t.inspTipClick}</kbd><span>${t.inspTipClickDesc}</span></li>
          <li><kbd>${t.inspTipDouble}</kbd><span>${t.inspTipDoubleDesc}</span></li>
          <li><kbd>${t.inspTipEsc}</kbd><span>${t.inspTipEscDesc}</span></li>
        </ul>
        ${stats}
      </div>`;
  }

  function styleFieldHTML(node, el, field) {
    const styleStr = (node.attrs.find((attr) => attr.name === 'style') || {}).value || '';
    const inline = getDecl(styleStr, field.prop);
    const computed = el ? tidyCss(getComputedStyle(el).getPropertyValue(field.prop).trim()) : '';
    const label = tr(field.labelKey, field.label);
    const defaultValue = tr('inspDefault', 'privzeto');
    const placeholder = escapeAttr(shorten(computed || defaultValue));

    if (field.kind === 'color') {
      const hex = toHex(inline) || toHex(computed) || '#000000';
      return `<div class="field field-wide">
        <span>${label}</span>
        <div class="color-row">
          <input type="color" value="${escapeAttr(hex)}" data-style-color="${field.prop}" aria-label="${escapeAttr(label)}">
          <input type="text" value="${escapeAttr(inline)}" placeholder="${placeholder}" data-style-text="${field.prop}" aria-label="${escapeAttr(label)}">
        </div>
      </div>`;
    }

    if (field.kind === 'select') {
      const options = ['', ...field.options];
      if (inline && !options.includes(inline)) options.push(inline);
      const opts = options.map((option) => {
        const selected = option === inline ? ' selected' : '';
        const optionLabel = option === '' ? defaultValue : option;
        return `<option value="${escapeAttr(option)}"${selected}>${escapeHtml(optionLabel)}</option>`;
      }).join('');
      return `<label class="field">
        <span>${label}</span>
        <select data-style-select="${field.prop}">${opts}</select>
      </label>`;
    }

    return `<label class="field">
      <span>${label}</span>
      <input type="text" value="${escapeAttr(inline)}" placeholder="${placeholder}" data-style-text="${field.prop}">
    </label>`;
  }

  function selectedInspectorHTML(node) {
    const styleStr = (node.attrs.find((attr) => attr.name === 'style') || {}).value || '';
    const el = previewEl(node.id);
    const isVoid = VOID_ELEMENTS.has(node.tag);
    const canEditText = !isVoid && !NON_EDITABLE.has(node.tag);
    const inner = state.source.slice(node.contentStart, node.contentEnd);
    const contentTitle = escapeHtml(tr('inspContentSection', 'Vsebina'));
    const textHTML = canEditText ? `
      <div class="insp-section">
        <h4>${contentTitle}</h4>
        <label class="field">
          <span>${escapeHtml(tr('inspContentLabel', 'Besedilo / notranji HTML'))}</span>
          <textarea id="inspContent" rows="4" spellcheck="false">${escapeHtml(inner)}</textarea>
        </label>
        <button class="mini-btn" id="inspApplyContent">${escapeHtml(tr('inspApplyContent', 'Uporabi vsebino'))}</button>
        <p class="hint-line">${escapeHtml(tr('inspInlineHint', 'Dvoklik na element v predogledu odpre neposredno urejanje. Ctrl+Enter v polju potrdi.'))}</p>
      </div>` : `
      <div class="insp-section">
        <h4>${contentTitle}</h4>
        <p class="hint-line">${escapeHtml(isVoid
          ? tr('inspNoText', 'Ta element ne vsebuje besedila.')
          : tr('inspNotEditable', 'Tega elementa ni mogoče urejati kot besedilo.'))}</p>
      </div>`;

    const attrNameLabel = escapeAttr(tr('inspAttrName', 'Ime atributa'));
    const attrValueLabel = escapeAttr(tr('inspAttrValue', 'Vrednost atributa'));
    const noValueLabel = escapeAttr(tr('inspNoValue', 'brez vrednosti'));
    const removeAttrLabel = escapeAttr(tr('inspRemoveAttr', 'Odstrani atribut'));
    const attrsHTML = node.attrs.length
      ? node.attrs.map((attr) => `
        <div class="attr-row">
          <input class="attr-input" value="${escapeAttr(attr.name)}" data-attr-name="${escapeAttr(attr.name)}" aria-label="${attrNameLabel}">
          <input class="attr-input" value="${escapeAttr(attr.value)}" data-attr-value="${escapeAttr(attr.name)}" placeholder="${attr.hasValue ? '' : noValueLabel}" aria-label="${attrValueLabel}">
          <button class="attr-del" data-attr-del="${escapeAttr(attr.name)}" title="${removeAttrLabel}" aria-label="${removeAttrLabel}">
            <svg><use href="#i-close"/></svg>
          </button>
        </div>`).join('')
      : `<p class="hint-line">${escapeHtml(tr('inspNoAttrs', 'Element nima atributov.'))}</p>`;

    return `
      <div class="breadcrumbs">${breadcrumbHTML(node)}</div>
      <div class="element-head">
        <span class="element-tag">${escapeHtml(node.tag)}</span>
        <span class="element-id">${escapeHtml(elementLabel(node) === node.tag ? tr('inspNoClass', 'brez id / class') : elementLabel(node))}</span>
      </div>
      <p class="element-note">${escapeHtml(tr('inspNote', 'Urejaj videz z inline stili. Spremembe se takoj prikažejo in zapišejo v HTML.'))}</p>
      ${textHTML}
      <div class="insp-section">
        <h4>${escapeHtml(tr('inspAppearance', 'Videz'))}</h4>
        ${STYLE_GROUPS.map((group) => `
          <p class="style-group-title">${escapeHtml(tr(group.titleKey, group.title))}</p>
          <div class="field-grid">${group.fields.map((field) => styleFieldHTML(node, el, field)).join('')}</div>
        `).join('')}
        ${styleStr ? `<p class="hint-line">${escapeHtml(tr('inspInlineStyle', 'Inline slog'))}: <code>${escapeHtml(shorten(styleStr, 90))}</code></p>` : ''}
      </div>
      <div class="insp-section">
        <h4>${escapeHtml(tr('inspAttributes', 'Atributi'))}</h4>
        <div class="attr-list">${attrsHTML}</div>
        <div class="attr-add">
          <input class="attr-input" id="newAttrName" placeholder="${escapeAttr(tr('inspAttrNameShort', 'ime'))}" aria-label="${escapeAttr(tr('inspNewAttrName', 'Nov atribut – ime'))}">
          <input class="attr-input" id="newAttrValue" placeholder="${escapeAttr(tr('inspAttrValueShort', 'vrednost'))}" aria-label="${escapeAttr(tr('inspNewAttrValue', 'Nov atribut – vrednost'))}">
          <button id="addAttr">${escapeHtml(tr('inspAdd', 'Dodaj'))}</button>
        </div>
      </div>
      <div class="insp-section">
        <h4>${escapeHtml(tr('inspActions', 'Dejanja'))}</h4>
        <div class="insp-actions">
          <button class="mini-btn" id="actDuplicate"><svg><use href="#i-copy"/></svg>${escapeHtml(tr('inspDuplicate', 'Podvoji'))}</button>
          <button class="mini-btn danger" id="actDelete"><svg><use href="#i-trash"/></svg>${escapeHtml(tr('inspDelete', 'Izbriši'))}</button>
          <button class="mini-btn" id="actUp"><svg><use href="#i-up"/></svg>${escapeHtml(tr('inspUp', 'Gor'))}</button>
          <button class="mini-btn" id="actDown"><svg><use href="#i-down"/></svg>${escapeHtml(tr('inspDown', 'Dol'))}</button>
          <button class="mini-btn" id="actParent"><svg><use href="#i-parent"/></svg>${escapeHtml(tr('inspParent', 'Nadrejeni'))}</button>
        </div>
      </div>`;
  }

  function renderInspector() {
    ui.btnDeselect.hidden = state.selectedId == null;
    const node = state.selectedId != null ? state.nodes[state.selectedId] : null;
    if (!state.filePath || !node) {
      ui.inspectorBody.innerHTML = inspectorEmptyHTML();
      return;
    }
    ui.inspectorBody.innerHTML = selectedInspectorHTML(node);
    wireInspector(node.id);
  }

  function wireInspector(nodeId) {
    const body = ui.inspectorBody;
    body.querySelectorAll('[data-select]').forEach((button) => {
      button.addEventListener('click', () => selectElement(Number(button.dataset.select), { scrollIntoView: true }));
    });

    body.querySelectorAll('[data-style-text]').forEach((input) => {
      input.addEventListener('change', () => applyInlineStyle(nodeId, input.dataset.styleText, input.value.trim()));
    });
    body.querySelectorAll('[data-style-select]').forEach((select) => {
      select.addEventListener('change', () => applyInlineStyle(nodeId, select.dataset.styleSelect, select.value));
    });
    body.querySelectorAll('[data-style-color]').forEach((input) => {
      const prop = input.dataset.styleColor;
      const text = body.querySelector(`[data-style-text="${prop}"]`);
      const apply = debounce(() => {
        if (text) text.value = input.value;
        applyInlineStyle(nodeId, prop, input.value);
      }, 160);
      input.addEventListener('input', apply);
    });

    body.querySelectorAll('[data-attr-value]').forEach((input) => {
      const name = input.dataset.attrValue;
      input.addEventListener('change', () => {
        patchAttrValue(nodeId, name, input.value, { render: true });
      });
    });
    body.querySelectorAll('[data-attr-name]').forEach((input) => {
      const oldName = input.dataset.attrName;
      input.addEventListener('change', () => renameAttr(nodeId, oldName, input.value));
    });
    body.querySelectorAll('[data-attr-del]').forEach((button) => {
      button.addEventListener('click', () => {
        patchAttrValue(nodeId, button.dataset.attrDel, null, { render: true, refreshInspector: true });
        applySelectionToPreview();
      });
    });

    const addAttr = $('#addAttr');
    if (addAttr) {
      addAttr.addEventListener('click', () => {
        const name = $('#newAttrName').value.trim();
        const value = $('#newAttrValue').value;
        if (!name) {
          toast(tr('toastAttrName', 'Vnesi ime atributa.'), 'error');
          return;
        }
        patchAttrValue(nodeId, name.toLowerCase(), value, { render: true, refreshInspector: true });
        applySelectionToPreview();
      });
    }

    const applyContent = $('#inspApplyContent');
    const content = $('#inspContent');
    if (applyContent && content) {
      applyContent.addEventListener('click', () => applyInnerHTML(nodeId, content.value));
      content.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          applyInnerHTML(nodeId, content.value);
        }
      });
    }

    const bind = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };
    bind('actDuplicate', duplicateSelected);
    bind('actDelete', deleteSelected);
    bind('actUp', () => moveSelected(-1));
    bind('actDown', () => moveSelected(1));
    bind('actParent', () => {
      const node = state.nodes[nodeId];
      if (node && node.parent && node.parent.type === 'element') {
        selectElement(node.parent.id, { scrollIntoView: true });
      }
    });
  }

  /* ---------- urejevalnik kode ---------- */

  let lastChromeSource = null;
  let highlightFrame = 0;

  function updateCodeFromState() {
    if (document.activeElement !== ui.codeEditor) {
      ui.codeEditor.value = state.source;
    }
    lastChromeSource = null;
    renderCodeChrome();
  }

  function syncCodeScroll() {
    ui.highlight.scrollTop = ui.codeEditor.scrollTop;
    ui.highlight.scrollLeft = ui.codeEditor.scrollLeft;
    ui.lineNumbers.scrollTop = ui.codeEditor.scrollTop;
  }

  function renderCodeChrome() {
    if (lastChromeSource === state.source) {
      syncCodeScroll();
      return;
    }
    lastChromeSource = state.source;
    const src = state.source || '';
    ui.highlight.innerHTML = `${highlightHTML(src)}\n`;
    const lineCount = src ? src.split('\n').length : 1;
    let numbers = '';
    for (let i = 1; i <= lineCount; i += 1) numbers += `${i}\n`;
    ui.lineNumbers.textContent = numbers;
    syncCodeScroll();
  }

  function scheduleHighlight() {
    if (highlightFrame) return;
    highlightFrame = requestAnimationFrame(() => {
      highlightFrame = 0;
      renderCodeChrome();
    });
  }

  function highlightTag(tagText) {
    if (tagText.startsWith('<!')) {
      return `<span class="tok-comment">${escapeHtml(tagText)}</span>`;
    }
    const closing = tagText.startsWith('</');
    let out = `<span class="tok-punct">${closing ? '&lt;/' : '&lt;'}</span>`;
    let rest = tagText.slice(closing ? 2 : 1);
    const nameMatch = /^[a-zA-Z][^\s/>]*/.exec(rest);
    if (!nameMatch) return escapeHtml(tagText);
    out += `<span class="tok-tag">${escapeHtml(nameMatch[0])}</span>`;
    rest = rest.slice(nameMatch[0].length);
    let expectValue = false;

    while (rest.length) {
      let match;
      if ((match = /^\s+/.exec(rest))) {
        out += escapeHtml(match[0]);
        rest = rest.slice(match[0].length);
        continue;
      }
      if ((match = /^\/?>/.exec(rest))) {
        out += `<span class="tok-punct">${escapeHtml(match[0])}</span>`;
        rest = rest.slice(match[0].length);
        continue;
      }
      if (expectValue) {
        match = /^("[^"]*"?|'[^']*'?|[^\s>]+)/.exec(rest);
        if (match) {
          out += `<span class="tok-value">${escapeHtml(match[0])}</span>`;
          rest = rest.slice(match[0].length);
          expectValue = false;
          continue;
        }
        expectValue = false;
      }
      if ((match = /^=\s*/.exec(rest))) {
        out += `<span class="tok-punct">${escapeHtml(match[0])}</span>`;
        rest = rest.slice(match[0].length);
        expectValue = true;
        continue;
      }
      if ((match = /^[^\s=/>]+/.exec(rest))) {
        out += `<span class="tok-attr">${escapeHtml(match[0])}</span>`;
        rest = rest.slice(match[0].length);
        continue;
      }
      out += escapeHtml(rest[0]);
      rest = rest.slice(1);
    }
    return out;
  }

  function highlightHTML(src) {
    if (src.length > 400000) return escapeHtml(src);
    let out = '';
    let i = 0;
    while (i < src.length) {
      const lt = src.indexOf('<', i);
      if (lt === -1) {
        out += escapeHtml(src.slice(i));
        break;
      }
      out += escapeHtml(src.slice(i, lt));
      if (src.startsWith('<!--', lt)) {
        const end = src.indexOf('-->', lt + 4);
        const stop = end === -1 ? src.length : end + 3;
        out += `<span class="tok-comment">${escapeHtml(src.slice(lt, stop))}</span>`;
        i = stop;
        continue;
      }
      if (src.startsWith('<![CDATA[', lt)) {
        const end = src.indexOf(']]>', lt + 9);
        const stop = end === -1 ? src.length : end + 3;
        out += `<span class="tok-comment">${escapeHtml(src.slice(lt, stop))}</span>`;
        i = stop;
        continue;
      }
      const prefix = /^<\/?[a-zA-Z]/.test(src.slice(lt, lt + 3)) || src.startsWith('<!', lt);
      if (!prefix) {
        out += '<span class="tok-punct">&lt;</span>';
        i = lt + 1;
        continue;
      }
      let j = lt + 1;
      let quote = null;
      while (j < src.length) {
        const ch = src[j];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === '>') {
          break;
        }
        j += 1;
      }
      if (j >= src.length) {
        out += escapeHtml(src.slice(lt));
        break;
      }
      out += highlightTag(src.slice(lt, j + 1));
      i = j + 1;
    }
    return out;
  }

  function bindCodeEditor() {
    ui.codeEditor.addEventListener('input', () => {
      state.source = ui.codeEditor.value;
      state.dirty = state.source !== state.savedSource;
      state.history.length = 0;
      state.future.length = 0;
      reparse();
      if (state.selectedId != null && !state.nodes[state.selectedId]) state.selectedId = null;
      state.editingId = null;
      updateChrome();
      updateStats();
      scheduleHighlight();
      clearTimeout(ui.codeEditor._previewTimer);
      ui.codeEditor._previewTimer = setTimeout(() => {
        if (!state.filePath) return;
        renderPreview();
        if (!ui.inspector.contains(document.activeElement)) renderInspector();
      }, 320);
    });

    ui.codeEditor.addEventListener('scroll', syncCodeScroll);

    ui.codeEditor.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveFile();
        return;
      }
      if (event.key === 'Tab') {
        event.preventDefault();
        insertIntoEditor('  ', event.shiftKey);
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey) {
        const before = ui.codeEditor.value.slice(0, ui.codeEditor.selectionStart);
        const line = before.slice(before.lastIndexOf('\n') + 1);
        const indent = /^\s*/.exec(line)[0];
        const trimmed = line.trimEnd();
        const extra = /<[a-zA-Z][^>]*>$/.test(trimmed) && !/\/>$/.test(trimmed) ? '  ' : '';
        if (indent || extra) {
          event.preventDefault();
          insertIntoEditor(`\n${indent}${extra}`);
        }
      }
    });
  }

  function insertIntoEditor(text, outdent = false) {
    const editor = ui.codeEditor;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (outdent) {
      const lineStart = editor.value.lastIndexOf('\n', start - 1) + 1;
      const line = editor.value.slice(lineStart, end);
      const removed = line.replace(/^( {1,2}|\t)/, '');
      editor.setSelectionRange(lineStart, end);
      document.execCommand('insertText', false, removed);
      return;
    }
    if (start !== end) {
      const selected = editor.value.slice(start, end);
      document.execCommand('insertText', false, selected.replace(/\n/g, `\n${text}`));
      return;
    }
    document.execCommand('insertText', false, text);
  }

  /* ---------- modalna okna ---------- */

  let modalState = null;

  function openModal(options = {}) {
    return new Promise((resolve) => {
      modalState = { resolve, hasInput: Boolean(options.label) };
      ui.modalTitle.textContent = options.title || '';
      ui.modalText.textContent = options.text || '';
      ui.modalText.hidden = !options.text;
      ui.modalFieldWrap.hidden = !options.label;
      ui.modalLabel.textContent = options.label || '';
      ui.modalInput.value = options.label ? (options.value || '') : '';
      ui.modalOk.textContent = options.okText || tr('modalOk', 'Potrdi');
      ui.modalCancel.textContent = options.cancelText || tr('modalCancel', 'Prekliči');
      ui.modalBackdrop.hidden = false;
      requestAnimationFrame(() => {
        if (options.label) {
          ui.modalInput.focus();
          ui.modalInput.select();
        } else {
          ui.modalOk.focus();
        }
      });
    });
  }

  function settleModal(result) {
    if (!modalState) return;
    const resolver = modalState.resolve;
    modalState = null;
    ui.modalBackdrop.hidden = true;
    resolver(result);
  }

  function modalConfirmValue() {
    if (!modalState) return;
    if (modalState.hasInput) {
      const value = ui.modalInput.value.trim();
      settleModal(value || null);
    } else {
      settleModal(true);
    }
  }

  function modalCancelValue() {
    if (!modalState) return;
    settleModal(modalState.hasInput ? null : false);
  }

  function confirmDiscard() {
    if (!state.dirty) return Promise.resolve(true);
    return openModal({
      title: tr('discardTitle', 'Neshranjene spremembe'),
      text: tf('discardText', { file: state.filePath ? fileNameOf(state.filePath) : '' }, `Spremembe v datoteki ${state.filePath ? fileNameOf(state.filePath) : ''} še niso shranjene. Ali jih želiš zavreči?`),
      okText: tr('discardOk', 'Zavrzi'),
      cancelText: tr('discardStay', 'Ostani')
    });
  }

  function writeModalUI() {
    ui.modalOk.addEventListener('click', modalConfirmValue);
    ui.modalCancel.addEventListener('click', modalCancelValue);
    ui.modalInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        modalConfirmValue();
      }
    });
    ui.modalBackdrop.addEventListener('click', (event) => {
      if (event.target === ui.modalBackdrop) modalCancelValue();
    });
  }

  /* ---------- AI pomočnik ---------- */

  function aiIntroHTML() {
    return `
      <div class="ai-intro">
        <div class="ai-intro-head">
          <svg><use href="#i-ai"/></svg>
          <span>${escapeHtml(tr('aiIntroTitle', 'AI asistent'))}</span>
        </div>
        <p>${escapeHtml(tr('aiIntroText', 'Pomaga pri besedilu, videzu in strukturi strani. Predlagano spremembo uporabiš z enim klikom, razveljaviš pa jo lahko kadarkoli.'))}</p>
        <div class="ai-chips">
          <button class="ai-chip" data-ai-prompt="${escapeAttr(tr('aiChip1Prompt', 'Naredi naslov bolj udaren in preveri, da je tipografija berljiva.'))}">${escapeHtml(tr('aiChip1Label', 'Naredi naslov udaren'))}</button>
          <button class="ai-chip" data-ai-prompt="${escapeAttr(tr('aiChip2Prompt', 'Predlagaj toplejšo in bolj usklajeno barvno paleto ter poskrbi za dober kontrast.'))}">${escapeHtml(tr('aiChip2Label', 'Uskladi barve'))}</button>
          <button class="ai-chip" data-ai-prompt="${escapeAttr(tr('aiChip3Prompt', 'Dodaj razdelek s pogostimi vprašanji in odgovori, prilagojen vsebini strani.'))}">${escapeHtml(tr('aiChip3Label', 'Dodaj pogosta vprašanja'))}</button>
          <button class="ai-chip" data-ai-prompt="${escapeAttr(tr('aiChip4Prompt', 'Skrajšaj predolga besedila, da bodo bolj jedrnata, in ohrani pomen.'))}">${escapeHtml(tr('aiChip4Label', 'Skrajšaj besedila'))}</button>
        </div>
      </div>`;
  }

  function aiProse(content) {
    return String(content || '')
      .replace(/```[a-zA-Z0-9-]*\s*\n?[\s\S]*?```/g, '')
      .replace(/```[\s\S]*$/, '')
      .trim();
  }

  function extractAiSuggestion(content) {
    const re = /```[a-zA-Z0-9-]*\s*\n?([\s\S]*?)```/g;
    let match;
    let last = '';
    while ((match = re.exec(String(content || '')))) {
      const code = match[1].trim();
      if (code) last = code;
    }
    return last;
  }

  function suggestionCardHTML(message, index) {
    const target = message.scope === 'element'
      ? (message.target || tr('aiTargetElement', 'izbrani element'))
      : tr('aiTargetPage', 'celotna stran');
    const applied = message.applied;
    const dismissed = message.dismissed;
    if (dismissed) {
      return `
      <div class="ai-suggest is-applied">
        <div class="ai-suggest-head">
          <svg><use href="#i-close"/></svg>
          <span>${escapeHtml(tr('aiSuggestDismissed', 'Predlog zavržen'))} · ${escapeHtml(target)}</span>
        </div>
      </div>`;
    }
    return `
      <div class="ai-suggest${applied ? ' is-applied' : ''}">
        <div class="ai-suggest-head">
          <svg><use href="${applied ? '#i-check' : '#i-ai'}"/></svg>
          <span>${escapeHtml(applied ? tr('aiSuggestApplied', 'Sprememba uporabljena') : tr('aiSuggestTitle', 'Predlog spremembe'))} · ${escapeHtml(target)}</span>
        </div>
        <div class="ai-suggest-actions">
          <button class="btn primary small" data-ai-apply="${index}"${applied ? ' disabled' : ''}>${escapeHtml(applied ? tr('aiApplied', 'Uporabljeno') : tr('aiApply', 'Uporabi'))}</button>
          <button class="btn ghost small" data-ai-show="${index}">${escapeHtml(tr('aiShowCode', 'Koda'))}</button>
          ${applied ? '' : `<button class="ai-link ai-suggest-dismiss" data-ai-dismiss="${index}">${escapeHtml(tr('aiDismiss', 'Zavrni'))}</button>`}
        </div>
        <pre class="ai-suggest-code" data-ai-code="${index}" hidden>${escapeHtml(message.suggestion)}</pre>
      </div>`;
  }

  function renderAiChat() {
    if (!ui.aiChat) return;
    const html = [];
    if (!ai.messages.length) html.push(aiIntroHTML());
    ai.messages.forEach((message, index) => {
      if (message.role === 'user') {
        html.push(`<div class="ai-msg user"><div class="ai-bubble">${escapeHtml(message.content)}</div></div>`);
        return;
      }
      const prose = aiProse(message.content);
      const streaming = message.status === 'streaming';
      const answer = prose || (streaming ? '' : (message.suggestion ? tr('aiPrepared', 'Pripravil sem predlog spremembe — poglej spodaj.') : ''));
      html.push(`<div class="ai-msg assistant${streaming ? ' streaming' : ''}">
        <div class="ai-bubble">${answer ? escapeHtml(answer) : '<span class="ai-typing"><i></i><i></i><i></i></span>'}</div>
        ${message.status === 'error' && message.error ? `<div class="ai-error">${escapeHtml(message.error)}</div>` : ''}
        ${!streaming && message.suggestion ? suggestionCardHTML(message, index) : ''}
      </div>`);
    });
    ui.aiChat.innerHTML = html.join('');
    scrollAiChat();
  }

  function scrollAiChat() {
    ui.aiChat.scrollTop = ui.aiChat.scrollHeight;
  }

  function aiNeedsKey(config) {
    if (!config) return true;
    if (config.provider === 'ollama') return false;
    if (config.provider === 'anthropic' || config.provider === 'google') return !config.hasKey;
    if (/api\.openai\.com/i.test(config.baseUrl || '')) return !config.hasKey;
    return false;
  }

  function updateAiWarn() {
    if (!ui.aiWarn) return;
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    const config = ai.config;
    const ollamaDown = config && config.provider === 'ollama' && ai.ollamaDown;
    const needs = aiNeedsKey(config) || ollamaDown;
    ui.aiWarn.hidden = !needs;
    if (!needs) return;
    const warnTitle = $('#aiWarn .ai-warn-text strong');
    if (!config) {
      if (warnTitle) warnTitle.textContent = t.aiWarnTitle;
      ui.aiWarnText.textContent = t.aiWarnNoConfig;
      ui.btnAiSetup.hidden = true;
      return;
    }
    ui.btnAiSetup.hidden = false;
    if (ollamaDown) {
      if (warnTitle) warnTitle.textContent = t.aiWarnTitleOllama;
      ui.aiWarnText.textContent = t.aiWarnOllama;
      return;
    }
    if (!config.hasKey) {
      if (warnTitle) warnTitle.textContent = t.aiWarnTitleKey;
      ui.aiWarnText.textContent = config.provider === 'anthropic'
        ? t.aiWarnAnthropic
        : config.provider === 'google'
          ? t.aiWarnGoogle
          : t.aiWarnOpenai;
    }
  }

  function updateAiChrome() {
    if (!ui.aiInput) return;
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    const hasFile = Boolean(state.filePath);
    ui.aiInput.disabled = !hasFile || ai.busy;
    ui.btnAiSend.disabled = !hasFile || ai.busy || !ui.aiInput.value.trim();
    ui.btnAiStop.hidden = !ai.busy;
    ui.aiScope.disabled = !hasFile;
    ui.btnAiSettings.hidden = state.panel !== 'ai';
    ui.btnDeselect.hidden = state.panel === 'ai' || state.selectedId == null;
    ui.aiInput.placeholder = hasFile ? t.aiInputPlaceholder : t.aiNoFile;
  }

  function updateAiContext() {
    if (!ui.aiScope) return;
    const hasSelection = state.selectedId != null;
    const elementOption = ui.aiScope.querySelector('option[value="element"]');
    if (elementOption) elementOption.disabled = !hasSelection;
    if (!hasSelection || ai.scope === 'page') {
      ui.aiScope.value = 'page';
    } else {
      ui.aiScope.value = 'element';
    }
    updateAiChrome();
  }

  function getAiScope() {
    return ui.aiScope.value === 'element' && state.selectedId != null ? 'element' : 'page';
  }

  function setPanel(panel) {
    state.panel = panel === 'ai' ? 'ai' : 'element';
    const isAi = state.panel === 'ai';
    ui.tabElement.classList.toggle('is-active', !isAi);
    ui.tabAi.classList.toggle('is-active', isAi);
    ui.tabElement.setAttribute('aria-selected', String(!isAi));
    ui.tabAi.setAttribute('aria-selected', String(isAi));
    ui.inspectorBody.hidden = isAi;
    ui.aiPanel.hidden = !isAi;
    ui.btnDeselect.hidden = isAi || state.selectedId == null;
    ui.btnAiSettings.hidden = !isAi;
    const workspace = $('.workspace');
    if (workspace) workspace.classList.toggle('ai-open', isAi);
    updateAiContext();
    updateAiChrome();
    if (isAi) {
      updateAiWarn();
      renderAiChat();
      setTimeout(() => {
        if (state.filePath) ui.aiInput.focus();
        scrollAiChat();
      }, 60);
    }
  }

  function resetAiChat() {
    if (ai.controller) ai.controller.abort();
    ai.controller = null;
    ai.busy = false;
    ai.messages = [];
    ai.scope = null;
    updateAiContext();
    renderAiChat();
  }

  async function loadAiConfig() {
    try {
      const data = await api('/api/ai/config');
      ai.config = data;
    } catch {
      ai.config = null;
    }
    ai.ollamaDown = false;
    if (ai.config && ai.config.provider === 'ollama') {
      const info = await probeOllama();
      ai.ollamaDown = !info.running;
    }
    updateAiWarn();
    return ai.config;
  }

  async function probeOllama() {
    try {
      return await api('/api/ai/ollama');
    } catch {
      return { running: false, models: [] };
    }
  }

  async function loadOllamaModels() {
    if (!ui.aiOllamaHint) return;
    ui.aiOllamaHint.hidden = false;
    ui.aiOllamaHint.textContent = tr('aiOllamaChecking', 'Preverjam lokalni Ollama …');
    const info = await probeOllama();
    if (info.running && info.models.length) {
      ui.aiModelList.innerHTML = info.models
        .map((name) => `<option value="${escapeHtml(name)}"></option>`)
        .join('');
      ui.aiOllamaHint.textContent = tf('aiOllamaRunning', { models: info.models.join(', ') }, `Ollama teče · nameščeni modeli: ${info.models.join(', ')}`);
    } else if (info.running) {
      ui.aiOllamaHint.textContent = tr('aiOllamaNoModels', 'Ollama teče, a nima nameščenih modelov. Zaženi na primer: ollama pull qwen3:latest');
    } else {
      ui.aiOllamaHint.textContent = tr('aiOllamaDown', 'Ollama ne teče. Zaženi Ollama, nato znova odpri te nastavitve.');
    }
  }

  function aiDefaults() {
    return (ai.config && ai.config.defaults) || AI_PRESET_FALLBACK;
  }

  function aiKeyHintText(provider) {
    if (provider === 'ollama') {
      return tr('aiKeyHintLocal', 'Za lokalni Ollama ključ ni potreben — vse ostane na tem računalniku.');
    }
    if (ai.config && ai.config.fromEnv) {
      return tr('aiKeyHintEnv', 'Ključ je prebran iz okoljske spremenljivke. Shranjevanje tukaj ga ne prepiše.');
    }
    return tr('aiKeyHintStored', 'Ključ se shrani lokalno. Za Ollama ali drug lokalni strežnik ključ ni potreben.');
  }

  function updateOllamaHint(provider) {
    if (!ui.aiOllamaHint) return;
    ui.aiKeyHint.textContent = aiKeyHintText(provider);
    if (provider === 'ollama') {
      ui.aiKey.disabled = true;
      ui.aiKey.value = '';
      loadOllamaModels();
    } else {
      ui.aiOllamaHint.hidden = true;
      ui.aiOllamaHint.textContent = '';
      ui.aiKey.disabled = false;
    }
  }

  function openAiSetup() {
    const config = ai.config || {};
    const provider = config.provider || 'ollama';
    const defaults = aiDefaults();
    const preset = defaults[provider] || AI_PRESET_FALLBACK[provider] || AI_PRESET_FALLBACK.ollama;
    ui.aiProvider.value = provider;
    ui.aiBaseUrl.value = config.baseUrl || preset.baseUrl;
    ui.aiModel.value = config.model || preset.model;
    ui.aiKey.value = '';
    ui.aiKey.placeholder = config.hasKey
      ? tr('aiKeyPlaceholderStored', 'shranjen ključ — pusti prazno za ohranitev')
      : 'sk-…';
    updateOllamaHint(provider);
    ui.aiSetup.hidden = false;
    setTimeout(() => ui.aiProvider.focus(), 40);
  }

  function closeAiSetup() {
    ui.aiSetup.hidden = true;
  }

  async function saveAiSetup() {
    const payload = {
      provider: ui.aiProvider.value,
      baseUrl: ui.aiBaseUrl.value.trim(),
      model: ui.aiModel.value.trim()
    };
    const key = ui.aiKey.value.trim();
    if (key) payload.apiKey = key;
    ui.aiSetupSave.disabled = true;
    try {
      ai.config = await api('/api/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      ai.ollamaDown = false;
      if (ai.config.provider === 'ollama') {
        const info = await probeOllama();
        ai.ollamaDown = !info.running;
      }
      updateAiWarn();
      closeAiSetup();
      toast(tr('toastAiSaved', 'Nastavitve AI shranjene.'), 'success');
    } catch (error) {
      ui.aiKeyHint.textContent = tf('saveFailed', { message: error.message }, `Shranjevanje ni uspelo: ${error.message}`);
    } finally {
      ui.aiSetupSave.disabled = false;
    }
  }

  async function clearAiKey() {
    const payload = {
      provider: ui.aiProvider.value,
      baseUrl: ui.aiBaseUrl.value.trim(),
      model: ui.aiModel.value.trim(),
      apiKey: ''
    };
    try {
      ai.config = await api('/api/ai/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      ui.aiKey.value = '';
      ui.aiKey.placeholder = 'sk-…';
      updateAiWarn();
      toast(tr('toastAiKeyCleared', 'Shranjeni ključ je odstranjen.'), 'info');
    } catch (error) {
      toast(tf('toastAiKeyClearFail', { message: error.message }, `Ključa ni bilo mogoče odstraniti: ${error.message}`), 'error');
    }
  }

  function updateStreamingBubble(message) {
    const bubble = ui.aiChat.querySelector('.ai-msg.streaming .ai-bubble');
    if (!bubble) return;
    const prose = aiProse(message.content);
    bubble.textContent = prose || '…';
    scrollAiChat();
  }

  async function readAiStream(response, message) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updateStreamingBubble(message);
      });
    };
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const chunk = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          let event;
          try {
            event = JSON.parse(payload);
          } catch {
            continue;
          }
          if (event.type === 'delta' && typeof event.text === 'string') {
            message.content += event.text;
            schedule();
          } else if (event.type === 'error') {
            message.status = 'error';
            message.error = event.message || tr('aiErrorGeneric', 'Ponudnik je javil napako.');
          }
        }
      }
    }
    if (frame) cancelAnimationFrame(frame);
    updateStreamingBubble(message);
  }

  async function sendAiMessage() {
    if (ai.busy) return;
    const text = ui.aiInput.value.trim();
    if (!text) return;
    if (!state.filePath) {
      toast(tr('toastNeedFile', 'Najprej odpri datoteko.'), 'info');
      return;
    }
    if (!ai.config) await loadAiConfig();
    const scope = getAiScope();
    const node = scope === 'element' && state.selectedId != null ? state.nodes[state.selectedId] : null;
    if (scope === 'element' && !node) {
      toast(tr('toastNeedSelection', 'Izberi element ali preklopi na celotno stran.'), 'info');
      return;
    }
    const selection = node
      ? { label: elementLabel(node), html: state.source.slice(node.start, node.end) }
      : null;
    const history = ai.messages
      .filter((message) => message.content && message.status !== 'error')
      .slice(-12)
      .map((message) => ({ role: message.role, content: message.content }));
    history.push({ role: 'user', content: text });

    const reply = {
      role: 'assistant',
      content: '',
      status: 'streaming',
      scope,
      target: node ? elementLabel(node) : tr('aiTargetPage', 'celotna stran'),
      nodeId: node ? node.id : null,
      suggestion: '',
      applied: false,
      error: ''
    };
    ai.messages.push({ role: 'user', content: text, status: 'done' });
    ai.messages.push(reply);
    ui.aiInput.value = '';
    ai.busy = true;
    ai.controller = new AbortController();
    updateAiChrome();
    renderAiChat();

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ai.controller.signal,
        body: JSON.stringify({
          messages: history,
          mode: scope,
          file: state.filePath,
          source: state.source,
          selection,
          language: state.language
        })
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || tf('apiError', { status: response.status }, `Napaka ${response.status}`));
      }
      await readAiStream(response, reply);
      if (reply.status === 'streaming') reply.status = 'done';
      if (reply.status === 'done') {
        const suggestion = extractAiSuggestion(reply.content);
        if (suggestion) reply.suggestion = suggestion;
        else if (/```/.test(reply.content)) reply.error = tr('aiParseFail', 'Predloga ni bilo mogoče prebrati kot HTML.');
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        reply.status = 'done';
        if (!reply.content) reply.error = tr('aiAborted', 'Prekinjeno.');
        const suggestion = extractAiSuggestion(reply.content);
        if (suggestion) reply.suggestion = suggestion;
      } else {
        reply.status = 'error';
        reply.error = tf('aiUnreachable', { message: error.message }, `AI ni dosegljiv: ${error.message}`);
      }
    } finally {
      ai.busy = false;
      ai.controller = null;
      updateAiChrome();
      renderAiChat();
    }
  }

  function applyAiSuggestion(index) {
    const message = ai.messages[index];
    if (!message || !message.suggestion) return;
    if (message.applied) return;
    const html = message.suggestion.trim();
    if (!/<[a-zA-Z!]/i.test(html)) {
      toast(tr('toastSuggestionHtml', 'Predlog ni videti kot HTML.'), 'error');
      return;
    }
    if (message.scope === 'element') {
      const node = message.nodeId != null ? state.nodes[message.nodeId] : null;
      if (!node) {
        toast(tr('toastElementGone', 'Izbranega elementa ni več na strani. Izberi ga znova.'), 'error');
        return;
      }
      pushHistory();
      commitSource(
        state.source.slice(0, node.start) + html + state.source.slice(node.end),
        { selectAtStart: node.start }
      );
    } else {
      pushHistory();
      commitSource(html, { selectId: null });
    }
    message.applied = true;
    renderAiChat();
    toast(tr('toastSuggestionApplied', 'Predlog uporabljen · Ctrl+Z razveljavi'), 'success');
  }

  function bindAi() {
    ui.tabElement.addEventListener('click', () => setPanel('element'));
    ui.tabAi.addEventListener('click', () => setPanel('ai'));
    ui.btnAiSettings.addEventListener('click', openAiSetup);
    ui.btnAiSetup.addEventListener('click', openAiSetup);
    ui.aiScope.addEventListener('change', () => {
      ai.scope = ui.aiScope.value;
      updateAiChrome();
    });
    ui.btnAiClear.addEventListener('click', resetAiChat);
    ui.btnAiStop.addEventListener('click', () => {
      if (ai.controller) ai.controller.abort();
    });
    ui.btnAiSend.addEventListener('click', sendAiMessage);
    ui.aiInput.addEventListener('input', updateAiChrome);
    ui.aiInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendAiMessage();
      }
    });
    ui.aiChat.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-ai-prompt]');
      if (chip) {
        ui.aiInput.value = chip.dataset.aiPrompt;
        ui.aiInput.focus();
        updateAiChrome();
        return;
      }
      const apply = event.target.closest('[data-ai-apply]');
      if (apply) {
        applyAiSuggestion(Number(apply.dataset.aiApply));
        return;
      }
      const dismiss = event.target.closest('[data-ai-dismiss]');
      if (dismiss) {
        const message = ai.messages[Number(dismiss.dataset.aiDismiss)];
        if (message) message.dismissed = true;
        renderAiChat();
        return;
      }
      const show = event.target.closest('[data-ai-show]');
      if (show) {
        const code = ui.aiChat.querySelector(`[data-ai-code="${show.dataset.aiShow}"]`);
        if (code) {
          code.hidden = !code.hidden;
          show.textContent = code.hidden ? tr('aiShowCode', 'Koda') : tr('aiHideCode', 'Skrij kodo');
        }
      }
    });

    ui.aiProvider.addEventListener('change', () => {
      const provider = ui.aiProvider.value;
      const defaults = aiDefaults();
      const preset = defaults[provider] || AI_PRESET_FALLBACK[provider];
      if (!preset) return;
      const known = Object.values(defaults).flatMap((item) => [item.baseUrl, item.model]);
      const base = ui.aiBaseUrl.value.trim();
      const model = ui.aiModel.value.trim();
      if (!base || known.includes(base)) ui.aiBaseUrl.value = preset.baseUrl;
      if (!model || known.includes(model)) ui.aiModel.value = preset.model;
      ui.aiKey.value = '';
      ui.aiKey.placeholder = ai.config && provider === ai.config.provider && ai.config.hasKey
        ? tr('aiKeyPlaceholderStored', 'shranjen ključ — pusti prazno za ohranitev')
        : 'sk-…';
      updateOllamaHint(provider);
    });
    ui.aiSetupSave.addEventListener('click', saveAiSetup);
    ui.aiSetupCancel.addEventListener('click', closeAiSetup);
    ui.btnAiKeyClear.addEventListener('click', clearAiKey);
    ui.aiSetup.addEventListener('click', (event) => {
      if (event.target === ui.aiSetup) closeAiSetup();
    });
    ui.aiProvider.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeAiSetup();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !ui.aiSetup.hidden) closeAiSetup();
    });
  }

  /* ---------- shranjevanje ---------- */

  async function saveFile() {
    if (!state.filePath) return;
    const content = state.newline === '\r\n'
      ? state.source.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n')
      : state.source;
    ui.btnSave.disabled = true;
    try {
      await api(`/api/file?path=${encodeURIComponent(state.filePath)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content })
      });
      state.savedSource = state.source;
      state.dirty = false;
      state.savedAt = Date.now();
      localStorage.setItem('webedit.lastFile', state.filePath);
      updateChrome();
      updateStats();
      toast(tr('toastSaved', 'Shranjeno · prejšnja različica je v .bak'), 'success');
    } catch (error) {
      toast(tf('saveFailed', { message: error.message }, `Shranjevanje ni uspelo: ${error.message}`), 'error');
      ui.statusDot.dataset.state = 'error';
    } finally {
      if (state.filePath) ui.btnSave.disabled = false;
    }
  }

  /* ---------- datoteke ---------- */

  function renderFileList() {
    const t = TRANSLATIONS[state.language] || TRANSLATIONS.sl;
    const query = ui.fileSearch.value.trim().toLowerCase();
    const files = state.files.filter((file) => !query || file.path.toLowerCase().includes(query));
    if (!state.files.length) {
      ui.fileList.innerHTML = `<div class="file-empty">${escapeHtml(t.filesEmpty)}</div>`;
      return;
    }
    if (!files.length) {
      ui.fileList.innerHTML = `<div class="file-empty">${escapeHtml(t.filesNoMatches)}</div>`;
      return;
    }
    ui.fileList.innerHTML = files.map((file) => `
      <button class="file-item${file.path === state.filePath ? ' is-active' : ''}" data-path="${escapeAttr(file.path)}" title="${escapeAttr(file.path)}" role="listitem">
        <svg><use href="#i-file"/></svg>
        <span class="file-item-text">
          <span class="file-item-name">${escapeHtml(file.name)}</span>
          ${file.dir ? `<span class="file-item-dir">${escapeHtml(file.dir)}</span>` : ''}
        </span>
      </button>`).join('');
    ui.fileList.querySelectorAll('.file-item').forEach((button) => {
      button.addEventListener('click', () => openFile(button.dataset.path));
    });
  }

  async function loadFiles() {
    try {
      const data = await api('/api/files');
      state.root = data.root;
      state.files = Array.isArray(data.files) ? data.files : [];
      ui.rootPath.textContent = state.root;
      ui.rootPath.title = state.root;
      renderFileList();
      updateChrome();
      updateStats();
    } catch (error) {
      toast(tf('toastFilesFail', { message: error.message }, `Seznama datotek ni mogoče naložiti: ${error.message}`), 'error');
    }
  }

  function clearOpenFile() {
    if (document.activeElement === ui.codeEditor) ui.codeEditor.blur();
    state.filePath = null;
    state.source = '';
    state.savedSource = '';
    state.dirty = false;
    state.selectedId = null;
    state.editingId = null;
    state.history.length = 0;
    state.future.length = 0;
    state.savedAt = null;
    state.previewScroll = 0;
    state.ast = parseHTML('');
    state.nodes = [];
    localStorage.removeItem('webedit.lastFile');
    ui.preview.srcdoc = '';
    updateCodeFromState();
    renderInspector();
    updateChrome();
    updateStats();
    resetAiChat();
  }

  async function openFile(path, options = {}) {
    if (!options.skipConfirm && !(await confirmDiscard())) return;
    try {
      const data = await api(`/api/file?path=${encodeURIComponent(path)}`);
      if (document.activeElement === ui.codeEditor) ui.codeEditor.blur();
      state.filePath = data.path;
      state.newline = data.content.includes('\r\n') ? '\r\n' : '\n';
      state.source = data.content.replace(/\r\n?/g, '\n');
      state.savedSource = state.source;
      state.dirty = false;
      state.savedAt = null;
      state.selectedId = null;
      state.editingId = null;
      state.history.length = 0;
      state.future.length = 0;
      state.previewScroll = 0;
      reparse();
      renderFileList();
      updateCodeFromState();
      renderPreview({ scroll: 0 });
      renderInspector();
      updateChrome();
      updateStats();
      localStorage.setItem('webedit.lastFile', state.filePath);
      resetAiChat();
    } catch (error) {
      toast(tf('toastOpenFail', { message: error.message }, `Datoteke ni bilo mogoče odpreti: ${error.message}`), 'error');
    }
  }

  function starterPage(path) {
    const rawTitle = fileNameOf(path).replace(/\.html?$/i, '').replace(/[-_]+/g, ' ');
    const title = rawTitle ? rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1) : tr('starterUntitled', 'Nova stran');
    return `<!doctype html>
<html lang="${state.language}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #f7f4ee; color: #23211c; }
    main { max-width: 720px; margin: 0 auto; padding: 90px 24px; }
    h1 { font-size: clamp(2rem, 5vw, 3.4rem); line-height: 1.05; margin: 0 0 18px; letter-spacing: -0.02em; }
    p { font-size: 1.05rem; line-height: 1.7; color: #5a564d; max-width: 52ch; }
    a { color: #1f6f4a; }
  </style>
</head>
<body>
  <main>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(tr('starterIntro', 'To je nova stran. Klikni besedilo v predogledu in ga zamenjaj ali odpri zavihek Koda.'))}</p>
    <p><a href="#">${escapeHtml(tr('starterLink', 'Primer povezave'))}</a></p>
  </main>
</body>
</html>
`;
  }

  async function createFile() {
    if (!(await confirmDiscard())) return;
    const raw = await openModal({
      title: tr('newFileTitle', 'Nova stran'),
      text: tr('newFileText', 'Ustvari novo HTML datoteko znotraj izbrane mape.'),
      label: tr('newFileLabel', 'Ime datoteke'),
      value: 'nova-stran.html',
      okText: tr('newFileOk', 'Ustvari')
    });
    if (!raw) return;
    let clean = raw.trim().replace(/^[/\\]+/, '');
    if (!/\.html?$/i.test(clean)) clean += '.html';
    try {
      await api(`/api/file?path=${encodeURIComponent(clean)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: starterPage(clean) })
      });
      await loadFiles();
      await openFile(clean, { skipConfirm: true });
      toast(tr('toastCreated', 'Stran je ustvarjena.'), 'success');
    } catch (error) {
      toast(tf('toastCreateFail', { message: error.message }, `Ustvarjanje ni uspelo: ${error.message}`), 'error');
    }
  }

  async function changeRoot() {
    if (!(await confirmDiscard())) return;
    const value = await openModal({
      title: tr('rootModalTitle', 'Zamenjaj mapo'),
      text: tr('rootModalText', 'Vnesi celotno pot do mape s svojimi spletnimi stranmi.'),
      label: tr('rootModalLabel', 'Pot do mape'),
      value: state.root,
      okText: tr('rootModalOk', 'Odpri mapo')
    });
    if (!value) return;
    try {
      const data = await api('/api/root', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ root: value })
      });
      state.root = data.root;
      localStorage.setItem('webedit.root', state.root);
      clearOpenFile();
      await loadFiles();
      if (state.files.length) {
        await openFile(state.files[0].path, { skipConfirm: true });
      }
      toast(tf('toastRootOpened', { path: state.root }, `Mapa odprta: ${state.root}`), 'success');
    } catch (error) {
      toast(tf('toastRootFail', { message: error.message }, `Mape ni mogoče odpreti: ${error.message}`), 'error');
    }
  }

  /* ---------- predogled: naprave in koda ---------- */

  function setDevice(device) {
    state.device = device;
    ui.frameWrap.dataset.device = device;
    $$('.device-switch button').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.device === device);
    });
    setTimeout(updateBadge, 70);
  }

  function setCodeOpen(open) {
    state.codeOpen = open;
    ui.codeDrawer.hidden = !open;
    if (open) renderCodeChrome();
    updateChrome();
    setTimeout(updateBadge, 80);
  }

  /* ---------- povezave vmesnika ---------- */

  function bindChrome() {
    ui.btnSave.addEventListener('click', saveFile);
    ui.btnUndo.addEventListener('click', undo);
    ui.btnRedo.addEventListener('click', redo);
    ui.btnCode.addEventListener('click', () => setCodeOpen(!state.codeOpen));
    ui.btnCloseCode.addEventListener('click', () => setCodeOpen(false));
    ui.btnNew.addEventListener('click', createFile);
    ui.btnEmptyNew.addEventListener('click', createFile);
    ui.btnEmptyFocus.addEventListener('click', () => ui.fileSearch.focus());
    ui.btnRoot.addEventListener('click', changeRoot);
    ui.fileSearch.addEventListener('input', renderFileList);
    ui.btnRefreshFiles.addEventListener('click', async () => {
      await loadFiles();
      toast(tr('toastRefreshed', 'Seznam osvežen.'));
    });
    ui.btnDeselect.addEventListener('click', () => selectElement(null));
    ui.btnReload.addEventListener('click', () => renderPreview({ scroll: 0 }));
    ui.btnOpenTab.addEventListener('click', () => {
      if (state.filePath) window.open(`/preview/${encodePath(state.filePath)}`, '_blank', 'noopener');
    });
    $$('.device-switch button').forEach((button) => {
      button.addEventListener('click', () => setDevice(button.dataset.device));
    });

    ui.languageSelect.addEventListener('change', () => {
      state.language = ui.languageSelect.value;
      updateLanguage();
    });

    ui.preview.addEventListener('load', () => {
      if (!state.filePath) return;
      attachPreview();
    });

    window.addEventListener('keydown', (event) => {
      if (modalState) {
        if (event.key === 'Escape') {
          event.preventDefault();
          modalCancelValue();
        }
        return;
      }
      const active = document.activeElement;
      const typing = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveFile();
        return;
      }
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
        return;
      }
      if (event.key === 'Escape') selectElement(null);
    });

    window.addEventListener('beforeunload', (event) => {
      if (state.dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(() => updateBadge()).observe(ui.frameWrap);
    } else {
      window.addEventListener('resize', updateBadge);
    }
  }

  async function init() {
    const savedLanguage = localStorage.getItem('webedit.language');
    if (savedLanguage && TRANSLATIONS[savedLanguage]) state.language = savedLanguage;
    if (ui.languageSelect) ui.languageSelect.value = state.language;
    readTokens();
    writeModalUI();
    bindChrome();
    bindCodeEditor();
    bindAi();
    renderAiChat();
    renderInspector();
    updateChrome();
    updateStats();
    updateLanguage();
    loadAiConfig();
    try {
      const info = await api('/api/info');
      state.root = info.root;
      const savedRoot = localStorage.getItem('webedit.root');
      if (savedRoot && savedRoot !== info.root) {
        try {
          const data = await api('/api/root', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ root: savedRoot })
          });
          state.root = data.root;
        } catch {
          localStorage.removeItem('webedit.root');
        }
      }
      await loadFiles();
      const last = localStorage.getItem('webedit.lastFile');
      if (last && state.files.some((file) => file.path === last)) {
        await openFile(last, { skipConfirm: true });
      } else if (state.files.length) {
        const starter = state.files.find((file) => file.path === 'primeri/demo.html') || state.files[0];
        await openFile(starter.path, { skipConfirm: true });
      } else {
        renderInspector();
        updateChrome();
        updateStats();
      }
    } catch (error) {
      toast(tf('toastServerDown', { message: error.message }, `Strežnik ni dosegljiv. Zaženi »node server.js« in osveži stran. (${error.message})`), 'error');
    }
  }

  init();
})();

