# 「今天吃什么」H5 + PWA 开发规格说明书

> 用途：交给 AI 开发工具或开发团队，按本文从零实现。本文是**规格**，不是现有项目档案。  
> 目标形态：零后端、单用户单设备、离线可用、可安装到桌面的移动端 Web 应用。  
> 版本：v2.0

---

## 0. 硬性边界（先读这条）

以下功能是**明确不要做**的。开发时不得自行添加，即使"看起来更完整"：

| 禁止项                                 | 原因               |
| ----------------------------------- | ---------------- |
| LLM / AI 食材推荐、API Key 配置、任何网络 AI 调用 | 确定改为纯本地知识库，零后端   |
| 图片上传、拍照、图片压缩、Blob 存储                | 确定移除，记录只有文字      |
| 热量 / 营养计算、健康建议、膳食计划                 | 产品边界，不制造数字焦虑     |
| 账号、登录、云同步、社交分享、后端数据库                | 单用户本地应用          |
| 滚动轮盘 / 帘式转轴交互                       | 视觉方案已否，采用圆形转盘    |
| 转盘只从固定 12 道里转                       | **核心红线**，见 §5.1  |
| 按当前时间硬记餐段（如早餐菜记成晚餐）                 | 已被判定为 bug，见 §5.1 |
| Taro / uni-app / 小程序 API、原生 App 打包  | 只做 H5 + PWA      |
| 第三方转盘库、UI 组件库、CSS 框架                | 转盘自绘，样式手写        |

如果本规格与任何"通用最佳实践"冲突，以本规格为准。

---

## 1. 产品定义

### 1.1 一句话

用随机抽取解决「今天吃什么」的决策疲劳，用转盘呈现结果，顺手把吃了什么记下来。

### 1.2 主流程

打开应用 → 转盘页（可选筛选）→ 点「转一下」→ 从**全部候选**中随机出一道菜 → 选餐段 → 「就吃这个」写入饮食记录 → 记录页查看 / 就地修改。

辅助流程：食材页选食材 → 本地知识库返回做法 → 一键收藏 → 菜谱页看步骤 / 编辑。

### 1.3 功能清单

**必须实现**

1. 圆形转盘随机选餐（Canvas 2D 自绘）
2. 时段 + 口味 / 食材 / 菜品分类三维筛选
3. 菜品结果写入饮食记录，餐段按菜品实际支持的时段限定
4. 食材 → 做法推荐（纯本地知识库），带口味 / 分类筛选
5. 菜谱收藏（增删改查、制作步骤、筛选排序）
6. 饮食记录（今日时间线 + 历史按日分组，就地增删改）
7. 自定义候选菜品（自建 / 启停 / 删除）
8. PWA：安装引导、离线可用、新版本刷新提示

**明确不做**：见 §0。

---

## 2. 技术栈与工程约束

| 层    | 选型                                        | 版本    |
| ---- | ----------------------------------------- | ----- |
| 框架   | Vue 3（组合式 API，`<script setup lang="ts">`） | ^3.5  |
| 构建   | Vite                                      | ^6    |
| 语言   | TypeScript（严格模式）                          | ~5.7  |
| 路由   | vue-router，**hash 模式**                    | ^4.5  |
| 状态   | Pinia                                     | ^2.3  |
| 持久化  | idb（IndexedDB 封装）                         | ^8    |
| PWA  | vite-plugin-pwa（Workbox）                  | ^0.21 |
| 类型检查 | vue-tsc                                   | ^2.2  |

**工程约束**

- `vite.config.ts` 设 `base: './'`，配合 hash 路由，适配任意静态托管路径，无需服务端 rewrite。
- 路径别名 `@` → `src/`。
- `npm run build` = `vue-tsc --noEmit && vite build`，必须通过且零类型错误。
- 验收命令共七条：`npm run check:palette`（配色对比度）、`npm run check:data`（菜品数据）、
  `npm run check:dist`（构建产物可安装 / 可离线 / 可子路径部署）、`npm run check:version`
  （版本号与 tag 一致）、`npm run check:pr`（PR 模板与分支前缀一致）、`npm run e2e`（冒烟）、
  `npm run build`；`npm run verify` 把它们串起来一次跑完。
- 代码约定、提交规范与已知的坑见 `docs/conventions.md`，架构与数据流见 `docs/architecture.md`。
- 启动前必须先 `await initDB()` 再 `app.mount()`。
- 无 UI 库、无 CSS 框架；全局 CSS 变量 + 组件 `<style scoped>`。
- 移动端优先，适配 375–430px 宽；底部安全区用 `env(safe-area-inset-bottom)`。

---

## 3. 信息架构

### 3.1 路由表

| 路径                                                | 页面        | 底部导航 | 说明                   |
| ------------------------------------------------- | --------- | ---- | -------------------- |
| `/`                                               | 转盘页       | 显示   | 首页                   |
| `/ingredients`                                    | 食材选做法     | 显示   |                      |
| `/recipes`                                        | 菜谱列表      | 显示   |                      |
| `/logs`                                           | 饮食记录      | 显示   |                      |
| `/my`                                             | 我的        | 显示   |                      |
| `/logs/add`、`/logs/:id/edit`                      | 添加 / 编辑记录 | 隐藏   | 子页面                  |
| `/recipes/new`、`/recipes/:id/edit`、`/recipes/:id` | 菜谱增改查     | 隐藏   | 子页面                  |
| `/pool`                                           | 候选池管理     | 隐藏   | 支持 `?add=1` 直接打开新增表单 |

底部导航 5 项：`转盘 / 食材 / 菜谱 / 记录 / 我的`。菜谱必须是独立 tab，不能藏进「我的」。

### 3.2 导航规则

- 主 tab 页由 `route.meta.nav` 控制底部导航显隐。
- 所有子页面使用统一 `TopBar` 组件：三栏 grid `72px / 1fr / 72px`，标题真正居中；左侧 SVG 箭头 + 「返回」，点击区不小于 44px。
- 返回逻辑：有历史（`window.history.state.back` 非空）执行 `router.back()`；无历史（直接打开 / 刷新）执行 `router.replace(fallback)`，避免返回时退出应用。`fallback` 默认为 `/`，候选池页为 `/my`。
- 路由切换固定滚动到顶部。

### 3.3 目录结构

```
src/
├── main.ts                   # 启动：initDB() → mount
├── App.vue                   # router-view + 导航 + 安装横幅 + toast + 更新提示
├── router/index.ts
├── types/index.ts            # 领域类型 + 标签常量
├── db/
│   ├── index.ts              # schema、CRUD、seed 迁移
│   ├── seed.ts               # 预设菜品
│   └── knowledge.ts          # 食材知识库 + 分类
├── stores/index.ts           # Pinia stores
├── utils/
│   ├── common.ts             # uid / dateKey / formatTime / formatDateLabel
│   └── ai.ts                 # 本地知识库包装（保留文件名，无网络调用）
├── composables/useInstall.ts
├── components/
│   ├── WheelCanvas.vue       # 转盘（Canvas 2D 自绘）
│   ├── FilterDrawer.vue      # 三维筛选抽屉
│   ├── TopBar.vue            # 子页面返回栏
│   ├── BottomNav.vue         # 底部导航
│   └── InstallPrompt.vue     # 安装横幅
└── pages/                    # 见 §3.1 九个页面
public/icons/                  # 192 / 512 / maskable 图标
```

---

## 4. 数据规格

### 4.1 类型定义

```ts
type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

interface Dish {
  id: string
  name: string
  mealTimes: MealTime[]        // 仅早/中/晚
  flavorTags: string[]         // 鲜|香|辣|清淡|酸甜|咸香
  ingredientTags: string[]     // 水果|水产|肉禽|蔬菜|蛋奶|主食|饮料
  categoryTags: string[]       // 减脂餐|放纵餐|孕妇餐|疗养餐|家常菜|快手菜
  isPreset: boolean
  isEnabled: boolean
  createdAt: number
}

interface Recipe {
  id: string
  dishName: string
  videoUrl: string             // 只存 URL，不解析平台
  steps: string
  ingredients: string[]
  flavorTags: string[]
  mealTimes: MealTime[]
  createdAt: number
}

interface MealLog {
  id: string
  dishName: string
  mealTime: MealTime           // 含 snack
  imageBlob: null              // 字段可保留兼容，但永远为 null，无上传功能
  source: 'wheel' | 'manual'
  loggedAt: number
  dateKey: string              // 本地日期 YYYY-MM-DD
}

interface SuggestedRecipe {
  name: string
  stepsBrief: string
  flavor: string
  mealTime: string             // 中文斜杠串，如 '午餐/晚餐'
  ingredients?: string[]
  cuisine?: string             // 川菜|粤菜|西式轻食|家常菜
  dishType?: string            // 炒菜|汤羹|凉拌|主食|沙拉|蒸菜|饮品|甜点
}
```

### 4.2 IndexedDB

数据库名 `what-to-eat-db`，版本 1。

| 仓库                  | 主键              | 索引                         |
| ------------------- | --------------- | -------------------------- |
| `dishes`            | `id`            | 无                          |
| `recipes`           | `id`            | `by-createdAt`             |
| `mealLogs`          | `id`            | `by-dateKey`、`by-loggedAt` |
| `ingredientRecipes` | `ingredientKey` | 无（预留，可为空）                  |

**规则**

- `dateKey` 用**本地日期**生成，不是 UTC，保证「今天」与用户日历一致；`mealLogs` 按 `by-dateKey` 查询。
- `dishes` 不建 `by-enabled` 索引——IndexedDB 索引键不支持 boolean，启用状态在 Pinia computed 中内存过滤。
- 预设菜品 `isPreset = true`：用户可禁用，**不可删除**；db 层 `deleteDish()` 须二次校验。
- 自建菜品 `isPreset = false`，可自由删除。
- 简单配置（seed 版本等）存 `localStorage`。

### 4.3 预设菜品

写入 `seed.ts`，用紧凑元组 `[菜名, 餐段码, 口味, 食材, 分类]` 存储，`b/l/d` 分别代表早/中/晚，`/` 分隔多值。构建时展开为 `Dish`，ID 形如 `preset-001`。

- 数量：**约 60 道**，必须覆盖各时段与分类，开箱即用。
- 餐段标注必须符合常识。**反面案例（绝不能出现）**：`牛奶麦片`、`燕麦牛奶粥`、`全麦面包`、`鲜榨橙汁` 只标早餐；`鸡蛋羹`、`虾仁蒸蛋` 标早餐+晚餐而非午餐。
- 提供 seed 刷新机制：`localStorage` 存 `what-to-eat-seed-version`，启动时若低于当前版本，用新预设覆盖旧预设字段，但**保留用户设置过的 `isEnabled`**，且不触碰自建菜品与任何用户数据。

### 4.4 本地知识库

`knowledge.ts`：

- `INGREDIENTS`：约 90 种常见食材，按 8 组分区：`肉禽 / 水产 / 蔬菜 / 菌菇 / 蛋奶 / 豆制品 / 主食 / 水果`，避免 chips 挤成一坨。
- `KNOWLEDGE`：`Record<食材, SuggestedRecipe[]>`，覆盖全部食材，每道含简要步骤、口味、适餐段、食材列表。
- `DEFAULT_INGREDIENTS`：按餐段给出 3 个常用食材，用于「快捷场景」一键填入。
- `recommendByIngredients(selected)`：输入去重 → 遍历 `CATALOG` → 按命中食材数打分 → 降序取前 8（同分按菜名 `localeCompare('zh')`）。同步、不抛错、离线可用。
- `groupsOf(ingredient)`：某样食材属于哪些分组，食材页左栏高亮用。

**匹配算法必须按命中度排序**，不能按知识库声明顺序返回。

---

## 5. 功能规格（逐模块）

每个功能写清「输入 → 处理 → 输出 → 边界 → 验收点」。

### 5.1 转盘选餐（核心，最易做错）

**输入**：当前筛选下的候选菜品数组 `candidates`（N 道，N ≥ 1），以及用户点击「转一下」。

**处理步骤（顺序不可颠倒）**

1. 从 `candidates` 中**等概率随机抽一道**，记为 `result`。这是真实结果，抽取范围是整个候选池。
2. 从剩余候选中洗牌取 11 道，与 `result` 组成 12 个扇区，再次整体洗牌，使 `result` 落在随机位置 `targetIndex`。
3. 用新扇区重绘 Canvas，等 DOM 更新后调用转盘组件的 `spin(targetIndex)`。
4. 转盘用 `easeOutCubic` 缓动，旋转至少 5 圈后精确停在 `targetIndex` 对应扇区，时长约 2.8–3.3 秒。
5. 动画结束回调携带 `index`，页面用 `wheelItems[index]` 取回结果并展示。

**为什么这样做**：如果先生成 12 个扇区再在扇区里转，等于把 N 道候选砍成 12 道，「今天吃什么」的随机性失去意义。转盘只是**结果的呈现载体**，不决定结果。

**Canvas 实现**

- 用 `devicePixelRatio`（上限 3）缩放画布，避免高分屏模糊。
- 半径 = `size * 0.43`；扇区角 = `2π / n`；从 `-π/2` 起绘制。
- 文字按扇区数切换字号（≤6 用 15px，≤10 用 13px，否则 11px），超长截断加省略号。
- 中心画 GO 按钮（半径 `radius * 0.2`），点击中心区域也可触发旋转。
- 尺寸随窗口宽度自适应，范围 240–320px。

**结果卡与餐段逻辑（关键 bug 防护）**

- 结果卡**只显示这道菜真实支持的餐段按钮**（读 `dish.mealTimes`），不显示所有餐段。
- 默认餐段：若当前时段（`<10` 早餐、`<15` 午餐、否则晚餐）在菜品支持列表内，选中它；否则选支持列表的第一个。
- 若这道菜只支持一个餐段，显示中性说明：`这道菜一般记在早餐`。**不要**判评用户
  （早先写的是「这个点通常不吃这个」，数据只知道菜品适合哪些餐段，
  并不知道现在该不该吃，那句话是在替用户下结论）。
- 绝不允许把只标早餐的菜在晚上直接记成晚餐。

**结果卡的出现时机与形态**

结果卡是**转盘停稳之后**才弹出的居中浮层，不是页面里的一段内容。

- 只有 `WheelCanvas` 的 `spin-end`（动画真正跑完）才给 `resultDish` 赋值。
  早先 `spinNow` 一开始就赋值了，卡片在动效启动那一刻就挂出来，
  观感是「还没停就出结果」——这是用户报过的现象。
- 点空白处 / 按 Esc / 点底部「不吃了，再转一次」都能收起，回到转盘原位；
  转盘**保持刚才停下的角度**，用户看得见转到的是哪一格。
- 「再转一次」按钮转盘转过一次就常驻，不随结果卡一起消失。
- 因为结果卡是浮层，它不占页面高度，转盘直径从第一转到第 N 转完全稳定。

**结果操作**

- 「就吃这个」：写入 `mealLogs`，`source = 'wheel'`, `imageBlob = null`，按所选餐段记录。
  - **必须防重复**：写入中（`logging`）与「这道菜已经记过」（`alreadyLogged`）
    两种状态都要挡住，否则连点 5 次会落 5 条记录。
  - `alreadyLogged` **只认菜品，不认餐段**。早先的判据是「菜品 + 餐段」都对上才算已记录，
    于是记到午餐之后点一下「晚餐」，按钮又变回可点，再记一条 —— 记录页里出现同一天同一道菜
    的两条记录。一次转动是「这一顿吃什么」的一个决定，记完就定了；要分开记两餐就重新转一次。
  - 记成功后主按钮变「已记到午餐」并禁用，餐段 chip 同时禁用；底部说明是「不是这道，回转盘再转」。
- 「看做法」：`dish.id` 就是详情页路由参数，直接跳 `/recipes/:id`。
- 「再转一次」：重新执行完整抽取流程。

**二次确认一律用 `ConfirmDialog`，不用 `window.confirm`**

PWA 以 standalone 模式启动时（iOS 添加到主屏、Android TWA），系统会**静默拦掉**
`window.confirm` 并返回 `false`，于是删除按钮点了毫无反应 —— 逻辑本身没错，坏在确认框。
所有破坏性操作（记录删除、菜谱删除、候选池删除、清空记录）统一走 `ConfirmDialog`，
e2e 监听 `dialog` 事件断言全程触发 0 次原生弹窗。

**验收点**

- 连续转 10 次，结果应覆盖候选池中多道菜，不能总落在同一批。
- 候选池 60 道时，界面须显示「每次从全部 60 道候选中真正随机抽取」。
- 晚上抽到「牛奶麦片」，餐段按钮只有「早餐」，且不默认记成晚餐。
- 结果卡在转盘停稳后才出现（e2e 在 1.2s 采样必须无弹窗，3.6s 后必须有）。
- 连点「就吃这个」5 次，记录页只多 1 条。
- 记完之后切换餐段，不能再记第二条。

### 5.2 三维筛选

**输入**：时段（单选：全部/早/中/晚）、口味（多选）、食材（多选）、菜品分类（多选）。

**逻辑**：同维度内取「或」，跨维度取「与」。即某菜入选当且仅当：时段匹配（非「全部」时需包含该时段）**且** 每个非空维度至少命中一个标签。

**交互**：顶部摘要条显示当前筛选与候选数，点击展开底部抽屉；抽屉内分组展示，带「重置 / 确定」。筛选变化后重绘转盘初始扇区，清空上一次结果。

**验收点**：同时选「辣」+「水产」应命中同时带两个标签的菜；只选「辣」时命中所有辣味菜。

### 5.3 食材选做法

**输入**：用户点选的食材数组、口味 / 分类单选筛选。

**处理**：调 `recommendByIngredients()` → 按命中度排序取前 8 → 应用口味 / 分类过滤 → 展示。

筛选维度就是菜品自己的标签（`FLAVOR_TAGS` / `CATEGORY_TAGS`），和菜谱页是同一组常量。
早先用的是「菜系 / 菜种」（川菜、汤羹），由 `classifyRecipe()` 按菜名正则猜出来 ——
既不是数据里的字段，又和菜谱页的筛选项对不上，同一个概念两套筛法，用户看到的就是「筛选冲突」。
那个函数和那组常量已删除，不要再加回来。

**界面**

- 搜索框实时过滤食材 chips。
- 快捷场景三个按钮一键填入常用食材。
- 食材按 8 组分区（肉禽/水产、蔬菜/菌菇、蛋奶/豆制品各自独立），组内有小标题；已选食材在顶部单独显示，可点击移除。
- 口味 / 分类用横向滚动 chips，单选，可切回「不限」。
- 结果列表：第一张为深色 featured 卡，带「最佳匹配」角标；其余为普通卡。每张显示 emoji 视觉、菜名、口味/分类/餐段标签、简要步骤、主料、收藏按钮。
- 无结果时给出明确空状态文案。

**收藏**：`collect()` 直接给候选池里那条同名记录把 `isFavorite` 置为真，跳 `/recipes/:id`。不再往别的表里写副本 —— 收藏就是菜谱那一行上的一个布尔值。

**验收点**：断网状态下选「鸡蛋 + 番茄」仍能返回结果；选任意组合都不会发起网络请求。

### 5.4 菜谱收藏

**列表页**：搜索（菜名 / 食材）、口味 / 食材筛选 chips、最近收藏 / 按菜名排序、结果数统计。卡片显示 emoji、菜名、标签、食材摘要。点卡片进详情。空状态区分「还没收藏」与「筛选无结果」。

**详情页**：显示菜名、emoji、口味/餐段标签、主要食材、制作步骤，右上角「编辑」。使用 `TopBar` 返回。

**新增 / 编辑页**：字段为菜名、制作步骤、食材列表、口味标签、适合餐段。制作步骤是**一行一步**的多行输入（保存时按换行拆成有序列表，详情页渲染成 `<ol>`），不是单行的一句话 —— 一句话的做法在详情页就是孤零零一行，说了等于没说。支持 `/recipes/new?name=xxx` 预填菜名（转盘「看做法」用）。保存后返回详情或列表。

**制作步骤**：存成一个字符串，行与行之间是换行符。详情页按换行拆开渲染成 `<ol>`，所以「一步一行」既是录入约定也是显示约定 —— 不要在某一步里塞进换行，那会变成两步。早先这里还有个「视频链接」字段，实际从没人用，已删除（连同 `normalizeUrl` / `copyText` 两个只为它存在的工具函数）。

### 5.5 饮食记录

**今日视图**

- 顶部概览卡：显示日期、记录条数、已记餐数、四个餐段的点亮状态。**只统计餐次，不显示热量或任何数字焦虑指标**。
- 按早 / 午 / 晚 / 加餐四段分组的时间线，每段显示该段记录。
- **就地添加**：每段底部一个输入框，输入菜名回车即写入（`source = 'manual'`），不跳页。
- **就地编辑**：点记录的「编辑」，菜名变输入框，回车或点「保存」提交，Esc 取消。
- 每条显示菜名、时间、来源标记（转盘 / 手动）、编辑 / 删除。
- 悬浮「＋ 记一笔」作为备选入口，可跳独立添加页。

**历史视图**

- 按日期倒序分组，每组显示当天所有记录。
- 快捷筛选：全部 / 今天 / 昨天 / 近 7 天 + 任意日期选择器。
- 同样支持就地编辑、删除。

**验收点**：临时起意吃的东西，在对应餐段输入框回车即可记下，全程不离开记录页；编辑后历史视图同步更新。

### 5.6 候选池管理

- 三个筛选：全部 / 已启用 / 自建。
- **列表按食材分类分组**：一道菜归到它命中的第一个食材标签组，保证每道菜只出现一次；
  没有食材标签的落到「其他」。顺序与食材筛选抽屉一致。
  分组标题带数量，顶部另有一条可点的分类跳转条（点一下滚到那一段）。
  —— 平铺 518 道菜要滑十几屏才能看完，找某类菜基本靠运气，这条是硬要求。
- 每行显示菜名、预设或自建标记、所有标签摘要、启用开关。
- 预设：可禁用，**不可删除**。自建：可禁用、可删除。
- 新增用底部弹层表单：菜名（必填）+ 所属时段（必填）+ 口味 / 食材 / 分类标签 chips（均可多选）。
  必填两项与选填标签之间用分隔条断开，底部弹层带拖拽把手。
- 新增菜写入 `dishes`，`isPreset = false`, `isEnabled = true`，立即可被转盘抽到。
- 从转盘页、我的页置顶卡或候选池页底部按钮进入时使用 `?add=1`，自动弹出新增表单。

### 5.7 我的

- 暖色头部（问候语 + 一句话说明）。
- 三张统计卡：饮食记录数 / 收藏菜谱数 / 候选菜品数。
- 置顶「添加菜品」卡，点击跳 `/pool?add=1`。
- 分组菜单：候选池管理、设置。
- 底部说明数据仅存本机。

**加菜入口必须出现在转盘页标题栏和我的页置顶卡两处**，不能只藏在候选池管理里。

安装到桌面不再做成页面顶部的横幅：横幅会占掉约 67px，
在 844px 高的小屏上把整页顶出可视区（只剩一条滚动缝，见 §3.1）。
现在收进「设置」页，我的页保留一个入口。

### 5.8 设置

从「我的 → 设置」进入（`/settings`），三组：

- **应用**：安装到桌面（无 `beforeinstallprompt` 时降级提示用浏览器菜单安装）、候选池管理。
- **数据**：本地数据概览（菜品 / 菜谱 / 记录数）、导出数据（本地生成 JSON 下载，不联网）、清空饮食记录（二次确认）。
- **关于**：应用名 + 版本号。

设置里不允许出现账号、登录、云同步、AI 推荐 —— 与红线一致。
导出是纯前端 `Blob` 生成，不走网络；清空只清 `mealLogs`，不动菜品和菜谱。

---


## 6. 组件规格

| 组件                  | 职责                  | 关键接口                                                                                                                          |
| ------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `WheelCanvas.vue`   | Canvas 2D 转盘绘制与旋转动画 | props: `items: string[]`, `size?: number`；emits: `spin-end(item, index)`, `center-click`；expose: `spin(targetIndex?: number)` |
| `FilterDrawer.vue`  | 三维筛选抽屉              | props: `visible`, `filters`；emits: `close`, `apply(filters)`, `reset(filters)`                                                |
| `TopBar.vue`        | 子页面返回栏              | props: `title`, `fallback?`；slot: 右侧操作区（如「编辑」按钮）                                                                              |
| `BottomNav.vue`     | 5 项底部导航             | 内部定义 tabs 数组，用 `router-link`                                                                                                  |
| `InstallPrompt.vue` | PWA 安装横幅            | 内部用 `useInstall()`，standalone / 已安装 / 已关闭时隐藏                                                                                  |

**Pinia stores**

| Store            | 状态                                  | 方法                                                                     |
| ---------------- | ----------------------------------- | ---------------------------------------------------------------------- |
| `useDishStore`   | `dishes`, `loaded`, `enabledDishes` | `load(force?)`, `filter(params)`, `save`, `create`, `toggle`, `remove` |
| `useLogStore`    | `todayLogs`, `allLogs`, `today`     | `loadToday`, `loadAll`, `add`, `update`, `remove`                      |
| `useDishStore.favorites` | `dishes.filter(d => d.isFavorite)` | 收藏状态的唯一来源，菜谱页与我的页共用               |
| `useUiStore`     | `toast`                             | `showToast(message, duration?)`                                        |

`filter()` 是转盘筛选的唯一实现，必须在 store 层，不在页面里重复写。

---

## 7. PWA 规格

**manifest**：名称「今天吃什么」，`display: standalone`，`orientation: portrait`，`theme_color: #f9b9c8`，`background_color: #fff9f5`，`start_url: './'`，图标 192/512 + maskable 各一。

**Workbox**

- App Shell（JS/CSS/HTML/SVG/PNG/字体）：构建期预缓存，`cleanupOutdatedCaches: true`。
- 图片：`StaleWhileRevalidate`，最多 80 条 / 30 天。
- `navigateFallback: 'index.html'`。
- `skipWaiting: false`，`clientsClaim: false`。
- 开发模式不注册 SW；PWA 行为须用 `npm run build && npm run preview` 验证。

**安装引导**

- 监听 `beforeinstallprompt` 并缓存事件，提供 `install()` 调用 `prompt()` + 读 `userChoice`。
- iOS 无该事件：检测 UA / `MacIntel + maxTouchPoints`，提示「分享 → 添加到主屏幕」。
- standalone 模式或已安装 / 已关闭横幅时不显示安装提示。
- 我的页也提供安装入口。

**更新提示**：`useRegisterSW()` 监听 `needRefresh`，顶部横幅提示「发现新版本」，点击调 `updateServiceWorker(true)` 强制激活并刷新，不能静默更新。

**离线能力**：转盘、筛选、记录增删改、菜谱增删改、候选池管理、食材推荐全部可用；安装提示需联网。

---

## 8. 视觉与交互规范

**设计 token**（`:root` CSS 变量）

```
--primary: #c93e60         主色（树莓玫红）
--primary-dark: #a02c48
--primary-soft: #ffe8ee
--bg: #fff9f5              页面底色（奶油底）
--card: #ffffff
--nav: #fffdfb
--fill: #fdf1f4            浅填充（chip / tag 底色）
--text: #3a2f33
--muted: #7a6b72           说明文字
--ink-soft: #5c4b52        chip / tag / 步骤正文
--border: #f6e7ea
--danger: #c0392f
--shadow: 0 6px 22px rgba(201,62,96,.10)
--radius: 16px
--nav-height: 58px
--safe-bottom: env(safe-area-inset-bottom, 0px)

/* 六色马卡龙：浅糖果底 + 同族深墨字，成对使用 */
--candy-berry: #f9b9c8   --candy-berry-ink: #8e2f46
--candy-peach: #ffd3b6   --candy-peach-ink: #8f411b
--candy-lemon: #ffeaa7   --candy-lemon-ink: #82600f
--candy-mint:  #b8e6ce   --candy-mint-ink:  #276341
--candy-sky:   #c3e0f7   --candy-sky-ink:   #2a5f8f
--candy-taro:  #dcd0f5   --candy-taro-ink:  #5f4b93
```

**约定**

- 主色为树莓玫红（`--primary`）；大面积色块一律用马卡龙浅糖果底 + 同族深墨字，
  **不使用白字压浅底**（对比度会掉到 2:1 左右）。
- 页面底是 `--bg` 奶油色 + 三团极淡糖霜径向渐变（透明度 ≤ .35），避免大面积死白。
- 卡片白底、16px 圆角、轻阴影（阴影带主色而不是灰黑）；按钮圆角 12px，点击缩放反馈。
  主按钮用「树莓 → 蜜桃」浅色渐变配深墨字。
- 转盘六个扇区循环使用六色马卡龙，相邻扇区刻意不同族；扇区之间用白色细线分隔；
  中心 GO 按钮白底 + 树莓描边，指针深莓色 + 白描边。
- **所有颜色必须写进 `:root` CSS 变量，组件里不许出现硬编码色值**；
  配色改动的验收命令是 `npm run check:palette`（WCAG AA 对比度断言，见 `scripts/check-palette.mjs`）。
- 菜品视觉统一用 emoji：对菜名做字符哈希后从一个食物 emoji 数组中取模，保证同一道菜图标稳定，不引入图片资源。
- 底部导航用 emoji + 文字，不要换成线性 SVG 图标（视觉方案已定）。
- 不追求复杂动效，唯一显著动画是转盘旋转；并提供 `prefers-reduced-motion` 降级。
- 字体栈：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif`。

---

## 9. 验收清单

完成开发后逐项自查：

- [ ] `npm run build` 通过，`vue-tsc` 零错误
- [ ] `npm run check:palette` 全绿（20 对颜色 ≥ WCAG AA）
- [ ] `npm run check:data` 全绿（518 道菜 / 90 种食材，标签与食材名合法）
- [ ] `npm run check:dist` 全绿（图标齐全、SW 预缓存主资源、`base: './'` 未被改回 `/`）
- [ ] `npm run check:version` 全绿（版本号合法、未低于最新 tag、无硬编码、已注入产物）
- [ ] `npm run check:pr` 全绿（模板类型项与分支前缀一一对应、无空板块）
- [ ] `npm run e2e` 38 项冒烟全过（需开发服务器已启动）
- [ ] `npm run verify` 一条命令串完上面七步
- [ ] 用户可见的改动已升 `package.json` 版本号并打 `vX.Y.Z` 附注标签
- [ ] 转盘连续旋转结果来自完整候选池，不是固定子集
- [ ] 晚上抽到早餐专属菜时，餐段按钮只有早餐且有提示
- [ ] 「就吃这个」写入记录并在记录页可见
- [ ] 三维筛选满足「同维或、跨维与」
- [ ] 食材推荐断网可用，按命中食材数排序
- [ ] 食材做法可一键收藏到菜谱
- [ ] 菜谱是独立 tab，每道菜都有 4 步以上的制作步骤
- [ ] 记录页可在餐段内直接输入添加、就地编辑，无需跳页
- [ ] 历史视图支持快捷日期筛选与就地编辑
- [ ] 候选池可自建 / 启停 / 删除，预设不可删；列表按食材分类分组并带跳转条
- [ ] 转盘页与我的页都有明显的添加菜品入口
- [ ] 转盘页在 844px 高的小屏上，无结果与有结果两种状态都不溢出、不用滚动
- [ ] 设置页有安装入口、数据导出与清空，且页面里没有账号 / 云同步
- [ ] 所有子页面有可用返回，直接打开也不会退出应用
- [ ] PWA manifest 有效，可安装，离线可启动核心页面
- [ ] 有新版本时提示刷新，不静默更新
- [ ] 全项目无网络 AI 调用、无图片上传入口、无热量计算
