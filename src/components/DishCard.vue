<script setup lang="ts">
import { computed } from 'vue'
import { candyClass, candyTone } from '@/utils/common'

/**
 * 菜品卡片。**全站只有这一套**。
 *
 * 以前有三份各写各的：菜谱页的 `.recipe`、食材页推荐里的 `.recipe`、
 * 转盘结果的 `.result__head`。三处的图标底托算法不同、标签顺序不同
 * （有的 口味→餐段、有的 口味→分类→餐段、有的 口味→分类），
 * 同一道「宫保鸡丁」在三个页面长得不一样，改一处也带不动另外两处。
 *
 * 现在收成一个组件：图标、菜名、徽标、标签行、食材行。
 * 页面之间只差三个开关 —— 深色（最佳匹配）、是否显示食材行、右上角动作插槽。
 *
 * ## 标签顺序固定为 分类 → 口味 → 餐段
 *
 * 用户提的顺序。道理也顺：先看「这是什么菜」（家常菜 / 汤羹），
 * 再看「什么味道」，最后才是「什么时候吃」。分类用中性灰底，
 * 口味用马卡龙色，餐段用主题粉 —— 三行信息的份量依次递减，不会互相抢。
 *
 * 分类最多显示 3 个：绝大多数菜只挂 1～2 个，但全挂上去在三分类的菜上
 * 会挤到第二行，把卡片撑高。
 */
const props = withDefaults(
  defineProps<{
    name: string
    flavorTags?: string[]
    categoryTags?: string[]
    mealLabels?: string[]
    ingredients?: string[]
    /** 图标文字（emoji）。不传就按菜名取 */
    icon?: string
    /** 深色「最佳匹配」配色 */
    featured?: boolean
    /** 只借用深色配色，不画自己的背景（宿主卡片已经是深色时用） */
    flat?: boolean
    /** 菜名右侧的小徽标，比如「最佳匹配」 */
    badge?: string
  }>(),
  {
    flavorTags: () => [],
    categoryTags: () => [],
    mealLabels: () => [],
    ingredients: () => [],
    icon: '',
    featured: false,
    flat: false,
    badge: '',
  },
)

/** 分类标签最多三个，再多就把卡片撑高一行 */
const shownCategories = computed(() => props.categoryTags.slice(0, 3))

/** 图标底托取口味第一个字的色；没有口味就取菜名，保证永远有色 */
const tone = computed(() => candyTone(props.flavorTags[0] || props.name))
</script>

<template>
  <!--
    `.card` 由宿主页面通过 class 传进来（列表项要 margin-bottom，弹窗里不要），
    组件本身不写死卡片外观 —— 但深色模式必须自带背景，
    否则「最佳匹配」四个字找不到对应的底色。
  -->
  <article class="dishcard" :class="{ 'dishcard--featured': featured, 'dishcard--flat': flat }">
    <div class="dishcard__head">
      <span class="dishcard__emoji" :class="`dishcard__emoji--${tone}`">{{ icon }}</span>

      <div class="dishcard__main">
        <div class="dishcard__name-row">
          <h2 class="dishcard__name">{{ name }}</h2>
          <span v-if="badge" class="dishcard__badge">{{ badge }}</span>
        </div>

        <div v-if="shownCategories.length || flavorTags.length || mealLabels.length" class="dishcard__tags">
          <span v-for="c in shownCategories" :key="`c-${c}`" class="tag">{{ c }}</span>
          <span v-for="f in flavorTags" :key="`f-${f}`" class="tag" :class="candyClass(f)">{{ f }}</span>
          <span v-for="m in mealLabels" :key="`m-${m}`" class="tag tag--primary">{{ m }}</span>
        </div>
      </div>

      <!-- 右上角动作位（启用开关 + 收藏星）。转盘弹窗把它放在底部按钮行里，就不传这个插槽。 -->
      <div v-if="$slots.action" class="dishcard__actions">
        <slot name="action" />
      </div>
    </div>

    <p v-if="ingredients.length" class="dishcard__meta">{{ ingredients.join('、') }}</p>

    <!-- 卡片正文（步骤、说明、自定义内容） -->
    <slot />
  </article>
</template>

<style scoped>
/*
 * 卡片外观自带，不依赖宿主的 `.card`。
 *
 * 依赖 `.card` 的话，哪个页面忘了加这个 class 就会掉成一张没有底色的白纸；
 * 而转盘弹窗里的卡片本身就是深色的，再套一层 `.card` 又要靠 `--flat` 抵消。
 * 自己带一份，`--flat` 只负责摘掉外壳。
 */
.dishcard {
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.35);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
  padding: 14px;
}

/* 深色「最佳匹配」：整页唯一一块深色，比再叠一层彩色更抓眼 */
.dishcard--featured {
  background: linear-gradient(140deg, #3a2f33 0%, #4a3a3f 100%);
  border-color: transparent;
  color: #fff;
}

.dishcard--flat {
  background: none;
  border: none;
  box-shadow: none;
  padding: 0;
}

/*
 * 右上角动作位。默认只有一个收藏星，菜谱页现在多一个启用开关，排在它左边。
 * 用 flex 而不是各页面自己写 margin —— 两个控件的高度不同（24 / 34），
 * 靠 align-items:center 才能让它们的中线对齐。
 */
.dishcard__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.dishcard__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

/*
 * 图标底托：每个图标垫一块跟口味同色的糖果底。
 * 光秃秃一个 emoji 挂在左边，整列卡片的左边缘是一条灰白，扫起来没有节奏；
 * 加底托之后一列颜色跳着下来，能一眼定位。
 */
.dishcard__emoji {
  flex-shrink: 0;
  width: 42px;
  height: 42px;
  display: grid;
  place-items: center;
  border-radius: 13px;
  font-size: 23px;
  line-height: 1;
  background: var(--candy-berry);
}

.dishcard__emoji--peach {
  background: var(--candy-peach);
}

.dishcard__emoji--lemon {
  background: var(--candy-lemon);
}

.dishcard__emoji--mint {
  background: var(--candy-mint);
}

.dishcard__emoji--sky {
  background: var(--candy-sky);
}

.dishcard__emoji--taro {
  background: var(--candy-taro);
}

.dishcard__main {
  flex: 1;
  min-width: 0;
}

.dishcard__name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.dishcard__name {
  font-size: 16px;
  font-weight: 700;
}

.dishcard__badge {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary-dark);
  font-weight: 700;
  flex-shrink: 0;
}

.dishcard__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.dishcard__meta {
  font-size: 12px;
  color: var(--muted);
  margin-top: 8px;
  line-height: 1.6;
}

/* 深色卡上的标签：白底半透明，保留糖果色的区分度又不刺眼 */
.dishcard--featured .tag {
  background: rgba(255, 255, 255, 0.16);
  color: #ffe3ea;
}

.dishcard--featured .dishcard__meta {
  color: #ecd9dd;
}

.dishcard--featured .dishcard__badge {
  background: var(--candy-berry);
  color: var(--candy-berry-ink);
}
</style>
