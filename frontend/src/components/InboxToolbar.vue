<script setup lang="ts">
import { mdiMagnify, mdiTune } from '@mdi/js';
import { computed, ref } from 'vue';
import { VBtn } from 'vuetify/components/VBtn';
import { VCard, VCardText, VCardTitle } from 'vuetify/components/VCard';
import { VCheckbox } from 'vuetify/components/VCheckbox';
import { VDivider } from 'vuetify/components/VDivider';
import { VMenu } from 'vuetify/components/VMenu';
import { VSelect } from 'vuetify/components/VSelect';
import { VSwitch } from 'vuetify/components/VSwitch';
import { VTextField } from 'vuetify/components/VTextField';
import { VTooltip } from 'vuetify/components/VTooltip';
import {
  APPLICATION_SOURCES,
  SOURCE_LABELS,
  VACANCY_SOURCES,
  type ApplicationSource,
  type AuthStatus,
} from '../api';
import { isScanPreset, parseScanQueries, SCAN_PRESETS } from '../scanQueries';
import type { SourceFilter, StatusFilter } from '../stores/filters';

const props = defineProps<{
  queries: string;
  scanning: boolean;
  checking: boolean;
  loggingIn: ApplicationSource | null;
  authStatus?: AuthStatus;
  autoScanEnabled: boolean;
  autoScanPending: boolean;
  nextScanLabel: string | null;
  intervalMinutes?: number;
}>();

const search = defineModel<string>('search', { required: true });
const source = defineModel<SourceFilter>('source', { required: true });
const status = defineModel<StatusFilter>('status', { required: true });
const emit = defineEmits<{
  'update:queries': [value: string];
  'update:autoScanEnabled': [value: boolean];
  scan: [];
  login: [source: ApplicationSource];
  check: [];
}>();

const sourceOptions = [
  { title: 'Все', value: '' },
  ...VACANCY_SOURCES.map((id) => ({ title: SOURCE_LABELS[id], value: id })),
];

const statusOptions = [
  { title: 'Активные', value: '' },
  { title: 'Новые', value: 'new' },
  { title: 'Отклики', value: 'applied' },
  { title: 'Отказы', value: 'rejected' },
  { title: 'Архив', value: 'archived' },
  { title: 'Скрытые', value: 'hidden' },
  { title: 'Отрезанные', value: 'dropped' },
];

const filterListProps = { density: 'compact', class: 'inbox-filter-options' } as const;

const menuOpen = ref(false);
const extraInput = ref('');
const busy = computed(() => props.scanning || props.checking || Boolean(props.loggingIn));
const tokens = computed(() => parseScanQueries(props.queries));
const activePresets = computed(() =>
  SCAN_PRESETS.filter((preset) => tokens.value.includes(preset)),
);

function changeMenu(open: boolean) {
  menuOpen.value = open;
  if (open) extraInput.value = tokens.value.filter((token) => !isScanPreset(token)).join(', ');
}

function changeExtra(value: string | null) {
  extraInput.value = value ?? '';
  publishQueries(activePresets.value);
}

function changePreset(preset: (typeof SCAN_PRESETS)[number], checked: boolean) {
  const selected = new Set(activePresets.value);
  if (checked) selected.add(preset);
  else selected.delete(preset);
  publishQueries(SCAN_PRESETS.filter((item) => selected.has(item)));
}

function publishQueries(presets: readonly string[]) {
  const extra = parseScanQueries(extraInput.value).filter((token) => !isScanPreset(token));
  emit('update:queries', [...presets, ...extra].join(', '));
}
</script>

<template>
  <section aria-label="Управление вакансиями" class="toolbar mb-3">
    <div class="toolbar__row">
      <div class="toolbar__group toolbar__sources" aria-label="Вход на площадки" role="group">
        <VTooltip v-for="item in APPLICATION_SOURCES" :key="item" location="bottom">
          <template #activator="{ props: activator }">
            <VBtn
              v-bind="activator"
              size="x-small"
              rounded="pill"
              class="source-button"
              :color="authStatus?.[item] ? 'success' : undefined"
              :variant="authStatus?.[item] ? 'flat' : 'outlined'"
              :disabled="busy && loggingIn !== item"
              :loading="loggingIn === item"
              :aria-label="`Войти в ${SOURCE_LABELS[item]}`"
              @click="emit('login', item)"
            >
              {{ SOURCE_LABELS[item] }}
            </VBtn>
          </template>
          {{
            authStatus?.[item]
              ? `Сессия ${SOURCE_LABELS[item]} сохранена. Клик — войти снова`
              : `Войти в ${SOURCE_LABELS[item]} (откроется Chrome)`
          }}
        </VTooltip>
      </div>

      <div class="toolbar__group toolbar__actions">
        <VMenu
          :model-value="menuOpen"
          :close-on-content-click="false"
          location="bottom end"
          :offset="6"
          @update:model-value="changeMenu"
        >
          <template #activator="{ props: activator }">
            <VBtn
              v-bind="activator"
              size="small"
              variant="outlined"
              color="primary"
              class="action-button action-button--queries"
              :prepend-icon="mdiTune"
              :disabled="busy"
            >
              Запросы{{ tokens.length ? ` (${tokens.length})` : '' }}
            </VBtn>
          </template>
          <VCard class="query-menu">
            <VCardTitle tag="h2" class="query-menu__title">Запросы для скана</VCardTitle>
            <VCardText class="query-menu__body">
              <VCheckbox
                v-for="preset in SCAN_PRESETS"
                :key="preset"
                :label="preset"
                class="query-menu__preset"
                :model-value="activePresets.includes(preset)"
                color="primary"
                density="compact"
                hide-details
                @update:model-value="changePreset(preset, $event === true)"
              />
              <VDivider class="my-2" />
              <VTextField
                :model-value="extraInput"
                class="query-menu__extra"
                label="Ещё слова"
                placeholder="next, typescript…"
                hint="Через запятую, сверх галочек"
                persistent-hint
                variant="outlined"
                density="compact"
                @update:model-value="changeExtra"
              />
            </VCardText>
          </VCard>
        </VMenu>
        <VTooltip location="bottom">
          <template #activator="{ props: activator }">
            <VSwitch
              v-bind="activator"
              class="autoscan"
              :model-value="autoScanEnabled"
              :disabled="busy || autoScanPending"
              color="primary"
              density="compact"
              aria-label="Авто"
              hide-details
              @update:model-value="emit('update:autoScanEnabled', $event === true)"
            >
              <template #label>
                Авто
                <span v-if="autoScanEnabled && nextScanLabel" class="autoscan__countdown">
                  {{ nextScanLabel }}
                </span>
              </template>
            </VSwitch>
          </template>
          {{
            intervalMinutes
              ? `Автоскан каждые ${intervalMinutes} мин, даже если UI закрыт`
              : 'Автоскан работает, даже если UI закрыт'
          }}
        </VTooltip>
        <VBtn
          color="primary"
          size="small"
          class="action-button"
          :loading="scanning"
          :disabled="(busy && !scanning) || tokens.length === 0"
          @click="emit('scan')"
        >
          {{ scanning ? 'Обновляю…' : 'Обновить' }}
        </VBtn>
        <VBtn
          color="secondary"
          size="small"
          class="action-button"
          :loading="checking"
          :disabled="busy && !checking"
          @click="emit('check')"
        >
          {{ checking ? 'Проверяю…' : 'Проверить отклики' }}
        </VBtn>
      </div>
    </div>

    <div class="toolbar__filters">
      <VTextField
        v-model="search"
        aria-label="Фильтр списка"
        placeholder="Фильтр списка (название, компания…)"
        :prepend-inner-icon="mdiMagnify"
        color="primary"
        rounded="pill"
        density="compact"
        variant="outlined"
        hide-details
      />
      <VSelect
        v-model="source"
        :items="sourceOptions"
        :list-props="filterListProps"
        aria-label="Источник"
        color="primary"
        rounded="pill"
        density="compact"
        variant="outlined"
        hide-details
      >
        <template #selection="{ internalItem }">
          {{ internalItem.value ? internalItem.title : 'Источник' }}
        </template>
      </VSelect>
      <VSelect
        v-model="status"
        :items="statusOptions"
        :list-props="filterListProps"
        aria-label="Показ"
        color="primary"
        rounded="pill"
        density="compact"
        variant="outlined"
        hide-details
      >
        <template #selection="{ internalItem }">
          {{ internalItem.value ? internalItem.title : 'Показ' }}
        </template>
      </VSelect>
    </div>
  </section>
</template>

<style scoped>
.toolbar {
  display: grid;
  gap: 12px;
  padding: 6px 11px 9px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-on-surface), 0.14);
  border-radius: 11px;
}

.toolbar__row,
.toolbar__group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.toolbar__row {
  justify-content: space-between;
}

.toolbar__actions {
  gap: 8px 12px;
}

.source-button {
  min-width: 0;
  height: 26px;
  padding-inline: 9px;
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: normal;
}

.action-button {
  height: 34px;
  padding-inline: 12px;
  border-radius: 10px;
  font-size: 0.8125rem;
  font-weight: 700;
  letter-spacing: 0.015em;
  text-transform: uppercase;
}

.action-button--queries {
  border-color: rgba(var(--v-theme-primary), 0.5);
  font-weight: 500;
}

.autoscan :deep(.v-label) {
  gap: 6px;
  color: rgb(var(--v-theme-on-surface));
  font-size: 0.875rem;
  opacity: 1;
  white-space: nowrap;
}

.autoscan :deep(.v-selection-control) {
  --v-switch-track-height: 13px;
  --v-switch-thumb-width: 18px;
  --v-switch-thumb-height: 18px;
}

.autoscan__countdown {
  color: rgba(var(--v-theme-on-surface), 0.7);
  font-size: 0.75rem;
}

.toolbar__filters {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(130px, 0.275fr) minmax(145px, 0.3fr);
  gap: 7px;
}

.toolbar__filters :deep(.v-field) {
  --v-input-control-height: 34px;
  --v-field-input-padding-top: 0px;
  --v-field-input-padding-bottom: 0px;
  font-size: 0.875rem;
}

.toolbar__filters :deep(.v-field__input) {
  align-items: center;
  font-size: inherit;
}

.toolbar__filters :deep(.v-field__prepend-inner > .v-icon) {
  font-size: 1.125rem;
  margin-inline-end: 8px;
}

.toolbar__filters :deep(.v-field__append-inner > .v-icon) {
  font-size: 1.125rem;
}

.toolbar__filters :deep(.v-field--focused .v-field__outline) {
  color: rgb(var(--v-theme-primary));
}

.query-menu {
  width: min(264px, calc(100vw - 32px));
  border-radius: 10px;
}

.query-menu__title {
  padding: 12px 14px 6px;
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1.4;
}

.query-menu__body {
  padding: 0 14px 12px;
}

.query-menu__preset {
  --v-input-control-height: 30px;
}

.query-menu__preset :deep(.v-label) {
  font-size: 0.875rem;
}

.query-menu__preset :deep(.v-selection-control__input > .v-icon) {
  font-size: 18px;
}

.query-menu__extra :deep(.v-field) {
  --v-input-control-height: 36px;
  --v-field-input-padding-top: 6px;
  --v-field-input-padding-bottom: 6px;
  font-size: 0.875rem;
}

.query-menu__extra :deep(.v-field-label),
.query-menu__extra :deep(.v-field__input) {
  font-size: inherit;
}

:global(.inbox-filter-options .v-list-item) {
  min-height: 34px;
  padding-inline: 14px;
}

:global(.inbox-filter-options .v-list-item-title) {
  font-size: 0.875rem;
  line-height: 1.4;
}

@media (max-width: 680px) {
  .toolbar {
    gap: 10px;
  }

  .toolbar__actions {
    column-gap: 8px;
  }

  .toolbar__filters {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .toolbar__filters > :first-child {
    grid-column: 1 / -1;
  }
}
</style>
