<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useDishStore, useUiStore } from '@/stores'
import { CATEGORY_TAGS, FLAVOR_TAGS, MEAL_LABELS, type Dish } from '@/types'
import { candyClass } from '@/utils/common'
import { dishIcon } from '@/utils/dish-icon'
import DishCard from '@/components/DishCard.vue'
import DishActions from '@/components/DishActions.vue'

const router = useRouter()
const dishStore = useDishStore()
const ui = useUiStore()

const keyword = ref('')
const flavor = ref('')
const category = ref('')
const onlyFavorite = ref(false)

/**
 * 只看「已停用」。
 *
 * 这个开关是跟着**计数**一起从候选池迁移过来的（用户原话：
 * 「候选池去掉后，那个启停计数的功能没挪到菜谱页，修一下」）。
 *
 * 为什么要连开关一起搬、而不是只显示一个数字：候选池页原先的头一行是
 * 「全部 N / 已启用 N / 自建 N」三段筛选，计数和「看哪些」是同一件事。
 * 只搬数字的话，用户在菜谱页看到「停用 2 道」却没有任何办法找到那两道 ——
 * 这正是他早先对统计卡提过的意见：「作用是啥，要么多显示点，要么去掉，能跳转也行」。
 * 停用的菜默认混在 542 道里，翻一遍要滑十几屏，所以计数必须能点。
 */
const onlyDisabled = ref(false)

/**
 * 筛选行的展开状态。
 *
 * 手机上 12 个口味 chip 横着排一定超出屏幕。早先是整行 `overflow-x: auto`，
 * 超出部分只能靠横向滑动去够 —— 用户不知道右边还有东西，等于筛选项消失。
 * 现在默认只露「常用」的几个，剩下的收进一行可换行的「展开」区。
 */
const flavorExpanded = ref(false)
const categoryExpanded = ref(false)

/**
 * 「常用」取多少：按真实频次取前面几个，并且要保证「更多」挤得进同一行。
 *
 * 这些数字不是拍脑袋定的 —— 口味前 4 种（香/咸香/清淡/鲜）覆盖了
 * 518 道菜里的 700 多次命中，分类前 3 种（家常菜/减脂餐/疗养餐）覆盖了 546 次。
 *
 * 上限是版面算出来的：390px 宽下每行可用约 326px，
 * 「不限 + 5 个口味」正好 330px，把「更多 7 ▾」顶到第二行孤零零一个；
 * 取 4 个口味（230px）才轮到「更多」跟在同一行末尾。
 * 分类同理取 3 个。改这两个数之前先量一遍宽度。
 */
const FLAVOR_COMMON = 5
const CATEGORY_COMMON = 4

const flavorCommon: readonly string[] = FLAVOR_TAGS.slice(0, FLAVOR_COMMON)
const flavorRest: readonly string[] = FLAVOR_TAGS.slice(FLAVOR_COMMON)
const categoryCommon: readonly string[] = CATEGORY_TAGS.slice(0, CATEGORY_COMMON)
const categoryRest: readonly string[] = CATEGORY_TAGS.slice(CATEGORY_COMMON)

/**
 * 菜谱页列出的是「全部菜品」，与候选池同一份数据。
 *
 * 早先这里读独立的 recipes 表，内置的 224 道菜不在其中，
 * 于是候选池有菜、菜谱页却空空如也。现在一道菜一行，做法是它的字段。
 *
 * 不按「有没有做法」过滤：新加的菜可能还没写做法，
 * 但它确实是池里的菜，藏起来只会让用户以为「加了却没生效」。
 */
const source = computed(() => {
  // 收藏 × 停用 是交叉筛选：先按收藏缩范围，再按启用状态缩一次。
  // 两者互斥使用没意义（停用的菜也可以收藏），所以是 AND 而不是二选一。
  let list: readonly Dish[] = onlyFavorite.value ? dishStore.favorites : dishStore.dishes
  if (onlyDisabled.value) list = list.filter((d) => !d.isEnabled)
  return list
})

/**
 * 筛选项直接来自标签常量，不从当前数据里现算。
 *
 * 之前是扫 source 里出现过的 tag 再生成 chip，于是只看收藏（几道菜）时
 * 选项就只剩两三个，用户看到的就是「筛选项显示不全」。常量是全集，
 * 选中后没有结果由列表给出空态，不会让选项消失。
 *
 * 食材筛选去掉了：候选池已经有独立的食材页（按大类→小分类→食材三级走），
 * 菜谱页再放一行「水果/水产/肉禽」这种粗分桶，点下去筛选条件反而更含糊。
 */

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return source.value.filter((d) => {
    if (kw) {
      const hitName = d.name.toLowerCase().includes(kw)
      const hitIng = d.ingredientTags.some((i) => i.toLowerCase().includes(kw))
      if (!hitName && !hitIng) return false
    }
    if (flavor.value && !d.flavorTags.includes(flavor.value)) return false
    if (category.value && !d.categoryTags.includes(category.value)) return false
    return true
  })
})

const hasFilter = computed(() => Boolean(keyword.value.trim() || flavor.value || category.value))
const hasAnyRecipe = computed(() => dishStore.dishes.length > 0)
const favoriteCount = computed(() => dishStore.favorites.length)

/**
 * 启停计数（1.9.5 从候选池页迁过来）。
 *
 * 候选池页删掉时，它的「已启用 N」计数跟着一起没了 —— 用户报的
 * 「候选池去掉后，那个启停计数的功能没挪到菜谱页，修一下」就是这个。
 *
 * 两个数都要给出，因为只有其中一个说不清：只写「停用 2 道」看不出基数，
 * 只写「542 道」看不出有几道被关掉了。`disabledCount` 同时也是下面那枚
 * 「已停用」开关的徽标数字 —— 数字和入口是同一个东西的两面。
 */
const totalCount = computed(() => dishStore.dishes.length)
const enabledCount = computed(() => dishStore.enabledDishes.length)
const disabledCount = computed(() => totalCount.value - enabledCount.value)

/**
 * 卡片上改完启用 / 收藏之后。
 *
 * 这里**故意是空的**：列表 `filtered` 直接算自 `dishStore.dishes`，
 * store 换了对象，视图自己就更新了。早先那版要把新对象写回某个局部数组，
 * 是因为它自己另存了一份快照 —— 现在没有快照，也就没有要同步的东西。
 *
 * 留着这个命名明确的空函数而不是 `@toggled="() => {}"`：
 * 读代码的人会先问「改完状态不用处理吗」，这里能直接回答他。
 */
function onDishChanged(): void {}


function clearFilters(): void {
  keyword.value = ''
  flavor.value = ''
  category.value = ''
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
    </header>

    <div class="search">
      <span class="search__icon">🔍</span>
      <input v-model="keyword" class="search__input" type="search" placeholder="搜索菜名或食材" />
    </div>

    <div v-if="hasAnyRecipe" class="filters">
      <!--
        只看收藏改成一枚「开关胶囊」，紧贴结果条。

        早先它和「最近添加」「按菜名」挤在同一行排序按钮里，三个并排分不清
        谁是过滤谁是排序；那两个排序后来都删了（添加菜品的入口没了，
        createdAt 全都一样，「最近添加」永远等于原顺序），只剩它一个，
        再用「排序按钮组」的样式就名不副实了。
      -->
      <div class="resultbar">
        <div class="resultbar__left">
          <span class="resultbar__count">
            共 <strong>{{ filtered.length }}</strong> 道
            <template v-if="onlyFavorite">收藏</template>
            <template v-if="onlyDisabled">已停用</template>
          </span>
          <!--
            启停计数（1.9.5 从候选池迁来）。

            候选池页删掉时这个数字一起消失了，用户的原话是
            「候选池去掉后，那个启停计数的功能没挪到菜谱页，修一下」。

            写法上两个数都给：只说「停用 2 道」看不出基数，
            只说「542 道」看不出有几道被关掉了。全启用时说「全部启用」，
            比「停用 0 道」更像一句人话。
          -->
          <span class="resultbar__state">
            <template v-if="disabledCount">
              能转 {{ enabledCount }} 道 · 停用 {{ disabledCount }} 道
            </template>
            <template v-else>{{ totalCount }} 道全部启用</template>
          </span>
        </div>

        <div class="resultbar__toggles">
          <button
            type="button"
            class="favtoggle"
            :class="{ 'favtoggle--on': onlyFavorite }"
            :aria-pressed="onlyFavorite"
            @click="onlyFavorite = !onlyFavorite"
          >
            <span class="favtoggle__star" aria-hidden="true">★</span>
            只看收藏
            <span class="favtoggle__num">{{ favoriteCount }}</span>
          </button>
          <!--
            「已停用」只在真有停用的菜时出现：一个写 0 的开关是个死控件，
            点下去列表不变，反而让人以为坏了。徽标上的数字就是计数本身。
          -->
          <button
            v-if="disabledCount"
            type="button"
            class="favtoggle favtoggle--off"
            :class="{ 'favtoggle--off-on': onlyDisabled }"
            :aria-pressed="onlyDisabled"
            @click="onlyDisabled = !onlyDisabled"
          >
            <span class="favtoggle__dot" aria-hidden="true" />
            已停用
            <span class="favtoggle__num">{{ disabledCount }}</span>
          </button>
        </div>
      </div>

      <div class="filters__row">
        <span class="filters__label">菜品分类</span>
        <div class="filters__body">
          <div class="filters__chips">
            <button
              type="button"
              class="chip chip--reset"
              :class="{ 'chip--active': !category }"
              @click="category = ''"
            >
              不限
            </button>
            <button
              v-for="c in categoryCommon"
              :key="c"
              type="button"
              class="chip"
              :class="{ 'chip--active': category === c }"
              :aria-pressed="category === c"
              @click="category = category === c ? '' : c"
            >
              {{ c }}
            </button>
            <button
              v-if="categoryRest.length"
              type="button"
              class="chip chip--more"
              :class="{ 'chip--open': categoryExpanded || categoryRest.includes(category) }"
              :aria-label="categoryExpanded ? '收起分类筛选' : `展开其余 ${categoryRest.length} 个分类`"
              :aria-expanded="categoryExpanded"
              @click="categoryExpanded = !categoryExpanded"
            >
              <svg
                class="chip__arrow"
                :class="{ 'chip__arrow--up': categoryExpanded }"
                viewBox="0 0 12 12"
                width="10"
                height="10"
                aria-hidden="true"
              >
                <path
                  d="M2.5 4.5 6 8l3.5-3.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
          <div v-if="categoryExpanded" class="filters__chips filters__chips--rest">
            <button
              v-for="c in categoryRest"
              :key="c"
              type="button"
              class="chip"
              :class="{ 'chip--active': category === c }"
              :aria-pressed="category === c"
              @click="category = category === c ? '' : c"
            >
              {{ c }}
            </button>
          </div>
        </div>
      </div>

      <div class="filters__row">
        <span class="filters__label">口味</span>
        <div class="filters__body">
          <div class="filters__chips">
            <button
              type="button"
              class="chip chip--reset"
              :class="{ 'chip--active': !flavor }"
              @click="flavor = ''"
            >
              不限
            </button>
            <button
              v-for="f in flavorCommon"
              :key="f"
              type="button"
              class="chip"
              :class="{ 'chip--active': flavor === f }"
              :aria-pressed="flavor === f"
              @click="flavor = flavor === f ? '' : f"
            >
              {{ f }}
            </button>
            <button
              v-if="flavorRest.length"
              type="button"
              class="chip chip--more"
              :class="{ 'chip--open': flavorExpanded || flavorRest.includes(flavor) }"
              :aria-label="flavorExpanded ? '收起口味筛选' : `展开其余 ${flavorRest.length} 个口味`"
              :aria-expanded="flavorExpanded"
              @click="flavorExpanded = !flavorExpanded"
            >
              <svg
                class="chip__arrow"
                :class="{ 'chip__arrow--up': flavorExpanded }"
                viewBox="0 0 12 12"
                width="10"
                height="10"
                aria-hidden="true"
              >
                <path
                  d="M2.5 4.5 6 8l3.5-3.5"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.7"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </button>
          </div>
          <div v-if="flavorExpanded" class="filters__chips filters__chips--rest">
            <button
              v-for="f in flavorRest"
              :key="f"
              type="button"
              class="chip"
              :class="{ 'chip--active': flavor === f }"
              :aria-pressed="flavor === f"
              @click="flavor = flavor === f ? '' : f"
            >
              {{ f }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <div v-if="!hasAnyRecipe" class="card empty">
      <div class="empty__icon">📖</div>
      <p>还没有菜谱</p>
      <p class="small">在「食材」里挑几样食材，就能把喜欢的做法收进来</p>
      <router-link to="/ingredients" class="btn btn--soft btn--sm" style="margin-top: 14px">
        去挑食材
      </router-link>
    </div>

    <div v-else-if="!filtered.length" class="card empty">
      <div class="empty__icon">🔍</div>
      <p>{{ onlyFavorite ? '还没有收藏的菜' : '筛选无结果' }}</p>
      <p class="small">{{ onlyFavorite ? '点卡片右上角的星星就能收藏' : '换个关键词或清空筛选再试试' }}</p>
      <button
        v-if="hasFilter"
        type="button"
        class="btn btn--soft btn--sm"
        style="margin-top: 14px"
        @click="clearFilters"
      >
        清空筛选
      </button>
    </div>

    <div v-else class="list">
        <DishCard
          v-for="recipe in filtered"
          :key="recipe.id"
          class="recipe"
          :name="recipe.name"
          :icon="dishIcon(recipe.name, recipe.ingredientTags)"
          :flavor-tags="recipe.flavorTags"
          :category-tags="recipe.categoryTags"
          :meal-labels="recipe.mealTimes.map((m) => MEAL_LABELS[m])"
          :ingredients="recipe.ingredientTags"
          @click="router.push(`/recipes/${recipe.id}`)"
        >
          <template #action>
            <!--
              启用开关在收藏左边。原先它在「候选池管理」页上，
              而那一页列的就是这全部 542 道菜 —— 和菜谱页是同一份数据、同一批菜名，
              两页重复到只差这一个开关，所以候选池页删掉，开关搬到这里。

              整块抽成 DishActions：同样的「启用 ｜ 停用 + 收藏星」在转盘结果卡上
              也有一份，各写一遍就会一处改了另一处歪（用户指出过这个问题）。
            -->
            <DishActions
              :dish="recipe"
              removable
              @toggled="onDishChanged"
              @favorited="onDishChanged"
            />
          </template>
        </DishCard>
    </div>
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
  gap: 10px;
}

/*
 * 结果条：左边「共 N 道」，右边「只看收藏」开关。
 *
 * 只有这一行是过滤/计数，下面两行是筛选，视觉上分开一层，
 * 免得又变成早先那种「三个按钮并排、分不清谁是谁」。
 */
.resultbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

/*
 * 左侧：一行计数 + 一行启停状态。
 *
 * 两行而不是一行，是因为加起来放不进 390px 的一行：
 * 「共 542 道」约 62px、「能转 540 道 · 停用 2 道」约 132px、
 * 两枚开关各约 92px 和 74px，合计 360px + 三个间距 = 390px 以上，
 * 一定会折行，而且折出来的第二行只挂一枚开关，很难看。
 */
.resultbar__left {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.resultbar__count {
  font-size: 12px;
  color: var(--muted);
}

.resultbar__count strong {
  font-size: 14px;
  color: var(--primary);
  font-weight: 800;
}

/*
 * 启停状态行：11px、muted 色。
 *
 * 对比度按 --muted 在 --bg(#fff9f5) 上算约 4.6:1，过 AA。
 * 不用 --primary：这一行的作用是提供基数，不是催用户注意，
 * 而下面的两枚开关已经是粉色的，再抢一次就分不出主次。
 */
.resultbar__state {
  font-size: 11px;
  line-height: 15px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.resultbar__toggles {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.favtoggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 11px;
  border-radius: 15px;
  border: 1px solid rgba(201, 62, 96, 0.22);
  background: var(--card);
  color: var(--muted);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.favtoggle__star {
  font-size: 13px;
  line-height: 1;
  /* 原先写的是 rgba(201, 62, 96, 0.32)，压白底实测 **1.60:1** —— 
     这颗星是「只看收藏」这个筛选的唯一图标提示，淡到几乎看不见。
     装饰性图标也应有 3:1；改用 #d0607c（3.72:1），既保留「未激活」的轻，
     又不至于在千元机上完全消失。 */
  color: #d0607c;
  transition: color 0.15s ease;
}

.favtoggle__num {
  font-size: 11px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 8px;
  background: var(--fill);
  color: var(--muted);
  line-height: 15px;
}

.favtoggle--on {
  border-color: transparent;
  background: var(--accent-fill);
  color: var(--accent-ink);
  box-shadow: 0 4px 12px rgba(163, 44, 72, 0.16);
}

.favtoggle--on .favtoggle__star {
  color: var(--accent-ink);
}

.favtoggle--on .favtoggle__num {
  background: rgba(255, 255, 255, 0.26);
  color: #fff;
}

/*
 * 「已停用」开关：和「只看收藏」同一套形制，但**不抢粉色**。
 *
 * 停用是一个次要状态（多数人从不碰它），用灰描边区分层级；
 * 选中时给一层浅灰底而不是粉色渐变 —— 它表达的是「这些是不参与抽选的」，
 * 用一套「高亮 = 好消息」的粉色去说这件事是反的。
 *
 * 左侧小圆点是空心的，和 EnabledSwitch 里停用态的视觉一致：
 * 全站的「停用」都长这样，不需要在每处重新学一遍。
 */
.favtoggle--off {
  border-color: var(--border);
  background: var(--card);
  color: var(--ink-soft);
}

.favtoggle__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  flex-shrink: 0;
  opacity: 0.5;
  transition: opacity 0.15s ease;
}

.favtoggle--off-on {
  border-color: rgba(92, 75, 82, 0.28);
  background: var(--seg-fill);
  color: var(--ink-soft);
}

.favtoggle--off-on .favtoggle__dot {
  opacity: 1;
}

.favtoggle--off-on .favtoggle__num {
  background: rgba(255, 255, 255, 0.7);
  color: var(--ink-soft);
}

/*
 * 一组筛选 = 标题一行 + 选项一行。
 *
 * 早先是「左边固定 50px 标签列 + 右边 chips 换行」：标签列白白吃掉 50px，
 * 剩下的 300px 塞不下「5 个常用 chip + 更多 8」，于是「更多」永远掉到第二行，
 * 两组筛选各拖一条尾巴，看着像没对齐的补丁。
 * 标签移到上方独占一行后，chips 拿到整行 348px，两组都能一行排完，
 * 总高度还比原来（标签列 + 两行 chips）更矮。
 */
.filters__row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filters__label {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  line-height: 1.2;
}

.filters__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/*
 * 常用 chip 一行排开，超出就换行 —— 不再横向滚动。
 * 换行而不是横向滚动，是为了让「还有更多」这件事一直可见：
 * 滚出屏幕的选项用户根本不知道存在，而换行会把它们摆到眼皮底下。
 */
.filters__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.filters__chips--rest {
  padding-top: 2px;
  animation: chips-in 0.16s ease;
}

@keyframes chips-in {
  from {
    opacity: 0;
    transform: translateY(-3px);
  }
}

.filters__chips .chip {
  height: 28px;
  padding: 0 10px;
  font-size: 12px;
}

/*
 * 「不限」用中性字色，避免和右边一排具体选项抢注意力。
 * 字色不能是 --muted：它在加深后的 --chip-fill 上只有 3.9:1，够不着 4.5。
 * 用 --ink-soft 就回到 6.3:1，权重仍然比选中态低（选中是实心粉 + 白色描边）。
 */
.chip--reset {
  color: var(--ink-soft);
}

.chip--reset.chip--active {
  background: var(--primary-soft);
  color: var(--primary-dark);
}

/*
 * 「更多 N / 收起」不是筛选项，是一个开关 —— 所以不能长得像筛选项。
 *
 * 早先是虚线描边 + 粉字：虚线在实色 chip 堆里像「这里还缺一块」，
 * 和旁边圆润的糖果 chip 完全不是一套语言。现在改成浅粉实底、
 * 无描边、字重 700，跟 chip 同高但一眼能看出层级不同。
 */
/*
 * 「更多」只是一个箭头按钮。
 *
 * 早先写作「更多 8 ⌄」：占 69~76px，正好把一行里最后那点空间吃光，
 * 逼得后面的选项换行；而「更多」本身不是筛选项，带上文案还容易被当成
 * 一个叫「更多 8」的选项。缩成一个 28×28 的圆角方块之后，
 * 一行能多放一个真选项，它的角色也一眼就看懂了。
 */
.chip--more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  padding: 0;
  border-color: transparent;
  background: var(--primary-soft);
  color: var(--primary-dark);
}

.chip--more:active {
  transform: scale(0.96);
}

.chip--open {
  background: var(--accent-fill);
  color: var(--accent-ink);
}

/*
 * 「更多 / 收起」的箭头。
 *
 * 早先用的是字符 `▾`（U+25BE）：它跟着正文字体渲染，在不同机型上
 * 粗细、基线、留白全不一样，而且比旁边的字低半格 —— 看起来像掉了个标点。
 * 换成 svg 折线后，粗细和圆头由自己定，rotate 起来也不会糊。
 */
.chip__arrow {
  flex-shrink: 0;
  width: 11px;
  height: 11px;
  display: block;
  margin-top: 1px;
  transition: transform 0.16s ease;
}

.chip__arrow--up {
  transform: rotate(180deg);
}

.list {
  margin-top: 14px;
}

/*
 * 卡片本体是 <DishCard>，图标底托、标签配色、深色「最佳匹配」都在组件里。
 * 这里只剩列表项自己的两件事：间距，和按下时的一下回弹。
 */
.recipe {
  margin-bottom: 12px;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.15s ease;
}

.recipe:active {
  transform: scale(0.99);
  box-shadow: var(--shadow-lift);
}

/*
 * 收藏按钮。
 *
 * 视觉本体是全局的 `.favbtn`（见 style.css）：空心星 = 没收藏，满色渐变星 =
 * 已收藏。这里只负责卡片里的位置 —— 卡片右上有 2px 内缩，按钮要往外顶一点
 * 才和标题的左边缘对称，不然整张卡片看起来是往左歪的。
 */
.recipe__fav {
  margin: -4px -4px 0 0;
}
</style>
