// 文献页巡检：npm run build && npm run audit
// 逐页检查：有无全文或指向全文的卡片、中英配对是否正常、是否残留未渲染的标记。
import fs from "node:fs";
import path from "node:path";
import { loadArchive } from "../lib/content.js";

const a = loadArchive();
let problems = 0, pages = 0;
const note = (p, msg) => { problems++; console.log(`✗ ${p}：${msg}`); };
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
    if (f.zhChars < f.enWords * 0.5) note(d.url, `中文字数（${f.zhChars}）相对英文词数（${f.enWords}）偏少，可能缺译`);
  } else if (!d.companion && !/年报|关于本件/.test(text)) note(d.url, "既无全文，也无指向全文的说明");
  if (/&amp;(amp|lt|gt|quot);/.test(html)) note(d.url, "存在重复转义的字符");
  if (/&lt;\/?(br|u|sup|p|center)\b/i.test(main)) note(d.url, "存在未渲染的 HTML 标签");
  if (/\[\^[^\]]+\](?!:)/.test(text)) note(d.url, "存在未渲染的脚注标记");
  if (/(^|\s)\*\*[^*\s\n][^*\n]{0,80}\*\*/.test(text)) note(d.url, "存在未渲染的粗体标记");
}
console.log(problems ? `\n共 ${pages} 页，发现 ${problems} 处问题。` : `文献页巡检通过（${pages} 页）。`);
process.exit(problems ? 1 : 0);
