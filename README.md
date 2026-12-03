# 投资大师档案

一座长期经营的投资人档案站：收录已故与在世投资人的生平、理念与方法、语录、经历与作品，以及所据来源。条目按模块编订，随馆藏稿陆续刊出，每条记录标明出处。

本仓库是第一版：设计系统、内容模型、名录 / 人物 / 模块 / 索引 / 凡例 / 刊记等页面模板，以及一份不入名录的**条目样张**（`/specimen/`）。人物名单尚未确定，因此名录以「敬请期待」状态上线；仓库中没有任何编造的人物事实。

---

## 设计原则：长期、可不断生长

| 落在哪里 | 怎么做 |
| --- | --- |
| 信息架构 | 全站 → 人物 → 模块 → 栏目 → 记录，五层都能单独新增、单独为空、单独上线 |
| 内容模型 | 一人一份 YAML；模块由登记表统一定义；空与非空只由内容文件决定 |
| 版式 | 不依赖人数与条数：名录、目次、索引都是可无限延长的列表；名录满 16 人自动按首字母分组；模块记录过多时人物页截断、独立页完整 |
| 空位 | 「敬请期待」有完整的排版（标题、说明、拟设栏目、朱色小印），读起来是预告，而不是缺口 |
| 网址 | `/people/<slug>/<模块>/#<记录>` 层层稳定，内容补进来时出现在原处，网址不变 |
| 目录 | 人物文件可从单文件平滑拆为「一模块一文件」，模块可在登记表一处增设、全站生效 |
| 技术 | 纯静态 HTML + CSS，无前端框架、无运行时脚本、字体自托管；构建前校验内容，构建后检查站内链接 |

## 技术栈

- **[Eleventy 3](https://www.11ty.dev/)**：成熟、依赖少的静态站点生成器，输出纯 HTML。
- **YAML** 存放人物与配置，**Markdown** 存放长文与独立页面，**Nunjucks** 写模板。
- **字体**：Noto Serif SC（思源宋体）与 Newsreader，经 `@fontsource` 自托管（SIL OFL 1.1），不依赖任何字体 CDN，境内外都能正常加载；正文使用系统中文无衬线。
- **部署**：GitHub Actions → GitHub Pages；亦可部署到任何静态托管。
- 需要 Node.js 20 或更新版本。

## 本地预览与构建

```bash
npm install          # 首次
npm start            # 本地预览，默认 http://localhost:8080 ，修改内容自动刷新
npm run check        # 只校验内容（错误会列出文件与位置）
npm run build        # 构建到 _site/
npm run check:links  # 构建后检查全部站内链接与锚点
npm run audit        # 构建后逐页巡检文献全文（有无漏译、漏配原文、未渲染的标记）
```

## 目录

```
content/                  ← 只改这里
  site.yaml               全站配置：站名、简介、导航、界面文案（含「敬请期待」等用语）
  modules.yaml            模块登记表：每位人物有哪些模块、次序、说明与预告语
  topics.yaml             主题词表
  changelog.yaml          刊记（更新记录）
  specimen.yaml           条目样张（不入名录）
  people/                 人物：一人一份 <slug>.yaml，或 <slug>/ 目录
    _template.yaml        人物模板（下划线开头的文件不参与构建）
  pages/                  独立页面（Markdown），如凡例 about.md
  media/                  肖像等图像
src/                      模板与样式（一般不需改动）
  _includes/css/          设计系统：01-tokens 变量 … 09-print 打印
  _includes/macros/       模块、栏目、记录、空位等组件
  _includes/partials/     页眉、页脚、人物条目
  *.njk                   各页面模板
lib/content.js            内容加载、规范化与校验
scripts/                  check.js（内容校验）、check-links.js（链接检查）
docs/CONTENT.md           内容约定（字段全集与操作说明）
docs/DESIGN.md            设计说明（字体、色彩、字号、栅格、组件）
```

## 内容层级与约定（摘要）

完整字段与示例见 **[docs/CONTENT.md](docs/CONTENT.md)**。

```
人物  content/people/<slug>.yaml
 └ 模块  modules.<id>        overview 简介 · life 生平 · philosophy 理念与方法
                              quotes 语录 · works 经历与作品 · sources 来源
   └ 栏目  sections[]         { id, title, period?, intro?, entries }
     └ 记录  entries[]        每条必须有 id，成为永久锚点
```

| 记录类型 | 必填 | 常用字段 |
| --- | --- | --- |
| 生平事件 `timeline` | `id`，`title` 或 `body` | `date`、`end`、`place`、`sources` |
| 理念 `principles` | `id`、`title` | `body`、`sources`、`quotes` |
| 语录 `quotes` | `id`、`text`、**`source`** | `original`、`lang`、`translator`、`locator`、`date`、`context` |
| 作品与经历 `works` | `id`、`title` | `title_original`、`kind`、`date`、`publisher`、`description`、`url` |
| 来源 `sources` | `id`、`title` | `author`、`publisher`、`date`、`url`、`archive_url`、`kind`、`primary`、`accessed` |
| 文献 `documents` | `id`、`title` | `year`、`date`、`url`、`pages`、`cover`、`summary`（中文导读）、`excerpts`（摘译：`zh` / `en` / `locator`）、`featured` |

构建时会校验：语录没有出处、引用了不存在的来源、`id` 重复或缺失等情况，都会让构建失败并指出位置。

## 如何新增一位人物

```bash
cp content/people/_template.yaml content/people/warren-buffett.yaml
```

只填已确认的内容。最小可用的文件只有姓名：

```yaml
name:
  zh: 沃伦·巴菲特
  en: Warren Buffett
no: 1
```

保存即可：名录自动出现该人物，人物页 `/people/warren-buffett/` 的全部模块以「敬请期待」呈现。然后在 `content/changelog.yaml` 记一条刊记。

> 以上仅为写法示例。名单确定之前，请不要把未决定收录的人物放进 `content/people/`。

## 如何给已有人物补一个模块

在人物文件的 `modules:` 下写上模块 id 与内容：

```yaml
modules:
  overview:
    body: |
      （依馆藏稿照录的简介正文）
```

模块的位置、编号和标题由 `content/modules.yaml` 决定，模板无需改动。

**新增一个所有人通用的模块**：在 `content/modules.yaml` 追加一项（`id`、`type`、`title`、`title_en`、`description`、`forthcoming`），全站每位人物的条目立即出现这一模块的预告。

## 如何再往下加一条记录

找到对应栏目的 `entries:`，追加一项：

```yaml
modules:
  sources:
    sections:
      - id: primary
        title: 一手文献
        entries:
          - id: letter-1965                       # 新增
            title: （照录标题）
            url: https://（本人或机构官网的原始页面）
            primary: true
  quotes:
    sections:
      - id: on-risk
        title: 论风险
        entries:
          - id: risk-1965                         # 新增
            text: （照录）
            source: letter-1965                   # 指向上面那条来源
            locator: （页码）
```

新栏目同理：在 `sections:` 下加 `{ id, title }`，先不填 `entries` 也可以，页面会显示该栏目的「敬请期待」。

## 空位如何配置

| 想要的效果 | 写法 |
| --- | --- |
| 显示为「敬请期待」 | 什么都不写（或只写栏目 `id` 与 `title`） |
| 换一句预告语 | 在模块或栏目上写 `forthcoming: ……`；全站默认用语在 `content/site.yaml › copy` |
| 结构保留、页面暂不展开 | `hidden: true`（模块、栏目） |
| 写好了但暂不上线 | `draft: true`（人物、模块、栏目、记录） |
| 人物页生成但不进名录 | `listed: false` |

预告语请保持邀请式口吻，像刊物预告下一期；不要使用「暂无」「待定」「TODO」「施工中」之类的词。

## 部署到 GitHub Pages

1. 新建 GitHub 仓库，推送本项目（`node_modules/` 与 `_site/` 已在 `.gitignore` 中）。
2. 仓库 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。
3. 推送到 `main` 分支。`.github/workflows/deploy.yml` 会依次：安装依赖 → 校验内容 → 构建 → 检查站内链接 → 发布。
4. 项目站点（`https://<用户名>.github.io/<仓库名>/`）的子路径与 canonical 地址由工作流自动设置，无需改配置。

使用自定义域名时，在 Pages 设置中填写域名即可，工作流会自动改用根路径；同时把 `content/site.yaml` 中的 `url` 改为该域名，供本地构建使用。

**其他静态托管**（Netlify、Cloudflare Pages、Vercel 等）：构建命令 `npm run build`，输出目录 `_site`。若站点不在域名根目录，构建时设置环境变量 `PATH_PREFIX=/子路径/` 与 `SITE_URL=https://完整地址`。

本项目不需要、也不包含任何密钥。

## 内容原则

- 事实、语录、时间、数字、出处只来自馆藏稿或明确给定的材料；不编造。
- 已有正式稿的，按原稿上站，只做必要排版，不改写措辞。
- 来源区优先列出并链接一手来源；受版权保护的长文只作短引并附链接，不全文转载。
- 名录只收已决定收录的人物。

## 授权

站点代码的授权方式由仓库所有者决定（`package.json` 暂标 `UNLICENSED`）。字体 Noto Serif SC 与 Newsreader 均为 SIL Open Font License 1.1。
