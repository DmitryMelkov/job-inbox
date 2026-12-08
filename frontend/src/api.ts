export const VACANCY_SOURCES = ['hh', 'habr', 'getmatch', 'zarplata'] as const;
export type VacancySource = (typeof VACANCY_SOURCES)[number];

export const APPLICATION_SOURCES = VACANCY_SOURCES;
export type ApplicationSource = VacancySource;

export const SOURCE_LABELS: Record<VacancySource, string> = {
  hh: 'hh',
  habr: 'habr',
  getmatch: 'getmatch',
  zarplata: 'Зарплата.ру',
};

export type VacancyStatus = 'new' | 'applied' | 'hidden' | 'rejected' | 'archived';
export const INACTIVE_VACANCY_STATUSES: readonly VacancyStatus[] = [
  'hidden',
  'rejected',
  'archived',
];

export interface Vacancy {
  id: number;
  source: VacancySource;
  external_id: string;
  title: string;
  company: string;
  url: string;
  salary: string | null;
  published_at: string | null;
  status: VacancyStatus;
  opened: boolean;
  created_at: string;
}

export interface ScanSourceStats {
  source: VacancySource;
  seen: number;
  kept: number;
  dropped: number;
}

export interface ScanResult {
  added: number;
  updated: number;
  errors: string[];
  sources: ScanSourceStats[];
}

export interface ListParams {
  status?: string;
  source?: string;
  q?: string;
}

export type JobKind = 'scan' | 'applications';
export type JobPhase = 'queued' | 'running' | 'done' | 'error';

export interface JobProgress {
  current: number;
  total: number;
  message: string;
}

export interface JobRecord {
  id: string;
  kind: JobKind;
  phase: JobPhase;
  progress: JobProgress;
  result?: ScanResult | CheckApplicationsResult;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3001').replace(/\/$/, '');

function toQuery(params: ListParams): string {
  const sp = new URLSearchParams();
  if (params.status) sp.set('status', params.status);
  if (params.source) sp.set('source', params.source);
  if (params.q) sp.set('q', params.q);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchVacancies(
  params: ListParams = {},
  signal?: AbortSignal,
): Promise<Vacancy[]> {
  const res = await fetch(`${API_URL}/api/vacancies${toQuery(params)}`, { signal });
  if (!res.ok) throw new Error(`Не удалось загрузить вакансии (${res.status})`);
  return res.json();
}

/** Отрезанные title-фильтром на последнем скане (память API). */
export async function fetchDroppedVacancies(
  params: Omit<ListParams, 'status'> = {},
  signal?: AbortSignal,
): Promise<{ items: Vacancy[]; updatedAt: string | null }> {
  const sp = new URLSearchParams();
  if (params.source) sp.set('source', params.source);
  if (params.q) sp.set('q', params.q);
  const qs = sp.toString();
  const res = await fetch(`${API_URL}/api/vacancies/dropped${qs ? `?${qs}` : ''}`, { signal });
  if (!res.ok) throw new Error(`Не удалось загрузить отрезанные (${res.status})`);
  return res.json();
}

export async function updateVacancy(
  id: number,
  patch: { status?: VacancyStatus; opened?: boolean },
): Promise<Vacancy> {
  const res = await fetch(`${API_URL}/api/vacancies/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`Не удалось обновить вакансию (${res.status})`);
  return res.json();
}

export async function fetchJob(id: string): Promise<JobRecord> {
  const res = await fetch(`${API_URL}/api/jobs/${id}`);
  if (!res.ok) throw new Error(`Не удалось получить задачу (${res.status})`);
  return res.json();
}

/** Запускает фоновую задачу и ждёт завершения, вызывая onUpdate на каждом тике. */
export async function waitForJob(
  start: () => Promise<JobRecord>,
  onUpdate?: (job: JobRecord) => void,
): Promise<JobRecord> {
  let job = await start();
  onUpdate?.(job);

  while (job.phase === 'queued' || job.phase === 'running') {
    await sleep(700);
    job = await fetchJob(job.id);
    onUpdate?.(job);
  }

  if (job.phase === 'error') {
    throw new Error(job.error || 'Задача завершилась с ошибкой');
  }
  return job;
}

export async function runScan(queries: string[]): Promise<JobRecord> {
  const res = await fetch(`${API_URL}/api/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ queries }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Скан не удался (${res.status})`);
  return data as JobRecord;
}

export interface AppSettings {
  queries: string[];
  autoScanEnabled: boolean;
  intervalMinutes: number;
  unreadNewCount: number;
  lastScanAt: string | null;
  lastAdded: number;
}

export interface AutoscanSnapshot {
  enabled: boolean;
  intervalMinutes: number;
  queries: string[];
  nextAt: string | null;
  lastScanAt: string | null;
  lastAdded: number;
  unreadNewCount: number;
  busy: boolean;
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await fetch(`${API_URL}/api/settings`);
  if (!res.ok) throw new Error(`Не удалось загрузить настройки (${res.status})`);
  return res.json();
}

export async function patchSettings(patch: {
  queries?: string[];
  autoScanEnabled?: boolean;
  intervalMinutes?: number;
}): Promise<AppSettings> {
  const res = await fetch(`${API_URL}/api/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Не удалось сохранить настройки (${res.status})`);
  return data as AppSettings;
}

export async function fetchAutoscan(): Promise<AutoscanSnapshot> {
  const res = await fetch(`${API_URL}/api/autoscan`);
  if (!res.ok) throw new Error(`Не удалось получить статус автоскана (${res.status})`);
  return res.json();
}

export async function ackAutoscan(): Promise<AppSettings> {
  const res = await fetch(`${API_URL}/api/autoscan/ack`, { method: 'POST' });
  if (!res.ok) throw new Error(`Не удалось сбросить счётчик (${res.status})`);
  return res.json();
}

export type AuthStatus = Record<ApplicationSource, boolean>;

export interface CheckApplicationsResult {
  checked: number;
  applied: number;
  rejected?: number;
  archived?: number;
  skipped: number;
  errors: string[];
}

export async function fetchAuthStatus(): Promise<AuthStatus> {
  const res = await fetch(`${API_URL}/api/auth/status`);
  if (!res.ok) throw new Error(`Не удалось получить статус сессий (${res.status})`);
  return res.json();
}

export async function loginSource(
  source: ApplicationSource,
): Promise<{ ok: boolean; message: string }> {
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Логин не удался (${res.status})`);
  return data;
}

export async function startCheckApplications(params: {
  source?: ApplicationSource;
  limit?: number;
}): Promise<JobRecord> {
  const res = await fetch(`${API_URL}/api/applications/check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Проверка не удалась (${res.status})`);
  return data as JobRecord;
}
