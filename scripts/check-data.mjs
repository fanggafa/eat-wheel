/**
 * 菜品 / 做法 / 食材数据的结构校验（`npm run check:data`）。
 *
 * 为什么需要它：这三份数据都是「字符串数组 + 中文标签」，
 * TypeScript 只能保证是 string[]，保证不了：
 *   1. 做法里写的食材名是否真的在食材表里（写错就永远推荐不出来）
 *   2. 预设菜品的标签是否都是 SELECT 常量里的值（写错就筛选不到）
 *   3. 餐段码拼错（'1' / 'x'）会被静默过滤成空数组
 * 这些错误不会报错、不会崩溃，只会让功能悄悄失效 —— 所以必须断言。
 */
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(root, p), 'utf8')

const knowledge = read('src/db/knowledge.ts')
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
const groups = [...groupBlock.matchAll(/title: '([^']+)'[\s\S]*?items: \[([^\]]*)\]/g)].map((m) => ({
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

// —— 2. 做法里的食材名 ——
const rawBlock = block(knowledge, 'const RAW:', 'export function classifyRecipe')
const recipes = [...rawBlock.matchAll(/^\s*r\(([\s\S]*?)\),\s*$/gm)].map((m) => m[1])
if (recipes.length > 0) ok(`解析到 ${recipes.length} 条做法`)
else fail('没能解析出任何做法，检查 RAW 的写法是否仍是 r(...) 一行一条')

const unknown = new Set()
for (const body of recipes) {
  // 最后一个数组参数才是食材列表
  const arr = body.match(/\[([^\]]*)\]\s*$/)
  if (!arr) {
    fail(`做法缺少食材数组：${body.slice(0, 40)}`)
    continue
  }
  for (const m of arr[1].matchAll(/'([^']+)'/g)) {
    if (!knownIngredients.has(m[1])) unknown.add(m[1])
  }
}
if (!unknown.size) ok('所有做法引用的食材都在食材表里')
else fail(`做法里出现未知食材（永远推荐不出来）：${[...unknown].join('、')}`)

// —— 3. 预设菜品的标签 ——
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

const seedBlock = block(seed, 'SEED_TUPLES', 'export const SEED_VERSION')
const tuples = [...seedBlock.matchAll(/^\s*\['([^']+)', '([^']*)', '([^']*)', '([^']*)', '([^']*)'\]/gm)]
if (tuples.length > 0) ok(`解析到 ${tuples.length} 道预设菜品`)
else fail('没能解析出预设菜品，检查 SEED_TUPLES 的元组格式')

const badTag = { flavor: new Set(), ingredient: new Set(), category: new Set(), meal: new Set() }
for (const [, name, meals, flavors, ingredients, categories] of tuples) {
  for (const c of meals.split('/')) {
    if (!['b', 'l', 'd'].includes(c)) badTag.meal.add(`${name}(${meals})`)
  }
  if (!meals.split('/').length) badTag.meal.add(`${name}(空)`)
  for (const f of flavors.split('/').filter(Boolean)) {
    if (!FLAVOR.includes(f)) badTag.flavor.add(`${name}(${f})`)
  }
  for (const i of ingredients.split('/').filter(Boolean)) {
    if (!INGREDIENT.includes(i)) badTag.ingredient.add(`${name}(${i})`)
  }
  for (const c of categories.split('/').filter(Boolean)) {
    if (!CATEGORY.includes(c)) badTag.category.add(`${name}(${c})`)
  }
}
const tagFailures = Object.entries(badTag).filter(([, v]) => v.size)
if (!tagFailures.length) {
  ok('预设菜品的餐段码与三个标签维度全部合法')
} else {
  for (const [dim, set] of tagFailures) {
    fail(`${dim} 有不合法取值（筛选里勾不到）：${[...set].slice(0, 8).join('、')}`)
  }
}

// —— 4. 计数汇报（文档里的硬数字以这里为准） ——
const seedVersion = seed.match(/export const SEED_VERSION = (\d+)/)?.[1] ?? '?'
console.log('')
console.log(`预设菜品 ${tuples.length} 道 · 本地做法 ${recipes.length} 条 · 食材 ${ingredientTotal} 种 · SEED_VERSION ${seedVersion}`)

if (failed) {
  console.error(`\n${failed} 项数据校验未通过`)
  process.exitCode = 1
} else {
  console.log('\n全部数据校验通过')
}
