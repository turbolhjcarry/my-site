import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, splitFrontmatter, createEngine, escapeHtml } from '../src/core/markdown.js';
import { createRedactor, isPrivateNote } from '../src/core/privacy.js';
import { buildRelations } from '../src/core/relations.js';

test('slugify 保留中文并清理标题符号', () => {
  assert.equal(slugify('导航 / 移动端'), '导航-移动端');
  assert.equal(slugify('create_app() 用法'), 'create_app()-用法');
  assert.equal(slugify('  A   B  '), 'A-B');
});

test('splitFrontmatter 解析 YAML 与正文', () => {
  const result = splitFrontmatter('---\ntitle: 测试\ntags:\n  - a\n---\n正文');
  assert.equal(result.data.title, '测试');
  assert.deepEqual(result.data.tags, ['a']);
  assert.equal(result.body, '正文');
  assert.deepEqual(splitFrontmatter('没有 frontmatter'), { data: {}, body: '没有 frontmatter' });
});

function makeEngine() {
  return createEngine({
    resolve: (target) => (target === '目标'
      ? { id: '分区/目标', label: '目标', anchors: new Set(['小节']) }
      : null),
    noteUrl: (id) => `/notes/${id}.html`,
  });
}

test('渲染双链：命中、别名与锚点', () => {
  const rendered = makeEngine().render('# 标题\n\n[[目标#小节|别名]]');
  assert.match(rendered.html, /href="\/notes\/分区\/目标.html#小节"/);
  assert.match(rendered.html, />别名<\/a>/);
  assert.equal(rendered.unresolved.count, 0);
});

test('渲染双链：锚点含强调标记时归一化到标题 id', () => {
  const rendered = makeEngine().render('[[目标#**小节**]]');
  assert.match(rendered.html, /href="\/notes\/分区\/目标.html#小节"/);
  assert.equal(rendered.unresolved.degraded.length, 0);
});

test('渲染双链：未命中与代码块内链接不解析', () => {
  const rendered = makeEngine().render('```\n[[目标]]\n```\n\n[[不存在]]');
  assert.equal(rendered.wikiCount, 1);
  assert.equal(rendered.unresolved.count, 1);
  assert.match(rendered.html, /wikilink-missing/);
  assert.match(rendered.html, /\[\[目标\]\]/);
});

test('标题 id 重名自动去重并生成目录', () => {
  const rendered = makeEngine().render('## 小节\n\n## 小节');
  assert.deepEqual(rendered.toc.map((item) => item.id), ['小节', '小节-2']);
});

test('escapeHtml 转义四个基础字符', () => {
  assert.equal(escapeHtml(`<a href="x&y">'`), '&lt;a href=&quot;x&amp;y&quot;&gt;\'');
});

test('隐私脱敏替换规则与内网 IP', () => {
  const redact = createRedactor({ rules: [['某公司', '某单位'], ['某单位分部', '某部门']] });
  assert.equal(redact('某公司 某单位分部'), '某单位 某部门');
  assert.equal(redact('地址 192.168.1.10 和 10.0.0.2'), '地址 <内网IP> 和 <内网IP>');
});

test('私密笔记按目录排除', () => {
  assert.equal(isPrivateNote({ folder: '工作/机密' }, { excludeFolders: ['工作'] }), true);
  assert.equal(isPrivateNote({ folder: '技术/前端' }, { excludeFolders: ['工作'] }), false);
  assert.equal(isPrivateNote({ folder: '' }, { excludeFolders: ['工作'] }), false);
});

test('关系构建：双向链接与图谱边', () => {
  const notes = [
    { id: '分区/a', title: 'A', base: 'A', folder: '分区', tags: [], aliases: [], body: '[[b]]', mtime: 1 },
    { id: '分区/b', title: 'B', base: 'B', folder: '分区', tags: [], aliases: [], body: '', mtime: 2 },
  ];
  const link = { resolve: (target) => (target === 'b' ? { id: '分区/b' } : null) };
  const relations = buildRelations({ notes, projects: [], link });
  assert.deepEqual([...relations.outgoing.get('分区/a')], ['分区/b']);
  assert.deepEqual([...relations.backlinks.get('分区/b')], ['分区/a']);
  assert.equal(relations.stats.links, 1);
  assert.ok(relations.graph.edges.some((edge) => edge.kind === 'wiki'));
});