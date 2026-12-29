<script setup>
import { ref, watch } from 'vue';
import { ArrowRight, X, Clock, Sparkles } from 'lucide-vue-next';

const props = defineProps({
  regions: { type: Array, default: () => [] },
  recents: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  initialQuery: { type: String, default: '' },
  initialRegion: { type: String, default: '联盟一区' },
});

const emit = defineEmits(['search', 'remove-recent']);

const query = ref(props.initialQuery);
const region = ref(props.initialRegion);

watch(() => props.initialQuery, v => { query.value = v; });
watch(() => props.initialRegion, v => { region.value = v; });

function submit() {
  emit('search', { riotId: query.value, region: region.value });
}
</script>

<template>
  <section class="mx-auto max-w-[680px] pt-[clamp(56px,14vh,132px)] text-center">
    <div
      class="mb-4 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.14em]"
      style="background: var(--accent-soft); border-color: rgba(59,142,255,0.24); color: var(--win-bright);"
    >
      <Sparkles class="h-3 w-3" />
      <span>CN SERVER · REALTIME TELEMETRY</span>
    </div>

    <h1 class="m-0 mb-3 text-[clamp(28px,4vw,38px)] font-bold tracking-tight" style="color: var(--text);">
      国服 LOL 战绩数据台
    </h1>
    <p class="m-0 mb-7 text-[15px]" style="color: var(--text-2);">
      输入完整召唤师 ID，查看近期状态曲线、排位队友红黑榜与十人详细战报
    </p>

    <form
      class="flex flex-col sm:flex-row items-stretch overflow-hidden rounded-xl border transition-all focus-within:ring-4 focus-within:ring-[var(--accent)]/20"
      style="background: var(--surface); border-color: var(--border-strong); box-shadow: var(--shadow-card);"
      @submit.prevent="submit"
    >
      <select
        v-model="region"
        aria-label="选择国服大区"
        class="h-12 sm:h-[54px] cursor-pointer border-b sm:border-b-0 sm:border-r px-4 text-[14px] font-medium outline-none"
        style="background: var(--surface-2); border-color: var(--border); color: var(--text);"
      >
        <option v-for="r in regions" :key="r.name" :value="r.name" style="background: var(--surface); color: var(--text);">
          {{ r.name }}
        </option>
      </select>
      <input
        v-model="query"
        type="text"
        placeholder="输入 昵称#编号，例如：最近喜欢叉烧酥#65853"
        maxlength="48"
        autocomplete="off"
        required
        class="h-12 sm:h-[54px] min-w-0 flex-1 bg-transparent px-4.5 text-[15px] outline-none placeholder:text-[var(--text-3)]"
        style="color: var(--text);"
      />
      <button
        type="submit"
        :disabled="loading"
        class="flex h-12 sm:h-[54px] shrink-0 cursor-pointer items-center justify-center gap-1.5 px-6 text-[14.5px] font-semibold text-white transition hover:brightness-110 disabled:opacity-55"
        style="background: var(--accent);"
      >
        <span>查询</span>
        <ArrowRight class="h-4 w-4" />
      </button>
    </form>

    <div class="mt-5 flex flex-col items-center gap-2.5">
      <div v-if="recents.length" class="flex flex-wrap items-center justify-center gap-2">
        <span class="inline-flex items-center gap-1 text-[12px]" style="color: var(--text-3);">
          <Clock class="h-3 w-3" /> 最近
        </span>
        <button
          v-for="item in recents"
          :key="`${item.riotId}@${item.region}`"
          type="button"
          class="group inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] transition hover:border-[var(--accent)]"
          style="background: var(--surface); border-color: var(--border); color: var(--text-2);"
          @click="emit('search', { riotId: item.riotId, region: item.region })"
        >
          <span class="group-hover:text-[var(--text)]">{{ item.riotId }}</span>
          <span class="border-l pl-1.5 text-[11px]" style="border-color: var(--border-strong); color: var(--text-3);">
            {{ item.region }}
          </span>
          <span
            class="ml-0.5 grid h-4 w-4 place-items-center rounded-full opacity-60 hover:bg-[var(--loss-tint)] hover:text-[var(--loss)] hover:opacity-100"
            title="移除"
            @click.stop="emit('remove-recent', item)"
          >
            <X class="h-3 w-3" />
          </span>
        </button>
      </div>

      <div class="flex flex-wrap items-center justify-center gap-2">
        <span class="text-[12px]" style="color: var(--text-3);">示例</span>
        <button
          type="button"
          class="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1 text-[12.5px] transition hover:border-[var(--accent)]"
          style="background: var(--surface); border-color: var(--border); color: var(--text-2);"
          @click="emit('search', { riotId: '最近喜欢叉烧酥#65853', region: '联盟一区' })"
        >
          <span class="h-1.5 w-1.5 rounded-full" style="background: var(--win);" />
          <span>最近喜欢叉烧酥#65853</span>
          <span class="border-l pl-1.5 text-[11px]" style="border-color: var(--border-strong); color: var(--text-3);">
            联盟一区
          </span>
        </button>
      </div>
    </div>
  </section>
</template>
