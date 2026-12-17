<script setup lang="ts">
/*
 * 「看做法 ›」这一类的入口链接。**全站只有这一种**。
 *
 * ## 为什么抽出来
 *
 * 这个「文字 + 右箭头」的形状在本项目里出现过四次，四次都是各写各的：
 *   - 买菜清单每行：`.plan__link`「看做法 ›」
 *   - 食材页推荐卡底：「查看完整做法 ›」
 *   - 我的页今日推荐：「看做法 ›」（原来是整条底栏）
 *   - 列表行（`ListRow`）：`.listrow__arrow` 只有一个「›」
 *
 * 四处都用**字符** `›`（U+203A）。这个字符在中文字体里会落到全角字形上：
 * 比旁边 12px 的正文大一圈、基线还偏下，和站点自己的 `ChevronIcon`
 * 并排放在一起就是两种粗细两种位置。用户原话是「看做法和查看完整做法的
 * 按钮或者是文字提示太丑了」。
 *
 * 现在箭头统一是画出来的 `ChevronIcon`（描边宽度、圆头、尺寸都由组件定），
 * 文字和箭头的间距也定在这里，不再靠各页面写 `&nbsp;` 或者半角空格凑。
 *
 * ## 为什么不是 `router-link` 写死在这里
 *
 * 因为有一处（买菜清单的取消按钮旁边）需要拦一下点击行为吗？不是 ——
 * 四处都是「跳到 `/recipes/:id`」，`to` 一律走 router-link。
 * 组件自己决定 tag，调用方只给 `to`，避免又出现「这个用 a、那个用 router-link」
 * 的分叉。
 */
import ChevronIcon from '@/components/ChevronIcon.vue'

withDefaults(
  defineProps<{
    /**
     * 跳转目标，站内路由路径（如 `/recipes/abc`）。
     *
     * 不传时渲染成 `<button>` —— 只有食材页会这样用：它手里的推荐项是
     * `CatalogEntry`（只有菜名、没有 id），要知道 id 得先去池里按名字查。
     * 那种「点击之后才知道去哪儿」的入口**不该**写成 `<a href>`：
     * 渲染出一个 href 是空的锚点，键盘能 tab 到、点了没反应或者乱跳，
     * 无障碍上叫假链接。所以「有确定目标」和「点了才解析目标」分成两种元素，
     * 而不是给 `to` 一个占位值糊过去。
     */
    to?: string
    /** 无障碍标签。不传就用可见文字，屏幕阅读器读「看做法」也说得通。 */
    label?: string
    /**
     * 深色底上用浅色。
     *
     * 深色卡（食材页「最佳匹配」/ 我的页今日推荐）上 `--primary-dark`
     * 是深莓红，压在 `#3a2f33` 上几乎看不见；换成糖莓粉 `#f9b9c8` 才够。
     * 这个分叉是必要的：同一个组件在两套底色上，字色必须跟着底色走。
     */
    light?: boolean
    /** 字号档位。`sm` 是卡片底部那种 12px，默认 13px。 */
    size?: 'sm' | 'md'
  }>(),
  { to: '', label: '', light: false, size: 'sm' },
)

defineEmits<{ go: [] }>()
</script>

<template>
  <router-link
    v-if="to"
    :to="to"
    class="golink"
    :class="{ 'golink--light': light, [`golink--${size}`]: true }"
    :aria-label="label || undefined"
  >
    <span class="golink__text"><slot>看做法</slot></span>
    <ChevronIcon class="golink__chev" dir="right" :size="size === 'md' ? 13 : 11" :weight="2.2" />
  </router-link>

  <!-- 没有确定目标：渲染成真按钮，由调用方在 click 里解析完再跳 -->
  <button
    v-else
    type="button"
    class="golink golink--btn"
    :class="{ 'golink--light': light, [`golink--${size}`]: true }"
    :aria-label="label || undefined"
    @click="$emit('go')"
  >
    <span class="golink__text"><slot>看做法</slot></span>
    <ChevronIcon class="golink__chev" dir="right" :size="size === 'md' ? 13 : 11" :weight="2.2" />
  </button>
</template>

<style scoped>
/*
 * inline-flex + baseline 对齐：这个链接经常和「主要食材：…」并排在同一行
 * （食材页那张卡的底行），用 baseline 才能让箭头跟着文字的基线走，
 * 而不是跟着行盒的底边 —— 后者在两边字号不同时会明显错位。
 */
.golink {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  color: var(--primary-dark);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  /* 点击态给一点反馈：链接在移动端没有 hover，只能靠 :active */
  border-radius: 6px;
  transition: opacity 0.15s ease;
}

.golink:active {
  opacity: 0.6;
}

/*
 * 渲染成 `<button>` 的那一版要和链接版**逐像素一样**。
 * 浏览器给 button 的默认样式（灰底、1px 边框、Arial、内边距）全都要抹掉，
 * 否则同一张卡上的入口换个宿主页面就变成一颗灰色小方块。
 */
.golink--btn {
  appearance: none;
  background: none;
  border: 0;
  padding: 0;
  margin: 0;
  font-family: inherit;
  cursor: pointer;
}

.golink__text {
  /* 文字和箭头之间靠 gap 控制，这里不许有前后空格 —— 有空格就多出半个字 */
  display: block;
  line-height: 1.4;
}

/*
 * 箭头比文字小一号、往下压半个像素：视觉重心落在文字的基线上，
 * 而不是悬在字顶上。数值是照着「主要食材：」12px 那一行调出来的。
 */
.golink__chev {
  margin-top: 0.5px;
  opacity: 0.9;
}

.golink--sm {
  font-size: 12px;
}

.golink--md {
  font-size: 13px;
}

/* 深色卡上的浅色版本：糖莓粉，和 `.dishcard--featured` 的强调色同一支 */
.golink--light {
  color: #f9b9c8;
}
</style>
