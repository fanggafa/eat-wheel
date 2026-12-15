import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Dish, DishFilterParams, MealLog, MealTime, Recipe } from '@/types'
import * as db from '@/db'
import { dateKey, uid } from '@/utils/common'

export const useDishStore = defineStore('dishes', () => {
  const dishes = ref<Dish[]>([])
  const loaded = ref(false)

  const enabledDishes = computed(() => dishes.value.filter((d) => d.isEnabled))

  async function load(force = false): Promise<void> {
    if (loaded.value && !force) return
    dishes.value = await db.getAllDishes()
    loaded.value = true
  }

  /** 唯一筛选实现：同维或、跨维与 */
  function filter(params: Partial<DishFilterParams>): Dish[] {
    const mealTime = params.mealTime ?? ''
    const flavors = params.flavors ?? []
    const ingredients = params.ingredients ?? []
    const categories = params.categories ?? []
    return enabledDishes.value.filter((dish) => {
      if (mealTime && !dish.mealTimes.includes(mealTime as MealTime)) return false
      if (flavors.length && !flavors.some((f) => dish.flavorTags.includes(f))) return false
      if (ingredients.length && !ingredients.some((i) => dish.ingredientTags.includes(i))) return false
      if (categories.length && !categories.some((c) => dish.categoryTags.includes(c))) return false
      return true
    })
  }

  async function save(dish: Dish): Promise<void> {
    await db.putDish(dish)
    await load(true)
  }

  async function create(input: Omit<Dish, 'id' | 'isPreset' | 'isEnabled' | 'createdAt'>): Promise<Dish> {
    const dish: Dish = {
      ...input,
      id: uid('dish-'),
      isPreset: false,
      isEnabled: true,
      createdAt: Date.now(),
    }
    await save(dish)
    return dish
  }

  async function toggle(id: string, enabled: boolean): Promise<void> {
    const dish = dishes.value.find((d) => d.id === id)
    if (!dish) return
    await save({ ...dish, isEnabled: enabled })
  }

  async function remove(id: string): Promise<void> {
    const dish = dishes.value.find((d) => d.id === id)
    if (dish?.isPreset) throw new Error('预设菜品不可删除')
    await db.deleteDish(id)
    await load(true)
  }

  return { dishes, loaded, enabledDishes, load, filter, save, create, toggle, remove }
})

export const useLogStore = defineStore('logs', () => {
  const todayLogs = ref<MealLog[]>([])
  const allLogs = ref<MealLog[]>([])
  const today = ref(dateKey())
  const loadedAll = ref(false)

  const byLoggedAtDesc = (a: MealLog, b: MealLog) => b.loggedAt - a.loggedAt

  async function loadToday(): Promise<void> {
    today.value = dateKey()
    todayLogs.value = (await db.getLogsByDate(today.value)).sort(byLoggedAtDesc)
  }

  async function loadAll(): Promise<void> {
    allLogs.value = (await db.getAllLogs()).sort(byLoggedAtDesc)
    loadedAll.value = true
  }

  async function add(input: {
    dishName: string
    mealTime: MealTime
    source: 'wheel' | 'manual'
    loggedAt?: number
    dateKey?: string
  }): Promise<MealLog> {
    const loggedAt = input.loggedAt ?? Date.now()
    const log: MealLog = {
      id: uid('log-'),
      dishName: input.dishName,
      mealTime: input.mealTime,
      imageBlob: null,
      source: input.source,
      loggedAt,
      dateKey: input.dateKey ?? dateKey(new Date(loggedAt)),
    }
    await db.putLog(log)
    await loadToday()
    await loadAll()
    return log
  }

  async function update(log: MealLog): Promise<void> {
    await db.putLog(log)
    await loadToday()
    await loadAll()
  }

  async function remove(id: string): Promise<void> {
    await db.deleteLog(id)
    await loadToday()
    await loadAll()
  }

  async function clearAll(): Promise<void> {
    await db.clearLogs()
    await loadToday()
    await loadAll()
  }

  return { todayLogs, allLogs, today, loadToday, loadAll, add, update, remove, clearAll }
})

export const useRecipeStore = defineStore('recipes', () => {
  const recipes = ref<Recipe[]>([])
  const loaded = ref(false)

  async function load(force = false): Promise<void> {
    if (loaded.value && !force) return
    recipes.value = await db.getAllRecipes()
    loaded.value = true
  }

  async function save(recipe: Recipe): Promise<void> {
    await db.putRecipe(recipe)
    await load(true)
  }

  async function create(input: Omit<Recipe, 'id' | 'createdAt'>): Promise<Recipe> {
    const recipe: Recipe = { ...input, id: uid('recipe-'), createdAt: Date.now() }
    await save(recipe)
    return recipe
  }

  async function remove(id: string): Promise<void> {
    await db.deleteRecipe(id)
    await load(true)
  }

  function findByName(name: string): Recipe | undefined {
    return recipes.value.find((r) => r.dishName === name)
  }

  return { recipes, loaded, load, save, create, remove, findByName }
})

export const useUiStore = defineStore('ui', () => {
  const toast = ref('')
  let timer: ReturnType<typeof setTimeout> | null = null

  function showToast(message: string, duration = 1800): void {
    toast.value = message
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      toast.value = ''
      timer = null
    }, duration)
  }

  return { toast, showToast }
})
