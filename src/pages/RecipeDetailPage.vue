<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER } from '@/types'
import { candyClass } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'
import ConfirmDialog from '@/components/ConfirmDialog.vue'
import TopBar from '@/components/TopBar.vue'

const route = useRoute()
const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const recipeId = computed(() => String(route.params.id ?? ''))
/** 详情页读的就是候选池里的那条菜品记录，与转盘、菜谱页是同一个 id */
const recipe = computed(() => dishStore.byId(recipeId.value))

/**
 * 把「小标题：正文」拆开。
 *
 * 详情页要的是「**准备鸡蛋**：将鸡蛋打入碗中…」这种一眼能扫的排版，
 * 而不是一整段黑字。冒号前的短词当小标题（限 12 字以内，避免把
 * 「小碗调汁：两勺生抽…」这类偶尔出现在正文里的冒号也误判成标题），
 * 超长或没有冒号就整行当正文。
 */
function splitTitle(line: string): { title: string; text: string } {
  const i = line.search(/[：:]/)
  if (i <= 0 || i > 12) return { title: '', text: line }
  return { title: line.slice(0, i), text: line.slice(i + 1) }
}

const plainLines = (v: string): string[] =>
  v
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

const prepLines = computed(() => plainLines(recipe.value?.prep ?? ''))

const steps = computed(() => plainLines(recipe.value?.steps ?? '').map(splitTitle))

const tipLines = computed(() => plainLines(recipe.value?.tips ?? ''))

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
        <span class="hero__emoji">{{ dishIcon(recipe.name, recipe.ingredientTags) }}</span>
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

      <section class="card block">
        <h3 class="block__title">食材准备</h3>
        <ul v-if="prepLines.length" class="prep">
          <li v-for="(item, i) in prepLines" :key="i" class="prep__item">{{ item }}</li>
        </ul>
        <p v-else-if="recipe.ingredientTags.length" class="block__text">{{ recipe.ingredientTags.join('、') }}</p>
        <p v-else class="muted small">还没有填写食材</p>
      </section>

      <section class="card block">
        <h3 class="block__title">制作步骤</h3>
        <ol v-if="steps.length" class="steps">
          <li v-for="(step, i) in steps" :key="i">
            <strong v-if="step.title" class="steps__title">{{ step.title }}：</strong>{{ step.text }}
          </li>
        </ol>
        <p v-else class="muted small">还没有填写步骤</p>
      </section>

      <section v-if="tipLines.length" class="card block">
        <h3 class="block__title">小贴士</h3>
        <ul class="tips">
          <li v-for="(tip, i) in tipLines" :key="i">{{ tip }}</li>
        </ul>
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

.block__text {
  font-size: 14px;
  line-height: 1.7;
}

.prep {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  line-height: 1.8;
}

.prep__item {
  position: relative;
  padding-left: 14px;
}

.prep__item::before {
  content: '·';
  position: absolute;
  left: 2px;
  color: var(--ink-3, #9a8f8a);
}

.steps {
  margin: 0;
  padding-left: 18px;
  font-size: 14px;
  line-height: 1.8;
}

.steps li + li {
  margin-top: 8px;
}

.steps__title {
  font-weight: 700;
  color: var(--ink-1);
}

.tips {
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.8;
  color: var(--ink-2);
}

/* 小贴士与「食材准备」用同一个 · 前缀：
   三块都用点而不是圆形项目符号，和截图里的排版一致，也不会比正文更抢眼。 */
.tips li {
  position: relative;
  padding-left: 14px;
}

.tips li::before {
  content: '·';
  position: absolute;
  left: 2px;
  color: var(--ink-3, #9a8f8a);
}

.tips li + li {
  margin-top: 4px;
}

.delete {
  margin-top: 18px;
  color: var(--danger);
}
</style>
