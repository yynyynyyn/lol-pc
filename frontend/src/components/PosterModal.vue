<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Copy, Download, X } from 'lucide-vue-next';
import { renderSharePoster } from '@/utils/poster.js';

const props = defineProps({
  open: { type: Boolean, default: false },
  playerData: { type: Object, default: null },
  companions: { type: Object, default: null },
});

const emit = defineEmits(['close']);

const canvasRef = ref(null);
const toast = ref('');

async function draw() {
  if (!props.open || !props.playerData) return;
  toast.value = '';
  await nextTick();
  if (document.fonts?.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }
  if (canvasRef.value) {
    renderSharePoster(canvasRef.value, {
      data: props.playerData,
      companions: props.companions,
      excludeRemakes: true,
    });
  }
}

watch(() => [props.open, props.playerData, props.companions], draw);

function downloadPng() {
  if (!canvasRef.value || !props.playerData) return;
  const { riotId, region } = props.playerData.player;
  const safeName = riotId.replace(/[\\/:*?"<>|#]/g, '_');
  const link = document.createElement('a');
  link.download = `战报卡-${safeName}-${region}.png`;
  link.href = canvasRef.value.toDataURL('image/png');
  link.click();
  toast.value = '已开始下载 PNG';
}

async function copyPng() {
  if (!canvasRef.value) return;
  try {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      throw new Error('当前浏览器不支持复制图片，请点击下载 PNG');
    }
    const blob = await new Promise(resolve => canvasRef.value.toBlob(resolve, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast.value = '已复制到剪贴板，可直接粘贴发群';
  } catch (err) {
    toast.value = err.message || '复制失败，请点击下载 PNG';
  }
}

function onKeydown(e) {
  if (e.key === 'Escape' && props.open) emit('close');
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      role="dialog"
      aria-modal="true"
      class="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
      @click.self="emit('close')"
    >
      <div
        class="flex max-h-[92vh] w-full max-w-[540px] flex-col overflow-hidden rounded-2xl border"
        style="background: var(--surface); border-color: var(--border-strong); box-shadow: var(--shadow-pop);"
      >
        <div class="flex items-center justify-between border-b px-5 py-3.5" style="border-color: var(--border);">
          <div>
            <h3 class="m-0 text-[15.5px] font-semibold" style="color: var(--text);">分享战报卡</h3>
            <p class="mt-0.5 mb-0 text-[12.5px]" style="color: var(--text-3);">高清 PNG 长图，可直接复制或下载发群</p>
          </div>
          <button
            type="button"
            aria-label="关闭"
            class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg hover:bg-[var(--surface-hover)]"
            style="color: var(--text-2);"
            @click="emit('close')"
          >
            <X class="h-4.5 w-4.5" />
          </button>
        </div>

        <div class="flex flex-1 justify-center overflow-auto p-4" style="background: var(--bg);">
          <canvas
            ref="canvasRef"
            width="1080"
            height="1360"
            class="h-auto w-full max-w-[420px] rounded-lg border"
            style="border-color: var(--border);"
          />
        </div>

        <div class="flex items-center justify-end gap-2.5 border-t px-5 py-3.5" style="border-color: var(--border);">
          <span class="mr-auto text-[12.5px]" style="color: var(--good);">{{ toast }}</span>
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[13px] font-medium hover:bg-[var(--surface-2)]"
            style="background: var(--surface); border-color: var(--border-strong); color: var(--text);"
            @click="copyPng"
          >
            <Copy class="h-3.5 w-3.5" /> 复制图片
          </button>
          <button
            type="button"
            class="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-4 text-[13px] font-semibold text-white hover:brightness-110"
            style="background: var(--accent);"
            @click="downloadPng"
          >
            <Download class="h-3.5 w-3.5" /> 下载 PNG
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
