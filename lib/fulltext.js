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
// LIST_BREAK：splitMixedLists 插入的内部分隔，用来终止列表，本身不输出任何内容
const LIST_BREAK = "<!--fulltext:list-break-->";
const isListBreak = (t) => t.type === "html_block" && t.content.trim() === LIST_BREAK;
md.renderer.rules.html_block = (tokens, idx) => (isListBreak(tokens[idx]) ? "" : md.utils.escapeHtml(tokens[idx].content));
const defaultLink = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  if (/^https?:\/\//.test(tokens[idx].attrGet("href") || "")) tokens[idx].attrSet("rel", "noopener");
  return defaultLink(tokens, idx, options, env, self);
};

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
const langOf = (text) => ((text.match(CJK) || []).length >= 2 ? "zh" : "en");
const textOf = (tokens) => tokens.filter((t) => t.type === "inline").map((t) => t.content).join(" ");

// 中英两个列表之间即使隔着空行，Markdown 也会把同符号的相邻列表合成一个列表，
// 英文列表项于是进了中文栏。这里先解析一遍，找出顶层列表里语种切换的列表项，
// 在其前插入 LIST_BREAK 再重新解析：各段成为独立列表，紧凑／松散与有序列表的起始编号都由解析器按原文自然得出。
// 只含数字、符号的列表项不判语种，随前一项归组。
function itemLang(tokens) {
  const t = textOf(tokens);
  if ((t.match(CJK) || []).length >= 2) return "zh";
  return /[A-Za-z]/.test(t) ? "en" : null;
}

// 把嵌套列表按语种拆成「英文版」与「中文版」两份源码行；每个嵌套列表项保留自己的编号与缩进。
function nestedParts(tokens, start, end, lines) {
  const parts = { en: [], zh: [] };
  for (let k = start + 1; k < end; k++) {
    const it = tokens[k];
    if (it.type !== "list_item_open" || it.level !== tokens[start].level + 1 || !it.map) continue;
    const m = lines[it.map[0]].match(/^(\s*)([-*+]|\d+[.)])(\s+)/);
    if (!m) continue;
    const kids = { en: [], zh: [] };
    let d = 0;
    for (let j = k; j < end; j++) {
      const x = tokens[j];
      if (x.level === it.level + 1 && x.nesting >= 0 && x.map) {
        let e = j;
        if (x.nesting === 1) for (let dd = 0; e < end; e++) { dd += tokens[e].nesting; if (dd === 0) break; }
        const lang = itemLang(tokens.slice(j, e + 1)) || "en";
        for (let ln = x.map[0]; ln < x.map[1]; ln++) kids[lang].push(ln);
      }
      d += x.nesting;
      if (d === 0) break;
    }
    for (const lang of ["en", "zh"]) {
      if (!kids[lang].length) continue;
      if (parts[lang].length) parts[lang].push("");
      kids[lang].forEach((ln, idx) => {
        const raw = lines[ln];
        parts[lang].push(idx === 0 ? m[0] + (ln === it.map[0] ? raw.slice(m[0].length) : raw.slice(Math.min(m[0].length, raw.match(/^\s*/)[0].length))) : raw);
      });
    }
  }
  return parts;
}

// 另一种写法是在同一个列表项里先写英文段、再写中文段（「1. 英文……」下缩进写中文）。
// 这种双语列表项先按语种拆成相邻的两个列表项（同一编号、同一符号），中间同样以 LIST_BREAK 隔开。
function splitBilingualItems(body) {
  const tokens = md.parse(body, {});
  const lines = body.split("\n");
  const edits = []; // [起始行, 结束行, 替换行数组]
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "footnote_block_open") break;
    if (t.type !== "list_item_open" || t.level !== 1 || !t.map) continue;
    const children = [];
    let d = 0, k = i;
    for (; k < tokens.length; k++) {
      const x = tokens[k];
      if (x.level === t.level + 1 && x.nesting >= 0 && x.map) {
        let e = k;
        if (x.nesting === 1) for (let dd = 0; e < tokens.length; e++) { dd += tokens[e].nesting; if (dd === 0) break; }
        const child = { map: x.map, lang: itemLang(tokens.slice(k, e + 1)) };
        if (x.type === "bullet_list_open" || x.type === "ordered_list_open") child.parts = nestedParts(tokens, k, e, lines);
        children.push(child);
      }
      d += x.nesting;
      if (d === 0) break;
    }
    const runs = [];
    const nested = { en: [], zh: [] };
    for (const c of children) {
      if (c.parts) { nested.en.push(...c.parts.en); nested.zh.push(...c.parts.zh); continue; }
      const last = runs[runs.length - 1];
      if (last && (c.lang === null || c.lang === last.lang)) last.children.push(c);
      else runs.push({ lang: c.lang, children: [c] });
    }
    if (runs.length < 2) continue;
    // 嵌套列表里的双语项：英文部分随英文段，中文部分随中文段
    for (const lang of ["en", "zh"]) {
      const r = [...runs].reverse().find((x) => x.lang === lang);
      if (r && nested[lang].length) r.extra = nested[lang];
    }
    const m = lines[t.map[0]].match(/^(\s*)([-*+]|\d+[.)])(\s+)/);
    if (!m) continue;
    const indent = m[0].length;
    const strip = (ln, first) => (first ? ln.slice(indent) : ln.replace(new RegExp(`^ {0,${indent}}`), ""));
    const out = [];
    runs.forEach((r, ri) => {
      if (ri) out.push("", LIST_BREAK, "");
      const from = r.children[0].map[0], to = r.children[r.children.length - 1].map[1];
      for (let ln = from; ln < to; ln++) {
        const text = strip(lines[ln], ln === t.map[0]);
        out.push(ln === from ? m[0] + text : (text ? " ".repeat(indent) + text : ""));
      }
      if (r.extra) out.push("", ...r.extra);
    });
    edits.push([t.map[0], Math.max(...children.map((c) => c.map[1])), out]);
  }
  for (const [a, b, rep] of edits.sort((x, y) => y[0] - x[0])) lines.splice(a, b - a, ...rep);
  return lines.join("\n");
}

function splitMixedLists(body) {
  body = splitBilingualItems(body);
  const tokens = md.parse(body, {});
  const breaks = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "footnote_block_open") break;
    if (t.level !== 0 || (t.type !== "bullet_list_open" && t.type !== "ordered_list_open")) continue;
    let prev = null;
    for (let k = i + 1, depth = 1; k < tokens.length && depth > 0; k++) {
      const x = tokens[k];
      if (x.type === "list_item_open" && x.level === 1) {
        let end = k;
        for (let d = 0; end < tokens.length; end++) { d += tokens[end].nesting; if (d === 0) break; }
        const lang = itemLang(tokens.slice(k, end + 1));
        if (lang && prev && lang !== prev && x.map) breaks.push(x.map[0]);
        if (lang) prev = lang;
      }
      depth += x.nesting;
      if (depth === 0) i = k;
    }
  }
  if (!breaks.length) return body;
  const lines = body.split("\n");
  for (const ln of breaks.sort((a, b) => b - a)) lines.splice(ln, 0, "", LIST_BREAK, "");
  return lines.join("\n");
}

export function loadFulltext(file) {
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = m ? yaml.load(m[1]) || {} : {};
  const body = splitMixedLists(m ? m[2] : raw);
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
    if (t.level !== 0 || isListBreak(t)) { i++; continue; }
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
