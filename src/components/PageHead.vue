<script setup lang="ts">
import { computed } from 'vue'

/*
 * 页面头部：标题 + 一句副标题，可选图标 / 徽章 / 右侧操作。
 *
 * 为什么要有这个组件：四个 tab 页原本各写一套 ——
 *   转盘 `.hero__title` 24px + 渐变字 + logo + 版本徽章
 *   食材 `.page-head__title` 22px
 *   菜谱 `.page-head__title` 22px（从食材页复制的一份，样式重复了一遍）
 *   我的 `.hero__greeting` 21px，还带一块彩色底卡
 * 于是四个页面并排看，标题的字号、颜色、上下留白全不一样 ——
 * 用户的原话是「几个页面的都不统一啊」。四页里没有哪一处是**故意**不一样的，
 * 都是各自演化出来的，所以合到一个组件里，字号和间距只在这里定义一次。
 *
 * 统一后的规格（实测四页一致）：
 *   标题 22px / 800 / 行高 1.25
 *   副标题 13px / --muted / 距标题 2px
 *   整块 padding 6px 2px 14px（顶部留一点、底部留够，和下面第一张卡不粘）
 *
 * 不统一成 `TopBar` 那种居中 + 返回箭头的样式：那是**子页面**的导航条，
 * 有「从哪儿来的、能退回去」这层意思；这四个是 tab 页的根，没有上一级。
 * 两者职责不同，长得也不该一样。
 */

const props = withDefaults(
  defineProps<{
    /**
     * 主标题。
     *
     * 可选：想给标题单独加样式（比如转盘页的渐变字）的调用方会改用
     * `title` 插槽，这时不用再传这个 prop。两者都传时插槽优先。
     */
    title?: string
    /** 一句话说明这页能干什么。不传就只渲染标题。 */
    subtitle?: string
    /** 标题左边的图标（emoji 或路径）。转盘页用 app 图标，其余不传。 */
    icon?: string
    /** 标题右侧的小徽章，比如版本号。 */
    badge?: string
  }>(),
  { title: '', subtitle: '', icon: '', badge: '' },
)

/**
 * 图标地址要跟着构建的 `base` 走。
 *
 * 调用方传的是 `/icons/favicon.svg` —— 一个**以域名根为起点**的绝对路径，
 * 因为写的时候本地开发跑在根路径上（`http://127.0.0.1:5180/`），怎么看都对。
 *
 * 但线上挂在 GitHub Pages 的**子路径** `/what-to-eat/` 下，根绝对路径会解析成
 * `https://fanggafa.github.io/icons/favicon.svg` —— **少了 `/what-to-eat/`**，
 * 于是首页那张 app 图标 404，浏览器控制台一条红字。
 *
 * 这个错只有在**线上**才看得见：本地 `base` 是 `/`，同一份代码完全正常；
 * 而 e2e 跑在本地，也就一直没红。所以修在这里而不是改调用方 ——
 * 路径能不能用依赖构建配置，就该由读构建配置的这一层负责，
 * 否则每多一个传绝对路径的调用方就多一个坑。
 *
 * `BASE_URL` 在 `base: './'` 下是 `'./'`，拼出来 `./icons/favicon.svg`，
 * 相对**文档地址**解析（`/what-to-eat/`），带不带 hash 都对。
 * 已经带协议或相对前缀的地址（比如 emoji、外链）原样返回。
 */
const iconUrl = computed(() =>
  props.icon.startsWith('/')
    ? `${import.meta.env.BASE_URL}${props.icon.slice(1)}`
    : props.icon,
)
</script>

<template>
  <header class="page-head">
    <div class="page-head__main">
      <div class="page-head__row">
        <!--
          图标只给「需要一眼认出是哪个 app」的页面（转盘 = 首页）。
          四个 tab 全塞图标反而会变成装饰，一眼扫过去没有重点。
        -->
        <img v-if="icon" class="page-head__icon" :src="iconUrl" alt="" />
        <h1 class="page-head__title">
          <!--
            渐变字只给转盘页（首页），通过 `$slots.title` 交给调用方决定。
            品牌色的浓度应该只在第一屏出现，四个页面都渐变就等于没有强调。
          -->
          <slot name="title">{{ title }}</slot>
        </h1>
        <span v-if="badge" class="page-head__badge">{{ badge }}</span>
      </div>
      <p v-if="subtitle" class="page-head__sub">{{ subtitle }}</p>
    </div>
    <!-- 右侧操作（比如菜谱页的「只看收藏」） -->
    <div v-if="$slots.actions" class="page-head__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
/*
 * 和 TopBar 用的是同一套「浮动圆角卡片」的说法吗？不是。
 *
 * 这里刻意是**透明底**：标题属于页面内容的开始，不该看起来像一张卡
 * （下面紧跟着就是真卡片，两层卡片叠在一起会分不清哪个能点）。
 * TopBar 之所以有底色，是因为它要 sticky 在内容之上、需要和滚动内容分开。
 */
.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 2px 14px;
}

/*
 * 左半边：标题行 + 副标题，竖着排。
 *
 * `min-width: 0` 是必须的 —— flex 子项的默认最小宽度是内容宽度，
 * 标题一长（用户自建的菜名可以很长）就会把右侧操作挤出屏幕，
 * 而不是让标题自己出现省略号。
 */
.page-head__main {
  min-width: 0;
}

.page-head__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.page-head__icon {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  flex-shrink: 0;
  /* 图标自带粉色圆角底，加深一点点阴影才不会被浅色页面背景吃掉边缘 */
  box-shadow: 0 2px 8px rgba(201, 62, 96, 0.22);
}

.page-head__title {
  font-size: 22px;
  font-weight: 800;
  line-height: 1.25;
  min-width: 0;
  /*
   * 不换行、超出省略：折成两行会把下面的搜索框整体推下去，
   * 而标题本身并不需要完整显示（点进详情页能看到完整菜名）。
   */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/*
 * 版本徽章：跟着标题走，不飘到屏幕最右上角 —— 那是「操作按钮」的位置。
 * `align-self: flex-end` + 3px 下边距把它压到标题行的底部，
 * 读起来是标题的脚注。
 */
.page-head__badge {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--accent-ink);
  background: var(--fill);
  padding: 2px 7px;
  border-radius: 8px;
  align-self: flex-end;
  margin-bottom: 3px;
  font-variant-numeric: tabular-nums;
}

.page-head__sub {
  font-size: 13px;
  color: var(--muted);
  margin-top: 2px;
}

.page-head__actions {
  flex-shrink: 0;
}
</style>
