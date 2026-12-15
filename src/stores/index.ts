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

  /**
   * 写库前必须转成 plain 对象。
   *
   * `dishes` 是 reactive 数组，`byId` / `byName` 返回的是 Vue Proxy。
   * IndexedDB 的结构化克隆不能克隆 Proxy，会抛 DataCloneError。
   * 而 `{ ...dish }` 只是浅拷贝 —— 顶层成了普通对象，但 mealTimes /
   * flavorTags 这些数组字段还是 Proxy，照样炸。
   *
   * 所以统一用 JSON 深拷贝兜住：Dish 全是基本类型和字符串数组，
   * 没有 Date / Blob / undefined 语义，JSON 往返是安全的。
   */
  function toPlain(dish: Dish): Dish {
    return JSON.parse(JSON.stringify(dish)) as Dish
  }

  async function save(dish: Dish): Promise<void> {
    await db.putDish(toPlain(dish))
    await load(true)
  }

  /**
   * 新建一道菜。
   *
   * `videoUrl` / `prep` / `tips` 都是可选并在这里兜底成空串：
   * 界面上要么没有这个输入框（videoUrl），要么允许留空（食材准备、小贴士），
   * 让每个调用方（编辑页、食材页收藏/看做法、候选池快速添加）各自补一遍纯噪音。
   */
  async function create(
    input: Omit<
      Dish,
      'id' | 'isPreset' | 'isEnabled' | 'isFavorite' | 'createdAt' | 'videoUrl' | 'prep' | 'tips'
    > & {
      videoUrl?: string
      prep?: string
      tips?: string
    },
  ): Promise<Dish> {
    const dish: Dish = {
      videoUrl: '',
      prep: '',
      tips: '',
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
    // 同 dish：调用方可能传进来的是响应式记录，Proxy 没法结构化克隆
    await db.putLog(JSON.parse(JSON.stringify(log)) as MealLog)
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
