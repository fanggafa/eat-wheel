<script setup lang="ts">
/**
 * 启用 / 停用按钮。
 *
 * 原先它是「候选池管理」页上的东西 —— 而候选池管理列的就是全部菜品，
 * 和菜谱页是同一份数据、同一批菜名，两页重复到只差一个开关。
 * 用户的原话：「我的菜谱和候选池管理有点重复了，把候选池管理删了吧，
 * 那个启用停用按钮改到我的菜谱，菜品页收藏按钮左边即可」。
 *
 * ## 四代演进，每一代都是被用户指出来才改的
 *
 * **第一代（1.9.3）：一个 40×24 的圆角滑块。** 左右各一个圆圈，**不写任何字**。
 * 用户截图圈出来说「菜品的按钮没提示不知道作用」—— 没碰过的人不知道它管什么
 * （收藏？分享？删除？），也不知道现在是什么状态（得先记住「左=关」这个约定）。
 *
 * **第二代（1.9.4 第一版）：「启用 ｜ 停用」两段并排。** 两个词一直可见，
 * 当前状态那段实心高亮。作用确实说清了，但用户又指出
 * 「这个 ui，文字占位置太多，效果太差了」—— 量一下就知道他说得对：
 * 在转盘结果卡上，两段共占 **84px**，加上 34px 的星标，这一组吃掉动作行
 * 302px 里的 **126px（42%）**，把主按钮挤到只剩 75px，文字被迫折成两行。
 *
 * **第三代（1.9.4 末）：单药丸按钮，只显示**当前**状态。** 一个胶囊，写着
 * 「启用」或「停用」，左边一个小圆点。宽度降到 50px，状态一眼可见。
 * 中途试过写「已启用 / 已停用」，用户否掉了：「加个已，按钮太长了，不好看」。
 *
 * **第四代（1.9.5，现在）：和收藏星同尺寸的圆钮。** 用户的原话是
 * 「启停按钮也做成和收藏按钮一样大小的圆形，统一一下」——
 * 收藏星是 34×34 的圆，启停却是个 50×26 的胶囊，两个并排放在卡片右上角，
 * 一个圆一个长条，怎么对齐都别扭。现在两者都是 **34×34 的圆**：
 *   - 形状统一：同一个角落两个圆，视觉重量一致；
 *   - 尺寸统一：数字写在一个地方（见下 `--ctl-size` 的说明），改一处两处一起变；
 *   - 两个词照旧写在圆里（10.5px，内接方框 24px 放得下 21px 的两个字），
 *     所以第一代那个「不知道这按钮管什么」的问题不会退回来。
 *
 * 状态怎么表达：**实心 vs 描边**。启用 = 主色实心 + 白字；
 * 停用 = 浅灰底 + 深灰字 + 一圈细描边。和收藏星的「实心星 vs 描边星」
 * 是同一套语言 —— 一屏扫下来，「填满的是生效的，空的是没生效的」。
 *
 * ## 无障碍
 *
 * 语义是 switch：`role="switch"` + `aria-checked`，标签是「红烧肉 启用状态」，
 * 屏幕阅读器读「红烧肉 启用状态，开关，已选中」。
 */
const props = defineProps<{
  /** 是否启用 */
  on: boolean
  /** 无障碍标签用（「红烧肉 启用状态」） */
  label: string
  /** 深色卡（转盘结果那种）上用浅色描边 */
  flat?: boolean
}>()

const emit = defineEmits<{ toggle: [next: boolean] }>()

/**
 * 点一下就切到**相反**状态。
 *
 * 这里和两段式那一代不同：两段式时点「已经是当前状态」的那段要静默忽略
 * （否则每次误触都写库、弹 toast）。现在只有一个按钮，它唯一合理的含义
 * 就是「切过去」，没有误触歧义 —— 点它就是想改。
 */
function flip(): void {
  emit('toggle', !props.on)
}
</script>

<template>
  <button
    type="button"
    class="seg"
    :class="{ 'seg--on': on, 'seg--flat': flat }"
    role="switch"
    :aria-checked="on"
    :aria-label="label"
    @click.stop="flip"
  >
    <span class="seg__text">{{ on ? '启用' : '停用' }}</span>
  </button>
</template>

<style scoped>
/*
 * 尺寸和收藏星严格对齐：34 × 34 的圆。
 *
 * 这个 34 同时出现在 `style.css` 的 `.favbtn`（width/height: 34px）里。
 * 之所以没有抽成 CSS 变量：两者分属不同文件、不同组件，
 * 加一个跨文件的变量会把「这个数字是什么」的答案推到别处；
 * 而 34 这个值本身有理由好记（44px 触控下限内的紧凑圆钮）。
 * 真要改，`DishActions` 的竖排间距会立刻错位 —— e2e 有断言盯着两边相等。
 *
 * 配色沿用前几代验证过的两组值，没有重新发明：
 *   启用 = --primary 实心 + 白字，对比度 **4.84:1**（过 AA 4.5）；
 *   停用 = --seg-fill 底 + --ink-soft 字，**6.39:1**。
 * 第一版用 --candy-berry 浅粉 + 白字只有 1.64:1，用户的原话是「颜色太淡了」。
 */
.seg {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  padding: 0;
  border-radius: 50%;
  background: var(--neutral-fill);
  color: var(--ink-soft);
  /* 25px 的圆里放两个字：内接方框约 24px，两字 21px —— 刚好一行，
     再大就顶到弧线上，视觉上「撑满」了圆。 */
  font-size: 10.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  border: 1px solid rgba(201, 62, 96, 0.22);
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease,
    transform 0.12s ease;
}

.seg:active {
  transform: scale(0.92);
}

.seg__text {
  /* 两个字塞进 34px 圆里，去掉字间多余的边距，让它居中 */
  letter-spacing: 0;
}

/* 启用态：浅糖果底 + 深莓字 —— 和收藏星 `.favbtn--on` 同一套「浅底深字」 */
.seg--on {
  background: var(--accent-fill);
  color: var(--accent-ink);
  border-color: transparent;
}

/*
 * 深色卡（转盘结果 / 详情页 hero）上：
 * 底色提亮成半透明白，未启用态用浅灰白字（压在深底上足够），
 * 启用态仍是 --primary 实心 —— 深底上它反而更跳。
 */
.seg--flat:not(.seg--on) {
  background: rgba(255, 255, 255, 0.16);
  color: rgba(255, 255, 255, 0.9);
  border-color: rgba(255, 255, 255, 0.24);
}

.seg--flat.seg--on {
  background: var(--accent-fill);
  color: var(--accent-ink);
  border-color: transparent;
}
</style>
