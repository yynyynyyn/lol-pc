<script setup>
import { ref, watch } from 'vue';
import { Sun, Moon, Search, Hexagon } from 'lucide-vue-next';

const props = defineProps({
  regions: { type: Array, default: () => [] },
  showSearch: { type: Boolean, default: false },
  initialQuery: { type: String, default: '' },
  initialRegion: { type: String, default: '联盟一区' },
  online: { type: Boolean, default: null },
  theme: { type: String, default: 'dark' },
});

const emit = defineEmits(['go-home', 'search', 'toggle-theme']);

const query = ref(props.initialQuery);
const region = ref(props.initialRegion);

watch(() => props.initialQuery, v => { query.value = v; });
watch(() => props.initialRegion, v => { region.value = v; });

function onSubmit() {
  emit('search', { riotId: query.value, region: region.value });
}
</script>

<template>
  <header
    class="sticky top-0 z-50 border-b backdrop-blur-md transition-colors"
    style="background: var(--topbar-bg); border-color: var(--border);"
  >
    <div class="mx-auto flex h-[58px] max-w-[1260px] items-center gap-4 px-5 sm:px-6">
      <a
        href="/"
        class="flex shrink-0 items-center gap-2.5 no-underline transition-opacity hover:opacity-90"
        @click.prevent="emit('go-home')"
      >
        <span
          class="grid h-7 w-7 place-items-center rounded-lg border"
          style="background: var(--accent-soft); border-color: rgba(59,142,255,0.28); color: var(--accent);"
        >
          <Hexagon class="h-4 w-4 stroke-[2.2]" />
        </span>
        <span class="text-[16px] font-bold tracking-tight" style="color: var(--text);">峡谷战绩</span>
      </a>

      <form
        v-if="showSearch"
        class="flex h-9 flex-1 max-w-[480px] items-stretch overflow-hidden rounded-lg border transition-all focus-within:ring-2 focus-within:ring-[var(--accent)]/30"
        style="background: var(--surface); border-color: var(--border-strong);"
        @submit.prevent="onSubmit"
      >
        <select
          v-model="region"
          aria-label="选择大区"
          class="h-full cursor-pointer border-r px-3 text-[13px] font-medium outline-none"
          style="background: var(--surface-2); border-color: var(--border); color: var(--text);"
        >
          <option v-for="r in regions" :key="r.name" :value="r.name" style="background: var(--surface); color: var(--text);">
            {{ r.name }}
          </option>
        </select>
        <input
          v-model="query"
          type="text"
          placeholder="昵称#编号"
          maxlength="48"
          autocomplete="off"
          required
          class="min-w-0 flex-1 bg-transparent px-3 text-[13.5px] outline-none placeholder:text-[var(--text-3)]"
          style="color: var(--text);"
        />
        <button
          type="submit"
          class="flex cursor-pointer items-center gap-1.5 px-3.5 text-[13px] font-semibold text-white transition hover:brightness-110"
          style="background: var(--accent);"
        >
          <Search class="h-3.5 w-3.5" />
          <span>查询</span>
        </button>
      </form>

      <div class="ml-auto flex items-center gap-2.5">
        <button
          type="button"
          class="grid h-8.5 w-8.5 cursor-pointer place-items-center rounded-lg border transition hover:brightness-110"
          style="background: var(--surface); border-color: var(--border); color: var(--text-2);"
          :title="theme === 'dark' ? '切换浅色主题' : '切换深色主题'"
          aria-label="切换主题"
          @click="emit('toggle-theme')"
        >
          <Sun v-if="theme === 'dark'" class="h-4 w-4" />
          <Moon v-else class="h-4 w-4" />
        </button>

        <div
          class="hidden sm:inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[12px] whitespace-nowrap"
          style="background: var(--surface); border-color: var(--border); color: var(--text-2);"
        >
          <span
            class="h-1.5 w-1.5 rounded-full"
            :style="{
              background: online === true ? 'var(--good)' : online === false ? 'var(--loss)' : 'var(--text-3)',
              boxShadow: online === true ? '0 0 7px rgba(45,212,159,0.65)' : 'none',
            }"
          />
          <span>{{ online === true ? '在线' : online === false ? '离线' : '连接中' }}</span>
        </div>
      </div>
    </div>
  </header>
</template>
