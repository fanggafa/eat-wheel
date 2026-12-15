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
  /** 制作步骤：一行一步，用换行分隔 */
  steps: string
  /**
   * @deprecated 界面上已经没有视频链接了（编辑页不显示、详情页不显示）。
   *
   * 字段留着是因为它已经躺在 IndexedDB 的旧记录里，删类型等于让老数据多一个未知字段。
   * 现在它只是一个安静的空字符串：没有入口写它，也没有地方读它。
   */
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

/**
 * 筛选与编辑页用的标签常量。
 *
 * **这三个数组必须覆盖 catalog.ts 里实际出现的所有取值**，
 * 否则那些菜在筛选里勾不到 —— 写对了数据却筛不出来，等于数据没用。
 * `npm run check:data` 会断言这一点，加了新标签忘了往这里补就会红。
 *
 * 早先是 6 / 7 / 6 个，补齐菜谱后实际用到 12 种口味、14 种分类，
 * 于是按真实频次重排并补全（家常菜 402 道排最前，方便优先勾到）。
 */
export const FLAVOR_TAGS = [
  '香',
  '咸香',
  '清淡',
  '鲜',
  '酸甜',
  '辣',
  '酱香',
  '蒜香',
  '奶香',
  '孜然',
  '果香',
  '麻',
] as const
export const INGREDIENT_TAGS = ['水果', '水产', '肉禽', '蔬菜', '蛋奶', '主食', '饮料'] as const
export const CATEGORY_TAGS = [
  '家常菜',
  '快手菜',
  '减脂餐',
  '疗养餐',
  '汤羹',
  '早餐',
  '主食',
  '下饭菜',
  '凉菜',
  '放纵餐',
  '甜品',
  '夜宵',
  '儿童餐',
  '孕妇餐',
] as const

export const MEAL_LABELS: Record<MealTime, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
}

export const MEAL_ORDER: MealTime[] = ['breakfast', 'lunch', 'dinner', 'snack']

export const DISH_MEAL_TIMES: MealTime[] = ['breakfast', 'lunch', 'dinner']
