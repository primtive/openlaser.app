import { expect, test } from '@playwright/test';
import { dragOnCanvas, importFile, newProject, prepare } from './helpers';

test('switches language, returns localized errors and remembers the preference', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Русский', exact: true }).click();
  const email = page.getByLabel('Электронная почта');
  await email.fill('missing@example.test');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('alert')).toContainText('Такой почты нет');
  await page.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('This email is not in QR Repeater');
  await page.getByLabel('Email address').fill('editor@example.test');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Test Engraver', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.getByRole('button', { name: 'Русский', exact: true }).click();
  await page.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Проекты', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByTestId('new-project').click();
  await expect(page.getByTestId('view-design')).toHaveText('Макет');
  await expect(page.getByTestId('view-preview')).toHaveText('Предпросмотр');
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [0.4, 0.4], [0.55, 0.55]);
  await expect(
    page.getByRole('group', { name: 'Тип слоя' }).getByRole('button', { pressed: true }),
  ).toHaveText('Контур');
});

test('opens an original project with a bitmap thumbnail and shows versions inside the editor', async ({
  page,
}) => {
  await prepare(page);
  await newProject(page);
  await page.getByTestId('project-name').click();
  await page.getByLabel('Project name').fill('Thumbnail regression');
  await page.getByLabel('Project name').press('Enter');
  await importFile(page, 'logo.png');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.route('**/api/projects?*', async (route) => {
    const response = await route.fetch();
    const rows = await response.json();
    // The library should recover a thumbnail for a project created before the redesign.
    for (const row of rows)
      if (row.name === 'Thumbnail regression') {
        row.settings = {};
        row.thumbnail_id = null;
      }
    await route.fulfill({ response, json: rows });
  });
  await page.getByRole('button', { name: 'Back to start' }).click();
  await expect(page.getByRole('button', { name: 'Version history' })).toHaveCount(0);
  const tile = page.locator('article').filter({ hasText: 'Thumbnail regression' });
  const thumbnail = tile.locator('img');
  await expect(thumbnail).toBeVisible();
  expect(
    await thumbnail.evaluate(async (image: HTMLImageElement) => {
      await image.decode();
      const cv = document.createElement('canvas');
      cv.width = image.naturalWidth;
      cv.height = image.naturalHeight;
      const ctx = cv.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const rgba = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let marked = false;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i] !== rgba[i + 1] || rgba[i] !== rgba[i + 2]) return false;
        if (rgba[i] > 40) marked = true;
      }
      return marked;
    }),
  ).toBeTruthy();
  await tile.locator('.artwork').click();
  await expect(page.getByTestId('project-name')).toHaveText('Thumbnail regression');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Version history' }).click();
  await expect(page.getByRole('dialog', { name: 'Version history' })).toContainText('Current');
});

test('reviews a portrait card, inspects the queue and follows a cancelled job into history', async ({
  page,
}) => {
  await prepare(page);
  await newProject(page);
  await page.getByLabel('Card size').selectOption('1');
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [0.4, 0.4], [0.55, 0.55]);
  await expect(page.getByTestId('status-bar')).toContainText('1 object');
  await page.getByRole('button', { name: 'Review & queue' }).click();
  await expect(page.getByRole('dialog', { name: 'Review print job' })).toContainText('54 × 86');
  await expect(page.getByAltText('Preview of the queued artwork')).toBeVisible();
  await page.getByRole('button', { name: 'Add to queue', exact: true }).click();
  const queue = page.getByRole('dialog', { name: 'Print queue' });
  await expect(queue.locator('.details')).toContainText('Waiting');
  await expect(queue.locator('.large img')).toBeVisible();
  await expect(queue.getByRole('link', { name: 'Open full-size preview' })).toBeVisible();
  await queue.getByText('Output layers', { exact: true }).click();
  await expect(queue.locator('.timeline ul')).toContainText('Line');
  await queue.getByText('Activity', { exact: true }).click();
  await expect(queue.locator('.timeline ol')).toBeVisible();
  await queue.getByRole('button', { name: 'Cancel job' }).click();
  await expect(queue.locator('.details')).toContainText('Cancelled');
  await expect(queue.getByRole('button', { name: /^History/ })).toHaveAttribute('aria-pressed', 'true');
  const id = await queue.locator('.job-id code').innerText();
  await queue.getByRole('button', { name: 'Delete from history' }).click();
  await queue.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByText('Job deleted', { exact: true })).toBeVisible();
  expect((await page.request.get(`/api/jobs/${id}`)).status()).toBe(404);
});

test('restores pages through browser history and direct links', async ({ page }) => {
  await prepare(page);
  await newProject(page);
  await page.getByTestId('project-name').click();
  await page.getByLabel('Project name').fill('Navigation test');
  await page.getByLabel('Project name').press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/editor\/[\w-]+$/);
  const projectUrl = page.url();

  await page.goBack();
  await expect(page.getByTestId('project-library')).toBeVisible();
  await page.goForward();
  await expect(page.getByTestId('project-name')).toHaveText('Navigation test');

  await page.keyboard.press('F1');
  await expect(page).toHaveURL(/\/help$/);
  await page.goBack();
  await expect(page.getByTestId('workspace')).toBeVisible();

  await page.getByRole('button', { name: 'Queue', exact: true }).click();
  await expect(page).toHaveURL(/\/queue$/);
  await expect(page.getByRole('dialog', { name: 'Print queue' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('dialog', { name: 'Print queue' })).toBeHidden();
  await page.goForward();
  await expect(page.getByRole('dialog', { name: 'Print queue' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(projectUrl);

  await page.reload();
  await expect(page.getByTestId('project-name')).toHaveText('Navigation test');
  await page.goto('/queue');
  await expect(page.getByRole('dialog', { name: 'Print queue' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('project-library')).toBeVisible();
});
