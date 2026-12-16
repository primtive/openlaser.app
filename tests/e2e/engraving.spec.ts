import { expect, test } from '@playwright/test';
import { dragOnCanvas } from './helpers';

test('signs in by email, saves a portrait card and submits with the laser unavailable', async ({ page }) => {
  await page.goto('/');
  const email = page.getByLabel('Электронная почта');
  await email.fill('missing@example.test');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByRole('alert')).toContainText('Такой почты нет');
  await email.fill('editor@example.test');
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page.getByText('Test Engraver', { exact: true }).first()).toBeVisible();
  await page.getByTestId('new-project').click();
  await page.getByLabel('Размер карточки').selectOption('1');
  await page.getByTestId('tool-rect').click();
  await dragOnCanvas(page, [0.4, 0.4], [0.55, 0.55]);
  await expect(page.getByTestId('status-bar')).toContainText('1 object');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Печать', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('54 × 86');
  await page.getByRole('button', { name: 'В очередь', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Очередь печати' })).toContainText('В очереди');
  const job = page
    .getByRole('dialog', { name: 'Очередь печати' })
    .locator('article')
    .filter({ hasText: '54 × 86' })
    .last();
  await expect(job.locator('img')).toBeVisible();
  await job.getByRole('button', { name: 'Отменить' }).click();
  await expect(job).toContainText('Отменено');
});
