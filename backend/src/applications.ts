import { checkVacancyApplied } from './browser/checkApplied.js';
import { hasSession, openPersistentContext, randomDelay, sleep } from './browser/session.js';
import { listVacancies, saveApplicationStatus } from './db.js';
import { isApplicationSource, type ApplicationSource, type VacancyRow } from './types.js';

export interface CheckApplicationsOptions {
  source?: ApplicationSource;
  limit?: number;
  onProgress?: (current: number, total: number, message: string) => void;
}

export interface CheckApplicationsResult {
  checked: number;
  applied: number;
  rejected: number;
  archived: number;
  skipped: number;
  errors: string[];
}

let busy = false;
// Rotate batches while the API is running so the limit cannot stall the check.
const lastBatch = new Map<number, number>();
let batchNumber = 0;

/** Сначала new (поймать свежие отклики), потом applied (отказы/архив). */
function checkPriority(vacancy: VacancyRow): number {
  if (vacancy.status === 'new') return vacancy.opened ? 0 : 1;
  return 2;
}

export function isApplicationsBusy(): boolean {
  return busy;
}

export async function checkApplications(
  options: CheckApplicationsOptions = {},
): Promise<CheckApplicationsResult> {
  if (busy) {
    throw Object.assign(new Error('Проверка уже выполняется'), { code: 'BUSY' });
  }

  busy = true;
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 50);
  const errors: string[] = [];
  const summary: CheckApplicationsResult = {
    checked: 0,
    applied: 0,
    rejected: 0,
    archived: 0,
    skipped: 0,
    errors,
  };

  try {
    const all = (await listVacancies({ source: options.source })).filter(
      (v): v is VacancyRow & { source: ApplicationSource } => isApplicationSource(v.source),
    );
    const candidates = all
      .sort(
        (a, b) =>
          (lastBatch.get(a.id) ?? 0) - (lastBatch.get(b.id) ?? 0) ||
          checkPriority(a) - checkPriority(b),
      )
      .slice(0, limit);

    if (candidates.length === 0) {
      errors.push('Нет вакансий для проверки');
      return summary;
    }

    batchNumber += 1;
    for (const row of candidates) lastBatch.set(row.id, batchNumber);

    const total = candidates.length;
    options.onProgress?.(0, total, 'Подготовка…');

    const bySource = new Map<ApplicationSource, typeof candidates>();
    for (const row of candidates) {
      const list = bySource.get(row.source) || [];
      list.push(row);
      bySource.set(row.source, list);
    }

    let done = 0;

    for (const [source, rows] of bySource) {
      if (!hasSession(source)) {
        errors.push(`${source}: нет сохранённой сессии — сначала «Войти»`);
        summary.skipped += rows.length;
        done += rows.length;
        options.onProgress?.(done, total, `${source}: нет сессии`);
        continue;
      }

      let context;
      try {
        context = await openPersistentContext(source);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        errors.push(`${source}: не удалось открыть браузер (${message})`);
        summary.skipped += rows.length;
        done += rows.length;
        options.onProgress?.(done, total, `${source}: ошибка браузера`);
        continue;
      }

      const page = context.pages()[0] || (await context.newPage());

      try {
        for (const row of rows) {
          options.onProgress?.(done, total, `${source}: ${row.title.slice(0, 48)}…`);
          try {
            const result = await checkVacancyApplied(source, page, row.url);
            summary.checked += 1;
            if (result === 'applied' || result === 'rejected' || result === 'archived') {
              const saved = await saveApplicationStatus(row, result);
              if (saved) summary[result] += 1;
              else summary.skipped += 1;
            } else {
              if (result === 'not_applied' && row.status === 'applied') {
                await saveApplicationStatus(row, 'new');
              }
              summary.skipped += 1;
            }
          } catch (err) {
            summary.skipped += 1;
            const message = err instanceof Error ? err.message : String(err);
            errors.push(`${source} #${row.id}: ${message}`);
          }
          done += 1;
          options.onProgress?.(done, total, `${source}: проверено ${done}/${total}`);
          await sleep(randomDelay());
        }
      } finally {
        await context.close().catch(() => undefined);
      }
    }

    return summary;
  } finally {
    busy = false;
  }
}
