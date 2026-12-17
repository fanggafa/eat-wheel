<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, watch } from 'vue'
import CloseIcon from '@/components/CloseIcon.vue'
import { CATEGORY_TAGS, DISH_MEAL_TIMES, FLAVOR_TAGS, MEAL_LABELS, type WheelFilters } from '@/types'
import { toggleInArray } from '@/utils/common'

const props = defineProps<{ visible: boolean; filters: WheelFilters }>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'apply', filters: WheelFilters): void
  (e: 'reset', filters: WheelFilters): void
}>()

/*
 * 餐段选项由 `DISH_MEAL_TIMES` 派生，不手写。
 *
 * 这里原本手写了一串 `['全部','早餐','午餐','晚餐']`，与权威表重复；
 * 改成派生后，以后增删餐段这里自动跟上。
 *
 * **为什么不是 `MEAL_ORDER`**：那个常量有四档（含夜宵），它描述的是
 * **便签**能标在哪一餐（买菜页的「早餐/午餐/晚餐/夜宵」分组）。
 * 而「一道菜属于哪几餐」是另一件事，由 `DISH_MEAL_TIMES` 表达 —— 三餐，无夜宵。
 * 用 `MEAL_ORDER` 派生会多出一个「夜宵」选项，而菜谱表里没有任何菜带夜宵标记
 * （实测 888 条数据零命中），点了就是「0 道」，看起来像坏了。
 *
 * 两个常量的差别正是这一处最容易搞错的地方，所以写在这里而不是省掉注释。
 */
const MEAL_OPTIONS: Array<{ value: WheelFilters['mealTime']; label: string }> = [
  { value: '', label: '全部' },
  ...DISH_MEAL_TIMES.map((m) => ({ value: m as WheelFilters['mealTime'], label: MEAL_LABELS[m] })),
]

const draft = reactive<WheelFilters>({
  mealTime: '',
  flavors: [],
  categories: [],
})

watch(
  () => props.visible,
  (v) => {
    if (v) {
      draft.mealTime = props.filters.mealTime
      draft.flavors = [...props.filters.flavors]
      draft.categories = [...props.filters.categories]
    }
  },
)

/*
 * Esc 关闭 + 打开时锁住背后页面的滚动。
 *
 * 两个都是「用户以为已经有、其实没有」的默认行为：
 * - Esc：这页里唯一的键盘处理在 WheelPage，它只管关结果卡
 *   （`if (key === 'Escape' && resultDish.value)`），抽屉开着时按 Esc 毫无反应，
 *   只能去点✕或者蒙层。ConfirmDialog 早就做了这件事，抽屉没跟上。
 * - 滚动：`.drawer-mask` 是 `position: fixed; inset: 0`，但页面本身还能滚，
 *   手指在蒙层上滑动时底下的转盘会跟着动，看着像界面在抖。
 *
 * 锁滚动要记下原值再还原，不能直接写 `overflow = ''`：
 * 别处（比如结果卡）可能已经设过一个值，粗暴清空会把它一起抹掉。
 */
let prevOverflow = ''

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.visible) {
    event.stopPropagation()
    emit('close')
  }
}

watch(
  () => props.visible,
  (v) => {
    if (typeof document === 'undefined') return
    if (v) {
      prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = prevOverflow
    }
  },
)

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  // 组件在打开状态下被销毁（比如切走路由）时必须把锁解开，
  // 否则整站就再也滚不动了
  if (typeof document !== 'undefined') document.body.style.overflow = prevOverflow
})

function toggle(key: 'flavors' | 'categories', value: string): void {
  toggleInArray(draft[key], value)
}

function reset(): void {
  emit('reset', { mealTime: '', flavors: [], categories: [] })
}

function apply(): void {
  emit('apply', {
    mealTime: draft.mealTime,
    flavors: [...draft.flavors],
    categories: [...draft.categories],
  })
}
</script>

<template>
  <transition name="drawer">
    <div v-if="visible" class="drawer-mask overlay" @click.self="emit('close')">
      <section class="drawer" role="dialog" aria-label="筛选">
        <header class="drawer__head">
          <h2>筛选菜品</h2>
          <button type="button" class="drawer__close" aria-label="关闭" @click="emit('close')">
            <CloseIcon :size="15" :weight="2" />
          </button>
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

          <!--
            「食材」这一组在 1.9.1 删掉了（数据模型的 ingredients 维度一起删）。
            它名义上是第三级筛选，实际六个大类每个都命中一百多道菜，
            勾完候选数几乎不动；真要按食材挑，食材页能一路点到「猪肝」这种具体项。
            三个分组各自回答一个不同的问题，比四个分组里有一个没用更清楚。
          -->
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
/*
 * 遮罩本体在全局 `.overlay`（fixed 铺满 + 居中 + 底色）。
 *
 * 这里只剩层级和留白。抽屉是最底层弹层（60）：它展开时背后是转盘，
 * 而结果卡（80）和确认框（90）都能压在它上面。
 */
.drawer-mask {
  padding: 24px 16px;
  z-index: 60;
}

.drawer {
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  background: var(--card);
  border-radius: 22px;
  /* max-height:100% = 遮罩高度减去上下 24px 内边距，弹层永远不超出屏幕；
     内容超出时由 .drawer__body 自己滚动，底部按钮始终留在可见区。
     弹层之所以居中而不是贴底：贴底时内容一长就把「确定」推出视口，
     手指够不到 —— 而弹层的操作按钮必须始终在屏幕内。 */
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

/*
 * 关闭按钮。
 *
 * `display: grid; place-items: center` 是**换图标才暴露出来的**坑：
 * 原来这里装的是字符 `✕`，按钮宽度 36、文字宽度也就 10 来 px，
 * 浏览器默认的文本居中让它看着是正的 —— 但那份居中来自「按钮里的文字」，
 * 不是来自布局。换成 `<svg>` 之后子元素是块级盒子，贴着内容区左上角排，
 * 实测图标中心比按钮中心**偏左 10.5px**（36 宽的按钮里差出这个数，
 * 肉眼一眼能看出不是正圆）。
 *
 * 所以居中的责任从「文本的默认行为」改成「布局明说」。结果卡上的
 * `.result__close` 一直是这么写的，这里跟上同一套。
 */
.drawer__close {
  display: grid;
  place-items: center;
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
