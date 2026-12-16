<script setup lang="ts">
import { reactive, watch } from 'vue'
import { CATEGORY_TAGS, FLAVOR_TAGS, INGREDIENT_TAGS, type WheelFilters } from '@/types'

const props = defineProps<{ visible: boolean; filters: WheelFilters }>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'apply', filters: WheelFilters): void
  (e: 'reset', filters: WheelFilters): void
}>()

const MEAL_OPTIONS: Array<{ value: WheelFilters['mealTime']; label: string }> = [
  { value: '', label: '全部' },
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch', label: '午餐' },
  { value: 'dinner', label: '晚餐' },
]

const draft = reactive<WheelFilters>({
  mealTime: '',
  flavors: [],
  ingredients: [],
  categories: [],
})

watch(
  () => props.visible,
  (v) => {
    if (v) {
      draft.mealTime = props.filters.mealTime
      draft.flavors = [...props.filters.flavors]
      draft.ingredients = [...props.filters.ingredients]
      draft.categories = [...props.filters.categories]
    }
  },
)

function toggle(key: 'flavors' | 'ingredients' | 'categories', value: string): void {
  const list = draft[key]
  const idx = list.indexOf(value)
  if (idx >= 0) list.splice(idx, 1)
  else list.push(value)
}

function reset(): void {
  emit('reset', { mealTime: '', flavors: [], ingredients: [], categories: [] })
}

function apply(): void {
  emit('apply', {
    mealTime: draft.mealTime,
    flavors: [...draft.flavors],
    ingredients: [...draft.ingredients],
    categories: [...draft.categories],
  })
}
</script>

<template>
  <transition name="drawer">
    <div v-if="visible" class="drawer-mask" @click.self="emit('close')">
      <section class="drawer" role="dialog" aria-label="筛选">
        <header class="drawer__head">
          <h2>筛选菜品</h2>
          <button type="button" class="drawer__close" aria-label="关闭" @click="emit('close')">✕</button>
        </header>

        <div class="drawer__body">
          <div class="group">
            <h3 class="group__title">时段</h3>
            <div class="chips">
              <button
                v-for="opt in MEAL_OPTIONS"
                :key="opt.value"
                type="button"
                class="chip"
                :class="{ 'chip--active': draft.mealTime === opt.value }"
                @click="draft.mealTime = opt.value"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>

          <!--
            分组顺序：时段 → 菜品分类 → 口味 → 食材。

            分类排在口味前面，因为它决定的范围更大：「今晚想吃面还是一次做一桌」
            比「咸香还是清淡」先落地。早先口味在前，勾完四个口味才发现下面还有分类，
            等于把粗筛放在细筛之后。
          -->
          <div class="group">
            <h3 class="group__title">菜品分类</h3>
            <div class="chips">
              <button
                v-for="tag in CATEGORY_TAGS"
                :key="tag"
                type="button"
                class="chip"
                :class="{ 'chip--active': draft.categories.includes(tag) }"
                @click="toggle('categories', tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>

          <div class="group">
            <h3 class="group__title">口味</h3>
            <div class="chips">
              <button
                v-for="tag in FLAVOR_TAGS"
                :key="tag"
                type="button"
                class="chip"
                :class="{ 'chip--active': draft.flavors.includes(tag) }"
                @click="toggle('flavors', tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>

          <div class="group">
            <h3 class="group__title">食材</h3>
            <div class="chips">
              <button
                v-for="tag in INGREDIENT_TAGS"
                :key="tag"
                type="button"
                class="chip"
                :class="{ 'chip--active': draft.ingredients.includes(tag) }"
                @click="toggle('ingredients', tag)"
              >
                {{ tag }}
              </button>
            </div>
          </div>
        </div>

        <footer class="drawer__foot">
          <button type="button" class="btn btn--ghost" @click="reset">重置</button>
          <button type="button" class="btn btn--primary" @click="apply">确定</button>
        </footer>
      </section>
    </div>
  </transition>
</template>

<style scoped>
/* 弹层居中，不再贴底。
   贴底时内容一长就把「确定」按钮推出视口，手指够不到 —— 弹层的操作按钮
   必须始终在屏幕内。居中 + 自身滚动，头部标题和底部按钮都留在可见区。 */
.drawer-mask {
  position: fixed;
  inset: 0;
  background: rgba(58, 47, 51, 0.34);
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}

.drawer {
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  background: var(--card);
  border-radius: 22px;
  /* max-height:100% = 遮罩高度减去上下 24px 内边距，弹层永远不超出屏幕；
     内容超出时由 .drawer__body 自己滚动，底部按钮始终留在可见区。 */
  max-height: 100%;
  display: flex;
  flex-direction: column;
  box-shadow: 0 8px 30px rgba(201, 62, 96, 0.18);
}

.drawer__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 6px;
}

.drawer__head h2 {
  font-size: 17px;
}

.drawer__close {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--fill);
  color: var(--muted);
}

.drawer__body {
  overflow-y: auto;
  padding: 0 18px 8px;
}

.group {
  margin-top: 14px;
}

.group__title {
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
  margin-bottom: 8px;
}

.drawer__foot {
  display: grid;
  grid-template-columns: 1fr 1.6fr;
  gap: 10px;
  padding: 12px 18px 14px;
  border-top: 1px solid var(--border);
}

.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.2s ease;
}

.drawer-enter-active .drawer,
.drawer-leave-active .drawer {
  transition: transform 0.25s ease;
}

.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}

.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateY(100%);
}
</style>
