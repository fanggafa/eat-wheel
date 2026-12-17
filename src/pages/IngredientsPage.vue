<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { INGREDIENT_GROUPS } from '@/db/knowledge'
import { type CatalogEntry, ingredientList } from '@/db/catalog'
import { useDishStore, useUiStore } from '@/stores'
import { candyClass } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'
import { ingredientGroupIcon } from '@/utils/ingredient-icon'
import { recommendByIngredients } from '@/utils/ai'
import { useDishActions } from '@/composables/useDishActions'
import FavoriteButton from '@/components/FavoriteButton.vue'
import DishCard from '@/components/DishCard.vue'
import PageHead from '@/components/PageHead.vue'
import SearchBox from '@/components/SearchBox.vue'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()
const { toggleFavorite } = useDishActions()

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

/**
 * 某个大类下一共多少种食材（所有小分类加起来）。
 *
 * 数字挂在左侧筛选卡上，而不是右栏顶部另起一行「猪肉 9 种」——
 * 那行既占垂直空间，又和左栏的「猪肉」重复了一次，说完还得再往下看 chip。
 * 数量挨着名字，扫一眼就知道这一格有多少东西，点进去之前就有预期。
 */
function groupCount(title: string): number {
  const g = tree.value.find((x) => x.title === title)
  return g ? g.sub.reduce((n, s) => n + s.items.length, 0) : 0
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

/**
 * 推荐结果。
 *
 * 用 watch + 异步取数而不是 computed：菜谱表是动态 import 的大 chunk
 * （约 480 KB），首次选中食材时才下载。computed 只能是同步的，
 * 所以这里把结果放进 ref，用一次性标记避免重复打分。
 */
const recommendations = ref<CatalogEntry[]>([])
let recommendSeq = 0

watch(
  selected,
  async (picked) => {
    const seq = ++recommendSeq
    if (!picked.length) {
      recommendations.value = []
      return
    }
    const result = await recommendByIngredients(picked)
    // 期间用户又改了选择，这次结果已经过期，丢弃
    if (seq !== recommendSeq) return
    recommendations.value = result
  },
  { immediate: true, deep: true },
)

/**
 * 卡片上只露前两步做法。
 *
 * 这里是「推荐」不是「菜谱」——用户要判断的是「这道菜用得上我这几样东西吗」，
 * 前两步足够看出主料下锅的顺序。五步全铺开，一张卡就从 150px 涨到 300px，
 * 一屏只看得到两道的半张，和这一轮「省卡片高度来显示推荐菜品」正相反。
 * 完整做法在详情页（`/recipes/:id`），卡片底部那条「查看完整做法 ›」就是入口。
 */
function stepPreview(steps: string): string {
  return steps.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 2).join('\n')
}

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
    // 写库 + 提示文案统一在 useDishActions，这里只负责「先把 catalog 条目对到 Dish」
    await toggleFavorite(dish)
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
    <!-- 页面头部统一走 PageHead（1.12.0），字号/间距只在那里定义一次。 -->
    <PageHead title="食材" subtitle="挑出冰箱里有的，看看今天能做什么" />

    <!-- 搜索框统一走 SearchBox（1.12.0），和菜谱页共用一套。 -->
    <SearchBox v-model="search" placeholder="搜索食材，如 鸡蛋 / 番茄" label="搜索食材" />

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
            <!--
              大类图标。
              七个药丸之前全是纯文字，扫一眼分不出哪个是哪个，只能逐个读字。
              图标放在最左、文字居中、数量最右，三个信息各占一个位置，
              不再挤成「肉禽43」一坨。
            -->
            <span class="cats__icon" aria-hidden="true">{{ ingredientGroupIcon(group.title) }}</span>
            <span class="cats__label">{{ group.title }}</span>
            <span class="cats__num">{{ groupCount(group.title) }}</span>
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
              {{ sub.title }}<span class="rail__num">{{ sub.items.length }}</span>
              <!-- 已选中的角标压在最右，和数量分开，两种数字不会看混 -->
              <span v-if="pickedCount(sub.items)" class="rail__dot">{{ pickedCount(sub.items) }}</span>
            </button>
          </div>

          <div class="pane">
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
          推荐菜品 <small>{{ recommendations.length }} 道</small>
        </h2>

        <div v-if="!recommendations.length" class="empty">
          <div class="empty__icon">🥲</div>
          <p>这个组合暂时没有合适的菜品</p>
          <p class="small">可以少选一种食材再试试</p>
        </div>

        <DishCard
          v-for="(recipe, index) in recommendations"
          :key="recipe.name"
          class="recipe"
          :class="{ 'recipe--featured': index === 0 }"
          :name="recipe.name"
          :icon="dishIcon(recipe.name, ingredientList(recipe))"
          :flavor-tags="recipe.flavors.split('/').filter(Boolean)"
          :category-tags="recipe.categories.split('/').filter(Boolean)"
          :meal-labels="[mealText(recipe.meals)]"
          :badge="index === 0 ? '最佳匹配' : ''"
          :featured="index === 0"
          role="button"
          tabindex="0"
          @click="openRecipe(recipe)"
          @keydown.enter="openRecipe(recipe)"
        >
          <template #action>
            <!--
              收藏星统一用 FavoriteButton（和菜谱卡、转盘结果卡、详情页同一颗）。
              这里不能用 DishActions：那张卡还要「启用 ｜ 停用」，
              而食材页推荐的是 catalog 条目，收藏前才异步对到池里的 Dish ——
              启用状态此刻根本不存在。所以只要星，不要开关。
            -->
            <FavoriteButton
              :on="isSaved(recipe.name)"
              :flat="index === 0"
              :disabled="savingName === recipe.name"
              :label="isSaved(recipe.name) ? '已收藏' : '收藏菜谱'"
              @click="collect(recipe)"
            />
          </template>

          <p class="recipe__steps">{{ stepPreview(recipe.steps) }}</p>
          <!--
            食材和「查看完整做法」并成一行：食材靠左、入口靠右。
            原来入口独占一行，一张卡白吃 26px 高度（含 margin），
            而这一轮的目标是省高度多露一道菜 —— 它又不是主操作，
            没有理由占一整行。用 margin-left:auto 顶到右边，
            而不是给一个假的两列 grid：食材可能很短，grid 会留一段空隙。
          -->
          <div class="recipe__foot">
            <p v-if="recipe.ingredients" class="recipe__ings">
              <span class="small">主要食材：</span>{{ recipe.ingredients.split('/').join('、') }}
            </p>
            <p class="recipe__more">查看完整做法 ›</p>
          </div>
        </DishCard>
      </section>
    </template>
  </div>
</template>

<style scoped>
/*
 * `.page-head` 的三个类已经搬进 `PageHead.vue`（1.12.0）。
 * 之前这里和 `RecipesPage.vue` 各存了一份一模一样的 22px/800 + 13px/--muted，
 * 改一处就得记得改两处 —— 现在只留组件里那一份。
 */

/*
 * `.search` / `.search__icon` / `.search__input` 三个类已删除（1.12.0）
 * —— 它们和 RecipesPage 里那份逐字相同（连 16 行 CSS 都是复制的），
 * 现在统一走 `SearchBox.vue`。
 */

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
/*
 * 六个大类铺成 4 × 2（1.9.5 从 3 × 2 改来）。
 *
 * 起因是用户要「省卡片高度来显示推荐菜品」—— 3 列时它占 86px（两行 37px + 间距），
 * 改 4 列后仍是两行但每格窄 26px，高度不变；真正省下来的高度在下面：
 * 4 列能放下 6 个，剩下 2 格空间给以后加的大类，不再一加就变三行。
 * 量过：390px 下每格 81px，「肉禽 31」「蔬菜 60」这类两字名 + 两位数仍然一行放得下，
 * e2e 里有一条逐个大类量 scrollWidth > clientWidth 的断言守着这件事。
 *
 * 早先为什么是 3 列：加上数量之后每个按钮宽了 20px 左右，
 * 六项横排总共 481px，而可视宽度只有 338px —— 「主食」「水果」会有一半露在屏幕外。
 * 换成网格之后六项一次看全。
 */
.cats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  padding: 2px 2px 4px;
}

.cats__item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  /*
   * 左右内边距是 4px 而不是 6px：四列一行，一列只有 ~79px，
   * 「调料」+ 「112」加一个图标正好顶到边。原来 6px 时实测
   * 「调料 112」的数字已经压出药丸右缘了。
   */
  padding: 9px 4px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  background: var(--card);
  border: 1px solid rgba(249, 185, 200, 0.5);
  white-space: nowrap;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

/*
 * 大类图标。
 *
 * emoji 比正文略小一点点（13px 对 13px 正文，视觉上因为 emoji 自带留白
 * 会显得更饱满）。试过 14px：一排放七个，图标抢过了文字。
 *
 * `line-height: 1` 是必须的：emoji 默认行高会把它顶得比文字高，
 * 药丸的上下内边距就不对称了。
 *
 * `flex: 0 0 auto` 防止「调料 112」这种长组合把图标压扁。
 */
.cats__icon {
  flex: 0 0 auto;
  font-size: 13px;
  line-height: 1;
}

/*
 * 分类名**永远不许截断**。
 *
 * 「调料」被压成「调…」比不显示图标糟糕得多 —— 图标是装饰，名字是功能。
 * 所以这里是 `flex: 0 0 auto`，宁可把数量挤小也不动名字。
 */
.cats__label {
  flex: 0 0 auto;
}

/* 选中的大类：浅糖果底 + 深莓字（1.9.8）。
   它仍是这一页范围最大的锚点，但不再是全页最深的一块 ——
   用户明确要「浅」，深色块留给主按钮。 */
.cats__item--active {
  background: var(--accent-fill);
  border-color: transparent;
  color: var(--accent-ink);
  font-weight: 700;
}

/*
 * 大类后面的数量。
 *
 * 未选中时是浅灰小字，选中时跟按钮文字一起反白但压到 0.72 透明 ——
 * 数字是辅助信息，不能和「肉禽」两个大字同等份量；
 * 完全不显示又不行：点进去之前得知道这一类里到底有多少东西。
 */
.cats__num {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  font-size: 10px;
  font-weight: 600;
  opacity: 0.55;
  /*
   * 三位数（调料 112）是这一排最长的组合：一列只有 ~77px，
   * 图标 13px + 名字 26px + 间距 8px 之后只剩 ~30px 给数字。
   * 11px 时「112」正好压到右圆角的弧线上、视觉上像被切掉半个，
   * 降到 10px 再收紧字距才落进安全区。实测 7 个按钮都是 77/77，
   * 没有溢出也没有截断。
   */
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.3px;
}

.cats__item--active .cats__num {
  opacity: 0.72;
}

/* 下面这段才是「左栏小分类 + 右栏食材」两栏 */
.body {
  display: grid;
  /*
   * 左栏宽度：**固定 112px**，不随小分类名字长短变化。
   *
   * 这里试过两版才对：
   *   · 一开始写死 `84px` —— 那是照着**三个字**的小分类调的，
   *     四个字的「常见水果」差 1px，五个字的「瓜果茄豆 14」「米面粉条 11」
   *     数字直接越出卡片 3px（用户截图指出）。
   *   · 接着改成 `minmax(84px, max-content)` —— 溢出没了，但左栏变成
   *     三字 86 / 四字 99 / 五字 106，**切大类时整栏宽度会跳**，
   *     右栏 chip 跟着重排。用户又指出：「这框左右应该固定大小啊，
   *     不能字体长度不一样，就又大又小的」。
   *
   * 所以现在取两者对的那一半：宽度固定，数值按**最长的小分类**留足。
   * 实测「瓜果茄豆 14」需要 rail 106px（item 96 刚好装下），
   * 这里给 112px，留 6px 余量。所有大类切换时左栏纹丝不动。
   *
   * 代价是左栏比原来宽 28px，右栏两列 chip 各窄 14px —— 量过，
   * 「猪里脊」「西红柿」这类两三个字的食材仍然一行放得下，没有变差。
   *
   * 以后往 `INGREDIENT_GROUPS` 里加更长的小分类怎么办：
   * `scripts/e2e-check.mjs` 里有一条断言逐个大类量 `scrollWidth > clientWidth`，
   * 装不下会直接报出是哪一个大类的哪一个名字，照着调这个常量即可 ——
   * 不用任何人靠肉眼记住「这里对宽度敏感」。
   */
  grid-template-columns: 112px 1fr;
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
  /* 左内边距多留 10px 给选中态的竖条；右内边距是给数字和角标留的呼吸空间。 */
  padding: 8px 14px 8px 10px;
  border-radius: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  text-align: left;
  line-height: 1.3;
  /*
   * 名字永远一行。
   *
   * 宽度不在这里争 —— `.body` 的左栏是固定 112px，这一条跟着父级走。
   * 中间那版曾用 `min-width: max-content` 让条目按内容撑宽，结果整栏跟着名字
   * 长短变大变小（用户：「不能字体长度不一样，就又大又小的」）。
   * 固定宽度下容积是够的：条目可用 96px，最长的「瓜果茄豆 + 14」正好 96px。
   * 装不下会怎样：`e2e-check.mjs` 有一条逐个大类量 `scrollWidth > clientWidth`
   * 的断言，会指名道姓报出是哪个大类哪个名字 —— 那时候调 `.body` 的 112px，
   * 而不是让这一条自己撑开去破坏对齐。
   */
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}

/* 选中态用浅糖果底 + 左侧一条树莓竖条，比整块反白更轻，不会抢右侧内容 */
/*
 * 左栏小分类的数量，贴在名字后面。
 *
 * 早先右栏顶部有一行「猪肉 9 种」，把当前小分类名和数量又重复了一遍 ——
 * 左栏刚刚点过的「猪肉」在上面原样再出现一次，白占一行高度。
 * 数字挪到这里之后，右栏只剩 chip，一屏能多放一排食材。
 */
.rail__item .rail__num {
  margin-left: auto;
  padding-left: 6px;
  font-size: 11px;
  font-weight: 600;
  opacity: 0.5;
  /* 数字也不许被压：两位数（「14」「11」）被裁成「1」比整栏宽几像素糟得多 */
  flex-shrink: 0;
}

.rail__item--active .rail__num {
  opacity: 0.75;
}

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
 * 右栏选项改成三列等宽网格（1.9.5 从两列改来）。
 *
 * 用户要「右区具体类目改成 3 列」，目的是省卡片高度去显示推荐菜品：
 * 猪肉 9 个食材两列要 5 行（232px），三列 3 行（140px），
 * 一屏就多出一个推荐卡的位置。
 *
 * 三列可用宽度：右栏 218px − 2 个 8px 间距 = 202，每格 67px。
 * 三个字的最长食材「五花肉」13px 字号约 39px + 左右 padding 16px = 55px，余 12px；
 * 更长的「千页豆腐」(4 字 ≈ 52px + 16 = 68px) 放不进 67px，
 * 所以下面保留 `overflow-wrap: anywhere`，它折成两行而不是溢出格子 ——
 * 折行的是个例，比整页降级回两列值得。
 *
 * 用 flex-wrap 时 chip 是「按文字长度挤在一起」的，7 个食材会挤成 3 行参差的小标签；
 * 等宽网格之后每个选项占同样大小，点击区域也更大。
 */
.pane .chips {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.pane .chip {
  justify-content: center;
  width: 100%;
  /* 40 → 36px（1.9.5）：三列之后每个 chip 更窄，40px 高会显得又瘦又长；
     36px 仍在可点范围（WCAG 2.5.8 要求 24px 以上），一行省 4px，
     猪肉 3 行就是 12px。 */
  min-height: 36px;
  padding: 5px 6px;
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

/*
 * 卡片本体现在是 <DishCard>，深色「最佳匹配」和标签配色都在组件里。
 *
 * 这一页只留三样页面自己的东西：整卡可点的手感、步骤 / 食材行的排版、
 * 以及深色卡上那枚收藏星 —— 深色底上粉色圆底会糊成一团，
 * 换半透明白底 + 浅桃色星才分得清；已收藏仍保持满色渐变，
 * 那一格是整页唯一的彩色锚点，盖成半透明就忘了它已经收藏过。
 */
.recipe {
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

/*
 * 这里原本还有 `.recipe--featured .fav` 和 `.recipe--featured .fav.favbtn--on`
 * 两组覆盖（1.12.0 删除）。
 *
 * 它们干的事和 `FavoriteButton` 的 `flat` 变体**一模一样**：
 * 半透明白底 + `rgba(255,255,255,0.24)` 描边 + 蜜桃色星，
 * 收藏后换成 `--accent-fill` / `--accent-ink`。
 * 也就是说，同一个外观在项目里写了两遍 —— 组件里一遍、这里再覆盖一遍，
 * 而模板明明已经传了 `:flat="index === 0"`。改组件里的样式不会影响这里，
 * 改这里也不会影响转盘和菜谱页，两边迟早会走岔。
 *
 * 现在只有组件里那一份。想调深色底上收藏星的样子，去改 `FavoriteButton.vue`。
 */

/* 收藏按钮的位置在这儿，视觉本体是全局 `.favbtn`。 */
.fav {
  flex-shrink: 0;
}

.recipe__steps {
  font-size: 13px;
  color: var(--ink-soft);
  line-height: 1.6;
  margin-top: 10px;
  /*
   * 一行一步。`steps` 里存的是换行分隔的步骤串，但 <p> 默认折叠换行 ——
   * 不写这一条，五步会挤成一整段（截图里就是一大坨字）。
   * pre-line 而不是 pre-wrap：保留换行、但允许自动折行，长句子才不会顶出卡片。
   */
  white-space: pre-line;
}

.recipe--featured .recipe__steps,
.recipe--featured .recipe__ings {
  color: #ecd9dd;
}

.recipe__ings {
  font-size: 12px;
  color: var(--muted);
  /* 食材可能很长（五花肉 / 豆角 / 干辣椒…），入口必须留在右边不被挤走 */
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/*
 * 食材在左、入口在右，同一行。
 * 基线对齐：两边字号不同（12 / 12），用 flex-end 而不是 center ——
 * 中文没有下伸部，「底边对齐」看起来比「居中」更稳。
 */
.recipe__foot {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-top: 6px;
}

.recipe__more {
  font-size: 12px;
  font-weight: 600;
  color: var(--primary-dark);
  /* 顶到最右；食材再长也先压食材那一侧 */
  margin-left: auto;
  flex-shrink: 0;
  white-space: nowrap;
}

.recipe--featured .recipe__more {
  color: #f9b9c8;
}
</style>
