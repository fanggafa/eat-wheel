# 架构与数据流

> 说明「代码怎么组织、数据从哪来到哪去、每个模块负责什么」。
> 代码规范见 [conventions](conventions.md)，部署见 [deployment](deployment.md)。

## 一、整体形态

```
┌─────────────────────────────────────────────┐
│  浏览器（手机为主，375–430px）                │
│                                             │
│  Vue 3 SPA（hash 路由，12 条）                  │
│    ↓ 读写                                    │
│  Pinia store（4 个，内存缓存）                │
│    ↓ 读写                                    │
│  IndexedDB「what-to-eat-db」（唯一的持久层）     │
│                                             │
│  Service Worker（离线缓存，用户确认后更新）    │
└─────────────────────────────────────────────┘
        ↑ 无后端、无网络请求、无账号
```

**没有后端。** 静态文件 + 浏览器本地存储就是全部。这也意味着：

| 事实 | 后果 |
|---|---|
| 数据在 IndexedDB | 换设备 / 清缓存即丢失，是**预期行为**，不是 bug |
| 无网络请求 | 断网可用，推荐逻辑全是本地计算 |
| 无账号 | 不需要登录、不需要同步、没有隐私风险 |

## 二、启动流程

`src/main.ts` 只有 18 行，顺序很重要：

```ts
async function bootstrap(): Promise<void> {
  initInstall()      // ① 先注册 beforeinstallprompt 监听
  await initDB()     // ② 打开 DB 并灌入/刷新预设菜品
  const app = createApp(App)
  app.use(createPinia())
  app.use(router)
  app.mount('#app')  // ③ DB 就绪后才挂载
}
bootstrap()
```

**为什么 ① 在 ② 之前**：`beforeinstallprompt` 事件可能在应用挂载前就触发，
晚注册会彻底漏掉，导致「安装到桌面」按钮永远不出现（Chrome 只发一次）。

**为什么 ② 在挂载之前**：页面 `onMounted` 里直接 `await dishStore.load()`，
如果 DB 还没打开会读到空结果，转盘显示「0 道候选」然后跳回来，闪一下很难看。

## 三、路由表

hash 模式（`createWebHashHistory`），共 **7 条 + 1 条兜底**：

| 路径 | 组件 | `meta.nav` | 说明 |
|---|---|---|---|
| `/` | `WheelPage` | ✅ | 转盘 |
| `/ingredients` | `IngredientsPage` | ✅ | 食材选做法 |
| `/recipes` | `RecipesPage` | ✅ | 菜谱列表 |
| `/recipes/:id/edit` | `RecipeEditPage` | — | 编辑 |
| `/recipes/:id` | `RecipeDetailPage` | — | 详情 |
| `/my` | `MyPage` | ✅ | 我的 |
| `/settings` | `SettingsPage` | — | 设置（安装、关于） |
| `/:pathMatch(.*)*` | → `/` | — | 兜底重定向 |

`meta.nav === true` 的 4 条显示底部导航（对应 4 个 Tab）。
`meta.fallback` 给子页指定「直接打开时返回哪」，目前只有 `/settings` 用到（回 `/my`）。

**`/logs`（饮食记录）整条链路已删除**（1.9.5）。用户的原话是「记录页没啥用，删掉；
卡片做记录的功能也可以删了；清空饮食记录的也可以删了；然后优化下使用到记录的卡片界面，
显得更合理好看」。这个页面当初只为显示「就吃这个」写进去的条目而存在；
转盘侧不再记录之后它永远是空的，于是页面、卡片上的记录动作、设置页的清空行、
`useLogStore`、`MealLog` 类型、`mealLogs` 对象存储一起删干净 ——
留着表只会让旧用户的数据在磁盘上永远躺着一份没人读的副本。
`src/utils/common.ts` 里 `dateKey` / `formatTime` / `formatDateLabel` / `formatDayLabel` /
`formatMonthLabel` / `currentMealTime` / `parseMealTimes` / `uid` 全是记录专用，同步删除
（删前用脚本核过引用数为 0）。

**`/pool`（候选池管理）已删除**（1.9.3）。它列的就是这 542 道菜，和 `/recipes`
是同一份数据、同一批菜名，两页重复到只差一个启用开关 —— 用户的原话是
「我的菜谱和候选池管理有点重复了，把候选池管理删了吧，那个启用停用按钮改到我的菜谱，
菜品页收藏按钮左边即可」。启用开关现在在菜谱卡和菜谱详情页上
（`EnabledSwitch.vue`，位置固定在收藏星左边），停用仍然写 `Dish.isEnabled`，
转盘抽取走 `enabledDishes`，语义没变只是换了入口。
候选池页原来那个「已启用 N / 自建 N」的计数没有跟着一起消失，
1.9.5 补在菜谱页的 `.resultbar__state` 上（「能转 541 道 · 停用 1 道」，
全启用时写「542 道全部启用」），并且连同「已停用 N」这枚筛选开关一起给 ——
只给数字的话，用户看到「停用 2 道」却没有任何办法在 542 道里找到那两道。

**这个开关长什么样，改过两次**。1.9.3 搬过来时是个 40×24 的圆角滑块，**一个字都没写** ——
用户截图圈着它说「菜品的按钮没提示不知道作用」：没碰过的人不知道它管什么
（收藏？分享？删除？），也不知道现在是什么状态（得先记住「左=关」这个约定）。
1.9.4 改成「启用 ｜ 停用」两段式：两个词一直可见，当前状态那段实心高亮。
但两段式在 390px 的结果卡动作行里量出 **84px**（行宽 302px，占 42%），
把主按钮挤到折行、整行从 42px 撑到 62px，用户的原话是「文字占位置太多，效果太差了」。
于是 1.9.4 末收敛成**单按钮**：只写当前状态的两个字（「启用」/「停用」，50px），
状态另由实心/空心状态点 + 背景色承载 —— 布尔控件说清一件事就够了，
不需要把两个选项并排摆出来。语义仍是 `role="switch"` + `aria-checked`，
`aria-label` 用状态式的「红烧肉 启用状态」——
屏幕阅读器读「红烧肉 启用状态，开关，已选中」才对得上控件的实际含义。

**为什么用 hash 模式**：GitHub Pages / 任意静态托管都不支持服务端 rewrite，
history 模式刷新子路由必然 404。hash 模式配合 `base: './'`，部署到任何子路径都不用改配置。

**`router-view` 的 key 是 `route.path` 而不是 `fullPath`** —— 原因见
[conventions §3.1](conventions.md#31-router-view-的-key-用-path不用-fullpath)。

## 四、数据层

### 4.1 DB schema（`what-to-eat-db`，version 3）

| 表 | keyPath | 索引 | 用途 |
|---|---|---|---|
| `dishes` | `id` | — | 全部菜品（来自 catalog 的预设），做法、收藏都是它自己的字段 |

**`mealLogs` 表在 1.9.5 删掉了**（version 2 → 3，升级回调里
`deleteObjectStore('mealLogs')`）。记录页、「就吃这个」、设置页的「清空饮食记录」
一起下架之后，这张表没有任何读写方 —— 留着它只会把用户磁盘上的老数据
永远留在那儿：没有页面能看、也没有入口能清。

**一道菜只有一行。** v1 时期 `dishes` 与 `recipes` 是两张表，靠 `dishName` 同名隐式关联，
同一道菜存在两份记录、两个 id：

- 改菜名 → 关联立刻断开，候选池的菜在菜谱页搜不到
- 口味、餐段各写一遍 → 实测 9 处口味、3 处餐段对不上
- 内置 224 道菜只写了 `dishes`，`recipes` 里没有 → 「候选池的菜没有菜谱」
- 食材页推荐来自第三份数据（`knowledge.ts` 的 `RAW`，307 条）→ 推荐的做法不在池里

这些都不是显示 bug，是数据模型把一件事拆成了三份。v2 合并成一张表：

```
Dish { id, name, steps, videoUrl, mealTimes, flavorTags,
       ingredientTags, categoryTags, isPreset, isEnabled, isFavorite, createdAt }
```

于是「关联」这个概念不存在了 —— 转盘转出的 `dish.id` 直接就是详情页的路由参数，
收藏就是这一行的 `isFavorite`，候选池 / 菜谱 / 食材 / 我的 / 设置读到的是同一行。

v1 → v2 升级时 `recipes` 表被 `deleteObjectStore` 丢弃，旧的同名字段直接消失，
不做迁移 —— 那份数据本来就是 `dishes` 的副本，且大多是空步骤的壳。

`src/db/index.ts` 用 `idb` 的 `openDB` 封装，导出的函数都是裸 CRUD：
`getAllDishes` / `putDish` / `deleteDish`、`getAllLogs` / `getLogsByDate` / `putLog` / `deleteLog` / `clearLogs`。

### 4.2 唯一数据源：`catalog.ts`

542 道菜全部在 `src/db/catalog.ts` 里，一行一道；详细做法（用量 / 小标题步骤 / 小贴士）单独在 `src/db/details.ts`，按菜名挂接、懒加载：

```ts
const ROWS: Row[] = [
  // 名, 餐段, 口味, 食材, 分类, 做法
  ['番茄炒蛋', 'b/l/d', '鲜/酸甜', '番茄/鸡蛋', '家常菜/减脂餐', '鸡蛋炒散盛出，番茄炒出汁后回锅翻炒'],
]
```

`seed.ts` 不再维护自己的菜名清单，只负责把 catalog 转成 `Dish` 并分配稳定 id
（`preset-001`…）。`knowledge.ts` 只剩食材的三级分类表。

`check:data` 会断言这件事：`seed.ts` 里若再次出现 `SEED_TUPLES` 就报错，
防止数据重新分叉成两份。

### 4.2.1 详细做法：`details.ts` 为什么要单独一个文件

`DETAILS` 按菜名挂接三段内容（`prep` 食材用量 / `steps` 带小标题的步骤 / `tips` 小贴士），
当前覆盖**全部 542 道**，catalog 的简版做法只作兜底。

拆开的原因只有一条：**首屏体积**。这段数据约 633 KB（542 道 × 约 250 字正文，共 3103 步），
拼进 `catalog.ts` 会让首屏 JS 从 364 KB 涨到近 1 MB，直接撞破 `check:dist` 的 400 KB 门禁。

做法是 `db/index.ts` 在灌种子时**动态 import**：

```ts
const { DETAILS } = await import('./details')
const presets = buildPresetDishes(DETAILS)
```

Rollup 把它切成独立 chunk，只在播种那一次加载。Service Worker 照常预缓存，
离线依旧可用 —— 代价是首屏那次 seeding 多一个本地 chunk 的读取。

键是菜名，写错就静悄悄退回简版（界面上看不出任何异常），所以 `check:data`
断言每个键都能在 `ROWS` 里找到。

### 4.3 预设菜品种子：带版本号的幂等刷新

`SEED_VERSION`（当前 **12**）+ localStorage key `what-to-eat-seed-version`。

三条必须保住的语义：

1. **用户的启停与收藏不能被刷掉** —— 写入时用旧记录的 `isEnabled` / `isFavorite` 覆盖种子默认值。
2. **预设菜品绝不能被删** —— 删除的准入条件是 `isPreset === false`（早期版本留下的自建记录）。
3. **用户改过的做法不被空值覆盖** —— `steps` / `prep` / `tips` 都写成
   `dish.x || old?.x || ''`：新种子没这段内容时保留用户填的，而不是清空。

### 4.4 数据规模（写文档 / 改数据时必须同步）

| 数据 | 数量 | 来源 |
|---|---|---|
| 菜品 | **542**（含全部预设菜） | `src/db/catalog.ts` 的 `ROWS` |
| 详细做法 | **542**（全部菜品） | `src/db/details.ts` 的 `DETAILS` |
| 食材 | **163**（6 大类 / 20 小分类） | `src/db/knowledge.ts` 的 `INGREDIENT_GROUPS` |

`ROWS` 用紧凑元组存：`[菜名, 餐段码(b/l/d), 口味, 食材, 分类, 做法]`，多值用 `/` 分隔，
启动时由 `buildPresetDishes()` 展开成 `Dish`。每道菜自带做法，所以不存在
「菜品数」和「做法数」两个数字 —— 它们天然相等。

### 4.4.1 分类名最多 4 个字（界面反过来约束数据）

这条规矩写死在 `src/db/knowledge.ts` 的 `CATEGORY_TITLE_MAX = 4`，
由 `npm run check:data` 断言，超了直接构建失败。

**为什么数据要给界面让路**：食材页左栏是固定宽度的一列
（`.body { grid-template-columns: 112px 1fr }`）。固定宽度是为了切大类时整栏不伸缩 ——
宽度要是跟着名字长短变，右边两列 chip 会跟着重排，用户的原话是
「这框左右应该固定大小啊，不能字体长度不一样，就又大又小的」。

而固定宽度就必须有个上限。112px 下条目可用 96px，正好装下「4 字名 + 2 位数字」。
名字能到 5 个字，数字就被挤出卡片 —— **这个 bug 已经发生过两次**
（「瓜果茄豆 14」「米面粉条 11」，截图上数字半截在框外）。

两次都是先调 CSS 顶过去，治不了根：只要名字还能变长，同样的事就会再来一遍。
所以这次反过来框住数据。4 这个数不是拍的 —— 现有 20 个小分类里最长就是 4 字，
说明 4 字够表达；起不出来的短名（「浆果柑橘」而不是「浆果与柑橘类」）对用户也更好扫。

对应地，`scripts/e2e-check.mjs` 里有两条断言在浏览器里量真实像素：
逐个大类查 `scrollWidth > clientWidth`（有没有被裁），
以及切遍所有大类看左栏宽度是否**始终相等**（会不会一大一小）。
数据断言管「名字会不会变长」，像素断言管「真的装下了没有」，两头都堵上。

## 五、状态层：2 个 Pinia store

`src/stores/index.ts` 全部用 setup 语法（`defineStore('x', () => {...})`）。

| store | 持有 | 关键方法 |
|---|---|---|
| `useDishStore` | `dishes`、`loaded`、`enabledDishes`、`favorites` | `load(force)`、`filter(params)`、`create`、`save`、`toggle`、`toggleFavorite`、`byId`、`byName`、`remove` |
| `useUiStore` | `toast` | `showToast(msg, duration)` |

`useLogStore` 在 1.9.5 随记录功能一起删掉了 —— 它持有的三份数据
（今日记录、全部记录、今日汇总）没有任何页面再读。

`favorites` 是 `dishes.filter(d => d.isFavorite)`，收藏状态只有这一处 ——
候选池、菜谱、食材、我的页计数、设置页统计读的都是它，不会各算一套。

### 5.1 `filter()` 是唯一的筛选实现

```ts
function filter(params: Partial<DishFilterParams>): Dish[] {
  return enabledDishes.value.filter((dish) => {
    if (mealTime && !dish.mealTimes.includes(mealTime)) return false
    if (flavors.length && !flavors.some((f) => dish.flavorTags.includes(f))) return false
    if (ingredients.length && !ingredients.some((i) => dish.ingredientTags.includes(i))) return false
    if (categories.length && !categories.some((c) => dish.categoryTags.includes(c))) return false
    return true
  })
}
```

**「同维取或、跨维取与」**：每一维内部用 `.some()`（有一个命中就算），
维与维之间用 `return false`（必须全部满足）。

> **不要在页面里再写一份筛选逻辑。** 转盘页和候选池页都用这个方法，
> 两处各写一份必然出现「转盘筛出来的和候选池显示的不一致」这种幽灵 bug。

### 5.2 store 是内存缓存，DB 是真相

`load()` 用 `loaded` 标记避免重复读表；所有写操作都是
**先写 DB → 再 `load(true)` 强制重读**。不维护「本地数组 + DB」两份状态，
避免写了一半的不一致。数据量只有几十到几百条，重读的成本可以忽略。

## 六、页面层：7 个页面 + 10 个组件 + 2 个 composable

```
src/pages/
├── WheelPage.vue          724 行  转盘（结果卡是停稳后弹出的浮层）
├── RecipesPage.vue        620 行  菜谱列表
├── IngredientsPage.vue    584 行  食材选菜品
├── SettingsPage.vue       366 行  设置（安装 / 数据）
├── RecipeDetailPage.vue   273 行  菜谱详情
├── MyPage.vue             264 行  我的
└── RecipeEditPage.vue     228 行  菜谱新建/编辑（同一组件）

src/components/
├── WheelCanvas.vue        197 行  Canvas 2D 转盘（纯绘制 + 动画）
├── FilterDrawer.vue       194 行  三维筛选抽屉
├── DishCard.vue           189 行  菜品卡片（菜谱 / 食材推荐 / 转盘结果共用）
├── ConfirmDialog.vue      115 行  自绘二次确认弹层（替代 window.confirm）
├── EnabledSwitch.vue      105 行  启用/停用圆钮（34×34，和收藏星等大）
├── DishActions.vue         90 行  卡片操作区 = 收藏星在上 + 启停在下
├── TopBar.vue              77 行  返回 + 标题 + 右侧插槽
├── BottomNav.vue           71 行  4 项底部导航
├── FavoriteButton.vue      53 行  收藏按钮（星标 + 边框，flat 变体给深底卡片）
└── FavoriteStar.vue        44 行  自绘 SVG 收藏星（唯一的星形图形）

src/composables/
├── useDishActions.ts       68 行  启停 / 收藏的**唯一**实现（含提示文案）
└── useInstall.ts           51 行  PWA 安装引导
```

（行数是 1.9.5 的实际值，不四舍五入到整十 —— 这个数字最大的用处是
「打开文件比对这个数」时能立刻发现文档过期。）

### 6.0 一个操作区只能有一套实现（1.9.4）

早先「启用 / 停用」在 `RecipesPage`、`RecipeDetailPage`、`WheelPage` 里各手写了一遍，
收藏在四个页面里各写了一遍。加「转盘结果卡上也要能停用」的时候，
第五份拷贝差点又被贴出来 —— 那是这个项目最容易变成屎山的地方：
**同一件事有几处实现，就有几处会各自漂移。**

所以 1.9.4 按「逻辑 / 原子 / 组合」三层拆开，页面只剩「把新对象放哪」：

```
useDishActions.ts    setEnabled / toggleEnabled / toggleFavorite —— 逻辑 + 文案 + 失败回滚
      ↓ 被这两个组件调用
EnabledSwitch.vue    34×34 圆钮「启用」/「停用」   FavoriteButton.vue  34×34 圆星
      ↓ 二者组合（竖排一列：星在上、启停在下）↓
DishActions.vue      卡片操作区（flat 变体适配深色底）
      ↓
三处只写 @toggled / @favorited="onDishChanged"
```

几条定下来的规矩：

- **逻辑不写在页面里**。页面调用 `useDishActions()`，不要自己拼 `dishStore.toggle` + toast。
- **`useDishActions` 返回全新的 `Dish` 对象**，不是 `void` 或 `boolean`。
  这样页面才能写 `dish.value = await setEnabled(d, next)` ——
  转盘结果卡有个坑：`wheelDishes` 存的是**开转那一刻的对象快照**，
  不按 id 回填的话，收藏完星标点了没反应（这个 bug 真实发生过）。
- **收藏不可撤销的地方用 `removable: false`**（默认）：菜谱卡、食材推荐卡、转盘结果卡上
  再点一次只提示「已经收藏过了」；取消收藏只放在详情页，那里有明确按钮。
- **深色卡片传 `flat`**：星标和开关在深色背景上用白描边 + 半透明白底，
  这套样式归 `FavoriteButton` / `EnabledSwitch` 自己管，页面不要覆盖。
- **排布写死在组件里，不开 `layout` 开关**（1.9.5）。一度加过
  `layout?: 'row' | 'stack'`，想让列表卡保持横排 —— 但用户要的是
  「菜谱页是一样的，复用，别又搞几套代码」，三处本来就该长得一样。
  留着那个 prop 就是留一套没人传的分支，下一个人还得先读它才知道该写什么。
- **控件尺寸只写在组件里**。`DishActions` 改竖排那一轮顺手把两个控件
  捏成了 34×26，用户立刻指出「没让你改收藏按钮和启停按钮的大小啊」——
  页面只负责摆放，尺寸归组件。

`scripts/e2e-check.mjs` 有四组断言盯着这件事：菜谱卡上开关数必须等于星标数
（少一个说明操作区被拆开了）、**开关和星等大（34×34、圆角 50%）**、
**开关在星下面（整组只有 34px 宽）**、转盘结果卡上也要能停用且停用后卡片不关。

`ConfirmDialog` 存在的原因值得单独记一笔：它要替代的不是「丑一点的 confirm」，
而是**一个在 PWA standalone 模式下不工作的 confirm**。iOS 添加到主屏、Android TWA
启动时系统会静默拦掉 `window.confirm` 并返回 `false`，于是删除按钮点了没反应 ——
用户看到的是「删除按钮是没用的」，而代码逻辑本身完全正确。
所以这不只是样式统一，是功能可用性问题。

**新建 / 编辑共用组件、集中在同一文件里** 是刻意的：
`RecipeEditPage` 靠 `route.params.id` 判断模式。
两份几乎一样的表单分开维护，一定会漂移。

### 6.1 转盘的三段式数据流

```
dishStore.filter(filters)   →  candidates（全部已启用候选）
        ↓ pickRandom
    chosen（真正被抽中的那一道）
        ↓ shuffle(其余).slice(0, 11)
    11 道陪衬
        ↓ shuffle([chosen, ...rest])
    wheelDishes（12 格，顺序打乱，chosen 位置随机）
        ↓ wheelRef.spin(index)
    Canvas 转到 index 对应扇区
```

**关键点**：12 格只是「展示」。
抽取永远在**全部候选**上等概率进行，不是「从 12 格里选」——
这是规格的硬要求（DESIGN.md §5），也是这个转盘和市面上固定 12 格的转盘的根本区别。

### 6.2 `WheelCanvas` 的绘制要点

| 项 | 实现 |
|---|---|
| 半径 | `size * 0.43`，起始角 `-π/2`（12 点方向） |
| 停位 | `targetRotation = -(index + 0.5) * angle` |
| 缓动 | `easeOutCubic`，5–7 圈，`2800 + random() * 500` ms |
| 扇区色 | 6 色马卡龙循环，相邻刻意不同族 |
| 分割线 | 白色 1.5px 描边 |
| 文字 | 15/13/11px，`radius - 14` 处右对齐 |
| 左半边文字倒立 | `cos(mid) < 0` 时 `rotate(π)` + 左对齐（仅静止态） |
| DPR | 上限 3，避免高分屏撑爆 canvas |
| 中心 | 白底 GO + 树莓描边 + 深墨字，半径 `radius * 0.2` |

旋转结束的顺序是 `rotation = finalRotation` → `spinning = false` → `draw()` → `emit(...)`，
**先落值再重绘再通知**，否则会闪一帧到错误角度。

### 6.3 推荐（食材页）的数据流

```
用户勾选食材（最多若干）
        ↓
recommendByIngredients(selected)   ← src/utils/ai.ts
        ↓
CATALOG（src/db/catalog.ts，542 道）
        ↓ 按「命中食材数」降序，同分按菜名 localeCompare('zh')，取前 8
        ↓ 再按口味 / 分类过滤（与菜谱页同一组 FLAVOR_TAGS / CATEGORY_TAGS）
SuggestedRecipe[]
```

**`src/utils/ai.ts` 的名字是历史遗留**，里面**没有任何 AI**：
只是给本地 catalog 套了层命名。看到这个文件名不要以为项目接了模型 ——
规格明确禁止联网 AI 与 API Key。

### 6.4 记录页的「行内编辑」（已随记录功能删除，1.9.5）

这一段原本描述的是 `LogsPage` 的时间线：每条记录可以就地改成别的餐段 / 删除，
每个餐段底部有输入框可以直接新增，**全程不跳页**（DESIGN.md §5 的要求）。

**1.9.5 整条链路下架之后，这条要求失去载体。** 它讲的是一种编辑体验，
而记录功能本身已经不存在了 —— 保留这段只会让后来的人去找一个不存在的页面。
如果哪天记录功能回来，这条要求仍然成立：就地编辑、不跳页。

`/logs/add` 和 `/logs/:id/edit` 两条路由随之删除，`src/pages` 从 9 个文件回到 7 个。

## 七、样式层

只有两个地方定义样式：

| 位置 | 内容 |
|---|---|
| `src/style.css`（451 行） | `:root` 设计变量、reset、共享类（`.card` `.btn` `.tag` `.chip` `.page` `.empty` 等） |
| 各组件 `<style scoped>` | 组件私有布局 |

没有 CSS 框架，没有预处理器，没有 CSS-in-JS。
**共享类只能有一个定义处**（`style.css`），页面里不要复制粘贴一份改改
—— 曾经出现过三个页面各有一份 `.tag` 定义，改配色时漏掉两个。

配色与可访问性约定见 [conventions §2](conventions.md#二配色与可访问性本项目的核心约定)。

## 八、PWA 层

`vite-plugin-pwa` + Workbox，配置在 `vite.config.ts`。

| 项 | 值 | 理由 |
|---|---|---|
| `registerType` | `prompt` | **不静默更新**，规格要求由用户点刷新 |
| `skipWaiting` / `clientsClaim` | 均 `false` | 同上，配合 prompt 模式 |
| `navigateFallback` | `index.html` | SPA 兜底 |
| `globPatterns` | `js css html svg png ico woff2` | 预缓存 34 个条目，约 314 KiB |
| 运行时缓存 | `request.destination === 'image'` → `StaleWhileRevalidate`（80 条 / 30 天） | 图片走运行时，不进预缓存 |
| `devOptions.enabled` | `false` | 开发模式不注册 SW |

`App.vue` 用 `useRegisterSW()` 拿到 `needRefresh`，顶部弹「发现新版本 → 立即刷新 / 稍后」。

**这三个值互相咬合，改一个必须检查另两个**：`registerType: 'prompt'` 配
`skipWaiting: true` 会导致「提示还没弹出来，页面已经自己换了」。
细节见 [deployment](deployment.md)。

## 九、类型层

`src/types/index.ts`（68 行）是唯一的类型来源：

```ts
type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

interface Dish      { id, name, mealTimes, flavorTags, ingredientTags, categoryTags, isPreset, isEnabled, createdAt }
interface Recipe    { id, dishName, videoUrl, steps, ingredients, flavorTags, mealTimes, createdAt }
interface MealLog   { id, dishName, mealTime, imageBlob: null, source: 'wheel' | 'manual', loggedAt, dateKey }
interface WheelFilters { mealTime, flavors, ingredients, categories }
```

`imageBlob` 恒为 `null` —— 这是**刻意保留的字段**，与规格「不允许图片上传」呼应：
类型上留了位置，实现上永远不填，任何人想加图片功能时都会先看到它并读到这条注释。

三个标签常量 `FLAVOR_TAGS` / `INGREDIENT_TAGS` / `CATEGORY_TAGS` 用 `as const`，
UI 里的可选按钮从这个数组渲染，**不要另写一份字符串数组**。

## 十、目录速查

```
what-to-eat/
├── .github/                    CI、PR 模板、Issue 模板
├── docs/                       本目录：约定 / 架构 / 部署 / 版本 / 菜品
├── public/icons/               PWA 图标（192 / 512 / maskable）+ favicon.svg
├── scripts/
│   ├── generate-icons.py       马卡龙图标生成（Pillow，4× 超采样）
│   ├── check-palette.mjs       20 对颜色的 WCAG AA 断言
│   ├── check-data.mjs          菜品 / 做法 / 食材数据校验
│   ├── check-dist.mjs          构建产物校验（可安装 / 可离线 / 可子路径部署）
│   ├── check-version.mjs       版本号与 tag 一致性校验
│   ├── check-pr.mjs            PR 模板类型项与分支前缀一致性校验
│   ├── pr-url.mjs              生成预填标题的 compare 链接 + 改动说明
│   ├── shots.mjs               截图脚本（人工核对视觉用，输出到 shots/）
│   └── e2e-check.mjs           Playwright 冒烟验收（56 项）
├── src/
│   ├── components/             5 个共享组件
│   ├── composables/useInstall.ts   安装状态（单例，模块级 ref）
│   ├── db/                     index.ts / seed.ts / knowledge.ts
│   ├── pages/                  10 个页面
│   ├── router/index.ts         12 条路由 + 兜底
│   ├── stores/index.ts         4 个 Pinia store
│   ├── types/index.ts          类型与标签常量
│   ├── utils/                  common.ts（工具）/ wheel.ts（转盘角度数学）/ ai.ts（本地推荐的皮）
│   ├── App.vue                 布局、更新提示、Toast、安装提示
│   ├── main.ts                 启动
│   └── style.css               设计变量 + 共享类
├── index.html
├── vite.config.ts              Vite + PWA
├── tsconfig.json
└── package.json
```
