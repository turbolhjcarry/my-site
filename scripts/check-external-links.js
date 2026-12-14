#!/usr/bin/env node
/**
 * 外链健康巡检：扫描 dist/ 里所有 http(s) 链接并逐个探测，把结果写到 data/link-health.json。
 * 只做报告，不阻断构建；网络不可用时标记为 error，不会让脚本失败。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'data', 'link-health.json');
const TIMEOUT = 8000;
const CONCURRENCY = 6;
const MAX_URLS = 400;

function collect() {
  const urls = new Set();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(abs); continue; }
      if (!entry.name.endsWith('.html')) continue;
      const html = fs.readFileSync(abs, 'utf8');
      for (const m of html.matchAll(/(?:href|src)="(https?:\/\/[^"]+)"/g)) urls.add(m[1]);
    }
  };
  if (fs.existsSync(DIST)) walk(DIST);
  return [...urls].slice(0, MAX_URLS);
}

async function probe(url) {
  const attempt = async (method) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    try {
      const res = await fetch(url, { method, redirect: 'follow', signal: controller.signal, headers: { 'User-Agent': 'TURBO-SPARK-LinkCheck/1.0' } });
      return { status: res.status, ok: res.status < 400 };
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const head = await attempt('HEAD');
    // 部分站点拒绝 HEAD：405/403 时再用 GET 复核一次。
    if (head.ok || (head.status !== 405 && head.status !== 403)) return head;
    return await attempt('GET');
  } catch (err) {
    return { status: 0, ok: false, error: err.name === 'AbortError' ? 'timeout' : err.message };
  }
}

const urls = collect();
const failed = [];
let cursor = 0;
async function worker() {
  while (cursor < urls.length) {
    const url = urls[cursor++];
    const result = await probe(url);
    if (!result.ok) failed.push({ url, status: result.status, error: result.error || '' });
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const report = { checkedAt: new Date().toISOString(), total: urls.length, failed };
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
console.log(`外链巡检完成：检查 ${urls.length} 个，失败 ${failed.length} 个 → ${path.relative(ROOT, OUT)}`);
if (failed.length) console.log(failed.slice(0, 10).map((f) => `  ✗ ${f.url} (${f.status || f.error})`).join('\n'));
