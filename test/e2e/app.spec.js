import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const errors = [];
test.beforeEach(async ({ page, context }) => {
  errors.length = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('dialog', (d) => errors.push(`dialog: ${d.message()}`));
  context.on('request', (r) => {
    if (!/^(blob:|data:|http:\/\/localhost:4175\/)/.test(r.url())) errors.push(`outside request: ${r.url()}`);
  });
  await page.goto('./');
});
test.afterEach(() => expect(errors).toEqual([]));

const nav = (page, name) => page.getByRole('navigation').getByRole('button', { name }).click();
const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const status = (page) => page.getByRole('status');
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('volunteer-hours')));
async function log(page, { org = 'Food Bank', task = 'Sorted cans', hours = '2', minutes = '', date } = {}) {
  await nav(page, 'Log');
  if (date) await page.getByLabel('Date', { exact: true }).fill(date);
  await page.getByLabel('Organization', { exact: true }).fill(org);
  await page.getByLabel('What you did').fill(task);
  await page.getByLabel('Hours', { exact: true }).fill(hours);
  await page.getByLabel('Minutes').fill(minutes);
  await press(page, 'Add entry');
  await expect(status(page)).toContainText('Added');
}
async function draw(page) {
  const pad = page.locator('#pad');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 60, { steps: 5 });
  await page.mouse.move(box.x + 200, box.y + 25, { steps: 5 });
  await page.mouse.up();
}
async function signOff(page, { drawing = false } = {}) {
  await nav(page, 'Sign off');
  await page.getByLabel('Supervisor’s full name').fill('Pat Example');
  await page.getByLabel('Supervisor’s role').fill('Coordinator');
  if (drawing) await draw(page);
  await page.getByLabel('I supervised this work').check();
  await page.locator('#sign-form').getByRole('button', { name: 'Sign off' }).click();
}

test('log, reuse spelling, reload keeps data', async ({ page }) => {
  await log(page, { org: 'Red Cross', date: '2025-01-01' });
  await log(page, { org: '  red   cross ', task: 'Drove', hours: '', minutes: '45' });
  await page.reload();
  await expect(page.locator('#entry-list h3')).toHaveText(['Red Cross', 'Red Cross']);
  await expect(page.locator('#entry-list li').first()).toContainText('45 min');
  await expect(page.locator('#entry-list li').first()).toContainText('Not signed yet');
  await expect(page.locator('#total')).toHaveText('2 h 45 min');
});

test('validation is linked and focused', async ({ page }) => {
  await press(page, 'Add entry');
  const org = page.getByLabel('Organization', { exact: true });
  await expect(org).toBeFocused();
  await expect(org).toHaveAttribute('aria-invalid', 'true');
  await expect(org).toHaveAccessibleDescription('Type the name of the organization.');
  await page.getByLabel('Date', { exact: true }).fill('2099-01-01');
  await press(page, 'Add entry');
  await expect(page.getByLabel('Date', { exact: true })).toBeFocused();
  await expect(page.getByLabel('Date', { exact: true })).toHaveAccessibleDescription(/future/);
  await log(page, { hours: '23', date: '2025-01-01' });
  await page.getByLabel('Date', { exact: true }).fill('2025-01-01');
  await page.getByLabel('Organization', { exact: true }).fill('Food Bank');
  await page.getByLabel('What you did').fill('More');
  await page.getByLabel('Hours', { exact: true }).fill('2');
  await press(page, 'Add entry');
  await expect(page.getByLabel('Hours', { exact: true })).toHaveAccessibleDescription(/more than 24 hours/);
  expect((await stored(page)).entries).toHaveLength(1);
});

test('sign with and without drawing, then editing removes only that sign-off', async ({ page }) => {
  await log(page, { task: 'Cans' });
  await signOff(page);
  await expect(status(page)).toContainText('Signed off 2 h');
  await expect(page.locator('#sign-empty')).toContainText('no unsigned hours');
  await log(page, { org: 'Park', task: 'Litter', hours: '1' });
  await signOff(page, { drawing: true });
  let data = await stored(page);
  expect(data.signoffs[0].signature).toBeNull();
  expect(data.signoffs[1].signature).toMatch(/^data:image\/png;base64,/);
  expect(data.signoffs[1].signature.length).toBeLessThan(200_000);
  await nav(page, 'Record');
  await expect(page.getByRole('img', { name: 'Drawn signature of Pat Example' })).toBeVisible();

  await nav(page, 'Log');
  await page.getByRole('button', { name: /^Edit .*Litter/ }).click();
  await expect(page.locator('#edit-warning')).toContainText('sign-off will be removed');
  await press(page, 'Save changes');
  await expect(status(page)).toContainText('nothing changed');
  expect((await stored(page)).signoffs).toHaveLength(2);
  await page.getByRole('button', { name: /^Edit .*Litter/ }).click();
  await page.getByLabel('Hours', { exact: true }).fill('3');
  await press(page, 'Save changes');
  await expect(status(page)).toContainText('sign-off was removed');
  data = await stored(page);
  expect(data.signoffs).toHaveLength(1);
  expect(data.entries.filter((e) => e.signoffId)).toHaveLength(1);
});

test('supervisor validation, unticking, and fields are cleared', async ({ page }) => {
  await log(page, { task: 'One', date: '2025-01-01' });
  await log(page, { task: 'Two', hours: '1' });
  await nav(page, 'Sign off');
  await page.locator('#sign-form').getByRole('button', { name: 'Sign off' }).click();
  await expect(page.getByLabel('Supervisor’s full name')).toBeFocused();
  await expect(page.getByLabel('I supervised this work')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#sign-total')).toHaveText('3 h');
  await page.getByRole('checkbox', { name: /Two/ }).uncheck();
  await expect(page.locator('#sign-total')).toHaveText('2 h');
  await page.getByLabel('Supervisor’s full name').fill('Pat Example');
  await page.getByLabel('Supervisor’s role').fill('Coordinator');
  await draw(page);
  await page.getByLabel('I supervised this work').check();
  await page.locator('#sign-form').getByRole('button', { name: 'Sign off' }).click();
  await expect(page.getByLabel('Supervisor’s full name')).toHaveValue('');
  await expect(page.getByLabel('Supervisor’s role')).toHaveValue('');
  await expect(page.getByLabel('I supervised this work')).not.toBeChecked();
  expect(await page.locator('#pad').evaluate((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.every((v) => v === 255))).toBe(true);
  expect((await stored(page)).entries.filter((e) => e.signoffId)).toHaveLength(1);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeHidden();
});

test('delete and undo, including the sign-off', async ({ page }) => {
  await log(page);
  await signOff(page);
  const before = await stored(page);
  await nav(page, 'Log');
  await page.getByRole('button', { name: /^Delete .*Sorted cans/ }).click();
  expect((await stored(page)).signoffs).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await stored(page)).toEqual(before);
});

test('record: name, goal and print shows only the record', async ({ page }) => {
  await press(page, 'Load sample data');
  await nav(page, 'Record');
  await page.getByLabel('Goal in hours').fill('0');
  await press(page, 'Save name and goal');
  await expect(page.getByLabel('Goal in hours')).toBeFocused();
  await page.getByLabel('Goal in hours').fill('10');
  await page.getByLabel('Student’s name').fill('Robin Madeup');
  await press(page, 'Save name and goal');
  const record = page.locator('#record');
  await expect(record).toContainText('Student: Robin Madeup');
  for (const line of ['Total: 9 h', 'Signed: 5 h 30 min', 'Not signed: 3 h 30 min']) await expect(record.getByText(line, { exact: true })).toBeVisible();
  await expect(record).toContainText('Contact the organization to confirm them.');
  await expect(record.locator('.ink-block')).toHaveCount(1);
  await page.evaluate(() => { window.printed = 0; window.print = () => window.printed++; });
  await press(page, 'Print record');
  expect(await page.evaluate(() => window.printed)).toBe(1);
  await nav(page, 'Log');
  await expect(page.locator('#goal-text')).toContainText('1 h to go');
  await page.emulateMedia({ media: 'print' });
  await expect(record).toBeVisible();
  for (const hidden of ['header', '#log-form', '#view-log', '#status', '#student-form', '#print']) await expect(page.locator(hidden)).toBeHidden();
  await expect(record.locator('thead').first()).toHaveCSS('display', 'table-header-group');
  for (const format of ['Letter', 'A4']) expect((await page.pdf({ format })).length).toBeGreaterThan(1000);
});

test('print saves unsaved name and goal first, and stops if invalid', async ({ page }) => {
  await nav(page, 'Record');
  await page.evaluate(() => { window.printed = []; window.print = () => window.printed.push(document.querySelector('#record').textContent); });
  await page.getByLabel('Student’s name').fill('Robin Madeup');
  await page.getByLabel('Goal in hours').fill('0');
  await press(page, 'Print record');
  await expect(page.getByLabel('Goal in hours')).toBeFocused();
  expect(await page.evaluate(() => window.printed)).toEqual([]);
  await page.getByLabel('Goal in hours').fill('10');
  await press(page, 'Print record');
  const printed = await page.evaluate(() => window.printed);
  expect(printed).toHaveLength(1);
  expect(printed[0]).toContain('Student: Robin Madeup');
  expect((await stored(page)).student).toEqual({ name: 'Robin Madeup', goalMinutes: 600 });
});

test('backup round trip and undo; hostile and damaged files', async ({ page }) => {
  await log(page, { task: 'Mine' });
  const mine = await stored(page);
  await nav(page, 'Backup');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Save backup file')]);
  const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(backup).toEqual(mine);
  const restore = (text) => page.getByLabel('Restore from backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) });

  await restore('{broken');
  await expect(status(page)).toContainText('Nothing was changed');
  await restore(JSON.stringify({ ...backup, signoffs: [{ id: 'x' }] }));
  await expect(status(page)).toContainText('Nothing was changed');
  expect(await stored(page)).toEqual(mine);

  backup.entries[0].task = '<img src=x onerror=alert(1)>';
  await restore(JSON.stringify(backup));
  expect(await stored(page)).toEqual(mine);
  await press(page, 'Yes, replace it');
  await expect(status(page)).toContainText('Backup restored');
  await nav(page, 'Log');
  await expect(page.locator('#entry-list')).toContainText('<img src=x onerror=alert(1)>');
  await expect(page.locator('main img')).toHaveCount(0);
  await press(page, 'Undo');
  expect(await stored(page)).toEqual(mine);
});

test('damaged saved data is kept and not overwritten', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('volunteer-hours', '{broken'));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('could not be read');
  await page.getByLabel('Organization', { exact: true }).fill('Food Bank');
  await page.getByLabel('What you did').fill('x');
  await page.getByLabel('Hours', { exact: true }).fill('1');
  await press(page, 'Add entry');
  await expect(status(page)).toContainText('NOT SAVED');
  const [download] = await Promise.all([page.waitForEvent('download'), press(page, 'Download the saved data')]);
  expect(await readFile(await download.path(), 'utf8')).toBe('{broken');
  expect(await page.evaluate(() => localStorage.getItem('volunteer-hours'))).toBe('{broken');
});

test('a full disk keeps what was typed', async ({ page }) => {
  await log(page);
  await nav(page, 'Sign off');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await signOff(page, { drawing: true });
  await expect(status(page)).toContainText('NOT SAVED');
  await expect(page.getByLabel('Supervisor’s full name')).toHaveValue('Pat Example');
  await nav(page, 'Log');
  await page.getByLabel('Organization', { exact: true }).fill('Park');
  await page.getByLabel('What you did').fill('Litter');
  await page.getByLabel('Hours', { exact: true }).fill('1');
  await press(page, 'Add entry');
  await expect(status(page)).toContainText('NOT SAVED');
  await expect(page.getByLabel('What you did')).toHaveValue('Litter');
});

test('two tabs do not overwrite each other', async ({ page, context }) => {
  const second = await context.newPage();
  await second.goto('./');
  await log(page, { task: 'From first' });
  await log(second, { task: 'From second' });
  expect((await stored(page)).entries.map((e) => e.task)).toEqual(['From first', 'From second']);
  await nav(page, 'Sign off');
  await page.getByLabel('I supervised this work').check();
  await log(second, { task: 'Third' });
  await expect(page.getByLabel('I supervised this work')).not.toBeChecked();
  await expect(page.locator('#sign-list li')).toHaveCount(3);

  await nav(page, 'Log');
  await page.getByRole('button', { name: /^Edit .*From first/ }).click();
  await second.getByRole('button', { name: /^Delete .*From first/ }).click();
  await page.getByLabel('What you did').fill('Changed');
  await press(page, 'Save changes');
  await expect(status(page)).toContainText('was deleted');
  expect((await stored(page)).entries).toHaveLength(2);
});

test('works offline after the first load', async ({ page, context }) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r));
  });
  await context.setOffline(true);
  await page.reload();
  await log(page, { task: 'Offline work' });
  await expect(page.locator('#entry-list')).toContainText('Offline work');
});

test('keyboard only: log, sign off, reach the record', async ({ page }) => {
  const tabTo = async (locator) => {
    for (let i = 0; i < 40; i++) {
      if (await locator.evaluate((n) => n === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error('not reachable by Tab');
  };
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tab = async (locator, text) => {
    await tabTo(locator);
    await page.keyboard.type(text);
  };
  await tab(page.getByLabel('Organization', { exact: true }), 'Keys Club');
  await tab(page.getByLabel('What you did'), 'Typing');
  await tab(page.getByLabel('Hours', { exact: true }), '2');
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('Added 2 h');
  await page.keyboard.press('Shift+Tab');
  await tabTo(page.getByRole('navigation').getByRole('button', { name: 'Sign off' }));
  await page.keyboard.press('Enter');
  await tab(page.getByLabel('Supervisor’s full name'), 'Pat Example');
  await tab(page.getByLabel('Supervisor’s role'), 'Coordinator');
  await tabTo(page.getByLabel('I supervised this work'));
  await page.keyboard.press('Space');
  await tabTo(page.locator('#sign-form button[type="submit"]'));
  await page.keyboard.press('Enter');
  await expect(status(page)).toContainText('Signed off');
  await page.keyboard.press('Shift+Tab');
  await tabTo(page.getByRole('navigation').getByRole('button', { name: 'Record' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Record', exact: true })).toBeFocused();
  await expect(page.locator('#record')).toContainText('Signed by Pat Example');
  await tabTo(button('Print record'));
});

for (const fontSize of ['18px', '36px']) {
  test(`no sideways scrolling at 320px, ${fontSize} text`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await press(page, 'Load sample data');
    await log(page, { org: 'Averyveryveryveryverylongunbrokenorganizationname', task: 'Unbrokenunbrokenunbrokenunbrokenunbroken' });
    await page.evaluate((size) => { document.documentElement.style.fontSize = size; }, fontSize);
    for (const view of ['Log', 'Sign off', 'Record', 'Backup']) {
      await nav(page, view);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(extra, view).toBeLessThanOrEqual(0);
      const small = await page.evaluate(() => [...document.querySelectorAll('button, input:not([type=checkbox]), select, textarea, label.check')]
        .filter((n) => n.offsetParent && n.getBoundingClientRect().height < 44).map((n) => n.outerHTML));
      expect(small, view).toEqual([]);
    }
  });
}
