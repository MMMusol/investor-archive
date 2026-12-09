// 构建后检查站内链接与锚点：npm run build && npm run check:links
// 只检查站内（以 / 或 # 开头的）链接；外部链接不在此检查。
import fs from "node:fs";
import path from "node:path";

const OUT = "_site";
const prefix = (process.env.PATH_PREFIX || "/").replace(/\/?$/, "/");
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (p.endsWith(".html")) files.push(p);
  }
})(OUT);

const ids = new Map();
// 跳转页（由 content/redirects.yaml 生成，<body data-redirect-to>）：单独核对目标，并禁止站内链接继续指向旧地址
const redirects = new Map();
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  ids.set(f, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  const r = html.match(/data-redirect-to="([^"]+)"/);
  if (r) redirects.set(f, r[1]);
}
const toFile = (urlPath) => {
  let p = decodeURI(urlPath);
  if (!p.startsWith(prefix)) return null;
  p = path.join(OUT, p.slice(prefix.length));
  if (p.endsWith(path.sep) || !path.extname(p)) p = path.join(p, "index.html");
  return p;
};

let broken = 0;
for (const [f, to] of redirects) {
  const target = path.join(OUT, to.replace(/^\//, ""), "index.html");
  if (!fs.existsSync(target)) { console.log(`✗ 跳转页 ${f} → ${to}（目标页面不存在）`); broken++; }
  else if (redirects.has(target)) { console.log(`✗ 跳转页 ${f} → ${to}（目标本身又是跳转页）`); broken++; }
}
for (const f of files) {
  const html = fs.readFileSync(f, "utf8");
  for (const [, href] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (/^(https?:|mailto:|data:)/.test(href)) continue;
    const [p0, hash] = href.split("#");
    const p = p0.split("?")[0];
    const target = p ? toFile(p) : f;
    if (!target || !fs.existsSync(target)) { console.log(`✗ ${f} → ${href}（页面不存在）`); broken++; continue; }
    if (redirects.has(target) && !redirects.has(f)) { console.log(`✗ ${f} → ${href}（指向已迁移的旧地址，请改为新地址）`); broken++; continue; }
    if (hash && target.endsWith(".html") && !ids.get(target)?.has(decodeURIComponent(hash))) {
      console.log(`✗ ${f} → ${href}（锚点不存在）`); broken++;
    }
  }
}
console.log(broken ? `\n共 ${broken} 处站内链接需要修正。` : `站内链接与锚点全部可达（${files.length} 个页面，其中跳转页 ${redirects.size} 个，目标均存在）。`);
process.exit(broken ? 1 : 0);
