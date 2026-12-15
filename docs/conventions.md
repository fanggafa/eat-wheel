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

### 4.1 六层验证，`npm run verify` 一把跑完

```powershell
npm run verify   # = build && check:palette && check:data && check:dist && check:version && e2e
```

| 层 | 命令 | 覆盖什么 | 耗时 |
|---|---|---|---|
| 类型 + 构建 | `npm run build` | `vue-tsc --noEmit` 零错误 + 构建产物含 SW | ~15s |
| 配色对比度 | `npm run check:palette` | 20 对颜色 WCAG AA | <1s |
| 菜品数据 | `npm run check:data` | 7 项断言：食材名、标签合法性、餐段码 | <1s |
| 构建产物 | `npm run check:dist` | 19 项断言：可安装、可离线、可子路径部署 | <1s |
| 版本一致性 | `npm run check:version` | 5 项：SemVer 合法、tag 不回退、无硬编码、注入生效、文档含打 tag 步骤 | <1s |
| 冒烟 E2E | `npm run e2e` | 22 项：转盘、结果、写记录、行内新增、菜谱、食材（含选中高亮与推荐命中）、候选池、我的、返回、控制台零报错 | ~25s |

**为什么把产物校验单独抽出来**：`npm run build` 成功不等于「能装、能离线」。
少一个 maskable 图标、`sw.js` 没预缓存主资源、`base` 被改回 `'/'`、
`index.html` 丢了 `apple-touch-icon` —— 这些构建全都不报错，
但装到手机上就是错的（图标变形、离线白屏、子路径 404、主屏图标退化成截图）。

**为什么版本号也要断言**：`docs/versioning.md` 定了规则，但规则不会自己执行。
本项目第一轮就出过这个事故 —— 六次提交里含一次用户可见的配色重做（该升 MINOR），
`package.json` 却一路停在 `1.0.0`，`git tag` 一个都没有。
根因是发布流程**漏了打 tag 这一步**，照着文档做自然不会有 tag。
现在这条由 `check:version` 守着（含「文档里必须有 `git tag -a`」这条断言），
详见 [versioning §八](versioning.md#八规则靠脚本来守)。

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

现有 22 项全部断言 DOM 文本或元素数量，不断言内部状态。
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

### 5.3 分支与 PR

**所有改动都走 PR，不直接推 `main`。** 个人项目也一样 —— 不是为了给别人看，
而是让每次改动都有一次完整 CI 记录、一份符合模板的自查说明、一个可回滚的边界。

标准流程：

```powershell
# 1. 从最新 main 开分支。命名：<type>/<简短英文>
git switch main
git pull origin main
git switch -c feat/weekly-stats

# 2. 改完，提交前自查（见 5.1）
npm run verify

# 3. 推送分支（输出里 GitHub 会打印一条 .../compare/main...<branch>?expand=1）
git push -u origin feat/weekly-stats

# 4. 打开上面那条 compare 链接开 PR，正文套模板

# 5. CI 全绿后 Squash and merge，删分支
git switch main && git pull origin main
```

**合并方式固定用 Squash and merge**：PR 里的多个 WIP 提交压成一个，
`main` 保持「一个 PR = 一个提交 = 一次可回滚的单位」。
合并时的提交信息按 5.2 格式手写，GitHub 默认的 `Merge pull request #n` 要改掉。

**PR 正文必须套 `.github/pull_request_template.md`。** 模板里的自查清单与 5.1 同源，
写在 PR 里是为了让「这次改动查了什么」留在历史里，而不是只存在于某个终端里。

## 六、文档同步要求

| 改了什么 | 必须同步 |
|---|---|
| 配色 / 视觉规范 | `DESIGN.md` §8 + `docs/conventions.md` §2 + `check-palette.mjs` 断言 |
| 路由 / 页面 | `README.md` 功能一览 + 目录结构；`docs/architecture.md` §3 |
| 数据结构 / DB schema | `DESIGN.md` §4 + `docs/architecture.md` §4，**升 DB version** |
| 预设菜品 / 做法库 | `docs/dish-authoring.md` 的计数表（有 67 / 101 / 30 这些硬数字） |
| 新增 npm 脚本 | `README.md` 命令表 + `docs/conventions.md` §4.1 |
| PWA / 缓存策略 | `docs/deployment.md`；改 `vite.config.ts` 后必须重新核对离线行为 |

**文档里的数字必须能被验证。** `docs/dish-authoring.md` 里的 67 / 101 / 30
对应代码里的 `SEED_TUPLES.length`、`ALL_RECIPES.length`、食材分组总数 ——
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

`eat-wheel-seed-version` 记录已灌入的 `SEED_VERSION`。
改了 `seed.ts` 的菜品但没升 `SEED_VERSION`，老用户永远看不到新菜；
**升了版本号又不会覆盖用户的启停状态和自建菜品**（`seedPresets()` 里显式处理了）。

### 7.5 `router-view :key` 改变会影响所有页面

见 §3.1。动这行之前，先 `grep` 一遍所有 `route.query` 的使用点。

### 7.6 预览构建产物要带 `base: './'`

`vite.config.ts` 用 `base: './'`，配合 hash 路由，可以部署到任意子路径
（GitHub Pages 的 `/<repo>/` 也不用改配置）。改成 `'/'` 会让子路径部署全线 404。
