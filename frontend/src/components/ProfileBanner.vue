<script setup>
import { computed, ref, watch } from 'vue';
import { Dna, RefreshCw, Share2, ShieldAlert, Swords, Users } from 'lucide-vue-next';

const props = defineProps({
  player: { type: Object, required: true },
  meta: { type: Object, default: () => ({}) },
  matchCount: { type: Number, default: 0 },
  fallbackIcon: { type: String, default: '' },
  activeTab: { type: String, default: 'overview' },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:activeTab', 'refresh', 'share']);

const imgSrc = ref(props.player.profileIcon || props.fallbackIcon);
watch(
  () => [props.player.profileIcon, props.fallbackIcon],
  ([p, f]) => { imgSrc.value = p || f || ''; }
);

function onImgError() {
  if (props.fallbackIcon && imgSrc.value !== props.fallbackIcon) {
    imgSrc.value = props.fallbackIcon;
  }
}

const nameParts = computed(() => {
  const [name, tag] = String(props.player.riotId || '').split('#');
  return { name: name || props.player.riotId, tag: tag ? `#${tag}` : '' };
});

const privacyLabel = computed(() => (
  props.player.privacy === 'PUBLIC'
    ? '生涯公开'
    : props.player.privacy === 'PRIVATE'
      ? '已隐藏战绩'
      : ''
));
</script>

<template>
  <div class="panel-card relative mb-4.5 overflow-hidden rounded-[14px]">
    <!-- Subtle blurred champion splash backdrop -->
    <div
      v-if="fallbackIcon"
      class="pointer-events-none absolute inset-0 scale-110 bg-cover opacity-[0.13] blur-2xl saturate-125"
      :style="{
        backgroundImage: `url('${fallbackIcon}')`,
        backgroundPosition: '78% 25%',
        maskImage: 'linear-gradient(90deg, transparent 12%, rgba(0,0,0,0.9) 65%, rgba(0,0,0,0.45) 100%)',
        WebkitMaskImage: 'linear-gradient(90deg, transparent 12%, rgba(0,0,0,0.9) 65%, rgba(0,0,0,0.45) 100%)',
      }"
      aria-hidden="true"
    />

    <div class="relative flex flex-wrap items-center justify-between gap-4 px-6 py-5">
      <div class="flex items-center gap-4.5">
        <div class="relative h-[66px] w-[66px] shrink-0">
          <img
            :src="imgSrc"
            :alt="player.riotId"
            referrerpolicy="no-referrer"
            class="block h-full w-full rounded-xl border-2 object-cover"
            style="background: var(--surface-2); border-color: var(--border-strong);"
            @error="onImgError"
          />
          <span
            class="tnum absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold text-[#f3f6fc]"
            style="background: #131824; border-color: rgba(255,255,255,0.2);"
          >
            LV. {{ player.level ?? '--' }}
          </span>
        </div>

        <div>
          <div class="flex flex-wrap items-baseline gap-2">
            <h2 class="m-0 text-[24px] font-bold tracking-tight" style="color: var(--text);">
              {{ nameParts.name }}
            </h2>
            <span v-if="nameParts.tag" class="font-mono text-[14px] font-medium" style="color: var(--text-3);">
              {{ nameParts.tag }}
            </span>
            <span
              v-if="player.privacy === 'PRIVATE'"
              class="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
              style="background: var(--loss-tint); border-color: rgba(238,82,98,0.35); color: var(--loss-bright);"
            >
              <ShieldAlert class="h-3 w-3" /> 已隐藏战绩
            </span>
          </div>

          <div class="mt-1.5 flex flex-wrap items-center gap-2 text-[13px]" style="color: var(--text-2);">
            <span>{{ player.region }}</span>
            <template v-if="privacyLabel">
              <span style="color: var(--text-3);">·</span>
              <span>{{ privacyLabel }}</span>
            </template>
          </div>
        </div>
      </div>

      <!-- Clean Action Buttons (Remake toggle hidden per request) -->
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition hover:bg-[var(--surface-2)]"
          style="background: var(--surface); border-color: var(--border-strong); color: var(--text);"
          @click="emit('share')"
        >
          <Share2 class="h-3.5 w-3.5" />
          <span>战报卡</span>
        </button>
        <button
          type="button"
          :disabled="loading"
          class="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition hover:bg-[var(--surface-2)] disabled:opacity-55"
          style="background: var(--surface); border-color: var(--border-strong); color: var(--text);"
          @click="emit('refresh')"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" />
          <span>刷新</span>
        </button>
      </div>
    </div>

    <!-- Clean Primary Tabs (No '已扫 10 场' badge per request) -->
    <nav
      class="relative flex gap-1 border-t px-5"
      style="border-color: var(--border); background: var(--surface-subtle);"
      role="tablist"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'overview'"
        class="relative inline-flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[13.5px] transition focus:outline-none"
        :class="activeTab === 'overview' ? 'font-semibold' : 'font-medium'"
        :style="{ color: activeTab === 'overview' ? 'var(--text)' : 'var(--text-2)' }"
        @click="emit('update:activeTab', 'overview')"
      >
        <Swords class="h-3.5 w-3.5" />
        <span>战绩总览</span>
        <span
          v-if="activeTab === 'overview'"
          class="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-t"
          style="background: var(--accent);"
        />
      </button>

      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'dna'"
        class="relative inline-flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[13.5px] transition focus:outline-none"
        :class="activeTab === 'dna' ? 'font-semibold' : 'font-medium'"
        :style="{ color: activeTab === 'dna' ? 'var(--text)' : 'var(--text-2)' }"
        @click="emit('update:activeTab', 'dna')"
      >
        <Dna class="h-3.5 w-3.5" />
        <span>能力</span>
        <span
          v-if="activeTab === 'dna'"
          class="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-t"
          style="background: var(--accent);"
        />
      </button>

      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'companions'"
        class="relative inline-flex cursor-pointer items-center gap-2 px-3.5 py-3 text-[13.5px] transition focus:outline-none"
        :class="activeTab === 'companions' ? 'font-semibold' : 'font-medium'"
        :style="{ color: activeTab === 'companions' ? 'var(--text)' : 'var(--text-2)' }"
        @click="emit('update:activeTab', 'companions')"
      >
        <Users class="h-3.5 w-3.5" />
        <span>排位队友红黑榜</span>
        <span
          v-if="activeTab === 'companions'"
          class="absolute bottom-0 left-2.5 right-2.5 h-[2.5px] rounded-t"
          style="background: var(--accent);"
        />
      </button>
    </nav>
  </div>
</template>
