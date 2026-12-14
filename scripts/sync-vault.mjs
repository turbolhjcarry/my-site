/* 把本地知识库复制到仓库内 .vault/（原子替换 + 路径防护），供 CI 或换机后构建使用。 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const profile = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'profile.json'), 'utf8'));

// 与 build.js 一致：优先读取 gitignore 的本地配置，避免仓库里出现知识库绝对路径。
const localFile = path.join(ROOT, 'data', 'privacy.local.json');
if (!process.env.VAULT_SOURCE && fs.existsSync(localFile)) {
  try {
    const local = JSON.parse(fs.readFileSync(localFile, 'utf8'));
    if (local && local.vault) profile.vault = String(local.vault);
  } catch (err) {
    fail(`data/privacy.local.json JSON 解析失败：${err.message}`);
  }
}
const source = path.resolve(process.env.VAULT_SOURCE || profile.vault || '');
const target = path.resolve(process.env.VAULT_TARGET || path.join(ROOT, '.vault'));
const tmp = path.join(ROOT, `.vault.tmp-${process.pid}`);

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

if (!fs.existsSync(source)) {
  fail(`知识库源目录不存在：${source}\n设置 VAULT_SOURCE，或修正 data/profile.json 的 vault。`);
}
if (source === target) {
  fail('源目录与目标目录相同，已停止，避免误删知识库。');
}
// 目标必须严格位于仓库内且不等于仓库根，避免误删项目或父目录。
const rel = path.relative(ROOT, target);
if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
  fail(`目标目录必须位于仓库内且不能是仓库根，当前：${target}`);
}
if (source.startsWith(target + path.sep) || target.startsWith(source + path.sep)) {
  fail('源目录与目标目录互为父子目录，已停止。');
}

// 先复制到临时目录，成功后原子替换，避免中途失败留下半同步状态。
try {
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.cpSync(source, tmp, {
    recursive: true,
    dereference: true,
    filter: (src) => src === source || !path.basename(src).startsWith('.'),
  });
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(tmp, target);
} catch (err) {
  fs.rmSync(tmp, { recursive: true, force: true });
  fail(`同步失败：${err.message}`);
}
console.log(`已同步知识库到 ${rel}（该目录已被 gitignore，不会提交）`);
console.log(`构建时使用：SITE_VAULT=${rel} npm run build`);
