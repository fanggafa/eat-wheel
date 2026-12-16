<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useDishStore, useUiStore } from '@/stores'
import { DISH_MEAL_TIMES, INGREDIENT_TAGS, MEAL_LABELS, type Dish } from '@/types'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TopBar from '@/components/TopBar.vue'
import { candyClass } from '@/utils/common'
import { groupOfDishIngredients } from '@/db/knowledge'

const dishStore = useDishStore()

const ui = useUiStore()

const filter = ref<'all' | 'enabled' | 'custom'>('all')
const filterOptions = [
  { key: 'all' as const, label: '全部' },
  { key: 'enabled' as const, label: '已启用' },
  { key: 'custom' as const, label: '自建' },
]

const dishes = computed(() => {
  if (filter.value === 'enabled') return dishStore.dishes.filter((d) => d.isEnabled)
  if (filter.value === 'custom') return dishStore.dishes.filter((d) => !d.isPreset)
  return dishStore.dishes
})

const counts = computed(() => ({
  all: dishStore.dishes.length,
  enabled: dishStore.dishes.filter((d) => d.isEnabled).length,
  custom: dishStore.dishes.filter((d) => !d.isPreset).length,
}))

/*
 * 按食材类型把候选池分组。
 *
 * 之前是一整条平铺的列表：67 道预设菜一路排下去，找「虾」类要滑十几屏，
 * 「菜一多要滑动半天才能看完」说的就是这个（图7）。
 *
 * 分组规则：一道菜可能带多个食材标签，归到它命中的第一个 INGREDIENT_TAGS 里，
 * 保证每道菜只出现一次（否则同一道菜在几个分类里重复，反而更难找）。
 * 一个标签都没有的（比如只填了口味）落到「其他」，不能丢。
 *
 * 顺序跟 INGREDIENT_TAGS 一致，用户心里的分类顺序和筛选抽屉里一样。
 */
/**
 * 候选池按食材大类分组。
 *
 * 一道菜的 ingredientTags 现在是具体食材（番茄、鸡蛋、猪肉），
 * 分组要归到这些食材所属的 INGREDIENT_GROUPS 大类（蔬菜、蛋奶、肉禽）。
 * 早先直接拿 ingredientTags 去匹配 INGREDIENT_TAGS 大类名，
 * 一个都对不上，323 道菜全掉进「其他」，分组和跳转条看起来就没了。
 *
 * 一道菜可能跨多个大类，归到第一个命中的，保证只出现一次。
 */
const groupedDishes = computed(() => {
  const buckets = new Map<string, Dish[]>()
  for (const tag of INGREDIENT_TAGS) buckets.set(tag, [])
  const others: Dish[] = []

  for (const dish of dishes.value) {
    // 一道菜可能跨多个大类，取第一个命中的，保证只出现一次
    const tag = groupOfDishIngredients(dish.ingredientTags)
    if (tag && buckets.has(tag)) buckets.get(tag)!.push(dish)
    else others.push(dish)
  }

  const result = [...buckets.entries()]
    .filter(([, items]) => items.length > 0)
    .map(([title, items]) => ({ title, key: `ing-${title}`, items }))

  if (others.length) result.push({ title: '其他', key: 'ing-others', items: others })
  return result
})

/**
 * 当前正在看的分组（`''` = 看全部）。
 *
 * 早先是「全部 323 道一次性铺开 + 点分类平滑滚过去」：页面高 52885px（约 63 屏），
 * 点最后一个分类要滚 5 万像素、动画跑近 2 秒 —— 用户说的「滑动半天」就是这个。
 * 而且分组越多越糟，再加 200 道菜会到 80 多屏。
 *
 * 现在点分类是**换掉列表内容**而不是滚到某一段：列表永远只有当前这一组，
 * 一屏就能看完开头，滑动距离从「几万像素」变成「几百像素」。
 */
const activeGroup = ref('')

/*
 * 一屏最多渲染多少张卡。
 *
 * 卡片平均 152px 高，323 道全渲染是 52885px ≈ 63 屏 —— 就算分组了，
 * 「全部」和最大的「肉禽 83 道」（约 15 屏）仍然长得离谱，而且要一次性建 300+ 个 DOM。
 * 先渲染一页，用户要更多再点，滚动距离和首屏开销都跟着降下来。
 */
const PAGE_SIZE = 30
const shown = ref(PAGE_SIZE)

const visibleGroups = computed(() =>
  activeGroup.value
    ? groupedDishes.value.filter((g) => g.key === activeGroup.value)
    : groupedDishes.value,
)

/** 当前视图里被渲染出来的分组：只切当前组，超出一页的部分先不给。 */
const renderedGroups = computed(() => {
  let budget = shown.value
  const out: typeof visibleGroups.value = []
  for (const g of visibleGroups.value) {
    if (budget <= 0) break
    out.push({ ...g, items: g.items.slice(0, budget) })
    budget -= Math.min(budget, g.items.length)
  }
  return out
})

const totalInView = computed(() => visibleGroups.value.reduce((n, g) => n + g.items.length, 0))
const hasMore = computed(() => totalInView.value > shown.value)

/** 切换分组后回到顶部 —— 否则会停在上一组的滚动位置，看起来像「点了没反应」。 */
function pickGroup(key: string): void {
  activeGroup.value = activeGroup.value === key ? '' : key
  shown.value = PAGE_SIZE
  window.scrollTo({ top: 0, behavior: 'auto' })
}

// —— 自建菜品 ——

async function toggleEnabled(dish: Dish): Promise<void> {
  try {
    await dishStore.toggle(dish.id, !dish.isEnabled)
  } catch {
    ui.showToast('操作失败，请重试')
  }
}

/**
 * 删除自建菜品。
 *
 * 二次确认走自绘弹层而不是 window.confirm：PWA 以 standalone 模式启动时
 * 系统会静默拦掉 confirm 并返回 false，点了看起来没反应。
 */
const pendingRemoveDish = ref<Dish | null>(null)

function removeDish(dish: Dish): void {
  if (dish.isPreset) {
    ui.showToast('预设菜品不可删除')
    return
  }
  pendingRemoveDish.value = dish
}

async function confirmRemoveDish(): Promise<void> {
  const dish = pendingRemoveDish.value
  pendingRemoveDish.value = null
  if (!dish) return
  try {
    await dishStore.remove(dish.id)
    ui.showToast('已删除')
  } catch {
    ui.showToast('删除失败，请重试')
  }
}

function tagSummary(dish: Dish): string[] {
  return [...dish.flavorTags, ...dish.ingredientTags, ...dish.categoryTags]
}

function mealSummary(dish: Dish): string {
  return DISH_MEAL_TIMES.filter((m) => dish.mealTimes.includes(m))
    .map((m) => MEAL_LABELS[m])
    .join(' / ')
}

onMounted(async () => {
  await dishStore.load()
})
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="候选池管理" fallback="/my" />

    <div class="chips pool-filter">
      <button
        v-for="opt in filterOptions"
        :key="opt.key"
        type="button"
        class="chip"
        :class="{ 'chip--active': filter === opt.key }"
        @click="filter = opt.key"
      >
        {{ opt.label }} {{ counts[opt.key] }}
      </button>
    </div>

    <p class="pool-tip">预设菜品可以停用，不能删除；停用后不会再转到。</p>

    <div v-if="!dishes.length" class="card empty">
      <div class="empty__icon">🍽️</div>
      <p v-if="filter === 'custom'">还没有自建的菜</p>
      <p v-else>这里还没有菜品</p>
    </div>

    <!-- 分组切换条：点一下只看这一组，不再横跨几万像素去滚 -->
    <div v-else class="jump">
      <button
        type="button"
        class="jump__item"
        :class="{ 'jump__item--active': !activeGroup }"
        @click="pickGroup('')"
      >
        全部<span class="jump__num">{{ dishes.length }}</span>
      </button>
      <button
        v-for="g in groupedDishes"
        :key="g.key"
        type="button"
        class="jump__item"
        :class="{ 'jump__item--active': activeGroup === g.key }"
        @click="pickGroup(g.key)"
      >
        {{ g.title }}<span class="jump__num">{{ g.items.length }}</span>
      </button>
    </div>

    <template v-if="dishes.length">
      <section v-for="g in renderedGroups" :id="g.key" :key="g.key" class="pool-group">
        <h2 class="pool-group__title">
          {{ g.title }}<small>{{ g.items.length }} 道</small>
        </h2>
        <ul class="dish-list">
          <li v-for="dish in g.items" :key="dish.id" class="dish card">
            <div class="dish__head">
              <div class="dish__title">
                <h3 class="dish__name">{{ dish.name }}</h3>
                <span class="tag" :class="{ 'tag--primary': dish.isPreset }">
                  {{ dish.isPreset ? '预设' : '自建' }}
                </span>
              </div>
              <button
                type="button"
                class="switch"
                role="switch"
                :aria-checked="dish.isEnabled"
                :aria-label="`${dish.isEnabled ? '停用' : '启用'}${dish.name}`"
                :class="{ 'switch--on': dish.isEnabled }"
                @click="toggleEnabled(dish)"
              >
                <span class="switch__dot"></span>
              </button>
            </div>

            <p class="dish__meals small muted">适合：{{ mealSummary(dish) || '未设置' }}</p>

            <div class="dish__tags">
              <span v-for="t in tagSummary(dish)" :key="t" class="tag" :class="candyClass(t)">{{ t }}</span>
              <span v-if="!tagSummary(dish).length" class="small muted">还没有标签</span>
            </div>

            <div class="dish__foot">
              <span class="small muted">{{ dish.isEnabled ? '已启用，会出现在转盘里' : '已停用，不会出现在转盘里' }}</span>
              <button
                v-if="!dish.isPreset"
                type="button"
                class="dish__delete"
                @click="removeDish(dish)"
              >
                删除
              </button>
              <span v-else class="small muted dish__locked">预设不可删</span>
            </div>
          </li>
        </ul>
      </section>

      <div v-if="hasMore" class="load-more">
        <button type="button" class="btn btn--soft btn--sm" @click="shown += PAGE_SIZE">
          再显示 {{ Math.min(PAGE_SIZE, totalInView - shown) }} 道
          <span class="load-more__rest">（还有 {{ totalInView - shown }} 道）</span>
        </button>
      </div>
    </template>


    <ConfirmDialog
      :open="Boolean(pendingRemoveDish)"
      title="删除这道菜？"
      :message="
        pendingRemoveDish
          ? `「${pendingRemoveDish.name}」会从候选池和菜谱一起移除，不可恢复。`
          : ''
      "
      confirm-text="删除"
      danger
      @confirm="confirmRemoveDish"
      @cancel="pendingRemoveDish = null"
    />
  </div>
</template>

<style scoped>
.pool-filter {
  margin-bottom: 10px;
}

.pool-tip {
  font-size: 12px;
  color: var(--muted);
  margin: 0 2px 12px;
}

.dish-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 分类跳转条：换行铺开，让 7 个分类一屏全看见。
   早先是横向滚动，右侧的「主食」「饮料」被截在屏幕外，
   不滑一下根本不知道还有别的分类 —— 那就没解决「要滑半天」的问题。 */
.jump {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 2px 2px 12px;
}

.jump__item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-soft);
  background: var(--fill);
  border: 1px solid transparent;
  border-radius: 999px;
  padding: 5px 6px 5px 11px;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.jump__item:active {
  background: var(--primary-soft);
}

.jump__item--active {
  background: var(--primary-soft);
  color: var(--primary-dark);
  border-color: rgba(201, 62, 96, 0.35);
  font-weight: 700;
}

/* 数字用独立的小圆底，跟分类名拉开距离。
   早先只是相邻的两个字，读起来像菜名的一部分（"水果4"），看不出是计数。 */
.jump__num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: #fff;
  color: var(--primary-dark);
  font-size: 10px;
  font-weight: 700;
}

.pool-group {
  margin-bottom: 18px;
  /* 锚点跳转时给吸顶 TopBar 留位置 */
  scroll-margin-top: 64px;
}

.pool-group:last-child {
  /* 让位给底部安全区（页面底部没有常驻操作条了，只需避开 Home 指示条）。 */
  padding-bottom: calc(20px + var(--safe-bottom));
}

.pool-group__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-soft);
  padding: 0 2px 8px;
}

.pool-group__title small {
  font-size: 11px;
  font-weight: 500;
  color: var(--muted);
}

.dish {
  padding: 14px;
}

.load-more {
  display: flex;
  justify-content: center;
  padding: 4px 0 20px;
}

.load-more__rest {
  margin-left: 4px;
  font-weight: 500;
  color: var(--muted);
}

.dish__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
}

.dish__title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
}

.dish__name {
  font-size: 16px;
  font-weight: 700;
  word-break: break-word;
}

.dish__meals {
  margin-top: 3px;
}

.dish__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}

.dish__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.dish__delete {
  font-size: 12px;
  color: var(--danger);
  padding: 6px 8px;
  border-radius: 8px;
  flex-shrink: 0;
}

.dish__locked {
  flex-shrink: 0;
}

.switch {
  width: 46px;
  height: 28px;
  border-radius: 999px;
  background: #ede1e5;
  position: relative;
  flex-shrink: 0;
  transition: background 0.18s ease;
}

.switch--on {
  background: var(--candy-berry);
}

.switch__dot {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 6px rgba(58, 47, 51, 0.22);
  transition: transform 0.18s ease;
}

.switch--on .switch__dot {
  transform: translateX(18px);
}

/* 弹层居中，不再贴底。
   贴底 + max-height:88vh 时，表单字段一多（菜名/时段/口味/食材/分类）就把
   底部「添加到候选池」按钮顶出屏幕 —— 截图里按钮被切掉一半，点都点不到。
   居中之后上下各留安全边距，内容超出由 .sheet__body 滚动，按钮永远可见。 */
</style>
