import type { Dish, MealTime } from '@/types'

/**
 * 一道菜是否命中筛选条件。
 *
 * ## 为什么单独抽出来
 *
 * 这个判断原来有**两套**：
 * - `useDishStore.filter()`（转盘用）—— 标签是**数组**，同维取或
 * - `RecipesPage` 的 `filtered`（菜谱页用）—— 标签是**单值**，自己再写一遍 includes
 *
 * 两套并存的结果是同一个概念给出不同答案：转盘按「辣 or 酸」筛出的是并集，
 * 菜谱页只有一个口味 chip 可选；而关键词维度**只有菜谱页有**，转盘里根本不存在。
 * 用户在心里只有「筛菜」一个概念，代码里却有两份口径。
 *
 * 现在两边都调这里，页面的差别只剩「在哪个数据源上迭代」
 * （转盘用 `enabledDishes`，菜谱页还要能看停用的、能只看收藏）。
 *
 * ## 语义：同维取或、跨维取与
 *
 * 三个维度各回答一个问题，互不重叠：
 * 时段 = 什么时候吃，口味 = 想要什么味道，菜品分类 = 想吃哪一类菜。
 * 同一维里勾了「辣」和「酸」是要「辣或酸」；不同维之间是「且」。
 *
 * 空数组 / 空字符串一律视为「这一维不筛」，不是「什么都筛不到」。
 */
export interface DishFilterQuery {
  /** 关键词，匹配菜名或食材名 */
  keyword?: string
  /** 时段；空串表示不限 */
  mealTime?: MealTime | ''
  /** 口味标签，同维取或 */
  flavors?: readonly string[]
  /** 分类标签，同维取或 */
  categories?: readonly string[]
}

export function matchesDish(dish: Dish, query: DishFilterQuery): boolean {
  const keyword = query.keyword?.trim().toLowerCase() ?? ''
  if (keyword) {
    /*
     * 关键词同时匹配菜名和食材。
     *
     * 只匹配菜名的话，搜「茄子」找不到「鱼香茄子」以外的菜 ——
     * 而用户搜食材往往是「我有这个，能做什么」。
     */
    const hitName = dish.name.toLowerCase().includes(keyword)
    const hitIngredient = dish.ingredientTags.some((i) => i.toLowerCase().includes(keyword))
    if (!hitName && !hitIngredient) return false
  }

  const mealTime = query.mealTime ?? ''
  if (mealTime && !dish.mealTimes.includes(mealTime as MealTime)) return false

  const flavors = query.flavors ?? []
  if (flavors.length && !flavors.some((f) => dish.flavorTags.includes(f))) return false

  const categories = query.categories ?? []
  if (categories.length && !categories.some((c) => dish.categoryTags.includes(c))) return false

  return true
}
