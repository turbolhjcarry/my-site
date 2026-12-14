/* 服务端纯函数测试：Cookie 解析与登录限流（不启动真实服务，避免污染 data/）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCookies, rateLimit } from '../server/lib/auth.js';

test('parseCookies 解码正常 Cookie 并对畸形编码降级', () => {
  const req = { headers: { cookie: 'a=hello%20world; b=%ZZ; c=plain' } };
  const cookies = parseCookies(req);
  assert.equal(cookies.a, 'hello world');
  assert.equal(cookies.b, '');
  assert.equal(cookies.c, 'plain');
});

test('rateLimit 按窗口计数并在超限后拒绝', () => {
  const key = `test-${Date.now()}-${Math.random()}`;
  assert.equal(rateLimit(key, 2, 60_000), true);
  assert.equal(rateLimit(key, 2, 60_000), true);
  assert.equal(rateLimit(key, 2, 60_000), false);
});
