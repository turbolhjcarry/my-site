/* 从 docs/devlog.md 生成更新公告草稿（data/updates.draft.json），--write 才合并进 data/updates.json。 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DEVLOG = path.join(ROOT, 'docs', 'devlog.md');
const UPDATES = path.join(ROOT, 'data', 'updates.json');
const DRAFT = path.join(ROOT, 'data', 'updates.draft.json');
const WRITE = process.argv.includes('--write');

const devlog = fs.readFileSync(DEVLOG, 'utf8');
const current = JSON.parse(fs.readFileSync(UPDATES, 'utf8'));
const existing = Array.isArray(current.entries) ? current.entries : [];

function inferTag(text) {
  if (/修复|修正|校准|对比度|溢出|微调|调整|优化/.test(text)) return '体验优化';
  if (/重构|拆分|分层|清理|迁移|性能|构建/.test(text)) return '工程重构';
  if (/新增|增加|上线|接入|支持|扩展|升级/.test(text)) return '新功能';
  if (/文档|日志|记录|说明/.test(text)) return '记录';
  return '体验优化';
}

function normalize(text) {
  return String(text || '').replace(/[\s·：:，,。.!！?？\-—_/]/g, '').toLowerCase();
}

function sameTopic(a, b) {
  const x = normalize(a);
  const y = normalize(b);
  if (!x || !y) return false;
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const common = [...new Set(x)].filter((ch) => y.includes(ch)).length;
  return common / Math.max(x.length, y.length) >= 0.7;
}

const candidates = [];
for (const section of devlog.split(/^## /m).slice(1)) {
  const [headline, ...rest] = section.split('\n');
  const match = headline.trim().match(/^(\d{4}-\d{2}-\d{2})\s*·\s*(.+)$/);
  if (!match) continue;
  const date = match[1];
  const title = match[2].trim();
  const body = rest.join('\n');
  const change = body.split(/^### 改动\s*$/m)[1]?.split(/^### /m)[0] || '';
  const bullets = [...change.matchAll(/^\s*-\s+(.+)$/gm)]
    .map((m) => m[1].trim())
    .filter((line) => line && !/^`[^`]+`\s*$/.test(line))
    .slice(0, 3);
  if (!bullets.length) continue;
  const duplicate = existing.some((entry) => entry.date === date && sameTopic(entry.title, title));
  if (duplicate) continue;
  candidates.push({
    date,
    tag: inferTag(`${title} ${bullets.join(' ')}`),
    title,
    summary: bullets[0],
    bullets,
  });
}

candidates.sort((a, b) => b.date.localeCompare(a.date));

if (WRITE) {
  const merged = [...candidates, ...existing].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latest = merged.reduce((max, entry) => (entry.date > max ? entry.date : max), current.updated || '');
  fs.writeFileSync(UPDATES, `${JSON.stringify({ ...current, updated: latest, entries: merged }, null, 2)}\n`, 'utf8');
  console.log(`已合并 ${candidates.length} 条进入 data/updates.json（共 ${merged.length} 条）`);
} else {
  const draft = {
    generatedAt: new Date().toISOString(),
    source: 'docs/devlog.md',
    note: '自动生成草稿：确认语气与事实后，运行 npm run updates -- --write 合并到 data/updates.json。',
    entries: candidates,
  };
  fs.writeFileSync(DRAFT, `${JSON.stringify(draft, null, 2)}\n`, 'utf8');
  console.log(`草稿 ${candidates.length} 条 → data/updates.draft.json`);
  if (candidates.length) {
    for (const entry of candidates.slice(0, 5)) console.log(`- ${entry.date} [${entry.tag}] ${entry.title}`);
  }
}