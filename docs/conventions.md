# 编码约定与协作规范

> 说明「代码怎么写、测试怎么跑、改动怎么提交、踩过的坑别再踩」。
> 架构与数据流见 [architecture](architecture.md)，部署与 PWA 见 [deployment](deployment.md)，
> 版本与提交类型见 [versioning](versioning.md)，改菜品数据见 [dish-authoring](dish-authoring.md)。

## 一、代码风格

| 项 | 约定 |
|---|---|
| 语言 | **TypeScript strict**，`<script setup lang="ts">` 单文件组件 |
| 组件 | Vue 3 Composition API，不用 Options API |
| 注释 | 中文，**写「为什么」不写「做了什么」**，踩过的坑必须留在注释里 |
| 命名 | 文件名 PascalCase（组件）/ camelCase（模块）；工具函数 camelCase |
| 路径别名 | 一律 `@/`，不写 `../../` |
| 纯函数 | 计算逻辑放 `src/utils/`，副作用留在 store / 页面 |

**不引入重量级依赖**。当前只有 4 个运行时依赖：`vue`、`vue-router`、`pinia`、`idb`。
没有 UI 库、没有 CSS 框架、没有状态管理以外的工具库 —— 转盘是 Canvas 2D 手绘，
样式是手写 CSS，图标是 Pillow 脚本生成的 PNG。**加依赖前先问「能不能用现有手段做」**。

**禁止事项**（规格红线，见 DESIGN.md 第 1 章）：不接大模型、不联网推荐、不调用任何 API、
不做图片上传 / 相机 / Blob 存储、不做热量营养健康类计算、不做账号登录与云同步。
这不是「暂时没做」，是**产品定义**。

### 1.1 换行符：一律 LF（`.gitattributes` 管住）

仓库与工作区统一 **LF**，规则写在根目录 `.gitattributes`：

```gitattributes
* text=auto eol=lf
*.png binary   # 以及 jpg/gif/ico/woff/ttf 等
```

| 要点 | 说明 |
|---|---|
| 为什么需要 | 没有它时 `core.autocrlf=input` **只在提交时**转 LF，checkout 不做转换 |
| 后果 | 某个被编辑器存过的文件会一直 CRLF，下次改到它就报<br>`CRLF will be replaced by LF the next time Git touches it` |
| 那条警告有害吗 | **无害**（内容不变），但它意味着「同一份代码在不同机器上换行符不同」 |
| 二进制文件 | 必须显式标 `binary`，否则会被当文本做换行转换、内容损坏 |

> **加了 `.gitattributes` 之后要跑一次 `git add --renormalize .`**，
> 把索引里已存在的文件重新归一化。

### 1.2 PowerShell 里改文件的三个必踩坑

本机是 Windows + PowerShell，前端开发者最容易在这里浪费时间：

| 坑 | 症状 | 解法 |
|---|---|---|
| 不带 `-Encoding UTF8` 读文件 | 中文全变 `锟斤拷` 或乱码 | `Get-Content xxx -Encoding UTF8`、`Set-Content -Encoding UTF8` |
| 双引号里嵌 `$()` | 命令被截断、参数错位 | 拆成两次赋值，或改用单引号 |
| 写 `package.json` 时带 BOM | `node` 报 `SyntaxError: Unexpected token '﻿'`，`npm` 报 JSON 解析失败 | 见下方 1.2.1 |

#### 1.2.1 `-Encoding UTF8` 在 PowerShell 5.1 里就是带 BOM 的

这是最容易反直觉的一条：**很多人以为加了 `-Encoding UTF8` 就安全了，
但 Windows PowerShell 5.1 的 `UTF8` 是「带 BOM 的 UTF-8」**（`pwsh` 7+ 才改成无 BOM）。

后果：用它回写 `package.json`、`manifest` 之类的 JSON 文件，
文件开头会多出 `EF BB BF` 三个字节，`JSON.parse` 直接抛
`SyntaxError: Unexpected token '﻿'` —— 而报错里的 BOM 是**不可见字符**，
肉眼比对文件内容怎么看都一样，排查极费时间。本次开发中就踩到过。

三条应对：

```powershell
# 1. 只想改文本、不想碰编码：用 .NET 直接写无 BOM
[System.IO.File]::WriteAllText($path, $text, [System.Text.UTF8Encoding]::new($false))

# 2. 改完立刻验一遍（最快发现）
node -e "JSON.parse(require('fs').readFileSync('package.json','utf8'))"

# 3. 检查是不是真带 BOM
node -e "const b=require('fs').readFileSync('package.json');console.log([...b.slice(0,3)])"
# 干净的文件是 [123, 10, 32]（即 '{' '\n' ' '），带 BOM 会是 [239, 187, 191, ...]
```

`scripts/check-version.mjs` 读 `package.json` 时会主动剥掉 BOM 并给出可读提示，
但这只是兜底 —— **不要让 BOM 进仓库**。

## 二、配色与可访问性（本项目的核心约定）

### 2.1 马卡龙六色：浅糖果底 + 同族深墨字

配色全部是 CSS 变量，写在 `src/style.css` 的 `:root`：

```
--primary: #c93e60        主色（树莓玫红）
--primary-dark: #a02c48
--primary-soft: #ffe8ee
--bg: #fff9f5             奶油底色
--card: #ffffff
--nav: #fffdfb
--fill: #fdf1f4           chip / tag 底色
--text: #3a2f33
--muted: #7a6b72          说明文字
--ink-soft: #5c4b52       chip / tag / 步骤正文
--border: #f6e7ea
--danger: #c0392f

--candy-berry: #f9b9c8    --candy-berry-ink: #8e2f46
--candy-peach: #ffd3b6    --candy-peach-ink: #8f411b
--candy-lemon: #ffeaa7    --candy-lemon-ink: #82600f
--candy-mint:  #b8e6ce    --candy-mint-ink:  #276341
--candy-sky:   #c3e0f7    --candy-sky-ink:   #2a5f8f
--candy-taro:  #dcd0f5    --candy-taro-ink:  #5f4b93
```

**三条铁律**：

1. **绝不白字压浅糖果底。** 白字在 `#f9b9c8` 上只有 1.7:1，手机上直接糊掉。
   浅底一律配同族 `-ink` 深墨字。
2. **所有颜色必须写进 `:root` 变量，组件里不许出现硬编码色值。**
   例外只有转盘扇区（`WheelCanvas.vue` 的 `SECTORS` 常量，因为要逐扇区画到 Canvas），
   而那些色值与变量一一对应。
3. **`--muted` 不能用来写 chip 文字。** `--muted` 压 `--fill` 只有 4.57:1，勉强过线但发灰；
   小字号的 chip / tag / 步骤正文用 `--ink-soft`（7.38:1）。

### 2.2 验收命令：`npm run check:palette`

`scripts/check-palette.mjs` 把「哪一对颜色必须达到多少对比度」写成断言，共 20 对：

```powershell
npm run check:palette
# PASS  12.31 : 1  (需要 ≥ 7)  正文在奶油底上  [--text on --bg]
# ...
# 全部配色达到对比度要求
```

**改配色的正确流程**：先改这个脚本里的断言 → 跑脚本 → 红了就调色 → 全绿才写进 `style.css`。
反过来（先改 CSS 再补断言）一定会漏，因为手动算对比度不可靠。

断言表每行的形状是 `[变量名, 色值, 变量名, 色值, 最低对比度, 说明]`。
**加断言时必须填满 6 个字段**，曾经因为少填一个字段导致 `hex.slice is not a function` 崩了两次。
### 2.3 标签染色：`candyClass(tag)`

`src/utils/common.ts` 里的 `candyClass()` 对标签文字做哈希取模，返回 6 个 class 之一：

```ts
export function candyClass(tag: string): string {
  let hash = 0
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) >>> 0
  }
  return CANDY_CLASSES[hash % CANDY_CLASSES.length]
}
```

**为什么用哈希而不是按标签序位分配**：同一个「辣」标签会出现在一百张卡片上，
哈希保证它在哪都是同一个颜色，用户扫一眼就能认出来；按序位分配则同一标签在不同列表里颜色不同。

用法：`<span class="tag" :class="candyClass(tag)">{{ tag }}</span>`。
`.tag--berry` 等 6 个 class 定义在 `style.css`，只设 `background` 和 `color`。

## 三、路由与 query 的处理（这里踩过真实 bug）

### 3.1 `router-view` 的 key 用 `path`，不用 `fullPath`

`src/App.vue`：

```vue
<component :is="Component" :key="route.path" />
```

**为什么**：早先用 `route.fullPath` 做 key，`/pool?add=1` 打开加菜表单后
`router.replace({ path: '/pool' })` 抹掉 query，`fullPath` 一变整页重挂载 ——
**刚打开的加菜表单被瞬间关掉**，功能完全不可用。

> 加菜表单后来整条删了（菜品只来自 catalog），但这条规则不能跟着删：
> 任何**会 replace 掉自己 query 的页面**都还适用同一条约束。`key` 保持 `route.path`。

> 这个 bug 在 E2E 里看不出来（E2E 只断言页面文本），是截图核对时发现的。
> 教训：**改 `router-view` 的 key 策略必须把「会 replace query 的页面」全过一遍。**

### 3.2 不同 query 由各页面自己 watch

key 改成 `path` 之后，`/pool?add=1` → `/pool` 不会重挂页面，所以页面要自己跟：

```ts
// PoolPage.vue
async function consumeAddQuery(): Promise<void> {
  if (route.query.add !== '1') return
  await router.replace({ path: '/pool' })   // 抹掉 query，避免刷新又弹
  openSheet()
}

onMounted(() => { void consumeAddQuery() })
watch(() => route.query.add, () => void consumeAddQuery())
```

`RecipeEditPage.vue` 同理，watch `route.query.name`，保证从转盘「看做法」跳过来时带上菜名。

**新增带 query 的页面时照这个模式写**：`onMounted` 处理首次进入 + `watch` 处理原地变化。

### 3.3 返回兜底

子页面用 `TopBar` 的 `fallback` prop 指定「直接打开时返回哪」，
`/pool` 在路由 `meta.fallback` 里也写了 `/my`。**新增子页必须给 fallback**，
否则用户从微信直接打开链接后点返回会退出应用。

## 四、测试

### 4.1 七层验证，`npm run verify` 一把跑完

```powershell
npm run verify   # = build && check:palette && check:data && check:dist && check:version && check:pr && e2e
```

| 层 | 命令 | 覆盖什么 | 耗时 |
|---|---|---|---|
| 类型 + 构建 | `npm run build` | `vue-tsc --noEmit` 零错误 + 构建产物含 SW | ~15s |
| 配色对比度 | `npm run check:palette` | 20 对颜色 WCAG AA | <1s |
| 菜品数据 | `npm run check:data` | 20 项断言：食材三级分类、菜名唯一、标签合法性、餐段码、步骤与用量格式、每道菜都有专属图标、**筛选面板每一项都真能筛出菜** | <1s |
| 构建产物 | `npm run check:dist` | 19 项断言：可安装、可离线、可子路径部署 | <1s |
| 版本一致性 | `npm run check:version` | 5 项：SemVer 合法、tag 不回退、无硬编码、注入生效、文档含打 tag 步骤 | <1s |
| PR 模板一致 | `npm run check:pr` | 7 项：类型项与 §5.4 前缀一一对应、每项标版本位、板块齐全、无空板块 | <1s |
| 冒烟 E2E | `npm run e2e` | 86 项：转盘、结果、写记录、行内新增、菜谱（含筛选不越界、更多可展开）、食材（含选中高亮、推荐命中、收藏后进池）、候选池（无加菜残留）、记录页（月折叠）、我的（不再有候选池入口）、设置（单一候选池入口、无导出、安装指引折叠）、筛选抽屉（**分组顺序 时段→菜品分类→口味→食材**、选项齐全、勾大类真能筛出菜）、返回、控制台零报错 | ~40s |

**为什么把产物校验单独抽出来**：`npm run build` 成功不等于「能装、能离线」。
少一个 maskable 图标、`sw.js` 没预缓存主资源、`base` 被改回 `'/'`、
`index.html` 丢了 `apple-touch-icon` —— 这些构建全都不报错，
但装到手机上就是错的（图标变形、离线白屏、子路径 404、主屏图标退化成截图）。

**为什么版本号也要断言**：`docs/versioning.md` 定了规则，但规则不会自己执行。
版本规则由 `check:version` 守着（含「文档里必须有 `git tag -a`」这条断言），
详见 [versioning §八](versioning.md#八规则靠脚本来守)。

**为什么 PR 模板也要断言**：模板的「类型」区和 §5.4 的分支前缀是两处分头维护的
分类，两套并存时没人会觉得需要同步，于是会悄悄差几类 ——
开 PR 时遇到「我这改动没有对应选项」，只能瞎勾一个错的。
`check:pr` 让「加一种前缀却忘了加模板项」直接变红。

断言逻辑放在 `scripts/check-dist.mjs`（Node 而不是 bash），
本地 Windows 和 CI 的 Linux 共用同一份，不必维护两套等价脚本。

**E2E 前提**：开发服务器必须已在跑（`npm run dev`，端口 5180）。
它会自己创建 `shots/` 目录并写截图，`shots/` 已在 `.gitignore` 里。

**E2E 的 playwright 从哪来**：本项目没把 playwright 装进依赖（它只用于本地验收，
不该进生产依赖树）。脚本支持用环境变量指向任意已有的 playwright：

```powershell
$env:PLAYWRIGHT_MODULE='C:\...\node_modules\playwright'
npm run e2e
```

`resolvePlaywright()` 会自动把目录补成 `index.mjs`（**必须 `.mjs`**，
`index.js` 是 CJS，具名导出 `chromium` 会拿到 `undefined`）。

### 4.2 E2E 断言必须写在「用户能看见的东西」上

现有 62 项全部断言 DOM 文本或元素数量，不断言内部状态。
好处是重构实现不影响测试；代价是**纯交互 bug 抓不到**（见 §3.1 的加菜表单事故）。

**所以涉及交互的改动，除了跑 E2E，还必须截图人工核对。**
`npm run shots` 就是干这个的（`scripts/shots.mjs`，只出图不做断言，输出到 `shots/`）。

#### 4.2.1 「条件包裹的检查」会静默消失

曾经有过这样一个写法：

```js
const firstChip = page.locator('.ingredient-chip').first()
if (await firstChip.count()) {           // ← 类名写错了，页面上不存在
  await firstChip.click()
  check('选中食材后出现推荐', ...)        // ← 永远不会执行
}
```

`.ingredient-chip` 这个类在页面上根本不存在（实际是 `.group .chip`），
于是 `count()` 为 0、整个 `if` 块被跳过，**那一项检查从来没跑过**，
但输出依然显示「17/17 passed」—— 因为 `check()` 压根没被调用。

**两条硬规则**：

1. **先断言「找得到」，再断言「点了有什么效果」。**
   `check('食材页有可勾选的食材 chip', chipCount > 0)` 必须在 `if` 之前。
2. **不要用 `if (存在)` 包裹唯一的断言。** 要么把存在性本身断言出来，
   要么直接让它报错（`expect` 风格）。静默跳过的检查比没有检查更糟 ——
   它会让你以为覆盖了。

这个 bug 是靠截图发现的：食材页截图里选了食材却没有任何高亮，
回头查才发现选择器写错 + 顺带查出了下面 §4.2.2 的网格消失问题。

#### 4.2.2 用 `v-if` 藏掉「正在被操作的东西」

食材页原来的结构是：选食材的网格包在 `v-if="!selected.length"` 里，
选中第一种食材后**整块网格当场消失** —— 手指底下的按钮跑了，也没法再点第二种，
而「挑出冰箱里有的」本来就是多选场景。

**规则：正在被操作的控件不能因为操作结果而消失。**
用 `v-if` 收拾空状态、用 `v-show` 或条件类名处理「有值之后的外围变化」。
这个 bug 同样 E2E 抓不到（它只断言「出现推荐」，不关心还能不能继续选）。

### 4.3 CI

`.github/workflows/ci.yml` 在 push / PR 到 `main` 时跑：
`npm ci` → `npm run build` → `npm run check:palette` → 产物完整性断言（SW / manifest / 图标）。
**E2E 不进 CI** —— GitHub Actions 里起 dev server 再跑 Playwright 的稳定性
不值得为这个项目付出；E2E 定位是本地提交前的自查。

## 五、提交与 PR

### 5.1 提交前检查清单

- [ ] `npm run build` 通过，零 TS 错误
- [ ] `npm run check:palette` 全绿（改了颜色的话）
- [ ] `npm run e2e` 22/22（改了交互的话，且 dev server 在跑）
- [ ] 改了 UI 的，在 375px 宽度下截图看过
- [ ] 没有提交 `node_modules/` / `dist/` / `shots/` / 临时脚本
- [ ] 改了配色的话，`DESIGN.md` 第 8 章的变量表也同步了
- [ ] 改了路由 / 数据结构的，`README.md` 的「功能一览」「目录结构」同步了

### 5.2 提交信息

```
<type>(<scope>): <中文简述>
```

`type` 用 `feat` / `fix` / `refactor` / `style` / `docs` / `chore`，
`scope` 是页面或模块名（`wheel` / `logs` / `palette` / `docs`…）。
**正文写「为什么改」**，怎么改让 diff 自己说。版本号规则见 [versioning](versioning.md)。

### 5.3 完整流程

```powershell
# 1. 从最新 main 开分支
git switch main
git pull origin main
git switch -c docs/pr-flow

# 2. 改代码

# 3. 提交前必须验证（任一失败都不要提交）
npm run verify

# 4. 按文件逐个 add，再提交
git add docs/conventions.md .github/pull_request_template.md
git commit -m "docs: 说明改了什么"
git push -u origin docs/pr-flow

# 5. 提 PR，等 CI 变绿后 Squash and merge

# 6. 同步本地、删分支
git switch main
git pull origin main
git branch -d docs/pr-flow
git remote prune origin
```

> ⚠️ **不要 `git add -A`。** 按文件名逐个 add。
>
> 本项目踩过：提交信息草稿 `.git/COMMIT_MSG_N.txt`、临时脚本
> `scripts/create-pr.mjs` 都在工作区里出现过，`-A` 会顺手带上。
> 每次 add 前先 `git status --short` 看一眼，只加你真改过的文件。

`main` 是唯一长期分支。**所有改动都走 PR**，不直接推 `main`
—— 不是为了给别人看，而是让每次改动都有一次完整 CI 记录、
一份符合模板的自查说明、一个可回滚的边界。

### 5.4 分支命名

格式：`<类型>/<简短描述>`

- 全小写，单词之间用 `-` 连接
- **只用 ASCII**：不用中文、空格、下划线、大写字母
- 描述 2~4 个词，能认出做什么即可

```
docs/pr-flow                  ✓
fix/ingredient-multiselect    ✓
feat/weekly-stats             ✓
Feat/PrFlow                   ✗ 有大写
feat/pr_flow                  ✗ 有下划线
feat/分支流程                  ✗ 有中文
```

| 前缀 | 用于 | 对应提交类型 | 版本位 |
|---|---|---|---|
| `feat/` | 新功能 | `feat` | MINOR |
| `fix/` | 修 bug | `fix` | PATCH |
| `refactor/` | 重构，行为不变 | `refactor` | PATCH |
| `perf/` | 性能优化 | `perf` | PATCH |
| `style/` | 配色、样式，不改逻辑 | `style` | PATCH |
| `docs/` | 只改文档 | `docs` | PATCH |
| `test/` | 只改测试与断言脚本 | `test` | PATCH |
| `chore/` | 工程配置、依赖、脚本、CI | `chore` | PATCH |

前缀由**改动性质**决定，与 PR 模板「类型」区的选择必须一致。

### 5.5 PR 正文用模板，不要另写

`.github/pull_request_template.md` 会在网页新建 PR 时**自动填进正文**
（5 个板块：改动说明 / 类型 / 影响范围 / 自查清单 / 截图）。

**类型区的 8 个选项与 5.4 的前缀一一对应，每项都标了版本位。**
选哪一项由分支前缀决定，两者必须一致。
加一种前缀却忘了加模板项，`npm run check:pr` 会红。

**用链接预填时只预填 `title`，不要带 `&body=`。**
模板约 400 字，编码进 URL 会占三倍长度，链接涨到 2000+ 字符，
贴到聊天窗口里没法看还可能被截断；而 GitHub 打开创建页时**本来就会自动填模板**。

```powershell
node scripts/pr-url.mjs --title "docs: 说明改了什么" --desc "一句话说明"
```

脚本输出两样东西：**一条 200 字符左右的短链接** + **一段可直接复制的改动说明**。
点链接 → 模板自动出现 → 把说明贴进「改动说明」节 → 自己勾类型与自查项。

> **交付 PR 必须同时给出这两样。** 只贴链接就交差，说明留在 stderr 里没人看见，
> 对方只能反过来问你「改动说明呢」。

`--with-body` 留给「必须一条链接带走全部内容」的场合（例如发给别人），平时不用。

> ⚠️ **改模板的 PR 里看不到新模板。** GitHub 只从默认分支 `main` 读模板。
> 「优化模板」那个 PR 自己的正文仍是旧模板 —— 这不是没改成功，
> 合进 `main` 之后**下一个** PR 才生效。

> ⚠️ **只放 HTML 注释的板块，成品里是空白的。** 占位提示必须肉眼可见
> （用 `>` 引用块），`npm run check:pr` 会检查「剥掉注释后没有板块是空的」
> （「改动说明」除外，它本就由提交者现填）。

### 5.6 CI 状态检查

CI 两个 check 必须全绿：

```
校验与构建 (20.x)
校验与构建 (22.x)
```

单人仓库的分支保护设置（GitHub 不允许自己批自己）：

| 选项 | 设置 |
|---|---|
| Require a pull request before merging | ✅ 开 |
| Require approvals | ❌ **关**（或设为 0） |
| Require status checks to pass | ✅ 开（选两个 `校验与构建`） |
| Require branches to be up to date | ✅ 开 |

### 5.7 合并后自动发生什么

| 触发 | 结果 |
|---|---|
| 合并进 `main` | `CI` 再跑一遍 |
| 合并进 `main` | `Deploy to GitHub Pages` 自动部署，约 1 分钟后线上更新 |

**合并方式固定 Squash and merge**：一个 PR 在 `main` 上留下**一个**提交，
标题即 PR 标题。所以 PR 标题必须符合 5.2 的格式，
GitHub 默认的 `Merge pull request #n from ...` 要改掉。

### 5.8 常见情况

| 情况 | 处理 |
|---|---|
| CI 失败但本地能过 | 看 Actions 具体哪步失败；常见是忘记 `git add` 新文件 |
| 想改已推送的 PR | 在分支上继续提交并 push，PR 自动更新 |
| PR 有冲突 | 本地 `git pull origin main` 解决后 push |
| Merge 按钮灰、提示 `Review required` | Settings → Branches 取消 Require approvals |

## 六、文档同步要求

| 改了什么 | 必须同步 |
|---|---|
| 配色 / 视觉规范 | `DESIGN.md` §8 + `docs/conventions.md` §2 + `check-palette.mjs` 断言 |
| 路由 / 页面 | `README.md` 功能一览 + 目录结构；`docs/architecture.md` §3 |
| 数据结构 / DB schema | `DESIGN.md` §4 + `docs/architecture.md` §4，**升 DB version** |
| 预设菜品 / 详细做法 | `docs/dish-authoring.md` 的计数表（有 518 / 161 / 120 这些硬数字） |
| 新增 npm 脚本 | `README.md` 命令表 + `docs/conventions.md` §4.1 |
| PWA / 缓存策略 | `docs/deployment.md`；改 `vite.config.ts` 后必须重新核对离线行为 |

**文档里的数字必须能被验证。** `docs/dish-authoring.md` 里的 518 / 161 / 120
对应 `check:data` 的输出（它直接数 `catalog.ts` 的 `ROWS`、`INGREDIENT_GROUPS`
与 `details.ts` 的 `DETAILS`）——
改数据不改文档，下一个人就会照着错数字做决策。

## 七、已知的坑（踩过一次就别再踩）

### 7.1 转盘文字在左半边会 180° 倒立

Canvas 画扇形文字时，`ctx.rotate(mid)` 让左半边（`cos(mid) < 0`）的文字整个倒过来。
修法（`WheelCanvas.vue`）：

```ts
const mid = start + angle / 2
if (!spinning.value && Math.cos(mid) < 0) {
  ctx.rotate(Math.PI)                       // 翻回来
  ctx.textAlign = 'left'
  ctx.fillText(label, -(radius - 14), 0)    // 位置也要跟着镜像
} else {
  ctx.textAlign = 'right'
  ctx.fillText(label, radius - 14, 0)
}
```

**为什么加 `!spinning.value`**：旋转过程中文字一直在换位置，实时翻转会闪烁；
只在静止态翻转，视觉上更稳。

### 7.2 安装提示条不能做成 fixed 覆盖层

早先 `InstallPrompt` 用 `position: fixed` 浮在内容上，**挡住了下面按钮的点击**（E2E 点不到转盘）。
现在改成**文档流内的普通块**，页面顶部自然让位。

### 7.3 开发模式下没有 Service Worker

`vite.config.ts` 里 `devOptions.enabled: false`。
所以**离线、安装、版本更新提示只能在 `npm run build && npm run preview` 下验证**，
`npm run dev` 里测这三样一定「失败」，那是预期行为。

### 7.4 `localStorage` 里的种子版本号

`what-to-eat-seed-version` 记录已灌入的 `SEED_VERSION`。
改了 `seed.ts` 的菜品但没升 `SEED_VERSION`，老用户永远看不到新菜；
**升了版本号又不会覆盖用户的启停状态和自建菜品**（`seedPresets()` 里显式处理了）。

### 7.5 `router-view :key` 改变会影响所有页面

见 §3.1。动这行之前，先 `grep` 一遍所有 `route.query` 的使用点。

### 7.6 预览构建产物要带 `base: './'`

`vite.config.ts` 用 `base: './'`，配合 hash 路由，可以部署到任意子路径
（GitHub Pages 的 `/<repo>/` 也不用改配置）。改成 `'/'` 会让子路径部署全线 404。

### 7.7 改名：当前一律全改

仓库名 `eat-wheel` → `what-to-eat`，**所有带 `eat-wheel` 的标识一并改掉**，
包括写进浏览器持久层的名字：

| 名称 | 当前值 |
|---|---|
| GitHub 仓库名 | `what-to-eat` |
| `package.json` / `package-lock.json` `name` | `what-to-eat` |
| IndexedDB 名（`src/db/index.ts`） | `what-to-eat-db` |
| 种子版本键（`SEED_KEY`） | `what-to-eat-seed-version` |
| 安装提示键（`InstallPrompt.vue`） | `what-to-eat-install-closed` |
| 目录树根名（README / architecture） | `what-to-eat/` |
| 界面中文名 | 仍是「今天吃什么」 |

**现在能全改，是因为还没有线上用户。** Pages 此前从未部署成功
（见 §4.3 与 `deployment.md` §2.2），不存在任何浏览器里存着旧数据。

> ⚠️ **一旦正式发布过，这条规则立刻反转。**
> IndexedDB 名和 `localStorage` 键就变成**冻结项**：改了等于让所有已有数据读不到，
> 用户的菜品、菜谱、记录全部消失。届时若真要改名，必须同时写迁移脚本
> （读旧库 → 写新库 → 删旧库），不能只改常量。
>
> **判断标准：这个名字有没有被写进别人的浏览器里。** 没有就随便改，有就冻结。

改名后必须同步的地方：

1. `git remote set-url origin <新地址>`，然后 `git fetch` 验证连通
2. 代码里硬编码的仓库 URL（本项目只有 `scripts/pr-url.mjs` 的 `REPO` 常量）
3. 文档里的部署地址（子路径 = 仓库名）
4. 目录树根名（`README.md` §目录结构、`docs/architecture.md` §十）
5. `grep -r eat-wheel` 全项目扫一遍，确认没有漏网的旧名

> **已安装的 PWA 需要重新安装**：GitHub Pages 的子路径跟着仓库名走，
> 地址变了，旧快捷方式会 404。
