// Phone-size screenshots for the README, made from sample data.
import { spawn } from 'node:child_process';
import { chromium, devices } from '@playwright/test';

const root = new URL('..', import.meta.url);
const server = spawn(process.execPath, ['test/serve.mjs'], { cwd: root, env: { ...process.env, PORT: '4176' } });
await new Promise((resolve) => server.stdout.once('data', resolve));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  const context = await browser.newContext({ ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-CA' });
  const page = await context.newPage();
  await page.goto('http://localhost:4176/');
  const shot = async (name) => {
    await page.evaluate(() => { document.activeElement.blur(); document.querySelector('#status').classList.add('empty'); scrollTo(0, 0); });
    await page.screenshot({ path: `docs/${name}.png`, fullPage: true });
  };
  const nav = (name) => page.getByRole('navigation').getByRole('button', { name }).click();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await shot('log');
  await nav('Sign off');
  await page.getByLabel('Supervisor’s full name').fill('Lee Madeup');
  await page.getByLabel('Supervisor’s role').fill('Park lead');
  await page.locator('#pad').scrollIntoViewIfNeeded();
  const box = await page.locator('#pad').boundingBox();
  await page.mouse.move(box.x + 30, box.y + 70);
  await page.mouse.down();
  for (const [x, y] of [[60, 25], [75, 80], [110, 45], [130, 70], [170, 40], [200, 65], [260, 55]]) await page.mouse.move(box.x + x, box.y + y, { steps: 6 });
  await page.mouse.up();
  await page.getByLabel('I supervised this work').check();
  await shot('sign-off');
  await page.getByRole('button', { name: 'Sign off', exact: true }).last().click();
  await nav('Record');
  await shot('record');
  await nav('Backup');
  await shot('backup');
} finally {
  await browser.close();
  server.kill();
}
