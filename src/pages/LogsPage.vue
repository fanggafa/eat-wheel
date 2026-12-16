<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useLogStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER, type MealLog, type MealTime } from '@/types'
import {
  candyClass,
  dateKey,
  formatDateLabel,
  formatDayLabel,
  formatMonthLabel,
  formatTime,
} from '@/utils/common'

const router = useRouter()
const logStore = useLogStore()
const ui = useUiStore()

const mode = ref<'today' | 'history'>('today')
const addTexts = reactive<Record<MealTime, string>>({
  breakfast: '',
  lunch: '',
  dinner: '',
  snack: '',
})
const editingId = ref('')
const editingName = ref('')

const todayKey = computed(() => dateKey())
const todayLabel = computed(() => formatDateLabel(todayKey.value))

const todayByMeal = computed<Record<MealTime, MealLog[]>>(() => {
  const map: Record<MealTime, MealLog[]> = { breakfast: [], lunch: [], dinner: [], snack: [] }
  for (const log of logStore.todayLogs) {
    if (!map[log.mealTime]) map[log.mealTime] = []
    map[log.mealTime].push(log)
  }
  for (const key of MEAL_ORDER) map[key].sort((a, b) => a.loggedAt - b.loggedAt)
  return map
})

const mealsLogged = computed(
  () => MEAL_ORDER.filter((m) => todayByMeal.value[m].length > 0).length,
)

/**
 * 当前时段：默认高亮的那一格。
 *
 * 「今天」是用户最常看的一屏，但他们打开时想知道的是「这一餐吃了没」。
 * 把当前时段单独拎出来做一条提示，比让四格平均用力更有用。
 */
const currentMeal = computed<MealTime>(() => {
  const h = new Date().getHours()
  if (h < 10) return 'breakfast'
  if (h < 15) return 'lunch'
  return 'dinner'
})

/** 还没记的餐段。空数组 = 今天四餐全记了 */
const missingMeals = computed(() =>
  MEAL_ORDER.slice(0, 3).filter((m) => todayByMeal.value[m].length === 0),
)

/** 今天记下的菜名，按时间排，概览里排成一行读得完 */
const todayDishes = computed(() => logStore.todayLogs.map((l) => l.dishName))

// —— 历史 ——
const quick = ref<'all' | 'today' | 'yesterday' | 'week' | 'custom'>('all')
const pickedDate = ref('')

function shiftDate(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return dateKey(d)
}

const quickOptions = computed(() => [
  { key: 'all' as const, label: '全部' },
  { key: 'today' as const, label: '今天' },
  { key: 'yesterday' as const, label: '昨天' },
  { key: 'week' as const, label: '近 7 天' },
])

/**
 * 历史按月折叠。
 *
 * 早先是「一个日期一个标题、全部平铺」：记满一年就是 365 个小标题一路排下去，
 * 想找上个月的某天得滑十几屏 —— 用户说的「记录多了要滑动半天」就是这个。
 *
 * 现在两层：**月 → 日**。月默认只展开最近的那个，其余收成一行
 * 「2026年11月 · 18 条」，点一下才铺开。折叠状态下整屏能看到十几个月，
 * 跨度再大也只是多几行标题。
 */
const monthGroups = computed(() => {
  const nowKey = dateKey()
  const yesterdayKey = shiftDate(-1)
  const weekStart = shiftDate(-6)
  const list = logStore.allLogs.filter((log) => {
    if (quick.value === 'all') return true
    if (quick.value === 'today') return log.dateKey === nowKey
    if (quick.value === 'yesterday') return log.dateKey === yesterdayKey
    if (quick.value === 'week') return log.dateKey >= weekStart && log.dateKey <= nowKey
    return pickedDate.value ? log.dateKey === pickedDate.value : true
  })

  const months = new Map<string, Map<string, MealLog[]>>()
  for (const log of list) {
    const monthKey = log.dateKey.slice(0, 7)
    let days = months.get(monthKey)
    if (!days) {
      days = new Map()
      months.set(monthKey, days)
    }
    const dayLogs = days.get(log.dateKey)
    if (dayLogs) dayLogs.push(log)
    else days.set(log.dateKey, [log])
  }

  return Array.from(months.entries())
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([monthKey, days]) => {
      const dayList = Array.from(days.entries())
        .sort((a, b) => (a[0] < b[0] ? 1 : -1))
        .map(([key, logs]) => ({
          key,
          label: formatDayLabel(key),
          logs: logs.sort((a, b) => {
            const diff = MEAL_ORDER.indexOf(a.mealTime) - MEAL_ORDER.indexOf(b.mealTime)
            return diff !== 0 ? diff : a.loggedAt - b.loggedAt
          }),
        }))
      return {
        key: monthKey,
        label: formatMonthLabel(monthKey),
        dayCount: dayList.length,
        logCount: dayList.reduce((n, d) => n + d.logs.length, 0),
        days: dayList,
      }
    })
    .map((m, i) => ({ ...m, isLatest: i === 0 }))
})

/**
 * 月份的展开态。
 *
 * 只记「用户手动点过的月份」，没点过的按默认规则来（最近一个月展开、其余收起）。
 * 这样切换筛选之后不用去猜哪些该重置 —— 手动态一清，默认规则自动接管。
 */
const monthOpen = ref<Record<string, boolean>>({})

function isMonthOpen(monthKey: string, isLatest: boolean): boolean {
  const manual = monthOpen.value[monthKey]
  return manual === undefined ? isLatest : manual
}

function toggleMonth(monthKey: string, isLatest: boolean): void {
  monthOpen.value[monthKey] = !isMonthOpen(monthKey, isLatest)
}

/** 换筛选后回到默认折叠态：只开最近那个月 */
watch([quick, pickedDate], () => {
  monthOpen.value = {}
})

const historyTotal = computed(() =>
  monthGroups.value.reduce((n, m) => n + m.logCount, 0),
)

function pickQuick(key: 'all' | 'today' | 'yesterday' | 'week'): void {
  quick.value = key
  pickedDate.value = ''
}

function onPickDate(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  pickedDate.value = value
  quick.value = value ? 'custom' : 'all'
}

async function submitAdd(meal: MealTime): Promise<void> {
  const name = addTexts[meal].trim()
  if (!name) return
  try {
    await logStore.add({ dishName: name, mealTime: meal, source: 'manual' })
    addTexts[meal] = ''
    ui.showToast(`已记到${MEAL_LABELS[meal]}`)
  } catch {
    ui.showToast('保存失败，请重试')
  }
}

function startEdit(log: MealLog): void {
  editingId.value = log.id
  editingName.value = log.dishName
}

function cancelEdit(): void {
  editingId.value = ''
  editingName.value = ''
}

async function commitEdit(log: MealLog): Promise<void> {
  const name = editingName.value.trim()
  if (!name) {
    ui.showToast('菜名不能为空')
    return
  }
  if (name === log.dishName) {
    cancelEdit()
    return
  }
  try {
    await logStore.update({ ...log, dishName: name })
    ui.showToast('已修改')
  } catch {
    ui.showToast('修改失败，请重试')
  } finally {
    cancelEdit()
  }
}

/**
 * 删除一条记录。
 *
 * 这里原本用 window.confirm 做二次确认，但 PWA 从主屏图标启动（standalone）
 * 时系统会静默拦掉 confirm 并直接返回 false，用户看到的就是「点删除没反应」。
 * 改成自绘弹层后，任何运行模式下都能点到。
 */
const pendingDelete = ref<MealLog | null>(null)

function askRemoveLog(log: MealLog): void {
  pendingDelete.value = log
}

async function confirmRemoveLog(): Promise<void> {
  const log = pendingDelete.value
  pendingDelete.value = null
  if (!log) return
  try {
    await logStore.remove(log.id)
    if (editingId.value === log.id) cancelEdit()
    ui.showToast('已删除')
  } catch {
    ui.showToast('删除失败，请重试')
  }
}

/** 餐段配色：四格一眼分得开，而不是全都一个粉 */
const MEAL_TONE: Record<MealTime, string> = {
  breakfast: 'meal--peach',
  lunch: 'meal--lemon',
  dinner: 'meal--mint',
  snack: 'meal--taro',
}

const MEAL_ICON: Record<MealTime, string> = {
  breakfast: '🌅',
  lunch: '☀️',
  dinner: '🌙',
  snack: '🍪',
}

onMounted(() => {
  void logStore.loadToday()
  void logStore.loadAll()
})
</script>

<template>
  <div class="page">
    <header class="page-head">
      <h1 class="page-head__title">饮食记录</h1>
      <p class="page-head__sub">吃了什么，顺手记一笔</p>
    </header>

    <div class="tabs">
      <button
        type="button"
        class="tabs__item"
        :class="{ 'tabs__item--active': mode === 'today' }"
        @click="mode = 'today'"
      >
        今天
      </button>
      <button
        type="button"
        class="tabs__item"
        :class="{ 'tabs__item--active': mode === 'history' }"
        @click="mode = 'history'"
      >
        历史
      </button>
    </div>

    <!-- 今日视图 -->
    <template v-if="mode === 'today'">
      <section class="overview card">
        <div class="overview__top">
          <div class="overview__info">
            <p class="overview__date">{{ todayLabel }}</p>
            <p class="overview__count">
              今天记了 <strong>{{ logStore.todayLogs.length }}</strong> 条 · 已记
              <strong>{{ mealsLogged }}</strong> / 4 餐
            </p>
          </div>
          <div class="overview__ring" :style="{ '--pct': `${(mealsLogged / 4) * 100}%` }">
            <span class="overview__ring-text">{{ mealsLogged }}<small>/4</small></span>
          </div>
        </div>

        <p v-if="todayDishes.length" class="overview__dishes">
          <span v-for="(name, i) in todayDishes" :key="i" class="overview__dish">{{ name }}</span>
        </p>

        <div class="overview__meals">
          <div
            v-for="meal in MEAL_ORDER"
            :key="meal"
            class="overview__meal"
            :class="[MEAL_TONE[meal], { 'overview__meal--lit': todayByMeal[meal].length > 0 }]"
          >
            <span class="overview__meal-icon">{{ MEAL_ICON[meal] }}</span>
            <span class="overview__meal-name">{{ MEAL_LABELS[meal] }}</span>
            <span class="overview__meal-num">
              {{ todayByMeal[meal].length || '—' }}
            </span>
          </div>
        </div>

        <p v-if="missingMeals.length" class="overview__hint">
          {{ MEAL_LABELS[currentMeal] }}还没记 —— 下面填一行就行
        </p>
        <p v-else class="overview__hint overview__hint--done">四餐都记上了，今天很完整 🎉</p>
      </section>

      <section class="timeline">
        <div
          v-for="meal in MEAL_ORDER"
          :key="meal"
          class="segment"
          :class="[MEAL_TONE[meal], { 'segment--now': meal === currentMeal }]"
        >
          <div class="segment__head">
            <h2 class="segment__title">
              <span class="segment__icon">{{ MEAL_ICON[meal] }}</span>
              {{ MEAL_LABELS[meal] }}
              <span v-if="meal === currentMeal" class="segment__now">现在</span>
            </h2>
            <span class="segment__count">{{ todayByMeal[meal].length }} 条</span>
          </div>

          <ul v-if="todayByMeal[meal].length" class="segment__list">
            <li v-for="log in todayByMeal[meal]" :key="log.id" class="log">
              <template v-if="editingId === log.id">
                <div class="log__edit">
                  <input
                    v-model="editingName"
                    class="input log__input"
                    type="text"
                    aria-label="修改菜名"
                    @keydown.enter.prevent="commitEdit(log)"
                    @keydown.esc.prevent="cancelEdit"
                  />
                  <div class="log__edit-actions">
                    <button type="button" class="btn btn--primary btn--sm" @click="commitEdit(log)">
                      保存
                    </button>
                    <button type="button" class="btn btn--ghost btn--sm" @click="cancelEdit">
                      取消
                    </button>
                  </div>
                </div>
              </template>
              <template v-else>
                <span class="log__dot" aria-hidden="true"></span>
                <div class="log__main">
                  <p class="log__name">{{ log.dishName }}</p>
                  <p class="log__meta">
                    <span>{{ formatTime(log.loggedAt) }}</span>
                    <span class="tag" :class="{ 'tag--primary': log.source === 'wheel' }">
                      {{ log.source === 'wheel' ? '转盘' : '手动' }}
                    </span>
                  </p>
                </div>
                <div class="log__actions">
                  <button type="button" class="log__action" @click="startEdit(log)">编辑</button>
                  <button
                    type="button"
                    class="log__action log__action--danger"
                    @click="askRemoveLog(log)"
                  >
                    删除
                  </button>
                </div>
              </template>
            </li>
          </ul>
          <!--
            空餐段不再额外写一行「还没有记录」：下面那条输入框的 placeholder
            已经写着「在早餐吃了什么，回车记下」，同一件事说两遍，
            四个空餐段就多出四行字、把整页顶出屏幕一截。
          -->

          <div class="segment__add">
            <input
              v-model="addTexts[meal]"
              class="input segment__input"
              type="text"
              :placeholder="`在${MEAL_LABELS[meal]}吃了什么，回车记下`"
              :aria-label="`${MEAL_LABELS[meal]}就地添加`"
              @keydown.enter.prevent="submitAdd(meal)"
            />
            <button
              type="button"
              class="btn btn--soft btn--sm segment__btn"
              :disabled="!addTexts[meal].trim()"
              @click="submitAdd(meal)"
            >
              记下
            </button>
          </div>
        </div>
      </section>
    </template>

    <!-- 历史视图 -->
    <template v-else>
      <section class="history-filter">
        <div class="chips">
          <button
            v-for="opt in quickOptions"
            :key="opt.key"
            type="button"
            class="chip"
            :class="{ 'chip--active': quick === opt.key }"
            @click="pickQuick(opt.key)"
          >
            {{ opt.label }}
          </button>
        </div>
        <label class="date-pick">
          <span class="small muted">选日期</span>
          <input
            class="input date-pick__input"
            type="date"
            :value="pickedDate"
            :max="todayKey"
            @change="onPickDate"
          />
        </label>
        <p v-if="historyTotal" class="history-filter__sum">
          共 {{ historyTotal }} 条 · {{ monthGroups.length }} 个月
        </p>
      </section>

      <div v-if="!monthGroups.length" class="card empty">
        <div class="empty__icon">🗓️</div>
        <p>这个时间段还没有记录</p>
      </div>

      <section v-for="m in monthGroups" :key="m.key" class="month">
        <button
          type="button"
          class="month__head"
          :class="{ 'month__head--open': isMonthOpen(m.key, m.isLatest) }"
          :aria-expanded="isMonthOpen(m.key, m.isLatest)"
          @click="toggleMonth(m.key, m.isLatest)"
        >
          <span class="month__label">{{ m.label }}</span>
          <span class="month__count">{{ m.dayCount }} 天 · {{ m.logCount }} 条</span>
          <svg class="month__arrow" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
            <path
              d="M2.5 4.5 6 8l3.5-3.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>

        <div v-if="isMonthOpen(m.key, m.isLatest)" class="month__body">
          <div v-for="day in m.days" :key="day.key" class="day">
            <h3 class="day__title">{{ day.label }}</h3>
            <ul class="segment__list">
              <li v-for="log in day.logs" :key="log.id" class="log">
                <template v-if="editingId === log.id">
                  <div class="log__edit">
                    <input
                      v-model="editingName"
                      class="input log__input"
                      type="text"
                      aria-label="修改菜名"
                      @keydown.enter.prevent="commitEdit(log)"
                      @keydown.esc.prevent="cancelEdit"
                    />
                    <div class="log__edit-actions">
                      <button
                        type="button"
                        class="btn btn--primary btn--sm"
                        @click="commitEdit(log)"
                      >
                        保存
                      </button>
                      <button type="button" class="btn btn--ghost btn--sm" @click="cancelEdit">
                        取消
                      </button>
                    </div>
                  </div>
                </template>
                <template v-else>
                  <span class="log__dot" :class="MEAL_TONE[log.mealTime]" aria-hidden="true"></span>
                  <div class="log__main">
                    <p class="log__name">
                      {{ log.dishName }}
                      <span class="tag" :class="candyClass(MEAL_LABELS[log.mealTime])">
                        {{ MEAL_LABELS[log.mealTime] }}
                      </span>
                    </p>
                    <p class="log__meta">
                      <span>{{ formatTime(log.loggedAt) }}</span>
                      <span class="tag" :class="{ 'tag--primary': log.source === 'wheel' }">
                        {{ log.source === 'wheel' ? '转盘' : '手动' }}
                      </span>
                    </p>
                  </div>
                  <div class="log__actions">
                    <button type="button" class="log__action" @click="startEdit(log)">编辑</button>
                    <button
                      type="button"
                      class="log__action log__action--danger"
                      @click="askRemoveLog(log)"
                    >
                      删除
                    </button>
                  </div>
                </template>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </template>

    <button type="button" class="fab" @click="router.push('/logs/add')">＋ 记一笔</button>

    <ConfirmDialog
      :open="Boolean(pendingDelete)"
      title="删除这条记录？"
      :message="pendingDelete ? `「${pendingDelete.dishName}」会从记录里移除，不可恢复。` : ''"
      confirm-text="删除"
      danger
      @confirm="confirmRemoveLog"
      @cancel="pendingDelete = null"
    />
  </div>
</template>

<style scoped>
.page-head {
  padding: 6px 2px 12px;
}

.page-head__title {
  font-size: 22px;
  font-weight: 800;
}

.page-head__sub {
  font-size: 13px;
  color: var(--muted);
  margin-top: 2px;
}

.tabs {
  display: flex;
  background: var(--fill);
  border-radius: 12px;
  padding: 3px;
  margin-bottom: 14px;
}

.tabs__item {
  flex: 1;
  padding: 8px 0;
  border-radius: 10px;
  font-size: 14px;
  color: var(--muted);
  font-weight: 600;
  transition: background 0.15s, color 0.15s;
}

.tabs__item--active {
  background: var(--card);
  color: var(--primary-dark);
  box-shadow: 0 2px 8px rgba(201, 62, 96, 0.14);
}

/* —— 今日概览 —— */

.overview {
  background: linear-gradient(150deg, #fff5f7 0%, #fffdf8 58%, #ffffff 100%);
}

.overview__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.overview__info {
  min-width: 0;
}

.overview__date {
  font-size: 16px;
  font-weight: 700;
}

.overview__count {
  font-size: 13px;
  color: var(--muted);
  margin-top: 4px;
}

.overview__count strong {
  color: var(--primary-dark);
  font-size: 16px;
}

/*
 * 进度环：conic-gradient 按「已记几餐」铺色，中间挖空写字。
 * 早先是右上角一个固定 🍚 emoji，四个数字还是得回到底下那排小方块里数；
 * 圆环把「今天记了几餐」变成一眼能看出的形状。
 */
.overview__ring {
  flex-shrink: 0;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: conic-gradient(
    var(--primary) var(--pct, 0%),
    rgba(201, 62, 96, 0.12) var(--pct, 0%)
  );
  display: grid;
  place-items: center;
  position: relative;
}

.overview__ring::after {
  content: '';
  position: absolute;
  inset: 5px;
  border-radius: 50%;
  background: #fffdfb;
}

.overview__ring-text {
  position: relative;
  z-index: 1;
  font-size: 17px;
  font-weight: 800;
  color: var(--primary-dark);
  line-height: 1;
}

.overview__ring-text small {
  font-size: 10px;
  font-weight: 600;
  color: var(--muted);
}

.overview__dishes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 10px;
}

.overview__dish {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid rgba(249, 185, 200, 0.5);
  color: var(--ink-soft);
}

.overview__meals {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.overview__meal {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 8px 0 7px;
  border-radius: 12px;
  background: var(--fill);
  color: var(--muted);
  transition: background 0.2s, color 0.2s;
}

.overview__meal-icon {
  font-size: 15px;
  line-height: 1.2;
  filter: grayscale(1);
  opacity: 0.55;
  transition: filter 0.2s, opacity 0.2s;
}

.overview__meal-name {
  font-size: 11px;
  font-weight: 600;
}

.overview__meal-num {
  font-size: 13px;
  font-weight: 800;
  line-height: 1.1;
}

/*
 * 已记录的餐段点亮 —— 用这个餐段自己的糖果色，而不是四格同一个粉。
 * 四格同色时「早/午/晚/夜宵」等于只有一个状态；分色之后扫一眼就知道
 * 哪一餐吃了、哪一餐还空着（空的保持灰）。
 */
.overview__meal--lit {
  background: var(--candy-berry);
  color: var(--candy-berry-ink);
}

.meal--peach.overview__meal--lit {
  background: var(--candy-peach);
  color: var(--candy-peach-ink);
}

.meal--lemon.overview__meal--lit {
  background: var(--candy-lemon);
  color: var(--candy-lemon-ink);
}

.meal--mint.overview__meal--lit {
  background: var(--candy-mint);
  color: var(--candy-mint-ink);
}

.meal--taro.overview__meal--lit {
  background: var(--candy-taro);
  color: var(--candy-taro-ink);
}

.overview__meal--lit .overview__meal-icon {
  filter: none;
  opacity: 1;
}

.overview__hint {
  font-size: 12px;
  color: var(--muted);
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--border);
}

.overview__hint--done {
  color: var(--candy-mint-ink);
}

/* —— 今日时间线 —— */

.timeline {
  margin-top: 16px;
}

.segment {
  margin-bottom: 16px;
}

.segment__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding: 0 2px;
}

.segment__title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 15px;
  font-weight: 700;
}

.segment__icon {
  font-size: 15px;
}

/* 当前时段：标题带个「现在」，右边缘再补一条色条，不用整块上色压住列表 */
.segment--now .segment__title {
  color: var(--primary-dark);
}

.segment__now {
  font-size: 10px;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary-dark);
}

.segment__count {
  font-size: 12px;
  color: var(--muted);
}

.segment__list {
  margin-bottom: 8px;
}

.log {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.32);
  border-radius: 14px;
  padding: 10px 12px;
  margin-bottom: 8px;
  box-shadow: var(--shadow);
}

/*
 * 时间轴上的小圆点：给每条记录一个「发生过」的视觉锚点。
 * 早先列表就是一行行白卡片，早/午/晚之间没有任何分隔，
 * 一屏看下去分不清哪条属于哪一餐。
 */
.log__dot {
  flex-shrink: 0;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--candy-berry);
  margin-left: 2px;
}

.log__dot.meal--peach {
  background: var(--candy-peach);
}

.log__dot.meal--lemon {
  background: var(--candy-lemon);
}

.log__dot.meal--mint {
  background: var(--candy-mint);
}

.log__dot.meal--taro {
  background: var(--candy-taro);
}

.log__main {
  flex: 1;
  min-width: 0;
}

.log__name {
  font-size: 15px;
  font-weight: 600;
  word-break: break-word;
}

.log__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
  margin-top: 3px;
}

.log__actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.log__action {
  font-size: 12px;
  color: var(--muted);
  padding: 8px 6px;
  border-radius: 8px;
}

.log__action--danger {
  color: var(--danger);
}

.log__edit {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.log__input {
  padding: 8px 10px;
}

.log__edit-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.segment__add {
  display: flex;
  align-items: center;
  gap: 8px;
}

.segment__input {
  flex: 1;
  padding: 9px 12px;
  font-size: 14px;
}

.segment__btn {
  flex-shrink: 0;
}

/* —— 历史 —— */

.history-filter {
  margin-bottom: 14px;
}

.date-pick {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.date-pick__input {
  flex: 1;
  padding: 8px 10px;
  font-size: 14px;
}

.history-filter__sum {
  font-size: 12px;
  color: var(--muted);
  margin-top: 8px;
  padding: 0 2px;
}

/*
 * 月份折叠卡。
 *
 * 收起时整行是一个可点的标题（月份 + 「18 天 · 46 条」+ 箭头），
 * 展开后才铺当日分组。默认只开最近一个月 —— 历史用得最多的就是「昨天前天」，
 * 更早的月份是查账用的，收着不碍事。
 */
.month {
  margin-bottom: 10px;
}

.month__head {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.4);
  box-shadow: var(--shadow);
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}

.month__head--open {
  border-color: rgba(201, 62, 96, 0.32);
  background: linear-gradient(120deg, #fff6f8, #ffffff 70%);
}

.month__label {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink);
}

.month__count {
  flex: 1;
  font-size: 12px;
  color: var(--muted);
}

/* 折线箭头而不是字符 `▾`：字符跟着正文字体走，粗细和基线都不受控。 */
.month__arrow {
  flex-shrink: 0;
  display: block;
  color: var(--primary);
  transition: transform 0.18s ease;
}

.month__head--open .month__arrow {
  transform: rotate(180deg);
}

.month__body {
  padding: 12px 0 0;
  animation: month-in 0.18s ease;
}

@keyframes month-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}

.day {
  margin-bottom: 14px;
}

/* 日标题：左侧一小段色条 + 文字，比原来纯灰小标题更像「分组」 */
.day__title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin: 0 2px 8px;
}

.day__title::before {
  content: '';
  width: 3px;
  height: 11px;
  border-radius: 2px;
  background: var(--candy-berry);
}

.fab {
  position: fixed;
  bottom: calc(var(--nav-height) + var(--safe-bottom) + 16px);
  left: 50%;
  transform: translateX(-50%);
  background: var(--btn-candy);
  color: var(--candy-berry-ink);
  font-weight: 800;
  font-size: 14px;
  padding: 11px 22px;
  border-radius: 999px;
  box-shadow: 0 8px 22px rgba(201, 62, 96, 0.3);
  z-index: 30;
  transition: transform 0.12s ease;
}

.fab:active {
  transform: translateX(-50%) scale(0.96);
}
</style>
