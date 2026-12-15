<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER } from '@/types'
import { candyClass, copyText, dishEmoji, normalizeUrl } from '@/utils/common'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TopBar from '@/components/TopBar.vue'

const route = useRoute()
const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const recipeId = computed(() => String(route.params.id ?? ''))
/** 详情页读的就是候选池里的那条菜品记录，与转盘、菜谱页是同一个 id */
const recipe = computed(() => dishStore.byId(recipeId.value))

const steps = computed(() =>
  (recipe.value?.steps ?? '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean),
)

const mealLabels = computed(() => {
  const list = recipe.value?.mealTimes ?? []
  return MEAL_ORDER.filter((m) => list.includes(m)).map((m) => MEAL_LABELS[m])
})

const isFavorite = computed(() => recipe.value?.isFavorite ?? false)

async function toggleFavorite(): Promise<void> {
  if (!recipe.value) return
  const next = await dishStore.toggleFavorite(recipe.value.id)
  ui.showToast(next ? '已收藏' : '已取消收藏')
}

async function openVideo(): Promise<void> {
  if (!recipe.value?.videoUrl) return
  window.open(normalizeUrl(recipe.value.videoUrl), '_blank', 'noopener,noreferrer')
}

async function copyVideo(): Promise<void> {
  if (!recipe.value?.videoUrl) return
  const ok = await copyText(normalizeUrl(recipe.value.videoUrl))
  ui.showToast(ok ? '已复制视频链接' : '复制失败，请长按链接手动复制')
}

/**
 * 删除这道菜。
 *
 * 二次确认走自绘弹层而不是 window.confirm：PWA 以 standalone 模式启动时
 * 系统会静默拦掉 confirm 并返回 false，点了看起来没反应。
 */
const confirmingRemove = ref(false)

function askRemoveRecipe(): void {
  if (!recipe.value) return
  if (recipe.value.isPreset) {
    ui.showToast('预设菜品不可删除')
    return
  }
  confirmingRemove.value = true
}

async function confirmRemoveRecipe(): Promise<void> {
  confirmingRemove.value = false
  if (!recipe.value) return
  try {
    await dishStore.remove(recipe.value.id)
    ui.showToast('已删除')
    router.replace('/recipes')
  } catch {
    ui.showToast('删除失败，请重试')
  }
}

onMounted(() => {
  void dishStore.load()
})
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar :title="recipe ? recipe.name : '菜谱详情'" fallback="/recipes">
      <template #right>
        <router-link
          v-if="recipe"
          :to="`/recipes/${recipe.id}/edit`"
          class="topbar-edit"
        >
          编辑
        </router-link>
      </template>
    </TopBar>

    <template v-if="recipe">
      <section class="card hero">
        <span class="hero__emoji">{{ dishEmoji(recipe.name) }}</span>
        <h2 class="hero__name">{{ recipe.name }}</h2>
        <div v-if="recipe.flavorTags.length || mealLabels.length" class="hero__tags">
          <span v-for="t in recipe.flavorTags" :key="t" class="tag" :class="candyClass(t)">{{ t }}</span>
          <span v-for="m in mealLabels" :key="m" class="tag tag--primary">{{ m }}</span>
        </div>
        <button
          type="button"
          class="hero__fav"
          :class="{ 'hero__fav--on': isFavorite }"
          @click="toggleFavorite"
        >
          {{ isFavorite ? '★ 已收藏' : '☆ 收藏' }}
        </button>
      </section>

      <section v-if="recipe.videoUrl" class="card block">
        <h3 class="block__title">视频做法</h3>
        <p class="block__url">{{ normalizeUrl(recipe.videoUrl) }}</p>
        <div class="block__actions">
          <button type="button" class="btn btn--primary btn--sm" @click="openVideo">打开视频</button>
          <button type="button" class="btn btn--soft btn--sm" @click="copyVideo">复制链接</button>
        </div>
      </section>

      <section class="card block">
        <h3 class="block__title">主要食材</h3>
        <p v-if="recipe.ingredientTags.length" class="block__text">{{ recipe.ingredientTags.join('、') }}</p>
        <p v-else class="muted small">还没有填写食材</p>
      </section>

      <section class="card block">
        <h3 class="block__title">文字步骤</h3>
        <ol v-if="steps.length" class="steps">
          <li v-for="(step, i) in steps" :key="i">{{ step }}</li>
        </ol>
        <p v-else class="muted small">还没有填写步骤</p>
      </section>

      <button v-if="!recipe.isPreset" type="button" class="btn btn--ghost btn--block delete" @click="askRemoveRecipe">删除这道菜</button>
    </template>

    <div v-else class="card empty">
      <div class="empty__icon">🍽️</div>
      <p>没有找到这道菜谱</p>
      <p class="small">可能已经被删除了</p>
      <router-link to="/recipes" class="btn btn--soft btn--sm" style="margin-top: 14px">回菜谱列表</router-link>
    </div>

    <ConfirmDialog
      :open="confirmingRemove"
      title="删除这道菜？"
      :message="recipe ? `「${recipe.name}」会从菜谱和候选池一起移除，不可恢复。` : ''"
      confirm-text="删除"
      danger
      @confirm="confirmRemoveRecipe"
      @cancel="confirmingRemove = false"
    />
  </div>
</template>

<style scoped>
.topbar-edit {
  font-size: 14px;
  font-weight: 600;
  color: var(--primary-dark);
  padding: 8px 6px;
}

.hero {
  text-align: center;
  padding: 22px 16px;
}

.hero__fav {
  margin-top: 14px;
  padding: 9px 20px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--surface);
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-2);
}

.hero__fav--on {
  border-color: var(--primary);
  color: var(--primary-dark);
  background: var(--primary-soft);
}

.hero__emoji {
  font-size: 46px;
  line-height: 1.1;}

.hero__name {
  font-size: 20px;
  font-weight: 800;
  margin-top: 8px;
}

.hero__tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 10px;
}

.block {
  margin-top: 12px;
}

.block__title {
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 8px;
}

.block__url {
  font-size: 13px;
  color: var(--muted);
  word-break: break-all;
  line-height: 1.6;
}

.block__actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}

.block__text {
  font-size: 14px;
  line-height: 1.7;
}

.steps {
  margin: 0;
  padding-left: 18px;
  font-size: 14px;
  line-height: 1.8;
}

.steps li + li {
  margin-top: 4px;
}

.delete {
  margin-top: 18px;
  color: var(--danger);
}
</style>
