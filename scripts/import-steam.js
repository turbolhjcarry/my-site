/* 导入 Steam 库存快照到 data/steam-library.json，解析数量异常时拒绝覆盖旧数据。 */
import fs from 'node:fs';
import path from 'node:path';

/**
 * 把 Steam 个人资料「所有游戏」页面的复制文本解析成 data/steam-library.json。
 * 用法：node scripts/import-steam.js <页面文本路径> [--dry]
 * 页面文本来源：Steam 社区 → 个人资料 → 游戏 → 所有游戏，Ctrl+A / Ctrl+C 保存为 txt。
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data', 'steam-library.json');
const SRC = process.argv[2];
if (!SRC) {
  console.error('用法：node scripts/import-steam.js <页面文本路径> [--dry]');
  process.exit(1);
}
const dry = process.argv.includes('--dry');

const raw = fs.readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n');
const blocks = raw.split('我的游戏内容').slice(0, -1);

const META = /^(下载|卸载|安装|我的游戏统计数据|我的游戏内容)$/;
const SIZE = /^\d+(?:\.\d+)?\s*(?:GB|MB|KB|B)$/i;
const HOURS = /^([\d,.]+)\s*小时$/;
const MINUTES = /^(\d+)\s*分钟$/;
const DATE = /^(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日$/;
const ACH = /^(\d+)\s*\/\s*(\d+)$/;

const now = new Date();

const MAP_FILE = path.join(ROOT, 'data', 'steam-appids.json');
const MAP = fs.existsSync(MAP_FILE) ? (JSON.parse(fs.readFileSync(MAP_FILE, 'utf8')).games || {}) : {};
const norm = (s) => String(s)
  .toLowerCase()
  .replace(/[™®©]/g, '')
  .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
  .replace(/[《》「」【】[\]()（）:：'’"“”,，.。!！?？_\-—–·]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
const mapByNorm = new Map(Object.entries(MAP).map(([k, v]) => [norm(k), v]));

function parseDate(s) {
  const m = s.match(DATE);
  if (!m) return '';
  const year = m[1] ? Number(m[1]) : now.getFullYear();
  const month = Number(m[2]);
  const day = Number(m[3]);
  // 没写年份时，如果日期晚于今天，说明是去年
  let y = year;
  const candidate = new Date(y, month - 1, day);
  if (!m[1] && candidate > now) y -= 1;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function pickName(lines) {
  const meta = (l) => !l || META.test(l) || SIZE.test(l) || HOURS.test(l) || MINUTES.test(l) || l === '总游戏时间' || l === '最后运行日期' || l === '成就';
  // 正常卡片里游戏名连续出现两次
  for (let i = 0; i < lines.length - 1; i++) {
    if (!meta(lines[i]) && lines[i] === lines[i + 1]) return lines[i];
  }
  // 少数卡片会把名字拼成「名字名字」，下一行是单个名字
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i];
    if (meta(a)) continue;
    const half = a.slice(0, a.length / 2);
    if (a.length % 2 === 0 && half === a.slice(a.length / 2) && !meta(half)) return half;
    const next = lines[i + 1];
    if (next && a === next + next && !meta(next)) return next;
  }
  return '';
}

const games = [];
const seen = new Set();
let skipped = 0;

for (const rawBlock of blocks) {
  const lines = rawBlock.split('\n').map((l) => l.trim()).filter(Boolean);
  const name = pickName(lines);
  if (!name) { skipped++; continue; }
  const key = name.toLowerCase();
  if (seen.has(key)) continue;
  seen.add(key);

  let hours = null;
  let minutes = 0;
  let lastPlayed = '';
  let achievements = null;
  let size = '';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (SIZE.test(line)) size = line;
    const h = line.match(HOURS);
    if (h) hours = Number(h[1].replace(/,/g, ''));
    const mi = line.match(MINUTES);
    if (mi) { minutes = Number(mi[1]); hours = minutes / 60; }
    if (line === '总游戏时间') {
      const next = lines[i + 1] || '';
      if (HOURS.test(next)) hours = Number(next.match(HOURS)[1].replace(/,/g, ''));
      else if (MINUTES.test(next)) { minutes = Number(next.match(MINUTES)[1]); hours = minutes / 60; }
    }
    if (line === '最后运行日期') lastPlayed = parseDate(lines[i + 1] || '');
    const a = line.match(ACH);
    if (a) achievements = { earned: Number(a[1]), total: Number(a[2]) };
  }
  if (hours !== null && hours < 0) hours = null;

  const meta = mapByNorm.get(norm(name)) || {};
  games.push({
    name,
    hours: hours ?? 0,
    minutes,
    lastPlayed,
    achievements,
    size,
    appid: meta.appid || null,
    short: meta.short || '',
    genres: meta.genres || [],
    accent: meta.accent || '',
    cover: meta.appid ? `https://cdn.cloudflare.steamstatic.com/steam/apps/${meta.appid}/header.jpg` : '',
    link: meta.appid ? `https://store.steampowered.com/app/${meta.appid}` : '',
  });
}

games.sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name, 'zh'));

const withHours = games.filter((g) => g.hours > 0);
const totalHours = games.reduce((n, g) => n + g.hours, 0);
console.log(`解析 ${games.length} 款游戏（跳过 ${skipped} 个块），有时长 ${withHours.length} 款，总时长 ${totalHours.toLocaleString('en')} 小时`);
console.log('前 5 款：', games.slice(0, 5).map((g) => `${g.name} ${g.hours}h ${g.lastPlayed}`).join(' | '));
console.log('末 5 款：', games.slice(-5).map((g) => `${g.name} ${g.hours}h`).join(' | '));
console.log('零时长：', games.filter((g) => !g.hours).length, '款');

if (dry) process.exit(0);
// 防止 Steam 页面结构变化导致静默写入残缺库：解析过少或跳过过多时拒绝覆盖。
let previousCount = 0;
try { previousCount = (JSON.parse(fs.readFileSync(OUT, 'utf8')).games || []).length; } catch { /* 首次同步 */ }
if (games.length < 20 || (previousCount && games.length < previousCount * 0.5)) {
  console.error(`解析到 ${games.length} 款游戏（上次 ${previousCount} 款），疑似页面结构变化，已保留现有快照。`);
  process.exit(1);
}
fs.writeFileSync(OUT, JSON.stringify({
  updated: now.toISOString().slice(0, 10),
  source: 'https://steamcommunity.com/id/kerwinghost/games/?tab=all',
  games,
}, null, 2));
console.log(`已写入 ${path.relative(ROOT, OUT)}`);
