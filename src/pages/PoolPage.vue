<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import {
  CATEGORY_TAGS,
  DISH_MEAL_TIMES,
  FLAVOR_TAGS,
  INGREDIENT_TAGS,
  MEAL_LABELS,
  type Dish,
  type MealTime,
} from '@/types'
import TopBar from '@/components/TopBar.vue'
import { candyClass } from '@/utils/common'

const route = useRoute()
const router = useRouter()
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

// —— 新增底部弹层 ——
const sheetVisible = ref(false)
const saving = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)

const form = reactive({
  name: '',
  mealTimes: [] as MealTime[],
  flavorTags: [] as string[],
  ingredientTags: [] as string[],
  categoryTags: [] as string[],
})

function resetForm(): void {
  form.name = ''
  form.mealTimes = []
  form.flavorTags = []
  form.ingredientTags = []
  form.categoryTags = []
}

function openSheet(): void {
  resetForm()
  sheetVisible.value = true
  void nextTick(() => nameInput.value?.focus())
}

function closeSheet(): void {
  if (saving.value) return
  sheetVisible.value = false
}

function toggleIn(list: string[], value: string): void {
  const idx = list.indexOf(value)
  if (idx >= 0) list.splice(idx, 1)
  else list.push(value)
}

function toggleMeal(meal: MealTime): void {
  const idx = form.mealTimes.indexOf(meal)
  if (idx >= 0) form.mealTimes.splice(idx, 1)
  else form.mealTimes.push(meal)
}

async function submitForm(): Promise<void> {
  const name = form.name.trim()
  if (!name) {
    ui.showToast('请填写菜名')
    return
  }
  if (!form.mealTimes.length) {
    ui.showToast('请选择所属时段')
    return
  }
  saving.value = true
  try {
    await dishStore.create({
      name,
      mealTimes: DISH_MEAL_TIMES.filter((m) => form.mealTimes.includes(m)),
      flavorTags: form.flavorTags.slice(),
      ingredientTags: form.ingredientTags.slice(),
      categoryTags: form.categoryTags.slice(),
    })
    ui.showToast(`已添加「${name}」，马上就能转到`)
    sheetVisible.value = false
    resetForm()
  } catch {
    ui.showToast('添加失败，请重试')
  } finally {
    saving.value = false
  }
}

async function toggleEnabled(dish: Dish): Promise<void> {
  try {
    await dishStore.toggle(dish.id, !dish.isEnabled)
  } catch {
    ui.showToast('操作失败，请重试')
  }
}

async function removeDish(dish: Dish): Promise<void> {
  if (dish.isPreset) {
    ui.showToast('预设菜品不可删除')
    return
  }
  if (!window.confirm(`删除自建菜品「${dish.name}」？`)) return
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
  await consumeAddQuery()
})

/**
 * `/pool?add=1` 要自动弹出加菜表单。
 * 处理完立刻把 query 抹掉，避免刷新时又弹一次。
 * 现在 App.vue 的 router-view 按 path 做 key，抹 query 不会重挂页面，
 * 但「已经在 /pool 再点加菜」不会触发 onMounted，所以再 watch 一次。
 */
async function consumeAddQuery(): Promise<void> {
  if (route.query.add !== '1') return
  await router.replace({ path: '/pool' })
  openSheet()
}

watch(
  () => route.query.add,
  () => void consumeAddQuery(),
)
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="候选池管理" fallback="/my">
      <template #right>
        <button type="button" class="topbar-add" @click="openSheet">＋ 加菜</button>
      </template>
    </TopBar>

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

    <p class="pool-tip">预设菜品可以停用，不能删除；自建菜品随时可删。</p>

    <div v-if="!dishes.length" class="card empty">
      <div class="empty__icon">🍽️</div>
      <p v-if="filter === 'custom'">还没有自建的菜，点右上角「＋ 加菜」试试</p>
      <p v-else>这里还没有菜品</p>
    </div>

    <ul v-else class="dish-list">
      <li v-for="dish in dishes" :key="dish.id" class="dish card">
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

    <button type="button" class="fab" @click="openSheet">＋ 加菜</button>

    <transition name="sheet">
      <div v-if="sheetVisible" class="sheet-mask" @click.self="closeSheet">
        <div class="sheet" role="dialog" aria-modal="true" aria-label="加一道自己的菜">
          <header class="sheet__head">
            <h2 class="sheet__title">加一道自己的菜</h2>
            <button type="button" class="sheet__close" aria-label="关闭" @click="closeSheet">✕</button>
          </header>

          <form class="sheet__body" @submit.prevent="submitForm">
            <label class="field">
              <span class="field__label">菜名 <em class="required">*</em></span>
              <input
                ref="nameInput"
                v-model="form.name"
                class="input"
                type="text"
                placeholder="比如：红烧排骨"
                required
              />
            </label>

            <div class="field">
              <span class="field__label">所属时段 <em class="required">*</em></span>
              <div class="chips">
                <button
                  v-for="meal in DISH_MEAL_TIMES"
                  :key="meal"
                  type="button"
                  class="chip"
                  :class="{ 'chip--active': form.mealTimes.includes(meal) }"
                  @click="toggleMeal(meal)"
                >
                  {{ MEAL_LABELS[meal] }}
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field__label">口味</span>
              <div class="chips">
                <button
                  v-for="tag in FLAVOR_TAGS"
                  :key="tag"
                  type="button"
                  class="chip"
                  :class="{ 'chip--active': form.flavorTags.includes(tag) }"
                  @click="toggleIn(form.flavorTags, tag)"
                >
                  {{ tag }}
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field__label">食材</span>
              <div class="chips">
                <button
                  v-for="tag in INGREDIENT_TAGS"
                  :key="tag"
                  type="button"
                  class="chip"
                  :class="{ 'chip--active': form.ingredientTags.includes(tag) }"
                  @click="toggleIn(form.ingredientTags, tag)"
                >
                  {{ tag }}
                </button>
              </div>
            </div>

            <div class="field">
              <span class="field__label">分类</span>
              <div class="chips">
                <button
                  v-for="tag in CATEGORY_TAGS"
                  :key="tag"
                  type="button"
                  class="chip"
                  :class="{ 'chip--active': form.categoryTags.includes(tag) }"
                  @click="toggleIn(form.categoryTags, tag)"
                >
                  {{ tag }}
                </button>
              </div>
            </div>

            <div class="sheet__foot">
              <button type="button" class="btn btn--ghost" @click="closeSheet">取消</button>
              <button type="submit" class="btn btn--primary" :disabled="saving">
                {{ saving ? '添加中…' : '添加到候选池' }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.topbar-add {
  font-size: 14px;
  font-weight: 600;
  color: var(--primary-dark);
  padding: 8px 4px;
  min-height: 44px;
}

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

.dish {
  padding: 14px;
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

.fab {
  position: fixed;
  bottom: calc(24px + var(--safe-bottom));
  left: 50%;
  transform: translateX(-50%);
  background: var(--btn-candy);
  color: var(--candy-berry-ink);
  font-weight: 800;
  font-size: 14px;
  padding: 12px 24px;
  border-radius: 999px;
  box-shadow: 0 8px 22px rgba(201, 62, 96, 0.3);
  z-index: 30;
}

.sheet-mask {
  position: fixed;
  inset: 0;
  background: rgba(58, 47, 51, 0.34);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 70;
}

.sheet {
  width: 100%;
  max-width: 520px;
  max-height: 88vh;
  background: var(--card);
  border-radius: 22px 22px 0 0;
  display: flex;
  flex-direction: column;
  padding-bottom: var(--safe-bottom);
  overflow: hidden;
  box-shadow: 0 -8px 30px rgba(201, 62, 96, 0.14);
}

.sheet__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 8px;
}

.sheet__title {
  font-size: 17px;
  font-weight: 800;
}

.sheet__close {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--fill);
  color: var(--muted);
  font-size: 14px;
}

.sheet__body {
  overflow-y: auto;
  padding: 4px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sheet__foot {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 10px;
  padding-top: 4px;
}

.required {
  color: var(--primary-dark);
  font-style: normal;
}

.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.2s ease;
}

.sheet-enter-active .sheet,
.sheet-leave-active .sheet {
  transition: transform 0.24s ease;
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-from .sheet,
.sheet-leave-to .sheet {
  transform: translateY(100%);
}
</style>
