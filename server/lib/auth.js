/**
 * 账号与会话（零依赖）。
 * - 口令：scrypt + 随机盐，异步计算不阻塞事件循环
 * - 会话：HMAC-SHA256 签名 Cookie，不落库；sessionVersion 递增使单个账号的旧会话失效，
 *   sessionEpoch 递增使所有账号的会话同时失效（管理员一键吊销）
 * - 存储：data/accounts.json（gitignore），每次读写前重读磁盘以支持多进程部署
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 账号与会话：零依赖。
 * - 密码用 scrypt + 随机盐哈希
 * - 会话用 HMAC-SHA256 签名 Cookie，不落库；改密码/登出通过 sessionVersion 失效
 * - 账号数据写入 data/accounts.json（已 gitignore）
 */
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DATA = path.join(ROOT, 'data');
const ACCOUNTS = path.join(DATA, 'accounts.json');
const SECRET_FILE = path.join(DATA, 'session.secret');
const COOKIE = 'ts_session';
const MAX_AGE = 60 * 60 * 24;

const SECRET = (() => {
  if (process.env.SESSION_SECRET) {
    if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET 至少需要 32 个字符');
    return process.env.SESSION_SECRET;
  }
  let stored = '';
  try {
    stored = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  if (stored) {
    if (stored.length < 32) throw new Error(`会话密钥 ${SECRET_FILE} 长度不足 32，请删除后重启以重新生成`);
    return stored;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  fs.mkdirSync(DATA, { recursive: true });
  fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 });
  return secret;
})();

function load() {
  if (!fs.existsSync(ACCOUNTS)) return { users: [], sessionEpoch: 1 };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(ACCOUNTS, 'utf8'));
  } catch (err) {
    throw new Error(`账号数据损坏，拒绝启动：${ACCOUNTS}（${err.message}）。请从备份恢复，或删除后重新注册管理员。`);
  }
  if (!data || !Array.isArray(data.users)) throw new Error(`账号数据结构无效，拒绝启动：${ACCOUNTS}`);
  if (!Number.isInteger(data.sessionEpoch) || data.sessionEpoch < 1) data.sessionEpoch = 1;
  return data;
}

// 多进程/多实例部署时，各进程不再持有独立快照：每次写操作前重读磁盘。
let db = load();

function save() {
  fs.mkdirSync(DATA, { recursive: true });
  const tmp = `${ACCOUNTS}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, ACCOUNTS);
}

function refresh() {
  if (!fs.existsSync(ACCOUNTS)) return;
  db = load();
}

/** 异步 scrypt：登录/注册不再阻塞事件循环。 */
function hash(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key.toString('hex'))));
  });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatar: user.avatar || '/assets/avatar/default.svg',
    bio: user.bio || '',
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function findUser(email) {
  refresh();
  return db.users.find((u) => u.email === String(email).toLowerCase());
}

export function countUsers() {
  refresh();
  return db.users.length;
}

export async function createUser({ email, password, name, role = 'user', avatar = '/assets/avatar/default.svg', bio = '' }) {
  refresh();
  const normalized = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) throw new Error('邮箱格式不正确');
  const passwordText = String(password || '');
  if (passwordText.length < 8 || passwordText.length > 128) throw new Error('密码长度需为 8-128 位');
  if (findUser(normalized)) throw new Error('该邮箱已注册');
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = await hash(passwordText, salt);
  // scrypt 是异步的，等待期间可能有同邮箱请求进入：写入前再从磁盘重读并查一次。
  refresh();
  if (db.users.some((u) => u.email === normalized)) throw new Error('该邮箱已注册');
  const user = {
    id: crypto.randomUUID(),
    email: normalized,
    name: String(name || '').trim().slice(0, 40) || normalized.split('@')[0],
    avatar,
    bio: String(bio || '').trim().slice(0, 160),
    role,
    salt,
    hash: passwordHash,
    createdAt: new Date().toISOString(),
    sessionVersion: 1,
  };
  db.users.push(user);
  save();
  return publicUser(user);
}

export async function verifyPassword(email, password) {
  const user = findUser(email);
  if (!user) return null;
  const attempt = Buffer.from(await hash(String(password || ''), user.salt), 'hex');
  const expected = Buffer.from(user.hash, 'hex');
  if (attempt.length !== expected.length) return null;
  return crypto.timingSafeEqual(attempt, expected) ? publicUser(user) : null;
}

export async function setPassword(userId, password) {
  refresh();
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new Error('用户不存在');
  const passwordText = String(password || '');
  if (passwordText.length < 8 || passwordText.length > 128) throw new Error('密码长度需为 8-128 位');
  user.salt = crypto.randomBytes(16).toString('hex');
  user.hash = await hash(passwordText, user.salt);
  user.sessionVersion += 1;
  save();
}

export async function updateProfile(userId, { name, bio }) {
  refresh();
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new Error('用户不存在');
  if (name !== undefined) {
    const next = String(name || '').trim().slice(0, 32);
    if (next) user.name = next;
  }
  if (bio !== undefined) user.bio = String(bio || '').trim().slice(0, 160);
  save();
  return publicUser(user);
}

export async function changePassword(userId, currentPassword, nextPassword) {
  refresh();
  const user = db.users.find((u) => u.id === userId);
  if (!user) throw new Error('用户不存在');
  const attempt = Buffer.from(await hash(String(currentPassword || ''), user.salt), 'hex');
  const expected = Buffer.from(user.hash, 'hex');
  if (attempt.length !== expected.length || !crypto.timingSafeEqual(attempt, expected)) {
    throw new Error('当前密码不正确');
  }
  const nextText = String(nextPassword || '');
  if (nextText.length < 8 || nextText.length > 128) throw new Error('新密码长度需为 8-128 位');
  user.salt = crypto.randomBytes(16).toString('hex');
  user.hash = await hash(nextText, user.salt);
  user.sessionVersion += 1;
  save();
  return publicUser(user);
}

export async function ensureAdminByEnv() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return null;
  if (findUser(email)) return null;
  const user = await createUser({
    email,
    password,
    name: process.env.ADMIN_NAME || '无根生',
    avatar: '/assets/avatar/wugensheng.jpg',
    role: 'admin',
  });
  console.log(`[auth] 已根据环境变量创建管理员：${user.email}`);
  return user;
}

/* ---------- 会话 ---------- */
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (mac.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const key = part.slice(0, at).trim();
    try { out[key] = decodeURIComponent(part.slice(at + 1).trim()); }
    catch { out[key] = ''; }
  }
  return out;
}

export function issueSession(res, user, secure) {
  refresh();
  const record = db.users.find((u) => u.id === user.id);
  const token = sign({ uid: user.id, role: user.role, v: record ? record.sessionVersion : 1, epoch: db.sessionEpoch, exp: Date.now() + MAX_AGE * 1000 });
  const attrs = [`${COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${MAX_AGE}`];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function currentUser(req) {
  const payload = unsign(parseCookies(req)[COOKIE]);
  if (!payload) return null;
  refresh();
  const user = db.users.find((u) => u.id === payload.uid);
  if (!user || user.sessionVersion !== payload.v || payload.epoch !== db.sessionEpoch) return null;
  return publicUser(user);
}

export function requireUser(req) {
  const user = currentUser(req);
  if (!user) { const err = new Error('未登录'); err.status = 401; throw err; }
  return user;
}

export function requireAdmin(req) {
  const user = requireUser(req);
  if (user.role !== 'admin') { const err = new Error('需要管理员权限'); err.status = 403; throw err; }
  return user;
}

/** 递增全局会话世代号，使所有已签发 Cookie 立即失效。 */
export function revokeAllSessions() {
  refresh();
  db.sessionEpoch = (db.sessionEpoch || 1) + 1;
  save();
  return db.sessionEpoch;
}

/* ---------- 登录/注册限流 ---------- */
const buckets = new Map();

export function rateLimit(key, limit = 8, windowMs = 60_000) {
  const now = Date.now();
  if (buckets.size > 512) {
    for (const [k, list] of buckets) {
      if (!list.some((t) => now - t < windowMs)) buckets.delete(k);
    }
  }
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) { buckets.set(key, list); return false; }
  list.push(now);
  buckets.set(key, list);
  return true;
}
