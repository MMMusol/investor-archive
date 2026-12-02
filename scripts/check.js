// 只校验内容、不构建：npm run check
// 列出所有错误（会阻止构建）与提示（不阻止构建），并给出当前收录概况。
import { loadArchive } from "../lib/content.js";

try {
  const a = loadArchive();
  const { errors, warnings } = a.report;
  console.log(`人物 ${a.allPeople.length} 位（名录中 ${a.people.length} 位）· 模块登记 ${a.registry.length} 个 · 来源 ${a.sourceCount} 条 · 刊记 ${a.changelog.length} 条`);
  for (const p of a.allPeople) {
    const filled = p.visibleModules.filter((m) => !m.isEmpty).map((m) => `${m.title}(${m.entryCount})`);
    console.log(`  - ${p.slug}${p.listed ? "" : "（不入名录）"}：${filled.length ? filled.join("、") : "全部模块敬请期待"}`);
  }
  if (warnings.length) console.log("\n提示：\n  " + warnings.join("\n  "));
  if (errors.length) {
    console.error("\n错误：\n  " + errors.join("\n  "));
    process.exit(1);
  }
  console.log("\n内容校验通过。");
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
