// 文献全文：读取 content/people/<slug>/<模块 id>/<文献 id>.md，
// 解析为「中文 + 原文」成对的段落，供文献页以中文为主体、一键切换中英对照。
//
// 全文文件格式：
//   ---
//   title_original: 原文标题
//   credits: [「中文翻译：某某」, 「校译：某某」]     （可省略）
//   translation_source: 译文出处名称                  （本站自译可写「本站译」）
//   translation_source_url: 出处链接
//   translation_license: 授权（如 GPL-3.0）
//   ---
//   英文段落
//
//   对应的中文段落
//   ……（中英顺序可前可后，构建时自动识别）
import fs from "node:fs";
import * as yaml from "js-yaml";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";

const md = new MarkdownIt({ html: true, linkify: false, typographer: false, breaks: false }).use(footnote);
// 只放行少数内联标签，其余一律转义
const ALLOWED = /^<\/?(br|u|sup|sub|em|strong)\s*\/?>$/i;
md.renderer.rules.html_inline = (tokens, idx) => (ALLOWED.test(tokens[idx].content.trim()) ? tokens[idx].content : md.utils.escapeHtml(tokens[idx].content));
md.renderer.rules.html_block = (tokens, idx) => md.utils.escapeHtml(tokens[idx].content);
const defaultLink = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  if (/^https?:\/\//.test(tokens[idx].attrGet("href") || "")) tokens[idx].attrSet("rel", "noopener");
  return defaultLink(tokens, idx, options, env, self);
};

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
const langOf = (text) => ((text.match(CJK) || []).length >= 2 ? "zh" : "en");
const textOf = (tokens) => tokens.filter((t) => t.type === "inline").map((t) => t.content).join(" ");

export function loadFulltext(file) {
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = m ? yaml.load(m[1]) || {} : {};
  const body = m ? m[2] : raw;
  const env = {};
  const tokens = md.parse(body, env);

  // 切分顶层块：每个块是一段、一个标题、一张表、一个列表……
  const blocks = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    if (t.type === "footnote_block_open") { // 脚注区放到文末
      const start = i;
      while (i < tokens.length && tokens[i].type !== "footnote_block_close") i++;
      blocks.push({ kind: "footnotes", tokens: tokens.slice(start, i + 1) });
      i++; continue;
    }
    if (t.level !== 0) { i++; continue; }
    const start = i;
    if (t.nesting === 1) {
      let depth = 0;
      for (; i < tokens.length; i++) { depth += tokens[i].nesting; if (depth === 0) break; }
    }
    const slice = tokens.slice(start, i + 1);
    i++;
    const tag = slice[0].tag;
    if (slice[0].type === "heading_open") blocks.push({ kind: "heading", tokens: slice, level: Number(tag.slice(1)), text: textOf(slice) });
    else if (slice[0].type === "hr") blocks.push({ kind: "rule" });
    else blocks.push({ kind: "text", tokens: slice, lang: langOf(textOf(slice)), table: tag === "table" });
  }

  const render = (b) => {
    let html = md.renderer.render(b.tokens, md.options, env);
    if (b.table) html = `<div class="table-wrap">${html}</div>`;
    return html;
  };

  // 把连续同语种的块合为一组，再把相邻的中、英两组配成一对。
  // 先判断全文是「英前中后」还是「中前英后」，取能配上更多对的那一种。
  const groups = [];
  for (const b of blocks) {
    const last = groups[groups.length - 1];
    if (b.kind === "text" && last && last.kind === "text" && last.lang === b.lang) last.items.push(b);
    else groups.push(b.kind === "text" ? { kind: "text", lang: b.lang, items: [b] } : b);
  }
  const countPairs = (first) => {
    let n = 0;
    for (let k = 0; k < groups.length - 1; k++) if (groups[k].kind === "text" && groups[k + 1].kind === "text" && groups[k].lang === first && groups[k + 1].lang !== first) { n++; k++; }
    return n;
  };
  const first = countPairs("en") >= countPairs("zh") ? "en" : "zh";

  const out = [];
  const toc = [];
  let hn = 0, zhChars = 0, enWords = 0, pairs = 0;
  for (let k = 0; k < groups.length; k++) {
    const g = groups[k];
    if (g.kind === "heading") {
      hn++;
      const id = `s${hn}`;
      const level = Math.min(g.level + 1, 4); // 文内 # → h2，## → h3，以下 → h4
      const inner = md.renderer.render(g.tokens.slice(1, -1), md.options, env);
      out.push({ kind: "heading", id, level, html: inner });
      if (level <= 3) toc.push({ id, html: inner, level });
      continue;
    }
    if (g.kind === "rule") { out.push({ kind: "rule" }); continue; }
    if (g.kind === "footnotes") { out.push({ kind: "footnotes", html: render(g) }); continue; }
    const next = groups[k + 1];
    const html = g.items.map(render).join("");
    const text = g.items.map((b) => textOf(b.tokens)).join(" ");
    if (g.lang === "zh") zhChars += (text.match(CJK) || []).length; else enWords += text.split(/\s+/).filter(Boolean).length;
    if (g.lang === first && next && next.kind === "text" && next.lang !== first) {
      const nhtml = next.items.map(render).join("");
      const ntext = next.items.map((b) => textOf(b.tokens)).join(" ");
      if (next.lang === "zh") zhChars += (ntext.match(CJK) || []).length; else enWords += ntext.split(/\s+/).filter(Boolean).length;
      out.push({ kind: "pair", zh: g.lang === "zh" ? html : nhtml, en: g.lang === "en" ? html : nhtml });
      pairs++; k++;
    } else {
      out.push({ kind: "single", lang: g.lang, html });
    }
  }
  return {
    blocks: out,
    toc,
    pairs,
    zhChars,
    enWords,
    readMinutes: Math.max(1, Math.round(zhChars / 450)),
    titleOriginal: meta.title_original || "",
    credits: (meta.credits || []).map((c) => md.renderInline(String(c))),
    source: meta.translation_source || "",
    sourceUrl: meta.translation_source_url || "",
    license: meta.translation_license || "",
  };
}
