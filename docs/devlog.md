# 开发日志

> 规则：每一次合并回 main 的功能/修复/重构，都在这里追加一条；写清「改了什么、为什么、怎么验证、影响面」。
> 对外公告仍写在 `data/updates.json`（站点 `/updates.html`），本文件面向开发过程。

## 2026-12-14 · 电竞选手与海报翻倍

### 改动

- 选手档案 32→64：Apex / 守望先锋 / VALORANT / CS2 各 16 名，新增条目均带姓名、国籍、最近可查证队伍、位置与来源页。
- 赛事海报 15→30：补充 IEM 科隆、BLAST 奥斯汀 Major、VCT 曼谷大师赛、OWCS 亚洲赛区等，并修正 5 条失效的赛事页路径。
- 既有 32 名选手一并重新核对，纠正过时队伍与错误姓名：Proper 现属 ZETA DIVISION、TenZ 2026-11 复出加盟 T1、device 转 100 Thieves、NiKo 与 m0NESY 转 Team Falcons、ropz 转 Team Vitality、CHICHOO 转 Trace Esports 等；韩文/中文姓名统一为罗马化，国籍统一英文。
- 页面文案：电竞页副标题标注「选手队伍按 2026 年 12 月可查证的公开资料标注」，选手与海报计数改为「2026-12 快照」。
- 脚本：`scripts/fetch-liquipedia.js` 的种子数据升级为唯一事实来源，新增 `OFFLINE=1` 跳过网络请求。

### 原因

- Liquipedia 对本机 IP 持续返回 429，页面请求被 Cloudflare 挑战拦截，在线抓取不可用；而旧种子里的姓名/队伍存在明显错误（如 Hakis、Vega、Sikezz、Dropped）。
- 选择逐条核实而非直接发布：宁可少几条，也不把编造的选手资料放到站上。Merit 查无此人（疑与 MER1T 混淆），已剔除，改用可查证的 MER1T 补足 64 人。

### 验证

- `OFFLINE=1 node scripts/fetch-liquipedia.js` 生成 64 名选手 / 30 张海报，四个项目各 16 名，国籍字段无非 ASCII 残留。
- `npm test` 14 项通过；`node build.js` 生成 386 个 HTML；`npm run check` 扫描 391 个 HTML、18,039 个链接全绿。
- 浏览器实测：电竞页渲染 64 张选手卡与 30 张海报卡，统计行显示「12 个项目 / 14 项赛事 / 48 支队伍 / 64 名选手 / 30 张海报」；筛选守望先锋后为 16 名选手、7 张海报；卡片无横向溢出；控制台只有静态服务下 `/api/*` 的预期 404。

### 影响面

- 数据：`data/esports-liquipedia.json` 全量重建（结构不变，`sourced` 在离线模式为 false）。
- 构建：电竞页嵌入数据与统计数字随之变化，其他页面不受影响。
- 维护：后续更新选手只需改脚本 `SEEDS`/`POSTERS` 再以 `OFFLINE=1` 生成；Liquipedia 恢复可访问时去掉该变量即可自动校正 Infobox 字段。

## 2026-12-14 · 内容与功能翻倍

### 改动

- 内容：精选游戏 16→32（新增 16 款经网络核实的公开信息，时长/成就取 Steam 库真实快照，评分/评测留空由本人补录）；电竞项目 6→12、赛事 7→14、战队 24→48、里程碑 4→8；ACG 4→8（覆盖 anime/game/manga）；成就游戏 4→8、条目 12→20（全部来自 Steam 真实成就进度）。
- 阅读体验层：命令面板（Ctrl/Cmd+Shift+K）、阅读进度条、代码复制、图片灯箱、阅读设置（字号/行距/版心）、打印样式、回到顶部。
- 互动层：表情回应（说说 + 留言）、友链申请、书签收藏（登录同步）、浏览历史、搜索历史、热门搜索、随机笔记。
- 索引页：站点地图、标签云、赛事日历与 ICS 导出。
- 服务端：`server/lib/store.js` 统一管理回应/访问/搜索热度/书签/巡检报告；新增 7 个接口；后台新增「数据」分区（访问统计、导出、外链巡检）。
- 工程：新增 `npm run check:external`；全部 91 个源码文件补齐头部注释。

### 原因

- 需求是把站点内容与功能各翻一倍。内容侧只扩充可核实的公开事实；用户的个人主观记录（评分、评测、成就故事、观赛偏好）一律不代写，留空或由真实快照派生。

### 验证

- `npm test` 14 项通过；`npm run build` 成功（386 页）；`npm run check` 391 个 HTML、18,039 个链接全绿。
- 接口实测：`/api/visit` 计数、`/api/reactions` 白名单与批量读取、`/api/search/popular` 聚合、未登录访问 `/api/admin/*` 返回 401。
- 浏览器实测：说说页 6 个回应容器渲染出服务端计数；命令面板 24 项分三组；书签点击后写入 localStorage 并切换为「已收藏」；阅读设置切到「大」后 `data-reading-size` 生效；控制台 0 错误。
- 新页面产出：`/sitemap.html`（393 个链接）、`/tags/`、`/esports/calendar.html`（23 张卡片）、`/esports/calendar.ics`（24 个事件）。

### 影响面

- 数据：`data/games.json`、`data/esports.json`、`data/acg.json`、`data/achievements.json` 扩充，并新增 `sources` 字段记录每条目的核实来源。
- 服务端：新增 JSON 存储文件（均 gitignore）与 7 个接口。
- 前端：全局新增阅读/命令面板/回应/书签/访问上报图层，留言与说说模板各加一个回应容器。
- 构建：新增站点地图、标签云、赛事日历与 ICS 产物。

## 2026-12-14 · 安全纵深与性能收尾

### 改动

- 安全：CSP `script-src` 去掉 `'unsafe-inline'`——首屏两段内联脚本外链为 `src/static/boot.js`，Speculation Rules 改用 hash-source 放行，规则与 hash 同源于 `src/site/speculation.js`，改规则不会静默失效。
- 安全：会话有效期 7 天 → 1 天；新增 `DELETE /api/admin/sessions` 递增全局 `sessionEpoch`，一键吊销全部会话；账号库每次读写前 `refresh()` 重读磁盘，多进程部署不再各持快照。
- 隐私：知识库路径与脱敏词典外置到已 gitignore 的 `data/privacy.local.json`，`build.js` / `sync-vault.mjs` 优先读取；仓库 `profile.json` 只留骨架；知识库为空路径时不再 `resolve` 成项目根；有笔记但无规则时构建告警。
- 构建：预压缩降为 Brotli 5 / gzip 6，并按内容 hash 缓存到 `node_modules/.cache/precompress`（`cleanDist` 会删产物，所以缓存不能基于产物文件）。
- 前端：搜索改为按需拉取命中分片 + 空闲后台补齐，仅在新拉到分片时重渲染（避免自激循环）；说说弹窗补焦点陷阱与 Esc 关闭。
- 内容管线：游戏名前缀匹配仅在候选唯一时合并；vault 收录指向文件的符号链接。
- 工程：新增 `ci.yml`（`dev` 分支与 PR 验证）；部署并发拆成 `pages-build`（可取消）与 `pages-deploy`（不取消）。
- 测试：新增 `test/server.test.js`，并为 vault 符号链接、游戏名前缀合并补测。

### 原因

- 体检清单里刻意留到最后的一批：CSP 内联脚本、会话无法服务端吊销、多进程账号快照、预压缩 CPU 开销、搜索首屏下载量、隐私配置入库。

### 验证

- `npm test` 14 项通过；`npm run build` 成功（预压缩复用缓存 522/524）；`npm run check` 387 个 HTML、17,443 个链接全绿。
- 临时知识库端到端：Playwright 实测搜索——元数据命中只拉 1 个分片并立即出结果，1.5s 后后台补齐；仅正文出现的关键词冷启动时全量兜底并命中；CSP 头含 hash 后控制台 0 错误。
- auth 模块在临时目录隔离验证：改密后旧 Cookie 失效、吊销后全部会话失效、重新登录与管理员鉴权正常。

### 影响面

- 服务端：CSP 头、会话签发与校验、账号读写、`/api/admin/sessions`。
- 构建：预压缩参数与缓存目录、`data/privacy.local.json` 读取、知识库路径解析。
- 前端：搜索分片加载、说说弹窗键盘行为。
- 仓库：`data/profile.json` 不再含敏感词；新增 `ci.yml` 与 `src/site/speculation.js`。

## 2026-12-14 · P3 细节收尾

### 改动

- 双链锚点先做 `stripEmphasis` 再 `slugify`，`[[Note#**foo**]]` 不再误判为锚点缺失。
- 数据脚本：`fetch-github` 用 `curl -f` 校验 HTTP 状态并原子写入、拒绝空仓库列表；`import-steam` 在解析数量过少时拒绝覆盖快照；`fetch-liquipedia` 字段正则容忍键值两侧空格，并用 `[fallback]` 标出回退值。
- 服务端：留言写入带稳定 ID，删除按 ID 过滤并兼容旧行号数据；`/api/messages` 支持 `limit`；构建子进程剔除 `SESSION_SECRET` / `ADMIN_*` 环境变量；403/405 响应补安全头。
- 链接审计：`/path/#hash` 现在会补 `index.html` 再校验锚点。
- 前端：搜索高亮在原文上定位命中区间后分段转义（关键词含 `& <` 也能高亮）；`/` 快捷键在搜索面板已打开时不再重复触发；首页时钟按页面可见性暂停；manifest 补 `id`；说说时间补 `datetime`；外链补 `noreferrer`；数字滚动动画期间对读屏器隐藏。

### 原因

- 体检清单最后一轮：真实可复现的锚点误判、数据抓取静默覆盖，以及可访问性与文档细节。

### 验证

- `npm test` 9 项通过；`npm run build` 成功；`npm run check` 全绿。
- 数据脚本未联网执行（避免覆盖快照），仅做语法检查；服务端改动由既有接口自检与构建验证覆盖。

### 影响面

- 内容管线：双链锚点解析；数据脚本的失败保护。
- 服务端：留言 ID 与删除语义、`/api/messages` 的 `limit`、构建环境变量。
- 前端：搜索高亮、时钟、数字动画、外链属性。

## 2026-12-14 · P2 健壮性与无障碍补齐

### 改动

- 服务端：搜索索引缺失返回空结构而非 500；shard 路径做目录越界校验；`limit=0` 按字面值处理；请求体超限返回 413；构建子进程加 `error` 监听；畸形 Cookie 解码失败按空值处理；`siteUrl` 全斜杠不再写入空串；API 异常统一返回 JSON。
- 前端：自定义光标改 rAF 节流；图谱滚轮仅 Ctrl/⌘ 时缩放，筛选按钮加 `aria-pressed`；电竞、游戏筛选与排序按钮补 `aria-pressed`；搜索框与目录筛选框补 `aria-label`。
- 构建与审计：`readJson` 区分“文件缺失”与“JSON 损坏”，后者直接失败；`cleanDist` 跳过的占用文件在结尾汇总告警；新增字体资产存在性校验；`check-links.js` 纳入 `srcset` 检查；`package.json` / lock 增加 `engines.node >= 22`。
- 文档：修正 skill 里的旧路径与 `build.status` 枚举，README 补齐 v1.4/v1.5 历程并修正 skill 数量。

### 原因

- 上一轮 P1 之后的剩余体检项：服务端健壮性与可访问性缺口、文档与代码漂移。

### 验证

- `npm test` 9 项通过；`npm run build` 成功；`npm run check` 全绿。
- 服务端自检：跨站写请求 403、错误 Content-Type 415、正常提交 201（临时留言已清理）。

### 影响面

- 服务端：API 错误响应与限流键行为；前端：图谱与筛选交互、光标性能；构建：字体资产、JSON 数据校验、`dist` 清理告警。

## 2026-12-14 · P1 内容管线与工程优化

### 改动

- 双链提取统一到 `markdown.js` 的 `extractWikiTargets()`：图谱、反链与正文共用同一套代码屏蔽规则；新增 `scanHeadingIds()`，构建第一遍只扫描标题锚点，第二遍复用，不再重复跑 marked/highlight。
- 搜索索引不再截断每节 3000 字，无标题笔记也生成伪小节进入索引；SW 内容指纹排除 `search-index.json` / `feed.xml` / `sw.js`，避免时间戳让缓存桶每次失效。
- `/api/messages` 与 `/api/contact` 补齐同源 + `application/json` 校验；新增 `clientIp()`，仅在 `TRUST_PROXY=1` 时读取 `X-Forwarded-For`，修复反代下所有用户共用一个限流桶的问题；私有接口的 OPTIONS 不再返回 ACAO。
- 字体栈改为 Urbanist 优先、Noto Sans SC 兜底中文；知识库分区可收起；ACG 筛选同步隐藏目录锚点；说说页去掉嵌套 `<main>`；首页音乐 `preload=none` 且不在初始化时主动播放。
- `scripts/sync-vault.mjs` 加路径守护（目标必须在仓库内且非仓库根、源目标不互为父子）与临时目录原子替换；`check-links.js` 统一 scheme 白名单与资源 URL 解码。
- 文档：README 去掉随数据漂移的固定产物数量，CHANGELOG 补 `[Unreleased]`，`docs/api.md` 补 `/api/messages` 与 `TRUST_PROXY` 说明。

### 原因

- 上一轮 P0 修复后的体检遗留项：双链三套解析不一致、构建两遍全量渲染、搜索漏内容、反代限流退化、文档与代码漂移。

### 验证

- `npm test` 9 项通过；无笔记与临时 vault 两种模式 `npm run build` + `npm run check` 全绿（临时 vault：389 个 HTML、17,573 条链接、5,124 个资源全部可达）。
- 接口专项：跨站留言返回 403、错误 `Content-Type` 返回 415、正常提交返回 201；自检留言已清理。
- vault 同步专项：目标为仓库根 / 父目录均被拒绝，正常目标同步成功；测试目录已清理。

### 决策与取舍

- 标题 id 第一遍扫描复用第二遍渲染：用同一套 `prepare()` 逻辑计算，避免两套实现漂移导致锚点误判。
- `X-Forwarded-For` 默认不信任，只有显式 `TRUST_PROXY=1` 才启用，防止客户端伪造 IP 绕过限流；反代层需覆盖该头。
- README 不再写死产物数量：数据快照变化后数字会漂移，改为让 `npm run check` 输出作为事实来源。

### 影响面

- 内容管线：`markdown.js`、`relations.js`、`build.js`、搜索索引与 SW 缓存。
- 接口：`/api/messages`、`/api/contact`、`/api/search` 的限流键；新增 `TRUST_PROXY` 配置。
- 页面：首页字体与音乐加载、知识库分区交互、ACG 目录、说说页 DOM 结构。

## 2026-12-12 · P0 安全与无障碍修复

### 改动

- 登录 `next` 参数改为同源校验，拒绝 `//evil.com` 等开放重定向（`src/client/auth.js`）。
- 账号库文件损坏时拒绝启动，避免空库让首个注册者成为管理员；会话密钥为空或不足 32 字符同样拒绝启动（`server/lib/auth.js`）。
- 首页逐字动画插入 `.sr-only` 原文节点，字符层仍保持 `aria-hidden`，读屏器能读到完整标题与入口文字（`text-reveal.js`、`app.css`）。
- 游戏封面移除内联 `onerror`，改用 `data-fallback` 与捕获阶段事件委托，消除数据里的引号拼进脚本的风险（`pages.js`、`app.js`）。
- CI 改为统计 `.md` 文件数（默认至少 1 篇）而不只是检查目录存在，接入 `npm test`，写权限下沉到 deploy job，移除无效的 submodule 配置（`deploy.yml`）；README 同步说明。

### 原因

- 项目体检发现 6 项 P0：开放重定向、账号接管、空会话密钥、首页读屏空白、HTML 属性注入，以及 CI 可能发布空知识库站点。

### 验证

- `npm test` 9 项通过；`npm run build` 成功（无笔记模式警告）；`npm run check`：386 个 HTML、17,395 条链接、5,085 个资源全部可达。
- 专项：损坏的 `accounts.json` 与短 `SESSION_SECRET` 均被拒绝启动；CI YAML 解析合法。
- 产物：61 个游戏页含 `data-fallback`、无 `onerror` 残留；`app.css` 与 40 个图层 bundle 含 `.sr-only` 文本回退。

### 决策与取舍

- 账号/密钥选择 fail closed 而非自动重建：首次运行本就允许无账号文件，但已存在却损坏时静默清空会让首个注册者成为管理员，因此宁可拒绝启动并要求人工恢复。
- 封面回退不用 `escapeHtml` 补单引号：HTML 实体在属性值解析时会被还原，无法阻断内联 JS 逃逸；改用事件委托，让数据与代码彻底分离。
- 本地保留「无笔记也能构建」，部署侧用 `VAULT_MIN_NOTES` 强制检查笔记数量，避免空站上线；确实要发布空站时显式设为 0。

### 影响面

- 页面：首页 hero 无障碍文本、游戏详情页封面回退。
- 数据：`data/accounts.json`、`data/session.secret` 的启动校验。
- 构建与部署：CI 增加测试与笔记数量门槛；产物新增 `.sr-only` 与 `data-fallback` 属性。

## 2026-12-02 · 首页音乐播放器

### 改动

- 首页站点入口卡片底部新增音乐播放器：封面、曲名/歌手、播放/暂停、进度、时间、音量/静音、上下曲。
- 读取 `data/music.json` 的 `tracks`，支持站内音频与封面路径；默认曲目为原创 24 秒 P3R 风格循环 `src/assets/audio/memento-loop.wav`，封面为同目录 `memento-cover.webp`。
- 首次进入点击进入封面时通过用户手势启动播放；若浏览器拦截自动播放，显示“点击播放”提示，点击播放器或页面任意交互后启动。
- 播放器区域加 `data-no-reveal`，避免被首页 hero 的逐字动画拆分为不可见的字符节点。

### 原因

- 用户要求“站点入口表单最下面加一个音乐播放器，进来自动播放”；此前 `data/music.json` 与 `src/assets/audio/` 只有预留骨架。

### 验证

- `node build.js` 通过；`npm run check`：162 个 HTML、24,250 条链接、2,113 个资源全部可达；`npm test`：9 项通过。
- CDP 实测：音频 `duration=24` 秒、`readyState=4`、无媒体错误；播放/暂停切换正常；模拟浏览器自动播放限制时显示提示，用真实鼠标点击后开始播放；清除会话后点击进入封面可自动开始播放。
- 桌面端与移动端元素截图检查：封面、标题、歌手、播放按钮、进度条、时间、音量控件齐全，移动端 390/492 宽无横向溢出。

## 2026-12-02 · 说说与待办站内编辑

### 改动

- `/moments/` 增加管理员模式：登录管理员后显示编辑栏，可直接新增、编辑、删除说说（正文、日期、标签、配图路径）。
- 待办支持勾选完成、新增与删除；普通访客保持只读展示，不出现管理按钮；保存状态提示显示在管理员工具条，编辑弹窗关闭后仍可见。
- 后端新增 `GET/PUT /api/admin/moments`：保存 `data/moments.json` 的 `moments` / `todos`，使用临时文件 + rename 原子写；保存后自动排队构建。
- 构建状态增加递增 `id`，构建请求可排队；前端轮询到目标构建完成后再刷新页面。
- `server/index.js` 的 HTML 响应改为 `Cache-Control: no-cache`，避免编辑后刷新读到旧页面。

### 原因

- 用户反馈说说无法在网站上编辑发布、待办没有交互，需要把静态内容维护从“改 JSON 再构建”升级为站内发布。

### 验证

- 管理员 API：登录测试管理员 → `GET /api/admin/moments` 返回 6 条说说/13 条待办；非法 payload 返回 400；未登录 401；`PUT` 返回 `buildId=1`，构建完成后 `dist/moments/index.html` 出现测试文本与勾选状态；测试后已恢复原始 `data/moments.json` 与 `data/accounts.json`。
- CDP 实测：管理员登录后管理栏、6 个编辑按钮、13 个待办按钮可见；编辑弹窗打开截图无溢出；点击待办后成功保存并重建。
- `node build.js` 静默通过；`npm run check`：162 个 HTML、24,250 条链接、2,112 个资源全部可达；`npm test`：9 项通过。

## 2026-12-02 · 搜索、资源与接口链路修复

### 改动

- 搜索：`/api/search` 改为读取构建期正文分片，按标题、小节、正文、标签与别名检索，同一笔记最多返回 2 节；`/api/stats` 返回真实小节总数；前端首次搜索先用元数据即时出结果，再补全文命中。
- 资源：未发布字体源料 `NotoSansSC-subset.woff2` 与 `noto-ext-range.txt` 不再复制进产物；头像按当前 `object-fit` 视觉裁剪为 256×256（184 KB → 17 KB），favicon 改为 16/32/48/64 多尺寸（96 KB → 8.7 KB）。
- 修复说说页图片 URL 被整体编码为 `/assets%2Fmoments%2Fsample.svg` 的问题。
- 安全与稳定：注册流程串行化，密码长度限制 8-128 位；限流桶在规模过大时清理过期项；静态文件改流式响应，畸形 URI 返回 400。
- 工具：`npm run check` 增加全站静态资源引用审计，新增 `npm test` 与 9 个核心管线测试。

### 原因

- 上一轮体检遗留项与本次全站审计发现的真实缺陷：服务端搜索实际只命中标题，文档却声明全文检索；未使用字体与大图持续进入产物；资源审计只覆盖 `index.html`。

### 验证

- `node build.js` 静默通过；`npm run check`：162 个 HTML、24,250 条链接、2,112 个资源全部可达。
- `npm test`：9 个测试全部通过。
- `/api/search?q=导航` 返回正文小节与 `note` 字段；`q=Redis` 命中《Redis 实战》正文；`/api/stats` 的 `sections` 为真实小节数。
- `/assets/fonts/NotoSansSC-subset.woff2` 返回 404；头像返回 200/17,494B；畸形 URI 返回 400。
- 无头 Edge 截图首页、知识库、说说页无布局异常；CDP 实测搜索「导航」得到 5 条带锚点结果，Esc 正常关闭。

## 2026-11-30 · 内容网络、学习路线与静态部署

### 改动

- 新增 `src/core/relations.js`：构建期生成双链反查、相关笔记、项目技术栈映射与图谱数据；笔记页渲染「继续阅读」，项目页渲染「相关笔记」。
- 新增 `/graph/`：分区、笔记、项目三层布局，Canvas 支持缩放、拖拽、筛选与点击跳转；知识库页与首页加入口。
- 教程改为学习路线：12 条路线、66 篇笔记，顺序取自分区索引的双链；删除 120 条占位数据与分页产物。
- 部署：`SITE_STATIC=1` 纯静态构建，`SITE_VAULT` / `npm run vault` 支持可移植知识库，新增 GitHub Actions 工作流。
- 集成：Giscus 评论与 Cloudflare Analytics 配置位默认关闭；`npm run updates` 生成公告草稿。
- 安全与性能：CSP 与 Permissions-Policy；页面级图层白名单；浅色主题日志与学习路线卡片对比度。

### 原因

- 用户要求把站内笔记、项目与学习路线真正关联起来，并补齐部署、评论、统计等平台能力。

### 验证

- `node build.js` 通过；`npm run check`：162 个 HTML、24,250 条链接全部可达。
- `SITE_STATIC=1 node build.js`：158 个 HTML、23,129 条链接，无账号页、无登录入口，留言页显示静态提示。
- 无头 Chrome 截图：首页学习路线、笔记「继续阅读」、项目「相关笔记」、图谱页与学习路线详情；浅色主题文字可读，教程卡片固定深色。
- CSP 响应头实测包含 `default-src` / `script-src` / `frame-src`；Giscus 与统计默认关闭时页面无额外请求。

## 2026-11-28 · 更新日志改为时间线

### 改动

- 更新页标题改为「网站更新日志」，布局参照 blog.ayeez.cn/logs：左侧日期、居中竖线、右侧卡片。
- 每条记录显示标题、最新/分类标签、摘要与要点；日期使用暖金色强调，首条标记「最新」，保留标签筛选与「最近在做什么」区块。
- 新增 `src/client/layers/pages/updates-log.css`；`updates.js` 改为按 `.log-item` 筛选。

### 原因

- 用户要求「更新」入口参照参考站的日志时间线样式。

### 验证

- `node build.js` 通过；`npm run check`：170 个 HTML、23,430 条链接全部可达。
- 无头 Chrome：8 条 `.log-item`、首条日期 2026-11-27、筛选「体验优化」隐藏 4 条、无 JS 异常、`overflowX=0`；截图确认左侧日期/竖线/右侧卡片结构。

## 2026-11-28 · 首页引言排版微调

### 改动

- 删除首页引言主句与第二行站点简介末尾的句号。
- 第二行增加 `Dirty Deeds Done Dirt Cheap`，与站点简介同行、用竖向细线分隔，保持一行内流式排版。
- 引言块增加淡蓝渐变底与更舒展的内边距，保留左侧亮蓝竖线。

### 原因

- 用户反馈引言区不够美观，要求删除句号并增加第二行文字。

### 验证

- `node build.js` 通过；`npm run check`：170 个 HTML、23,430 条链接全部可达。
- 无头 Chrome 局部截图：两行均无句号，第二行为「工程实践、项目档案与技术记录的个人站点 | Dirty Deeds Done Dirt Cheap」，无换行错位与横向溢出。

## 2026-11-28 · 账号体系升级（头像菜单 + 个人中心）

### 改动

- 管理员显示名改为「无根生」，头像使用 `src/assets/avatar/wugensheng.jpg`；新增默认头像 `default.svg`。
- 新增 `/account.html` 个人中心：头像、昵称、邮箱、加入时间、角色展示；昵称/简介编辑；当前密码 + 新密码修改；退出登录。
- 账号接口：`GET/PUT /api/account/profile`、`POST /api/account/password`；`publicUser` 增加 avatar/bio，改密后重新签发会话；管理员环境变量初始化默认昵称「无根生」。
- 导航登录后显示头像菜单（个人中心 / 后台管理 / 退出登录）；普通用户登录后默认进入 `/account.html`，管理员进入 `/admin.html`。

### 原因

- 用户要求账号功能达到大部分网站级别：头像身份、个人中心、资料编辑与密码管理。

### 验证

- `node build.js` 通过；`npm run check`：170 个 HTML、23,430 条链接全部可达。
- 临时账号 API：注册、GET/PUT profile、修改密码全部成功；无头 Chrome 个人中心显示昵称/邮箱/加入时间/角色，导航头像菜单可展开，头像资源 `dist/assets/avatar/wugensheng.jpg` 存在。

### 影响面

- 新增账号中心页面/图层与 `/api/account/*` 接口；导航账号区改为头像菜单；`data/accounts.json` 为本地 gitignored 数据，管理员昵称/头像已更新。

## 2026-11-28 · 留言板与导航细节

### 改动

- 新增 `/messages/` 留言板：SAY HELLO / MESSAGES 标题、全站留言列表（最新/最早）、留言表单（昵称、邮箱、网址、500 字内容、预览、发送、蜜罐、字数统计）。
- 服务端新增 `GET /api/messages`（只返回 `public:true`）与 `POST /api/messages`（校验、每 IP 5 次/分钟、写入 `data/inbox.jsonl`）；后台收件箱继续可查看/删除。
- 导航「个人」后新增「留言」；「个人」下拉标记由 `▾` 小字改为 5px CSS 小箭头，消除看起来像小点的问题。
- 导航项间距：桌面 `gap 8px → 2px`、内边距 `9px 13px → 8px 9px`，超宽屏 `gap 10px → 4px`。

### 原因

- 用户要求参考 blog.ayeez.cn 的留言功能，留言入口放在个人后面，并收紧导航间距、修复个人旁的小点。

### 验证

- `node build.js` 通过；`npm run check`：169 个 HTML、23,049 条链接全部可达。
- 无头 Chrome：留言页 3 条种子消息 → 表单提交后 4 条，状态「留言已发布，谢谢！」；导航顺序「…个人 | 留言 | 说说 | 更新…」；导航 `gap=2px`、`padding=8px 9px`、caret `5×5`；`overflowX=0`、无 JS 异常。
- 留言 API：GET/POST 正常，测试数据已还原。

### 影响面

- 新增留言页面/前端脚本/样式与 `/api/messages` 接口；导航只调间距与下拉箭头，现有链接不变。

## 2026-11-28 · 修正浅色主题三行简介对比度

### 改动

- `html[data-theme='light']` 下把 `.home-motto-panel` 的深色底板改为浅色磨砂（白 → 淡蓝），左侧描边改用深蓝，增加轻微阴影。
- 浅色主题文字改为深蓝（`rgba(12,38,64,.82)`），中间行用 `#0a6a9e`，去掉深色文字压在深色面板上的低对比问题。

### 原因

- 三行小字沿用深色主题面板样式，在白天主题下第一、三行几乎不可见。

### 验证

- `node build.js` 通过；`npm run check`。
- 无头 Chrome 读取 `data-theme=light`：面板背景为浅色磨砂；三行文字颜色均为深蓝；截图局部确认清晰可读，`overflowX=0`。

### 影响面

- 仅浅色主题下三行简介的外观，不影响暗色主题与结构。

## 2026-11-28 · 主页 hero 全文字逐字载入

### 改动

- `src/client/layers/effects/text-reveal.js` 的拆分范围从 `.home-name` 扩展到 `.home-hero` 内全部文本节点，共生成 237 个 `.hero-ch` 与 22 个 `.hero-word`；英文单词整体包裹，避免逐字断词。
- 排除 `.home-clock`（时间由 app.js 动态更新）、`.home-motto`（独立打字机）、`[aria-hidden="true"]`、表单/代码/脚本；移除旧的 `.home-intro > *` 整块 fade，统一由逐字动画驱动。
- `entry.css` 补充 `ts-char-in` 关键帧并调整 hero 字符延迟为 `--i * 9ms`。

### 原因

- 用户要求主页图中的所有文字都和进入封面一样逐字载入。

### 验证

- `node build.js` 通过；`npm run check`：168 个 HTML、22,672 条链接全部可达。
- 无头 Chrome：hero 237 字符、22 个单词组；首字符 0→0.84→1、中间字符 0→0.51→1、末字符约 2.2s 才开始；`.home-clock`/`.home-motto` 内均为 0 个拆分字符；按钮与统计文本完整；`overflowX=0`。

### 影响面

- 只影响首页 hero 文字动画；页面结构与样式不变。

## 2026-11-28 · layers 目录按领域规范化

### 改动

- `src/client/layers/` 的 24 个平铺文件按领域拆为 5 个目录：
  - `base/`：`wide-layout`、`perf`
  - `effects/`：`entry`、`text-reveal`、`motion`、`p3r-cursor`、`p3r-flow`
  - `modules/`：`tutorials`、`tutorials-reveal`、`achievements`、`esports-liquipedia`
  - `pages/`：`acg`、`index-table`、`private`、`updates`
  - `account/`：`auth-nav`
- `build.js` 与 `src/site/layout.js` 改为递归扫描，构建输出 `dist/assets/layers/<分类>/<文件>`，页面注入路径同步为嵌套路径。
- 同步更新 `turbospark-ui-layer`、`turbospark-content-modules`、`turbospark-p3r-atmosphere`、`turbospark-content-pipeline` 四个 skill 的目录规范。

### 原因

- 24 个图层文件平铺在一起难以判断归属与维护；按项目 `core/site/client/islands` 的领域分组方式统一整理。

### 验证

- `node build.js` 通过；`npm run check`：167 个 HTML、22,299 条链接全部可达。
- `dist/assets/layers` 下 5 个目录、24 个资源全部生成；页面引用的 24 个 `assets/layers/**` URL 全部 HTTP 200。

### 影响面

- 只改图层文件位置与加载方式，类名、样式和行为不变；后续新图层必须放进对应分类。

## 2026-11-28 · 学习教程排版对齐参考站

### 改动

- 教程网格从 4 列 P3R 大卡改为 blog.ayeez.cn 首页文章卡样式：内容区最大 1000px 居中、3 列 × 4 行、列宽 320px、卡片间距 20px。
- 卡片结构：封面 180px（分类色渐变 + 编号 + 分类标签）→ 标题 18px → 摘要 13px（最多 3 行）→ 底部难度/时长与箭头。
- 新增 `src/client/layers/tutorials-reveal.js`：滚动到视口时按参考站 row-reveal 渐入，`prefers-reduced-motion` 时直接显示。
- 首页与 `/tutorials/` 10 页共用同一套卡片与分页布局。

### 原因

- 用户明确要求学习教程排版参照 blog.ayeez.cn 首页下方文章列表；参考站 CSS 实际为 `grid-template-columns: repeat(3,1fr)`、`width:70%; max-width:1000px`、封面 `height:180px`、标题 18px、摘要 13px。

### 验证

- `node build.js` 通过；`npm run check`：167 个 HTML、22,299 条链接全部可达。
- 1440 无头 Chrome：教程网格 `1000px`、`grid-template-columns: 320px 320px 320px`、卡片 `320×358`、封面 `316×180`、12 张卡片、`overflowX=0`；截图确认 3 列卡片与参考站结构一致。

### 影响面

- 仅教程相关样式、卡片模板与一个滚动渐入图层；其他页面不变。

## 2026-11-28 · 首页排版与逐字载入修正

### 改动

- 三行简介从主标题下方移到 hero 左侧空白列，增加深色磨砂底板、左侧蓝色描边与蓝色高亮；移动端改为 intro 后的整行。
- 学习教程从 hero 下方移到「技术主线」区块之后、`home-cta` 之前。
- 导航重排为：主页 / 项目 / 知识库 / 档案库 / 友链 / ACG / 个人 / 更新，再接 GitHub / 登录 / 后台；「私密」改名「个人」，顶部「关于」移除（页脚保留）。
- 新增 `src/client/layers/text-reveal.js`：进入封面与首页标题逐字浮入，三行简介在封面揭幕后逐字打字；`prefers-reduced-motion` 跳过。

### 验证

- `node build.js` 通过；`npm run check`：167 个 HTML、22,299 条链接全部可达。
- 无头 Chrome 逐字符采样：420ms 全部 0 → 840ms 0.62/0.43/0.18 → 1260ms 约 0.9 → 1680ms 全部 1，确认逐字动画真实播放。
- 三行简介最终文本完整；面板 `x=43`、正文 `x=481` 不重叠；教程区 `y=2207` 等于技术主线底部；`overflowX=0`。

### 影响面

- 仅首页 DOM 顺序、导航配置与两个图层；其余页面结构不变。

## 2026-11-28 · 内容扩展：教程 / 成就 / 电竞 / 账号

### 改动

- 首页：新增三行简介「这里是 turbospark 的博客。 / 所念必至，所愿必成 / 这里会分享技术与生活~」，并在封面揭幕后逐行播放文字入场动画。
- 学习教程：`data/tutorials.json` 120 条，首页 12 卡（4×3），`/tutorials/` 共 10 页、每页 12 条；`scripts/gen-tutorials.js` 可重建。
- 游戏成就：新增 `/achievements/` 页面，4 个游戏筛选、12 张成就卡；图片目录 `src/static/achievements/`，数据 `data/achievements.json`；私密下拉新增「游戏成就」。
- 电竞：接入 Liquipedia，新增 Apex 与守望先锋 2，32 名职业选手、15 张赛事海报、24 支战队；`scripts/fetch-liquipedia.js` 与 `scripts/enrich-esports.js`。
- 账号：导航 GitHub 后新增「登录」，管理员登录后显示「后台」；`auth-nav.js` 读取 `/api/auth/me`；`npm run dev` 改为构建 + `server/index.js`（5173，含 API）。
- 性能：构建时用 esbuild 压缩 CSS/JS，长列表 `content-visibility`，移动端降低流光 blur。

### 原因

- 用户希望参照 blog.ayeez.cn 的进入文字动画与教程卡片模块，并补齐账号、成就、电竞内容。
- 电竞资料需要可复现的液体百科抓取流程；账号与后台沿用项目已有的零依赖认证实现。

### 验证

- `node build.js` 通过；`npm run check`：167 个 HTML、22,633 条链接全部可达。
- 无头 Chrome：首页教程卡 12 + 三行简介 3；教程页 12 卡；成就页 12 卡/5 tab；电竞页 32 选手/15 海报/24 队伍；无 JS 异常、无横向溢出。
- 账号：未登录时「登录」可见、「后台」隐藏；`/api/auth/me` 返回 `{"user":null}`。
- Liquipedia 抓取：14 名选手成功取到真实字段，其余因 429 限流保留人工核对值；脚本可重复运行。

### 影响面

- 新增数据文件、脚本与图层；`app.css` 94K → 75K，`app.js` 13K；构建页面 167 个。
- 电竞海报使用渐变占位与外链，不下载受版权保护的官方图片；成就图片由用户后续放入目录。

## 2026-11-27 · 通栏布局与 P3R 氛围层

### 改动

- 新增 `src/client/layers/wide-layout.css`：桌面端顶栏、页脚与移动抽屉改为通栏，左右留白收敛到 `clamp(24px, 3.2vw, 64px)`；`--w` 1240 → 1480，内容区随视口加宽；带侧栏页 1560、带 TOC 页 1440。
- 新增 `p3r-cursor.css` / `p3r-cursor.js`：fine pointer 设备进入站点后以蓝色四角准星替换原生指针，中心点 + 辉光，hover 可交互元素放大并旋转 45°，按下收缩；输入框保留原生光标。
- 新增 `p3r-flow.css` / `p3r-flow.js`：常驻蓝色光晕 + 三束横扫光束 + 下扫光带 + 轻扫描线，位于内容层之上（`z-index: 4`）但 `pointer-events: none`；首页完整显示，内页收敛，浅色主题切换为 multiply。
- 新增 `turbospark-p3r-atmosphere` skill，固化三项做法与验收方式。

### 修复（同日）

- 首版流光用 `z-index: -1` 放在背景图同一层，首页 hero 的多层暗色蒙版把它压到几乎不可见，实测截图里完全看不到光带。
- 改为 `z-index: 4` 的内容上层，并增加**常驻光晕**（不依赖光束扫过视口），光束宽度收窄、亮度提高；任何时刻截图都能看到蓝色流光。
- 准星光标首版用 rAF + lerp 0.32 跟随，快速移动时明显滞后，用户看到「鼠标在这里、准星在那里」；且 hover 时旋转 45° 放大到 1.45，视觉上进一步偏移。
- 改为外层 0×0 定位点 + 内层 36px 准星居中，`pointermove` 即时写 transform；hover 只做 1.2 倍缩放、不旋转，并只对真正的交互元素生效。四点实测准星中心与鼠标坐标完全一致。
- 教训：氛围层不能只验证 DOM 是否挂载，必须截图做视觉确认；`z-index:-1` 在首页多层蒙版下不可见。

### 原因

- 1920px 屏下原 `--w: 1240px` 让顶栏两侧各留 340px，视觉重心过度居中；参照 blog.ayeez.cn 的低留白布局，改为顶栏通栏 + 更宽内容区。
- 用户要求复刻参考站的准星指针与动态流光，但颜色改用本站 P3R 蓝，而不是参考站的绿色。

### 验证

- `node build.js` 退出码 0；`npm run check` 通过。
- 无头 Chrome 实测：1920 顶栏宽 1920、左右 61.44px，内容区 1480；1440 内容区两侧 32px；390 无横向溢出；暗/明两套主题均正常；`.ts-flow` 1 个、光束 3 条、`.ts-cursor` 已挂载并跟随指针。
- 流光截图经视觉模型确认：画面可见大面积蓝色光晕与亮色光束，主标题与卡片文字仍清晰可读。
- 触摸与 `prefers-reduced-motion` 下不启用准星，流光仅保留静态光。

### 影响面

- 只新增 `layers` 文件，未改 `app.css`、`layout.js`、`pages.js`、`build.js`。
- 光标与流光为纯装饰层，不接管链接、表单或焦点；`html.ts-cursor-on` 仅在 fine pointer 且非 reduced-motion 时添加。

## 2026-11-27 · v1.2.1

### 改动

- 重写 `README.md`：按「技术能力 / 技术栈 / 知识库覆盖面 / 实现历程」四块组织，替换过时数字（156 页、21,017 条链接），删除本地路径、脱敏步骤与内部命令描述。
- 站内文案：知识库、项目、关于、404、页脚、搜索占位与 RSS 标题统一改为面向内容的描述。
- `data/profile.json`：站点描述改为「工程笔记、项目档案与技术实践的个人站点」；工作项目分类与各项目公开说明改为「仅呈现什么」，不再描述脱敏过程。
- 关于页「这个站是怎么来的」由内部流水账改为公开的实现历程；项目页徽标「脱敏档案」改为「工作档案」。

### 原因

- 原描述以内部视角写成（本地库、构建期脱敏、数据来自哪个文件），公开访问者读不到有用信息，也显得像开发备忘。
- 统一文案口径后，首页、知识库、项目与 README 说的是同一件事：这个站覆盖什么、怎么组织、能提供什么。

### 验证

- `node build.js` 通过；`npm run check`：156 个 HTML、21,017 条链接全部可达。
- Playwright 1440px 截图核对知识库页与关于页，新文案排版正常、无截断。

### 影响面

- 仅文案与数据描述字段，页面结构、样式、接口未变；`privacy.rules` 保持原样。

## 2026-11-27 · v1.2.0

### 改动

- 首页删除背景视频 `.wallpaper-video` 与相关懒加载逻辑，改为全站固定背景图 `.site-bg`（`position: fixed; z-index: -1`），`body` 背景设为 `transparent`。
- 背景图取自 `hero.mp4` 4.9s 帧，1920×1080，JPEG quality 90，约 144 KB；`layout.js` 在 `<head>` 预加载并在 body 首个子节点输出，`og:image` 同步替换。
- 首页主视觉 `.home-hero` / `.wallpaper` 透明化，背景完整呈现；`.home-section`、`.home-now` 改为全宽 + 磨砂蒙版。
- 内页 `body:not(.section-home) .site-bg img` 统一 `blur(20px) brightness(.42)`，浅色主题改为浅色低饱和 + 浅色蒙版。
- 首页滚动后顶栏 `.section-home .topbar.is-solid` 由 `rgba(6,12,24,.66)` 提升到 `.9`，浅色为 `rgba(244,241,233,.94)`。

### 原因

- 背景视频体积大、移动端耗电且有自动播放限制；参考 `blog.ayeez.cn` 的固定背景做法，改成一张图即可获得稳定的视觉锚点。
- 首页需要「完整清晰」，内页需要「退到幕后」，用同一张图 + 不同滤镜实现，避免维护两套素材。
- 明亮背景上滚动时，原顶栏半透明底色不足，白字对比不够。

### 验证

- `node build.js` 退出码 0；`npm run check`：156 个 HTML、21,017 个链接全部可达。
- Playwright：1440px 首页（背景清晰 / 文案可读）、1440px 项目页暗色（模糊压暗）、1440px 浅色项目页（浅色磨砂）、390px 首页滚动到 NOW 区（顶栏实心、对比达标）。
- 旧 Service Worker 会缓存样式，验证前需 `unregister` + 清 Cache Storage，避免旧 CSS 干扰。

### 影响面

- 仅视觉层与首页 hero 结构；内容、路由、账号/后台接口未变。
- 删除 `src/assets/p3r/hero.mp4`、`hero-poster.webp`，需要旧视频可从 Git 历史恢复。

## 2026-11-27 · v1.1.1

### 修复

- 浅色主题下 `.glass` 统一被改为浅色底，但首页时钟与站点入口卡的文字是主视觉用的白色，出现白字白底。
- 修复方式：`html[data-theme='light'] .section-home .glass` 保持深色玻璃渐变，主视觉上的卡片不跟随浅色反转。

### 验证

- `node build.js` 静默通过；Playwright 1440px 浅色主题截图确认时钟/入口文字清晰。
- 未影响其他页面的浅色卡片。

## 2026-11-27 · v1.1.0

### 站点与视觉

- 主题：未手动选择时跟随系统明暗；浅色主题重标底色、文字、边框、卡片与表格；切换改为从按钮扩散的 View Transition 圆形揭示，并同步 `meta[theme-color]`。
- 导航：改为品牌在左、右侧单行链接；新增 ACG、更新、友链、GitHub；「私密」悬浮分组收纳游戏库与电竞；901–1120px 收紧间距，≤900px 改为全屏抽屉（Esc/点链接关闭、滚动锁定）。
- 首页：新增 NOW 状态带（在玩 / 最近笔记 / 公告）；公告卡改为 TS 徽标 + 标题 + 摘要 + 更新日志/GitHub/RSS 胶囊。
- ACG：新增 `/acg/`，收录无职转生、赛博朋克：边缘行者、艾尔登法环、Re:Zero；信息以官网为准，CSS 海报按作品主色生成，支持动画/游戏筛选与目录滚动高亮。
- 项目索引：从稀疏表格改为 GitHub 仓库列表式（名称、GITHUB/LOCAL、分类、简介、技术标签、语言色点、提交数、更新时间）。

### 账号与后台

- 零依赖账号体系：scrypt 加盐、HMAC 会话 Cookie、角色 `admin/user`、首个用户自动管理员、`ADMIN_*` 环境变量播种。
- 后台：站点统计、留言收件箱、配置白名单更新、触发重建与日志轮询；写操作要求 JSON + 同源，注册/登录/留言限流。
- 本地优先：静态站可托管，账号与后台需运行 `npm run api`（8787）。

### 工程

- 构建成功时完全静默，失败才输出。
- `app.css` / `app.js` / 各图层自动带 `?v=<内容哈希>`，改版不吃旧缓存；链接审计支持忽略查询串。
- 中文字体子集化（2.0 MB → 486 KB），Service Worker 缓存版本同步。
- 流程沉淀为 5 个项目 skill：release / ui-layer / content-pipeline / auth-admin / parallel-git。
- 文档：新增 `docs/api.md`、`docs/devlog.md`、`CHANGELOG.md`。

### 验证

- `node build.js`：退出码 0，无输出。
- `npm run check`：156 个 HTML、21,017 个链接，内链/锚点/资产全部可达。
- 无头 Edge + Playwright：1440 / 1024 / 950 / 390 四档，明暗主题、悬浮菜单、移动抽屉均已截图核对。

### 决策与取舍

- 参考 `blog.ayeez.cn` 只吸收导航布局、公告卡与单行链接密度；不引入绿色 HUD、动漫线稿、广告/统计脚本。
- 参考站的「说说/相册」没有内容支撑，不建空入口。
- 音乐播放器只保留目录与歌单骨架（`src/assets/audio/`、`data/music.json`），按用户要求暂缓实现。

## 2026-11-27 · v1.0.0 基线（回溯）

- P3R 视觉体系、进入封面、知识库双链、项目档案、游戏库、电竞、友链、更新公告。
- React 岛屿（知识库/游戏/电竞）、两遍构建、搜索索引、RSS、sitemap、PWA。
- 目录分层：`src/core`、`src/site`、`src/client`、`src/islands`、`src/static`、`server`。

## 待办 / 下一迭代

- 首页音乐播放器：读取 `data/music.json`，支持封面、进度、音量、上下曲。
- 后台用户管理（列表/禁用/改角色）与操作审计。
- 全文搜索分词优化（Rust/WASM 方案评估）。
