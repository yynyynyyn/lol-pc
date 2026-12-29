<script setup>
import { computed, ref, watch } from 'vue';
import { Check, ChevronUp, Copy, Flame, Loader2, RefreshCw, Sparkles, Target } from 'lucide-vue-next';
import { fetchPlayerRoast } from '@/utils/api.js';

const props = defineProps({
  riotId: { type: String, required: true },
  region: { type: String, required: true },
  count: { type: Number, default: 20 },
});

const activeStyle = ref(''); // '' means idle / not yet triggered (ZERO API cost!)
const seedByStyle = ref({ tieba: 0, coach: 0, hype: 0 });
const loading = ref(false);
const error = ref('');
const roast = ref(null);
const copied = ref(false);
let reqSeq = 0;

const buttons = [
  { id: 'tieba', label: 'AI 贴吧锐评', icon: Flame, activeBg: 'var(--loss)', accentText: 'var(--loss-bright)' },
  { id: 'coach', label: 'AI 教练复盘', icon: Target, activeBg: 'var(--accent)', accentText: 'var(--win-bright)' },
  { id: 'hype', label: 'AI 彩虹屁', icon: Sparkles, activeBg: '#c78f24', accentText: 'var(--gold)' },
];

// Reset cleanly whenever switching to a different player (never auto-calls DeepSeek!)
watch(
  () => [props.riotId, props.region],
  () => {
    reqSeq++;
    activeStyle.value = '';
    seedByStyle.value = { tieba: 0, coach: 0, hype: 0 };
    loading.value = false;
    error.value = '';
    roast.value = null;
    copied.value = false;
  }
);

async function triggerStyle(styleId, forceReroll = false) {
  if (!props.riotId) return;

  // Clicking the already-open button collapses it instead of re-calling
  if (!forceReroll && activeStyle.value === styleId && roast.value && !loading.value) {
    activeStyle.value = '';
    return;
  }

  activeStyle.value = styleId;
  if (forceReroll) {
    seedByStyle.value = {
      ...seedByStyle.value,
      [styleId]: (seedByStyle.value[styleId] || 0) + 1,
    };
  }

  const seq = ++reqSeq;
  loading.value = true;
  error.value = '';
  try {
    const res = await fetchPlayerRoast({
      riotId: props.riotId,
      region: props.region,
      count: props.count,
      style: styleId,
      seed: seedByStyle.value[styleId] || 0,
    });
    if (seq !== reqSeq) return;
    roast.value = res;
  } catch (err) {
    if (seq !== reqSeq) return;
    error.value = err.message || '生成失败';
  } finally {
    if (seq === reqSeq) loading.value = false;
  }
}

const isOpen = computed(() => Boolean(activeStyle.value));

const accentGradient = computed(() => {
  if (activeStyle.value === 'tieba') return 'linear-gradient(135deg, var(--loss-tint) 0%, var(--surface) 58%)';
  if (activeStyle.value === 'coach') return 'linear-gradient(135deg, var(--win-tint) 0%, var(--surface) 58%)';
  if (activeStyle.value === 'hype') return 'linear-gradient(135deg, var(--gold-soft) 0%, var(--surface) 58%)';
  return 'var(--surface)';
});

const headlineColor = computed(() => {
  if (activeStyle.value === 'tieba') return 'var(--loss-bright)';
  if (activeStyle.value === 'coach') return 'var(--win-bright)';
  return 'var(--gold)';
});

async function copyRoast() {
  if (!roast.value) return;
  const parts = [roast.value.headline];
  if (Array.isArray(roast.value.paragraphs)) parts.push(...roast.value.paragraphs);
  if (Array.isArray(roast.value.sections)) {
    for (const sec of roast.value.sections) parts.push(`【${sec.title}】${sec.items.join(' ')}`);
  }
  if (roast.value.punchline) parts.push(roast.value.punchline);
  try {
    await navigator.clipboard.writeText(parts.join('\n'));
    copied.value = true;
    setTimeout(() => { copied.value = false; }, 1800);
  } catch {
    /* ignore */
  }
}
</script>

<template>
  <div class="mb-3">
    <!-- Compact 3-Button AI Prompt Strip (Zero API Calls Until Clicked!) -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="btn in buttons"
        :key="btn.id"
        type="button"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition hover:-translate-y-[0.5px]"
        :style="activeStyle === btn.id
          ? { background: btn.activeBg, borderColor: 'transparent', color: '#fff' }
          : { background: 'var(--surface)', borderColor: 'var(--border-strong)', color: 'var(--text)' }"
        @click="triggerStyle(btn.id, false)"
      >
        <component
          :is="btn.icon"
          class="h-3.5 w-3.5"
          :style="activeStyle === btn.id ? { color: '#fff' } : { color: btn.accentText }"
        />
        <span>{{ btn.label }}</span>
      </button>

      <span v-if="!isOpen" class="ml-1 text-[12px]" style="color: var(--text-3);">
        按需生成 · 点击后才调用 DeepSeek
      </span>
    </div>

    <!-- Expandable Result Panel (Only shown after clicking one of the 3 buttons) -->
    <section
      v-if="isOpen"
      class="panel-card mt-2.5 overflow-hidden px-5 py-4"
      :style="{ background: accentGradient }"
    >
      <!-- Top Action Bar -->
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span
            v-for="tag in (roast?.tags || [])"
            :key="tag"
            class="rounded-full border px-2 py-0.5 text-[11px] font-semibold"
            style="background: var(--surface); border-color: var(--border); color: var(--text-2);"
          >
            {{ tag }}
          </span>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            type="button"
            :disabled="loading"
            title="换一条角度重新生成"
            class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[12px] font-medium transition hover:bg-[var(--surface-2)] disabled:opacity-50"
            style="background: var(--surface); border-color: var(--border-strong); color: var(--text-2);"
            @click="triggerStyle(activeStyle, true)"
          >
            <RefreshCw class="h-3 w-3" :class="{ 'animate-spin': loading }" />
            <span>换一句</span>
          </button>

          <button
            type="button"
            :disabled="!roast || loading"
            title="复制内容发群"
            class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border px-2.5 text-[12px] font-medium transition hover:bg-[var(--surface-2)] disabled:opacity-50"
            style="background: var(--surface); border-color: var(--border-strong); color: var(--text-2);"
            @click="copyRoast"
          >
            <Check v-if="copied" class="h-3 w-3" style="color: var(--good);" />
            <Copy v-else class="h-3 w-3" />
            <span>{{ copied ? '已复制' : '复制' }}</span>
          </button>

          <button
            type="button"
            title="收起"
            class="grid h-7 w-7 cursor-pointer place-items-center rounded-lg border transition hover:bg-[var(--surface-2)]"
            style="background: var(--surface); border-color: var(--border); color: var(--text-3);"
            @click="activeStyle = ''"
          >
            <ChevronUp class="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <!-- Loading -->
      <div v-if="loading && (!roast || roast.style !== activeStyle)" class="flex items-center gap-2 py-4 text-[13px]" style="color: var(--text-2);">
        <Loader2 class="h-4 w-4 animate-spin" style="color: var(--accent);" />
        <span>DeepSeek 正在翻看战绩写锐评…</span>
      </div>

      <!-- Error -->
      <div v-else-if="error" class="text-[13px]" style="color: var(--loss-bright);">
        {{ error }}
      </div>

      <!-- Content -->
      <div v-else-if="roast" :class="{ 'opacity-55 transition-opacity': loading }">
        <div class="mb-2 text-[15px] font-bold leading-snug" :style="{ color: headlineColor }">
          {{ roast.headline }}
        </div>

        <!-- Coach 3-Column Grid -->
        <div v-if="roast.sections?.length" class="grid grid-cols-1 gap-2.5 md:grid-cols-3">
          <div
            v-for="sec in roast.sections"
            :key="sec.title"
            class="rounded-lg border p-3"
            style="background: var(--surface); border-color: var(--border);"
          >
            <div
              class="mb-1.5 text-[12px] font-bold"
              :style="{
                color: sec.tone === 'good' ? 'var(--good)' : sec.tone === 'warn' ? 'var(--loss-bright)' : 'var(--win-bright)',
              }"
            >
              {{ sec.title }}
            </div>
            <ul class="m-0 flex list-none flex-col gap-1.5 p-0 text-[12.5px] leading-relaxed" style="color: var(--text-2);">
              <li v-for="(item, idx) in sec.items" :key="idx">{{ item }}</li>
            </ul>
          </div>
        </div>

        <!-- Tieba / Hype Paragraphs -->
        <div v-else class="flex flex-col gap-1.5 text-[13.5px] leading-relaxed" style="color: var(--text-2);">
          <p v-for="(para, idx) in roast.paragraphs" :key="idx" class="m-0">
            {{ para }}
          </p>
        </div>

        <!-- Bottom Punchline + DeepSeek / Cache Indicator -->
        <div
          v-if="roast.punchline"
          class="mt-3 flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-[12px]"
          style="background: var(--surface-subtle); border-color: var(--border); color: var(--text-2);"
        >
          <span>{{ roast.punchline }}</span>
          <span
            v-if="roast.source === 'llm'"
            class="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-semibold"
            style="background: var(--accent-soft); color: var(--win-bright);"
          >
            {{ roast.cached ? 'DeepSeek · 缓存' : 'DeepSeek' }}
          </span>
        </div>
      </div>
    </section>
  </div>
</template>
