<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { CATEGORY_TAGS, DISH_MEAL_TIMES, FLAVOR_TAGS, MEAL_LABELS, type MealTime } from '@/types'
import TopBar from '@/components/TopBar.vue'
import { candyClass } from '@/utils/common'

/**
 * 菜谱编辑页。
 *
 * 这里**只编辑已有菜谱**：菜品是内置的 518 道，加菜入口已经从候选池和菜谱页
 * 一起拿掉了 —— 保留一个「新建」表单，用户辛苦填完还得自己造标签，
 * 而候选池的分类、食材页的三级导航都按内置数据来，自建的菜进去就是一坨孤儿。
 */
const route = useRoute()
const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const editingId = computed(() => String(route.params.id ?? ''))

const form = reactive({
  name: '',
  steps: '',
  prep: '',
  tips: '',
  ingredientsText: '',
  flavorTags: [] as string[],
  categoryTags: [] as string[],
  mealTimes: [] as MealTime[],
})
const loaded = ref(false)
const saving = ref(false)

function toggleFlavor(tag: string): void {
  const idx = form.flavorTags.indexOf(tag)
  if (idx >= 0) form.flavorTags.splice(idx, 1)
  else form.flavorTags.push(tag)
}

/**
 * 菜品分类也要能改。
 *
 * 卡片上现在会显示分类，编辑页却没有这一项 —— 用户看到分类不对，
 * 点进编辑发现改不了，只能放弃。分类决定候选池怎么分组、菜谱页怎么筛，
 * 它本来就是这道菜的一部分，不该只读。
 */
function toggleCategory(tag: string): void {
  const idx = form.categoryTags.indexOf(tag)
  if (idx >= 0) form.categoryTags.splice(idx, 1)
  else form.categoryTags.push(tag)
}

function toggleMeal(meal: MealTime): void {
  const idx = form.mealTimes.indexOf(meal)
  if (idx >= 0) form.mealTimes.splice(idx, 1)
  else form.mealTimes.push(meal)
}

async function save(): Promise<void> {
  const name = form.name.trim()
  if (!name) {
    ui.showToast('请填写菜名')
    return
  }
  if (!form.mealTimes.length) {
    ui.showToast('请选择适合餐段')
    return
  }
  const existing = dishStore.byId(editingId.value)
  if (!existing) {
    ui.showToast('菜品不存在，可能已被删除')
    router.replace('/recipes')
    return
  }
  saving.value = true
  try {
    const ingredients = form.ingredientsText
      .split(/[、,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
    await dishStore.save({
      ...existing,
      name,
      steps: form.steps.trim(),
      prep: form.prep.trim(),
      tips: form.tips.trim(),
      ingredientTags: ingredients,
      flavorTags: form.flavorTags.slice(),
      categoryTags: form.categoryTags.slice(),
      mealTimes: DISH_MEAL_TIMES.filter((m) => form.mealTimes.includes(m)),
    })
    ui.showToast('已保存')
    router.replace(`/recipes/${existing.id}`)
  } catch {
    ui.showToast('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  await dishStore.load()
  const existing = dishStore.byId(editingId.value)
  if (existing) {
    form.name = existing.name
    form.steps = existing.steps
    form.prep = existing.prep ?? ''
    form.tips = existing.tips ?? ''
    form.ingredientsText = existing.ingredientTags.join('、')
    form.flavorTags = existing.flavorTags.slice()
    form.categoryTags = existing.categoryTags.slice()
    form.mealTimes = existing.mealTimes.filter((m): m is MealTime => DISH_MEAL_TIMES.includes(m))
  }
  loaded.value = true
})
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="编辑菜谱" fallback="/recipes" />

    <div v-if="loaded && !form.name" class="card empty">
      <div class="empty__icon">🍽️</div>
      <p>没有找到这道菜谱</p>
      <router-link to="/recipes" class="btn btn--soft btn--sm" style="margin-top: 14px">
        回菜谱列表
      </router-link>
    </div>

    <form v-else-if="loaded" class="form" @submit.prevent="save">
      <label class="field">
        <span class="field__label">菜名 <em class="required">*</em></span>
        <input v-model="form.name" class="input" type="text" placeholder="比如：番茄炒蛋" required />
      </label>

      <div class="field">
        <span class="field__label">口味标签</span>
        <div class="chips">
          <button
            v-for="tag in FLAVOR_TAGS"
            :key="tag"
            type="button"
            class="chip"
            :class="[candyClass(tag), { 'chip--active': form.flavorTags.includes(tag) }]"
            :aria-pressed="form.flavorTags.includes(tag)"
            @click="toggleFlavor(tag)"
          >
            {{ tag }}
          </button>
        </div>
      </div>

      <div class="field">
        <span class="field__label">菜品分类</span>
        <div class="chips">
          <button
            v-for="tag in CATEGORY_TAGS"
            :key="tag"
            type="button"
            class="chip"
            :class="{ 'chip--active': form.categoryTags.includes(tag) }"
            :aria-pressed="form.categoryTags.includes(tag)"
            @click="toggleCategory(tag)"
          >
            {{ tag }}
          </button>
        </div>
        <p class="field__hint">决定它在候选池里归到哪一组，以及在菜谱页按分类筛选时的归属。</p>
      </div>

      <div class="field">
        <span class="field__label">适合餐段 <em class="required">*</em></span>
        <div class="chips">
          <button
            v-for="meal in DISH_MEAL_TIMES"
            :key="meal"
            type="button"
            class="chip"
            :class="{ 'chip--active': form.mealTimes.includes(meal) }"
            :aria-pressed="form.mealTimes.includes(meal)"
            @click="toggleMeal(meal)"
          >
            {{ MEAL_LABELS[meal] }}
          </button>
        </div>
      </div>

      <label class="field">
        <span class="field__label">食材列表</span>
        <input
          v-model="form.ingredientsText"
          class="input"
          type="text"
          placeholder="用顿号或逗号分隔，比如：番茄、鸡蛋"
        />
        <span class="field__hint">菜谱卡片上的图标按这里的食材挑，写准一点更好认</span>
      </label>

      <label class="field">
        <span class="field__label">制作步骤</span>
        <textarea
          v-model="form.steps"
          class="textarea"
          rows="8"
          placeholder="一行一步。可以写成「小标题：正文」，小标题会在详情页加粗，比如：&#10;准备鸡蛋：鸡蛋打散加少许盐，热锅冷油炒至凝固盛出&#10;炒番茄：番茄去皮切块，小火炒出红色汤汁"
        ></textarea>
        <span class="field__hint">一行一步，写清楚这道菜是怎么做出来的</span>
      </label>

      <label class="field">
        <span class="field__label">食材用量</span>
        <textarea
          v-model="form.prep"
          class="textarea"
          rows="4"
          placeholder="一行一项，写成「食材：用量」，比如：&#10;番茄：3个（选熟透的，口感更佳）&#10;鸡蛋：3个"
        ></textarea>
        <span class="field__hint">留空的话，详情页会退回显示上面的食材列表</span>
      </label>

      <label class="field">
        <span class="field__label">小贴士</span>
        <textarea
          v-model="form.tips"
          class="textarea"
          rows="3"
          placeholder="一行一条，写防失败、省时、替代做法这类实用建议，比如：&#10;番茄先用开水烫三十秒，皮一撕就掉"
        ></textarea>
        <span class="field__hint">可以不填</span>
      </label>

      <button type="submit" class="btn btn--primary btn--block save" :disabled="saving">
        {{ saving ? '保存中…' : '保存菜谱' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.required {
  color: var(--primary-dark);
  font-style: normal;
}

.save {
  margin-top: 4px;
}
</style>
