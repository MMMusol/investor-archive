// 生成 /assets/fonts.css：读取 @fontsource 的样式表，只保留 woff2，并改写为站内路径。
import fs from "node:fs";
import path from "node:path";

const SHEETS = [
  "@fontsource/noto-serif-sc/400.css",
  "@fontsource/noto-serif-sc/600.css",
  "@fontsource/newsreader/latin-400.css",
  "@fontsource/newsreader/latin-ext-400.css",
  "@fontsource/newsreader/latin-400-italic.css",
  "@fontsource/newsreader/latin-ext-400-italic.css",
  "@fontsource/newsreader/latin-600.css",
  "@fontsource/newsreader/latin-ext-600.css",
];

export const data = { permalink: "/assets/fonts.css", eleventyExcludeFromCollections: true };

export function render() {
  const header = "/* 字体：Noto Serif SC（思源宋体，SIL OFL 1.1）· Newsreader（Production Type，SIL OFL 1.1）。经 @fontsource 自托管。 */\n";
  return header + SHEETS.map((rel) => {
    const css = fs.readFileSync(path.join("node_modules", rel), "utf8");
    return css
      .replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, "")
      .replace(/url\(\.\/files\//g, "url(./fonts/");
  }).join("\n");
}
