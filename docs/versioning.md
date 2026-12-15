# 版本与发布

> 说明「版本号怎么定、什么时候算一次发布、CHANGELOG 要不要写」。
> 提交规范见 [conventions §5](conventions.md#五提交与-pr)。

## 一、当前版本策略

`package.json` 的 `version` 目前是 **`1.2.0`**。

这是一个**个人使用的 H5 / PWA 小工具**，没有 npm 发布、没有第三方依赖它，
所以版本号的作用只有两个：

1. 让自己知道「手机上装的是哪一版」（所以转盘页标题右侧与「我的」页底部都显示了 `v1.2.0`，见 §三）
2. 出现问题时能对应到某次提交（配合 tag，见 §四）

因此采用**简化的 SemVer**，不追求严格语义：

| 版本位 | 何时 +1 | 例子 |
|---|---|---|
| MAJOR | 数据不兼容变更（DB schema 变了、老数据读不出来） | 未来若把 `dishes` 拆表 |
| MINOR | 新增用户可见功能 | 加「本周吃了什么」统计 |
| PATCH | 修 bug、改样式、改文案、改文档 | 换马卡龙配色、修转盘文字倒立 |

**版本历史**（本项目从 `1.0.0` 起按这套规则走，不补历史 tag）：

| 版本 | 内容 |
|---|---|
| `1.0.0` | 功能完整、可安装、可离线的初版 |
| `1.1.0` | 马卡龙配色重做 + 食材页多选修复 + 转盘尺寸与留白调整 |
| `1.1.1` | 项目更名为 what-to-eat：仓库名、包名、IndexedDB 名与 localStorage 键全部同步（无用户可见变化） |
| `1.2.0` | 转盘页一屏放得下（去掉顶部安装横幅、改用 `100dvh` 与高度预算）；标题加图标与版本徽章；食材页改左右两栏；候选池按食材分类分组 + 跳转条；添加菜品表单重做；安装入口搬进新的设置页 |
| `1.3.0` | 数据扩容：预设菜品 67 → 224 道（家常菜补到 200 道）、食材 30 → 80 种、本地做法 101 → 307 条，`SEED_VERSION` 3 触发老用户重灌；食材分组 5 → 8 组（肉禽/水产、蔬菜/菌菇、蛋奶/豆制品各自拆开）；版本徽章挪到标题右下角；「再转一次」水平居中；菜系/类型筛选提到食材上方并常显；筛选抽屉与添加弹层改为屏幕居中，按钮不再被顶出视口 |
| `1.3.1` | 打通「菜品 ↔ 菜谱」：候选池加菜时同步落一条同名空菜谱，食材页收藏推荐菜时同步补进候选池；删掉「我的」页重复的「添加菜品」卡片，与「候选池管理」合并成单一入口 |
| `1.4.4` | 修「记录删不掉」：`window.confirm` 在 PWA standalone 模式（iOS 加到主屏、Android TWA）下被系统静默拦掉并返回 `false`，于是「删除」点了毫无反应 —— 逻辑本身是对的，坏在确认框。四处调用点（记录页、菜谱详情、候选池、设置清空）全部换成自绘的 `ConfirmDialog`，e2e 加监听 `dialog` 事件断言全程触发 0 次。同时修「转盘还没停结果就弹出来」：`spinNow` 一开始就赋值了 `resultDish`，卡片在动效启动那一刻就挂出来；改为只在 `spin-end`（动画真正结束）赋值，并把结果卡改成居中弹层 —— 点空白处 / 按 Esc 收起回到底下的转盘，转盘保持停下的角度，「再转一次」常驻。顺带：`就吃这个` 连点 5 次只写 1 条（之前写 5 条），且记完后切餐段不再解锁（旧判据是「菜品+餐段」都对上才算已记录，点一下「晚餐」就又能记一条，正是用户报的重复记录），`这个点通常不吃这个` 这句评判用户的话换成中性的单餐段说明，收藏按钮从细线 `☆` 改成实心 `★` |
| `1.4.3` | 修转盘「再转一次没转起来」：`spin()` 的 delta 相对 `rotation % 2π` 算，取模抹掉了已转的圈数，第 3 转起终点小于起点，画布倒着转回去 —— 而单纯的像素采样断言照样绿（倒转也在变）。数学抽到 `src/utils/wheel.ts`，新增 `scripts/check-wheel.mjs` 连断言 200 转全正向（旧实现第 3 转即被检出）。同时修「页面上面的显示都是方角」：`TopBar` 原为 `margin:0 -16px` 的通栏无圆角方板，五个页面顶上都是一条方角横条，改为与卡片同档圆角的浮动卡片；菜谱页筛选项补齐为口味/食材/分类、取消默认选中「最近添加」、卡片加收藏按钮；食材页的「菜系/类型」筛选（由 `classifyRecipe` 按菜名正则猜出来，与菜谱页两套筛法打架）换成菜品自己的口味/分类，`classifyRecipe` 与 `CUISINES`/`DISH_TYPES` 一并删除 |
| `1.4.2` | 食材页推荐卡片补上「查看完整做法 ›」并整卡可点：`openRecipe()` 之前定义了却从没绑到模板上（死代码），点卡片毫无反应，用户永远到不了详情页 —— 而详情页里正好是做法和「已收藏」按钮。同时 `checkItem` 补两条断言（点卡片真的到 `#/recipes/:id`、详情页是这道菜且有做法），防它再变回死代码 |
| `1.4.1` | 修收藏失效：`dishes` 是 reactive 数组，`byId`/`byName` 返回 Vue Proxy，直接写 IndexedDB 会抛 `DataCloneError`；`save()` 统一做 plain 化（`{...dish}` 是浅拷贝，数组字段仍是 Proxy，照样炸）。同时修 e2e 的假阳性断言 —— 原先只验「菜名出现在候选池」，而内置菜本来就在候选池，收藏彻底失效时也照样绿；改为读 DB 的 `isFavorite` + 校验 ★ 变实心 + 「只看收藏」里能看到 |
| `1.4.0` | **数据模型合并成一张表**：`recipes` 表与 `useRecipeStore` 删除，做法与收藏变成 `Dish` 自己的字段，DB 升到 version 2；内置菜品 224 → 323 道（原 `knowledge.ts` 里 99 条只在做法库、从没进过候选池的菜全部并入），`SEED_VERSION` 4 触发老用户重灌；转盘「看做法」直接跳这道菜的详情，不再因查不到同名菜谱掉进「新建菜谱」；食材页、菜谱页、候选池、收藏、我的页计数现在读同一行数据 |

> **一次发布 = 一次 tag。** 中间那些准备性 commit（写文档、抽脚本、改 CI）
> 不单独发版，合并进同一次发布里。

## 二、什么时候该升版本号

**只有「部署出去了、用户手机上会变」的改动才升版本号。**

| 改动 | 升版本？ | 说明 |
|---|---|---|
| 加一个新页面 | ✅ MINOR | 用户可见 |
| 改配色 / 改图标 | ✅ MINOR | 用户可见，且 SW 会拉新资源 |
| 修一个交互 bug | ✅ PATCH | 用户可见 |
| 改 DB schema | ✅ MAJOR | 老数据可能读不出来 |
| 改 README / docs | ❌ | 不影响产物 |
| 改 CI 配置 | ❌ | 不影响产物 |
| 重构但行为完全不变 | ❌ | diff 大不等于要发版 |
| 加开发脚本（`check:palette`） | ❌ | 不进产物 |

> **判断标准**：`dist/` 的内容会不会变？会不会影响已安装用户的体验？
> 两个都不会，就不用升。

## 三、版本号会出现在哪里

| 位置 | 是否同步 | 说明 |
|---|---|---|
| `package.json` `version` | ✅ 手动改 | 唯一真相 |
| 「我的」页底部 | ✅ 自动 | `__APP_VERSION__` 构建期注入，显示成 `v1.2.0` |
| PWA manifest | ❌ | `vite-plugin-pwa` 生成的 manifest 不含 version 字段 |
| Service Worker 缓存名 | ⚠️ 自动 | Workbox 用内容哈希做 revision，不用版本号 |

**版本号通过构建期常量注入，源码里不硬编码**：

```
package.json 的 version
        ↓ vite.config.ts 的 define
   __APP_VERSION__（构建期替换成字符串字面量）
        ↓
   MyPage.vue 的 <p class="version">v{{ version }}</p>
```

`src/env.d.ts` 里只有 `declare const __APP_VERSION__: string`（类型声明，不是值）。
`scripts/check-version.mjs` 会断言源码里不出现硬编码的版本字符串。

> **显示方式刻意克制**：只在「我的」页最底部用 11px 灰字显示一次。
> 早先这里写过「界面上不显示版本号」，与 §一 的「知道自己装的是哪一版」
> 直接矛盾 —— 已经改掉。这个应用的目标用户只有自己，所以不放进导航栏，
> 但确实需要能查到。

## 四、发布流程

```powershell
# 1. 确认在 main 且工作区干净
git status

# 2. 跑完整验证（任一失败都不要发）
npm run verify

# 3. 按上面的规则改 package.json 的 version
#    （只有用户可见改动才需要）

# 4. 提交
git add -A
git commit -m "feat(palette): 换成马卡龙六色配色"

# 5. 打附注标签（版本号与 package.json 必须一致）
git tag -a v1.1.0 -m "v1.1.0：马卡龙配色重做，修食材页多选与转盘留白"

# 6. 推送 commits 与 tags（--follow-tags 只推附注标签）
git push origin main --follow-tags

# 7. 确认远端 tag 已存在
git ls-remote --tags origin
```

**没有 `npm version` 脚本，没有自动 CHANGELOG。** 提交信息本身按
`<type>(<scope>): <中文简述>` 写，`git log --oneline` 就是变更记录。
为这个体量的项目维护 CHANGELOG 是纯粹的负担。

### 4.1 为什么必须打 tag

**`package.json` 的 version 不进 git 的历史检索，tag 才进。**
没有 tag 时，想回答「手机上装的 1.1.0 到底是哪次提交」只能靠翻 log 猜；
有 tag 时 `git show v1.1.0` 就能看到那次发布包含了什么。

**用附注标签（`-a`）而不是轻量标签**：轻量标签只是提交的一个别名，没有作者、
日期和说明；附注标签是独立的 git 对象，`git show v1.1.0 --stat` 能看到完整信息。

### 4.2 打 tag 的时机

| 时机 | 是否打 tag |
|---|---|
| 用户可见的改动已推送、验证通过 | ✅ 立刻打 |
| 只改了 docs / CI / 开发脚本 | ❌ 不打（没进产物） |
| 一次发布含多个 commit | ✅ 在最后一个 commit 上打一次 |

> **历史不补打 tag。** 补出来的日期是假的，会让 `git describe` 之类的工具
> 给出错误答案。本项目从 `1.0.0` 起按这套规则走，
> 但 `1.0.0` 对应的提交（初版）是规则确立前产生的，同样不补。

## 五、Service Worker 与版本的关系（重点）

版本号和 SW 更新**没有直接关系**，但有一件事必须知道：

**每次 `npm run build` 产出的资源文件名都带内容哈希，所以每次 build 都是一个「新版本」。**

```
assets/WheelPage-BIRE5-KK.js   ← 这次 build
assets/WheelPage-Cx7fQ2ab.js   ← 下次 build（改了代码）
```

只要 `dist/` 内容变了，`sw.js` 的预缓存清单就变，用户下次打开就会看到
「发现新版本」提示。**这正是设计意图**：不发版也能让改动生效，
而是否更新由用户决定（`registerType: 'prompt'`）。

**推论**：不要为了「让用户拿到新版本」而频繁升 `package.json` 的版本号 ——
那个数字不进产物，对更新提示毫无影响。

## 六、DB schema 变更（唯一需要 MAJOR 的情况）

`what-to-eat-db` 目前是 **version 2**。要加表 / 加索引 / 改字段时：

```ts
// src/db/index.ts
dbPromise = openDB<EatWheelDB>(DB_NAME, 2, {   // ← 版本号 +1
  upgrade(db, oldVersion) {
    if (oldVersion < 2) {
      // 增量迁移：只做「从 1 到 2」需要的操作
      // 注意：不能直接 createObjectStore 已存在的表，会抛 ConstraintError
    }
  },
})
```

三条必须遵守：

1. **`upgrade` 回调里必须判断 `oldVersion`**，否则老用户升级时会重复执行、
   或者对新用户执行了不该执行的迁移。
2. **不要用「删库重建」解决 schema 变更** —— 那会连带删掉用户的菜品和记录。
3. **改了 schema 要在 [architecture §4.1](architecture.md) 同步**，
   并把这一节也更新。

如果某个变更真的无法迁移（例如彻底换存储方案），那才需要：

```ts
// 清库前必须让用户明确知道数据会丢 —— 本应用不做「静默清库」
await deleteDB('what-to-eat-db')
localStorage.removeItem('what-to-eat-seed-version')
```

**本项目至今没有做过破坏性迁移**，也尽量别做。

## 七、种子数据的版本号是另一回事

别把 `package.json` 的 `version` 和 `SEED_VERSION` 搞混：

| | `package.json` `version` | `SEED_VERSION`（`src/db/seed.ts`） |
|---|---|---|
| 管什么 | 发布批次 | **预设菜品数据**的批次 |
| 存在哪 | 仓库（并注入产物） | `localStorage['what-to-eat-seed-version']` |
| 改了会怎样 | 「我的」页底部显示的数字变了 | **老用户下次打开会重新灌入预设菜品** |
| 什么时候改 | 用户可见的发版 | 改了 `catalog.ts` 的菜品 / 标签 / 餐段 |

当前 `SEED_VERSION = 2`。加菜品、改标签、调餐段都要 +1，
否则老用户永远看不到新菜（`seedPresets()` 里 `stored < SEED_VERSION` 才写入）。

**升 `SEED_VERSION` 是安全的**：它会保留用户的启停状态、不碰自建菜品
（详见 [architecture §4.2](architecture.md#42-预设菜品种子带版本号的幂等刷新)）。

## 八、规则靠脚本来守

版本规则由 `scripts/check-version.mjs`（`npm run check:version`）强制，
已接进 `npm run verify` 与 CI：

| 断言 | 防的是什么 |
|---|---|
| `version` 是合法 SemVer 且不带 `v` | 写成 `v1.1.0` 会让 tag 变成 `vv1.1.0` |
| 最新 tag 不低于 `version` | 版本号回退几乎是笔误 |
| 源码里无硬编码版本号 | 唯一真相必须是 `package.json` |
| 构建产物含 `version` | `__APP_VERSION__` 注入失效会让页面显示 `undefined` |
| `versioning.md` 含 `git tag -a` | 防止本节的发布流程漏掉打 tag 这一步 |

最后一条是「用脚本检查文档里有没有某段文字」，看着多余，
但它守的正是最容易漏的环节：文档少写一步，照着做就一定少做一步。
