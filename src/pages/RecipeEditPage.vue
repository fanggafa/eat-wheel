<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useRecipeStore, useUiStore } from '@/stores'
import { DISH_MEAL_TIMES, FLAVOR_TAGS, MEAL_LABELS, type MealTime } from '@/types'
import TopBar from '@/components/TopBar.vue'

const route = useRoute()
const router = useRouter()
const recipeStore = useRecipeStore()
const ui = useUiStore()

const editingId = computed(() => (route.params.id ? String(route.params.id) : ''))
const isEdit = computed(() => Boolean(editingId.value))
const prefillName = computed(() => String(route.query.name ?? ''))

const form = reactive({
  dishName: '',
  videoUrl: '',
  steps: '',
  ingredientsText: '',
  flavorTags: [] as string[],
  mealTimes: [] as MealTime[],
})
const loaded = ref(false)
const saving = ref(false)

function toggleFlavor(tag: string): void {
  const idx = form.flavorTags.indexOf(tag)
  if (idx >= 0) form.flavorTags.splice(idx, 1)
  else form.flavorTags.push(tag)
}

function toggleMeal(meal: MealTime): void {
  const idx = form.mealTimes.indexOf(meal)
  if (idx >= 0) form.mealTimes.splice(idx, 1)
  else form.mealTimes.push(meal)
}

async function save(): Promise<void> {
  const name = form.dishName.trim()
  if (!name) {
    ui.showToast('请填写菜名')
    return
  }
  if (!form.mealTimes.length) {
    ui.showToast('请选择适合餐段')
    return
  }
  saving.value = true
  try {
    await recipeStore.load()
    const ingredients = form.ingredientsText
      .split(/[、,，\n]/)
      .map((s) => s.trim())
      .filter(Boolean)
    const payload = {
      dishName: name,
      videoUrl: form.videoUrl.trim(),
      steps: form.steps.trim(),
      ingredients,
      flavorTags: form.flavorTags.slice(),
      mealTimes: DISH_MEAL_TIMES.filter((m) => form.mealTimes.includes(m)),
    }
    if (isEdit.value) {
      const existing = recipeStore.recipes.find((r) => r.id === editingId.value)
      if (!existing) {
        ui.showToast('菜谱不存在，可能已被删除')
        router.replace('/recipes')
        return
      }
      await recipeStore.save({ ...existing, ...payload })
      ui.showToast('已保存')
      router.replace(`/recipes/${existing.id}`)
    } else {
      const created = await recipeStore.create(payload)
      ui.showToast('已保存')
      router.replace(`/recipes/${created.id}`)
    }
  } catch {
    ui.showToast('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  if (isEdit.value) {
    await recipeStore.load()
    const existing = recipeStore.recipes.find((r) => r.id === editingId.value)
    if (existing) {
      form.dishName = existing.dishName
      form.videoUrl = existing.videoUrl
      form.steps = existing.steps
      form.ingredientsText = existing.ingredients.join('、')
      form.flavorTags = existing.flavorTags.slice()
      form.mealTimes = existing.mealTimes.filter((m): m is MealTime => DISH_MEAL_TIMES.includes(m))
    }
  } else if (prefillName.value) {
    form.dishName = prefillName.value
  }
  loaded.value = true
})

// router-view 现在按 path 做 key，/recipes/new?name=xxx 之间切换不会重挂页面，
// 所以这里自己跟一次 query，保证从转盘「看做法」跳过来时能带上菜名。
watch(prefillName, (name) => {
  if (!isEdit.value && name) form.dishName = name
})

const title = computed(() => (isEdit.value ? '编辑菜谱' : '新建菜谱'))
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar :title="title" fallback="/recipes" />

    <template v-if="!isEdit || loaded">
      <div v-if="isEdit && loaded && !form.dishName" class="card empty">
        <div class="empty__icon">🍽️</div>
        <p>没有找到这道菜谱</p>
        <router-link to="/recipes" class="btn btn--soft btn--sm" style="margin-top: 14px">回菜谱列表</router-link>
      </div>
      <form v-else class="form" @submit.prevent="save">
        <label class="field">
          <span class="field__label">菜名 <em class="required">*</em></span>
          <input v-model="form.dishName" class="input" type="text" placeholder="比如：番茄炒蛋" required />
        </label>

        <label class="field">
          <span class="field__label">视频链接</span>
          <input v-model="form.videoUrl" class="input" type="text" placeholder="粘贴链接即可，可不填" />
        </label>

        <label class="field">
          <span class="field__label">食材列表</span>
          <input
            v-model="form.ingredientsText"
            class="input"
            type="text"
            placeholder="用顿号或逗号分隔，比如：番茄、鸡蛋"
          />
        </label>

        <label class="field">
          <span class="field__label">文字步骤</span>
          <textarea
            v-model="form.steps"
            class="textarea"
            rows="6"
            placeholder="一行一步，写清楚先做什么再做什么"
          ></textarea>
        </label>

        <div class="field">
          <span class="field__label">口味标签</span>
          <div class="chips">
            <button
              v-for="tag in FLAVOR_TAGS"
              :key="tag"
              type="button"
              class="chip"
              :class="{ 'chip--active': form.flavorTags.includes(tag) }"
              @click="toggleFlavor(tag)"
            >
              {{ tag }}
            </button>
          </div>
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
              @click="toggleMeal(meal)"
            >
              {{ MEAL_LABELS[meal] }}
            </button>
          </div>
        </div>

        <button type="submit" class="btn btn--primary btn--block save" :disabled="saving">
          {{ saving ? '保存中…' : '保存菜谱' }}
        </button>
      </form>
    </template>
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
