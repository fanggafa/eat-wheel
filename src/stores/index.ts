import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Dish, DishFilterParams, MealLog, MealTime } from '@/types'
import * as db from '@/db'
import { dateKey, uid } from '@/utils/common'

export const useDishStore = defineStore('dishes', () => {
  const dishes = ref<Dish[]>([])
  const loaded = ref(false)

  const enabledDishes = computed(() => dishes.value.filter((d) => d.isEnabled))
  /** 我的收藏：全站唯一来源，我的页计数 / 菜谱页列表都读它 */
  const favorites = computed(() => dishes.value.filter((d) => d.isFavorite))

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

  async function create(input: Omit<Dish, 'id' | 'isPreset' | 'isEnabled' | 'isFavorite' | 'createdAt'>): Promise<Dish> {
    const dish: Dish = {
      ...input,
      id: uid('dish-'),
      isPreset: false,
      isEnabled: true,
      isFavorite: false,
      createdAt: Date.now(),
    }
    await save(dish)
    return dish
  }

  function byId(id: string): Dish | undefined {
    return dishes.value.find((d) => d.id === id)
  }

  function byName(name: string): Dish | undefined {
    return dishes.value.find((d) => d.name === name)
  }

  async function toggle(id: string, enabled: boolean): Promise<void> {
    const dish = byId(id)
    if (!dish) return
    await save({ ...dish, isEnabled: enabled })
  }

  /** 收藏 / 取消收藏。候选池、菜谱、食材、我的页读的都是这个字段。 */
  async function toggleFavorite(id: string): Promise<boolean> {
    const dish = byId(id)
    if (!dish) return false
    const next = !dish.isFavorite
    await save({ ...dish, isFavorite: next })
    return next
  }

  async function remove(id: string): Promise<void> {
    const dish = byId(id)
    if (dish?.isPreset) throw new Error('预设菜品不可删除')
    await db.deleteDish(id)
    await load(true)
  }

  return {
    dishes,
    loaded,
    enabledDishes,
    favorites,
    load,
    filter,
    save,
    create,
    toggle,
    toggleFavorite,
    byId,
    byName,
    remove,
  }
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
