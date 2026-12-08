import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { VacancySource, VacancyStatus } from '../api';

export type SourceFilter = VacancySource | '';
export type StatusFilter = VacancyStatus | 'dropped' | '';

export const useFiltersStore = defineStore('filters', () => {
  const source = ref<SourceFilter>('');
  const status = ref<StatusFilter>('');
  const search = ref('');

  return { source, status, search };
});
