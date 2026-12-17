<script setup lang="ts">
/*
 * 搜索框：圆角卡片里一个 🔍 + 一个原生 search input。
 *
 * 为什么要有这个组件：食材页和菜谱页各写了一份，**逐字相同** ——
 * 同样的 `<div class="search">`、同样的 14px 圆角、
 * 同样的 `rgba(249,185,200,0.45)` 描边、同样的 12px 纵向内边距。
 * 连 16 行 CSS 都是复制过去的。用户的原话是
 * 「功能或者ui是一样的，尽量使用一套逻辑代码完成」。
 *
 * 两页真正的差别只有 placeholder 和绑定的变量，所以这两个走 props / v-model。
 */
const model = defineModel<string>({ required: true })

withDefaults(
  defineProps<{
    /** 输入框里的灰字提示。 */
    placeholder: string
    /** 无障碍标签。视觉上被 placeholder 替代，但读屏需要它。 */
    label?: string
  }>(),
  { label: '搜索' },
)
</script>

<template>
  <div class="search">
    <span class="search__icon" aria-hidden="true">🔍</span>
    <input
      v-model="model"
      class="search__input"
      type="search"
      :placeholder="placeholder"
      :aria-label="label"
    />
  </div>
</template>

<style scoped>
/*
 * 圆角 14px 而不是卡片常用的 --radius（16px）：输入框紧贴页头，
 * 圆角太大会显得比下面的卡片还「软」，读起来不像可输入的地方。
 */
.search {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.45);
  border-radius: 14px;
  padding: 0 14px;
  box-shadow: var(--shadow);
}

.search__icon {
  font-size: 14px;
  /*
   * 原实现没有这两行，加上是因为：输入内容很长时（用户会把一整句菜名
   * 贴进去搜），flex 会先压缩图标，把它挤成一条竖线。`flex-shrink: 0`
   * 保住图标，`min-width: 0` 让输入框自己缩、自己滚 —— 两者配合后
   * 长内容不再顶破卡片。行为上和原来一致，只是不再变形。
   */
  flex-shrink: 0;
}

/*
 * 这里**不设 font-size**，是有意为之。
 *
 * 全局 `style.css` 给 `input` 定的是 16px，且注释写明是为了避免
 * iOS Safari 在聚焦时整页放大（< 16px 会触发 zoom）。搜索框是这一页
 * 最常点的输入框，如果在这里写 14px 把它「改小一点好看」，
 * 用户在 iPhone 上一点就会看到整页被放大。
 */
.search__input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  padding: 12px 0;
  background: transparent;
}
</style>
