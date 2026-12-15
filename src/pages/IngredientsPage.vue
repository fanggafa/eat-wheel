<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { CUISINES, DISH_TYPES, INGREDIENT_GROUPS } from '@/db/knowledge'
import { useRecipeStore, useUiStore } from '@/stores'
import type { SuggestedRecipe } from '@/types'
import { candyClass, dishEmoji, parseMealTimes } from '@/utils/common'
import { recommendByIngredients } from '@/utils/ai'

const router = useRouter()
const recipeStore = useRecipeStore()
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

const recommendations = computed<SuggestedRecipe[]>(() => {
  if (!selected.value.length) return []
  return recommendByIngredients(selected.value).filter((item) => {
    if (cuisine.value !== '不限' && item.cuisine !== cuisine.value) return false
    if (dishType.value !== '不限' && item.dishType !== dishType.value) return false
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

async function collect(recipe: SuggestedRecipe): Promise<void> {
  if (savingName.value) return
  savingName.value = recipe.name
  try {
    await recipeStore.load()
    const existing = recipeStore.findByName(recipe.name)
    if (existing) {
      ui.showToast('这道菜谱已经在收藏里了')
      router.push(`/recipes/${existing.id}`)
      return
    }
    const tags = [recipe.cuisine, recipe.dishType, recipe.flavor]
      .filter((t): t is string => Boolean(t))
      .flatMap((t) => t.split('/'))
      .map((t) => t.trim())
      .filter(Boolean)
    await recipeStore.create({
      dishName: recipe.name,
      videoUrl: '',
      steps: recipe.stepsBrief,
      ingredients: recipe.ingredients ?? [],
      flavorTags: Array.from(new Set(tags)),
      mealTimes: parseMealTimes(recipe.mealTime),
    })
    ui.showToast('已收藏到菜谱')
  } catch {
    ui.showToast('收藏失败，请重试')
  } finally {
    savingName.value = ''
  }
}

function isSaved(name: string): boolean {
  return recipeStore.recipes.some((r) => r.dishName === name)
}

onMounted(() => {
  void recipeStore.load()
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
    -->
    <section class="groups">
      <div v-for="group in groups" :key="group.title" class="group">
        <h2 class="group__title">{{ group.title }}</h2>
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
      <div v-if="!groups.length" class="empty">
        <div class="empty__icon">🔍</div>
        <p>没找到这个食材，换个关键词试试</p>
      </div>
    </section>

    <template v-if="selected.length">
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
        >
          <div class="recipe__head">
            <span class="recipe__emoji">{{ dishEmoji(recipe.name) }}</span>
            <div class="recipe__title">
              <div class="recipe__name-row">
                <h3>{{ recipe.name }}</h3>
                <span v-if="index === 0" class="badge">最佳匹配</span>
              </div>
              <div class="recipe__tags">
                <span v-if="recipe.cuisine" class="tag">{{ recipe.cuisine }}</span>
                <span v-if="recipe.dishType" class="tag">{{ recipe.dishType }}</span>
                <span v-for="f in recipe.flavor.split('/')" :key="f" class="tag" :class="candyClass(f)">{{ f }}</span>
                <span class="tag">{{ recipe.mealTime }}</span>
              </div>
            </div>
            <button
              type="button"
              class="fav"
              :class="{ 'fav--saved': isSaved(recipe.name) }"
              :disabled="savingName === recipe.name"
              :aria-label="isSaved(recipe.name) ? '已收藏' : '收藏菜谱'"
              @click="collect(recipe)"
            >
              {{ isSaved(recipe.name) ? '★' : '☆' }}
            </button>
          </div>
          <p class="recipe__steps">{{ recipe.stepsBrief }}</p>
          <p v-if="recipe.ingredients?.length" class="recipe__ings">
            <span class="small">主要食材：</span>{{ recipe.ingredients.join('、') }}
          </p>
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

.groups {
  margin-top: 6px;
}

.group {
  margin-bottom: 16px;
}

.group__title {
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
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
</style>
