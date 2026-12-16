import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { Dish, DishFilterParams, MealLog, MealTime } from '@/types'
import * as db from '@/db'
import { ingredientGroupOf } from '@/db/knowledge'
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

  /**
   * 唯一筛选实现：同维或、跨维与。
   *
   * 食材这一维要特别小心：`dish.ingredientTags` 存的是**具体食材**（番茄、鸡蛋、牛腩），
   * 而筛选面板给的是**大类**（蔬菜、蛋奶、肉禽）—— 直接 `includes` 比永远为假，
   * 勾了食材就是 0 道菜，看起来像「筛选坏了」。所以先把菜品的食材逐个归到大类再比。
   *
   * 不走 `groupOfDishIngredients`：那个只返回「第一个能归类的大类」，
   * 一盘「番茄炒蛋」只算蔬菜、勾蛋奶就漏了。这里要的是「任一食材属于该大类」。
   */
  function filter(params: Partial<DishFilterParams>): Dish[] {
    const mealTime = params.mealTime ?? ''
    const flavors = params.flavors ?? []
    const ingredients = params.ingredients ?? []
    const categories = params.categories ?? []
    return enabledDishes.value.filter((dish) => {
      if (mealTime && !dish.mealTimes.includes(mealTime as MealTime)) return false
      if (flavors.length && !flavors.some((f) => dish.flavorTags.includes(f))) return false
      if (ingredients.length) {
        const groups = dish.ingredientTags.map((i) => ingredientGroupOf(i))
        if (!ingredients.some((g) => groups.includes(g))) return false
      }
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
