import { test, expect, Page } from '@playwright/test';

const names = ['Instituto Alexander Fleming (IAF)', 'Garrahan', 'Hospital Alemán', 'Italiano de Buenos Aires (HIBA)', 'Sanatorio Güemes', 'Instituto de Cardiología de Corrientes', 'Centro Oftalmológico Metropolitano (COM)', 'Ricardo Gutiérrez', 'Instituto de Neurología, Neurocirugía y Rehabilitación (FLENI)', 'Otros'];
const values = [331, 303, 242, 216, 128, 52, 51, 44, 37, 211];
async function setup(page: Page, library = 'Plotly', kind = 'donut') {
  const state = { connected: false, persistent: true, failure: false, renders: [] as any[], tokens: [] as (string | undefined)[] };
  const widget = { id: 'hospitales', title: 'Derivaciones por hospital destino', width: 6, library, config: {
    sheet: 'Datos', header_row: 1, decimal: ',', types: {}, chart_type: kind, aggregation: 'sum', x_col: 'Hospital', y_col: 'Cantidad', filters: {},
  } };
  const workspace = { _id: 'saved', name: 'Derivaciones', source_id: 'sheet', source_kind: 'google', requires_google: true, widgets: [widget], filter_columns: ['Año'] };
  const board = { _id: 'board', keyname: 'salud', name: 'Salud', show: true, sections: [{ _id: 'section', keyname: 'derivaciones', name: 'Derivaciones', show: true, workspaceId: 'saved' }] };
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({ _id: 'owner', username: 'Revisión', profileType: 'ADMIN', access_token: 'test' })));
  await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'application/javascript', body: `window.google = { accounts: { oauth2: {
    initCodeClient: options => ({ requestCode: () => options.callback({ code: 'one-time-code' }) }),
    initTokenClient: options => ({ requestAccessToken: () => options.callback({ access_token: 'temporary-google-token' }) }),
    revoke: (token, callback) => callback()
  } } };` }));
  await page.route(/:(3000|8000)\//, async route => {
    const request = route.request(), path = new URL(request.url()).pathname;
    let status = 200, data: any = { data: [] };
    const settings = () => ({ connected: state.connected, client_id: 'test.apps.googleusercontent.com', public_access: true, persistent_available: state.persistent });
    if (path === '/auth/login') data = { data: { access_token: 'second-user-session' } };
    else if (path === '/user') data = { data: { _id: 'second-user', username: 'Otra cuenta', profileType: 'ADMIN' } };
    else if (path === '/dashboard/get-all') data = { data: [board] };
    else if (path === '/user/my-dashboards') data = { data: [{ ...board, sections: ['derivaciones'] }] };
    else if (path === '/v2/google/status') data = settings();
    else if (path === '/v2/google/connect') {
      if (state.failure) { status = 503; data = { detail: 'No se pudo conectar Google.' }; }
      else { state.connected = true; data = settings(); }
    }
    else if (path === '/v2/google/connection') { state.connected = false; data = { revoked: true }; }
    else if (path === '/v2/workspaces/saved/view') data = workspace;
    else if (path === '/v2/workspaces/saved/render') {
      state.renders.push(request.postDataJSON()); state.tokens.push(request.headers()['x-google-access-token']);
      data = { snapshot_id: 'private-snapshot', workspace, filter_options: { Año: { values: ['2026'], type: 'number', total: 1 } },
        widgets: { hospitales: state.connected || state.tokens.at(-1) ? { data: {
          labels: names, datasets: [{ label: 'Cantidad', data: values }], filtered_rows: 1615, warnings: [],
        } } : { error: 'Conectá Google para leer esta hoja.' } } };
    }
    else if (path === '/v2/workspaces' || path === '/v2/sources') data = [];
    await route.fulfill({ status, json: data });
  });
  return state;
}
async function openAccount(page: Page) {
  await page.getByRole('button', { name: 'Menú de usuario' }).click();
  await page.getByRole('menu').screenshot({ path: 'test-results/google-user-menu.png', animations: 'disabled' });
  await page.getByRole('menuitem', { name: 'Cuenta de Google' }).click();
  return page.getByRole('dialog', { name: 'Cuenta de Google', exact: true });
}

test('Google account menu connects, renews and disconnects without leaving the section or reusing snapshots', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/salud/derivaciones');
  await expect(page.getByRole('alert')).toContainText('Conectá Google');
  await expect(page.getByRole('region', { name: 'Google Sheets', exact: true })).toHaveCount(0);
  let dialog = await openAccount(page);
  state.failure = true;
  await dialog.getByRole('button', { name: 'Conectar Google', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('No se pudo conectar Google');
  state.failure = false;
  await dialog.getByRole('button', { name: 'Conectar Google', exact: true }).click();
  await expect(dialog.getByText('Cuenta conectada', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Leyenda del gráfico' })).toBeVisible();
  expect(state.renders.at(-1).snapshot_id).toBeUndefined();
  dialog = await openAccount(page);
  await dialog.getByRole('button', { name: 'Cambiar / renovar cuenta' }).click();
  await expect.poll(() => state.renders.length).toBeGreaterThanOrEqual(3);
  expect(state.renders.at(-1).snapshot_id).toBeUndefined();
  await dialog.getByRole('button', { name: 'Desconectar cuenta' }).click();
  await expect(dialog.getByText('Cuenta conectada', { exact: true })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Leyenda del gráfico' })).toHaveCount(0);
  expect(state.renders.at(-1).snapshot_id).toBeUndefined();
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('one-time-code');
});

test('temporary Google connection follows in-app navigation and does not enter browser storage', async ({ page }) => {
  const state = await setup(page); state.persistent = false;
  await page.goto('/salud/derivaciones');
  const dialog = await openAccount(page);
  await dialog.getByRole('button', { name: 'Conectar Google', exact: true }).click();
  await expect(dialog.getByText('Cuenta conectada', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('link', { name: '← Volver a Salud', exact: true }).click();
  await page.getByRole('link', { name: 'Derivaciones', exact: true }).click();
  await expect(page.getByRole('list', { name: 'Leyenda del gráfico' })).toBeVisible();
  expect(state.tokens.at(-1)).toBe('temporary-google-token');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('temporary-google-token');
  await page.getByRole('button', { name: 'Menú de usuario' }).click();
  await page.getByRole('menuitem', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('dialog', { name: 'Cuenta de Google' })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Usuario', exact: false }).fill('Otra cuenta');
  await page.getByLabel('Contraseña', { exact: false }).fill('test-only');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  await expect(page).toHaveURL(/\/main$/);
  const secondAccount = await openAccount(page);
  await expect(secondAccount.getByRole('button', { name: 'Conectar Google', exact: true })).toBeEnabled();
  await expect(secondAccount.getByText('Cuenta conectada', { exact: true })).toHaveCount(0);
});

for (const library of ['ECharts', 'Plotly']) for (const kind of ['pie', 'donut']) {
  test(`${library} ${kind}: complete vertical legend, stable totals, dark mode and mobile`, async ({ page }) => {
    const state = await setup(page, library, kind); state.connected = true;
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/salud/derivaciones');
    const legend = page.getByRole('list', { name: 'Leyenda del gráfico' });
    await expect(legend.getByRole('listitem')).toHaveText(names);
    await expect(page.locator(library === 'Plotly' ? '.js-plotly-plot .slice' : '.pie-chart-plot canvas').first()).toBeVisible();
    const plot = page.locator('.pie-chart-plot');
    expect((await legend.boundingBox())!.x).toBeGreaterThan((await plot.boundingBox())!.x);
    if (library === 'Plotly') {
      const data = await page.locator('.js-plotly-plot').evaluate((element: any) => element.data.map((trace: any) => trace.values));
      expect(data).toEqual([values, values]);
      await expect(page.locator('.pielayer')).not.toContainText(names[0]);
    }
    await page.getByRole('button', { name: 'Activar modo oscuro' }).click();
    await page.locator('.pie-chart-container').screenshot({ path: `test-results/${library}-${kind}-legend-dark.png`, animations: 'disabled' });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const mobileLegend = (await legend.boundingBox())!, mobilePlot = (await plot.boundingBox())!;
    expect(mobileLegend.y).toBeGreaterThanOrEqual(mobilePlot.y + mobilePlot.height);
    await legend.focus();
    await page.keyboard.press('End');
    await expect(legend.getByText('Otros', { exact: true })).toBeInViewport();
    await expect.poll(async () => (await plot.boundingBox())?.height).toBe(360);
    await page.locator('.pie-chart-container').screenshot({ path: `test-results/${library}-${kind}-legend-mobile.png`, animations: 'disabled' });
  });
}
