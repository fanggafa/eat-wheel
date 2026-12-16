<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { INGREDIENT_GROUPS } from '@/db/knowledge'
import { type CatalogEntry, ingredientList } from '@/db/catalog'
import { useDishStore, useUiStore } from '@/stores'
import { candyClass } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'
import { recommendByIngredients } from '@/utils/ai'
import FavoriteStar from '@/components/FavoriteStar.vue'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

/**
 * 三级分类：大类（顶部横排）→ 小分类（左栏竖排）→ 食材（右侧网格）。
 *
 * 为什么是三级：这一页要同时接住两种想法 ——「想吃点肉还是吃点菜」（大类）
 * 和「就想吃虾」（具体食材）。两级时左栏只有 8 个分组、90 种食材一屏铺完，
 * 找虾得在「水产」里逐条扫；而且「猪肝」「牛腩」这类词没有位置，
 * 只能笼统记成「猪肉」「牛肉」—— 于是「菠菜猪肝汤」的食材被记成「菠菜/猪肉」，
 * 分类里自然只剩猪肉。三级之后大类和具体食材各归其位，不会再互相顶替。
 */
const search = ref('')
const selected = ref<string[]>([])

/**
 * 搜索结果按「大类 → 小分类」重新组织，没有命中的直接不出现。
 * 搜索时顶部大类栏跟着收敛 —— 否则会点到一个大类却是空面板。
 */
const tree = computed(() => {
  const kw = search.value.trim().toLowerCase()
  const hit = (item: string): boolean => !kw || item.toLowerCase().includes(kw)
  return INGREDIENT_GROUPS.map((group) => ({
    title: group.title,
    sub: group.sub
      .map((s) => ({ title: s.title, items: s.items.filter(hit) }))
      .filter((s) => s.items.length > 0),
  })).filter((g) => g.sub.length > 0)
})

const activeGroup = ref(INGREDIENT_GROUPS[0].title)
const activeSub = ref(INGREDIENT_GROUPS[0].sub[0].title)

/** 当前大类下的小分类（左栏） */
const subs = computed(() => tree.value.find((g) => g.title === activeGroup.value)?.sub ?? [])

/** 当前小分类里的食材（右侧网格） */
const items = computed(() => subs.value.find((s) => s.title === activeSub.value)?.items ?? [])

/*
 * 搜索或大类变化时收敛选中项，否则会出现
 * 「顶部高亮的是肉禽，左栏却停在上一次的水果」「右栏空面板」这类错位。
 */
watch(
  tree,
  (next) => {
    if (!next.length) return
    if (!next.some((g) => g.title === activeGroup.value)) {
      activeGroup.value = next[0].title
    }
    const g = next.find((x) => x.title === activeGroup.value)
    if (g && !g.sub.some((s) => s.title === activeSub.value)) {
      activeSub.value = g.sub[0].title
    }
  },
  { immediate: true },
)

/** 切大类时把左栏重置到第一个小分类，不然会停在上一个大类的小分类上 */
function pickGroup(title: string): void {
  activeGroup.value = title
  const g = tree.value.find((x) => x.title === title)
  if (g?.sub.length) activeSub.value = g.sub[0].title
}

/** 某个小分类里已选中的数量，用来在左栏角标提示（不点进去也知道那边挑过了） */
function pickedCount(items2: string[]): number {
  return items2.filter((item) => selected.value.includes(item)).length
}
/*
 * 这里原来还有「口味 / 分类」两排筛选项，与菜谱页完全重复。
 *
 * 食材页的入口问题是「我有什么」，菜谱页才是「我要找什么」——
 * 把口味和分类搬到这里，等于让用户先跳过一道和菜谱页一样的门，
 * 而真正该问的「盒子里有几样东西」反而被压在下面。
 * 现在这一页只做一件事：选食材 → 出推荐 → 点进详情看做法。
 */
const savingName = ref('')

const SCENARIOS = [
  { label: '冰箱里有鸡蛋和番茄', items: ['鸡蛋', '番茄'] },
  { label: '下班只想快点搞定', items: ['面条', '鸡肉'] },
  { label: '清淡一点养养胃', items: ['豆腐', '西兰花', '牛奶'] },
]

const recommendations = computed<CatalogEntry[]>(() => {
  if (!selected.value.length) return []
  return recommendByIngredients(selected.value)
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
 * 池里一定有这条（catalog 全量灌进 dishes 了），找不到只可能是种子还没跑完 ——
 * 这时候不再现建一条：自建菜品没有 catalog 的分类和食材，进来就是个找不着的孤儿。
 */
async function collect(entry: CatalogEntry): Promise<void> {
  if (savingName.value) return
  savingName.value = entry.name
  try {
    await dishStore.load()
    const dish = dishStore.byName(entry.name)
    if (!dish) {
      ui.showToast('数据还没准备好，稍后再试')
      return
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
 * 推荐卡片上明明写着做法，点进去却跳候选池，是说不通的；
 * 如果池里确实没有（种子没跑完），退回食材页顶部而不是现建一条空菜谱。
 */
async function openRecipe(entry: CatalogEntry): Promise<void> {
  await dishStore.load()
  const dish = dishStore.byName(entry.name)
  if (!dish) {
    ui.showToast('数据还没准备好，稍后再试')
    return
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
    <!--
      三级导航，对齐生鲜 App 的分类页：
        顶部横排是大类（肉禽 / 水产 / 蔬菜 …），
        左栏竖排是这个大类下的小分类（猪牛羊 / 禽类 / 加工肉），
        右侧是这个**小分类**里的食材。
      早先是两级（左栏大类 + 右栏该类全部食材），「猪肝」「牛腩」这类
      具体食材只能笼统归成「猪肉」「牛肉」，分类自然不对。
    -->
    <section class="groups">
      <template v-if="tree.length">
        <div class="cats" role="tablist" aria-label="食材大类">
          <button
            v-for="group in tree"
            :key="group.title"
            type="button"
            role="tab"
            class="cats__item"
            :class="{ 'cats__item--active': group.title === activeGroup }"
            :aria-selected="group.title === activeGroup"
            @click="pickGroup(group.title)"
          >
            {{ group.title }}
          </button>
        </div>

        <div class="body">
          <div class="rail" role="tablist" aria-label="食材小分类">
            <button
              v-for="sub in subs"
              :key="sub.title"
              type="button"
              role="tab"
              class="rail__item"
              :class="{ 'rail__item--active': sub.title === activeSub }"
              :aria-selected="sub.title === activeSub"
              @click="activeSub = sub.title"
            >
              {{ sub.title }}
              <span v-if="pickedCount(sub.items)" class="rail__dot">{{ pickedCount(sub.items) }}</span>
            </button>
          </div>

          <div class="pane">
            <div class="pane__head">
              <span class="pane__title">{{ activeSub }}</span>
              <span class="pane__count">{{ items.length }} 种</span>
            </div>
            <div class="chips">
              <button
                v-for="item in items"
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
      </template>

      <div v-else class="empty">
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
          <p class="small">可以少选一种食材再试试</p>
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
            <span class="recipe__emoji">{{ dishIcon(recipe.name, ingredientList(recipe)) }}</span>
            <div class="recipe__title">
              <div class="recipe__name-row">
                <h3>{{ recipe.name }}</h3>
                <span v-if="index === 0" class="badge">最佳匹配</span>
              </div>
              <div class="recipe__tags">
                <span v-for="f in recipe.flavors.split('/')" :key="f" class="tag" :class="candyClass(f)">{{ f }}</span>
                <span v-for="c in recipe.categories.split('/').filter(Boolean)" :key="c" class="tag">{{ c }}</span>
                <span class="tag">{{ mealText(recipe.meals) }}</span>
              </div>
            </div>
            <button
              type="button"
              class="fav favbtn"
              :class="{ 'favbtn--on': isSaved(recipe.name) }"
              :disabled="savingName === recipe.name"
              :aria-label="isSaved(recipe.name) ? '已收藏' : '收藏菜谱'"
              :aria-pressed="isSaved(recipe.name)"
              @click.stop="collect(recipe)"
            >
              <FavoriteStar :on="isSaved(recipe.name)" />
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
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--fill);
  border-radius: 16px;
  padding: 10px;
}

/* 顶部大类：横排可横向滑动。6 个大类在 390px 宽下能排下，
   但字号放大或窄机型会挤，横滑比换行更稳，也不会撑高首屏。 */
.cats {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
  padding: 2px 2px 4px;
}

.cats::-webkit-scrollbar {
  display: none;
}

.cats__item {
  flex: 0 0 auto;
  padding: 8px 15px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.5);
  white-space: nowrap;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

/* 选中的大类用实心主色。它是这一页范围最大的锚点，
   留在浅底上会和下面左栏的选中项抢注意力。 */
.cats__item--active {
  background: var(--primary);
  border-color: transparent;
  color: #fff;
  font-weight: 700;
}

/* 下面这段才是「左栏小分类 + 右栏食材」两栏 */
.body {
  display: grid;
  /* 左栏多给 6px：左边框 + 内边距 + 选中竖条之后，
     78px 只剩 58px 给文字，「豆制品」会被压到换行。 */
  grid-template-columns: 84px 1fr;
  gap: 8px;
  align-items: start;
}

/*
 * 左栏做成一张独立的白卡。
 *
 * 早先左栏就是一列漂在浅粉底上的灰字，右栏是两列白 chip ——
 * 左栏看着像说明文字而不是可点的分类，两栏也不像同一个组件。
 * 现在左栏自己有底有边，和右栏的 chip 处在同一次元里。
 */
.rail {
  display: flex;
  flex-direction: column;
  gap: 2px;
  position: sticky;
  top: 10px;
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.5);
  border-radius: 14px;
  padding: 4px;
}

.rail__item {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 40px;
  /* 左内边距多留 10px 给选中态的竖条，右内边距烧掉角标位置，
     文字区域才不会被角标挤成两行（「豆制品」三个字也要一行放得下）。 */
  padding: 8px 14px 8px 10px;
  border-radius: 10px;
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
  height: 16px;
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

/* 右栏标题：让「当前在看哪个小分类」有明确的落点。
   早先右栏直接就是一片 chip，切左栏后只能靠 chip 内容反推现在在哪一组。 */
.pane__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 2px 2px 8px;
}

.pane__title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}

.pane__count {
  font-size: 11px;
  color: var(--muted);
}

.pane .chip {
  justify-content: center;
  width: 100%;
  min-height: 40px;
  padding: 6px 8px;
  font-size: 13px;
  /* 外层已经是浅糖果底，chip 用白底才分得出来；
     选中态仍走全局 .chip--active（树莓软底），不会被这条盖掉。 */
  background: var(--card);
  /* 白卡落在浅粉底上会糊，给一层极淡的粉边把格子框出来 */
  border-color: rgba(249, 185, 200, 0.5);
  /* 长食材名（千页豆腐）折行也别顶出格子 */
  overflow-wrap: anywhere;
  line-height: 1.25;
}

/*
 * 奇数个食材（肉禽·猪肉 9 个）时最后一项会占左半格、右边空着。
 * 试过让它 `grid-column: 1 / -1` 横跨两列收边 —— 结果一个「猪蹄」拉成整行宽，
 * 比旁边每格大一倍，看着像点错了。空半格就空着，格子宽度保持一致才对。
 */

.group {
  margin-bottom: 8px;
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

/*
 * 收藏按钮用全局 `.favbtn`（见 style.css），这里只处理深色「最佳匹配」卡。
 *
 * 深色卡上粉色底圈会糊成一团，所以换成半透明白底 + 浅桃色星；
 * 已收藏时让它保持满色渐变 —— 那一格是整页唯一的彩色锚点，
 * 盖成半透明反而看不出「这颗已经收藏过了」。
 */
.recipe--featured .fav {
  border-color: rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.14);
  color: var(--candy-peach);
}

.recipe--featured .fav.favbtn--on {
  border-color: transparent;
  background: linear-gradient(135deg, #ff9db4, var(--primary));
  color: #fff;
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

/* 收藏按钮的位置在这儿，视觉本体是全局 `.favbtn`。 */
.fav {
  flex-shrink: 0;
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
