import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/vue-query';
import { storeToRefs } from 'pinia';
import { computed, ref, watch } from 'vue';
import {
  fetchDroppedVacancies,
  fetchVacancies,
  INACTIVE_VACANCY_STATUSES,
  updateVacancy,
  type Vacancy,
} from '../api';
import { useFiltersStore } from '../stores/filters';

const listKey = ['vacancies'] as const;
const updateKey = ['update-vacancy'];
const searchDelayMs = 300;

interface VacancyUpdate {
  id: number;
  patch: Parameters<typeof updateVacancy>[1];
}

export function useVacancies(onUpdateError: () => void) {
  const queryClient = useQueryClient();
  const { source, status, search } = storeToRefs(useFiltersStore());
  const droppedMode = computed(() => status.value === 'dropped');
  const searchTerm = computed(() => search.value.trim());
  const appliedSearch = ref(searchTerm.value);

  watch(searchTerm, (term, _, onCleanup) => {
    if (!term) {
      appliedSearch.value = '';
      return;
    }

    const timer = window.setTimeout(() => {
      appliedSearch.value = term;
    }, searchDelayMs);
    onCleanup(() => window.clearTimeout(timer));
  });

  const list = useQuery({
    queryKey: computed(
      () =>
        [
          ...listKey,
          droppedMode.value ? ('dropped' as const) : ('list' as const),
          {
            source: source.value || undefined,
            status: droppedMode.value ? undefined : status.value || undefined,
            q: appliedSearch.value || undefined,
          },
        ] as const,
    ),
    queryFn: async ({ queryKey: [, mode, params], signal }) => {
      if (mode === 'dropped') return fetchDroppedVacancies(params, signal);
      return { items: await fetchVacancies(params, signal), updatedAt: null };
    },
  });

  const update = useMutation({
    mutationKey: updateKey,
    mutationFn: ({ id, patch }: VacancyUpdate) => updateVacancy(id, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listKey }),
    onError: onUpdateError,
  });

  // Pending changes are applied to each displayed result. A failed change drops
  // out independently, so its rollback can't overwrite another pending change.
  const pendingUpdates = useMutationState({
    filters: { mutationKey: updateKey, status: 'pending' },
    select: (mutation) => mutation.state.variables as VacancyUpdate,
  });

  const items = computed(() => {
    const rows = list.data.value?.items ?? [];
    if (droppedMode.value || !pendingUpdates.value.length) return rows;

    const patches = new Map<number, VacancyUpdate['patch']>();
    for (const { id, patch } of pendingUpdates.value) {
      patches.set(id, { ...patches.get(id), ...patch });
    }

    return rows
      .map((row): Vacancy => {
        const patch = patches.get(row.id);
        return patch ? { ...row, ...patch } : row;
      })
      .filter((row) =>
        status.value
          ? row.status === status.value
          : !INACTIVE_VACANCY_STATUSES.includes(row.status),
      );
  });

  function markOpened(id: number) {
    if (items.value.some((item) => item.id === id && !item.opened)) {
      update.mutate({ id, patch: { opened: true } });
    }
  }

  return {
    droppedMode,
    appliedSearch,
    items,
    updatedAt: computed(() => list.data.value?.updatedAt),
    isLoading: list.isLoading,
    isError: computed(() => list.isError.value && !list.data.value),
    retry: list.refetch,
    markOpened,
    setStatus: (id: number, status: Vacancy['status']) => update.mutate({ id, patch: { status } }),
  };
}
