<script setup lang="ts">
/*
 * 一行「图标 + 标签 + 提示 + 箭头」，可点也可只读。
 *
 * 为什么要有这个组件：「我的」页的 `.menu__*` 和「设置」页的 `.row*` 是
 * 同一套东西的两份实现 —— 连 `min-height: 52px`、`gap: 10px`、
 * `+ ` 兄弟之间的 1px 分隔线都逐字一样，只有类名前缀不同。
 * 用户的原话是「功能或者ui是一样的，尽量使用一套逻辑代码完成」。
 *
 * 两页的差别只有一处：设置页有「本地数据」这种纯展示、不可点的行。
 * 用 `to` 有没有传来区分，而不是再写一个组件。
 *
 * 用 `<component :is>` 而不是「总是 router-link、不可点时给个空 to」：
 * 后者会渲染出 `<a href="#">`，可点、可聚焦、还能被键盘 tab 到，
 * 但点了什么都不发生 —— 无障碍上这叫假链接，比不可点更糟。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 跳转目标。不传 = 这一行只读（渲染成 div）。 */
    to?: string
    /** 左边的图标（emoji 或字符）。 */
    icon: string
    label: string
    /** 右侧的说明文字。 */
    hint?: string
    /**
     * 是否显示末尾的 › 箭头。
     *
     * 不设默认值（保留 `undefined`）：默认行为是「跟着可点性走」——
     * 有 `to` 就有箭头、只读行就没有。如果在这里写 `arrow: true`，
     * 只读行也会带一个指向不了任何地方的箭头。
     */
    arrow?: boolean
  }>(),
  { to: '', hint: '' },
)

/**
 * 有 `to` 才渲染成链接；否则是纯展示的 div。
 */
const tag = computed(() => (props.to ? 'router-link' : 'div'))

/**
 * 箭头默认跟着可点性走，也允许显式 `:arrow="false"` 关掉。
 *
 * 注意不能写 `props.arrow ?? ...`：Vue 会把 `Boolean` 类型的 prop
 * 在**不传时**转成 `false`（布尔转换是 Vue 的默认行为），
 * 于是 `?? ` 永远拿不到 `undefined`，默认值就成了「永不显示箭头」。
 * 这里改用 `!== false`：只有明确传了 false 才关掉。
 */
const showArrow = computed(() => (props.arrow === false ? false : Boolean(props.to) || props.arrow === true))
</script>

<template>
  <component :is="tag" :to="to || undefined" class="listrow">
    <span class="listrow__icon" aria-hidden="true">{{ icon }}</span>
    <span class="listrow__label">{{ label }}</span>
    <span v-if="hint" class="listrow__hint">{{ hint }}</span>
    <span v-if="showArrow" class="listrow__arrow" aria-hidden="true">›</span>
    <!-- 右侧可放开关之类的控件；放了就不该再有箭头 -->
    <slot />
  </component>
</template>

<style scoped>
.listrow {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 8px 0;
  text-align: left;
  /*
   * 渲染成 router-link（`<a>`）时要保证颜色不被链接默认样式改掉，
   * 否则同一行在「可点」和「只读」两种状态下会呈现两种字色。
   */
  color: inherit;
  text-decoration: none;
}

/*
 * 分隔线画在行与行之间，而不是每行都带一个 border-bottom。
 * 后者会让最后一行也拖着一条线，和卡片底边叠成双线。
 */
.listrow + .listrow {
  border-top: 1px solid var(--border);
}

.listrow__icon {
  width: 26px;
  font-size: 18px;
  text-align: center;
  flex-shrink: 0;
}

.listrow__label {
  font-size: 15px;
  font-weight: 600;
  flex-shrink: 0;
}

/*
 * 提示文字吃掉剩下所有宽度并右对齐。
 *
 * 用 `margin-left: auto` 而不是给 label 加 `flex: 1`：这样 hint 缺失的行
 * （比如将来某个只读行只有图标和标签）不会在中间留一条空白。
 *
 * 允许换行（不设 `nowrap`）：这一栏可能很长，实测「888 道菜（其中 0 道已收藏）」
 * 在 390px 下勉强一行放下，菜谱再多几百道就会超出。原实现在这里就是换行的，
 * 统一时不该顺手收紧成截断 —— 数据量是会长大的。
 */
.listrow__hint {
  font-size: 12px;
  color: var(--muted);
  margin-left: auto;
  text-align: right;
}

/* 箭头颜色比正文浅一档：它是「这里能进去」的提示，不是内容 */
.listrow__arrow {
  font-size: 20px;
  line-height: 1;
  color: #d9c3c9;
  flex-shrink: 0;
}
</style>
