/**
 * 站点服务（零依赖 node:http）。
 * - 静态：dist/ 读取、MIME、ETag、br/gzip 协商、缓存与路径越界防护
 * - 公开 API：health / stats / search(+popular) / messages / contact / reactions / visit
 * - 私有 API：/api/auth/* 注册登录，/api/account/* 资料与书签，/api/admin/* 配置、构建、数据
 * - 安全：统一安全头（CSP 含 Speculation Rules hash）、同源 + JSON 校验、按 IP 限流
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import http from 'node:http';
import { spawn } from 'node:child_process';
import * as auth from './lib/auth.js';
import * as store from './lib/store.js';
import { SPECULATION_CSP_HASH } from '../src/site/speculation.js';

/**
 * 站点后端服务（零依赖）。
 * - 静态托管 dist/，优先返回预压缩的 .br / .gz
 * - API：健康检查、站点统计、搜索、联系表单
 * - 联系表单落盘到 data/inbox.jsonl（简单限流，不引入数据库）
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const INDEX_FILE = path.join(DIST, 'assets', 'search-index.json');
const INBOX = path.join(ROOT, 'data', 'inbox.jsonl');
const MOMENTS_FILE = path.join(ROOT, 'data', 'moments.json');
const PORT = Number(process.env.PORT || 5173);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 32 * 1024;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    `script-src 'self' ${SPECULATION_CSP_HASH} https://giscus.app https://static.cloudflareinsights.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' https://giscus.app https://cloudflareinsights.com",
    "frame-src https://giscus.app",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    "worker-src 'self'",
  ].join('; '),
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webmanifest': 'application/manifest+json',
};

let cachedIndex = null;
let cachedMtime = 0;

function loadIndex() {
  if (!fs.existsSync(INDEX_FILE)) return { notes: [], projects: [], shards: [], sectionCount: 0, builtAt: null };
  try {
    const stat = fs.statSync(INDEX_FILE);
    if (cachedIndex && stat.mtimeMs === cachedMtime) return cachedIndex;
    cachedIndex = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
    cachedMtime = stat.mtimeMs;
    return cachedIndex;
  } catch {
    return { notes: [], projects: [], shards: [], sectionCount: 0, builtAt: null };
  }
}

let cachedDocs = null;
let cachedDocsMtime = 0;

/** 正文分片按需加载并缓存：search-index.json 只存笔记描述符，全文在 assets/search/*.json。 */
function loadSearchDocs(index) {
  const stat = fs.statSync(INDEX_FILE);
  if (cachedDocs && stat.mtimeMs === cachedDocsMtime) return cachedDocs;
  const docs = [];
  for (const shard of index.shards || []) {
    try {
      const file = path.resolve(DIST, '.' + String(shard.href || ''));
      if (!file.startsWith(DIST + path.sep)) continue;
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Array.isArray(data.docs)) docs.push(...data.docs);
    } catch { /* 单个分片缺失时跳过，其余分片仍可检索 */ }
  }
  cachedDocs = docs;
  cachedDocsMtime = stat.mtimeMs;
  return docs;
}

function score(doc, terms) {
  const title = String(doc.title || '').toLowerCase();
  const sec = String(doc.sec || '').toLowerCase();
  const text = String(doc.text || '').toLowerCase();
  const tags = String((doc.tags || []).join(' ')).toLowerCase();
  const aliases = String((doc.aliases || []).join(' ')).toLowerCase();
  let total = 0;
  for (const term of terms) {
    const inTitle = title.includes(term);
    const inSec = sec.includes(term);
    const inText = text.includes(term);
    const inTags = tags.includes(term);
    const inAliases = aliases.includes(term);
    if (!inTitle && !inSec && !inText && !inTags && !inAliases) return 0;
    if (title === term || sec === term) total += 34;
    else if (inTitle) total += 12;
    if (inAliases) total += 10;
    if (inSec) total += 7;
    if (inTags) total += 4;
    let n = 0;
    let at = text.indexOf(term);
    while (at >= 0 && n < 6) { n++; at = text.indexOf(term, at + term.length); }
    total += n;
  }
  return total;
}

function makeSnippet(text, terms) {
  const lower = text.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const hit = lower.indexOf(term);
    if (hit >= 0 && (at < 0 || hit < at)) at = hit;
  }
  if (at < 0) at = 0;
  const from = Math.max(0, at - 40);
  let out = text.slice(from, from + 140);
  if (from > 0) out = '…' + out;
  if (from + 140 < text.length) out += '…';
  return out;
}

function search(query, limit) {
  const terms = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const index = loadIndex();
  const docs = loadSearchDocs(index);
  const hits = docs
    .map((doc) => ({ doc, score: score(doc, terms) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score);
  const perNote = new Map();
  const picked = [];
  const parsedLimit = Number(limit);
  const max = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 12, 1), 50);
  for (const hit of hits) {
    const count = perNote.get(hit.doc.note) || 0;
    if (count >= 2) continue;
    perNote.set(hit.doc.note, count + 1);
    picked.push(hit);
    if (picked.length >= max) break;
  }
  return picked.map(({ doc, score: s }) => ({
    note: doc.note,
    title: doc.title,
    section: doc.sec,
    sec: doc.sec,
    folder: doc.folder,
    href: doc.href,
    score: s,
    snippet: makeSnippet(String(doc.text || ''), terms),
  }));
}

/* ---------- 简易限流：每个 IP 每分钟最多 5 次提交 ---------- */
const buckets = new Map();
function pruneBuckets(now = Date.now(), windowMs = 60_000) {
  for (const [key, list] of buckets) {
    if (!list.some((t) => now - t < windowMs)) buckets.delete(key);
  }
}
function allow(ip, max = 5) {
  const now = Date.now();
  if (buckets.size > 256) pruneBuckets(now);
  const list = (buckets.get(ip) || []).filter((t) => now - t < 60_000);
  if (list.length >= max) { buckets.set(ip, list); return false; }
  list.push(now);
  buckets.set(ip, list);
  return true;
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  };
  // 账号与后台接口不开放跨域；公开查询接口保留只读跨域
  if (!res.tsPrivateApi) headers['Access-Control-Allow-Origin'] = '*';
  res.writeHead(status, headers);
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('payload too large'), { status: 413 })); req.pause(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('invalid json')); }
    });
    req.on('error', reject);
  });
}

const TRUST_PROXY = process.env.TRUST_PROXY === '1';

/** 反代部署时需设置 TRUST_PROXY=1，否则一律用直连地址，避免客户端伪造 XFF。 */
function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string') {
      const first = xff.split(',')[0].trim();
      if (first) return first;
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

/** 公开写接口也要求同源 + JSON，避免跨站提交垃圾数据。 */
function checkWriteRequest(req, res) {
  if (!sameOrigin(req)) { json(res, 403, { error: 'forbidden origin' }); return false; }
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.startsWith('application/json')) { json(res, 415, { error: 'application/json required' }); return false; }
  return true;
}

async function handleApi(req, res, url) {
  // 私有接口的 OPTIONS 不带 ACAO，且与文档策略一致
  res.tsPrivateApi = /^\/api\/(?:auth|admin|account)\//.test(url.pathname);
  if (req.method === 'OPTIONS') return json(res, 204, {});
  if (url.pathname.startsWith('/api/auth/') || url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/account/')) {
    return handleAccountApi(req, res, url);
  }
  if (url.pathname === '/api/health') {
    return json(res, 200, { ok: true, uptime: Math.round(process.uptime()), node: process.version });
  }
  if (url.pathname === '/api/stats') {
    const index = loadIndex();
    return json(res, 200, {
      notes: new Set(index.notes.map((n) => n.note)).size,
      sections: index.sectionCount || index.notes.length,
      projects: index.projects.length,
      builtAt: index.builtAt,
    });
  }
  if (url.pathname === '/api/search') {
    if (!allow('search:' + clientIp(req), 60)) {
      return json(res, 429, { error: 'too many requests' });
    }
    const q = url.searchParams.get('q') || '';
    store.recordSearch(q); // 顺带累计搜索热度，供命令面板的「热门搜索」使用
    return json(res, 200, { q, results: search(q, url.searchParams.get('limit')) });
  }
  if (url.pathname === '/api/search/popular') {
    // 热门搜索：由 /api/search 的查询累加而来，只保留 Top 8。
    return json(res, 200, { popular: store.popularSearches(8) });
  }
  if (url.pathname === '/api/reactions') {
    // GET 支持单个 target 或逗号分隔的批量 targets（说说/留言列表一次取完，避免 N 次请求）。
    if (req.method === 'GET') {
      const single = url.searchParams.get('target');
      if (single) return json(res, 200, store.reactionCounts(single));
      const targets = (url.searchParams.get('targets') || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 60);
      const counts = {};
      for (const t of targets) counts[t] = store.reactionCounts(t).counts;
      return json(res, 200, { emojis: store.reactionCounts('__probe__').emojis, counts });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
    // 写表情同样要求同源 + JSON，并按 IP 限流（30 次/分钟）。
    if (!checkWriteRequest(req, res)) return;
    if (!allow('react:' + clientIp(req), 30)) return json(res, 429, { error: '操作太频繁，请稍后再试。' });
    let payload;
    try { payload = await readBody(req); }
    catch (err) { return json(res, 400, { error: err.message }); }
    const target = String(payload.target || '').trim().slice(0, 80);
    if (!target) return json(res, 400, { error: 'target is required' });
    try { return json(res, 200, store.addReaction(target, String(payload.emoji || ''))); }
    catch (err) { return json(res, err.status || 400, { error: err.message }); }
  }
  if (url.pathname === '/api/visit') {
    // 前端上报访问：只收路径，拒绝不以 / 开头的值，限流放宽到 120 次/分钟。
    if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
    if (!checkWriteRequest(req, res)) return;
    if (!allow('visit:' + clientIp(req), 120)) return json(res, 429, { error: 'too many requests' });
    let payload;
    try { payload = await readBody(req); }
    catch (err) { return json(res, 400, { error: err.message }); }
    const pathname = String(payload.path || '').split('?')[0].slice(0, 200);
    if (!pathname.startsWith('/')) return json(res, 400, { error: 'path must start with /' });
    return json(res, 200, { ok: true, total: store.recordVisit(pathname) });
  }
  if (url.pathname === '/api/messages') {
    if (req.method === 'GET') {
      const rawLimit = Number(url.searchParams.get('limit'));
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 100;
      const items = readInbox().filter((entry) => entry.public === true).slice(0, limit).map((entry) => ({
        ...publicMessage(entry),
        reactions: store.reactionCounts(`msg:${entry.id}`).counts,
      }));
      return json(res, 200, { messages: items });
    }
    if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
    if (!checkWriteRequest(req, res)) return;
    const ip = clientIp(req);
    if (!allow('message:' + ip, 5)) return json(res, 429, { error: '留言太频繁，请一分钟后再试。' });
    let payload;
    try { payload = await readBody(req); }
    catch (err) { return json(res, 400, { error: err.message }); }
    if (String(payload.hp || '').trim()) return json(res, 201, { ok: true });
    const name = String(payload.name || '').trim().slice(0, 32);
    const email = String(payload.email || '').trim().slice(0, 120);
    const message = String(payload.message || '').trim().slice(0, 500);
    let website = String(payload.website || '').trim().slice(0, 200);
    if (!name || !message) return json(res, 400, { error: '昵称和留言是必填的。' });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: '邮箱格式不正确。' });
    if (website) {
      if (!/^https?:\/\//i.test(website)) website = 'https://' + website;
      try {
        const parsed = new URL(website);
        if (!/^https?:$/.test(parsed.protocol)) throw new Error('bad');
        website = parsed.href;
      } catch { return json(res, 400, { error: '网址格式不正确。' }); }
    }
    const entry = { id: `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`, at: new Date().toISOString(), name, email, website, message, kind: 'message', public: true };
    fs.appendFileSync(INBOX, `${JSON.stringify(entry)}\n`);
    return json(res, 201, { message: publicMessage(entry) });
  }
  if (url.pathname === '/api/contact') {
    if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
    if (!checkWriteRequest(req, res)) return;
    const ip = clientIp(req);
    if (!allow(ip)) return json(res, 429, { error: 'too many requests' });
    let payload;
    try { payload = await readBody(req); }
    catch (err) { return json(res, 400, { error: err.message }); }
    const name = String(payload.name || '').trim().slice(0, 60);
    const email = String(payload.email || '').trim().slice(0, 120);
    const message = String(payload.message || '').trim().slice(0, 2000);
    if (!name || !message) return json(res, 400, { error: 'name and message are required' });
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json(res, 400, { error: 'invalid email' });
    // kind=link 为友链申请：额外校验站点地址，并在后台收件箱里标记类型。
    const kind = payload.kind === 'link' ? 'link' : 'contact';
    let website = String(payload.website || '').trim().slice(0, 200);
    if (kind === 'link') {
      if (!website) return json(res, 400, { error: '友链申请需要填写站点地址' });
      if (!/^https?:\/\//i.test(website)) website = `https://${website}`;
      try {
        const parsed = new URL(website);
        if (!/^https?:$/.test(parsed.protocol)) throw new Error('bad');
        website = parsed.href;
      } catch { return json(res, 400, { error: '站点地址格式不正确' }); }
    }
    fs.appendFileSync(INBOX, `${JSON.stringify({ id: `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`, at: new Date().toISOString(), name, email, website, kind, message })}\n`);
    return json(res, 201, { ok: true, kind });
  }
  return json(res, 404, { error: 'not found' });
}

/* ================= 账号 / 后台 ================= */

const PROFILE_FILE = path.join(ROOT, 'data', 'profile.json');
const buildState = { id: 0, status: 'idle', startedAt: null, finishedAt: null, code: null, log: [] };
let buildQueued = false;

function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function readInbox() {
  try {
    return fs.readFileSync(INBOX, 'utf8').split('\n').filter(Boolean).map((line, i) => {
      let entry = {};
      try { entry = JSON.parse(line); } catch { entry = { message: line }; }
      return { id: entry.id || i + 1, ...entry };
    }).reverse();
  } catch { return []; }
}

function publicMessage(entry) {
  return {
    id: entry.id,
    name: entry.name || '匿名',
    website: entry.website || '',
    message: entry.message || '',
    at: entry.at || '',
  };
}

function deleteInbox(id) {
  let lines = [];
  try { lines = fs.readFileSync(INBOX, 'utf8').split('\n').filter(Boolean); } catch { return false; }
  let removed = false;
  const kept = lines.filter((line, i) => {
    let entry = {};
    try { entry = JSON.parse(line); } catch { entry = {}; }
    const lineId = entry.id || i + 1;
    if (String(lineId) === String(id)) { removed = true; return false; }
    return true;
  });
  if (!removed) return false;
  fs.writeFileSync(INBOX, kept.length ? kept.join('\n') + '\n' : '');
  return true;
}

function walk(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) { const sub = walk(abs); files += sub.files; bytes += sub.bytes; continue; }
    files += 1;
    bytes += fs.statSync(abs).size;
  }
  return { files, bytes };
}

function readProfile() {
  return JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8'));
}

function saveProfile(profile) {
  const tmp = `${PROFILE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(profile, null, 2) + '\n');
  fs.renameSync(tmp, PROFILE_FILE);
}

function pickText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : undefined;
}

function readMomentsFile() {
  return JSON.parse(fs.readFileSync(MOMENTS_FILE, 'utf8'));
}

function saveMomentsFile(data) {
  const tmp = `${MOMENTS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, MOMENTS_FILE);
}

function cleanList(value, maxItems, maxLen) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => String(item ?? '').trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLen));
}

function cleanImages(value) {
  return cleanList(value, 6, 300)
    .map((src) => {
      if (/^https?:\/\//i.test(src)) return src;
      if (/^[a-z0-9_./-]+$/i.test(src) && !src.includes('..')) return src.replace(/^\/+/, '');
      return '';
    })
    .filter(Boolean);
}

/** 说说/待办的写入口只收结构化字段，避免作者、状态等构建配置被客户端覆盖。 */
function sanitizeMomentsPayload(body) {
  if (!Array.isArray(body.moments) || !Array.isArray(body.todos)) {
    throw new Error('moments 与 todos 必须是数组');
  }
  const seen = new Set();
  const moments = body.moments.slice(0, 500).map((raw, index) => {
    const id = Number(raw && raw.id);
    if (!Number.isInteger(id) || id <= 0 || seen.has(id)) throw new Error(`第 ${index + 1} 条说说的 id 无效`);
    seen.add(id);
    const text = String((raw && raw.text) || '').trim().slice(0, 1000);
    if (!text) throw new Error(`第 ${index + 1} 条说说内容不能为空`);
    return {
      id,
      date: String((raw && raw.date) || '').trim().slice(0, 40),
      text,
      tags: cleanList(raw && raw.tags, 10, 24),
      images: cleanImages(raw && raw.images),
    };
  });
  const todos = body.todos.slice(0, 100).map((raw, index) => {
    const text = String((raw && raw.text) || '').trim().slice(0, 200);
    if (!text) throw new Error(`第 ${index + 1} 条待办内容不能为空`);
    return { text, done: !!(raw && raw.done) };
  });
  return { moments, todos };
}

function updateMoments(body) {
  const current = readMomentsFile();
  const clean = sanitizeMomentsPayload(body);
  const next = {
    ...current,
    updated: new Date().toISOString().slice(0, 10),
    moments: clean.moments,
    todos: clean.todos,
  };
  saveMomentsFile(next);
  return next;
}

function startBuild() {
  buildState.id += 1;
  buildState.status = 'running';
  buildState.startedAt = new Date().toISOString();
  buildState.finishedAt = null;
  buildState.code = null;
  buildState.log = ['$ node build.js'];
  const buildEnv = { ...process.env };
  for (const key of ['SESSION_SECRET', 'ADMIN_PASSWORD', 'ADMIN_SETUP_TOKEN']) delete buildEnv[key];
  const child = spawn(process.execPath, [path.join(ROOT, 'build.js')], { cwd: ROOT, env: buildEnv });
  const collect = (buf) => {
    for (const line of String(buf).split('\n')) {
      if (!line.trim()) continue;
      buildState.log.push(line);
      if (buildState.log.length > 240) buildState.log.shift();
    }
  };
  child.on('error', (err) => {
    buildState.status = 'failed';
    buildState.finishedAt = new Date().toISOString();
    buildState.code = 1;
    buildState.log.push(`启动构建失败：${err.message}`);
  });
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  child.on('close', (code) => {
    buildState.status = code === 0 ? 'done' : 'error';
    buildState.code = code;
    buildState.finishedAt = new Date().toISOString();
    if (buildQueued) { buildQueued = false; startBuild(); }
  });
}

/** 构建请求串行排队：说说保存后立即请求重建，避免与正在运行的构建抢 dist。 */
function requestBuild() {
  if (buildState.status === 'running') {
    buildQueued = true;
    return { started: false, queued: true, buildId: buildState.id + 1 };
  }
  startBuild();
  return { started: true, queued: false, buildId: buildState.id };
}

/** 注册流程串行化：首个用户判定与写入必须原子，避免并发注册出现双管理员或重复邮箱。 */
let registerChain = Promise.resolve();
function serializeRegister(task) {
  const run = registerChain.then(task, task);
  registerChain = run.then(() => undefined, () => undefined);
  return run;
}

async function handleAccountApi(req, res, url) {
  try {
    res.tsPrivateApi = true; // 账号接口不回 CORS 通配，避免被任意站点探测
    const mutating = req.method !== 'GET' && req.method !== 'HEAD';
    if (mutating && !sameOrigin(req)) return json(res, 403, { error: '跨站请求被拒绝' });
    if (mutating && !String(req.headers['content-type'] || '').includes('application/json')) {
      return json(res, 415, { error: '需要 application/json' });
    }
    const ip = req.socket.remoteAddress || 'unknown';

    if (url.pathname === '/api/auth/me') {
      return json(res, 200, { user: auth.currentUser(req) });
    }

    if (url.pathname === '/api/auth/register' && req.method === 'POST') {
      if (process.env.ALLOW_REGISTER === '0') return json(res, 403, { error: '注册已关闭' });
      if (!auth.rateLimit(`reg:${ip}`, 5, 60_000)) return json(res, 429, { error: '操作过于频繁' });
      const body = await readBody(req);
      return serializeRegister(async () => {
        const isFirst = auth.countUsers() === 0;
        // 首个注册者默认成为管理员；设了 ADMIN_SETUP_TOKEN 时必须带对口令
        if (isFirst && process.env.ADMIN_SETUP_TOKEN && String(body.setupToken || '') !== process.env.ADMIN_SETUP_TOKEN) {
          return json(res, 403, { error: '管理员初始化口令不正确' });
        }
        const isAdmin = isFirst || (process.env.ADMIN_EMAIL && String(body.email || '').toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase());
        const user = await auth.createUser({
          email: body.email,
          password: body.password,
          name: body.name,
          role: isAdmin ? 'admin' : 'user',
        });
        auth.issueSession(res, user, req.headers['x-forwarded-proto'] === 'https');
        return json(res, 201, { user });
      });
    }

    if (url.pathname === '/api/auth/login' && req.method === 'POST') {
      if (!auth.rateLimit(`login:${ip}`, 8, 60_000)) return json(res, 429, { error: '操作过于频繁' });
      const body = await readBody(req);
      const user = await auth.verifyPassword(body.email, body.password);
      if (!user) return json(res, 401, { error: '邮箱或密码不正确' });
      auth.issueSession(res, user, req.headers['x-forwarded-proto'] === 'https');
      return json(res, 200, { user });
    }

    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      auth.clearSession(res);
      return json(res, 200, { ok: true });
    }

    if (url.pathname === '/api/account/profile' && req.method === 'GET') {
      return json(res, 200, { user: auth.requireUser(req) });
    }

    if (url.pathname === '/api/account/profile' && req.method === 'PUT') {
      const user = auth.requireUser(req);
      const body = await readBody(req);
      const updated = await auth.updateProfile(user.id, { name: body.name, bio: body.bio });
      return json(res, 200, { user: updated });
    }

    if (url.pathname === '/api/account/password' && req.method === 'POST') {
      const user = auth.requireUser(req);
      if (!auth.rateLimit(`pwd:${ip}`, 5, 60_000)) return json(res, 429, { error: '操作过于频繁' });
      const body = await readBody(req);
      const updated = await auth.changePassword(user.id, body.currentPassword, body.newPassword);
      auth.issueSession(res, updated, req.headers['x-forwarded-proto'] === 'https');
      return json(res, 200, { ok: true, user: updated });
    }

    if (url.pathname === '/api/account/bookmarks') {
      // 书签按账号存服务端；游客模式由前端 localStorage 兜底，两端在页面加载时合并。
      const user = auth.requireUser(req);
      if (req.method === 'GET') return json(res, 200, { bookmarks: store.getBookmarks(user.id) });
      if (req.method !== 'POST') return json(res, 405, { error: 'method not allowed' });
      const body = await readBody(req);
      const result = store.toggleBookmark(user.id, body);
      return json(res, 200, result);
    }

    if (url.pathname === '/api/admin/visits' && req.method === 'GET') {
      // 后台访问面板：Top 路径 + 近 14 天曲线数据。
      auth.requireAdmin(req);
      return json(res, 200, store.visitStats(15));
    }

    if (url.pathname === '/api/admin/link-health' && req.method === 'GET') {
      // 只读最近一次 npm run check:external 的巡检结果；未跑过时返回 report:null。
      auth.requireAdmin(req);
      return json(res, 200, { report: store.linkHealth() });
    }

    // 数据导出：只打包可公开的站点数据，不含账号口令哈希与会话密钥。
    if (url.pathname === '/api/admin/export' && req.method === 'GET') {
      auth.requireAdmin(req);
      // 收件箱里的邮箱做掩码，导出的文件分享出去也不会泄露联系人。
      const read = (name) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', name), 'utf8')); } catch { return null; } };
      const inbox = readInbox().map((entry) => ({ ...entry, email: entry.email ? '***' : '' }));
      return json(res, 200, {
        exportedAt: new Date().toISOString(),
        note: '不包含账号口令哈希、会话密钥与完整邮箱。',
        profile: read('profile.json'),
        moments: read('moments.json'),
        links: read('links.json'),
        acg: read('acg.json'),
        games: read('games.json'),
        esports: read('esports.json'),
        esportsLiquipedia: read('esports-liquipedia.json'),
        achievements: read('achievements.json'),
        updates: read('updates.json'),
        reactions: read('reactions.json'),
        visits: read('visits.json'),
        searchStats: read('search-stats.json'),
        bookmarks: read('bookmarks.json'),
        linkHealth: read('link-health.json'),
        inbox,
      });
    }

    const admin = auth.requireAdmin(req);

    if (url.pathname === '/api/admin/inbox' && req.method === 'GET') {
      return json(res, 200, { items: readInbox().slice(0, 200) });
    }

    if (url.pathname === '/api/admin/inbox/delete' && req.method === 'POST') {
      const body = await readBody(req);
      const ok = deleteInbox(Number(body.id));
      return json(res, ok ? 200 : 404, { ok });
    }

    if (url.pathname === '/api/admin/moments' && req.method === 'GET') {
      const data = readMomentsFile();
      return json(res, 200, { moments: data.moments || [], todos: data.todos || [], updated: data.updated || '' });
    }

    if (url.pathname === '/api/admin/moments' && req.method === 'PUT') {
      const body = await readBody(req);
      const saved = updateMoments(body);
      const build = requestBuild();
      return json(res, 200, { ok: true, updated: saved.updated, buildId: build.buildId, queued: build.queued });
    }

    if (url.pathname === '/api/admin/stats' && req.method === 'GET') {
      const dist = fs.existsSync(DIST) ? walk(DIST) : { files: 0, bytes: 0 };
      let builtAt = null;
      let indexBytes = 0;
      try {
        const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
        builtAt = index.builtAt;
        indexBytes = fs.statSync(INDEX_FILE).size;
      } catch { /* 尚未构建 */ }
      return json(res, 200, {
        distFiles: dist.files,
        distBytes: dist.bytes,
        indexBytes,
        builtAt,
        inbox: readInbox().length,
        users: auth.countUsers(),
        uptime: Math.round(process.uptime()),
        build: { id: buildState.id, status: buildState.status, startedAt: buildState.startedAt, finishedAt: buildState.finishedAt, code: buildState.code },
        admin: admin.email,
      });
    }

    if (url.pathname === '/api/admin/config' && req.method === 'GET') {
      const profile = readProfile();
      return json(res, 200, {
        site: profile.site,
        person: profile.person,
        github: profile.github,
        siteUrl: profile.siteUrl || '',
      });
    }

    if (url.pathname === '/api/admin/sessions' && req.method === 'DELETE') {
      const epoch = auth.revokeAllSessions();
      return json(res, 200, { ok: true, epoch });
    }

    if (url.pathname === '/api/admin/config' && req.method === 'PUT') {
      const body = await readBody(req);
      const profile = readProfile();
      const site = body.site || {};
      const person = body.person || {};
      const fields = [
        [site.title, (v) => { profile.site.title = v; }, 60],
        [site.tagline, (v) => { profile.site.tagline = v; }, 120],
        [site.description, (v) => { profile.site.description = v; }, 200],
        [person.name, (v) => { profile.person.name = v; }, 40],
        [person.role, (v) => { profile.person.role = v; }, 120],
        [person.location, (v) => { profile.person.location = v; }, 60],
        [body.siteUrl, (v) => { const cleaned = v.replace(/\/+$/, ''); if (cleaned) profile.siteUrl = cleaned; }, 200],
      ];
      for (const [raw, apply, max] of fields) {
        const value = pickText(raw, max);
        if (value !== undefined && value !== '') apply(value);
      }
      saveProfile(profile);
      return json(res, 200, { ok: true, site: profile.site, person: profile.person, siteUrl: profile.siteUrl || '' });
    }

    if (url.pathname === '/api/admin/build' && req.method === 'POST') {
      const result = requestBuild();
      return json(res, result.started ? 202 : 409, { ...result, build: buildState });
    }

    if (url.pathname === '/api/admin/build' && req.method === 'GET') {
      return json(res, 200, { build: buildState });
    }

    return json(res, 404, { error: 'not found' });
  } catch (err) {
    return json(res, err.status || 400, { error: err.message || '请求失败' });
  }
}

function serveStatic(req, res, url) {
  let rel;
  try { rel = decodeURIComponent(url.pathname); }
  catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    return res.end('bad request');
  }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(DIST, '.' + rel);
  if (!file.startsWith(DIST + path.sep)) { res.writeHead(403, SECURITY_HEADERS); return res.end('forbidden'); }
  let stat;
  try { stat = fs.statSync(file); }
  catch {
    const fallback = path.join(DIST, '404.html');
    if (fs.existsSync(fallback)) {
      res.writeHead(404, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
      return res.end(fs.readFileSync(fallback));
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    return res.end('404');
  }
  if (stat.isDirectory()) { res.writeHead(302, { Location: rel + '/' }); return res.end(); }

  const ext = path.extname(file).toLowerCase();
  const etag = `W/"${stat.size}-${Math.round(stat.mtimeMs)}"`;
  const immutable = /\.(woff2|webp|png|jpg|jpeg|ico|mp4|svg)$/.test(file);
  const cacheControl = ext === '.html'
    ? 'no-cache'
    : (immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=300');
  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
    ETag: etag,
    Vary: 'Accept-Encoding',
  };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }

  const accept = String(req.headers['accept-encoding'] || '');
  let bodyFile = file;
  if (accept.includes('br') && fs.existsSync(file + '.br')) {
    headers['Content-Encoding'] = 'br';
    bodyFile = file + '.br';
  } else if (accept.includes('gzip') && fs.existsSync(file + '.gz')) {
    headers['Content-Encoding'] = 'gzip';
    bodyFile = file + '.gz';
  }
  headers['Content-Length'] = fs.statSync(bodyFile).size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(bodyFile);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

const server = http.createServer(async (req, res) => {  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, SECURITY_HEADERS);
      return res.end('method not allowed');
    }
    return serveStatic(req, res, url);
  } catch (err) {
    console.error('[server]', err);
    if (url.pathname.startsWith('/api/') && !res.headersSent) {
      return json(res, err.status || 500, { error: '服务器内部错误' });
    }
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    res.end('internal error');
  }
});

auth.ensureAdminByEnv().catch((err) => console.error('[auth] 初始化管理员失败:', err.message));

server.listen(PORT, HOST, () => {
  console.log(`站点服务已启动 → http://${HOST}:${PORT}/`);
  console.log(`  API：/api/health · /api/stats · /api/search?q= · /api/contact（POST）`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
