export type MealTime = 'breakfast' | 'lunch' | 'dinner' | 'snack'

export interface Dish {
  id: string
  name: string
  mealTimes: MealTime[]
  flavorTags: string[]
  ingredientTags: string[]
  categoryTags: string[]
  isPreset: boolean
  isEnabled: boolean
  createdAt: number
}

export interface Recipe {
  id: string
  dishName: string
  videoUrl: string
  steps: string
  ingredients: string[]
  flavorTags: string[]
  mealTimes: MealTime[]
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

export interface SuggestedRecipe {
  name: string
  stepsBrief: string
  flavor: string
  mealTime: string
  ingredients?: string[]
  cuisine?: string
  dishType?: string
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
