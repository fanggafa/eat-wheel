<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { INGREDIENT_GROUPS } from '@/db/knowledge'
import {
  type CatalogEntry,
  categoryList,
  flavorList,
  ingredientList,
  mealsOf,
} from '@/db/catalog'
import { useDishStore, useUiStore } from '@/stores'
import { candyClass, dishEmoji } from '@/utils/common'
import { CUISINES, DISH_TYPES, classifyRecipe, recommendByIngredients } from '@/utils/ai'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const search = ref('')
const selected = ref<string[]>([])
const cuisine = ref('不限')
const dishType = ref('不限')
const savingName = ref('')

const SCENARIOS = [
  { label: '冰箱里有鸡蛋和番茄', items: ['鸡蛋', '番茄'] },
  { label: '下班只想快点搞定', items: ['面条', '鸡肉'] },
  { label: '清淡一点养养胃', items: ['豆腐', '西兰花', '牛奶'] },
]

const groups = computed(() => {
  const kw = search.value.trim().toLowerCase()
  return INGREDIENT_GROUPS.map((group) => ({
    title: group.title,
    items: kw ? group.items.filter((item) => item.toLowerCase().includes(kw)) : group.items,
  })).filter((group) => group.items.length > 0)
})

// 左栏当前选中的分类。搜索结果变化时要跟着收敛，
// 否则会出现「左栏高亮的是水果，右栏却因为搜索只剩肉禽水产」的空面板。
const activeGroup = ref(INGREDIENT_GROUPS[0].title)

watch(
  groups,
  (next) => {
    if (!next.length) return
    if (!next.some((g) => g.title === activeGroup.value)) {
      activeGroup.value = next[0].title
    }
  },
  { immediate: true },
)

/** 某个分类里已选中的数量，用来在左栏角标提示（不点进去也知道那边挑过了） */
function pickedCount(items: string[]): number {
  return items.filter((item) => selected.value.includes(item)).length
}

const recommendations = computed<CatalogEntry[]>(() => {
  if (!selected.value.length) return []
  return recommendByIngredients(selected.value).filter((item) => {
    const { cuisine: c, dishType: d } = classifyRecipe(item.name)
    if (cuisine.value !== '不限' && c !== cuisine.value) return false
    if (dishType.value !== '不限' && d !== dishType.value) return false
    return true
  })
})

function toggleIngredient(name: string): void {
  const idx = selected.value.indexOf(name)
  if (idx >= 0) selected.value.splice(idx, 1)
  else selected.value.push(name)
}

function removeIngredient(name: string): void {
  selected.value = selected.value.filter((n) => n !== name)
}

function clearAll(): void {
  selected.value = []
}

function applyScenario(items: string[]): void {
  selected.value = [...items]
}

/**
 * 收藏这道推荐菜。
 *
 * 推荐菜来自 catalog，跟候选池里的是同一份数据 —— 所以「收藏」不是复制一条新记录，
 * 而是找到池里那条把 isFavorite 打开。这样候选池、菜谱页、我的页读到的是同一个状态，
 * 不会出现「食材页显示已收藏、菜谱页却是空的」。
 *
 * 万一池里还没有这道菜（新版 catalog 加了条但目前库里没灌到），就建一条，
 * 保证「推荐 → 收藏 → 转盘」这条链路不断。
 */
async function collect(entry: CatalogEntry): Promise<void> {
  if (savingName.value) return
  savingName.value = entry.name
  try {
    await dishStore.load()
    let dish = dishStore.byName(entry.name)
    if (!dish) {
      dish = await dishStore.create({
        name: entry.name,
        steps: entry.steps,
        videoUrl: '',
        mealTimes: mealsOf(entry),
        flavorTags: flavorList(entry),
        ingredientTags: ingredientList(entry),
        categoryTags: categoryList(entry),
      })
    }
    if (dish.isFavorite) {
      ui.showToast('已经收藏过了')
      return
    }
    await dishStore.toggleFavorite(dish.id)
    ui.showToast(`已收藏「${entry.name}」，候选池里也能转到了`)
  } catch {
    ui.showToast('收藏失败，请重试')
  } finally {
    savingName.value = ''
  }
}

/**
 * 看做法：跳这道菜自己的详情页，和候选池、转盘点进去是同一个页面。
 *
 * 正常情况下池里一定有这条（catalog 全量灌进去了），万一没有就现建一条 ——
 * 推荐卡片上明明写着做法，点进去却跳候选池，是说不通的。
 */
async function openRecipe(entry: CatalogEntry): Promise<void> {
  let dish = dishStore.byName(entry.name)
  if (!dish) {
    dish = await dishStore.create({
      name: entry.name,
      steps: entry.steps,
      videoUrl: '',
      mealTimes: mealsOf(entry),
      flavorTags: flavorList(entry),
      ingredientTags: ingredientList(entry),
      categoryTags: categoryList(entry),
    })
  }
  router.push(`/recipes/${dish.id}`)
}

/** 餐段码 'b/l' → '早餐 / 午餐' */
const MEAL_TEXT: Record<string, string> = { b: '早餐', l: '午餐', d: '晚餐' }
function mealText(meals: string): string {
  return meals
    .split('/')
    .map((c) => MEAL_TEXT[c])
    .filter(Boolean)
    .join(' / ')
}

/** 这道菜是否已收藏（读的就是候选池那条记录的 isFavorite） */
function isSaved(name: string): boolean {
  return dishStore.byName(name)?.isFavorite ?? false
}

onMounted(() => {
  void dishStore.load()
})
</script>

<template>
  <div class="page">
    <header class="page-head">
      <h1 class="page-head__title">食材选做法</h1>
      <p class="page-head__sub">挑出冰箱里有的，看看今天能做什么</p>
    </header>

    <div class="search">
      <span class="search__icon">🔍</span>
      <input v-model="search" class="search__input" type="search" placeholder="搜索食材，如 鸡蛋 / 番茄" />
    </div>

    <!--
      菜系 / 类型放到食材上面。
      原来它排在食材分组之后，而且只在勾了食材（selected.length）才出现：
      用户看到的先后顺序变成了「先挑食材，再发现还能按菜系筛」，
      但菜系/类型才是「今天想吃什么路子」的前提，应该先定。
      现在提到顶部并常显，选不选具体食材都能先收窄范围。
    -->
    <section class="filters">
      <div class="filters__row">
        <span class="filters__label">菜系</span>
        <div class="filters__scroll">
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': cuisine === '不限' }"
            @click="cuisine = '不限'"
          >
            不限
          </button>
          <button
            v-for="c in CUISINES"
            :key="c"
            type="button"
            class="chip"
            :class="{ 'chip--active': cuisine === c }"
            @click="cuisine = c"
          >
            {{ c }}
          </button>
        </div>
      </div>
      <div class="filters__row">
        <span class="filters__label">类型</span>
        <div class="filters__scroll">
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': dishType === '不限' }"
            @click="dishType = '不限'"
          >
            不限
          </button>
          <button
            v-for="d in DISH_TYPES"
            :key="d"
            type="button"
            class="chip"
            :class="{ 'chip--active': dishType === d }"
            @click="dishType = d"
          >
            {{ d }}
          </button>
        </div>
      </div>
    </section>

    <div v-if="selected.length" class="selected card">
      <div class="selected__head">
        <span class="small muted">已选 {{ selected.length }} 种</span>
        <button type="button" class="selected__clear" @click="clearAll">清空</button>
      </div>
      <div class="chips">
        <button
          v-for="item in selected"
          :key="item"
          type="button"
          class="chip chip--active"
          @click="removeIngredient(item)"
        >
          {{ item }} <span class="chip__x">✕</span>
        </button>
      </div>
    </div>

    <section v-if="!selected.length" class="scenarios">
      <h2 class="section-title">没想好？试试这些</h2>
      <div class="chips">
        <button
          v-for="s in SCENARIOS"
          :key="s.label"
          type="button"
          class="chip"
          @click="applyScenario(s.items)"
        >
          {{ s.label }}
        </button>
      </div>
    </section>

    <!--
      食材网格必须一直显示。
      早先用 v-if="!selected.length" 包起来，结果选中第一种食材后整块网格当场消失，
      手指下面的按钮跑了、也没法再点第二种 —— 而「挑出冰箱里有的」本来就是多选。
      现在网格留在原位不动（不产生 reflow 跳动），推荐结果排在它下面。

      布局改成「左侧分类竖排 + 右侧该分类选项」：
      原来五组标题全竖着铺开，三十个 chip 一路往下排，光是找到「水果」就要滑三屏。
      分成两栏之后左栏永远只有 5 个分类，右栏一次只显示一组（最多 8 个），
      一屏就能看全，不用滑。这也是图3 的做法。
    -->
    <section class="groups">
      <div v-if="groups.length" class="rail">
        <button
          v-for="group in groups"
          :key="group.title"
          type="button"
          class="rail__item"
          :class="{ 'rail__item--active': group.title === activeGroup }"
          @click="activeGroup = group.title"
        >
          {{ group.title }}
          <span v-if="pickedCount(group.items)" class="rail__dot">{{ pickedCount(group.items) }}</span>
        </button>
      </div>

      <div v-if="groups.length" class="pane">
        <div v-for="group in groups" v-show="group.title === activeGroup" :key="group.title" class="group">
          <div class="chips">
            <button
              v-for="item in group.items"
              :key="item"
              type="button"
              class="chip"
              :class="{ 'chip--active': selected.includes(item) }"
              :aria-pressed="selected.includes(item)"
              @click="toggleIngredient(item)"
            >
              {{ item }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="!groups.length" class="empty">
        <div class="empty__icon">🔍</div>
        <p>没找到这个食材，换个关键词试试</p>
      </div>
    </section>

    <template v-if="selected.length">
      <section class="results">
        <h2 class="section-title">
          推荐做法 <small>{{ recommendations.length }} 条</small>
        </h2>

        <div v-if="!recommendations.length" class="empty">
          <div class="empty__icon">🥲</div>
          <p>这个组合暂时没有合适的做法</p>
          <p class="small">可以少选一种食材，或放宽上面的菜系 / 类型筛选</p>
        </div>

        <article
          v-for="(recipe, index) in recommendations"
          :key="recipe.name"
          class="recipe"
          :class="{ 'recipe--featured': index === 0 }"
          role="button"
          tabindex="0"
          @click="openRecipe(recipe)"
          @keydown.enter="openRecipe(recipe)"
        >
          <div class="recipe__head">
            <span class="recipe__emoji">{{ dishEmoji(recipe.name) }}</span>
            <div class="recipe__title">
              <div class="recipe__name-row">
                <h3>{{ recipe.name }}</h3>
                <span v-if="index === 0" class="badge">最佳匹配</span>
              </div>
              <div class="recipe__tags">
                <span class="tag">{{ classifyRecipe(recipe.name).cuisine }}</span>
                <span class="tag">{{ classifyRecipe(recipe.name).dishType }}</span>
                <span v-for="f in recipe.flavors.split('/')" :key="f" class="tag" :class="candyClass(f)">{{ f }}</span>
                <span class="tag">{{ mealText(recipe.meals) }}</span>
              </div>
            </div>
            <button
              type="button"
              class="fav"
              :class="{ 'fav--saved': isSaved(recipe.name) }"
              :disabled="savingName === recipe.name"
              :aria-label="isSaved(recipe.name) ? '已收藏' : '收藏菜谱'"
              @click.stop="collect(recipe)"
            >
              {{ isSaved(recipe.name) ? '★' : '☆' }}
            </button>
          </div>
          <p class="recipe__steps">{{ recipe.steps }}</p>
          <p v-if="recipe.ingredients" class="recipe__ings">
            <span class="small">主要食材：</span>{{ recipe.ingredients.split('/').join('、') }}
          </p>
          <p class="recipe__more">查看完整做法 ›</p>
        </article>
      </section>
    </template>
  </div>
</template>

<style scoped>
.page-head {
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

.selected {
  margin-top: 14px;
  padding: 12px 14px;
}

.selected__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.selected__clear {
  font-size: 12px;
  color: var(--primary-dark);
}

.chip__x {
  font-size: 10px;
  opacity: 0.7;
}

.scenarios {
  margin-top: 6px;
}

/*
 * 左栏固定 88px，右栏吃掉剩余宽度。
 * 用 grid 而不是 flex：左栏不能被长分类名撑开（会把右栏挤到半个 chip 宽），
 * 固定列宽后分类名超长也只在自己那一格里换行。
 */
/*
 * 左栏固定 80px，右栏吃掉剩余宽度。
 * 用 grid 而不是 flex：左栏不能被长分类名撑开（会把右栏挤到半个 chip 宽），
 * 固定列宽后分类名超长也只在自己那一格里换行。
 *
 * 整块加一层浅底圆角，把左右两栏绑成「一个组件」——
 * 否则左栏只是一列孤零零的文字，右下大片留白看着像页面没加载完。
 */
.groups {
  margin-top: 6px;
  display: grid;
  grid-template-columns: 80px 1fr;
  gap: 8px;
  align-items: start;
  background: var(--fill);
  border-radius: 16px;
  padding: 10px;
}

.rail {
  display: flex;
  flex-direction: column;
  gap: 4px;
  position: sticky;
  top: 10px;
}

.rail__item {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 40px;
  /* 左内边距多留 10px 给选中态的竖条，右内边距烧掉角标位置，
     文字区域才不会被角标挤成两行（「豆制品」三个字也要一行放得下）。 */
  padding: 8px 20px 8px 10px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  text-align: left;
  line-height: 1.3;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}

/* 选中态用浅糖果底 + 左侧一条树莓竖条，比整块反白更轻，不会抢右侧内容 */
.rail__item--active {
  background: var(--primary-soft);
  color: var(--primary-dark);
}

.rail__item--active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 18px;
  border-radius: 999px;
  background: var(--primary);
}

/* 角标绝对定位在右上角：它是附属信息，不该参与撑开分类名这一行。 */
.rail__dot {
  position: absolute;
  top: 5px;
  right: 4px;
  min-width: 14px;
  text-align: center;
  font-size: 9px;
  font-weight: 700;
  color: #fff;
  background: var(--primary);
  border-radius: 999px;
  padding: 0 3px;
  line-height: 14px;
}

.pane {
  min-width: 0;
}

/*
 * 右栏选项改成两列等宽网格。
 * 用 flex-wrap 时 chip 是「按文字长度挤在一起」的，7 个食材会挤成 3 行参差的
 * 小标签，右栏显得又空又碎，跟左边一列整齐的分类名对不上。
 * 两列等宽之后每个选项占同样大小，点击区域也更大（原来 chip 只有文字那么宽）。
 */
.pane .chips {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
}

.pane .chip {
  justify-content: center;
  width: 100%;
  min-height: 38px;
  font-size: 13px;
  /* 外层已经是浅糖果底，chip 用白底才分得出来；
     选中态仍走全局 .chip--active（树莓软底），不会被这条盖掉。 */
  background: var(--card);
}

.group {
  margin-bottom: 8px;
}

.filters {
  margin-top: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.filters__row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.filters__label {
  font-size: 12px;
  color: var(--muted);
  flex-shrink: 0;
  width: 28px;
}

.filters__scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: none;
}

.filters__scroll::-webkit-scrollbar {
  display: none;
}

.filters__scroll .chip {
  flex-shrink: 0;
}

.results {
  margin-top: 6px;
}

.recipe {
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.32);
  border-radius: var(--radius);
  padding: 14px;
  box-shadow: var(--shadow);
  margin-bottom: 12px;
  cursor: pointer;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

/* 卡片整体可点，进详情看完整做法；稍微抬一下告诉用户「这里是能按的」 */
.recipe:active {
  transform: scale(0.985);
}

.recipe:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

/* 「最佳匹配」用深墨底反白，是整页唯一一块深色 —— 深色在这里反而最抓眼，
   比再叠一层彩色更有效，也和浅色卡片形成强对比。 */
.recipe--featured {
  background: linear-gradient(140deg, #3a2f33 0%, #4a3a3f 100%);
  border-color: transparent;
  color: #fff;
}

.recipe--featured .recipe__steps,
.recipe--featured .recipe__ings {
  color: #ecd9dd;
}

.recipe--featured .tag {
  background: rgba(255, 255, 255, 0.16);
  color: #ffe3ea;
}

.recipe--featured .fav {
  color: var(--candy-peach);
  background: rgba(255, 255, 255, 0.14);
}

.recipe--featured .badge {
  background: var(--candy-berry);
  color: var(--candy-berry-ink);
}

.recipe__head {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.recipe__emoji {
  font-size: 26px;
  line-height: 1.2;
  flex-shrink: 0;
}

.recipe__title {
  flex: 1;
  min-width: 0;
}

.recipe__name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.recipe__name-row h3 {
  font-size: 16px;
  font-weight: 700;
}

.badge {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary-dark);
  font-weight: 700;
}

.recipe__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.fav {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--fill);
  color: var(--primary-dark);
  font-size: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.fav--saved {
  background: var(--primary-soft);
}

.recipe__steps {
  font-size: 13px;
  color: #5c4b52;
  line-height: 1.6;
  margin-top: 10px;
}

.recipe__ings {
  font-size: 12px;
  color: var(--muted);
  margin-top: 6px;
}

.recipe__more {
  font-size: 12px;
  font-weight: 600;
  color: var(--primary-dark);
  margin-top: 10px;
}

.recipe--featured .recipe__more {
  color: #f9b9c8;
}
</style>
