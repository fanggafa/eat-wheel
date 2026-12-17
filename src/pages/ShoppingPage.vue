<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useListStore } from '@/stores/list'
import { useDishStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER, type MealTime } from '@/types'
import { PREP_GROUP_LABELS } from '@/utils/shopping'
import PageHead from '@/components/PageHead.vue'

/**
 * 清单页：上面是「这顿吃什么」便签，下面是按菜分组的采购清单。
 *
 * ## 为什么两个区放在同一页
 *
 * 它们回答的是同一条链路上的两个问题：「我打算做什么」和「做它要买什么」。
 * 拆成两页的话，用户记完菜还要再找一个入口才知道要去买什么；
 * 放在一页里，记完往下滚就是清单，中间不需要切页面。
 *
 * ## 为什么不合并同名食材
 *
 * 用户明确要求「食材不合并……按菜分组」。这个选择是对的：
 * 宫保鸡丁的花生米和鱼香肉丝的花生米是两笔采购（80 克 / 30 克），
 * 合并成一行后勾掉一边，另一边的进度会跟着跳，看起来像买好了其实没买。
 */
const listStore = useListStore()
const dishStore = useDishStore()
const ui = useUiStore()

const loadFailed = ref(false)

onMounted(async () => {
  try {
    await Promise.all([listStore.load(), dishStore.load()])
  } catch {
    loadFailed.value = true
    ui.showToast('买菜清单读取失败，请下拉刷新重试')
  }
})

/**
 * 便签区用「按餐次分组」展示。
 *
 * 用户要求每条便签标记餐次，所以列表按早餐 → 午餐 → 晚餐 → 夜宵排，
 * 每组里再按记录时间倒序。空餐次整组不显示（`byMeal` 已经滤掉）。
 */
const mealGroups = computed(() => listStore.byMeal)

/** 清单区要不要显示「全买齐了」的空态。没有便签时是另一种空态。 */
const hasPlans = computed(() => listStore.planCount > 0)

type PlanGroup = (typeof listStore.groups)[number]
type GroupItem = PlanGroup['items'][number]

/**
 * 某一桶里**还要买**的项。
 *
 * 判据只有 `checked` 一个。不要写成 `usage !== 'pantry'` —— 那样用户把
 * 家里确实没有的盐点成「要买」之后，它反而从清单上消失了。
 * 调料里除盐 / 油 / 生抽之外全都默认要买，所以更不能按组过滤。
 */
function bucketNeed(items: GroupItem[]): GroupItem[] {
  return items.filter((i) => !i.checked)
}

/**
 * 展示哪几组。
 *
 * 空组不显示：调料组在「盐 / 油 / 生抽都齐了、其余也买完了」时会空，
 * 留一个空标题只是噪音。
 *
 * **不做折叠。** 早先「调料默认全勾」时折叠是有意义的（五六行已勾的调料
 * 会把它要买的东西挤出屏幕），但这个前提已经被用户推翻了 ——
 * 「不是所有调料都默认勾选」，现在调料组里大部分是真的要买，
 * 折叠就等于把要买的东西藏起来。一条规则跟着另一条规则走，前提没了就一起删。
 */
const bucketRows = computed(() => {
  return listStore.groups.map((group) => ({
    group,
    rows: PREP_GROUP_LABELS.map(({ key, label }) => {
      const items = group.buckets[key]
      return { key, label, items, need: bucketNeed(items) }
    }).filter((r) => r.items.length > 0),
  }))
})

/**
 * 勾选态直接用 store 算好的 `item.checked`。
 *
 * 「盐 / 油 / 生抽没记录时默认已勾」这件事只在 `useListStore.groups` 里
 * 判断一次 —— 页面再判断一遍的话，两处口径迟早会不一样（这类 bug 最难查：
 * 界面上明明打着勾，进度却算成没买）。
 */
async function onToggleItem(
  group: (typeof listStore.groups)[number],
  item: { name: string; checked: boolean },
): Promise<void> {
  await listStore.toggleItem(group.plan.id, item.name, item.checked)
}

async function onRemovePlan(planId: string, name: string): Promise<void> {
  await listStore.removePlan(planId)
  ui.showToast(`已删除「${name}」`)
}

async function onResetPlan(planId: string): Promise<void> {
  await listStore.resetPlan(planId)
  ui.showToast('已重置勾选')
}

/** 便签条目的菜品还在不在（自建菜删了就没有详情页可去）。 */
function dishExists(dishId: string): boolean {
  return dishStore.dishes.some((d) => d.id === dishId)
}
</script>

<template>
  <div class="page list-page">
    <PageHead title="买菜" subtitle="记下这顿吃什么，照着清单去采购" />

    <p v-if="loadFailed" class="load-error">买菜清单读取失败，请刷新页面重试</p>

    <!-- ————— 便签区 ————— -->
    <section class="block">
      <div class="block__head">
        <h2 class="block__title">这顿吃什么</h2>
        <span class="block__count">{{ listStore.planCount }} 道</span>
      </div>

      <p v-if="!hasPlans" class="empty card">
        还没有记下要做的菜。去<a class="empty__link" href="#/">转盘</a>转一道，
        点结果卡上的「记下来」，或者去<a class="empty__link" href="#/recipes">菜谱</a>里挑。
      </p>

      <div v-for="group in mealGroups" :key="group.meal" class="meal">
        <h3 class="meal__title">
          <span class="meal__name">{{ MEAL_LABELS[group.meal] }}</span>
          <span class="meal__count">{{ group.plans.length }}</span>
        </h3>
        <ul class="plans">
          <li v-for="plan in group.plans" :key="plan.id" class="plan card">
            <div class="plan__body">
              <router-link
                v-if="dishExists(plan.dishId)"
                :to="`/recipes/${plan.dishId}`"
                class="plan__name"
              >{{ plan.name }}</router-link>
              <span v-else class="plan__name plan__name--stale">{{ plan.name }}</span>
              <span class="plan__meta">{{ MEAL_LABELS[plan.meal] }}</span>
            </div>
            <button
              type="button"
              class="plan__del"
              :aria-label="`删除 ${plan.name}`"
              @click="onRemovePlan(plan.id, plan.name)"
            >✕</button>
          </li>
        </ul>
      </div>
    </section>

    <!-- ————— 采购清单区 ————— -->
    <section v-if="hasPlans" class="block">
      <div class="block__head">
        <h2 class="block__title">采购清单</h2>
        <!--
          汇总只说「还剩 N 样要买」。
          不显示「已完成 3/8」这种比例：调料默认就勾上了，分母里混着调料的话
          这个比例永远好看得没意义，而用户真正要知道的就是「还要买几样」。
        -->
        <span class="block__count" :class="{ 'block__count--done': !listStore.remaining }">
          {{ listStore.remaining ? `还差 ${listStore.remaining} 样` : '全买齐了' }}
        </span>
      </div>

      <div v-for="row in bucketRows" :key="row.group.plan.id" class="buy card">
        <div class="buy__head">
          <span class="buy__name">{{ row.group.plan.name }}</span>
          <span class="buy__meal">{{ MEAL_LABELS[row.group.plan.meal] }}</span>
          <span class="buy__progress">{{ row.group.doneCount }}/{{ row.group.needCount }}</span>
          <button
            type="button"
            class="buy__reset"
            :aria-label="`重置 ${row.group.plan.name} 的勾选`"
            @click="onResetPlan(row.group.plan.id)"
          >重置</button>
        </div>

        <!-- 没有要买的项时也别留一个空块：说明这道菜的料都算常备 -->
        <p v-if="!row.group.needCount" class="buy__none">
          这道菜的食材都是常备调料，不用专门买
        </p>

        <template v-else>
          <div
            v-for="bucket in row.rows"
            :key="bucket.key"
            class="bucket"
          >
            <div class="bucket__head">
              <span class="bucket__title">{{ bucket.label }}</span>
              <span v-if="!bucket.need.length" class="bucket__done">齐了</span>
              <span v-else class="bucket__num">还差 {{ bucket.need.length }} 样</span>
            </div>
            <ul class="items">
              <li
                v-for="item in bucket.items"
                :key="item.name"
                class="item"
                :class="{ 'item--checked': item.checked }"
                role="checkbox"
                :aria-checked="item.checked"
                tabindex="0"
                @click="onToggleItem(row.group, item)"
                @keydown.space.prevent="onToggleItem(row.group, item)"
                @keydown.enter.prevent="onToggleItem(row.group, item)"
              >
                <span class="item__box" aria-hidden="true">
                  <span v-if="item.checked" class="item__tick">✓</span>
                </span>
                <span class="item__name">{{ item.name }}</span>
                <span v-if="item.amount" class="item__amount">{{ item.amount }}</span>
              </li>
            </ul>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

<style scoped>
.list-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.block__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
}

.block__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}

.block__count {
  font-size: 12px;
  color: var(--muted);
}

.block__count--done {
  color: #276341;
  font-weight: 600;
}

.load-error {
  font-size: 13px;
  color: var(--danger);
  padding: 8px 12px;
  background: #fdecea;
  border-radius: 10px;
}

.empty {
  padding: 20px 16px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--muted);
  text-align: center;
}

.empty__link {
  color: var(--primary);
  font-weight: 600;
  text-decoration: none;
}

/* —— 便签区 —— */
.meal {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.meal__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted);
  padding: 0 2px;
}

.meal__count {
  font-size: 11px;
  color: var(--muted);
  background: var(--fill);
  border-radius: 999px;
  padding: 0 6px;
  line-height: 16px;
}

.plans {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plan {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 11px 12px;
}

.plan__body {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.plan__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan__name--stale {
  color: var(--muted);
}

.plan__meta {
  font-size: 11px;
  color: var(--muted);
  flex-shrink: 0;
}

.plan__del {
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: var(--muted);
  font-size: 13px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--fill);
}

.plan__del:active {
  background: var(--chip-fill);
}

/* —— 采购清单区 —— */
.buy {
  padding: 10px 14px 6px;
}

.buy__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding-bottom: 5px;
  border-bottom: 1px solid var(--border);
}

.buy__name {
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.buy__meal {
  font-size: 11px;
  color: var(--muted);
  flex-shrink: 0;
}

.buy__progress {
  font-size: 11px;
  font-weight: 600;
  color: var(--ink-soft);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.buy__reset {
  font-size: 11px;
  color: var(--muted);
  flex-shrink: 0;
  padding: 2px 6px;
  border-radius: 6px;
}

.buy__reset:active {
  background: var(--fill);
}

.buy__none {
  font-size: 12px;
  color: var(--muted);
  padding: 12px 0 4px;
}

.items {
  list-style: none;
  margin: 0;
  padding: 0;
}

/*
 * 一行食材：勾选框 + 名字 + 用量。
 *
 * 勾选态的视觉区分有**三条**通道，不只有颜色 ——
 * 用户明确要求「勾选字体和未勾选字体颜色或者 ui 上有区分，容易分辨」。
 * 只靠颜色的话，在商场强光下（最需要看清单的场景）浅色差异根本看不出来：
 *   1. 勾选框里出现 ✓（形状变了）
 *   2. 名字加删除线（形状变了）
 *   3. 整行字色变浅（颜色）
 * 前两条是主通道，退化成黑白也能分辨。
 */
.item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 5px 0;
  cursor: pointer;
  border-bottom: 1px solid rgba(246, 231, 234, 0.6);
  /*
   * 行高必须显式给，不能用默认的 1.5。
   *
   * 14px 字 × 1.5 = 21px，比 18px 的勾选框还高，于是每行都是「21px 文字
   * 撑着」而不是「18px 方框撑着」—— 实测行高 33.3px，其中 5px 纯属
   * 默认行距。写成 1.2（16.8px）之后撑行的是勾选框，行高落到 29px。
   */
  line-height: 1.2;
}

.item:last-child {
  border-bottom: none;
}

.item__box {
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  border-radius: 5px;
  border: 1.5px solid #d9c4cb;
  display: flex;
  align-items: center;
  justify-content: center;
  align-self: center;
  transition: background 0.15s, border-color 0.15s;
}

.item__tick {
  font-size: 11px;
  line-height: 1;
  color: #fff;
  font-weight: 700;
}

.item__name {
  font-size: 14px;
  color: var(--text);
  font-weight: 500;
  flex-shrink: 0;
}

.item__amount {
  font-size: 12px;
  color: var(--muted);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 已勾选：框填满 + 打勾、名字划线变灰、用量更淡 */
.item--checked .item__box {
  background: #7fa88c;
  border-color: #7fa88c;
}

.item--checked .item__name {
  color: var(--muted);
  font-weight: 400;
  text-decoration: line-through;
  text-decoration-color: rgba(122, 107, 114, 0.55);
}

.item--checked .item__amount {
  color: #b3a6ac;
  text-decoration: line-through;
  text-decoration-color: rgba(179, 166, 172, 0.5);
}

/* —— 用途分组：主料 / 配菜 / 调料 / 其他 —— */
/*
 * 分组标题是**说明性**的，不是内容，所以压到最小还认得出的程度。
 *
 * 早先每组标题带 8px 上边距 + 20.5px 高，三道分组就是 61px ——
 * 用户的原话是「目前就几种食材这卡片就这么大」。4 样食材的卡片里
 * 标题占 31%，这显然不对：标题只是告诉你下面几行是什么，不该和食材
 * 一样占地方。现在压到 ~17px 一组，且**只保留一套渲染路径** ——
 * 没有「只有 1 样时走内联」那种特殊情况，那是把一个问题换成两个代码分支。
 */
.bucket {
  margin-top: 5px;
}

.bucket:first-of-type {
  margin-top: 7px;
}

.bucket__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  line-height: 1.15;
  padding: 0 0 1px;
}

/*
 * 标题样式和详情页「食材准备」的 `.prepgroup__title` 对齐 ——
 * 同一套分类在两个页面各画一套样式就迟早会不一样。
 */
.bucket__title {
  font-size: 12px;
  font-weight: 700;
  color: var(--primary);
  letter-spacing: 0.3px;
}

.bucket__num {
  font-size: 11px;
  color: var(--muted);
}

.bucket__done {
  font-size: 11px;
  color: #276341;
  font-weight: 600;
}
</style>
