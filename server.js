// Webedit – lokalni strežnik za vizualni urejevalnik strani.
// Brez zunanjih odvisnosti. Zaženi: node server.js [--root MAPA] [--port 5173] [--open]

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(APP_DIR, 'public');

const VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

function cli(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  if (i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  return fallback;
}

const BASE_PORT = Number(cli('port', process.env.PORT || 5173));
let PORT = BASE_PORT;
let ROOT = path.resolve(cli('root', process.cwd()));
const OPEN = process.argv.includes('--open');

const SKIP_DIRS = new Set(['node_modules', '.git', '.hallmark', '.svn', '.hg', '$RECYCLE.BIN', 'System Volume Information']);
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8'
};

function mimeFor(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function resolveInside(rel) {
  const clean = String(rel || '').replace(/^[/\\]+/, '');
  const full = path.resolve(ROOT, clean);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) {
    const err = new Error('Pot je zunaj izbrane mape.');
    err.status = 403;
    throw err;
  }
  return full;
}

function relFromRoot(full) {
  return path.relative(ROOT, full).split(path.sep).join('/');
}

async function isFile(full) {
  try {
    const st = await fsp.stat(full);
    return st.isFile();
  } catch {
    return false;
  }
}

async function listHtmlFiles() {
  const out = [];
  async function walk(dir, rel, depth) {
    if (depth > 8 || out.length >= 1200) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, 'sl'));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (full === PUBLIC_DIR || full.startsWith(PUBLIC_DIR + path.sep)) continue;
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        await walk(full, relPath, depth + 1);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        try {
          const st = await fsp.stat(full);
          out.push({
            path: relPath,
            name: entry.name,
            dir: rel,
            size: st.size,
            mtime: st.mtimeMs
          });
        } catch {
          /* ignore */
        }
      }
    }
  }
  await walk(ROOT, '', 0);
  out.sort((a, b) => a.path.localeCompare(b.path, 'sl'));
  return out;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_FILE_BYTES) {
        reject(Object.assign(new Error('Vsebina je prevelika.'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/* ---------- AI pomočnik ---------- */

const AI_DEFAULTS = {
  ollama: {
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen3:latest',
    env: []
  },
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini',
    env: ['OPENAI_API_KEY']
  },
  anthropic: {
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    env: ['ANTHROPIC_API_KEY']
  },
  google: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    env: ['GEMINI_API_KEY', 'GOOGLE_API_KEY']
  }
};

const AI_CONFIG_FILE = path.join(APP_DIR, '.webedit-ai.json');
const AI_SOURCE_LIMIT = 80000;

function envAiKey(provider) {
  for (const name of AI_DEFAULTS[provider].env) {
    if (process.env[name]) return process.env[name];
  }
  return '';
}

async function readAiConfig() {
  let raw = {};
  try {
    raw = JSON.parse(await fsp.readFile(AI_CONFIG_FILE, 'utf8'));
  } catch {
    raw = {};
  }
  const provider = Object.prototype.hasOwnProperty.call(AI_DEFAULTS, raw.provider) ? raw.provider : 'openai';
  const def = AI_DEFAULTS[provider];
  const storedKey = typeof raw.apiKey === 'string' ? raw.apiKey.trim() : '';
  const key = storedKey || envAiKey(provider);
  return {
    provider,
    baseUrl: typeof raw.baseUrl === 'string' && raw.baseUrl.trim() ? raw.baseUrl.trim() : def.baseUrl,
    model: typeof raw.model === 'string' && raw.model.trim() ? raw.model.trim() : def.model,
    apiKey: key,
    storedKey: storedKey,
    fromEnv: !storedKey && Boolean(key)
  };
}

function publicAiConfig(cfg) {
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    hasKey: Boolean(cfg.apiKey),
    fromEnv: cfg.fromEnv,
    defaults: AI_DEFAULTS
  };
}

function trimBase(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

function providerRequest(cfg, system, messages) {
  const base = trimBase(cfg.baseUrl);
  if (cfg.provider === 'anthropic') {
    const root = base.replace(/\/v1$/, '');
    return {
      url: `${root}/v1/messages`,
      headers: {
        'content-type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: {
        model: cfg.model,
        max_tokens: 8000,
        system,
        stream: true,
        messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))
      }
    };
  }
  if (cfg.provider === 'google') {
    return {
      url: `${base}/models/${encodeURIComponent(cfg.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(cfg.apiKey)}`,
      headers: { 'content-type': 'application/json' },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }]
        })),
        generationConfig: { maxOutputTokens: 8000 }
      }
    };
  }
  if (cfg.provider === 'ollama') {
    const root = base.replace(/\/v1$/, '');
    return {
      url: `${root}/api/chat`,
      headers: { 'content-type': 'application/json' },
      body: {
        model: cfg.model,
        stream: true,
        messages: [{ role: 'system', content: system }, ...messages]
      }
    };
  }
  const headers = { 'content-type': 'application/json' };
  if (cfg.apiKey) headers.authorization = `Bearer ${cfg.apiKey}`;
  return {
    url: `${base}/chat/completions`,
    headers,
    body: {
      model: cfg.model,
      stream: true,
      messages: [{ role: 'system', content: system }, ...messages]
    }
  };
}

function extractDelta(provider, json) {
  if (provider === 'anthropic') {
    if (json.type === 'content_block_delta' && json.delta) return json.delta.text || '';
    return '';
  }
  if (provider === 'google') {
    const parts = json.candidates?.[0]?.content?.parts;
    if (!Array.isArray(parts)) return '';
    return parts.map((part) => part.text || '').join('');
  }
  if (provider === 'ollama') {
    // Ollama returns NDJSON: {"model":"...","message":{"role":"assistant","content":"..."},"done":false}
    const msg = json.message || json.choices?.[0]?.message;
    if (msg && typeof msg.content === 'string') return msg.content;
    return '';
  }
  const content = json.choices?.[0]?.delta?.content;
  return typeof content === 'string' ? content : '';
}

function providerErrorMessage(status, raw, provider) {
  let detail = '';
  try {
    const json = JSON.parse(raw);
    detail = json.error?.message || json.error?.status || json.message || '';
  } catch {
    detail = String(raw || '').slice(0, 300);
  }
  const hints = {
    401: 'Ključ ni veljaven ali nima dostopa.',
    403: 'Ponudnik je dostop zavrnil.',
    404: provider === 'ollama'
      ? 'Model ni nameščen v Ollamu. Zaženi `ollama pull <model>` in znova poskusi.'
      : 'Model ali naslov API ni najden.',
    429: 'Preveč zahtev — poskusi znova malo kasneje.',
    500: 'Ponudnik je javil napako na strežniku.',
    529: 'Ponudnik je preobremenjen — poskusi kasneje.'
  };
  const hint = hints[status] || `Ponudnik je vrnil napako (HTTP ${status}).`;
  return detail ? `${hint} ${detail}` : hint;
}

function ollamaOrigin(baseUrl) {
  try {
    return new URL(trimBase(baseUrl) || AI_DEFAULTS.ollama.baseUrl).origin;
  } catch {
    return 'http://127.0.0.1:11434';
  }
}

async function probeOllama(baseUrl) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`${ollamaOrigin(baseUrl)}/api/tags`, { signal: controller.signal });
    if (!res.ok) return { running: false, models: [] };
    const data = await res.json();
    const models = (Array.isArray(data.models) ? data.models : [])
      .map((item) => String(item.name || item.model || '').trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b))
      .slice(0, 60);
    return { running: true, models };
  } catch {
    return { running: false, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

function sseSend(res, data) {
  if (res.writableEnded || res.destroyed) return;
  try {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  } catch {
    /* odjemalec je zaprl povezavo */
  }
}

async function streamAi(res, cfg, system, messages, signal) {
  const request = providerRequest(cfg, system, messages);
  let upstream;
  try {
    upstream = await fetch(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal
    });
  } catch (error) {
    if (signal.aborted) return;
    let hint;
    if (cfg.provider === 'ollama') {
      hint = 'Ollama ne teče ali ni dosegljiv. Zaženi Ollama (npr. `ollama serve`) in poskusi znova.';
    } else if (cfg.provider === 'openai' && !/api\.openai\.com|api\.deepseek|api\.groq/i.test(cfg.baseUrl)) {
      hint = 'Preveri, ali lokalni strežnik (npr. Ollama ali LM Studio) teče in ali je naslov API pravilen.';
    } else {
      hint = 'Preveri povezavo z internetom in naslov API v nastavitvah AI.';
    }
    sseSend(res, { type: 'error', message: `Povezava s ponudnikom ni uspela. ${hint}` });
    sseSend(res, { type: 'done' });
    return;
  }
  if (!upstream.ok) {
    const raw = await upstream.text().catch(() => '');
    sseSend(res, { type: 'error', message: providerErrorMessage(upstream.status, raw, cfg.provider) });
    sseSend(res, { type: 'done' });
    return;
  }
  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const ndjson = cfg.provider === 'ollama';
  const handleLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, '');
    if (!line.trim()) return;
    let json;
    if (ndjson) {
      try {
        json = JSON.parse(line);
      } catch {
        return;
      }
      if (json.error) {
        sseSend(res, { type: 'error', message: json.error.message || 'Ollama je javil napako.' });
        return;
      }
    } else {
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') return;
      try {
        json = JSON.parse(payload);
      } catch {
        return;
      }
      if (json.type === 'error') {
        sseSend(res, { type: 'error', message: json.error?.message || 'Ponudnik je javil napako.' });
        return;
      }
    }
    const text = extractDelta(cfg.provider, json);
    if (text) sseSend(res, { type: 'delta', text });
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        handleLine(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
    }
    if (buffer.trim()) handleLine(buffer);
  } catch (error) {
    if (!signal.aborted) sseSend(res, { type: 'error', message: `Prenos se je prekinil: ${error.message}` });
  }
  if (!signal.aborted) sseSend(res, { type: 'done' });
}

const AI_LANG_NAMES = {
  sl: 'slovenščini',
  hr: 'hrvaščini',
  en: 'angleščini',
  de: 'nemščini'
};

function buildAiSystemPrompt(mode, language) {
  const langName = AI_LANG_NAMES[language] || AI_LANG_NAMES.sl;
  return [
    'Si AI pomočnik znotraj lokalnega urejevalnika spletnih strani Webedit.',
    `Odgovarjaj v ${langName}, kratko in praktično.`,
    'Uporabnik ureja eno HTML datoteko; kontekst prejmeš v vsakem sporočilu.',
    'Ko je potrebna sprememba strani, vrni spremenjeno kodo v enem samem ograjenem bloku ```html … ```.',
    mode === 'element'
      ? 'Način je "element": vrni SAMO celotno zamenjavo za izbrani element (z začetnim in končnim tagom) in nič drugega zunaj bloka razen največ kratke razlage.'
      : 'Način je "stran": vrni CELOTNO posodobljeno HTML datoteko, vključno z <!doctype html>. Ohrani obstoječo strukturo, slog in vsebino, razen tistega, kar uporabnik izrecno želi spremeniti.',
    'Ne dodajaj zunanjih knjižnic ali virov. Uporabi obstoječe sloge, <style> v dokumentu ali inline style.',
    `Besedilo naj ostane v ${langName}, razen če uporabnik zahteva drug jezik.`,
    'Če uporabnik samo vpraša ali prosi za nasvet, odgovori brez bloka kode.'
  ].join('\n');
}

function buildAiContext(body, source) {
  const parts = [];
  parts.push(`Datoteka: ${String(body.file || 'neznana').slice(0, 300)}`);
  parts.push(`Način: ${body.mode === 'element' ? 'element' : 'stran'}`);
  const selection = body.selection;
  if (selection && typeof selection.html === 'string') {
    const label = String(selection.label || 'element').slice(0, 120);
    parts.push(`\nIzbrani element (${label}):\n\`\`\`html\n${selection.html.slice(0, 30000)}\n\`\`\``);
  }
  if (source) {
    const cut = source.length > AI_SOURCE_LIMIT;
    parts.push(`\nTrenutna koda strani${cut ? ' (odrezana)' : ''}:\n\`\`\`html\n${source.slice(0, AI_SOURCE_LIMIT)}\n\`\`\``);
  }
  return `<kontekst>\n${parts.join('\n')}\n</kontekst>`;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function sendFile(res, full) {
  const st = await fsp.stat(full);
  if (!st.isFile()) throw Object.assign(new Error('Ni datoteka.'), { status: 404 });
  res.writeHead(200, {
    'Content-Type': mimeFor(full),
    'Content-Length': st.size,
    'Cache-Control': 'no-store'
  });
  const stream = fs.createReadStream(full);
  stream.on('error', () => {
    res.destroy();
  });
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    let url;
    let pathname;
    try {
      url = new URL(req.url, 'http://127.0.0.1');
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return sendJson(res, 400, { error: 'Neveljavna zahteva.' });
    }

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      return await sendFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }
    if (req.method === 'GET' && ['/app.js', '/styles.css', '/favicon.svg'].includes(pathname)) {
      return await sendFile(res, path.join(PUBLIC_DIR, pathname.slice(1)));
    }
    if (req.method === 'GET' && pathname === '/favicon.ico') {
      res.writeHead(204);
      return res.end();
    }

    if (pathname === '/api/info' && req.method === 'GET') {
      return sendJson(res, 200, { root: ROOT, port: PORT, version: VERSION });
    }

    if (pathname === '/api/root' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const next = path.resolve(String(body.root || ''));
      const st = await fsp.stat(next).catch(() => null);
      if (!st || !st.isDirectory()) {
        return sendJson(res, 400, { error: 'Mapa ne obstaja.' });
      }
      ROOT = next;
      return sendJson(res, 200, { root: ROOT });
    }

    if (pathname === '/api/files' && req.method === 'GET') {
      const files = await listHtmlFiles();
      return sendJson(res, 200, { root: ROOT, files });
    }

    if (pathname === '/api/ai/config') {
      if (req.method === 'GET') {
        return sendJson(res, 200, publicAiConfig(await readAiConfig()));
      }
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const provider = String(body.provider || '');
        if (!Object.prototype.hasOwnProperty.call(AI_DEFAULTS, provider)) {
          return sendJson(res, 400, { error: 'Neznan ponudnik AI.' });
        }
        const current = await readAiConfig();
        let apiKey = provider === current.provider ? current.storedKey : '';
        if (typeof body.apiKey === 'string') apiKey = body.apiKey.trim();
        const baseUrl = String(body.baseUrl || '').trim() || AI_DEFAULTS[provider].baseUrl;
        const model = String(body.model || '').trim() || AI_DEFAULTS[provider].model;
        const stored = { provider, baseUrl, model };
        if (apiKey) stored.apiKey = apiKey;
        await fsp.writeFile(AI_CONFIG_FILE, `${JSON.stringify(stored, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
        return sendJson(res, 200, publicAiConfig(await readAiConfig()));
      }
      return sendJson(res, 405, { error: 'Metoda ni podprta.' });
    }

    if (pathname === '/api/ai/ollama' && req.method === 'GET') {
      const cfg = await readAiConfig();
      return sendJson(res, 200, await probeOllama(cfg.provider === 'ollama' ? cfg.baseUrl : ''));
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
      const cfg = await readAiConfig();
      if (cfg.provider === 'anthropic' && !cfg.apiKey) {
        return sendJson(res, 400, { error: 'Za Claude vnesi API ključ v nastavitvah AI.' });
      }
      if (cfg.provider === 'google' && !cfg.apiKey) {
        return sendJson(res, 400, { error: 'Za Gemini vnesi API ključ v nastavitvah AI.' });
      }
      if (!cfg.model) {
        return sendJson(res, 400, { error: 'V nastavitvah AI izberi model.' });
      }
      const body = JSON.parse((await readBody(req)) || '{}');
      const messages = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content.slice(0, 20000) }));
      if (!messages.length || messages[messages.length - 1].role !== 'user') {
        return sendJson(res, 400, { error: 'Manjka uporabnikovo sporočilo.' });
      }
      const source = typeof body.source === 'string' ? body.source : '';
      const last = messages[messages.length - 1];
      last.content = `${buildAiContext(body, source)}\n\nUporabnikova zahteva:\n${last.content}`;
      const system = buildAiSystemPrompt(body.mode, body.language);

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      if (typeof res.flushHeaders === 'function') res.flushHeaders();
      const controller = new AbortController();
      const onClose = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on('close', onClose);
      try {
        await streamAi(res, cfg, system, messages, controller.signal);
      } finally {
        res.off('close', onClose);
        res.end();
      }
      return;
    }

    if (pathname === '/api/file') {
      const rel = url.searchParams.get('path') || '';
      if (!rel) return sendJson(res, 400, { error: 'Manjka parameter path.' });
      const full = resolveInside(rel);
      if (!/\.html?$/i.test(full)) {
        return sendJson(res, 400, { error: 'Dovoljene so samo HTML datoteke.' });
      }

      if (req.method === 'GET') {
        const content = await fsp.readFile(full, 'utf8').catch(() => null);
        if (content === null) return sendJson(res, 404, { error: 'Datoteka ne obstaja.' });
        const st = await fsp.stat(full);
        return sendJson(res, 200, {
          path: relFromRoot(full),
          content: content.replace(/^\uFEFF/, ''),
          mtime: st.mtimeMs,
          size: st.size
        });
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        const content = typeof body.content === 'string' ? body.content : '';
        if (req.method === 'POST' && (await isFile(full))) {
          return sendJson(res, 409, { error: 'Datoteka že obstaja.' });
        }
        if (await isFile(full)) {
          await fsp.copyFile(full, full + '.bak').catch(() => {});
        }
        await fsp.mkdir(path.dirname(full), { recursive: true });
        await fsp.writeFile(full, content, 'utf8');
        const st = await fsp.stat(full);
        return sendJson(res, 200, { ok: true, path: relFromRoot(full), size: st.size, mtime: st.mtimeMs });
      }

      return sendJson(res, 405, { error: 'Metoda ni podprta.' });
    }

    if (req.method === 'GET' && pathname.startsWith('/preview/')) {
      let rel = pathname.slice('/preview/'.length);
      if (rel === '' || rel.endsWith('/')) rel += 'index.html';
      const full = resolveInside(rel);
      if (!(await isFile(full))) return sendJson(res, 404, { error: 'Datoteka ne obstaja.' });
      return await sendFile(res, full);
    }

    // Predogled uporablja tudi absolutne poti do sredstev (npr. /slike/a.jpg).
    if (req.method === 'GET' && !pathname.startsWith('/api/')) {
      try {
        const full = resolveInside(pathname);
        if (await isFile(full)) return await sendFile(res, full);
      } catch {
        /* pusti 404 */
      }
    }

    sendJson(res, 404, { error: 'Ni najdeno.' });
  } catch (err) {
    const status = err.status || (err instanceof SyntaxError ? 400 : 500);
    if (status >= 500) console.error(err);
    if (!res.headersSent) sendJson(res, status, { error: err.message || 'Napaka strežnika.' });
    else res.end();
  }
});

function openBrowser(target) {
  try {
    if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', target], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [target], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch {
    /* tiho */
  }
}

function tryListen(attempt = 0) {
  server.removeAllListeners('error');
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 20) {
      PORT = BASE_PORT + attempt + 1;
      tryListen(attempt + 1);
      return;
    }
    console.error('Strežnika ni mogoče zagnati:', err.message);
    process.exit(1);
  });
  server.listen(PORT, '127.0.0.1');
}

server.once('listening', () => {
  const target = `http://127.0.0.1:${PORT}/`;
  console.log('');
  console.log('  Webedit je zagnan.');
  console.log(`  Verzija: ${VERSION}`);
  console.log(`  Odpri:  ${target}`);
  console.log(`  Mapa:   ${ROOT}`);
  console.log('  Ustavi: Ctrl+C');
  console.log('');
  if (OPEN) openBrowser(target);
});

tryListen();
