// 内容加载、规范化与校验。
// 所有页面都只从这里拿数据；模板不直接读 content/ 目录。
// 设计原则：内容文件可以很空，空与非空由数据决定，模板负责把两种状态都排好。

import fs from "node:fs";
import path from "node:path";
import * as yaml from "js-yaml";
import MarkdownIt from "markdown-it";
import { loadFulltext } from "./fulltext.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CONTENT = path.join(ROOT, "content");

// typographer 关闭：不自动替换引号与破折号，原稿措辞与标点一律照录。
const md = new MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false });
const defaultLink = md.renderer.rules.link_open || ((t, i, o, e, s) => s.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet("href") || "";
  if (/^https?:\/\//.test(href)) tokens[idx].attrSet("rel", "noopener");
  return defaultLink(tokens, idx, options, env, self);
};

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------- 字段清单：用于发现拼写错误（未知字段只警告，不中断构建） ----------
const FIELDS = {
  person: ["slug", "name", "sort_key", "no", "listed", "draft", "status", "born", "died", "nationality", "roles", "summary", "topics", "portrait", "updated", "modules", "module_order", "specimen_note", "records", "memorial"],
  module: ["type", "title", "title_en", "description", "intro", "body", "sections", "entries", "forthcoming", "hidden", "draft", "inline_limit"],
  section: ["id", "title", "title_en", "intro", "body", "period", "entries", "forthcoming", "hidden", "draft", "display"],
  entry: {
    common: ["id", "draft", "topics", "note", "sources"],
    timeline: ["date", "end", "title", "body", "place"],
    principles: ["title", "body", "quotes"],
    quotes: ["text", "original", "lang", "translator", "source", "locator", "date", "context"],
    works: ["title", "title_original", "kind", "date", "publisher", "description", "url"],
    sources: ["title", "title_original", "author", "publisher", "date", "url", "archive_url", "kind", "primary", "accessed", "lang"],
    documents: ["date", "year", "title", "title_original", "author", "publisher", "url", "pages", "format", "cover", "summary", "excerpts", "featured", "lang", "rights", "companion"],
    prose: [],
  },
};

const ENTRY_TYPES = Object.keys(FIELDS.entry).filter((k) => k !== "common");

class Report {
  constructor() { this.errors = []; this.warnings = []; }
  error(where, msg) { this.errors.push(`${where}：${msg}`); }
  warn(where, msg) { this.warnings.push(`${where}：${msg}`); }
}

function readYaml(file) {
  const raw = fs.readFileSync(file, "utf8");
  try {
    return yaml.load(raw) ?? {};
  } catch (e) {
    throw new Error(`YAML 解析失败：${path.relative(ROOT, file)}\n${e.message}`);
  }
}

function readOptionalYaml(file, fallback) {
  return fs.existsSync(file) ? readYaml(file) ?? fallback : fallback;
}

function checkKeys(obj, allowed, where, report) {
  if (!obj || typeof obj !== "object") return;
  const unknown = Object.keys(obj).filter((k) => !allowed.includes(k));
  if (unknown.length) report.warn(where, `未知字段${unknown.map((k) => `「${k}」`).join("")}，请检查拼写或缩进（这些字段不会显示）`);
}

const isBlank = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);
const str = (v) => (isBlank(v) ? "" : String(v).trim());
const renderMd = (v) => (isBlank(v) ? "" : md.render(String(v)));
const renderInline = (v) => (isBlank(v) ? "" : md.renderInline(String(v)));
const pad = (n, w = 2) => String(n).padStart(w, "0");
// 站内媒体路径：content/media/ 下的相对路径 → /media/...；外链原样保留
const mediaUrl = (src) => (isBlank(src) ? "" : /^https?:/.test(src) ? String(src) : `/media/${String(src).replace(/^\/?(media\/)?/, "")}`);

function yearOf(date) {
  const m = str(date).match(/^(-?\d{1,4})/);
  return m ? Number(m[1]) : null;
}

// 日期原样保留字符串（"1930"、"1930-08"、"1930-08-30"），并给出中文显示。
function formatDate(date) {
  const s = str(date);
  if (!s) return "";
  const m = s.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/);
  if (!m) return s; // 如「约 1950 年代」，照录
  const [, y, mo, d] = m;
  if (d) return `${y} 年 ${Number(mo)} 月 ${Number(d)} 日`;
  if (mo) return `${y} 年 ${Number(mo)} 月`;
  return `${y} 年`;
}

// ---------- 站点级文件 ----------
function loadSite() {
  const site = readYaml(path.join(CONTENT, "site.yaml"));
  const envUrl = process.env.SITE_URL;
  site.url = (envUrl || site.url || "").replace(/\/+$/, "");
  return site;
}

function loadRegistry(report) {
  const reg = readYaml(path.join(CONTENT, "modules.yaml"));
  const list = reg.modules || [];
  const ids = new Set();
  for (const m of list) {
    const where = `content/modules.yaml › ${m.id}`;
    if (!ID_RE.test(m.id || "")) report.error(where, "模块 id 必须是小写字母、数字与连字符");
    if (ids.has(m.id)) report.error(where, "模块 id 重复");
    ids.add(m.id);
    if (!ENTRY_TYPES.includes(m.type)) report.error(where, `未知模块类型「${m.type}」，可选：${ENTRY_TYPES.join("、")}`);
  }
  return list;
}

// ---------- 人物文件 ----------
// 两种写法，均受支持：
//   content/people/<slug>.yaml                  —— 单文件（起步推荐）
//   content/people/<slug>/person.yaml           —— 目录写法，模块可拆成
//   content/people/<slug>/<模块 id>.yaml         同目录下的独立文件
function discoverPeopleFiles(report) {
  const dir = path.join(CONTENT, "people");
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith("_") || name.startsWith(".")) continue; // 以 _ 开头的文件视为草稿区，不参与构建
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isFile() && /\.ya?ml$/.test(name)) {
      out.push({ slug: name.replace(/\.ya?ml$/, ""), data: readYaml(full), where: `content/people/${name}` });
    } else if (stat.isDirectory()) {
      const main = ["person.yaml", "person.yml"].map((f) => path.join(full, f)).find((f) => fs.existsSync(f));
      if (!main) { report.warn(`content/people/${name}/`, "目录中没有 person.yaml，已跳过"); continue; }
      const data = readYaml(main);
      data.modules = data.modules || {};
      for (const f of fs.readdirSync(full).sort()) {
        if (!/\.ya?ml$/.test(f) || /^person\.ya?ml$/.test(f) || f.startsWith("_")) continue;
        const mid = f.replace(/\.ya?ml$/, "");
        if (data.modules[mid]) report.error(`content/people/${name}/${f}`, `模块「${mid}」同时写在 person.yaml 与独立文件中，请只保留一处`);
        data.modules[mid] = readYaml(path.join(full, f));
      }
      out.push({ slug: name, data, where: `content/people/${name}/`, dir: full });
    }
  }
  return out;
}

function normalizeSourceRef(raw, person, where, report) {
  if (isBlank(raw)) return null;
  if (typeof raw === "string") {
    return { ref: raw.trim() };
  }
  if (typeof raw === "object") {
    if (raw.ref) return { ref: str(raw.ref), locator: str(raw.locator) };
    if (isBlank(raw.title)) report.error(where, "内联出处至少需要 title");
    return { inline: true, title: str(raw.title), url: str(raw.url), publisher: str(raw.publisher), date: str(raw.date), locator: str(raw.locator) };
  }
  report.error(where, "出处格式无法识别");
  return null;
}

function normalizeEntry(raw, type, ctx, report) {
  const where = `${ctx.where} › ${ctx.moduleId}${ctx.sectionId ? " › " + ctx.sectionId : ""} › ${raw && raw.id ? raw.id : "(无 id)"}`;
  if (!raw || typeof raw !== "object") { report.error(where, "条目必须是一个对象"); return null; }
  checkKeys(raw, [...FIELDS.entry.common, ...(FIELDS.entry[type] || [])], where, report);
  if (raw.draft === true) return null;
  if (!ID_RE.test(str(raw.id))) report.error(where, "每条记录都需要稳定的 id（小写字母、数字、连字符），用作永久锚点");

  const e = {
    id: str(raw.id),
    type,
    anchor: `${ctx.moduleId}-${str(raw.id)}`,
    topics: Array.isArray(raw.topics) ? raw.topics.map(str) : [],
    noteHtml: renderInline(raw.note),
    sourceRefs: [],
  };
  const refs = Array.isArray(raw.sources) ? raw.sources : raw.sources ? [raw.sources] : [];
  e.sourceRefs = refs.map((r) => normalizeSourceRef(r, ctx.person, where, report)).filter(Boolean);

  switch (type) {
    case "timeline":
      if (isBlank(raw.title) && isBlank(raw.body)) report.error(where, "生平条目至少需要 title 或 body");
      Object.assign(e, { date: str(raw.date), end: str(raw.end), dateLabel: formatDate(raw.date), endLabel: formatDate(raw.end), title: str(raw.title), bodyHtml: renderMd(raw.body), place: str(raw.place) });
      break;
    case "principles":
      if (isBlank(raw.title)) report.error(where, "理念条目需要 title");
      Object.assign(e, { title: str(raw.title), bodyHtml: renderMd(raw.body), quoteRefs: (raw.quotes || []).map(str) });
      break;
    case "quotes": {
      if (isBlank(raw.text)) report.error(where, "语录需要 text（中文或原文照录）");
      const src = normalizeSourceRef(raw.source, ctx.person, where, report);
      if (!src) report.error(where, "语录必须注明出处（source）。无法确认出处的语录不收录");
      Object.assign(e, {
        text: str(raw.text),
        textHtml: renderMd(raw.text),
        original: str(raw.original),
        originalHtml: renderMd(raw.original),
        lang: str(raw.lang),
        translator: str(raw.translator),
        source: src,
        locator: str(raw.locator),
        date: str(raw.date),
        dateLabel: formatDate(raw.date),
        contextHtml: renderMd(raw.context),
      });
      break;
    }
    case "works":
      if (isBlank(raw.title)) report.error(where, "作品／经历条目需要 title");
      Object.assign(e, { title: str(raw.title), titleOriginal: str(raw.title_original), kind: str(raw.kind), date: str(raw.date), dateLabel: formatDate(raw.date), publisher: str(raw.publisher), descriptionHtml: renderMd(raw.description), url: str(raw.url) });
      break;
    case "sources":
      if (isBlank(raw.title)) report.error(where, "来源需要 title");
      if (raw.url && !/^(https?:\/\/|\/)/.test(str(raw.url))) report.warn(where, "url 建议以 https:// 开头");
      Object.assign(e, { title: str(raw.title), titleOriginal: str(raw.title_original), author: str(raw.author), publisher: str(raw.publisher), date: str(raw.date), dateLabel: formatDate(raw.date), url: str(raw.url), archiveUrl: str(raw.archive_url), kind: str(raw.kind), primary: raw.primary === true, accessed: str(raw.accessed), accessedLabel: formatDate(raw.accessed), lang: str(raw.lang) });
      break;
    case "documents": {
      if (isBlank(raw.title)) report.error(where, "文献需要 title");
      if (isBlank(raw.url)) report.warn(where, "文献建议附原件链接 url（一手来源优先）");
      const excerpts = (Array.isArray(raw.excerpts) ? raw.excerpts : []).map((x, i) => {
        if (!x || isBlank(x.zh)) report.error(`${where} › excerpts[${i}]`, "摘译需要 zh（中文译文）");
        if (x && isBlank(x.en)) report.warn(`${where} › excerpts[${i}]`, "摘译建议附 en（原文），供读者对照");
        return { zhHtml: renderMd(x?.zh), enHtml: renderMd(x?.en), locator: str(x?.locator) };
      });
      const year = str(raw.year) || (yearOf(raw.date) ? String(yearOf(raw.date)) : "");
      Object.assign(e, {
        date: str(raw.date), dateLabel: formatDate(raw.date), year,
        title: str(raw.title), titleOriginal: str(raw.title_original),
        author: str(raw.author), publisher: str(raw.publisher), url: str(raw.url),
        pages: raw.pages ? Number(raw.pages) : null, format: str(raw.format),
        cover: mediaUrl(raw.cover), summaryHtml: renderMd(raw.summary), excerpts,
        featured: raw.featured === true, lang: str(raw.lang) || "en", rights: str(raw.rights),
        companionId: str(raw.companion),
      });
      e.hasReading = Boolean(e.summaryHtml || excerpts.length);
      e.searchText = [e.title, e.titleOriginal, e.year, e.date, e.author].join(" ").toLowerCase();
      break;
    }
    default:
      break;
  }
  return e;
}

function normalizeModule(id, raw, reg, person, report, where) {
  raw = raw || {};
  const mWhere = `${where} › modules.${id}`;
  checkKeys(raw, FIELDS.module, mWhere, report);
  const type = raw.type || reg?.type;
  if (!ENTRY_TYPES.includes(type)) {
    report.error(mWhere, `模块类型无效：${type}。自定义模块必须写 type`);
    return null;
  }
  const ctx = { where, moduleId: id, person };
  const m = {
    id,
    type,
    title: str(raw.title) || reg?.title || id,
    titleEn: str(raw.title_en) || reg?.title_en || "",
    description: str(raw.description) || reg?.description || "",
    introHtml: renderMd(raw.intro),
    bodyHtml: renderMd(raw.body),
    forthcomingNote: str(raw.forthcoming) || reg?.forthcoming || "",
    hidden: raw.hidden === true,
    inlineLimit: Number(raw.inline_limit ?? reg?.inline_limit ?? 0) || 0,
    plannedSections: [],
    sections: [],
  };
  if (raw.draft === true) return null;

  const seenIds = new Set();
  const addEntries = (list, sectionId) => {
    const out = [];
    for (const r of list || []) {
      const e = normalizeEntry(r, type, { ...ctx, sectionId }, report);
      if (!e) continue;
      if (e.id && seenIds.has(e.id)) report.error(`${mWhere}`, `记录 id「${e.id}」在本模块内重复`);
      seenIds.add(e.id);
      out.push(e);
    }
    return out;
  };

  // 模块可直接挂条目（不分栏），也可分栏；两者可并存：直接条目排在最前、无栏目标题。
  if (Array.isArray(raw.entries) && raw.entries.length) {
    m.sections.push({ id: "", title: "", anonymous: true, introHtml: "", bodyHtml: "", entries: addEntries(raw.entries, ""), hidden: false });
  }
  const sectionIds = new Set();
  for (const s of raw.sections || []) {
    const sWhere = `${mWhere} › ${s?.id || "(栏目无 id)"}`;
    checkKeys(s, FIELDS.section, sWhere, report);
    if (!s || s.draft === true) continue;
    if (!ID_RE.test(str(s.id))) report.error(sWhere, "栏目需要 id（小写字母、数字、连字符）");
    if (sectionIds.has(s.id)) report.error(sWhere, "栏目 id 重复");
    sectionIds.add(s.id);
    if (isBlank(s.title)) report.error(sWhere, "栏目需要 title");
    const sec = {
      id: str(s.id),
      anchor: `${id}--${str(s.id)}`,
      title: str(s.title),
      titleEn: str(s.title_en),
      period: str(s.period),
      introHtml: renderMd(s.intro),
      bodyHtml: renderMd(s.body),
      entries: addEntries(s.entries, s.id),
      forthcomingNote: str(s.forthcoming),
      hidden: s.hidden === true,
      display: str(s.display) || "list",
    };
    if (!sec.hidden) { m.plannedSections.push(sec.title); m.sections.push(sec); }
  }
  if (!m.plannedSections.length && Array.isArray(reg?.sections)) m.plannedSections = reg.sections.map((x) => x.title);

  for (const sec of m.sections) {
    sec.isEmpty = sec.entries.length === 0 && !sec.bodyHtml;
  }
  m.sections = m.sections.filter((s) => !(s.anonymous && s.isEmpty));
  m.entryCount = m.sections.reduce((n, s) => n + s.entries.length, 0);
  m.isEmpty = m.entryCount === 0 && !m.bodyHtml && m.sections.every((s) => !s.bodyHtml);
  return m;
}

// 人物页内联展示：条目过多时截断，余下的在模块独立页完整呈现。
function buildPreview(m) {
  if (!m.inlineLimit || m.entryCount <= m.inlineLimit) {
    m.preview = m.sections;
    m.truncated = false;
    return;
  }
  let left = m.inlineLimit;
  m.preview = [];
  for (const s of m.sections) {
    if (left <= 0) break;
    const take = s.entries.slice(0, left);
    left -= take.length;
    m.preview.push({ ...s, entries: take, isEmpty: take.length === 0 && !s.bodyHtml, partial: take.length < s.entries.length });
  }
  m.truncated = true;
}

// 文献模块：每份文献一页；人物页内联只展示「精选」与封面带
function prepareDocuments(m, person, report) {
  const all = [];
  for (const s of m.sections) for (const e of s.entries) {
    e.url = `${m.url}${e.id}/`;
    e.sectionTitle = s.title;
    // 全文：content/people/<slug>/<模块 id>/<文献 id>.md（目录写法的人物才有）
    e.fulltext = person.dir ? loadFulltext(path.join(person.dir, m.id, `${e.id}.md`)) : null;
    if (e.fulltext) { e.hasReading = true; e.hasFulltext = true; }
    all.push(e);
  }
  const byId = new Map(all.map((e) => [e.id, e]));
  for (const e of all) if (e.companionId) {
    const c = byId.get(e.companionId);
    if (!c) report.error(`${person.where} › ${m.id} › ${e.id}`, `companion「${e.companionId}」不存在`);
    else e.companion = { url: c.url, title: c.title, hasFulltext: !!c.fulltext };
  }
  if (person.dir) {
    const dir = path.join(person.dir, m.id);
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith(".md") && !byId.has(f.slice(0, -3))) report.warn(`${person.where}${m.id}/${f}`, "全文文件没有对应的文献条目，不会显示");
  }
  const chrono = [...all].sort((a, b) => (a.date || a.year).localeCompare(b.date || b.year));
  chrono.forEach((e, i) => { e.prev = chrono[i - 1] ? { url: chrono[i - 1].url, title: chrono[i - 1].title } : null; e.next = chrono[i + 1] ? { url: chrono[i + 1].url, title: chrono[i + 1].title } : null; });
  m.docs = all;
  m.readingCount = all.filter((e) => e.hasReading).length;
  m.fulltextCount = all.filter((e) => e.hasFulltext).length;
  const limit = m.inlineLimit || 6;
  m.featuredDocs = all.filter((e) => e.featured).slice(0, limit);
  if (!m.featuredDocs.length) m.featuredDocs = all.filter((e) => e.hasReading).slice(0, limit);
  m.coverDocs = all.filter((e) => e.cover).slice(-10).reverse();
  m.sectionStats = m.sections.filter((s) => !s.anonymous).map((s) => ({ title: s.title, anchor: s.anchor, count: s.entries.length }));
}

function resolveSources(person, report) {
  const srcModule = person.modules.find((m) => m.type === "sources");
  const byId = new Map();
  if (srcModule) for (const s of srcModule.sections) for (const e of s.entries) {
    e.href = `${person.url}${srcModule.id}/#${e.anchor}`; // 被引用时指向来源模块独立页中的该条
    byId.set(e.id, e);
  }
  const resolve = (ref, where) => {
    if (!ref) return null;
    if (ref.inline) return ref;
    const hit = byId.get(ref.ref);
    if (!hit) {
      report.error(where, `找不到出处「${ref.ref}」。请先在来源模块中登记这条来源`);
      return null;
    }
    return { ...hit, locator: ref.locator || "", resolved: true };
  };
  for (const m of person.modules) {
    for (const s of m.sections) {
      for (const e of s.entries) {
        const where = `${person.where} › ${m.id} › ${e.id}`;
        e.sources = e.sourceRefs.map((r) => resolve(r, where)).filter(Boolean);
        if (e.type === "quotes" && e.source) {
          e.citation = resolve(e.source, where);
          if (e.citation && e.locator) e.citation = { ...e.citation, locator: e.locator };
        }
      }
    }
  }
  person.sourceIndex = byId;
}

function normalizePerson(file, registry, site, report, { basePath }) {
  const raw = file.data || {};
  const where = file.where;
  checkKeys(raw, FIELDS.person, where, report);
  if (raw.draft === true) return null;
  const slug = str(raw.slug) || file.slug;
  if (!ID_RE.test(slug)) report.error(where, `slug「${slug}」只能包含小写字母、数字与连字符（会成为网址）`);
  const name = raw.name || {};
  if (isBlank(name.zh) && isBlank(name.en)) report.error(where, "name.zh 与 name.en 至少填写一项");

  const born = raw.born || {};
  const died = raw.died || {};
  const status = str(raw.status); // living | deceased
  if (status && !["living", "deceased"].includes(status)) report.error(where, "status 只能是 living 或 deceased");
  const by = yearOf(born.date);
  const dy = yearOf(died.date);
  let lifespan = "";
  if (by && dy) lifespan = `${by}–${dy}`;
  else if (by && status === "living") lifespan = `${by}–`;
  else if (by) lifespan = `生于 ${by}`;

  const person = {
    slug,
    where,
    dir: file.dir || null,
    url: `${basePath}${slug}/`,
    name: { zh: str(name.zh), en: str(name.en), original: str(name.original) },
    displayName: str(name.zh) || str(name.en),
    sortKey: (str(raw.sort_key) || str(name.en) || slug).toLowerCase(),
    no: raw.no ? Number(raw.no) : null,
    noLabel: raw.no ? `No. ${pad(raw.no, 3)}` : "",
    listed: raw.listed !== false,
    status,
    born: { date: str(born.date), place: str(born.place), label: formatDate(born.date), year: by },
    died: { date: str(died.date), place: str(died.place), label: formatDate(died.date), year: dy },
    lifespan,
    nationality: str(raw.nationality),
    roles: (raw.roles || []).map(str).filter(Boolean),
    summaryHtml: renderInline(raw.summary),
    summary: str(raw.summary),
    topics: (raw.topics || []).map(str),
    portrait: raw.portrait && raw.portrait.src ? {
      src: mediaUrl(raw.portrait.src),
      alt: str(raw.portrait.alt),
      captionHtml: renderInline(raw.portrait.caption),
      credit: str(raw.portrait.credit),
      sourceUrl: str(raw.portrait.source_url),
      license: str(raw.portrait.license),
    } : null,
    updated: str(raw.updated),
    updatedLabel: formatDate(raw.updated),
    specimenNoteHtml: renderMd(raw.specimen_note),
    isDeceased: status === "deceased",
    memorial: raw.memorial && !isBlank(raw.memorial.text) ? {
      html: renderInline(raw.memorial.text),
      feature: raw.memorial.feature === true,
      sourceRef: str(raw.memorial.source),
    } : null,
    modules: [],
  };
  if (raw.memorial && status !== "deceased") report.warn(where, "memorial 仅用于已故人物（status: deceased）");
  if (raw.portrait && raw.portrait.src && isBlank(raw.portrait.alt)) report.error(where, "肖像需要 alt（图片替代文本）");

  const rawModules = raw.modules || {};
  const regById = new Map(registry.map((r) => [r.id, r]));
  const order = Array.isArray(raw.module_order) && raw.module_order.length
    ? raw.module_order
    : [...registry.filter((r) => r.default !== false).map((r) => r.id), ...Object.keys(rawModules).filter((k) => !regById.has(k) || regById.get(k).default === false)];
  for (const id of new Set(order)) {
    if (!ID_RE.test(id)) { report.error(where, `模块 id「${id}」格式无效`); continue; }
    const m = normalizeModule(id, rawModules[id], regById.get(id), person, report, where);
    if (m) person.modules.push(m);
  }
  for (const k of Object.keys(rawModules)) if (!order.includes(k)) report.warn(where, `模块「${k}」未出现在 module_order 中，不会显示`);

  resolveSources(person, report);
  if (person.memorial && person.memorial.sourceRef) {
    person.memorial.source = person.sourceIndex.get(person.memorial.sourceRef) || null;
    if (!person.memorial.source) report.error(where, `memorial.source「${person.memorial.sourceRef}」未在来源模块中登记`);
  }

  person.visibleModules = person.modules.filter((m) => !m.hidden);
  person.visibleModules.forEach((m, i) => {
    m.number = pad(i + 1);
    m.url = `${person.url}${m.id}/`;
    m.anchor = m.id;
    buildPreview(m);
    if (m.type === "documents") prepareDocuments(m, person, report);
  });
  person.entryCount = person.visibleModules.reduce((n, m) => n + m.entryCount, 0);
  person.publishedModules = person.visibleModules.filter((m) => !m.isEmpty).length;
  person.isEmpty = person.visibleModules.every((m) => m.isEmpty);

  // 样张专用：记录式样（仅样张使用，不进入任何索引）
  if (raw.records) {
    person.records = {};
    for (const [type, list] of Object.entries(raw.records)) {
      if (type === "prose") { person.records.prose = renderMd(list); continue; }
      person.records[type] = (list || []).map((r) => normalizeEntry(r, type, { where, moduleId: `specimen-${type}`, person }, report)).filter(Boolean);
    }
    const srcById = new Map((person.records.sources || []).map((s) => [s.id, s]));
    for (const list of Object.values(person.records)) {
      if (!Array.isArray(list)) continue;
      for (const e of list) {
        e.sources = e.sourceRefs.map((r) => (r.inline ? r : srcById.get(r.ref))).filter(Boolean);
        if (e.type === "quotes" && e.source) e.citation = e.source.inline ? e.source : { ...srcById.get(e.source.ref), locator: e.locator };
      }
    }
  }
  return person;
}

// ---------- 独立页面（凡例等）：content/pages/*.md ----------
function loadPages(report) {
  const dir = path.join(CONTENT, "pages");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith(".md") && !f.startsWith("_")).sort().map((f) => {
    const raw = fs.readFileSync(path.join(dir, f), "utf8");
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    const fm = m ? yaml.load(m[1]) || {} : {};
    const body = m ? m[2] : raw;
    const slug = f.replace(/\.md$/, "");
    if (!fm.title) report.error(`content/pages/${f}`, "页面需要 title");
    // 为二级标题加锚点并生成页内目次
    const toc = [];
    const html = renderMd(body).replace(/<h2>(.*?)<\/h2>/g, (_, inner) => {
      const id = `s${toc.length + 1}`;
      toc.push({ id, html: inner });
      return `<h2 id="${id}">${inner}</h2>`;
    });
    return {
      slug,
      toc,
      title: str(fm.title),
      titleEn: str(fm.title_en),
      description: str(fm.description),
      lead: str(fm.lead),
      url: str(fm.permalink) || `/${slug}/`,
      html,
    };
  });
}


// ---------- 网址迁移（跳转） ----------
// content/redirects.yaml 登记旧网址 → 新网址；src/redirect.njk 为每条生成静态跳转页。
// 校验：from / to 必须是以 / 开头、以 / 结尾的站内路径；from 不得与现有页面冲突；to 必须是存在的页面（或另一条跳转的终点，链式跳转会被拉直）。
const SRC = path.join(ROOT, "src");
function staticPermalinks() {
  const urls = new Set();
  (function walk(dir) {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (f.startsWith("_")) continue;
      if (fs.statSync(p).isDirectory()) { walk(p); continue; }
      if (!f.endsWith(".njk")) continue;
      const m = fs.readFileSync(p, "utf8").match(/^permalink:\s*["']?(\/[^"'\s{]*)["']?\s*$/m);
      if (m) urls.add(m[1]);
    }
  })(SRC);
  return urls;
}
function loadRedirects(report, knownUrls) {
  const file = "content/redirects.yaml";
  const raw = readOptionalYaml(path.join(CONTENT, "redirects.yaml"), {});
  const list = Array.isArray(raw) ? raw : raw.redirects || [];
  const PATH_RE = /^\/(?:[a-z0-9-]+\/)*$/;
  const out = [];
  const froms = new Map();
  list.forEach((r, i) => {
    const where = `${file} › 第 ${i + 1} 条`;
    if (!r || typeof r !== "object") { report.error(where, "每条跳转需要 from 与 to"); return; }
    const from = str(r.from), to = str(r.to);
    if (!PATH_RE.test(from)) { report.error(where, `from「${from}」须为站内路径，以 / 开头并以 / 结尾，只含小写字母、数字、连字符`); return; }
    if (!PATH_RE.test(to)) { report.error(where, `to「${to}」须为站内路径，以 / 开头并以 / 结尾`); return; }
    if (from === to) { report.error(where, "from 与 to 相同"); return; }
    if (knownUrls.has(from)) { report.error(where, `from「${from}」仍是现有页面，不能登记为跳转（先改掉原页面的网址）`); return; }
    if (froms.has(from)) { report.error(where, `from「${from}」重复登记（另见第 ${froms.get(from)} 条）`); return; }
    froms.set(from, i + 1);
    out.push({ from, to, title: str(r.title), date: str(r.date), note: str(r.note), where });
  });
  // 链式跳转拉直，并检查终点存在
  const byFrom = new Map(out.map((r) => [r.from, r]));
  for (const r of out) {
    let target = r.to; const seen = new Set([r.from]);
    while (byFrom.has(target)) {
      if (seen.has(target)) { report.error(r.where, "跳转形成循环"); target = null; break; }
      seen.add(target); target = byFrom.get(target).to;
    }
    if (target && !knownUrls.has(target)) report.error(r.where, `to「${r.to}」不是存在的页面`);
    r.to = target || r.to;
  }
  return out;
}

// ---------- 总装 ----------
export function loadArchive() {
  const report = new Report();
  const site = loadSite();
  const registry = loadRegistry(report);
  const topicsRaw = readOptionalYaml(path.join(CONTENT, "topics.yaml"), {});
  const changelogRaw = readOptionalYaml(path.join(CONTENT, "changelog.yaml"), {});

  const files = discoverPeopleFiles(report);
  const slugs = new Set();
  const all = [];
  for (const f of files) {
    const p = normalizePerson(f, registry, site, report, { basePath: "/people/" });
    if (!p) continue;
    if (slugs.has(p.slug)) report.error(f.where, `slug「${p.slug}」与其他人物重复`);
    slugs.add(p.slug);
    all.push(p);
  }

  const specimenFile = path.join(CONTENT, "specimen.yaml");
  let specimen = null;
  if (fs.existsSync(specimenFile)) {
    specimen = normalizePerson({ slug: "specimen", data: readYaml(specimenFile), where: "content/specimen.yaml" }, registry, site, report, { basePath: "/" });
    if (specimen) { specimen.isSpecimen = true; specimen.listed = false; }
  }

  const listed = all.filter((p) => p.listed).sort((a, b) => (a.no ?? 1e9) - (b.no ?? 1e9) || a.sortKey.localeCompare(b.sortKey));
  const nos = new Map();
  for (const p of all) if (p.no) { if (nos.has(p.no)) report.error(p.where, `编号 no: ${p.no} 与 ${nos.get(p.no)} 重复`); nos.set(p.no, p.where); }

  // 名录分组：人数较多时按排序键首字母分组；数量阈值见 site.yaml directory.group_threshold
  const threshold = site.directory?.group_threshold ?? 16;
  let groups = null;
  if (listed.length >= threshold) {
    const map = new Map();
    for (const p of [...listed].sort((a, b) => a.sortKey.localeCompare(b.sortKey))) {
      const k = (p.sortKey[0] || "#").toUpperCase();
      const key = /[A-Z]/.test(k) ? k : "#";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(p);
    }
    groups = [...map.entries()].map(([letter, people]) => ({ letter, people }));
  }

  // 模块独立页（所有人物 + 样张）
  const modulePages = [];
  for (const p of [...all, ...(specimen ? [specimen] : [])]) {
    p.visibleModules.forEach((m, i) => {
      modulePages.push({ person: p, module: m, prev: p.visibleModules[i - 1] || null, next: p.visibleModules[i + 1] || null });
    });
  }

  // 文献独立页
  const docPages = [];
  for (const p of [...all, ...(specimen ? [specimen] : [])]) {
    for (const m of p.visibleModules) if (m.type === "documents") for (const d of m.docs) docPages.push({ person: p, module: m, doc: d });
  }
  const memorials = listed.filter((p) => p.isDeceased && p.memorial && p.memorial.feature);

  // 来源总目：汇集已收录人物的全部来源
  const sourcesIndex = listed
    .map((p) => {
      const mod = p.visibleModules.find((m) => m.type === "sources");
      // 总目中多位人物同列一页，锚点加上人物前缀以免重复
      const entries = mod ? mod.sections.flatMap((s) => s.entries.map((e) => ({ ...e, anchor: `${p.slug}-${e.anchor}`, sectionTitle: s.title }))) : [];
      return { person: p, module: mod, entries };
    })
    .filter((g) => g.entries.length);

  // 主题：受控词表 + 人物与条目上的 topics
  const topics = (topicsRaw.topics || []).map((t) => ({ id: str(t.id), title: str(t.title), titleEn: str(t.title_en), descriptionHtml: renderInline(t.description), people: [], entries: [] }));
  const topicById = new Map(topics.map((t) => [t.id, t]));
  for (const p of listed) {
    for (const tid of p.topics) {
      const t = topicById.get(tid);
      if (!t) report.warn(p.where, `主题「${tid}」未在 content/topics.yaml 中登记`);
      else t.people.push(p);
    }
    for (const m of p.visibleModules) for (const s of m.sections) for (const e of s.entries) for (const tid of e.topics) {
      const t = topicById.get(tid);
      if (!t) report.warn(`${p.where} › ${m.id} › ${e.id}`, `主题「${tid}」未在 content/topics.yaml 中登记`);
      else t.entries.push({ person: p, module: m, entry: e });
    }
  }

  // 年代：按出生年代分组
  const eraMap = new Map();
  for (const p of listed) {
    if (!p.born.year) continue;
    const decade = Math.floor(p.born.year / 10) * 10;
    if (!eraMap.has(decade)) eraMap.set(decade, []);
    eraMap.get(decade).push(p);
  }
  const eras = [...eraMap.entries()].sort((a, b) => a[0] - b[0]).map(([decade, people]) => ({ decade, label: `${decade} 年代`, people: people.sort((a, b) => a.born.year - b.born.year) }));

  const changelog = (changelogRaw.entries || [])
    .filter((e) => e && e.draft !== true)
    .map((e) => ({ date: str(e.date), dateLabel: formatDate(e.date), title: str(e.title), html: renderInline(e.text), links: (e.links || []).map((l) => ({ label: str(l.label), url: str(l.url) })) }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const pages = loadPages(report);
  const knownUrls = new Set([
    ...staticPermalinks(),
    ...all.map((p) => p.url),
    ...(specimen ? [specimen.url] : []),
    ...modulePages.map((mp) => mp.module.url),
    ...docPages.map((dp) => dp.doc.url),
    ...pages.map((pg) => pg.url),
  ]);
  const redirects = loadRedirects(report, knownUrls);

  return {
    site,
    registry,
    pages,
    redirects,
    people: listed,
    allPeople: all,
    groups,
    specimen,
    modulePages,
    docPages,
    memorials,
    sourcesIndex,
    sourceCount: sourcesIndex.reduce((n, g) => n + g.entries.length, 0),
    topics,
    eras,
    changelog,
    lastUpdated: changelog[0] || null,
    report,
  };
}

export { renderMd, renderInline, formatDate };
