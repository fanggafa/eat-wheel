## 改动说明

<!-- 这个 PR 做了什么，为什么做。两三句即可，细节让 diff 说 -->

## 类型

<!-- 单选，与提交信息前缀一致。只有用户可见的发版才需要动 package.json 的 version -->

- [ ] `feat` — 新功能（用户可见）
- [ ] `fix` — 修 bug（用户可见）
- [ ] `style` — 配色、视觉、样式（用户可见，且 SW 会拉新资源）
- [ ] `refactor` — 重构，行为不变
- [ ] `perf` — 性能优化
- [ ] `docs` — 只改文档
- [ ] `chore` — 工程配置、依赖、脚本、CI

## 影响范围

> 涉及哪些页面 / 模块，例如「转盘页的筛选抽屉」「`style.css` 的配色变量」。
> 没影响用户可见界面的写「无」。这一行是提示，填的时候整段替换掉。

## 自查清单

<!-- 不适用的直接勾掉并在后面注明「不适用」，别留空让人猜 -->

- [ ] 本地跑过 `npm run verify` 并通过（build + palette + data + dist + version + e2e 六步）
- [ ] 用户可见的改动：`package.json` 的 `version` 已按 `docs/versioning.md` §二 递增
- [ ] 改了配色：`check-palette.mjs` 的断言同步更新，且 `DESIGN.md` §8 的变量表也改了
- [ ] 改了预设菜品 / 做法数据：`SEED_VERSION` 已 +1，且菜追加在数组末尾（不插中间）
- [ ] 改了交互：已截图人工核对（E2E 抓不到纯交互 bug，见 `docs/conventions.md` §3.1）
- [ ] 没有提交 `node_modules/` / `dist/` / `shots/` / 临时脚本
- [ ] 全项目仍无网络 AI 调用、无图片上传入口、无热量计算

## 截图（UI 改动必填）

> 375px 宽度下截一张。纯逻辑或文档改动写「无」。
