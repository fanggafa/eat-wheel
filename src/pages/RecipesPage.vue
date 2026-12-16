<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { CATEGORY_TAGS, FLAVOR_TAGS } from '@/types'
import { candyClass, candyTone } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const keyword = ref('')
const flavor = ref('')
const category = ref('')
const onlyFavorite = ref(false)

/**
 * 筛选行的展开状态。
 *
 * 手机上 12 个口味 chip 横着排一定超出屏幕。早先是整行 `overflow-x: auto`，
 * 超出部分只能靠横向滑动去够 —— 用户不知道右边还有东西，等于筛选项消失。
 * 现在默认只露「常用」的几个，剩下的收进一行可换行的「展开」区。
 */
const flavorExpanded = ref(false)
const categoryExpanded = ref(false)

/**
 * 「常用」取多少：按真实频次取前面几个，并且要保证「更多」挤得进同一行。
 *
 * 这些数字不是拍脑袋定的 —— 口味前 4 种（香/咸香/清淡/鲜）覆盖了
 * 518 道菜里的 700 多次命中，分类前 3 种（家常菜/快手菜/减脂餐）覆盖了 560 次。
 *
 * 上限是版面算出来的：390px 宽下每行可用约 326px，
 * 「不限 + 5 个口味」正好 330px，把「更多 7 ▾」顶到第二行孤零零一个；
 * 取 4 个口味（230px）才轮到「更多」跟在同一行末尾。
 * 分类同理取 3 个。改这两个数之前先量一遍宽度。
 */
const FLAVOR_COMMON = 4
const CATEGORY_COMMON = 3

const flavorCommon: readonly string[] = FLAVOR_TAGS.slice(0, FLAVOR_COMMON)
const flavorRest: readonly string[] = FLAVOR_TAGS.slice(FLAVOR_COMMON)
const categoryCommon: readonly string[] = CATEGORY_TAGS.slice(0, CATEGORY_COMMON)
const categoryRest: readonly string[] = CATEGORY_TAGS.slice(CATEGORY_COMMON)

/**
 * 菜谱页列出的是「全部菜品」，与候选池同一份数据。
 *
 * 早先这里读独立的 recipes 表，内置的 224 道菜不在其中，
 * 于是候选池有菜、菜谱页却空空如也。现在一道菜一行，做法是它的字段。
 *
 * 不按「有没有做法」过滤：新加的菜可能还没写做法，
 * 但它确实是池里的菜，藏起来只会让用户以为「加了却没生效」。
 */
const source = computed(() => (onlyFavorite.value ? dishStore.favorites : dishStore.dishes))

/**
 * 筛选项直接来自标签常量，不从当前数据里现算。
 *
 * 之前是扫 source 里出现过的 tag 再生成 chip，于是只看收藏（几道菜）时
 * 选项就只剩两三个，用户看到的就是「筛选项显示不全」。常量是全集，
 * 选中后没有结果由列表给出空态，不会让选项消失。
 *
 * 食材筛选去掉了：候选池已经有独立的食材页（按大类→小分类→食材三级走），
 * 菜谱页再放一行「水果/水产/肉禽」这种粗分桶，点下去筛选条件反而更含糊。
 */

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return source.value.filter((d) => {
    if (kw) {
      const hitName = d.name.toLowerCase().includes(kw)
      const hitIng = d.ingredientTags.some((i) => i.toLowerCase().includes(kw))
      if (!hitName && !hitIng) return false
    }
    if (flavor.value && !d.flavorTags.includes(flavor.value)) return false
    if (category.value && !d.categoryTags.includes(category.value)) return false
    return true
  })
})

const hasFilter = computed(() => Boolean(keyword.value.trim() || flavor.value || category.value))
const hasAnyRecipe = computed(() => dishStore.dishes.length > 0)
const favoriteCount = computed(() => dishStore.favorites.length)

async function toggleFavorite(id: string): Promise<void> {
  const now = await dishStore.toggleFavorite(id)
  ui.showToast(now ? '已收藏' : '已取消收藏')
}

function clearFilters(): void {
  keyword.value = ''
  flavor.value = ''
  category.value = ''
}

onMounted(() => {
  void dishStore.load()
})
</script>

<template>
  <div class="page">
    <header class="page-head">
      <div>
        <h1 class="page-head__title">我的菜谱</h1>
        <p class="page-head__sub">收藏的做法，随时翻出来照着做</p>
      </div>
    </header>

    <div class="search">
      <span class="search__icon">🔍</span>
      <input v-model="keyword" class="search__input" type="search" placeholder="搜索菜名或食材" />
    </div>

    <div v-if="hasAnyRecipe" class="filters">
      <!--
        只看收藏改成一枚「开关胶囊」，紧贴结果条。

        早先它和「最近添加」「按菜名」挤在同一行排序按钮里，三个并排分不清
        谁是过滤谁是排序；那两个排序后来都删了（添加菜品的入口没了，
        createdAt 全都一样，「最近添加」永远等于原顺序），只剩它一个，
        再用「排序按钮组」的样式就名不副实了。
      -->
      <div class="resultbar">
        <span class="resultbar__count">
          共 <strong>{{ filtered.length }}</strong> 道
          <template v-if="onlyFavorite">收藏</template>
        </span>
        <button
          type="button"
          class="favtoggle"
          :class="{ 'favtoggle--on': onlyFavorite }"
          :aria-pressed="onlyFavorite"
          @click="onlyFavorite = !onlyFavorite"
        >
          <span class="favtoggle__star" aria-hidden="true">★</span>
          只看收藏
          <span class="favtoggle__num">{{ favoriteCount }}</span>
        </button>
      </div>

      <div class="filters__row">
        <span class="filters__label">口味</span>
        <div class="filters__body">
          <div class="filters__chips">
            <button
              type="button"
              class="chip chip--reset"
              :class="{ 'chip--active': !flavor }"
              @click="flavor = ''"
            >
              不限
            </button>
            <button
              v-for="f in flavorCommon"
              :key="f"
              type="button"
              class="chip"
              :class="[candyClass(f), { 'chip--active': flavor === f }]"
              :aria-pressed="flavor === f"
              @click="flavor = flavor === f ? '' : f"
            >
              {{ f }}
            </button>
            <button
              v-if="flavorRest.length"
              type="button"
              class="chip chip--more"
              :class="{ 'chip--open': flavorExpanded || flavorRest.includes(flavor) }"
              :aria-expanded="flavorExpanded"
              @click="flavorExpanded = !flavorExpanded"
            >
              {{ flavorExpanded ? '收起' : `更多 ${flavorRest.length}` }}
              <span class="chip__arrow" :class="{ 'chip__arrow--up': flavorExpanded }">▾</span>
            </button>
          </div>
          <div v-if="flavorExpanded" class="filters__chips filters__chips--rest">
            <button
              v-for="f in flavorRest"
              :key="f"
              type="button"
              class="chip"
              :class="[candyClass(f), { 'chip--active': flavor === f }]"
              :aria-pressed="flavor === f"
              @click="flavor = flavor === f ? '' : f"
            >
              {{ f }}
            </button>
          </div>
        </div>
      </div>

      <div class="filters__row">
        <span class="filters__label">分类</span>
        <div class="filters__body">
          <div class="filters__chips">
            <button
              type="button"
              class="chip chip--reset"
              :class="{ 'chip--active': !category }"
              @click="category = ''"
            >
              不限
            </button>
            <button
              v-for="c in categoryCommon"
              :key="c"
              type="button"
              class="chip"
              :class="{ 'chip--active': category === c }"
              :aria-pressed="category === c"
              @click="category = category === c ? '' : c"
            >
              {{ c }}
            </button>
            <button
              v-if="categoryRest.length"
              type="button"
              class="chip chip--more"
              :class="{ 'chip--open': categoryExpanded || categoryRest.includes(category) }"
              :aria-expanded="categoryExpanded"
              @click="categoryExpanded = !categoryExpanded"
            >
              {{ categoryExpanded ? '收起' : `更多 ${categoryRest.length}` }}
              <span class="chip__arrow" :class="{ 'chip__arrow--up': categoryExpanded }">▾</span>
            </button>
          </div>
          <div v-if="categoryExpanded" class="filters__chips filters__chips--rest">
            <button
              v-for="c in categoryRest"
              :key="c"
              type="button"
              class="chip"
              :class="{ 'chip--active': category === c }"
              :aria-pressed="category === c"
              @click="category = category === c ? '' : c"
            >
              {{ c }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="!hasAnyRecipe" class="card empty">
      <div class="empty__icon">📖</div>
      <p>还没有菜谱</p>
      <p class="small">在「食材」里挑几样食材，就能把喜欢的做法收进来</p>
      <router-link to="/ingredients" class="btn btn--soft btn--sm" style="margin-top: 14px">
        去挑食材
      </router-link>
    </div>

    <div v-else-if="!filtered.length" class="card empty">
      <div class="empty__icon">🔍</div>
      <p>{{ onlyFavorite ? '还没有收藏的菜' : '筛选无结果' }}</p>
      <p class="small">{{ onlyFavorite ? '点卡片右上角的星星就能收藏' : '换个关键词或清空筛选再试试' }}</p>
      <button
        v-if="hasFilter"
        type="button"
        class="btn btn--soft btn--sm"
        style="margin-top: 14px"
        @click="clearFilters"
      >
        清空筛选
      </button>
    </div>

    <ul v-else class="list">
      <li
        v-for="recipe in filtered"
        :key="recipe.id"
        class="recipe card"
        @click="router.push(`/recipes/${recipe.id}`)"
      >
        <div class="recipe__head">
          <span class="recipe__emoji" :class="`recipe__emoji--${candyTone(recipe.name)}`">
            {{ dishIcon(recipe.name, recipe.ingredientTags) }}
          </span>
          <div class="recipe__main">
            <h2 class="recipe__name">{{ recipe.name }}</h2>
            <div class="recipe__tags">
              <span v-for="t in recipe.flavorTags" :key="t" class="tag" :class="candyClass(t)">{{ t }}</span>
              <span v-for="m in recipe.mealTimes" :key="m" class="tag tag--primary">
                {{ m === 'breakfast' ? '早餐' : m === 'lunch' ? '午餐' : m === 'dinner' ? '晚餐' : '加餐' }}
              </span>
            </div>
          </div>
          <button
            type="button"
            class="recipe__fav"
            :class="{ 'recipe__fav--on': recipe.isFavorite }"
            :aria-label="recipe.isFavorite ? '取消收藏' : '收藏'"
            @click.stop="toggleFavorite(recipe.id)"
          >
            <span aria-hidden="true">★</span>
          </button>
        </div>
        <p v-if="recipe.ingredientTags.length" class="recipe__ings">
          {{ recipe.ingredientTags.join('、') }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 2px 14px;
}

.page-head__title {
  font-size: 22px;
  font-weight: 800;
}

.page-head__sub {
  font-size: 13px;
  color: var(--muted);
  margin-top: 2px;
}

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
}

.search__input {
  flex: 1;
  border: none;
  outline: none;
  padding: 12px 0;
  background: transparent;
}

.filters {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/*
 * 结果条：左边「共 N 道」，右边「只看收藏」开关。
 *
 * 只有这一行是过滤/计数，下面两行是筛选，视觉上分开一层，
 * 免得又变成早先那种「三个按钮并排、分不清谁是谁」。
 */
.resultbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.resultbar__count {
  font-size: 12px;
  color: var(--muted);
}

.resultbar__count strong {
  font-size: 14px;
  color: var(--primary);
  font-weight: 800;
}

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
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.favtoggle__star {
  font-size: 13px;
  line-height: 1;
  color: rgba(201, 62, 96, 0.32);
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
  background: linear-gradient(135deg, #ff8fab, #e8547c);
  color: #fff;
  box-shadow: 0 4px 12px rgba(232, 84, 124, 0.32);
}

.favtoggle--on .favtoggle__star {
  color: #fff;
}

.favtoggle--on .favtoggle__num {
  background: rgba(255, 255, 255, 0.26);
  color: #fff;
}

.filters__row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.filters__label {
  font-size: 12px;
  color: var(--muted);
  flex-shrink: 0;
  width: 24px;
  line-height: 28px;
}

.filters__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/*
 * 常用 chip 一行排开，超出就换行 —— 不再横向滚动。
 * 换行而不是横向滚动，是为了让「还有更多」这件事一直可见：
 * 滚出屏幕的选项用户根本不知道存在，而换行会把它们摆到眼皮底下。
 */
.filters__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.filters__chips--rest {
  padding-top: 2px;
  animation: chips-in 0.16s ease;
}

@keyframes chips-in {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
}

.filters__chips .chip {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

/* 不限：中性色，避免和右边的彩色口味标签抢注意力 */
.chip--reset {
  background: var(--fill);
  color: var(--muted);
}

.chip--reset.chip--active {
  background: var(--primary-soft);
  color: var(--primary-dark);
}

.chip--more {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  border-style: dashed;
  border-color: rgba(201, 62, 96, 0.35);
  background: transparent;
  color: var(--primary);
  font-weight: 600;
}

.chip--open {
  border-style: solid;
  background: var(--primary-soft);
}

.chip__arrow {
  font-size: 10px;
  line-height: 1;
  transition: transform 0.16s ease;
}

.chip__arrow--up {
  transform: rotate(180deg);
}

.list {
  margin-top: 14px;
}

.recipe {
  margin-bottom: 12px;
  padding: 14px;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.15s ease;
}

.recipe:active {
  transform: scale(0.99);
  box-shadow: var(--shadow-lift);
}

.recipe__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

/*
 * 图标底托：每个图标下面垫一块跟菜名同色的糖果底色。
 * 原来光秃秃一个 emoji 挂在左侧，整列卡片的左边缘是一条灰白，
 * 扫起来没有节奏；加底托之后一列颜色跳着下来，能一眼定位。
 */
.recipe__emoji {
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

.recipe__emoji--peach {
  background: var(--candy-peach);
}

.recipe__emoji--lemon {
  background: var(--candy-lemon);
}

.recipe__emoji--mint {
  background: var(--candy-mint);
}

.recipe__emoji--sky {
  background: var(--candy-sky);
}

.recipe__emoji--taro {
  background: var(--candy-taro);
}

/*
 * 收藏按钮。
 *
 * 早先是 19px 的 ☆ 空心细线，颜色只有 32% 透明度，一眼看过去像水印，
 * 用户反馈「线条太细了」。空心星这个字符本身就是细线，加粗也没用 ——
 * 所以两态都用实心 ★，靠颜色和底托区分：未收藏浅粉描边，收藏后实心渐变。
 */
.recipe__fav {
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  margin: -4px -4px 0 0;
  display: grid;
  place-items: center;
  border: 1px solid rgba(201, 62, 96, 0.22);
  background: rgba(255, 240, 244, 0.9);
  font-size: 17px;
  line-height: 1;
  color: rgba(201, 62, 96, 0.38);
  cursor: pointer;
  border-radius: 50%;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease,
    transform 0.12s ease;
}

.recipe__fav--on {
  border-color: transparent;
  background: linear-gradient(135deg, #ff8fab, #e8547c);
  color: #fff;
  text-shadow: 0 1px 2px rgba(160, 30, 60, 0.28);
}

.recipe__fav:active {
  transform: scale(0.88);
}

.recipe__main {
  flex: 1;
  min-width: 0;
}

.recipe__name {
  font-size: 16px;
  font-weight: 700;
}

.recipe__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.recipe__ings {
  font-size: 12px;
  color: var(--muted);
  margin-top: 8px;
  line-height: 1.6;
}
</style>
