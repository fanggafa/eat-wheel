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
/**
 * 「这道菜不存在」——必须是独立状态，不能拿 `form.name` 兼职。
 *
 * 早先模板写的是 `v-if="loaded && !form.name"`，而 `form.name` 是菜名输入框的
 * `v-model`。用户全选删掉菜名准备重打，`form.name` 变成空串，`v-if` 立刻成立，
 * 整个 `<form>` 被卸载，页面换成「没有找到这道菜谱」—— 菜明明在，用户只是
 * 想把名字改掉。实测：点输入框 → 全选 → Delete，form 当场消失，
 * 刚填的步骤和勾好的标签一起没了，而且再也回不去（表单已经不在 DOM 里）。
 *
 * 顺带还让 `save()` 里「请填写菜名」那句校验变成了死代码 —— 表单都没了，
 * 提交按钮根本按不到。
 */
const notFound = ref(false)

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
  /*
   * 重名检查。
   *
   * `dishStore.byName()` 是全站「菜名 → 菜品」的唯一解析口（食材页用它把
   * 推荐结果对回可收藏的那条记录），实现是 `find`，**只返回第一个匹配**。
   * 一旦允许两道菜同名，食材页上点其中任意一张卡片的收藏星，
   * 命中的都是排在前面的那道 —— 用户收藏了一个，star 亮在另一个上。
   * 所以改名时不允许撞到别人的名字。
   */
  const clash = dishStore.byName(name)
  if (clash && clash.id !== editingId.value) {
    ui.showToast('已有同名菜品，换个名字吧')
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
      /*
       * 打上「用户改过」的标记。
       *
       * 没有它，这次保存的一切（菜名、标签、餐段、食材）都会在下一次
       * SEED_VERSION 升级时被种子数据静默覆盖 —— 加菜、调分类都会 +1。
       * 标记由 `seedPresets()` 读取：见到它就保留用户这份内容。
       */
      isEdited: true,
    })
    ui.showToast('已保存')
    /*
     * 保存后回详情页，用 back 而不是 replace。
     *
     * `router.replace('/recipes/:id')` 会把**编辑页那条历史**替换成详情页，
     * 于是历史栈里出现了两条一模一样的详情页：
     *   [recipes, detail, edit] --replace--> [recipes, detail, detail]
     * 后果是「返回」第一次退到的是另一条 detail，页面看起来完全没动
     * （实测：点返回后 hash 仍是 #/recipes/preset-001，history.length 也没变），
     * 用户以为按钮坏了，得再点一次才回到列表。
     *
     * 用 back() 就是老老实实退掉编辑页这一条，落回用户进来时那个详情页 ——
     * 这也是用户心里的模型：我点「编辑」进来，改完就退回原处。
     * 万一没有上一条（直接粘 /edit 链接打开），再兜底 replace 到详情页。
     */
    const st = window.history.state as { back?: string | null } | null
    if (st?.back) {
      router.back()
    } else {
      router.replace(`/recipes/${existing.id}`)
    }
  } catch {
    ui.showToast('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  /*
   * 必须 try/catch/finally。
   *
   * `dishStore.load()` 读 IndexedDB，会 reject（无痕模式、连接被 terminated、
   * 升级被别的标签页 blocked）。早先没有兜底，一旦 reject，下一行的
   * `loaded.value = true` 就永远执行不到 —— 而模板的「未找到」和「表单」
   * 两个分支都要求 `loaded`，于是页面只剩一个 TopBar，下面白茫茫一片，
   * 既没有提示也没有返回入口，而且没有任何东西会重试。
   */
  try {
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
    } else {
      notFound.value = true
    }
  } catch {
    ui.showToast('菜谱读取失败，请重试')
    notFound.value = true
  } finally {
    // 无论成功失败都要放行模板，否则就是一片空白
    loaded.value = true
  }
})
</script>

<template>
  <div class="page page--with-topbar page--no-nav">
    <TopBar title="编辑菜谱" fallback="/recipes" />

    <div v-if="loaded && notFound" class="card empty">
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
