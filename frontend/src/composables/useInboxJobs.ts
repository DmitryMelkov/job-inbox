import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query';
import { computed, ref } from 'vue';
import {
  APPLICATION_SOURCES,
  fetchAuthStatus,
  loginSource,
  runScan,
  startCheckApplications,
  waitForJob,
  type CheckApplicationsResult,
  type JobRecord,
  type ScanResult,
} from '../api';
import type { SourceFilter } from '../stores/filters';

export type Notify = (severity: 'success' | 'info' | 'warning' | 'error', message: string) => void;

export function useInboxJobs(notify: Notify) {
  const queryClient = useQueryClient();
  const progress = ref<JobRecord['progress'] | null>(null);
  const auth = useQuery({ queryKey: ['auth-status'], queryFn: fetchAuthStatus });

  function trackProgress(job: JobRecord) {
    progress.value = job.progress;
  }

  function reportResult(message: string, errors: string[]) {
    if (errors.length) {
      notify('warning', `${message}. ${errors.slice(0, 2).join('; ')}`);
    } else {
      notify('success', message);
    }
  }

  function reportError(error: Error) {
    notify('error', error.message);
  }

  const scan = useMutation({
    mutationFn: (queries: string[]) => waitForJob(() => runScan(queries), trackProgress),
    onSuccess: async (job) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['vacancies'] }),
        queryClient.invalidateQueries({ queryKey: ['autoscan'] }),
      ]);
      const result = job.result as ScanResult | undefined;
      if (!result) {
        notify('success', 'Скан завершён');
        return;
      }

      const titleStats = (result.sources ?? [])
        .map((source) => `${source.source} ${source.kept}/${source.seen} (−${source.dropped})`)
        .join(', ');
      reportResult(
        `Скан: +${result.added} новых, ${result.updated} обновлено${titleStats ? `. Title: ${titleStats}` : ''}`,
        result.errors,
      );
    },
    onError: reportError,
    onSettled: () => {
      progress.value = null;
    },
  });

  const login = useMutation({
    mutationFn: loginSource,
    onSuccess: async (result) => {
      notify('success', result.message);
      await queryClient.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: reportError,
  });

  const check = useMutation({
    mutationFn: (source: SourceFilter) =>
      waitForJob(
        () =>
          startCheckApplications({
            source: APPLICATION_SOURCES.find((item) => item === source),
            limit: 30,
          }),
        trackProgress,
      ),
    onSuccess: async (job) => {
      await queryClient.invalidateQueries({ queryKey: ['vacancies'] });
      const result = job.result as CheckApplicationsResult | undefined;
      if (!result) {
        notify('success', 'Проверка откликов завершена');
        return;
      }

      reportResult(
        `Отклики: проверено ${result.checked}, откликов ${result.applied}, отказов ${result.rejected ?? 0}, в архиве ${result.archived ?? 0}, пропущено ${result.skipped}`,
        result.errors,
      );
    },
    onError: reportError,
    onSettled: () => {
      progress.value = null;
    },
  });

  return {
    progress,
    authStatus: auth.data,
    scanning: scan.isPending,
    checking: check.isPending,
    loggingIn: computed(() => (login.isPending.value ? (login.variables.value ?? null) : null)),
    scan: scan.mutate,
    login: login.mutate,
    check: check.mutate,
  };
}
