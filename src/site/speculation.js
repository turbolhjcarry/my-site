/* Speculation Rules 常量：模板与 CSP hash 共用同一份文本，见文件内注释。 */
import crypto from 'node:crypto';

/**
 * Speculation Rules（预渲染同源链接）。
 * 内容是固定常量，浏览器仍把它算作内联脚本并受 script-src 约束，
 * 因此 CSP 用 hash-source 精确放行这一段，既保留预渲染又不必开 'unsafe-inline'。
 * 模板与 CSP 头都从这里派生，改规则时 hash 会自动跟着变，不会静默失效。
 */
export const SPECULATION_RULES = {
  prerender: [
    {
      where: {
        and: [
          { href_matches: '/*' },
          { not: { selector_matches: 'a[target=_blank]' } },
          { not: { selector_matches: 'a[download]' } },
        ],
      },
      eagerness: 'moderate',
    },
  ],
};

// 与 <script> 标签之间的文本完全一致（前后各一个换行），hash 必须按这段文本计算。
const TEXT = `\n${JSON.stringify(SPECULATION_RULES)}\n`;

export const SPECULATION_SCRIPT = `<script type="speculationrules">${TEXT}</script>`;

export const SPECULATION_CSP_HASH = `'sha256-${crypto.createHash('sha256').update(TEXT, 'utf8').digest('base64')}'`;
