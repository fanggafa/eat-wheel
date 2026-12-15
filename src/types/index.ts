export type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

/**
 * 一道菜。候选池、转盘、菜谱、食材推荐、收藏全都读它，一个 id 走遍全场。
 *
 * 早先做法单独存在 recipes 表里，两表靠「菜名相同」隐式关联：改个菜名关联就断，
 * 于是候选池有的菜在菜谱页搜不到、食材页推荐的做法收藏了才出现。
 * 现在做法就是菜品自己的字段，不存在「关联」这回事。
 */
export interface Dish {
  id: string
  name: string
  /** 一句话做法；内置菜与自建菜都放这里 */
  steps: string
  /** 视频链接，可为空 */
  videoUrl: string
  mealTimes: MealTime[]
  flavorTags: string[]
  ingredientTags: string[]
  categoryTags: string[]
  isPreset: boolean
  isEnabled: boolean
  /** 收藏 = 这道菜进了「我的收藏」。全站唯一来源，不再另算。 */
  isFavorite: boolean
  createdAt: number
}

export interface MealLog {
  id: string
  dishName: string
  mealTime: MealTime
  imageBlob: null
  source: 'wheel' | 'manual'
  loggedAt: number
  dateKey: string
}

export interface WheelFilters {
  mealTime: '' | 'breakfast' | 'lunch' | 'dinner'
  flavors: string[]
  ingredients: string[]
  categories: string[]
}

export interface DishFilterParams extends WheelFilters {}

export const FLAVOR_TAGS = ['鲜', '香', '辣', '清淡', '酸甜', '咸香'] as const
export const INGREDIENT_TAGS = ['水果', '水产', '肉禽', '蔬菜', '蛋奶', '主食', '饮料'] as const
export const CATEGORY_TAGS = ['减脂餐', '放纵餐', '孕妇餐', '疗养餐', '家常菜', '快手菜'] as const

export const MEAL_LABELS: Record<MealTime, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
}

export const MEAL_ORDER: MealTime[] = ['breakfast', 'lunch', 'dinner', 'snack']

export const DISH_MEAL_TIMES: MealTime[] = ['breakfast', 'lunch', 'dinner']
