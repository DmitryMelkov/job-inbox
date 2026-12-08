<script setup lang="ts">
import { mdiArrowDown, mdiArrowUp, mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js';
import { computed, ref } from 'vue';
import { VBtn } from 'vuetify/components/VBtn';
import { VCard, VCardActions, VCardText, VCardTitle } from 'vuetify/components/VCard';
import { VChip } from 'vuetify/components/VChip';
import { VDialog } from 'vuetify/components/VDialog';
import { VHighlight } from 'vuetify/components/VHighlight';
import { VIcon } from 'vuetify/components/VIcon';
import { VTable } from 'vuetify/components/VTable';
import { VTooltip } from 'vuetify/components/VTooltip';
import { SOURCE_LABELS, type Vacancy } from '../api';

const props = defineProps<{ items: Vacancy[]; readOnly: boolean; search: string }>();
const emit = defineEmits<{ hide: [id: number]; unhide: [id: number]; opened: [id: number] }>();

type SortKey = 'date' | 'title' | 'source';
const pendingHide = ref<Vacancy | null>(null);
const sortKey = ref<SortKey>('date');
const sortDirection = ref<'asc' | 'desc'>('desc');

function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('ru-RU');
}

function dateValue(row: Vacancy): number {
  return Date.parse(row.published_at || row.created_at) || 0;
}

const compare: Record<SortKey, (left: Vacancy, right: Vacancy) => number> = {
  date: (left, right) => dateValue(left) - dateValue(right),
  title: (left, right) => left.title.localeCompare(right.title, 'ru'),
  source: (left, right) => left.source.localeCompare(right.source),
};

const sorted = computed(() => {
  const compareRows = compare[sortKey.value];
  const direction = sortDirection.value === 'asc' ? 1 : -1;
  return [...props.items].sort((left, right) => direction * compareRows(left, right));
});

const sortIcon = computed(() => (sortDirection.value === 'asc' ? mdiArrowUp : mdiArrowDown));
const ariaSort = computed(() => (sortDirection.value === 'asc' ? 'ascending' : 'descending'));

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDirection.value = sortDirection.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortKey.value = key;
    sortDirection.value = key === 'date' ? 'desc' : 'asc';
  }
}

function markOpened(item: Vacancy) {
  if (!props.readOnly && !item.opened) emit('opened', item.id);
}

function confirmHide() {
  if (pendingHide.value && !props.readOnly) emit('hide', pendingHide.value.id);
  pendingHide.value = null;
}
</script>

<template>
  <VCard
    v-if="!items.length"
    variant="outlined"
    class="pa-8 text-center text-medium-emphasis list-surface empty-list"
  >
    {{
      search
        ? 'По запросу ничего не найдено.'
        : 'Пока пусто. Нажми «Обновить», чтобы собрать вакансии.'
    }}
  </VCard>

  <VTable v-else density="compact" gridlines="horizontal" hover class="list-surface vacancies">
    <thead>
      <tr>
        <th scope="col" class="row-index text-end">#</th>
        <th scope="col" :aria-sort="sortKey === 'title' ? ariaSort : undefined">
          <button class="sort-button" type="button" @click="toggleSort('title')">
            Вакансия <VIcon v-if="sortKey === 'title'" :icon="sortIcon" size="16" />
          </button>
        </th>
        <th scope="col" class="salary-column">Зарплата</th>
        <th
          scope="col"
          class="source-column"
          :aria-sort="sortKey === 'source' ? ariaSort : undefined"
        >
          <button class="sort-button" type="button" @click="toggleSort('source')">
            Источник <VIcon v-if="sortKey === 'source'" :icon="sortIcon" size="16" />
          </button>
        </th>
        <th scope="col" class="date-column" :aria-sort="sortKey === 'date' ? ariaSort : undefined">
          <button class="sort-button" type="button" @click="toggleSort('date')">
            Дата <VIcon v-if="sortKey === 'date'" :icon="sortIcon" size="16" />
          </button>
        </th>
        <th v-if="!readOnly" scope="col" aria-label="Действия" class="action-column" />
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="(item, index) in sorted"
        :key="`${item.source}:${item.external_id}:${item.id}`"
        :class="{
          'vacancy-muted':
            !readOnly &&
            (item.opened ||
              item.status === 'hidden' ||
              item.status === 'rejected' ||
              item.status === 'archived'),
        }"
      >
        <td class="row-index text-end">{{ index + 1 }}</td>
        <td class="vacancy-title">
          <div class="title-line">
            <a
              :href="item.url"
              target="_blank"
              rel="noreferrer"
              @click="markOpened(item)"
              @auxclick.middle="markOpened(item)"
              @contextmenu="markOpened(item)"
            >
              <VHighlight v-if="search" :text="item.title" :query="search" ignore-case match-all />
              <template v-else>{{ item.title }}</template>
            </a>
            <VChip v-if="readOnly" size="x-small" color="warning" variant="outlined"
              >отрезана</VChip
            >
            <template v-else>
              <VChip
                v-if="item.status === 'applied'"
                size="x-small"
                color="success"
                variant="outlined"
                >отклик</VChip
              >
              <VChip v-if="item.status === 'new' && !item.opened" size="x-small" variant="outlined"
                >новая</VChip
              >
              <VChip v-if="item.opened" size="x-small" variant="outlined">открыто</VChip>
              <VChip v-if="item.status === 'hidden'" size="x-small" variant="tonal">скрыта</VChip>
              <VChip
                v-if="item.status === 'rejected'"
                size="x-small"
                color="error"
                variant="outlined"
              >
                отказ
              </VChip>
              <VChip v-if="item.status === 'archived'" size="x-small" variant="tonal">
                в архиве
              </VChip>
            </template>
          </div>
          <div v-if="item.company" class="vacancy-company">
            <VHighlight v-if="search" :text="item.company" :query="search" ignore-case match-all />
            <template v-else>{{ item.company }}</template>
          </div>
        </td>
        <td>{{ item.salary || '—' }}</td>
        <td>
          <VChip size="x-small" color="primary" variant="outlined">{{
            SOURCE_LABELS[item.source] ?? item.source
          }}</VChip>
        </td>
        <td class="date-column">{{ formatDate(item.published_at || item.created_at) }}</td>
        <td v-if="!readOnly" class="action-cell">
          <VTooltip
            v-if="item.status !== 'rejected' && item.status !== 'archived'"
            location="top"
            :text="item.status === 'hidden' ? 'Вернуть в список' : 'Убрать из списка'"
          >
            <template #activator="{ props: activator }">
              <VBtn
                v-bind="activator"
                variant="text"
                size="small"
                :icon="item.status === 'hidden' ? mdiEyeOutline : mdiEyeOffOutline"
                :aria-label="item.status === 'hidden' ? 'Вернуть' : 'Скрыть'"
                @click="item.status === 'hidden' ? emit('unhide', item.id) : (pendingHide = item)"
              />
            </template>
          </VTooltip>
        </td>
      </tr>
    </tbody>
  </VTable>

  <VDialog
    :model-value="Boolean(pendingHide) && !readOnly"
    max-width="420"
    aria-labelledby="hide-vacancy-title"
    aria-describedby="hide-vacancy-description"
    @update:model-value="pendingHide = null"
  >
    <VCard v-if="pendingHide" rounded="lg">
      <VCardTitle id="hide-vacancy-title" tag="h2" class="hide-dialog__title">
        Убрать из списка?
      </VCardTitle>
      <VCardText id="hide-vacancy-description" class="hide-dialog__description">
        «{{ pendingHide.title }}» исчезнет из активного списка. Потом можно вернуть через фильтр
        «Скрытые».
      </VCardText>
      <VCardActions class="hide-dialog__actions">
        <VBtn size="small" variant="text" @click="pendingHide = null">Отмена</VBtn>
        <VBtn size="small" variant="flat" color="primary" @click="confirmHide">Убрать</VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped>
.list-surface {
  overflow: hidden;
  border: thin solid rgba(var(--v-theme-on-surface), 0.16);
  border-radius: 11px;
}

.empty-list {
  font-size: 0.875rem;
}

.hide-dialog__title {
  padding: 16px 18px 8px;
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.35;
  white-space: normal;
}

.hide-dialog__description {
  padding: 0 18px 12px;
  font-size: 0.875rem;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.hide-dialog__actions {
  min-height: 0;
  padding: 4px 14px 12px;
}

.vacancies {
  --v-table-header-height: 41px;
  --v-table-row-height: 62px;
  --v-border-opacity: 0.14;
  font-size: 0.875rem;
  --v-highlight-background: #fff0b5;
  --v-highlight-color: #473600;
}

.vacancies :deep(table) {
  min-width: 690px;
  table-layout: fixed;
}

.vacancies :deep(th) {
  color: rgba(var(--v-theme-on-surface), 0.67);
  font-weight: 600;
}

.vacancies :deep(.v-chip) {
  max-width: 100%;
  height: 26px;
  padding-inline: 8px;
  font-size: 0.8125rem;
}

.vacancies :deep(.v-chip__content) {
  overflow: hidden;
  text-overflow: ellipsis;
  display: inline-block;
}

.sort-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  white-space: nowrap;
}

.sort-button:hover {
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.sort-button:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
}

.row-index {
  width: 46px;
  color: rgba(var(--v-theme-on-surface), 0.67);
  font-variant-numeric: tabular-nums;
  user-select: none;
}

.salary-column {
  width: 21.5%;
}

.source-column {
  width: 10.5%;
}

.date-column {
  width: 9%;
  white-space: nowrap;
}

.action-column {
  width: 56px;
}

.vacancies .action-cell {
  padding-inline: 5px;
  text-align: center;
}

.vacancy-title {
  padding-block: 6px;
}

.title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 3px 8px;
}

.title-line a {
  color: rgb(var(--v-theme-primary));
  font-weight: 700;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.title-line a:hover {
  text-decoration: underline;
}

.vacancy-company {
  color: rgba(var(--v-theme-on-surface), 0.67);
  overflow-wrap: anywhere;
}

.vacancy-muted {
  color: #727272;
  background-color: #f8f8f8;
}

.vacancy-muted :is(.title-line a, .vacancy-company, .row-index) {
  color: inherit;
}

.vacancy-muted :deep(.v-chip) {
  opacity: 0.8;
}

@media (max-width: 760px) {
  .salary-column {
    width: 122px;
  }

  .source-column {
    width: 115px;
  }

  .date-column {
    width: 106px;
  }
}
</style>
