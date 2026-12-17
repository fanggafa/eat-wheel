<script setup lang="ts">
import ChevronIcon from '@/components/ChevronIcon.vue'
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
    /** 站内跳转目标。不传 = 这一行只读（渲染成 div）。 */
    to?: string
    /**
     * 站外链接（GitHub 之类的完整 URL）。
     *
     * 不能用 `to` 顶替：`to` 走 router-link，而 vue-router 只认已经注册的
     * 路由，把 `https://github.com/...` 塞进去会被当成一个相对路径解析成
     * `#/https://github.com/...` —— 点击后原地不动，地址栏还变脏。
     * 站外必须是真的 `<a href>`，并且要 `rel="noopener"`：
     * 不写的话新开的页面能通过 `window.opener` 反向操作本页。
     */
    href?: string
    /** 左边的图标（emoji 或字符）。 */
    icon: string
    label: string
    /** 右侧的说明文字。 */
    hint?: string
    /**
     * 是否显示末尾的右箭头（`ChevronIcon`，不是字符）。
     *
     * 不设默认值（保留 `undefined`）：默认行为是「跟着可点性走」——
     * 有 `to` 就有箭头、只读行就没有。如果在这里写 `arrow: true`，
     * 只读行也会带一个指向不了任何地方的箭头。
     */
    arrow?: boolean
  }>(),
  { to: '', href: '', hint: '' },
)

/**
 * 有 `to` 走站内路由，有 `href` 走真链接，都没有就是纯展示的 div。
 *
 * 两个都传时以 `to` 为准（站内优先）；调用方不该这么写，但也没必要为
 * 一个不会出现的分支抛错。
 */
const tag = computed(() => (props.to ? 'router-link' : props.href ? 'a' : 'div'))

/**
 * 只把**这个场景该有的**属性绑上去，不用的一个都不传。
 *
 * ## 为什么不能三样属性全绑、用不上的给 undefined
 *
 * 那样写在 router-link 上是坏的，而且坏得很隐蔽：
 * `<router-link :to="..." href="undefined">` 里那个显式的 `href` 会作为
 * **透传属性**盖掉 RouterLink 自己算出来的 `href`，最终渲染出
 * `<a>` 而没有 href —— 鼠标点还能用（它绑了自己的 click 去调 router.push），
 * 但键盘 Enter、中键新窗口、右键「在新标签页打开」全部失效，
 * 而且这些失效在截图和点击测试里都看不出来。
 *
 * 所以按 tag 分开构造，router-link 只拿到 `to`，`<a>` 只拿到 href/target/rel。
 */
const linkAttrs = computed(() => {
  if (props.to) return { to: props.to }
  if (props.href) {
    /*
     * `rel="noopener noreferrer"` 不能省：不写 noopener 的话，
     * 新开的页面能通过 `window.opener` 反向操作本页（把本页跳走都行）。
     */
    return { href: props.href, target: '_blank', rel: 'noopener noreferrer' }
  }
  return {}
})

/** 只有站外链接才算「可点」，箭头默认跟着它走。 */
const isExternal = computed(() => !props.to && Boolean(props.href))

/**
 * 箭头默认跟着可点性走，也允许显式 `:arrow="false"` 关掉。
 *
 * 注意不能写 `props.arrow ?? ...`：Vue 会把 `Boolean` 类型的 prop
 * 在**不传时**转成 `false`（布尔转换是 Vue 的默认行为），
 * 于是 `?? ` 永远拿不到 `undefined`，默认值就成了「永不显示箭头」。
 * 这里改用 `!== false`：只有明确传了 false 才关掉。
 */
const showArrow = computed(() => {
  if (props.arrow === false) return false
  return Boolean(props.to) || isExternal.value || props.arrow === true
})
</script>

<template>
  <component :is="tag" v-bind="linkAttrs" class="listrow">
    <!--
      图标位默认是 emoji。留一个 #icon 插槽是因为 GitHub 标志没有对应的
      emoji（🐙 是章鱼、🐱 是猫，都不是那个 mark），只能画 SVG；
      而 SVG 塞进 `icon` 这个字符串 prop 里只会被当成文本原样输出。
    -->
    <span class="listrow__icon" aria-hidden="true">
      <slot name="icon">{{ icon }}</slot>
    </span>
    <span class="listrow__label">{{ label }}</span>
    <span v-if="hint" class="listrow__hint">{{ hint }}</span>
    <!--
      折叠箭头统一用画出来的 `ChevronIcon`。
      原来这里是一个字符 `›`（U+203A），它在中文字体里落到全角字形上 ——
      比旁边 15px 的标签自然要小，实际却更粗、基线更靠下，
      和买菜页 `plan__arrow` 那个 SVG 箭头并排看就是两种东西。
    -->
    <ChevronIcon
      v-if="showArrow"
      class="listrow__arrow"
      dir="right"
      :size="12"
      :weight="2"
    />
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
/*
 * 箭头浅一档：它是「这里能进」的暗示，不是内容。
 * 尺寸和描边由 ChevronIcon 定，这里只有颜色和一个下压的半像素
 * （字形箭头天生比 SVG 矮一截，不压下去看着是浮在行的中线上方）。
 */
.listrow__arrow {
  color: #d9c3c9;
  flex-shrink: 0;
  margin-top: 0.5px;
}
</style>
