import type { Dish } from '@/types'
import { CATALOG, categoryList, flavorList, ingredientList, mealsOf, type CatalogEntry } from './catalog'

/**
 * 预设菜品 = catalog 里的全部条目。
 *
 * 这里不再自己维护一份菜名清单 —— 早先它与 knowledge.ts 的做法表各存一份，
 * 改了一边忘了另一边就分叉。现在唯一数据源是 catalog.ts，本文件只负责
 * 把条目转成 Dish 记录并分配稳定的 preset id。
 */
export const SEED_VERSION = 7

/**
 * 把详细菜谱并进条目。
 *
 * 详细的食材用量、带小标题的步骤、小贴士存在 details.ts（独立 chunk），
 * 这里只做「按菜名对齐」：对齐上就用详细版，对不上就退回 catalog 里的简版。
 * 用菜名当键而不是给每一行再加一个 id —— 菜名本来就是这张表的唯一标识，
 * check:data 已经在断言没有重名，多一个 id 只是多一处能对不上的地方。
 */
function mergeEntry(entry: CatalogEntry, detail: { prep: string[]; steps: string[]; tips: string[] } | undefined): Dish {
  const has = Boolean(detail && (detail.steps.length || detail.prep.length || detail.tips.length))
  return {
    id: '',
    name: entry.name,
    // 有详细步骤就用详细的；否则用 catalog 里的简版
    steps: has ? detail!.steps.join('\n') : entry.steps,
    prep: has ? detail!.prep.join('\n') : '',
    tips: has ? detail!.tips.join('\n') : '',
    videoUrl: '',
    mealTimes: mealsOf(entry),
    flavorTags: flavorList(entry),
    ingredientTags: ingredientList(entry),
    categoryTags: categoryList(entry),
    isPreset: true,
    isEnabled: true,
    isFavorite: false,
    createdAt: 0,
  }
}

/**
 * 生成全部预设菜品。
 *
 * `details` 由调用方传入 —— 它来自一个动态 import 的独立 chunk。
 * 不在这里直接 `import` 是为了让首屏不背上这 100 KB：首屏只要菜名和简版做法
 * 就能画出转盘和候选池，详细做法等灌种子时再异步取。
 */
export function buildPresetDishes(
  details?: Record<string, { prep: string[]; steps: string[]; tips: string[] }>,
): Dish[] {
  const now = Date.now()
  return CATALOG.map((entry, index): Dish => {
    const dish = mergeEntry(entry, details?.[entry.name])
    return {
      ...dish,
      id: `preset-${String(index + 1).padStart(3, '0')}`,
      createdAt: now + index,
    }
  })
}

export const SEED_COUNT = CATALOG.length

/** 有多少道菜带详细做法。报告用。 */
export function detailCountOf(details: Record<string, unknown>): number {
  return Object.keys(details).length
}
