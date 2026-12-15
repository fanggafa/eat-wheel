<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useLogStore, useUiStore } from '@/stores'
import { MEAL_LABELS, MEAL_ORDER, type MealTime } from '@/types'
import TopBar from '@/components/TopBar.vue'

const route = useRoute()
const router = useRouter()
const logStore = useLogStore()
const ui = useUiStore()

const editingId = computed(() => (route.params.id ? String(route.params.id) : ''))
const isEdit = computed(() => Boolean(editingId.value))
const title = computed(() => (isEdit.value ? '编辑记录' : '记一笔'))

const form = reactive({
  dishName: '',
  mealTime: 'lunch' as MealTime,
})
const loaded = ref(false)
const saving = ref(false)

const original = computed(() => logStore.allLogs.find((l) => l.id === editingId.value))

async function save(): Promise<void> {
  const name = form.dishName.trim()
  if (!name) {
    ui.showToast('请填写吃了什么')
    return
  }
  saving.value = true
  try {
    if (isEdit.value) {
      const log = original.value
      if (!log) {
        ui.showToast('记录不存在，可能已被删除')
        router.replace('/logs')
        return
      }
      await logStore.update({ ...log, dishName: name, mealTime: form.mealTime })
      ui.showToast('已保存')
    } else {
      await logStore.add({ dishName: name, mealTime: form.mealTime, source: 'manual' })
      ui.showToast(`已记到${MEAL_LABELS[form.mealTime]}`)
    }
    router.replace('/logs')
  } catch {
    ui.showToast('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  if (isEdit.value) {
    await logStore.loadAll()
    await logStore.loadToday()
    const log = logStore.allLogs.find((l) => l.id === editingId.value)
    if (log) {
      form.dishName = log.dishName
      form.mealTime = log.mealTime
    }
  }
  loaded.value = true
})
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar :title="title" fallback="/logs" />

    <template v-if="!isEdit || loaded">
      <div v-if="isEdit && loaded && !original" class="card empty">
        <div class="empty__icon">📝</div>
        <p>没有找到这条记录</p>
        <router-link to="/logs" class="btn btn--soft btn--sm" style="margin-top: 14px">回记录页</router-link>
      </div>

      <form v-else class="form" @submit.prevent="save">
        <label class="field">
          <span class="field__label">吃了什么 <em class="required">*</em></span>
          <input v-model="form.dishName" class="input" type="text" placeholder="比如：番茄炒蛋" required />
        </label>

        <div class="field">
          <span class="field__label">记到哪一餐</span>
          <div class="chips">
            <button
              v-for="meal in MEAL_ORDER"
              :key="meal"
              type="button"
              class="chip"
              :class="{ 'chip--active': form.mealTime === meal }"
              @click="form.mealTime = meal"
            >
              {{ MEAL_LABELS[meal] }}
            </button>
          </div>
        </div>

        <button type="submit" class="btn btn--primary btn--block save" :disabled="saving">
          {{ saving ? '保存中…' : '保存' }}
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
