<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

/**
 * 确认弹层，用来替代 window.confirm。
 *
 * 为什么不直接用 window.confirm：装成 PWA 从主屏图标打开时（iOS 添加到主屏幕、
 * 安卓 TWA/standalone），系统会静默拦掉 confirm，直接返回 false ——
 * 用户看到的现象就是「点了删除没反应」，功能本身其实没坏。
 * 这是四个页面（记录/候选池/详情/设置）共用的销毁动作，统一换成自绘弹层。
 *
 * 用法：把 open 绑到一个 ref，确认后走 confirm 事件。
 */
const props = defineProps<{
  open: boolean
  title: string
  message?: string
  /** 确认按钮文案，破坏性动作用「删除」这类明确动词 */
  confirmText?: string
  cancelText?: string
  danger?: boolean
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const confirmBtn = ref<HTMLButtonElement | null>(null)

// 打开时把焦点给「取消」以外的安全选项：破坏性操作不该让回车键直接落到删除上，
// 所以焦点放在取消按钮，误按回车不会误删。
const cancelBtn = ref<HTMLButtonElement | null>(null)

watch(
  () => props.open,
  (open) => {
    if (!open) return
    void nextTick(() => (props.danger ? cancelBtn.value : confirmBtn.value)?.focus())
  },
)

function onKeydown(event: KeyboardEvent): void {
  if (!props.open) return
  if (event.key === 'Escape') {
    emit('cancel')
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="confirm">
      <div v-if="open" class="confirm-mask" @click.self="emit('cancel')">
        <div class="confirm" role="dialog" aria-modal="true">
          <h2 class="confirm__title">{{ title }}</h2>
          <p v-if="message" class="confirm__msg">{{ message }}</p>
          <div class="confirm__actions">
            <button ref="cancelBtn" type="button" class="btn btn--ghost" @click="emit('cancel')">
              {{ cancelText ?? '取消' }}
            </button>
            <button
              ref="confirmBtn"
              type="button"
              class="btn"
              :class="danger ? 'btn--danger' : 'btn--primary'"
              @click="emit('confirm')"
            >
              {{ confirmText ?? '确定' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.confirm-mask {
  position: fixed;
  inset: 0;
  background: rgba(58, 47, 51, 0.34);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px 24px;
  z-index: 90;
}

.confirm {
  width: 100%;
  max-width: 320px;
  padding: 22px 20px 16px;
  background: var(--card);
  border-radius: 22px;
  box-shadow: 0 8px 30px rgba(201, 62, 96, 0.18);
}

.confirm__title {
  font-size: 17px;
  font-weight: 800;
  line-height: 1.4;
}

.confirm__msg {
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--muted);
}

.confirm__actions {
  display: flex;
  gap: 10px;
  margin-top: 20px;
}

.confirm__actions .btn {
  flex: 1;
}

.confirm-enter-active,
.confirm-leave-active {
  transition: opacity 0.18s ease;
}

.confirm-enter-active .confirm,
.confirm-leave-active .confirm {
  transition: transform 0.18s ease;
}

.confirm-enter-from,
.confirm-leave-to {
  opacity: 0;
}

.confirm-enter-from .confirm,
.confirm-leave-to .confirm {
  transform: scale(0.94);
}
</style>
