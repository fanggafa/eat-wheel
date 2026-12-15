<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import WheelCanvas from '@/components/WheelCanvas.vue'
import FilterDrawer from '@/components/FilterDrawer.vue'
import { useDishStore, useLogStore, useRecipeStore, useUiStore } from '@/stores'
import { MEAL_LABELS, type Dish, type MealTime, type WheelFilters } from '@/types'
import { candyClass, currentMealTime, dishEmoji, pickRandom, shuffle } from '@/utils/common'

const router = useRouter()
const dishStore = useDishStore()
const logStore = useLogStore()
const recipeStore = useRecipeStore()
const ui = useUiStore()

// 构建期常量，与「我的」页用的是同一个值（vite.config.ts 的 define 注入）。
const version = __APP_VERSION__

const wheelRef = ref<InstanceType<typeof WheelCanvas> | null>(null)
const filters = ref<WheelFilters>({ mealTime: '', flavors: [], ingredients: [], categories: [] })
const drawerVisible = ref(false)
const wheelDishes = ref<Dish[]>([])
const resultDish = ref<Dish | null>(null)
const chosenMeal = ref<MealTime>('lunch')
const spinning = ref(false)
const size = ref(300)

const wheelNames = computed(() => wheelDishes.value.map((d) => d.name))
const candidates = computed(() => dishStore.filter(filters.value))

const filterChips = computed(() => {
  const chips: string[] = []
  if (filters.value.mealTime) chips.push(MEAL_LABELS[filters.value.mealTime as MealTime])
  chips.push(...filters.value.flavors, ...filters.value.ingredients, ...filters.value.categories)
  return chips
})

const hasFilter = computed(() => filterChips.value.length > 0)

const resultMealTimes = computed<MealTime[]>(() => {
  if (!resultDish.value) return []
  const supported = resultDish.value.mealTimes.filter((m) => m !== 'snack')
  return supported.length ? supported : resultDish.value.mealTimes
})

const mealHint = computed(() => {
  if (!resultDish.value) return ''
  const current = currentMealTime()
  if (resultDish.value.mealTimes.includes(current)) return ''
  return `这个点通常不吃这个，已按菜品习惯选为${MEAL_LABELS[chosenMeal.value]}`
})

function resize(): void {
  /*
   * 转盘直径 = min(可用宽度, 可用高度)，两个方向都要算。
   *
   * 早先是 byHeight = innerHeight * 0.46 这种拍脑袋的比例，问题是它跟真实
   * 剩余空间无关：标题 78 + 筛选条 44 + 提示 18 + 导航 58 加起来已经吃掉
   * 快 200px，0.46 的比例再乘上去就顶穿了可视区（图一的溢出）。
   *
   * 现在改成从整屏里逐项扣掉固定开销，剩下的才是转盘能用的高度：
   *   CHROME = 导航 + 页面上下内边距 + 标题 + 筛选条 + 候选提示 + 转盘提示
   * 这样换机型、改字号、增删一行文案都不用重新调魔数。
   *
   * 出结果之后还要额外让位给「再转一次」按钮和结果卡片（约 320px），
   * 否则结果卡一定被推到屏幕外 —— 转盘缩小一点，整组东西才装得进一屏。
   */
  const CHROME = 58 + 32 + 78 + 44 + 26 + 24 // ≈ 262px
  const RESULT_BLOCK = 336 // 再转一次 42 + 结果卡 ~263 + 间距
  const reserved = CHROME + (resultDish.value ? RESULT_BLOCK : 0)
  const byWidth = window.innerWidth - 56
  const byHeight = window.innerHeight - reserved
  size.value = Math.round(Math.min(360, Math.max(200, Math.min(byWidth, byHeight))))
}

function defaultMeal(dish: Dish): MealTime {
  const current = currentMealTime()
  if (dish.mealTimes.includes(current)) return current
  return dish.mealTimes.find((m) => m !== 'snack') ?? dish.mealTimes[0] ?? 'lunch'
}

async function spinNow(): Promise<void> {
  if (spinning.value) return
  if (!candidates.value.length) {
    ui.showToast('当前筛选没有候选菜品')
    return
  }
  spinning.value = true
  const chosen = pickRandom(candidates.value) as Dish
  const rest = shuffle(candidates.value.filter((d) => d.id !== chosen.id)).slice(0, 11)
  wheelDishes.value = shuffle([chosen, ...rest])
  resultDish.value = chosen
  chosenMeal.value = defaultMeal(chosen)
  await nextTick()
  const index = wheelDishes.value.findIndex((d) => d.id === chosen.id)
  wheelRef.value?.spin(index)
}

function handleSpinEnd(_item: string, index: number): void {
  spinning.value = false
  const dish = wheelDishes.value[index]
  if (dish) {
    resultDish.value = dish
    chosenMeal.value = defaultMeal(dish)
  }
}

function handleCenterClick(): void {
  void spinNow()
}

function applyFilters(next: WheelFilters): void {
  filters.value = next
  drawerVisible.value = false
  wheelDishes.value = []
  resultDish.value = null
}

function resetFilters(): void {
  filters.value = { mealTime: '', flavors: [], ingredients: [], categories: [] }
  drawerVisible.value = false
  wheelDishes.value = []
  resultDish.value = null
}

async function eatThis(): Promise<void> {
  if (!resultDish.value) return
  await logStore.add({
    dishName: resultDish.value.name,
    mealTime: chosenMeal.value,
    source: 'wheel',
  })
  ui.showToast(`已记录到${MEAL_LABELS[chosenMeal.value]}`)
}

async function viewRecipe(): Promise<void> {
  const dish = resultDish.value
  if (!dish) return
  await recipeStore.load()
  const recipes = recipeStore.recipes
  const exact = recipes.find((r) => r.dishName === dish.name)
  const fuzzy = exact ?? recipes.find((r) => r.dishName.includes(dish.name) || dish.name.includes(r.dishName))
  if (fuzzy) {
    router.push(`/recipes/${fuzzy.id}`)
  } else {
    router.push({ path: '/recipes/new', query: { name: dish.name } })
  }
}

onMounted(async () => {
  resize()
  window.addEventListener('resize', resize)
  await dishStore.load()
})

// 出/清结果都会改变可用高度（结果卡占了位置），转盘要跟着重算直径，
// 否则第一次转动之后整页就多出一截滚动。
watch(resultDish, () => {
  void nextTick(resize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
})
</script>

<template>
  <div class="page wheel-page">
    <header class="hero">
      <div class="hero__main">
        <div class="hero__titlerow">
          <h1 class="hero__title">
            <img class="hero__logo" src="/icons/favicon.svg" alt="" width="26" height="26" />
            <span>今天吃什么</span>
          </h1>
          <!-- 版本徽章贴在标题的右下角（贴着标题行下沿、紧跟标题文字之后），
               读起来是标题的脚注；不飘到屏幕最右上角去跟「添加菜品」抢位置。 -->
          <span class="hero__version">v{{ version }}</span>
        </div>
        <p class="hero__sub">转一下，交给运气决定</p>
      </div>
      <router-link to="/pool?add=1" class="btn btn--soft btn--sm hero__add">＋ 添加菜品</router-link>
    </header>

    <button type="button" class="filter-bar" @click="drawerVisible = true">
      <span class="filter-bar__label">
        <template v-if="hasFilter">
          {{ filterChips.join(' · ') }}
        </template>
        <template v-else>筛选菜品</template>
      </span>
      <span class="filter-bar__count">{{ candidates.length }} 道候选</span>
      <span class="filter-bar__arrow">▾</span>
    </button>

    <p class="pool-tip">
      每次从全部 {{ candidates.length }} 道候选中真正随机抽取
    </p>

    <div v-if="candidates.length" class="wheel-wrap" :class="{ 'wheel-wrap--grow': !resultDish }">
      <WheelCanvas
        ref="wheelRef"
        :items="wheelNames"
        :size="size"
        @spin-end="handleSpinEnd"
        @center-click="handleCenterClick"
      />
      <p v-if="!resultDish" class="wheel-hint">点转盘中央的 GO 或下方按钮开始</p>
      <button v-else type="button" class="btn btn--primary btn--block spin-again" @click="spinNow">
        再转一次
      </button>
    </div>

    <div v-else class="card empty">
      <div class="empty__icon">🍽️</div>
      <p>当前筛选条件下没有候选菜品</p>
      <button type="button" class="btn btn--soft btn--sm" style="margin-top: 12px" @click="resetFilters">
        重置筛选
      </button>
    </div>

    <section v-if="resultDish" class="card result">
      <div class="result__head">
        <span class="result__emoji">{{ dishEmoji(resultDish.name) }}</span>
        <div>
          <h2 class="result__name">{{ resultDish.name }}</h2>
          <p class="result__tags">
            <span
              v-for="tag in [...resultDish.flavorTags, ...resultDish.categoryTags]"
              :key="tag"
              class="tag"
              :class="candyClass(tag)"
              >{{ tag }}</span
            >
          </p>
        </div>
      </div>

      <p class="result__label">记到哪一餐？</p>
      <div class="chips result__meals">
        <button
          v-for="meal in resultMealTimes"
          :key="meal"
          type="button"
          class="chip"
          :class="{ 'chip--active': chosenMeal === meal }"
          @click="chosenMeal = meal"
        >
          {{ MEAL_LABELS[meal] }}
        </button>
      </div>
      <p v-if="mealHint" class="result__hint">{{ mealHint }}</p>

      <div class="result__actions">
        <button type="button" class="btn btn--primary" style="flex: 1" @click="eatThis">就吃这个</button>
        <button type="button" class="btn btn--ghost" @click="viewRecipe">看做法</button>
      </div>
    </section>

    <FilterDrawer
      :visible="drawerVisible"
      :filters="filters"
      @close="drawerVisible = false"
      @apply="applyFilters"
      @reset="resetFilters"
    />
  </div>
</template>

<style scoped>
/*
 * 页面本身要能被 flex 子项撑开，否则 .wheel-wrap--grow 的 flex:1 没有参照，
 * 会退化成内容高度、底部照样留白。min-height 已在 .page 里设成 100vh。
 */
.wheel-page {
  display: flex;
  flex-direction: column;
}

.hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 2px 14px;
}

.hero__main {
  min-width: 0;
}

/* 标题 + 版本徽章同一行。徽章贴标题的右下角：
   底部对齐到标题行的下沿，读起来是「标题的脚注」，不会顶到第一行上方去。 */
.hero__titlerow {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.hero__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 24px;
  font-weight: 800;
  letter-spacing: 0.5px;
}

/* 标题文字单独包一层：渐变文字靠 background-clip，
   如果外层还放着 <img>，图标也会被裁成透明。 */
.hero__title span {
  background: linear-gradient(120deg, #c93e60 0%, #e0805f 60%, #c9a13f 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero__logo {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  flex-shrink: 0;
  /* 图标自带粉色圆角底，加深一点点阴影才不会被浅色页面背景吃掉边缘 */
  box-shadow: 0 2px 8px rgba(201, 62, 96, 0.22);
}

.hero__add {
  flex-shrink: 0;
}

.hero__version {
  flex-shrink: 0;
  /* 贴标题右下角：align-items:flex-end 已经把它压到行底，
     再留 3px 让它别和标题的降部粘在一起。 */
  margin-bottom: 3px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.3px;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 1px 8px;
  opacity: 0.9;
}

.hero__sub {
  font-size: 13px;
  color: var(--muted);
  margin-top: 2px;
}

.filter-bar {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.45);
  border-radius: 14px;
  padding: 11px 14px;
  box-shadow: var(--shadow);
  text-align: left;
  transition: transform 0.12s ease;
}

.filter-bar:active {
  transform: scale(0.99);
}

.filter-bar__label {
  flex: 1;
  font-size: 13px;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.filter-bar__count {
  font-size: 12px;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 2px 9px;
  flex-shrink: 0;
}

.filter-bar__arrow {
  color: var(--muted);
  font-size: 12px;
}

.pool-tip {
  font-size: 12px;
  color: var(--muted);
  text-align: center;
  margin: 10px 0 2px;
}

.wheel-wrap {
  padding: 8px 0 4px;
}

/*
 * 没有结果时，转盘是页面上唯一的主角，让它吃掉剩余的竖向空间并居中。
 * 否则底部会剩下一大块死白，看起来像「页面没加载完」——
 * 有结果之后（结果卡片接在下面）就不能再撑开，否则卡片被推到屏幕外。
 *
 * 用 flex:1 而不是写死 min-height：页面本身是 flex 列，剩余空间由浏览器算，
 * 换机型、换了安装提示条高度都不用调数值。
 */
.wheel-wrap--grow {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
}

.wheel-hint {
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}

.spin-again {
  /* .btn 是 inline-flex（行内级盒子），margin: auto 对行内级盒子不生效，
     所以按钮会被 max-width 卡在左边 —— 实测左边距 16、右边距 54。
     这里改成块级 flex，margin auto 才真的能居中。 */
  display: flex;
  margin: 10px auto 0;
  max-width: 320px;
}

.result {
  margin-top: 16px;
  animation: slideUp 0.25s ease;
  /* 结果卡是「被抽中」的那张，用一圈树莓描边把它从普通卡片里区分出来 */
  border: 1.5px solid rgba(249, 185, 200, 0.85);
}

.result__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.result__emoji {
  width: 46px;
  height: 46px;
  border-radius: 14px;
  background: linear-gradient(135deg, var(--candy-berry) 0%, var(--candy-peach) 100%);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  font-weight: 700;
  flex-shrink: 0;
}

.result__name {
  font-size: 19px;
  font-weight: 800;
}

.result__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.result__label {
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
  margin: 14px 0 8px;
}

.result__hint {
  font-size: 12px;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 10px;
  padding: 8px 10px;
  margin-top: 10px;
}

.result__actions {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}
</style>
