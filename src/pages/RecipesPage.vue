<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { candyClass, copyText, dishEmoji, normalizeUrl } from '@/utils/common'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const keyword = ref('')
const flavor = ref('')
const ingredient = ref('')
const sort = ref<'recent' | 'name'>('recent')
const onlyFavorite = ref(false)

/**
 * 菜谱页列出的是「全部菜品」，与候选池同一份数据。
 *
 * 早先这里读独立的 recipes 表，内置的 224 道菜不在其中，
 * 于是候选池有菜、菜谱页却空空如也。现在一道菜一行，做法是它的字段。
 *
 * 不按「有没有做法」过滤：新加的菜可能还没写做法，
 * 但它确实是池里的菜，藏起来只会让用户以为「加了却没生效」。
 */
const source = computed(() =>
  onlyFavorite.value ? dishStore.favorites : dishStore.dishes,
)

const flavorChips = computed(() => {
  const found = new Set<string>()
  source.value.forEach((d) => d.flavorTags.forEach((t) => found.add(t)))
  return Array.from(found)
})

const ingredientChips = computed(() => {
  const found = new Set<string>()
  source.value.forEach((d) => d.ingredientTags.forEach((t) => found.add(t)))
  return Array.from(found).slice(0, 24)
})

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  let list = source.value.filter((d) => {
    if (kw) {
      const hitName = d.name.toLowerCase().includes(kw)
      const hitIng = d.ingredientTags.some((i) => i.toLowerCase().includes(kw))
      if (!hitName && !hitIng) return false
    }
    if (flavor.value && !d.flavorTags.includes(flavor.value)) return false
    if (ingredient.value && !d.ingredientTags.includes(ingredient.value)) return false
    return true
  })
  list = [...list]
  if (sort.value === 'recent') list.sort((a, b) => b.createdAt - a.createdAt)
  else list.sort((a, b) => a.name.localeCompare(b.name, 'zh'))
  return list
})

const hasFilter = computed(() => Boolean(keyword.value.trim() || flavor.value || ingredient.value))
const hasAnyRecipe = computed(() => dishStore.dishes.length > 0)

async function openVideo(url: string): Promise<void> {
  window.open(normalizeUrl(url), '_blank', 'noopener,noreferrer')
}

async function copyVideo(url: string): Promise<void> {
  const ok = await copyText(normalizeUrl(url))
  ui.showToast(ok ? '已复制视频链接' : '复制失败，请长按链接手动复制')
}

function clearFilters(): void {
  keyword.value = ''
  flavor.value = ''
  ingredient.value = ''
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
      <router-link to="/recipes/new" class="btn btn--soft btn--sm">＋ 新建</router-link>
    </header>

    <div class="search">
      <span class="search__icon">🔍</span>
      <input v-model="keyword" class="search__input" type="search" placeholder="搜索菜名或食材" />
    </div>

    <div v-if="hasAnyRecipe" class="filters">
      <div class="filters__row">
        <span class="filters__label">口味</span>
        <div class="filters__scroll">
          <button type="button" class="chip" :class="{ 'chip--active': !flavor }" @click="flavor = ''">
            不限
          </button>
          <button
            v-for="f in flavorChips"
            :key="f"
            type="button"
            class="chip"
            :class="{ 'chip--active': flavor === f }"
            @click="flavor = flavor === f ? '' : f"
          >
            {{ f }}
          </button>
        </div>
      </div>
      <div v-if="ingredientChips.length" class="filters__row">
        <span class="filters__label">食材</span>
        <div class="filters__scroll">
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': !ingredient }"
            @click="ingredient = ''"
          >
            不限
          </button>
          <button
            v-for="i in ingredientChips"
            :key="i"
            type="button"
            class="chip"
            :class="{ 'chip--active': ingredient === i }"
            @click="ingredient = ingredient === i ? '' : i"
          >
            {{ i }}
          </button>
        </div>
      </div>
      <div class="filters__sort">
        <span class="small muted">共 {{ filtered.length }} 道</span>
        <div class="filters__sort-btns">
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': onlyFavorite }"
            @click="onlyFavorite = !onlyFavorite"
          >
            ★ 只看收藏
          </button>
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': sort === 'recent' }"
            @click="sort = 'recent'"
          >
            最近添加
          </button>
          <button
            type="button"
            class="chip"
            :class="{ 'chip--active': sort === 'name' }"
            @click="sort = 'name'"
          >
            按菜名
          </button>
        </div>
      </div>
    </div>

    <div v-if="!hasAnyRecipe" class="card empty">
      <div class="empty__icon">📖</div>
      <p>还没收藏菜谱</p>
      <p class="small">在「食材」里挑几样食材，就能把喜欢的做法收进来</p>
      <router-link to="/ingredients" class="btn btn--soft btn--sm" style="margin-top: 14px">
        去挑食材
      </router-link>
    </div>

    <div v-else-if="!filtered.length" class="card empty">
      <div class="empty__icon">🔍</div>
      <p>筛选无结果</p>
      <p class="small">换个关键词或清空筛选再试试</p>
      <button type="button" class="btn btn--soft btn--sm" style="margin-top: 14px" @click="clearFilters">
        清空筛选
      </button>
    </div>

    <ul v-else class="list">
      <li v-for="recipe in filtered" :key="recipe.id" class="recipe card" @click="router.push(`/recipes/${recipe.id}`)">
        <div class="recipe__head">
          <span class="recipe__emoji">{{ dishEmoji(recipe.name) }}</span>
          <div class="recipe__main">
            <h2 class="recipe__name">{{ recipe.name }}</h2>
            <div class="recipe__tags">
              <span v-for="t in recipe.flavorTags" :key="t" class="tag" :class="candyClass(t)">{{ t }}</span>
              <span v-for="m in recipe.mealTimes" :key="m" class="tag tag--primary">
                {{ m === 'breakfast' ? '早餐' : m === 'lunch' ? '午餐' : m === 'dinner' ? '晚餐' : '加餐' }}
              </span>
            </div>
          </div>
        </div>
        <p v-if="recipe.ingredientTags.length" class="recipe__ings">
          {{ recipe.ingredientTags.join('、') }}
        </p>
        <div v-if="recipe.videoUrl" class="recipe__video" @click.stop>
          <button type="button" class="btn btn--soft btn--sm" @click="openVideo(recipe.videoUrl)">
            打开视频
          </button>
          <button type="button" class="btn btn--ghost btn--sm" @click="copyVideo(recipe.videoUrl)">
            复制
          </button>
        </div>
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

.filters__sort {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 2px;
}

.filters__sort-btns {
  display: flex;
  gap: 6px;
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

.recipe__emoji {
  font-size: 28px;
  line-height: 1.2;
  flex-shrink: 0;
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

.recipe__video {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
</style>
