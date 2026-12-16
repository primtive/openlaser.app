import { expect, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

/** Authenticated request shares the session cookie with the test browser. */
export async function prepare(page: Page): Promise<void> {
  const response = await page.request.post('/api/auth/login', { data: { email: 'editor@example.test' } });
  expect(response.ok()).toBeTruthy();
  await page.addInitScript(() => {
    delete window.showOpenFilePicker;
    delete window.showSaveFilePicker;
  });
}

export async function newProject(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByTestId('new-project').click();
  await expect(page.getByTestId('workspace')).toBeVisible();
}

export async function importFile(page: Page, file: string): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByTestId('tool-image').click(),
  ]);
  await chooser.setFiles(FIXTURES + file);
}

/** Drags on the bed canvas between two points given as fractions of its size. */
export async function dragOnCanvas(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = (await page.getByTestId('bed-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 8 });
  await page.mouse.up();
}

/** Counts marked pixels in the prepared PNG. */
export async function previewMarks(page: Page): Promise<number> {
  await page.getByTestId('view-preview').click();
  const preview = page.getByAltText('Имитация гравировки на карточке');
  await expect(preview).toBeVisible();
  return preview.evaluate(async (node: HTMLImageElement) => {
    await node.decode();
    const canvas = document.createElement('canvas');
    canvas.width = node.naturalWidth;
    canvas.height = node.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(node, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let marks = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 0) marks++;
    return marks;
  });
}
