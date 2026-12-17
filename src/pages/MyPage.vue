<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useDishStore, useUiStore } from '@/stores'
import PageHead from '@/components/PageHead.vue'
import ListRow from '@/components/ListRow.vue'

const dishStore = useDishStore()
const ui = useUiStore()

// 构建期常量，见 vite.config.ts 的 define 与 src/env.d.ts 的声明。
const version = __APP_VERSION__

/*
 * 时段问候语。1.12.0 起它**不再是页头标题** —— 页头标题按要求统一成「我的」，
 * 和其余四个 tab 页（食材 / 菜谱 / 买菜 / 转盘）的命名方式对齐。
 *
 * 问候语本身没删：它挪到页头副标题上，仍然在每天的第一次打开时给一句话。
 * 用户的原始要求是「我的是我的」，标题只留页面名，所以这里把
 * 问候语气息（早上好 / 夜深了）和原来的说明句拼在一起当副标题。
 */
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了，想吃点什么？'
  if (h < 11) return '早上好，今天吃点什么？'
  if (h < 14) return '中午好，今天吃点什么？'
  if (h < 18) return '下午好，今天吃点什么？'
  return '晚上好，今天吃点什么？'
})

onMounted(async () => {
  /*
   * 读失败要让用户知道，不能装作「你有 0 个收藏」。
   *
   * 这页的统计全是 computed 出来的，`load()` 一 reject 就停在空数组上，
   * 页面照样渲染成「0 收藏 / 0 道菜」—— 收藏了几十道菜的用户被告知一无所有，
   * 而且没有任何提示说明这是读取失败。所以失败时给一句 toast。
   */
  try {
    await dishStore.load()
  } catch {
    ui.showToast('数据读取失败，请下拉刷新重试')
  }
})

/* 最近收藏的那道菜；一个都没收时说一句怎么办，而不是留一片空白。 */
const latestFavorite = computed(() => {
  const list = dishStore.favorites
  if (!list.length) return '点卡片上的星收藏'
  return list.length === 1 ? list[0].name : `最近：${list[0].name}`
})

/*
 * 四个计数统一从 store 读，本页不自己推。
 *
 * 原来这里写着 `dishes.length - enabledDishes.length` 算停用数，
 * 菜谱页又照着算了一遍；收藏数也是两处各写一次。同一个数在两处推导，
 * 改了一处就漂 —— 而用户看到的是同一份数据的两个答案。
 */
const { totalCount, enabledCount, disabledCount, favoriteCount } = storeToRefs(dishStore)

/*
 * 收藏占比，用来给收藏卡配一条进度条。
 *
 * 只在有菜的时候算（分母不会是 0）；四舍五入到整数，
 * 99.6% 显示成 100% 没有意义，所以夹在 1~100 之间 —— 收藏了至少一道时
 * 不该出现「0%」这种看起来像没生效的数字。
 */
const favoriteRatio = computed(() => {
  if (!totalCount.value) return 0
  const pct = Math.round((favoriteCount.value / totalCount.value) * 100)
  if (!favoriteCount.value) return 0
  return Math.min(100, Math.max(1, pct))
})
</script>

<template>
  <div class="page">
    <!--
      页面头部统一走 PageHead（1.12.0）。

      这里原本是一块彩色渐变卡片（`.hero`，21px 问候 + 13px 说明），
      而另外三个 tab 页是透明底的标题行 —— 用户的原话是
      「几个页面的都不统一啊」。四页并排看，只有这一页有整块底色，
      于是它看起来像另一个 app 的首页。

      问候语保留为标题：它是这一页真正的 h1，也比「我的」两个字有信息量
      （顺手告诉用户现在几点、该想哪一顿）。变的只是字号和间距 ——
      现在四页的标题都是 22px / 800，副标题 13px / --muted。
    -->
    <!--
      副标题在 1.12.0 缩短了。

      原来写的是「吃这件事，交给运气，也交给你自己。数据只存在这台设备上。」
      —— 三十个字，在 390px 下一行放不下，折行后「上。」孤零零挂在第二行
      （页头因此比别人高 20px，四页并排看就是「没对齐」）。
      而且后半句「数据只存在这台设备上」在设置页已经有一整句更完整的
      「数据只存在这台设备上，不上传、不同步、不联网。」——
      同一句话在项目里说两遍，改一处就会和另一处对不上。
      这里只说「我的」这一页是什么，存储那句留给设置页。
    -->
    <PageHead title="我的" :subtitle="greeting" />

    <!--
      统计卡：1.9.5 从三格改成两格。

      原来第一格是「饮食记录」，跳 /logs。记录功能整体下架之后
      （用户的原话：「记录页没啥用，删掉」），这一格没有去处也没有数据，
      留着就是一个永远显示 0 的死格子。剩下两格如果继续用 `repeat(3, 1fr)`，
      右边会空出一条 —— 所以改成两列，并把卡片做厚一点。

      「厚」体现在三处，都是为了回答「这个数字跟我什么关系」：
        1. 数字放大到 26px，成为视觉主角；
        2. 每个数字配一个图标，扫一眼就知道是什么；
        3. 第三行给**当前状态**而不是重复标签 —— 收藏卡说最近收了哪道，
           候选卡说有几道被停用了。早先用户的原话是
           「作用是啥，要么多显示点，要么去掉，能跳转也行」。
      收藏卡还多一条细进度条：N 个收藏在 M 道菜里占多少，比单纯一个数字有信息量。
    -->
    <section class="stats">
      <router-link to="/recipes" class="stat card">
        <span class="stat__icon" aria-hidden="true">★</span>
        <span class="stat__num">{{ favoriteCount }}</span>
        <span class="stat__label">收藏菜谱</span>
        <span class="stat__hint">{{ latestFavorite }}</span>
        <span class="stat__foot">
          <span class="stat__bar">
            <span class="stat__bar-fill" :style="{ width: favoriteRatio + '%' }" />
          </span>
        </span>
      </router-link>

      <router-link to="/recipes" class="stat card">
        <span class="stat__icon" aria-hidden="true">◎</span>
        <span class="stat__num">{{ enabledCount }}</span>
        <span class="stat__label">能转的菜</span>
        <span class="stat__hint">{{ disabledCount ? `停用 ${disabledCount} 道` : '全部启用中' }}</span>
        <span class="stat__foot">
          <span class="stat__sub">共 {{ totalCount }} 道</span>
        </span>
      </router-link>
    </section>

    <section class="menu card">
      <ListRow to="/settings" icon="⚙️" label="设置" hint="安装 · 数据 · 关于" />
    </section>

    <p class="foot">所有数据只保存在这台设备本地，不上传、不同步、不联网推荐。</p>

    <!--
      版本号只在这里出现一次，用小字灰字放在页脚。
      不放在显眼位置：这是生活工具，用户不需要「查版本」；
      但装到手机上之后要能回答「我装的哪一版」，所以必须有。
      值由 vite.config.ts 的 define 从 package.json 注入，源码不硬编码。
    -->
    <p class="version">v{{ version }}</p>
  </div>
</template>

<style scoped>
/*
 * `.hero` / `.hero__greeting` / `.hero__desc` 三个类已删除（1.12.0）。
 *
 * 那是一块 24px 内边距的三色渐变卡，只有这一页有 —— 另外三个 tab 页
 * 都是透明底的标题行。四页并排看只有这页有整块底色，看起来像另一个 app。
 * 现在统一走 `PageHead`。
 */

/*
 * 两列等宽。用 1fr 1fr 而不是 auto-fit minmax：卡片数量是固定的两个，
 * 不需要响应式回退 —— 窄屏上两列仍然放得下（每列约 168px @390px）。
 */
.stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 14px;
}

.stat {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 14px 14px 12px;
  text-align: left;
  color: inherit;
  overflow: hidden;
  transition: transform 0.14s ease, box-shadow 0.14s ease;
}

.stat:active {
  transform: scale(0.97);
}

/* 两张卡各取一种糖果色，一眼分得开，又不会像两张彩色海报 */
.stat:nth-child(1) {
  background: linear-gradient(150deg, #fff5f7 0%, #ffffff 72%);
}

.stat:nth-child(2) {
  background: linear-gradient(150deg, #f2fbf6 0%, #ffffff 72%);
}

/*
 * 右上角的淡图标：只做「这是哪一类」的提示，不抢数字的注意力。
 *
 * 它是 aria-hidden 的纯装饰，WCAG 不为装饰要求对比度 —— 但 opacity 0.28
 * 压在白卡上实测只有 **1.50:1**，已经低到不是「淡」而是「脏」：
 * 缩略图上看着像卡面有一块没擦干净的印子。改成 0.5（2.12:1），
 * 仍然是全场最弱的元素，但「它是一颗星」这件事看得出来。
 */
.stat__icon {
  position: absolute;
  top: 10px;
  right: 12px;
  font-size: 15px;
  color: var(--primary);
  opacity: 0.5;
  line-height: 1;
}

.stat__num {
  font-size: 26px;
  font-weight: 800;
  line-height: 1.1;
  color: var(--primary-dark);
  letter-spacing: -0.5px;
}

.stat__label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-soft);
  margin-top: 2px;
}

/*
 * 第三行：当前状态。
 * 高 15px（10.5px 字 + 行高），两列宽度有限，长名字靠省略号收尾，
 * 不能换行 —— 一换行两张卡就不等高，下边缘参差。
 */
.stat__hint {
  display: block;
  width: 100%;
  font-size: 10.5px;
  line-height: 15px;
  height: 15px;
  color: var(--primary);
  margin-top: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/*
 * 卡片最底部那一行（进度条 / 「共 N 道」），固定 15px 高。
 *
 * 这一层单独存在是为了让两张卡**底部齐平**：收藏卡放进度条，候选卡放字数，
 * 两者高度相同。早先我把候选卡的字用 `margin-top: -7px` 硬顶上去追进度条，
 * 结果是「全部启用中」和「共 542 道」两行叠在一起糊成一团（实测截图可见）。
 * 现在各占一层 15px，不再靠负边距对齐。
 */
.stat__foot {
  display: flex;
  align-items: center;
  width: 100%;
  height: 15px;
  margin-top: 6px;
}

/* 收藏卡专属：占全部菜的比重。3px 的细条，竖直居中对齐 .stat__foot */
.stat__bar {
  display: block;
  width: 100%;
  height: 3px;
  border-radius: 99px;
  background: rgba(201, 62, 96, 0.12);
  overflow: hidden;
}

.stat__bar-fill {
  display: block;
  height: 100%;
  border-radius: 99px;
  background: var(--accent-fill);
  transition: width 0.3s ease;
}

/* 候选卡专属：与进度条同层同高的「共 N 道」说明 */
.stat__sub {
  display: block;
  width: 100%;
  font-size: 10.5px;
  line-height: 15px;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/*
 * `.menu__row` / `.menu__icon` / `.menu__label` / `.menu__hint` / `.menu__arrow`
 * 五个类已删除（1.12.0）—— 它们和 SettingsPage 的 `.row*` 是同一套东西的
 * 两份实现（min-height 52px、gap 10px、`+` 兄弟 1px 分隔线都逐字一样）。
 * 现在统一走 `ListRow.vue`。
 *
 * `.menu` 留着：它只管卡片内边距（4px 16px），是这一页的排版，
 * 和「一行长什么样」是两件事。
 */
.menu {
  padding: 4px 16px;
  margin-bottom: 14px;
}

.foot {
  text-align: center;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.7;
  padding: 8px 16px 0;
}

.version {
  text-align: center;
  font-size: 11px;
  color: var(--muted);
  opacity: 0.72;
  padding: 6px 0 2px;
  letter-spacing: 0.4px;
}
</style>
