// 文献页巡检：npm run build && npm run audit
// 逐页检查：有无全文或指向全文的卡片、中英配对是否正常、是否残留未渲染的标记。
import fs from "node:fs";
import path from "node:path";
import { loadArchive } from "../lib/content.js";

const a = loadArchive();
let problems = 0, pages = 0;
const note = (p, msg) => { problems++; console.log(`✗ ${p}：${msg}`); };
// 同一个渲染出的列表里既有中文项又有英文项：多为中英两个列表被合并，英文会跑进中文栏
const CJK2 = /[\u3400-\u9fff\uf900-\ufaff]/g;
const mixedLists = (html) => {
  let n = 0;
  for (const [, inner] of html.matchAll(/<(?:ul|ol)\b[^>]*>([\s\S]*?)<\/(?:ul|ol)>/g)) {
    const langs = new Set();
    for (const [, li] of inner.matchAll(/<li\b[^>]*>([\s\S]*?)(?=<li\b|$)/g)) {
      const t = li.replace(/<[^>]+>/g, " ").trim();
      if (!t) continue;
      langs.add((t.match(CJK2) || []).length >= 2 ? "zh" : "en");
    }
    if (langs.size > 1) n++;
  }
  return n;
};
for (const dp of a.docPages) {
  const d = dp.doc;
  const file = path.join("_site", d.url, "index.html");
  pages++;
  if (!fs.existsSync(file)) { note(d.url, "页面未生成"); continue; }
  const html = fs.readFileSync(file, "utf8");
  const main = html.split('class="reader-main"')[1] || "";
  const text = main.replace(/<[^>]+>/g, " ");
  if (!d.url && !d.companion) note(d.url, "缺原件链接");
  if (d.fulltext) {
    const f = d.fulltext;
    const singles = f.blocks.filter((b) => b.kind === "single");
    if (f.pairs < 3 && f.zhChars < 300) note(d.url, `全文过短（${f.pairs} 对、${f.zhChars} 字）`);
    if (singles.filter((b) => b.lang === "zh").length > f.pairs * 0.25 + 3) note(d.url, `未配上原文的中文段落偏多（${singles.filter((b) => b.lang === "zh").length}）`);
    const mixed = f.blocks.filter((b) => b.kind !== "footnotes").reduce((n, b) => n + mixedLists([b.html, b.zh, b.en].filter(Boolean).join("")), 0);
    if (mixed) note(d.url, `有 ${mixed} 个列表混有中文项与英文项（中英列表被合并，英文会进入中文栏）`);
    // 列表项里的段落进错了栏：中文栏的列表段落是英文，或英文栏的列表段落是中文（多为同一列表项里中英两段）
    const strayParas = (html, want) => [...(html || "").matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)]
      .flatMap(([, li]) => [...li.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((p) => p[1]).concat(/<p>/.test(li) ? [] : [li]))
      .map((t) => t.replace(/<[^>]+>/g, " ").trim())
      .filter((t) => (want === "zh" ? (t.match(CJK2) || []).length < 2 && /[A-Za-z]{3,}.*[A-Za-z]{3,}.*[A-Za-z]{3,}/.test(t) : (t.match(CJK2) || []).length >= 2)).length;
    const stray = f.blocks.reduce((n, b) => n + (b.kind === "pair" ? strayParas(b.zh, "zh") + strayParas(b.en, "en") : b.kind === "single" ? strayParas(b.html, b.lang) : 0), 0);
    if (stray) note(d.url, `有 ${stray} 个列表段落进错了语种栏（同一列表项里写了中英两段）`);
    if (f.zhChars < f.enWords * 0.5) note(d.url, `中文字数（${f.zhChars}）相对英文词数（${f.enWords}）偏少，可能缺译`);
  } else if (!d.companion && !/年报|关于本件/.test(text)) note(d.url, "既无全文，也无指向全文的说明");
  if (/&amp;(amp|lt|gt|quot);/.test(html)) note(d.url, "存在重复转义的字符");
  if (/&lt;\/?(br|u|sup|p|center)\b/i.test(main)) note(d.url, "存在未渲染的 HTML 标签");
  if (/\[\^[^\]]+\](?!:)/.test(text)) note(d.url, "存在未渲染的脚注标记");
  if (/(^|\s)\*\*[^*\s\n][^*\n]{0,80}\*\*/.test(text)) note(d.url, "存在未渲染的粗体标记");
}
console.log(problems ? `\n共 ${pages} 页，发现 ${problems} 处问题。` : `文献页巡检通过（${pages} 页）。`);
process.exit(problems ? 1 : 0);
