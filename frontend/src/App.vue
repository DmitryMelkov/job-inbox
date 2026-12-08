<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import { VAlert } from 'vuetify/components/VAlert';
import { VApp } from 'vuetify/components/VApp';
import { VBtn } from 'vuetify/components/VBtn';
import { VContainer } from 'vuetify/components/VGrid';
import { VMain } from 'vuetify/components/VMain';
import { VProgressCircular } from 'vuetify/components/VProgressCircular';
import { VProgressLinear } from 'vuetify/components/VProgressLinear';
import { VSnackbar } from 'vuetify/components/VSnackbar';
import InboxToolbar from './components/InboxToolbar.vue';
import VacancyList from './components/VacancyList.vue';
import { useAutoscan } from './composables/useAutoscan';
import { useInboxJobs, type Notify } from './composables/useInboxJobs';
import { useVacancies } from './composables/useVacancies';
import { parseScanQueries } from './scanQueries';
import { useFiltersStore } from './stores/filters';

const { source, status, search } = storeToRefs(useFiltersStore());
const notice = ref<{ severity: Parameters<Notify>[0]; message: string }>();
const noticeOpen = ref(false);
const noticeId = ref(0);

const notify: Notify = (severity, message) => {
  notice.value = { severity, message };
  noticeId.value++;
  noticeOpen.value = true;
};

const { progress, authStatus, scanning, checking, loggingIn, scan, login, check } =
  useInboxJobs(notify);
const { queries, changeQueries, enabled, toggling, toggle, nextScanLabel, intervalMinutes } =
  useAutoscan(scanning, notify);
const {
  droppedMode,
  appliedSearch,
  items,
  updatedAt,
  isLoading,
  isError,
  retry,
  markOpened,
  setStatus,
} = useVacancies(() => notify('error', 'Не удалось обновить вакансию'));

const droppedAt = computed(() =>
  updatedAt.value ? new Date(updatedAt.value).toLocaleString('ru-RU') : null,
);

const progressPercent = computed(() => {
  const job = progress.value;
  return job?.total ? Math.min(100, Math.round((job.current / job.total) * 100)) : 0;
});

function startScan() {
  const terms = parseScanQueries(queries.value);
  if (terms.length) scan(terms);
}
</script>

<template>
  <VApp>
    <VMain>
      <VContainer class="inbox">
        <InboxToolbar
          v-model:search="search"
          v-model:source="source"
          v-model:status="status"
          :queries="queries"
          :scanning="scanning"
          :checking="checking"
          :logging-in="loggingIn"
          :auth-status="authStatus"
          :auto-scan-enabled="enabled"
          :auto-scan-pending="toggling"
          :next-scan-label="nextScanLabel"
          :interval-minutes="intervalMinutes"
          @update:queries="changeQueries"
          @update:auto-scan-enabled="toggle"
          @scan="startScan"
          @login="login"
          @check="check(source)"
        />

        <div v-if="scanning || checking" class="mb-3" role="status">
          <VProgressLinear
            :model-value="progressPercent"
            :indeterminate="!progress?.total"
            color="primary"
            :height="6"
            rounded
          />
          <div class="scan-progress-label mt-1">
            {{ progress?.message || (scanning ? 'Скан…' : 'Проверка откликов…') }}
            <template v-if="progress?.total">
              ({{ progress.current }}/{{ progress.total }})
            </template>
          </div>
        </div>

        <VAlert
          v-if="loggingIn"
          type="info"
          variant="tonal"
          density="compact"
          class="inbox-alert mb-3"
        >
          Открылось окно Chrome — войди на сайте. После входа нажми «Проверить отклики».
        </VAlert>

        <VAlert
          v-if="droppedMode"
          type="warning"
          variant="tonal"
          density="compact"
          class="inbox-alert mb-3"
        >
          Отрезанные title-фильтром на последнем скане<span v-if="droppedAt">
            ({{ droppedAt }})</span
          >. После рестарта API список пуст, пока снова не нажмёшь «Обновить».
        </VAlert>

        <div
          v-if="isLoading"
          class="d-flex justify-center py-12"
          role="status"
          aria-label="Загрузка вакансий"
        >
          <VProgressCircular indeterminate color="primary" />
        </div>
        <VAlert
          v-else-if="isError"
          type="error"
          variant="tonal"
          density="compact"
          class="inbox-alert"
        >
          Не удалось загрузить {{ droppedMode ? 'отрезанные вакансии' : 'вакансии' }}.
          <template #append>
            <VBtn size="small" variant="text" @click="retry()">Повторить</VBtn>
          </template>
        </VAlert>
        <VacancyList
          v-else
          :items="items"
          :read-only="droppedMode"
          :search="appliedSearch"
          @hide="setStatus($event, 'hidden')"
          @unhide="setStatus($event, 'new')"
          @opened="markOpened"
        />

        <VSnackbar
          v-if="notice"
          :key="noticeId"
          v-model="noticeOpen"
          :color="notice.severity"
          :timeout="6000"
          location="bottom center"
        >
          <span class="inbox-notice">{{ notice.message }}</span>
          <template #actions>
            <VBtn size="small" variant="text" @click="noticeOpen = false">Закрыть</VBtn>
          </template>
        </VSnackbar>
      </VContainer>
    </VMain>
  </VApp>
</template>

<style scoped>
.inbox {
  max-width: 1440px;
  padding: 8px 15px;
}

.scan-progress-label {
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.75rem;
  line-height: 1.4;
}

.inbox-alert {
  font-size: 0.875rem;
  line-height: 1.45;
}

.inbox-notice {
  font-size: 0.8125rem;
}

@media (max-width: 680px) {
  .inbox {
    padding-inline: 12px;
  }
}
</style>
