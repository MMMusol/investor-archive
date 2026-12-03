// Eleventy 配置。内容在 content/，模板在 src/，输出到 _site/。
import { HtmlBasePlugin } from "@11ty/eleventy";
import { loadArchive } from "./lib/content.js";
import { writeIcons } from "./lib/icons.js";

// 字体：从 @fontsource 自托管（不依赖第三方字体 CDN，境内外均可访问）。
// 中文衬线只取两档字重，按 unicode-range 切片，浏览器只下载页面用到的字。
const FONT_FILES = [
  "node_modules/@fontsource/noto-serif-sc/files/*-400-normal.woff2",
  "node_modules/@fontsource/noto-serif-sc/files/*-600-normal.woff2",
  "node_modules/@fontsource/newsreader/files/newsreader-{latin,latin-ext}-{400,600}-normal.woff2",
  "node_modules/@fontsource/newsreader/files/newsreader-{latin,latin-ext}-400-italic.woff2",
];

export default function (eleventyConfig) {
  eleventyConfig.addPlugin(HtmlBasePlugin);

  // 内容数据：构建时加载一次，校验不通过则中止构建并列出问题。
  eleventyConfig.addGlobalData("archive", () => {
    const archive = loadArchive();
    const { errors, warnings } = archive.report;
    if (warnings.length) console.warn("\n[内容提示]\n  " + warnings.join("\n  ") + "\n");
    if (errors.length) throw new Error("\n[内容错误] 请修正后再构建：\n  " + errors.join("\n  ") + "\n");
    return archive;
  });
  // 图标在构建后生成（见 lib/icons.js），仓库中不放二进制文件
  eleventyConfig.on("eleventy.after", ({ dir }) => writeIcons(dir.output));

  eleventyConfig.addGlobalData("buildTime", () => new Date());
  eleventyConfig.addWatchTarget("./content/");
  eleventyConfig.addWatchTarget("./lib/");

  for (const glob of FONT_FILES) eleventyConfig.addPassthroughCopy({ [glob]: "assets/fonts" });
  eleventyConfig.addPassthroughCopy({ "src/assets/static": "/" });
  eleventyConfig.addPassthroughCopy({ "src/assets/js": "assets" });
  eleventyConfig.addPassthroughCopy({ "node_modules/vanilla-tilt/dist/vanilla-tilt.min.js": "assets/vendor/vanilla-tilt.min.js" });
  eleventyConfig.addPassthroughCopy({ "content/media": "media" });

  // ---- 过滤器 ----
  eleventyConfig.addFilter("absoluteUrl", (url, base) => {
    try { return new URL(url.replace(/^\//, ""), base.replace(/\/?$/, "/")).href; } catch { return url; }
  });
  eleventyConfig.addFilter("limit", (arr, n) => (Array.isArray(arr) ? arr.slice(0, n) : arr));
  eleventyConfig.addFilter("isoDate", (d) => new Date(d).toISOString().slice(0, 10));
  eleventyConfig.addFilter("cnDate", (d) => {
    const x = new Date(d);
    return `${x.getFullYear()} 年 ${x.getMonth() + 1} 月 ${x.getDate()} 日`;
  });
  // 静态资源版本号（构建时间戳），用于让浏览器在更新后立即取用新样式
  eleventyConfig.addFilter("version", (d) => new Date(d).getTime().toString(36));
  eleventyConfig.addFilter("pad", (n, w = 2) => String(n).padStart(w, "0"));
  eleventyConfig.addFilter("isActive", (pageUrl, navUrl) => navUrl !== "/" && pageUrl.startsWith(navUrl));
  eleventyConfig.addFilter("stripTags", (s) => String(s || "").replace(/<[^>]+>/g, ""));
  // 把数字包进 .num，以 Newsreader 等宽数字排印；先转义，确保安全
  eleventyConfig.addFilter("nums", (v) =>
    String(v ?? "")
      .replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
      .replace(/\d+/g, '<span class="num">$&</span>'));
  eleventyConfig.addFilter("json", (v) => JSON.stringify(v));

  return {
    dir: { input: "src", includes: "_includes", data: "_data", output: "_site" },
    // GitHub Pages 项目站点位于 /<仓库名>/ 之下；部署工作流会设置 PATH_PREFIX
    pathPrefix: process.env.PATH_PREFIX || "/",
    templateFormats: ["njk", "11ty.js"],
    htmlTemplateEngine: "njk",
  };
}
