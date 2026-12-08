import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue';
import {
  ackAutoscan,
  fetchAutoscan,
  fetchSettings,
  patchSettings,
  type AutoscanSnapshot,
} from '../api';
import { parseScanQueries, SCAN_PRESETS } from '../scanQueries';
import type { Notify } from './useInboxJobs';

const autoscanKey = ['autoscan'];
const pollInterval = 15_000;

export function useAutoscan(scanning: Ref<boolean>, notify: Notify) {
  const queryClient = useQueryClient();
  const queries = ref(SCAN_PRESETS.join(', '));
  const now = ref(Date.now());
  let saveTimer: number | undefined;
  let acknowledgeInFlight = false;
  let queriesEdited = false;
  let initialSettingsLoaded = false;

  const settings = useQuery({ queryKey: ['settings'], queryFn: fetchSettings });
  const autoscan = useQuery({
    queryKey: autoscanKey,
    queryFn: fetchAutoscan,
    enabled: settings.isFetched,
    refetchInterval: pollInterval,
  });

  const saveQueries = useMutation({
    mutationFn: (queries: string[]) => patchSettings({ queries }),
    // Preserve the order of saves even when the previous PATCH is still running.
    scope: { id: 'scan-queries' },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: autoscanKey }),
    onError: (error) => notify('error', error.message),
  });

  const toggle = useMutation({
    mutationFn: (autoScanEnabled: boolean) => patchSettings({ autoScanEnabled }),
    onSuccess: async (saved) => {
      queryClient.setQueryData(['settings'], saved);
      queryClient.setQueryData<AutoscanSnapshot>(autoscanKey, (snapshot) =>
        snapshot ? { ...snapshot, enabled: saved.autoScanEnabled } : snapshot,
      );
      await queryClient.invalidateQueries({ queryKey: autoscanKey });
    },
    onError: (error) => notify('error', error.message),
  });

  const enabled = computed(
    () =>
      (toggle.isPending.value ? toggle.variables.value : undefined) ??
      autoscan.data.value?.enabled ??
      settings.data.value?.autoScanEnabled ??
      true,
  );

  const nextAt = computed(() => autoscan.data.value?.nextAt);
  const nextScanLabel = computed(() => {
    if (!enabled.value || !nextAt.value) return null;
    const remaining = Date.parse(nextAt.value) - now.value;
    if (remaining <= 0) return 'след. скан сейчас…';
    return `след. скан ~${Math.ceil(remaining / 60_000)}м`;
  });

  watch(
    settings.data,
    (saved) => {
      if (!saved || initialSettingsLoaded) return;
      initialSettingsLoaded = true;
      if (!queriesEdited) queries.value = saved.queries.join(', ');
    },
    { immediate: true },
  );

  watch(settings.isFetched, (ready) => {
    if (ready) void acknowledge();
  });

  let currentScanAt: string | null | undefined;
  watch(autoscan.data, (snapshot) => {
    if (!snapshot) return;
    const previous = currentScanAt;
    currentScanAt = snapshot.lastScanAt;
    if (!currentScanAt || previous === undefined || currentScanAt === previous || scanning.value) {
      return;
    }

    const added = snapshot.lastAdded ?? 0;
    if (added > 0) notify('success', `Автоскан: +${added} новых`);
    else notify('info', 'Автоскан: новых вакансий нет');
    void queryClient.invalidateQueries({ queryKey: ['vacancies'] });
  });

  async function acknowledge() {
    if (!settings.isFetched.value || acknowledgeInFlight) return;
    acknowledgeInFlight = true;
    try {
      await ackAutoscan();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vacancies'] }),
        queryClient.invalidateQueries({ queryKey: autoscanKey }),
      ]);
    } catch {
      // The local API can still be starting when the tray opens the page.
    } finally {
      acknowledgeInFlight = false;
    }
  }

  function changeQueries(value: string) {
    queriesEdited = true;
    queries.value = value;
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveQueries.mutate(parseScanQueries(value)), 400);
  }

  onMounted(() => {
    window.addEventListener('focus', acknowledge);
    if (settings.isFetched.value) void acknowledge();
  });

  watch(
    enabled,
    (active, _, onCleanup) => {
      if (!active) return;
      now.value = Date.now();
      const timer = window.setInterval(() => {
        now.value = Date.now();
      }, pollInterval);
      onCleanup(() => window.clearInterval(timer));
    },
    { immediate: true },
  );

  onUnmounted(() => {
    window.removeEventListener('focus', acknowledge);
    window.clearTimeout(saveTimer);
  });

  return {
    queries,
    changeQueries,
    enabled,
    toggling: toggle.isPending,
    toggle: toggle.mutate,
    nextScanLabel,
    intervalMinutes: computed(
      () => autoscan.data.value?.intervalMinutes ?? settings.data.value?.intervalMinutes,
    ),
  };
}
