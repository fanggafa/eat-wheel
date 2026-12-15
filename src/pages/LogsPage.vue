<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useLogStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER, type MealLog, type MealTime } from '@/types'
import { candyClass, dateKey, formatDateLabel, formatTime } from '@/utils/common'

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

const historyGroups = computed(() => {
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
  const map = new Map<string, MealLog[]>()
  for (const log of list) {
    const arr = map.get(log.dateKey)
    if (arr) arr.push(log)
    else map.set(log.dateKey, [log])
  }
  return Array.from(map.entries())
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([key, logs]) => ({
      key,
      label: formatDateLabel(key),
      logs: logs.sort((a, b) => {
        const diff = MEAL_ORDER.indexOf(a.mealTime) - MEAL_ORDER.indexOf(b.mealTime)
        return diff !== 0 ? diff : a.loggedAt - b.loggedAt
      }),
    }))
})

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
      <button type="button" class="tabs__item" :class="{ 'tabs__item--active': mode === 'today' }" @click="mode = 'today'">
        今天
      </button>
      <button type="button" class="tabs__item" :class="{ 'tabs__item--active': mode === 'history' }" @click="mode = 'history'">
        历史
      </button>
    </div>

    <!-- 今日视图 -->
    <template v-if="mode === 'today'">
      <section class="overview card">
        <div class="overview__top">
          <div>
            <p class="overview__date">{{ todayLabel }}</p>
            <p class="overview__count">
              今天记了 <strong>{{ logStore.todayLogs.length }}</strong> 条 · 已记
              <strong>{{ mealsLogged }}</strong> / 4 餐
            </p>
          </div>
          <span class="overview__emoji">🍚</span>
        </div>
        <div class="overview__meals">
          <span
            v-for="meal in MEAL_ORDER"
            :key="meal"
            class="overview__meal"
            :class="{ 'overview__meal--lit': todayByMeal[meal].length > 0 }"
          >
            {{ MEAL_LABELS[meal] }}
          </span>
        </div>
      </section>

      <section class="timeline">
        <div v-for="meal in MEAL_ORDER" :key="meal" class="segment">
          <div class="segment__head">
            <h2 class="segment__title">{{ MEAL_LABELS[meal] }}</h2>
            <span class="small muted">{{ todayByMeal[meal].length }} 条</span>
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
                    <button type="button" class="btn btn--primary btn--sm" @click="commitEdit(log)">保存</button>
                    <button type="button" class="btn btn--ghost btn--sm" @click="cancelEdit">取消</button>
                  </div>
                </div>
              </template>
              <template v-else>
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
                  <button type="button" class="log__action log__action--danger" @click="askRemoveLog(log)">删除</button>
                </div>
              </template>
            </li>
          </ul>
          <p v-else class="segment__empty">还没有记录</p>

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
          <input class="input date-pick__input" type="date" :value="pickedDate" :max="todayKey" @change="onPickDate" />
        </label>
      </section>

      <div v-if="!historyGroups.length" class="card empty">
        <div class="empty__icon">🗓️</div>
        <p>这个时间段还没有记录</p>
      </div>

      <section v-for="group in historyGroups" :key="group.key" class="history-group">
        <h2 class="history-group__title">{{ group.label }}</h2>
        <ul class="segment__list">
          <li v-for="log in group.logs" :key="log.id" class="log">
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
                  <button type="button" class="btn btn--primary btn--sm" @click="commitEdit(log)">保存</button>
                  <button type="button" class="btn btn--ghost btn--sm" @click="cancelEdit">取消</button>
                </div>
              </div>
            </template>
            <template v-else>
              <div class="log__main">
                <p class="log__name">
                  {{ log.dishName }}
                  <span class="tag" :class="candyClass(MEAL_LABELS[log.mealTime])">{{
                    MEAL_LABELS[log.mealTime]
                  }}</span>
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
                <button type="button" class="log__action log__action--danger" @click="askRemoveLog(log)">删除</button>
              </div>
            </template>
          </li>
        </ul>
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

.overview {
  background: linear-gradient(150deg, #fff5f7 0%, #fffdf8 58%, #ffffff 100%);
}

.overview__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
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

.overview__emoji {
  font-size: 34px;
  line-height: 1;
}

.overview__meals {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.overview__meal {
  flex: 1;
  text-align: center;
  padding: 6px 0;
  border-radius: 10px;
  background: var(--fill);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  transition: background 0.2s, color 0.2s;
}

/* 已记录的餐段点亮：浅糖果底 + 深墨字，不用白字压浅色 */
.overview__meal--lit {
  background: var(--candy-berry);
  color: var(--candy-berry-ink);
}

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
  font-size: 15px;
  font-weight: 700;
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

.segment__empty {
  font-size: 12px;
  color: var(--muted);
  padding: 4px 2px 8px;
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

.history-group {
  margin-bottom: 18px;
}

.history-group__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--muted);
  margin: 0 2px 8px;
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
