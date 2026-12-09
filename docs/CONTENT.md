# 内容约定

本文件是编辑与同步馆藏稿时的依据。模板与样式不必改动；一切增补都发生在 `content/` 目录里。

---

## 一、层级

```
全站            content/site.yaml           站名、导航、界面文案
 └ 模块登记表    content/modules.yaml        每个人物有哪些大模块、什么次序
   └ 人物        content/people/<slug>.yaml  一人一份文件
     └ 模块      modules.<模块 id>            简介、生平、理念与方法、语录……
       └ 栏目    sections[]                  生平按时期、语录按主题、来源按类别
         └ 记录  entries[]                   一段事件、一条语录、一件作品、一条来源
```

每一层都可以**单独存在、单独为空、单独上线**：

| 层级 | 为空时 | 有内容时 |
| --- | --- | --- |
| 名录 | 「首批人物条目编订中 · 敬请期待」 | 列出所有 `listed: true` 的人物 |
| 人物 | 卷首 + 目次 + 全部模块的预告 | 卷首信息按已填字段显示 |
| 模块 | 标题、说明、拟设栏目、「敬请期待」 | 导语、正文、各栏目 |
| 栏目 | 栏目标题 + 一行「敬请期待」 | 记录列表 |
| 记录 | 不存在即不显示 | 按记录类型排版，带永久锚点 |

## 二、网址

网址由内容自动生成，一经发布不要改动 `slug` 与各级 `id`：

| 对象 | 网址 |
| --- | --- |
| 人物 | `/people/<slug>/` |
| 模块（独立页） | `/people/<slug>/<模块 id>/` |
| 栏目 | `/people/<slug>/<模块 id>/#<模块 id>--<栏目 id>` |
| 记录 | `/people/<slug>/<模块 id>/#<模块 id>-<记录 id>` |
| 条目样张 | `/specimen/` |
| 索引 | `/indexes/`、`/indexes/sources/`、`/indexes/topics/`、`/indexes/eras/` |
| 独立页面 | `/<文件名>/`（来自 `content/pages/*.md`） |

人物页内联展示各模块；当某模块记录多于 `inline_limit`，人物页只显示前若干条，并链接到模块独立页。模块独立页永远完整。

`id` 规则：小写字母、数字与连字符，如 `letter-1965`、`on-risk`。同一模块内记录 `id` 不得重复。

## 三、人物文件

完整字段见 `content/people/_template.yaml`（以下划线开头，不参与构建）。最小可用的人物文件只有姓名：

```yaml
# content/people/warren-buffett.yaml
name:
  zh: 沃伦·巴菲特
  en: Warren Buffett
no: 1
```

保存后，名录自动出现该人物，人物页的六个模块全部以「敬请期待」呈现。

| 字段 | 说明 |
| --- | --- |
| `name.zh` / `name.en` / `name.original` | 至少填一项；中文名间隔号用「·」 |
| `no` | 馆藏编号（整数），决定名录次序，不可重复 |
| `listed` | `false` 时生成页面但不进名录、索引与 sitemap |
| `draft` | `true` 时整份文件不上线 |
| `status` | `living` / `deceased`；不确定就不写 |
| `born` / `died` | `date`（`1930`、`1930-08`、`1930-08-30` 或照录文字）、`place` |
| `nationality`、`roles` | 卷首信息栏 |
| `summary` | 一句话简述，用于名录与卷首导语 |
| `topics` | 主题 id 列表（先在 `content/topics.yaml` 登记） |
| `sort_key` | 名录分组与排序键，默认取英文名 |
| `updated` | 条目更新日期 |
| `portrait` | `src`（相对 `content/media/`）、`alt`（必填）、`caption`、`credit`、`source_url`、`license` |
| `module_order` | 可选：为此人自定模块次序（列出模块 id） |

### 拆分写法（条目变大以后）

一份文件写到很长时，可以改成目录写法，按模块拆分。两种写法效果相同，网址不变：

```
content/people/warren-buffett/
  person.yaml        # 人物信息（以及尚未拆出的模块）
  quotes.yaml        # 内容即 modules.quotes 的值
  sources.yaml       # 内容即 modules.sources 的值
```

同一模块不能同时写在 `person.yaml` 和独立文件中，构建会报错提醒。

## 四、模块与栏目

模块的字段：

| 字段 | 说明 |
| --- | --- |
| `intro` | 模块导语（Markdown） |
| `body` | 模块正文（Markdown），主要用于简介这类 `prose` 模块 |
| `sections` | 栏目列表 |
| `entries` | 不分栏时直接挂记录（排在所有栏目之前、不显示栏目标题） |
| `forthcoming` | 覆盖该模块空位时的预告语 |
| `hidden` | `true`：结构保留、页面暂不展开（不进目次） |
| `draft` | `true`：整个模块不上线 |
| `inline_limit` | 覆盖人物页内联条数 |
| `title` / `title_en` / `description` | 覆盖登记表中的默认值（一般不需要） |

栏目的字段：`id`（必填）、`title`（必填）、`title_en`、`period`（如 `1930–1950`，生平用）、`intro`、`body`、`entries`、`forthcoming`、`hidden`、`draft`。

**栏目可以先建、后填**：写了 `id` 与 `title` 但没有 `entries` 的栏目，页面显示栏目标题和一行「敬请期待」。模块完全没有记录时，已建的栏目标题会作为「本栏将分：……」的预告出现。

## 五、记录

所有记录共有的字段：`id`（必填）、`sources`（来源 id 列表，或内联 `{ title, url }`）、`topics`、`note`（编者注，行内 Markdown）、`draft`。

### 生平事件 · `timeline`

| 字段 | 说明 |
| --- | --- |
| `date` | 事件日期，照稿 |
| `end` | 结束日期（起止型事件） |
| `title` | 事件标题 |
| `body` | 正文（Markdown） |
| `place` | 地点 |

`title` 与 `body` 至少一项。

### 理念 · `principles`

`title`（必填）、`body`、`quotes`（相关语录 id）、`sources`。

### 语录 · `quotes`

| 字段 | 说明 |
| --- | --- |
| `text` | 必填。页面主文：中文译文，或原文照录 |
| `original` | 原文 |
| `lang` | 原文语言代码（默认 `en`）；没有 `original` 时表示 `text` 的语言 |
| `translator` | 译者；本站自译写「本站译」 |
| `source` | **必填**。来源 id，或内联 `{ title, url, publisher, date }` |
| `locator` | 页码、段落、时间点 |
| `date` | 原话日期 |
| `context` | 语境说明 |

没有出处的语录不能通过构建。这是刻意的：无法查考出处的语录，本站不收。

### 作品与经历 · `works`

`title`（必填）、`title_original`、`kind`（著作、信件、机构、基金、经历……）、`date`、`publisher`、`description`、`url`、`sources`。

### 来源 · `sources`

| 字段 | 说明 |
| --- | --- |
| `id` | 必填。其他记录以此引用 |
| `title` | 必填 |
| `title_original` | 原文标题 |
| `author`、`publisher`、`date` | 书目信息 |
| `url` | 原始页面；优先本人或机构官网 |
| `archive_url` | 存档链接 |
| `kind` | 股东信、演讲、访谈、报道…… |
| `primary` | `true` 表示一手来源，页面标「一手」 |
| `accessed` | 访问日期 |
| `note` | 说明 |

其他记录写 `sources: [letter-1965]` 或 `source: letter-1965` 时，页面上的「依据」会链接到来源模块中的这一条；引用了不存在的来源 id，构建会报错。

### 文献 · `documents`

用于本人的信件、报告、演讲与访谈。每条文献会生成独立页面 `/people/<slug>/<模块 id>/<记录 id>/`：中文导读为主体，摘译可展开对照原文，「阅读原件」指向一手来源。

| 字段 | 说明 |
| --- | --- |
| `id`、`title` | 必填。`title` 用中文，如「2024 年致股东信」 |
| `title_original` | 原文标题 |
| `year` | 列表左侧显示的年份（股东信用业务年度） |
| `date` | 落款日期 |
| `author`、`publisher` | 作者；原件所在网站或存档机构 |
| `url` | 原件链接，一手来源优先 |
| `pages`、`format` | 原件页数、格式（PDF / HTML / 扫描 PDF） |
| `cover` | 封面图（相对 `content/media/`）；没有就不写，页面自动排成文字封面 |
| `summary` | 中文导读（Markdown） |
| `excerpts` | 摘译列表：`zh`（必填，本站译文）、`en`（原文）、`locator`（页码或小节） |
| `featured` | `true` 时在人物页「精选导读」中展示 |
| `rights` | 版权说明 |

栏目上写 `display: covers`，该栏会以封面墙呈现（适合年报、书籍）。文献目录很长时，建议把模块拆到 `content/people/<slug>/documents.yaml`。

**补一篇导读**：找到该文献条目，加上 `summary` 与 `excerpts`，它会自动出现「中文导读」标记，并计入人物页的导读数。

#### 全文（中英对照）

每份文献可以有一份全文文件：`content/people/<slug>/<模块 id>/<文献 id>.md`（仅目录写法的人物）。有全文时，文献页以中文全文为主体，读者可一键切换「中英对照」，每段中文下方显示对应原文；左栏提供本篇目录与「查看原页」。

```markdown
---
title_original: 2024 Letter to Berkshire Shareholders
credits:
  - 中文翻译：某某
  - 校译：某某
translation_source: pzponge/Yestoday        # 本站自译写「本站译」
translation_source_url: https://github.com/...
translation_license: GPL-3.0
---

英文段落。

对应的中文段落。

## 小节标题（可中英并列）

英文段落……
```

- 中英段落交替排列即可，先英后中或先中后英都能自动识别；表格、列表、脚注（`[^1]`）照常书写。
- 列表也照常书写：英文列表后接中文列表（同一符号、隔一空行），或在同一列表项里先写英文段、再缩进写中文段，都可以。Markdown 本会把相邻的同符号列表合成一个列表，构建时会自动按语种拆开：各自成列表、保留原编号，中文栏只出现中文列表，英文列表在「中英对照」时出现在对应中文下方。`npm run audit` 会把仍混有中英项的列表、或进错语种栏的列表段落列为问题。
- 只放行 `<br>`、`<u>`、`<sup>`、`<sub>` 等少数内联标签，其余 HTML 会被转义。
- 年报等以数据为主的文献可不放全文，用 `companion: <文献 id>` 指向对应的全文信件。
- 构建后运行 `npm run audit`，逐页检查全文是否完整、有无漏配原文或未渲染的标记。

## 已故人物与纪念

```yaml
status: deceased
died:
  date: 2026-12-01
memorial:
  text: 一句纪念语（依据讣告原文）
  source: 来源模块中讣告的 id
  feature: true        # 在首页「纪念」栏展示
```

已故人物的肖像自动以黑白呈现，名录中附「纪念」标记。

## 图片

肖像与封面放在 `content/media/people/<slug>/`。用 git 推送时可直接放 JPG/PNG；若经只能写文本的接口同步，可把 JPG 以 base64 包进同名 SVG（现有巴菲特的肖像与封面即如此），页面用法完全相同。肖像务必写明来源与授权（`credit`、`source_url`、`license`），优先使用公有领域或开放授权的图片。

## 网址迁移（跳转）

网址一经发布原则上不改。确需更改（如改正文献 id、人物 slug）时：

1. 在内容文件里改成新 id，并更新站内所有引用（companion、刊记 links 等）。
2. 在 `content/redirects.yaml` 登记一条：

```yaml
redirects:
  - from: /people/ray-dalio/documents/how-the-economic-machine-works/   # 旧网址
    to: /people/ray-dalio/documents/productivity-and-structural-reform/  # 新网址
    title: 生产率与结构性改革：国家为何成功或失败（全书）               # 可选，显示在兜底链接上
    date: 2026-12-09
```

构建时 `src/redirect.njk` 为每条生成一张静态跳转页（放在旧网址处）：`meta refresh` 与 `location.replace` 脚本跳到新地址（自动带子路径前缀，脚本保留 `#锚点` 与查询串），并有 `canonical`、`noindex` 与一条「此页已移至……」的可点击链接兜底。跳转页不进 sitemap，也不进站内集合。

- 两端都写站内路径，不含 `/investor-archive/` 之类的子路径前缀，以 `/` 开头和结尾。
- `npm run check`：`from` 若仍是现有页面、`to` 若不存在、重复或成环，都会报错；链式跳转（A→B→C）会自动拉直为 A→C。
- `npm run check:links`：核对每张跳转页的目标存在，并把站内仍指向旧地址的链接列为错误。
- 已登记的跳转不要删除，以免外部旧链接失效。

## 六、日常操作

### 新增一位人物
1. 复制 `content/people/_template.yaml` 为 `content/people/<slug>.yaml`。
2. 填姓名与已确认的字段，删去用不到的部分。
3. `npm run check` → `npm start` 预览。
4. 在 `content/changelog.yaml` 追加一条刊记。

### 给已有人物补一个模块
在该人物文件的 `modules:` 下写上模块 id 与内容即可，例如补「简介」：

```yaml
modules:
  overview:
    body: |
      （依馆藏稿照录的简介正文）
```

模块的位置、编号与标题由登记表决定，不必改模板。

### 往模块里加一条记录
找到对应栏目的 `entries:`，追加一项。例：在「论风险」栏目下加一条语录：

```yaml
modules:
  quotes:
    sections:
      - id: on-risk
        title: 论风险
        entries:
          - id: risk-1993          # 新增这一项
            text: （照录）
            original: （原文照录）
            source: letter-1993     # 先在 sources 模块登记这条来源
            locator: p. 12
```

### 新增一个栏目
在模块的 `sections:` 下加 `{ id, title }`。先不填 `entries` 也可以，页面会显示该栏目的「敬请期待」。

### 新增一个所有人通用的模块
在 `content/modules.yaml` 追加一项（`id`、`type`、`title`、`title_en`、`description`、`forthcoming`）。所有人物页立即出现该模块的预告，无需逐一修改人物文件。若只想给个别人加，写 `default: false`，再在需要的人物文件里写出该模块。

自定义模块不必登记：在人物文件里写 `modules.<新 id>` 并给出 `type` 与 `title`，它会排在登记模块之后（或用 `module_order` 指定次序）。

### 让某处保持「敬请期待」
什么都不写即可。若要换一句预告语，在模块或栏目上写 `forthcoming: ……`。语气请保持预告式，像刊物预告下一期，避免「暂无」「待定」「施工中」之类的词。

### 暂时收起某一层
- 不想让它出现在页面上，但保留结构：`hidden: true`（模块、栏目）。
- 写好了但还不上线：`draft: true`（人物、模块、栏目、记录）。

### 新增一个主题
在 `content/topics.yaml` 登记 `{ id, title, title_en, description }`，再在人物或记录的 `topics` 中引用。主题索引自动生成。

### 新增一个独立页面
在 `content/pages/` 下新建 `<名称>.md`，写好 front matter（`title`、`title_en`、`description`、`lead`），即生成 `/<名称>/`。若要进导航，在 `content/site.yaml` 的 `nav` 中加一项。

## 七、校验

`npm run check` 会列出：

- **错误**（阻止构建）：缺少 `id` 或 `title`、`id` 重复或格式不对、语录无出处、引用了不存在的来源、肖像缺 `alt`、编号重复、YAML 语法错误等。
- **提示**（不阻止构建）：未知字段（多为拼写或缩进错误）、未登记的主题。

构建后 `npm run check:links` 检查全部站内链接与锚点。
