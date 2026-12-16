<script setup lang="ts">
/**
 * 「只看收藏」开关 —— 一个带收藏计数的胶囊按钮。
 *
 * ## 为什么抽成组件
 *
 * 菜谱页（`RecipesPage.vue`）和转盘页（`WheelPage.vue`）都要这个控件：
 * 同一个星形、同一句「只看收藏」、同一个数字徽标。之前两边各写一套 ——
 * 菜谱页叫 `.favtoggle`，转盘页叫 `.fav-quick__btn`，样式是从这边抄过去的，
 * 连「星形未激活时用 #d0607c 而不是 0.32 的粉」这种对比度修正都只改了一边。
 * 用户反复说过「所有功能做成组件复用最好，不要一个页面一个逻辑，一套一套的」，
 * 这里就是那个「一套一套」的典型。
 *
 * ## 组件只管长相，不管状态
 *
 * 它**不拥有** `onlyFavorite`：这个状态要参与筛选计算（菜谱页的列表要过滤、
 * 转盘页要换候选池），父组件才知道该怎么算。所以这里只收 `on` 和 `count`，
 * 点了就 `emit('toggle')` —— 和 `FavoriteButton` / `EnabledSwitch` 的分工一致。
 *
 * ## 两处行为不同的地方由 props 表达
 *
 * - 转盘页在转盘旋转时必须禁用（中途换池子会让指针停在意料外的格子上），
 *   所以有 `disabled`。
 * - 转盘页的星有实心/空心两态（★/☆），菜谱页一直是实心 ★ 靠颜色区分。
 *   这个差别不该让两边长不一样，统一成两处都跟着 `on` 变实心/空心 ——
 *   「亮起来」比「换个颜色」更能表达开关状态。
 */
const props = withDefaults(
  defineProps<{
    /** 开关当前是否打开 */
    on: boolean
    /** 收藏总数，显示在右侧徽标里 */
    count: number
    /** 禁用（例如转盘正在旋转时不允许换池子） */
    disabled?: boolean
    /**
     * 紧凑版：菜谱页塞在筛选条右侧，行高被父容器压着；
     * 转盘页单独一行、右对齐，可以稍微松一点。
     */
    compact?: boolean
  }>(),
  { disabled: false, compact: false },
)

const emit = defineEmits<{ toggle: [] }>()

function onClick(): void {
  if (props.disabled) return
  emit('toggle')
}
</script>

<template>
  <button
    type="button"
    class="favtoggle"
    :class="{
      'favtoggle--on': on,
      'favtoggle--busy': disabled,
      'favtoggle--compact': compact,
    }"
    :disabled="disabled"
    :aria-pressed="on"
    :aria-label="on ? '取消只看收藏' : '只看收藏的菜品'"
    @click="onClick"
  >
    <!--
      星形跟状态走：关闭时空心 ☆、打开时实心 ★。
      空心星本身就在说「这里还没生效」，比只改颜色更直接；
      菜谱页原先一直画实心 ★ 再靠颜色区分，关着的时候看着像已经选中了。
    -->
    <span class="favtoggle__star" aria-hidden="true">{{ on ? '★' : '☆' }}</span>
    <span class="favtoggle__label">只看收藏</span>
    <span class="favtoggle__num">{{ count }}</span>
  </button>
</template>

<style scoped>
/*
 * 形制沿用菜谱页原来那套（30px 高、15px 圆角、1px 粉描边）。
 * 没有另起一套尺寸 —— 两处并排出现在同一屏里的可能性不大，
 * 但「同一个开关在不同页面高矮不同」本身就是一种要解释的差异。
 */
.favtoggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 15px;
  border: 1px solid rgba(201, 62, 96, 0.22);
  background: var(--card);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background 0.15s ease,
    border-color 0.15s ease;
}

.favtoggle__star {
  font-size: 13px;
  line-height: 1;
  /*
   * 未激活时用 #d0607c（白底 3.72:1），不用 rgba(201,62,96,.32)（1.60:1）。
   * 这颗星是「只看收藏」这个开关的唯一图标提示，装饰性图标也应达到 3:1，
   * 淡到几乎看不见等于没有。
   */
  color: #d0607c;
  transition: color 0.15s ease;
}

.favtoggle__num {
  font-size: 11px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--fill);
  color: var(--muted);
  line-height: 15px;
}

.favtoggle--on {
  border-color: transparent;
  background: var(--accent-fill);
  color: var(--accent-ink);
  box-shadow: 0 4px 12px rgba(163, 44, 72, 0.16);
}

.favtoggle--on .favtoggle__star {
  color: var(--accent-ink);
}

.favtoggle--on .favtoggle__num {
  background: rgba(255, 255, 255, 0.26);
  color: #fff;
}

/*
 * 禁用态（转盘旋转中）。
 *
 * 不用 `opacity: 0.4` 一刀切：那样数字徽标和星一起变灰，
 * 看起来像「收藏没了」。这里只做轻微降透明 + 去掉阴影，
 * 让它是「暂时按不动」而不是「这个控件坏了」。
 */
.favtoggle--busy,
.favtoggle--busy:hover {
  opacity: 0.55;
  cursor: not-allowed;
  box-shadow: none;
  transform: none;
}

/*
 * 紧凑版：菜谱页的筛选条右侧空间有限。
 * 只压内边距，不改字号和高度 —— 高度变了就和左边的筛选按钮不在一条线上。
 */
.favtoggle--compact {
  padding: 0 9px;
  gap: 4px;
}

@media (prefers-reduced-motion: reduce) {
  .favtoggle,
  .favtoggle__star {
    transition: none;
  }
}
</style>
