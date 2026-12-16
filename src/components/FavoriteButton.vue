<script setup lang="ts">
import FavoriteStar from '@/components/FavoriteStar.vue'

/**
 * 收藏星按钮。全站只有这一个圆按钮。
 *
 * ## 为什么再拆一层
 *
 * `DishActions`（启用开关 + 收藏星）收掉了卡片上的动作区，
 * 但食材页推荐卡的收藏是**另一种数据**：那里渲染的是 catalog 条目，
 * 还没跟池里的 Dish 对上，收藏前要先异步 `byName` 查一次。
 * 所以它用不了 `DishActions`，却又需要一模一样的这颗星 ——
 * 之前那版就在这里又手写了一遍 `<button class="favbtn">` + `<FavoriteStar>`。
 *
 * 用户的要求是「所有功能做成组件复用最好，不要一个页面一个逻辑」。
 * 视觉和交互（尺寸、深色卡配色、禁用态、aria）属于「一样的东西」，
 * 收进这个组件；**点下去之后干什么**属于「不一样的东西」，留在页面。
 *
 * ## 深色卡
 *
 * 「最佳匹配」那张卡是深底，星按钮必须换成半透明白底 + 浅色描边，
 * 否则深灰底上一圈深灰边，看不出是个按钮。`flat` 就管这个。
 */
withDefaults(
  defineProps<{
    /** 已收藏 */
    on: boolean
    /** 深色卡（最佳匹配 / 转盘结果） */
    flat?: boolean
    /** 正在保存，暂时不可点 */
    disabled?: boolean
    /** 无障碍标签；不传按 on 自动给 */
    label?: string
    /** 星尺寸 */
    size?: number
  }>(),
  { flat: false, disabled: false, label: '', size: 18 },
)

defineEmits<{ click: [] }>()
</script>

<template>
  <button
    type="button"
    class="favbtn fav"
    :class="{ 'favbtn--on': on, 'fav--flat': flat }"
    :disabled="disabled"
    :aria-label="label || (on ? '已收藏' : '收藏')"
    :aria-pressed="on"
    @click.stop="$emit('click')"
  >
    <FavoriteStar :on="on" :size="size" />
  </button>
</template>

<style scoped>
/* 深色卡上的收藏星：半透明白底 + 浅边。深底不能用 --muted（在 #3a2f33 上只有 2.6:1）。 */
.fav--flat {
  border-color: rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.14);
  color: var(--candy-peach);
}

.fav--flat.favbtn--on {
  border-color: transparent;
  background: linear-gradient(135deg, #ff9db4, var(--primary));
  color: #fff;
}
</style>
