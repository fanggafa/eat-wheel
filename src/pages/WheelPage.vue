<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import WheelCanvas from '@/components/WheelCanvas.vue'
import FilterDrawer from '@/components/FilterDrawer.vue'
import FavoriteStar from '@/components/FavoriteStar.vue'
import { useDishStore, useLogStore, useUiStore } from '@/stores'
import { MEAL_LABELS, type Dish, type MealTime, type WheelFilters } from '@/types'
import { candyClass, currentMealTime, pickRandom, shuffle } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'

const router = useRouter()
const dishStore = useDishStore()
const logStore = useLogStore()

const ui = useUiStore()

// 构建期常量，与「我的」页用的是同一个值（vite.config.ts 的 define 注入）。
const version = __APP_VERSION__

const wheelRef = ref<InstanceType<typeof WheelCanvas> | null>(null)
const filters = ref<WheelFilters>({ mealTime: '', flavors: [], categories: [] })
const drawerVisible = ref(false)
const wheelDishes = ref<Dish[]>([])
const resultDish = ref<Dish | null>(null)
const chosenMeal = ref<MealTime>('lunch')
const spinning = ref(false)
const size = ref(300)

/*
 * 转过一次没有。
 *
 * 「再转一次」按钮早先是跟着 resultDish 挂的：结果卡一收起，按钮跟着消失，
 * 页面退回「点 GO 开始」的初始态 —— 可转盘明明已经停在一个扇区上了，
 * 用户想再转就得去点盘心的 GO，很别扭。现在转盘转过一次就常驻这个按钮。
 */
const hasSpun = ref(false)

/**
 * 「就吃这个」的记录状态：记住哪道菜记到了哪一餐，同一组合只记一次。
 *
 * 早先按钮可以连点，每点一次就写一条，记录页里堆满同名同餐段的重复记录。
 * 换一道菜或换一个餐段就重新可记 —— 那本来就是另一次「吃」。
 */
const loggedDishId = ref('')
const loggedMeal = ref<MealTime | ''>('')
const logging = ref(false)

const wheelNames = computed(() => wheelDishes.value.map((d) => d.name))
const candidates = computed(() => dishStore.filter(filters.value))

const filterChips = computed(() => {
  const chips: string[] = []
  if (filters.value.mealTime) chips.push(MEAL_LABELS[filters.value.mealTime as MealTime])
  chips.push(...filters.value.flavors, ...filters.value.categories)
  return chips
})

const hasFilter = computed(() => filterChips.value.length > 0)

const resultMealTimes = computed<MealTime[]>(() => {
  if (!resultDish.value) return []
  const supported = resultDish.value.mealTimes.filter((m) => m !== 'snack')
  return supported.length ? supported : resultDish.value.mealTimes
})

/**
 * 餐段提示。
 *
 * 早先只要菜品在「当前时段」不支持就弹一句「这个点通常不吃这个，已按菜品习惯选为午餐」，
 * 读起来像在指责用户，而且「通常不吃」这种判断本来就没有依据 ——
 * 数据里只有「这道菜适合哪些餐段」，没有「这个点该不该吃」。
 * 现在只说事实：默认记到哪一餐，用户可以改。
 */
const mealHint = computed(() => {
  if (!resultDish.value) return ''
  const supported = resultDish.value.mealTimes.filter((m) => m !== 'snack')
  if (!supported.length) return ''
  if (supported.length === 1) return `这道菜一般记在${MEAL_LABELS[supported[0]]}`
  return ''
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
   * 结果卡已经是浮层（Teleport 到 body 的弹窗），不再占页面高度，
   * 所以这里不用再为它预留 —— 转盘从第一转到第 N 转都是同一个直径。
   */
  const CHROME = 58 + 32 + 78 + 44 + 26 + 24 // ≈ 262px
  const byWidth = window.innerWidth - 56
  const byHeight = window.innerHeight - CHROME
  size.value = Math.round(Math.min(360, Math.max(200, Math.min(byWidth, byHeight))))
}

function defaultMeal(dish: Dish): MealTime {
  const current = currentMealTime()
  if (dish.mealTimes.includes(current)) return current
  return dish.mealTimes.find((m) => m !== 'snack') ?? dish.mealTimes[0] ?? 'lunch'
}

/**
 * 预填盘面。
 *
 * `wheelDishes` 早先只在 `spinNow()` 里赋值，于是首屏的转盘是一张白盘 ——
 * 没有扇区、没有字，只有一个 GO 孤零零地悬在中间。用户看到的第一眼不是
 * 「一个转盘」，而是「一个圆」，下面还得配一句「点中间的 GO 开始」来救场。
 *
 * 现在挂载时先随机摆 12 格进去：进来就是一只摆满了菜的转盘，一眼看懂
 * 这东西是干什么的。点 GO 时再重新洗一次牌 —— 每次转仍然是真随机，
 * 预填的这一盘只是「待转的初始状态」，不参与抽取，也不影响随机性。
 */
function primeWheel(): void {
  if (wheelDishes.value.length) return
  const pool = candidates.value
  if (!pool.length) return
  wheelDishes.value = shuffle(pool).slice(0, 12)
}

/**
 * 转动转盘。
 *
 * 这里只负责「选谁、把扇区排好、开转」——注意不设置 resultDish。
 * 早先在这里就把 resultDish 赋好了，于是卡片在动效开始的那一刻就挂出来，
 * 转盘还在转、下面已经摆着结果了，看起来像是「没转就出结果」。
 * 现在结果一律等 WheelCanvas 的 spin-end 事件（动画真正结束时）再落地。
 */
async function spinNow(): Promise<void> {
  if (spinning.value) return
  if (!candidates.value.length) {
    ui.showToast('当前筛选没有候选菜品')
    return
  }
  spinning.value = true
  // 每次重转先把旧结果收起来，避免上一张卡片停留在屏幕上
  resultDish.value = null
  const chosen = pickRandom(candidates.value) as Dish
  const rest = shuffle(candidates.value.filter((d) => d.id !== chosen.id)).slice(0, 11)
  wheelDishes.value = shuffle([chosen, ...rest])
  // 换了菜就重新可记。不重置的话，上一道的「已记录」会粘在新结果上。
  loggedDishId.value = ''
  loggedMeal.value = ''
  await nextTick()
  const index = wheelDishes.value.findIndex((d) => d.id === chosen.id)
  wheelRef.value?.spin(index)
}

function handleSpinEnd(_item: string, index: number): void {
  spinning.value = false
  hasSpun.value = true
  const dish = wheelDishes.value[index]
  if (dish) {
    resultDish.value = dish
    chosenMeal.value = defaultMeal(dish)
  }
}

/**
 * 关掉结果弹窗，回到转盘。
 *
 * 点空白处、按 Esc、点「再转一次」都走这里 —— 关掉之后转盘还停在原来的角度，
 * 用户能看到刚转到的是哪一格，再点 GO 就接着转。
 */
function closeResult(): void {
  resultDish.value = null
}

function handleCenterClick(): void {
  void spinNow()
}

function applyFilters(next: WheelFilters): void {
  filters.value = next
  drawerVisible.value = false
  wheelDishes.value = []
  resultDish.value = null
  // 候选换了就重摆一盘：盘面上出现的必须是新的候选，不能留着旧的 12 道
  primeWheel()
  hasSpun.value = false
}

function resetFilters(): void {
  filters.value = { mealTime: '', flavors: [], categories: [] }
  drawerVisible.value = false
  wheelDishes.value = []
  resultDish.value = null
  primeWheel()
  hasSpun.value = false
}

/**
 * 这张结果卡是不是已经记过了。
 *
 * **只认菜品，不认餐段**。早先的判据是「菜品 + 餐段」两个都对上才算已记录，
 * 于是记到午餐之后点一下「晚餐」，按钮又变回可点，再点一次就多写一条 ——
 * 记录页里出现同一道菜的同一天两条记录。用户看到的正是这个：换成晚餐，
 * 「就吃这个」又能按了。
 *
 * 语义上也不该允许：一次转动是「这一顿吃什么」的一个决定，记完就定了，
 * 想改餐段就是同一件事没决定好，不该顺手再记一条。真要分开记两餐，
 * 重新转一次即可（那是另一次决定）。
 */
const alreadyLogged = computed(
  () => loggedDishId.value !== '' && loggedDishId.value === resultDish.value?.id,
)

/**
 * 结果卡上的收藏。
 *
 * 注意不能在卡片上直接读 `resultDish.isFavorite` 然后 toggle 就完事：
 * `wheelDishes` 里存的是**转盘开转那一刻的菜品快照**，而 toggleFavorite
 * 会写库并重新 load 一遍 dishes —— 快照不会跟着变，星标就会点了没反应。
 * 所以收藏完按 id 从 store 里取回最新对象，回填到 resultDish 和盘面那一格，
 * 这样卡片、盘面、菜谱页读的是同一份状态。
 */
async function toggleFavorite(): Promise<void> {
  const dish = resultDish.value
  if (!dish) return
  await dishStore.toggleFavorite(dish.id)
  const fresh = dishStore.dishes.find((d) => d.id === dish.id)
  if (fresh) {
    resultDish.value = fresh
    const i = wheelDishes.value.findIndex((d) => d.id === dish.id)
    if (i >= 0) wheelDishes.value[i] = fresh
  }
}

/** 主按钮文案：记完之后直接说记到了哪一餐，比只写「已记录」信息量大。 */
const eatLabel = computed(() => {
  if (!alreadyLogged.value) return '就吃这个'
  return loggedMeal.value ? `已记到${MEAL_LABELS[loggedMeal.value]}` : '已记录'
})

async function eatThis(): Promise<void> {
  const dish = resultDish.value
  if (!dish || logging.value) return
  if (alreadyLogged.value) {
    ui.showToast('这道菜已经记过了，去记录页看看')
    return
  }
  logging.value = true
  try {
    await logStore.add({ dishName: dish.name, mealTime: chosenMeal.value, source: 'wheel' })
    loggedDishId.value = dish.id
    loggedMeal.value = chosenMeal.value
    ui.showToast(`已记录到${MEAL_LABELS[chosenMeal.value]}`)
  } catch {
    ui.showToast('记录失败，请重试')
  } finally {
    logging.value = false
  }
}

/**
 * 看做法：直接跳这道菜的详情页。
 *
 * 转盘转出来的就是候选池里的某条记录，它的 id 本来就是详情页的路由参数，
 * 不需要再按菜名去菜谱表里猜。早先内置菜在菜谱表里根本不存在，
 * 所以每次都掉进「新建菜谱」，看起来就是没关联。
 */
function viewRecipe(): void {
  const dish = resultDish.value
  if (!dish) return
  router.push(`/recipes/${dish.id}`)
}

/* 结果弹窗的 Esc 关闭：桌面端有键盘时不用非得点空白处。 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && resultDish.value) closeResult()
}

onMounted(async () => {
  resize()
  window.addEventListener('resize', resize)
  window.addEventListener('keydown', onKeydown)
  await dishStore.load()
  primeWheel()
})

/*
 * 结果改成浮层之后，出结果不再改变页面高度，原先「出结果就重算直径」的
 * watch 也就不需要了 —— 转盘尺寸现在从第一转到第 N 转完全稳定。
 */

onBeforeUnmount(() => {
  window.removeEventListener('resize', resize)
  window.removeEventListener('keydown', onKeydown)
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
          <!-- 版本徽章贴在标题的右下角，读起来是标题的脚注，不飘到屏幕最右上角去。 -->
          <span class="hero__version">v{{ version }}</span>
        </div>
        <p class="hero__sub">转一下，交给运气决定</p>
      </div>
    </header>

    <button type="button" class="filter-bar" :class="{ 'filter-bar--on': hasFilter }" @click="drawerVisible = true">
      <span class="filter-bar__icon" aria-hidden="true">
        <svg viewBox="0 0 16 16" width="14" height="14">
          <path
            d="M2 4h12M4.5 8h7M6.5 12h3"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </span>
      <span class="filter-bar__body">
        <span class="filter-bar__title">{{ hasFilter ? '已筛选' : '筛选菜品' }}</span>
        <span v-if="hasFilter" class="filter-bar__label">{{ filterChips.join(' · ') }}</span>
        <span v-else class="filter-bar__label">按口味、分类、食材挑一挑</span>
      </span>
      <span class="filter-bar__count">{{ candidates.length }} 道</span>
      <!--
        箭头朝下而不是朝右：朝右是「跳到另一个页面」，而这里是就地展开抽屉，
        朝下才对得上「从这里拉出来一层」。
      -->
      <svg class="filter-bar__arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
        <path
          d="M2.5 4.5 6 8l3.5-3.5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <p class="pool-tip">
      每次从全部 {{ candidates.length }} 道候选中真正随机抽取
    </p>

    <div v-if="candidates.length" class="wheel-wrap" :class="{ 'wheel-wrap--grow': !hasSpun }">
      <WheelCanvas
        ref="wheelRef"
        :items="wheelNames"
        :size="size"
        @spin-end="handleSpinEnd"
        @center-click="handleCenterClick"
      />
      <!--
        提示语只留「怎么开始」和「会发生什么」两句。
        早先是一句长话「转盘转一圈会停在某一格，那就是今天这一餐 —— 点中间的 GO
        或下面的按钮都能转」：先讲结果、再讲操作，中间还夹一个破折号，
        转盘下面这个位置根本没人读得完；而且「下面的按钮」当时并不存在
        （「再转一次」要转完才出现）。
      -->
      <div v-if="!hasSpun" class="wheel-hint">
        <p class="wheel-hint__main">点中间的 <b>GO</b> 开始</p>
        <p class="wheel-hint__sub">转盘停下是哪一格，今天就吃哪道</p>
      </div>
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

    <!--
      结果是弹窗，不是页面里的一段。

      早先它作为普通 section 挂在转盘下面，而且 spinNow 一开始就把 resultDish
      赋值了，于是转盘刚起转、卡片就已经在下面摆好了（用户报「还没停就弹出来」）。
      现在只有 handleSpinEnd（动画真正结束）才赋值，并且以居中弹窗呈现：
      点空白处 / 按 Esc 收起，回到转盘原位，转盘保持刚才停下的角度，
      再点 GO 或「再转一次」就接着转。这样「看一眼结果」和「继续转」不打架。
    -->
    <Teleport to="body">
      <Transition name="result">
        <div v-if="resultDish" class="result-mask" @click.self="closeResult">
          <section class="card result" role="dialog" aria-modal="true">
            <button type="button" class="result__close" aria-label="关闭" @click="closeResult">✕</button>
            <div class="result__head">
              <span class="result__emoji">{{ dishIcon(resultDish.name, resultDish.ingredientTags) }}</span>
              <div class="result__intro">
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
                :disabled="alreadyLogged"
                @click="chosenMeal = meal"
              >
                {{ MEAL_LABELS[meal] }}
              </button>
            </div>
            <p v-if="mealHint" class="result__hint">{{ mealHint }}</p>

            <div class="result__actions">
              <button
                type="button"
                class="btn btn--primary"
                style="flex: 1"
                :class="{ 'btn--done': alreadyLogged }"
                :disabled="logging"
                @click="eatThis"
              >
                {{ eatLabel }}
              </button>
              <button type="button" class="btn btn--ghost" @click="viewRecipe">看做法</button>
              <!--
                收藏放在这一行，而不是刚才的右上角。
                右上角已经有「关闭」了 —— 两颗 34px 的圆按钮挤在同一个角，
                图标又都是白底圆，用户第一眼分不清哪个是关、哪个是收藏。
                这里和两个动作按钮并排，位置稳定、也不会和关闭抢地方。
              -->
              <button
                type="button"
                class="result__fav favbtn"
                :class="{ 'favbtn--on': resultDish.isFavorite }"
                :aria-label="resultDish.isFavorite ? '取消收藏' : '收藏'"
                :aria-pressed="resultDish.isFavorite"
                @click="toggleFavorite"
              >
                <FavoriteStar :on="resultDish.isFavorite" />
              </button>
            </div>

            <button type="button" class="result__again" @click="closeResult">不是这道，回转盘再转</button>
          </section>
        </div>
      </Transition>
    </Teleport>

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

/*
 * 筛选条。
 *
 * 早先它就是一行字 + 一个数字 + 一个 `▾`：看不出这是个能点的入口，
 * 也没说清点进去能干什么（「筛选菜品」四个字太笼统）。
 * 现在给它一个漏斗图标 + 两行文字（标题 + 副标题），
 * 读起来像一张「当前筛选状态」的卡片，而不是一条纯文本。
 *
 * 有了筛选条件时整条变成主色系：标题写「已筛选」，
 * 第二行摊开具体的条件 —— 用户转了半天忘了自己筛过什么，
 * 一眼就能看见，不用点开抽屉去核对。
 */
.filter-bar {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.45);
  border-radius: 16px;
  padding: 10px 12px;
  box-shadow: var(--shadow);
  text-align: left;
  transition: transform 0.12s ease, border-color 0.15s ease, background 0.15s ease;
}

.filter-bar:active {
  transform: scale(0.99);
}

.filter-bar--on {
  border-color: rgba(201, 62, 96, 0.3);
  background: linear-gradient(135deg, #fff 0%, #fff5f8 100%);
}

/* 漏斗：方底圆角的小方块，比裸图标更像「按钮的一部分」，也和右侧箭头呼应 */
.filter-bar__icon {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--primary-soft);
  color: var(--primary-dark);
}

.filter-bar__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.filter-bar__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}

.filter-bar--on .filter-bar__title {
  color: var(--primary-dark);
}

.filter-bar__label {
  font-size: 11px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.filter-bar--on .filter-bar__label {
  color: var(--ink-soft);
}

.filter-bar__count {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--primary-dark);
  background: var(--primary-soft);
  border-radius: 999px;
  padding: 3px 9px;
}

.filter-bar__arrow {
  flex-shrink: 0;
  display: block;
  color: var(--muted);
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
  margin-top: 4px;
}

/* 主句是「动作」，加大加粗；副句是「结果」，弱化成一行小字。
   两句分工，比一句长话更好扫。 */
.wheel-hint__main {
  font-size: 14px;
  color: var(--ink-soft);
}

.wheel-hint__main b {
  font-weight: 700;
  color: var(--primary-dark);
}

.wheel-hint__sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted);
}

.spin-again {
  /* .btn 是 inline-flex（行内级盒子），margin: auto 对行内级盒子不生效，
     所以按钮会被 max-width 卡在左边 —— 实测左边距 16、右边距 54。
     这里改成块级 flex，margin auto 才真的能居中。 */
  display: flex;
  margin: 10px auto 0;
  max-width: 320px;
}

/* —— 结果弹窗 ---------------------------------------------------------- */

/* 遮罩铺满视口、居中放结果卡；点遮罩本身（self）收起，回到底下的转盘。 */
.result-mask {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 20px;
  background: rgba(58, 47, 51, 0.34);
}

.result {
  position: relative;
  width: 100%;
  max-width: 340px;
  margin: 0;
  padding: 22px 20px 16px;
  /* 结果卡是「被抽中」的那张，用一圈树莓描边把它从普通卡片里区分出来 */
  border: 1.5px solid rgba(249, 185, 200, 0.85);
  box-shadow: 0 10px 34px rgba(201, 62, 96, 0.22);
}

.result__close {
  position: absolute;
  top: 10px;
  right: 10px;
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 50%;
  background: var(--fill);
  color: var(--muted);
  font-size: 14px;
  cursor: pointer;
}

/* 弹窗底部的「再转一次」：比主按钮轻，避免和「就吃这个」抢注意力 */
.result__again {
  width: 100%;
  margin-top: 10px;
  padding: 8px;
  border: none;
  background: transparent;
  color: var(--muted);
  font-size: 13px;
  cursor: pointer;
}

.result-enter-active,
.result-leave-active {
  transition: opacity 0.2s ease;
}

.result-enter-active .result,
.result-leave-active .result {
  transition: transform 0.2s ease;
}

.result-enter-from,
.result-leave-to {
  opacity: 0;
}

.result-enter-from .result,
.result-leave-to .result {
  transform: scale(0.94) translateY(8px);
}

.result__head {
  display: flex;
  align-items: center;
  gap: 12px;
  /* 右上角压着一个关闭按钮（绝对定位），标题行要给标题让出这条缝 */
  padding-right: 30px;
}

/*
 * 文字区吃掉剩余宽度并允许收缩 —— 菜名长了要能换行，
 * 而不是把右边那颗收藏星挤出卡片（flex 子项默认 min-width:auto 会顶住）。
 */
.result__intro {
  flex: 1;
  min-width: 0;
}

/* 收藏星：和「就吃这个 / 看做法」同一行，本身是个圆，不需要拉伸 */
.result__fav {
  align-self: stretch;
  height: auto;
  min-height: 40px;
  width: 44px;
  border-radius: 12px;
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
