/**
 * PR 模板守卫（`npm run check:pr`）。
 *
 * 守的是**结构与一致性**，不是「模板里有哪几行字」：
 *   1. 模板「类型」区与 conventions §5.4 的分支前缀一一对应
 *   2. 每一项都标注了版本位（MINOR / PATCH / MAJOR）
 *   3. 只有 feat 是 MINOR，其余都是 PATCH
 *   4. 5 个板块齐全且顺序稳定
 *   5. 剥掉 HTML 注释后没有空板块（「改动说明」除外）
 *   6. `## 改动说明` 锚点还在（pr-url.mjs 靠它定位）
 *
 * 为什么要脚本守：模板和文档是两处独立维护的分类，
 * 两套并存时没人会觉得需要同步，于是会悄悄差几类。
 * 加一种分支前缀却忘了加模板项，这里必须红。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

const TEMPLATE = read('.github/pull_request_template.md')
const CONVENTIONS = read('docs/conventions.md')

let failed = 0
const pass = (m) => console.log(`PASS  ${m}`)
const fail = (m) => {
  failed++
  console.log(`FAIL  ${m}`)
}

/** 取模板 `## 类型` 到下一个 `##` 之间的内容 */
function typeSection(md) {
  const start = md.indexOf('\n## 类型')
  if (start < 0) throw new Error('模板里找不到 `## 类型` 区')
  const rest = md.slice(start + 1)
  const end = rest.indexOf('\n## ', 1)
  return end < 0 ? rest : rest.slice(0, end)
}

/** 取 conventions §5.4 表格里的分支前缀 */
function documentedPrefixes(md) {
  const start = md.indexOf('### 5.4')
  if (start < 0) throw new Error('conventions.md 里找不到 §5.4')
  const rest = md.slice(start)
  const end = rest.indexOf('\n### ', 1)
  const section = end < 0 ? rest : rest.slice(0, end)
  return [...section.matchAll(/^\|\s*`([a-z]+)\/`/gm)].map((m) => m[1])
}

// —— 1. 类型项与文档前缀一致 ——
let documented = []
try {
  documented = documentedPrefixes(CONVENTIONS)
} catch (err) {
  fail(err.message)
}
// 先自检解析成功：若解析为空，下面的 toEqual([]) 会假绿
if (documented.length > 5) {
  pass(`conventions §5.4 解析出 ${documented.length} 个分支前缀`)
} else {
  fail(`conventions §5.4 的前缀没解析出来（得到 ${documented.length} 个）`)
}

const templateTypes = [...typeSection(TEMPLATE).matchAll(/^- \[ \] `([a-z]+)`/gm)].map((m) => m[1])

if (!templateTypes.length) {
  fail('模板「类型」区没解析出任何项')
} else {
  const a = [...templateTypes].sort().join(',')
  const b = [...documented].sort().join(',')
  if (a === b) {
    pass(`模板类型项与 §5.4 前缀一致（${templateTypes.length} 种）`)
  } else {
    fail(`模板类型与 §5.4 前缀不一致\n        模板: ${a}\n        文档: ${b}`)
  }
}

// —— 2/3. 每项标注版本位，且只有 feat 是 MINOR ——
const items = typeSection(TEMPLATE).match(/^- \[ \] .+$/gm) || []
if (!items.length) {
  fail('模板「类型」区没有勾选项')
} else {
  const noBump = items.filter((l) => !/（(MINOR|PATCH|MAJOR)）/.test(l))
  if (noBump.length) fail(`${noBump.length} 项没标版本位：${noBump.join(' | ')}`)
  else pass(`${items.length} 项都标注了版本位`)

  const wrong = []
  for (const line of items) {
    const type = (line.match(/`([a-z]+)`/) || [])[1]
    const bump = (line.match(/（(MINOR|PATCH|MAJOR)）/) || [])[1]
    const expected = type === 'feat' ? 'MINOR' : 'PATCH'
    if (bump && bump !== expected) wrong.push(`${type} 标成 ${bump}，应为 ${expected}`)
  }
  if (wrong.length) fail(`版本位标错：${wrong.join('；')}`)
  else pass('只有 feat 是 MINOR，其余都是 PATCH')
}

// —— 4. 五个板块齐全且顺序稳定 ——
const heads = (TEMPLATE.match(/^## .+$/gm) || []).map((h) => h.replace(/^##\s*/, ''))
const EXPECTED = ['改动说明', '类型', '影响范围', '自查清单', '截图（UI 改动必填）']
if (heads.join('|') === EXPECTED.join('|')) {
  pass('5 个板块齐全、顺序正确')
} else {
  fail(`板块不符\n        实际: ${heads.join(' | ')}`)
}

// —— 5. 剥掉注释后没有空板块 ——
const stripComments = (md) => md.replace(/<!--[\s\S]*?-->\n?/g, '')
const cleaned = stripComments(TEMPLATE)
const sections = cleaned.split(/^## /m).slice(1)
const empty = []
for (const sec of sections) {
  const name = sec.split('\n')[0].trim()
  if (name === '改动说明') continue // 唯一合法的空节：内容由提交者现填
  const bodyText = sec.split('\n').slice(1).join('\n').replace(/^-\s*\[[ x]\]\s*$/gm, '').trim()
  // 只有标题、或只剩空勾选项，算空节
  if (!bodyText || /^[-\s[\]x]*$/.test(bodyText)) empty.push(name)
}
if (empty.length) fail(`剥掉注释后这些板块是空的：${empty.join('、')}`)
else pass('剥掉注释后没有空板块')

// —— 6. 改动说明锚点还在 ——
if (TEMPLATE.includes('<!-- 这个 PR 做了什么')) pass('`## 改动说明` 占位锚点还在（pr-url.mjs 依赖）')
else fail('模板里缺少「改动说明」占位注释，pr-url.mjs 会定位失败')

if (failed) {
  console.log('')
  console.error(`PR 模板校验未通过（${failed} 项）`)
  process.exitCode = 1
} else {
  console.log('')
  console.log('PR 模板校验通过')
}
