import type { MealTime } from '@/types'

/**
 * 菜品类型与标签解析工具。
 *
 * 数据本体（888 行紧凑元组）在 catalog-rows.ts，不在这里。
 *
 * 为什么要分家：那张表约 150 KB 源码 / 480 KB 打包产物，而 stores → db/index
 * → seed.ts 是一条静态 import 链，数据只要留在这个文件里就会被无条件打进首屏
 * （实测首屏 JS 477.8 KB，超出 400 KB 门禁）。真正需要全表只有两处：灌种子
 * 和食材页的本地推荐，两处都可以动态 import，于是首屏只剩类型和几个纯函数。
 *
 * 早先菜名与做法分别存在 seed.ts 和 knowledge.ts，靠「菜名相同」隐式关联，
 * 改了一边忘了另一边就分叉 —— 实测 9 处口味、3 处餐段对不上。现在唯一数据源
 * 是 catalog-rows.ts，做法只是菜的一个字段，同名冲突从结构上消失。
 */
export interface CatalogEntry {
  name: string
  /** 餐段码：b 早餐 / l 午餐 / d 晚餐 */
  meals: string
  /** 口味，多值用 / 分隔 */
  flavors: string
  /** 具体食材，多值用 / 分隔；都是 INGREDIENT_GROUPS 里出现过的名字 */
  ingredients: string
  /** 分类，多值用 / 分隔 */
  categories: string
  /** 一句话做法 */
  steps: string
}

/** 紧凑元组，字段顺序同 CatalogEntry：名/餐段/口味/食材/分类/做法 */
export type Row = [string, string, string, string, string, string]

const split = (v: string): string[] => v.split('/').filter(Boolean)

const MEAL_CODE: Record<string, MealTime> = { b: 'breakfast', l: 'lunch', d: 'dinner' }

/** 餐段码 → MealTime[] */
export function mealsOf(entry: CatalogEntry): MealTime[] {
  return split(entry.meals)
    .map((c) => MEAL_CODE[c])
    .filter((m): m is MealTime => Boolean(m))
}

export const flavorList = (entry: CatalogEntry): string[] => split(entry.flavors)
export const ingredientList = (entry: CatalogEntry): string[] => split(entry.ingredients)
export const categoryList = (entry: CatalogEntry): string[] => split(entry.categories)
