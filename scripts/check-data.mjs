/**
 * 菜品 / 食材数据的结构校验（`npm run check:data`）。
 *
 * 为什么需要它：数据是「紧凑元组 + 中文标签」，TypeScript 只能保证是 string，
 * 保证不了：
 *   1. 菜品引用的食材名是否真的在食材表里（写错就永远推荐不出来）
 *   2. 标签是否都是常量里的值（写错就筛选不到）
 *   3. 餐段码拼错（'1' / 'x'）会被静默过滤成空数组
 *   4. 有没有菜缺做法（菜谱页会显得像没关联）
 * 这些错误不会报错、不会崩溃，只会让功能悄悄失效 —— 所以必须断言。
 *
 * 现在只有一张表（catalog.ts），因此这里也只校验这一份数据。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(root, p), 'utf8')

const knowledge = read('src/db/knowledge.ts')
const catalogSrc = read('src/db/catalog.ts')
const seed = read('src/db/seed.ts')
const types = read('src/types/index.ts')

let failed = 0
const fail = (msg) => {
  failed++
  console.log(`FAIL  ${msg}`)
}
const ok = (msg) => console.log(`PASS  ${msg}`)

/** 取 `export const X ... = [` 到配对的 `]` 之间的文本 */
function block(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker)
  if (s < 0) return ''
  const e = endMarker ? src.indexOf(endMarker, s) : src.length
  return src.slice(s, e < 0 ? src.length : e)
}

// —— 1. 食材表 ——
const groupBlock = block(knowledge, 'INGREDIENT_GROUPS', 'export const INGREDIENTS')
const groups = [...groupBlock.matchAll(/title: '([^']+)'[\s\S]*?items: \[([\s\S]*?)\]/g)].map((m) => ({
  title: m[1],
  items: [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]),
}))
const knownIngredients = new Set(groups.flatMap((g) => g.items))
const ingredientTotal = knownIngredients.size

if (groups.length === 8) ok(`食材分为 ${groups.length} 组`)
else fail(`食材应为 8 组，实际 ${groups.length} 组`)

const dupIngredient = groups.flatMap((g) => g.items).filter((x, i, a) => a.indexOf(x) !== i)
if (!dupIngredient.length) ok(`${ingredientTotal} 种食材无重名`)
else fail(`食材重名：${[...new Set(dupIngredient)].join('、')}`)

// —— 2. 解析菜品表 ——
const rowBlock = block(catalogSrc, 'const ROWS: Row[] = [', 'const split =')
const rowRe = /^\s*\['((?:[^'\\]|\\.)*)', '([^']*)', '([^']*)', '([^']*)', '([^']*)', '((?:[^'\\]|\\.)*)'\],$/gm
const rows = [...rowBlock.matchAll(rowRe)].map((m) => ({
  name: m[1],
  meals: m[2],
  flavors: m[3],
  ingredients: m[4],
  categories: m[5],
  steps: m[6],
}))

if (rows.length > 0) ok(`解析到 ${rows.length} 道菜`)
else fail('没能解析出菜品，检查 catalog.ts 的 ROWS 写法是否仍是一行一条')

// 菜名不能重复：重复会让「按名字找菜」拿到错的那条
const dupName = rows.map((r) => r.name).filter((x, i, a) => a.indexOf(x) !== i)
if (!dupName.length) ok('菜名无重复')
else fail(`菜名重复：${[...new Set(dupName)].join('、')}`)

// 每道菜都要有做法，否则菜谱页看着像没关联
const noSteps = rows.filter((r) => !r.steps.trim())
if (!noSteps.length) ok('每道菜都有做法')
else fail(`有 ${noSteps.length} 道菜缺做法：${noSteps.slice(0, 8).map((r) => r.name).join('、')}`)

// 做法必须是「分步」的：详情页按换行拆成有序列表，
// 只有一句话的菜在详情页就是孤零零一行，等于没写怎么做。
const stepList = (r) => r.steps.split('\\n').map((s) => s.trim()).filter(Boolean)
const thinSteps = rows.filter((r) => stepList(r).length < 4)
if (!thinSteps.length) {
  ok('每道菜的制作步骤都不少于 4 步')
} else {
  fail(`有 ${thinSteps.length} 道菜的步骤少于 4 步：${thinSteps.slice(0, 8).map((r) => `${r.name}(${stepList(r).length}步)`).join('、')}`)
}

// 近似重名：一个菜名包含另一个（「啤酒鸭」/「啤酒鸭煲」）时，
// 两道菜在候选池里看着像同一道，转盘也会重复抽到同一种菜。
//
// 但包含关系不等于重复 —— 「清蒸鲈鱼」和「清蒸鲈鱼片」是整条和切片两种做法，
// 「三明治」和「金枪鱼三明治」是两种馅。这两个字段都相同才算真重复。
const nearDup = []
for (const a of rows) {
  for (const b of rows) {
    if (a === b || b.name.length <= a.name.length || !b.name.includes(a.name)) continue
    if (a.meals === b.meals && a.ingredients === b.ingredients && a.categories === b.categories) {
      nearDup.push(`${a.name} / ${b.name}`)
    }
  }
}
if (!nearDup.length) ok('没有互相包含的近似菜名')
else fail(`近似重名（该合并成一道）：${nearDup.slice(0, 8).join('、')}`)

// —— 3. 食材名必须在食材表里 ——
const unknown = new Set()
for (const row of rows) {
  for (const i of row.ingredients.split('/').filter(Boolean)) {
    if (!knownIngredients.has(i)) unknown.add(`${row.name}(${i})`)
  }
}
if (!unknown.size) ok('所有菜引用的食材都在食材表里')
else fail(`引用未知食材（永远推荐不出来）：${[...unknown].slice(0, 10).join('、')}`)

// —— 4. 标签合法性 ——
const pick = (name) => {
  const m = types.match(new RegExp(`export const ${name} = \\[([^\\]]*)\\]`))
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : []
}
const FLAVOR = pick('FLAVOR_TAGS')
const INGREDIENT = pick('INGREDIENT_TAGS')
const CATEGORY = pick('CATEGORY_TAGS')
if (FLAVOR.length && INGREDIENT.length && CATEGORY.length) {
  ok(`标签常量：口味 ${FLAVOR.length} / 食材 ${INGREDIENT.length} / 分类 ${CATEGORY.length}`)
} else {
  fail('未能从 types/index.ts 解析出三个标签常量')
}

const badTag = { flavor: new Set(), category: new Set(), meal: new Set() }
for (const row of rows) {
  const codes = row.meals.split('/').filter(Boolean)
  if (!codes.length) badTag.meal.add(`${row.name}(空)`)
  for (const c of codes) {
    if (!['b', 'l', 'd'].includes(c)) badTag.meal.add(`${row.name}(${row.meals})`)
  }
  for (const f of row.flavors.split('/').filter(Boolean)) {
    if (!FLAVOR.includes(f)) badTag.flavor.add(`${row.name}(${f})`)
  }
  for (const c of row.categories.split('/').filter(Boolean)) {
    if (!CATEGORY.includes(c)) badTag.category.add(`${row.name}(${c})`)
  }
}
const tagFailures = Object.entries(badTag).filter(([, v]) => v.size)
if (!tagFailures.length) {
  ok('餐段码与口味 / 分类标签全部合法')
} else {
  for (const [dim, set] of tagFailures) {
    fail(`${dim} 有不合法取值（筛选里勾不到）：${[...set].slice(0, 8).join('、')}`)
  }
}

// —— 5. 单一数据源：不允许再出现第二份菜品表 ——
if (!/SEED_TUPLES/.test(seed)) ok('seed.ts 不再维护独立的菜品清单')
else fail('seed.ts 里又出现了 SEED_TUPLES，数据又分叉成两份')

const seedVersion = seed.match(/export const SEED_VERSION = (\d+)/)?.[1] ?? '?'
const dbVersion = read('src/db/index.ts').match(/const DB_VERSION = (\d+)/)?.[1] ?? '?'

console.log('')
console.log(`菜品 ${rows.length} 道 · 食材 ${ingredientTotal} 种 · SEED_VERSION ${seedVersion} · DB_VERSION ${dbVersion}`)

if (failed) {
  console.error(`\n${failed} 项数据校验未通过`)
  process.exitCode = 1
} else {
  console.log('\n全部数据校验通过')
}
