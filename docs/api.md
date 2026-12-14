# TURBO SPARK 接口文档

- 版本：v1.5.0（含 Unreleased 变更，待下次发版）
- 服务：`node server/index.js`（`npm run api`）
- 默认地址：`http://127.0.0.1:5173`
- 数据格式：请求与响应均为 `application/json; charset=utf-8`
- 维护规则：**改接口必须同步改本文档**，并在 `docs/devlog.md` 记录日期与影响面。

## 通用约定

### 认证

- 登录/注册成功后服务端下发 Cookie `ts_session`：`HttpOnly; SameSite=Lax; Max-Age=604800`，HTTPS 反代下额外 `Secure`。
- 受保护接口依靠该 Cookie 识别用户，不接受 `Authorization` 头。
- 角色：`admin`、`user`；`/api/admin/*` 仅 `admin` 可访问，其他角色返回 403。

### 写操作安全

所有 `POST/PUT` 必须同时满足：

1. `Content-Type: application/json`，否则 `415 { "error": "需要 application/json" }`；
2. 同源 `Origin`（存在时其 host 必须等于请求 host），否则 `403 { "error": "跨站请求被拒绝" }`。

### 错误格式

```json
{ "error": "人类可读的中文或英文说明" }
```

### 限流

| 范围 | 限制 |
|---|---|
| 注册 | 5 次 / 分钟 / IP |
| 登录 | 8 次 / 分钟 / IP |
| 联系表单 | 5 次 / 分钟 / IP |
| 搜索 | 60 次 / 分钟 / IP |

超限返回 `429 { "error": "操作过于频繁" }`（部分接口文案为「留言太频繁，请一分钟后再试。」等形式）。

限流键默认取 TCP 直连地址。反代部署时所有请求会变成同一个内网地址，需设置 `TRUST_PROXY=1` 才会读取 `X-Forwarded-For` 的最左客户端地址作为限流键；不设置时一律忽略该请求头，避免客户端伪造。反代层应覆盖客户端传入的 `X-Forwarded-For`。

---

## 公开接口

### `GET /api/health`

```json
{ "ok": true, "uptime": 128, "node": "v24.22.2" }
```

### `GET /api/stats`

读取构建生成的搜索索引统计。

```json
{ "notes": 93, "sections": 1565, "projects": 13, "builtAt": "2026-12-02T02:20:00.000Z" }
```

`sections` 为搜索索引中的正文小节总数。

### `GET /api/search?q=<关键词>&limit=<1-50>`

全文分节检索；`q` 为空时返回空数组。

```json
{
  "q": "导航",
  "results": [
    {
      "note": "技术/前端",
      "title": "导航",
      "section": "移动端",
      "sec": "移动端",
      "folder": "技术",
      "href": "/notes/技术/前端.html#移动端",
      "score": 7,
      "snippet": "…围绕关键词截取的正文片段…"
    }
  ]
}
```

检索范围包含标题、小节标题、正文、标签与别名；同一篇笔记最多返回 2 个命中小节。

### `GET/POST /api/messages`

公开留言墙。`GET` 返回标记为公开的消息，最多 100 条；`POST` 写入 `data/inbox.jsonl` 并标记为公开。两者均遵循上文的同源与 `Content-Type` 约定。

```json
{ "name": "访客", "email": "", "website": "https://example.com", "message": "留言内容", "hp": "" }
```

| 字段 | 必填 | 限制 |
|---|---|---|
| `name` | 是 | 昵称，最多 32 字符 |
| `message` | 是 | 留言正文，最多 500 字符 |
| `email` | 否 | 邮箱格式，最多 120 字符 |
| `website` | 否 | 自动补 `https://`，最多 200 字符 |
| `hp` | 否 | honeypot 反垃圾字段，非空时静默成功 |

`POST` 限流 5 次 / 分钟 / IP，超限返回 `429`；成功返回 `201 { "message": {...} }`。

### `POST /api/contact`

提交留言，写入 `data/inbox.jsonl`。

```json
{ "name": "访客", "email": "a@b.com", "message": "你好" }
```

| 字段 | 必填 | 限制 |
|---|---|---|
| `name` | 是 | ≤ 60 字 |
| `email` | 否 | ≤ 120 字，需符合邮箱格式 |
| `message` | 是 | ≤ 2000 字 |

成功：`201 { "ok": true }`；缺少 name/message：`400`。

---

## 账号接口

### `GET /api/auth/me`

返回当前会话用户；未登录时 `user` 为 `null`。

```json
{
  "user": {
    "id": "1f2c…",
    "email": "a@b.com",
    "name": "阿叶",
    "role": "admin",
    "createdAt": "2026-11-27T06:00:00.000Z"
  }
}
```

### `POST /api/auth/register`

```json
{ "name": "阿叶", "email": "a@b.com", "password": "至少8位", "setupToken": "可选" }
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `email` | 是 | 唯一，邮箱格式 |
| `password` | 是 | 8-128 位，scrypt 加盐存储 |
| `name` | 否 | ≤ 40 字，缺省用邮箱前缀 |
| `setupToken` | 否 | 首个用户且服务端设置了 `ADMIN_SETUP_TOKEN` 时必填 |

- 首个注册用户自动 `admin`；`ADMIN_EMAIL` 对应邮箱也自动 `admin`。
- `ALLOW_REGISTER=0` 时返回 `403 { "error": "注册已关闭" }`。
- 成功：`201 { "user": { ... } }`，同时下发会话 Cookie。

### `POST /api/auth/login`

```json
{ "email": "a@b.com", "password": "至少8位" }
```

成功：`200 { "user": { ... } }` 并下发 Cookie；失败：`401 { "error": "邮箱或密码不正确" }`。

### `POST /api/auth/logout`

清除当前会话 Cookie。

```json
{ "ok": true }
```

---

## 后台接口（admin）

### `GET /api/admin/inbox`

留言倒序，最多 200 条；`id` 为文件行号，可直接用于删除。

```json
{
  "items": [
    { "id": 12, "at": "2026-11-27T06:30:00.000Z", "name": "访客", "email": "a@b.com", "message": "你好" }
  ]
}
```

### `POST /api/admin/inbox/delete`

```json
{ "id": 12 }
```

成功 `200 { "ok": true }`；不存在 `404 { "ok": false }`。

### `GET /api/admin/moments`

读取说说与待办数据（即 `data/moments.json` 的公开部分），用于 `/moments/` 页面的管理员编辑。

```json
{
  "moments": [
    { "id": 6, "date": "2026/11/28 20:30:45", "text": "……", "tags": ["建站"], "images": [] }
  ],
  "todos": [
    { "text": "给搜索接入中文分词", "done": false }
  ],
  "updated": "2026-12-02"
}
```

### `PUT /api/admin/moments`

整体保存说说与待办，保存成功后自动排队一次构建，使静态页面即时更新。

```json
{
  "moments": [
    { "id": 7, "date": "2026/12/02 20:00:00", "text": "新说说", "tags": ["生活"], "images": [] }
  ],
  "todos": [
    { "text": "新增待办", "done": false }
  ]
}
```

成功：`200 { "ok": true, "updated": "2026-12-02", "buildId": 3, "queued": false }`。

| 字段 | 限制 |
|---|---|
| `moments` | ≤ 500 条；`id` 为唯一正整数；`text` 1-1000 字；标签 ≤ 10 个 |
| `todos` | ≤ 100 条；`text` 1-200 字；`done` 布尔值 |
| `images` | ≤ 6 个；支持站内相对路径或 http(s) 地址 |

`author` / `status` 等展示配置不在此接口范围内，保持构建配置文件原值。

### `GET /api/admin/stats`

```json
{
  "distFiles": 525,
  "distBytes": 15045463,
  "indexBytes": 1371957,
  "builtAt": "2026-11-27T06:20:00.000Z",
  "inbox": 0,
  "users": 1,
  "uptime": 3600,
  "build": { "status": "idle", "startedAt": null, "finishedAt": null, "code": null },
  "admin": "a@b.com"
}
```

`build.status`：`idle` / `running` / `done` / `error`。

### `GET /api/admin/config`

```json
{
  "site": { "title": "TURBO SPARK", "tagline": "…", "description": "…" },
  "person": { "name": "…", "role": "…", "location": "…" },
  "github": "https://github.com/turbocalhj",
  "siteUrl": "https://turbocalhj.github.io"
}
```

### `PUT /api/admin/config`

只接受白名单字段，空字符串忽略；原子写回 `data/profile.json`。

```json
{
  "site": { "title": "TURBO SPARK", "tagline": "一句话", "description": "描述" },
  "person": { "name": "名字", "role": "身份", "location": "城市" },
  "siteUrl": "https://example.com"
}
```

| 字段 | 上限 |
|---|---|
| `site.title` | 60 |
| `site.tagline` | 120 |
| `site.description` | 200 |
| `person.name` | 40 |
| `person.role` | 120 |
| `person.location` | 60 |
| `siteUrl` | 200，自动去掉尾部 `/` |

成功：`200 { "ok": true, "site": {...}, "person": {...}, "siteUrl": "..." }`。

### `POST /api/admin/build`

触发一次 `node build.js`；若已有构建在运行，会排入队列并在当前构建结束后自动开始，返回 409 `{ "started": false, "queued": true, "buildId": 3 }`。

```json
{ "started": true, "queued": false, "buildId": 3, "build": { "id": 3, "status": "running", "startedAt": "…", "finishedAt": null, "code": null, "log": [] } }
```

### `GET /api/admin/build`

轮询构建状态与日志（最多保留 240 行）。

```json
{ "build": { "status": "done", "startedAt": "…", "finishedAt": "…", "code": 0, "log": ["…"] } }
```

---

## 状态码速查

| 码 | 场景 |
|---|---|
| 200 | 读取/更新/登录成功 |
| 201 | 注册成功、留言提交成功 |
| 202 | 构建已启动 |
| 400 | 字段缺失、格式错误 |
| 401 | 未登录或密码错误 |
| 403 | 非管理员、跨站写、注册关闭、口令错误 |
| 404 | 资源/留言不存在 |
| 405 | 方法不允许 |
| 409 | 已有构建在运行 |
| 415 | 非 JSON 写请求 |
| 429 | 触发限流 |

## 部署说明

- 静态托管（GitHub Pages）只能提供 `dist/`，本文件中的接口需在有 Node 的机器运行 `npm run api`。
- 对外部署建议前置 HTTPS 反代，并设置 `X-Forwarded-Proto: https` 以获得 Secure Cookie。
- 备份 `data/accounts.json`、`data/session.secret`、`data/inbox.jsonl`；三者均不入库。
