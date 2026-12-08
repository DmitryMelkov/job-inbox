import type { Locator, Page } from 'playwright';
import type { ApplicationSource } from '../types.js';
import { sleep } from './session.js';

export type ApplyCheckResult = 'applied' | 'rejected' | 'archived' | 'not_applied' | 'unknown';

async function isVisible(page: Page, locator: string): Promise<boolean> {
  return page
    .locator(locator)
    .first()
    .isVisible()
    .catch(() => false);
}

async function waitMarkers(page: Page, selector: string, timeoutMs: number): Promise<void> {
  await Promise.race([
    page.locator(selector).first().waitFor({ state: 'visible', timeout: timeoutMs }),
    sleep(timeoutMs),
  ]).catch(() => undefined);
}

async function detectHh(page: Page): Promise<ApplyCheckResult> {
  // Баннеры статуса — отдельным матчем; «Отклик другим резюме» есть и при отказе.
  const archived = page.getByText(/(?:Вакансия\s+)?в архиве(?:[.!]|\s+с\s+.+)?/i);
  const rejected = page.getByText(/Вам отказали/i);
  const appliedBanner = page.getByText(/Вы откликнулись|Отклик отправлен|Вас пригласили/i);
  const otherResume = page.getByText('Отклик другим резюме', { exact: true });
  const applyButton = page.locator(
    '[data-qa="vacancy-response-link-top"], [data-qa="vacancy-response-link-bottom"], button:text-is("Откликнуться"), a:text-is("Откликнуться")',
  );

  const visible = (marker: Locator) => marker.filter({ visible: true }).first();
  await visible(archived.or(rejected).or(appliedBanner).or(otherResume).or(applyButton))
    .waitFor({ state: 'visible', timeout: 5000 })
    .catch(() => undefined);

  // A closed vacancy can still display an older response or rejection.
  if (await visible(archived).isVisible()) return 'archived';
  if (await visible(rejected).isVisible()) return 'rejected';
  if ((await visible(appliedBanner).isVisible()) || (await visible(otherResume).isVisible())) {
    return 'applied';
  }
  if (await visible(applyButton).isVisible()) return 'not_applied';
  return 'unknown';
}

async function detectHabr(page: Page): Promise<ApplyCheckResult> {
  await waitMarkers(page, 'text=Посмотреть отклик, text=Вы откликнулись, text=Откликнуться', 3500);

  if (
    (await isVisible(page, 'text="Посмотреть отклик"')) ||
    (await isVisible(page, 'a:text-is("Посмотреть отклик")')) ||
    (await isVisible(page, 'button:text-is("Посмотреть отклик")')) ||
    (await isVisible(page, 'text="Вы откликнулись"'))
  ) {
    return 'applied';
  }

  if (
    (await isVisible(page, 'button:text-is("Откликнуться")')) ||
    (await isVisible(page, 'a:text-is("Откликнуться")'))
  ) {
    return 'not_applied';
  }

  return 'unknown';
}

/** Надёжнее UI: у залогиненного getmatch в /api/offers/:id есть application.applied_at */
async function detectGetmatchViaApi(page: Page): Promise<ApplyCheckResult | null> {
  const idMatch = page.url().match(/\/vacancies\/(\d+)/);
  if (!idMatch) return null;
  const offerId = idMatch[1];

  return page
    .evaluate(async (id) => {
      try {
        const res = await fetch(`/api/offers/${id}`, {
          credentials: 'include',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          application?: { applied_at?: string | null } | null;
        };
        if (data.application?.applied_at) return 'applied';
        return 'not_applied';
      } catch {
        return null;
      }
    }, offerId)
    .catch(() => null);
}

async function detectGetmatch(page: Page): Promise<ApplyCheckResult> {
  await page.waitForLoadState('domcontentloaded').catch(() => undefined);
  await sleep(300);

  const fromApi = await detectGetmatchViaApi(page);
  if (fromApi) return fromApi;

  // Fallback по UI — только точные маркеры карточки (не пункт меню /applications)
  await waitMarkers(
    page,
    'text=Вы откликнулись на эту вакансию, text=Посмотреть отклик, text=Откликнуться, text=Быстрый отклик',
    3500,
  );

  if (
    (await isVisible(page, 'text="Вы откликнулись на эту вакансию"')) ||
    (await isVisible(page, 'button:text-is("Посмотреть отклик")')) ||
    (await isVisible(page, 'a:text-is("Посмотреть отклик")'))
  ) {
    return 'applied';
  }

  if (
    (await isVisible(page, 'button:text-is("Откликнуться")')) ||
    (await isVisible(page, 'button:text-is("Быстрый отклик")')) ||
    (await isVisible(page, 'button:has-text("Быстрый отклик")')) ||
    (await isVisible(page, 'a:text-is("Откликнуться")'))
  ) {
    return 'not_applied';
  }

  return 'unknown';
}

export async function detectApplied(
  source: ApplicationSource,
  page: Page,
): Promise<ApplyCheckResult> {
  await page.waitForLoadState('domcontentloaded').catch(() => undefined);
  await sleep(250);

  if (source === 'hh' || source === 'zarplata') return detectHh(page);
  if (source === 'habr') return detectHabr(page);
  return detectGetmatch(page);
}

export async function checkVacancyApplied(
  source: ApplicationSource,
  page: Page,
  url: string,
): Promise<ApplyCheckResult> {
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  } catch {
    return 'unknown';
  }
  return detectApplied(source, page);
}
