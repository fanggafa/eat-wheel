import type { Dish } from '@/types'
import { CATALOG, categoryList, flavorList, ingredientList, mealsOf } from './catalog'

/**
 * 预设菜品 = catalog 里的全部条目。
 *
 * 这里不再自己维护一份菜名清单 —— 早先它与 knowledge.ts 的做法表各存一份，
 * 改了一边忘了另一边就分叉。现在唯一数据源是 catalog.ts，本文件只负责
 * 把条目转成 Dish 记录并分配稳定的 preset id。
 */
export const SEED_VERSION = 5

export function buildPresetDishes(): Dish[] {
  const now = Date.now()
  return CATALOG.map((entry, index): Dish => ({
    id: `preset-${String(index + 1).padStart(3, '0')}`,
    name: entry.name,
    // 做法就存在菜品这一行上，菜谱页直接读它，不需要另一张表
    steps: entry.steps,
    videoUrl: '',
    mealTimes: mealsOf(entry),
    flavorTags: flavorList(entry),
    ingredientTags: ingredientList(entry),
    categoryTags: categoryList(entry),
    isPreset: true,
    isEnabled: true,
    isFavorite: false,
    createdAt: now + index,
  }))
}

export const SEED_COUNT = CATALOG.length
