import { expect, test, type Page } from '@playwright/test';

const demo = '/dev/asistente.html';
const overview = 'Dame una mirada general de los indicadores';
const launch = (page: Page) => page.getByRole('button', { name: 'Consultar sección', exact: true });
const close = (page: Page) => page.getByRole('button', { name: 'Cerrar y borrar la conversación' }).click();
const answer = (page: Page) => page.getByRole('log').getByRole('article').last();
async function ask(page: Page, text: string) {
  const box = page.getByRole('textbox', { name: 'Pregunta sobre la sección' });
  await box.fill(text);
  await box.press('Enter');
  await expect(answer(page)).toContainText(text);
}

test('a learned phrasing returns the full overview offline', async ({ page, context }) => {
  await page.goto(demo);
  await launch(page).click();
  await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('');
  const requests: string[] = [];
  page.on('request', req => requests.push(req.url()));
  await context.setOffline(true);
  try {
    await ask(page, '¿Qué dijeron los gráficos?');
    await expect(answer(page)).toContainText('Interpretado en el navegador');
    await expect(answer(page)).toContainText('Resumen de los resultados visibles');
    await expect(answer(page)).toContainText(/Total de atenciones\s*860/);
    await expect(answer(page)).toContainText('Junio (180)');
    await expect(answer(page)).toContainText('Enero (100)');
    await expect(answer(page).getByRole('button')).toHaveCount(3);
    expect(requests).toEqual([]);
  } finally { await context.setOffline(false); }
});

test('answers with no network, cites visible widgets, forgets questions on close and follows filters', async ({ page, context }) => {
  await page.goto(demo);
  await expect(launch(page)).toBeVisible();
  await expect(page.getByText('Cargando gráfico…')).toHaveCount(0);
  await launch(page).click();
  const requests: string[] = [];
  page.on('request', req => requests.push(req.url()));
  await context.setOffline(true);
  try {
    await page.getByRole('button', { name: '% sin cobertura' }).click();
    await expect(answer(page)).toContainText('41,86 % (360 de 860)');
    await page.getByRole('button', { name: 'Resumí la sección' }).click();
    await expect(answer(page).getByRole('button')).toHaveCount(3);
    await expect(answer(page).getByRole('button', { name: 'Atenciones por mes' })).toBeVisible();
    await answer(page).getByText('4 resultados adicionales').click();
    await expect(answer(page).getByRole('button')).toHaveCount(7);
    await ask(page, '¿Qué porcentaje de las atenciones corresponde a personas sin cobertura?');
    await expect(answer(page)).toContainText('41,86 % (360 de 860)');
    await expect(answer(page).getByRole('button')).toHaveCount(2);
    await ask(page, '¿Cuántas atenciones hubo?');
    await expect(answer(page)).toContainText('860');
    await ask(page, '¿Cuántas atenciones hubo en febrero?');
    await expect(answer(page)).toContainText('Febrero · 120');
    await ask(page, '¿Qué mes tuvo más atenciones?');
    await expect(answer(page)).toContainText('Junio (180)');
    await ask(page, '¿Cómo quedó enero respecto de marzo?');
    await expect(answer(page)).toContainText('Interpretado en el navegador');
    await expect(answer(page)).toContainText('+50 %');
    await ask(page, 'Compará marzo y enero');
    await expect(answer(page)).toContainText('-33,33 %');
    await ask(page, '¿Cuántas atenciones hubo en diciembre?');
    await expect(answer(page)).toContainText('Ese período no está');
    await ask(page, '¿Qué mes tuvo más atenciones sin cobertura?');
    await expect(answer(page)).toContainText('No puedo cruzar');
    await ask(page, 'prueba-confidencial-725');
    await close(page);
    expect(requests).toEqual([]);
    const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href, document.cookie]));
    expect(stored).not.toContain('prueba-confidencial-725');
  } finally { await context.setOffline(false); }
  await page.getByRole('button', { name: 'Filtrar por Mes' }).click();
  await page.getByRole('button', { name: 'Solamente Enero' }).click();
  await launch(page).click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toContainText('Mes · Enero');
  await page.getByRole('button', { name: 'Resumí la sección' }).click();
  await expect(answer(page)).toContainText(/Total de atenciones\s*100/);
  await expect(answer(page)).not.toContainText('860');
  await ask(page, '¿Qué peso tiene sin cobertura?');
  await expect(answer(page)).toContainText('Interpretado en el navegador');
  await expect(answer(page)).toContainText('40 % (40 de 100)');
  await answer(page).getByRole('button', { name: 'Total de atenciones' }).click();
  await expect(launch(page)).toBeVisible();
});

test('narrow dark layout answers without model controls and declines unrelated requests', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto(demo);
  await page.getByRole('button', { name: 'Modo oscuro' }).click();
  await launch(page).click();
  const modelControls = page.getByRole('dialog').locator('.assistant-mode');
  await expect(modelControls).toHaveText('Procesamiento en el navegador');
  await expect(modelControls.getByRole('button')).toHaveCount(0);
  await ask(page, overview);
  await expect(answer(page)).toContainText(/Total de atenciones\s*860/);
  await ask(page, '¿En qué mes se tocó techo?');
  await expect(answer(page)).toContainText('Junio (180)');
  await expect(answer(page)).toContainText('Interpretado en el navegador');
  await ask(page, 'Dame un pantallazo');
  await expect(answer(page)).toContainText('Resumen de los resultados visibles');
  await ask(page, 'Necesito una receta de cocina');
  await expect(answer(page).locator('.assistant-finding')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Consultar' }).selectOption({ label: 'Atenciones por mes' });
  await ask(page, '¿Quién ocupa el primer lugar?');
  await expect(answer(page)).toContainText('Interpretado por similitud con ejemplos locales');
  await expect(answer(page)).toContainText('Junio (180)');
  await page.getByRole('button', { name: 'Mínimo' }).click();
  await expect(answer(page)).toContainText('Enero (100)');
  await expect(page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).resolves.toBe(true);
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeVisible();
});

async function saved(page: Page, profileType: 'ADMIN' | 'INVITADO', serverRole = profileType) {
  const state = { denied: false };
  const board = { _id: 'b', keyname: 'salud', name: 'Salud', show: true, sections: [
    { _id: 'section', keyname: 'informe', name: 'Informe', show: true, workspaceId: 'saved' },
  ] };
  const widgets = ['Total de atenciones', 'Sin cobertura', 'Otro período', 'Sin filas', 'Detalle', 'Fallido'].map((title, i) => ({
    title, width: 6, id: ['pdet-total', 'pdet-sin', 'old', 'empty', 'table', 'failed'][i], library: 'ECharts',
    config: { chart_type: i === 4 ? 'table' : 'indicator', x_col: 'Mes', y_col: 'Valor', group_col: '', filters: {}, aggregation: 'sum' },
  }));
  const workspace = { _id: 'saved', name: 'Informe', source_id: 'source', source_kind: 'upload', can_edit: false, widgets, filter_columns: [] };
  await page.addInitScript(role => localStorage.setItem('user', JSON.stringify({
    _id: 'demo', username: 'Demo', profileType: role, access_token: 'test',
  })), profileType);
  await page.route(url => ['3000', '8000'].includes(url.port) || /^\/(api|analytics)\//.test(url.pathname), route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/(api|analytics)(?=\/)/, '');
    let json: unknown = { data: [] };
    if (path === '/user') json = { data: { _id: 'demo', profileType: serverRole } };
    if (path === '/dashboard/get-all') json = { data: [board] };
    if (path === '/user/my-dashboards') json = { data: [{ ...board, sections: ['informe'] }] };
    if (path.endsWith('/saved/view')) json = workspace;
    if (path.endsWith('/saved/render')) {
      if (state.denied) return route.fulfill({ status: 403, json: { detail: 'Acceso revocado' } });
      json = { workspace, snapshot_id: 'snapshot', widgets: Object.fromEntries(widgets.map((w, i) => [
        w.id, i === 5 ? { error: 'No disponible' } : { data: {
          labels: ['Total'], datasets: [{ label: 'Total', data: [i ? 25 : 100] }], warnings: [],
          filtered_rows: i === 3 ? 0 : 1, ignored_filters: i === 2 ? ['Mes'] : [],
          columns: ['Detalle'], records: [{ Detalle: 'Dato individual de prueba' }],
        } },
      ])) };
    }
    return route.fulfill({ json });
  });
  await page.goto('/salud/informe');
  await expect(page.getByRole('region', { name: 'Total de atenciones' })).toContainText('100');
  return state;
}

test('admin can ask only about eligible results and loses the assistant on authorization error', async ({ page }) => {
  const state = await saved(page, 'ADMIN');
  await launch(page).click();
  await ask(page, '¿Qué dijeron los gráficos?');
  await expect(answer(page)).toContainText('Interpretado en el navegador');
  await expect(answer(page)).toContainText('Total de atenciones');
  await expect(answer(page)).not.toContainText(/Otro período|Sin filas|Dato individual|Detalle|Fallido/);
  await expect(page.getByRole('button', { name: '% sin cobertura' })).toHaveCount(0);
  await ask(page, '¿Qué porcentaje representa sin cobertura?');
  await expect(answer(page)).toContainText('No hay un total comparable');
  await close(page);
  state.denied = true;
  await page.getByRole('button', { name: 'Actualizar datos' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Acceso revocado' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Total de atenciones' })).toHaveCount(0);
  await expect(launch(page)).toHaveCount(0);
});

test('the pilot is hidden from guests', async ({ page }) => {
  await saved(page, 'INVITADO');
  await expect(launch(page)).toHaveCount(0);
});

test('the role stored in the browser cannot enable the assistant when the server reports a guest', async ({ page }) => {
  const verified = page.waitForResponse(res => /\/user$/.test(res.url()) && res.status() === 200);
  await saved(page, 'ADMIN', 'INVITADO');
  await verified;
  await expect(launch(page)).toHaveCount(0);
});

test('infant mortality uses the authorized rate and the causes filtered to its year, offline', async ({ page, context }) => {
  const board = { _id: 'b', keyname: 'salud', name: 'Salud', show: true, sections: [
    { _id: 'a', keyname: 'mortalidad-infantil', name: 'Mortalidad infantil', show: true, workspaceId: 'inf' },
    { _id: 'b', keyname: 'tasas-generales', name: 'Principales indicadores sanitarios', show: true, workspaceId: 'rates' },
  ] };
  const widgets = [
    { id: 'inf-meses', title: 'Mortalidad infantil por mes', width: 6, library: 'ECharts',
      config: { chart_type: 'bar', aggregation: 'sum', x_col: 'Mes', group_col: 'AÑO', y_col: 'VALOR', filters: {} } },
    { id: 'inf-causas', title: 'Causas de defunción infantil', width: 6, library: 'ECharts',
      config: { chart_type: 'table', table_mode: 'summary', x_col: 'CAUSAS DE DEFUNCION INFANTIL', y_col: 'VALOR', aggregation: 'sum', filters: {} } },
  ];
  const workspace = { _id: 'inf', name: 'Mortalidad infantil', source_id: 'local', source_kind: 'upload', can_edit: false, widgets, filter_columns: ['AÑO'] };
  let canRead = true;
  let reads = 0;
  const yearQueries: unknown[] = [];
  await page.addInitScript(() => localStorage.setItem('user', JSON.stringify({
    _id: 'demo', username: 'Demo', profileType: 'ADMIN', access_token: 'test',
  })));
  await page.route(url => ['3000', '8000'].includes(url.port) || /^\/(api|analytics)\//.test(url.pathname), route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/(api|analytics)(?=\/)/, '');
    let json: unknown = { data: [] };
    if (path === '/user') json = { data: { _id: 'demo', profileType: 'ADMIN' } };
    if (path === '/dashboard/get-all') json = { data: [board] };
    if (path === '/user/my-dashboards') json = { data: [{ ...board, sections: canRead ? ['mortalidad-infantil', 'tasas-generales'] : ['mortalidad-infantil'] }] };
    if (path.endsWith('/inf/view')) json = workspace;
    if (path.endsWith('/rates/render')) {
      reads++;
      json = { workspace: { _id: 'rates', widgets: [{ id: 'tasas-1', config: { x_col: 'AÑO', y_col: 'TASA DE MORTALIDAD INFANTIL' } }] },
        widgets: { 'tasas-1': { data: { filtered_rows: 2, labels: [2024, 2025], datasets: [{ label: 'Tasa', data: [12.5, 9] }] } } } };
    }
    if (path.endsWith('/inf/render')) {
      const request = route.request().postDataJSON();
      const filtered = !!request.filters['AÑO'];
      if (filtered) yearQueries.push(request);
      json = { workspace, snapshot_id: 'same', filter_options: { 'AÑO': { values: ['2024.0', '2025.0'], total: 2 } },
        widgets: {
          'inf-meses': { data: { labels: ['Marzo', 'Abril'], datasets: [{ label: '2025.0', data: [18, 11] }, { label: '2024.0', data: [5, 3] }], filtered_rows: 4, warnings: [] } },
          'inf-causas': { data: { labels: [], datasets: [], filtered_rows: 2, warnings: [], columns: ['CAUSAS DE DEFUNCION INFANTIL', 'VALOR'],
            records: [{ 'CAUSAS DE DEFUNCION INFANTIL': 'Grupo A', VALOR: filtered ? 1 : 25 },
              { 'CAUSAS DE DEFUNCION INFANTIL': 'Grupo B', VALOR: filtered ? 7 : 12 }] } },
        } };
    }
    return route.fulfill({ json });
  });
  const query = 'en que año la tasa fue mas alta y cual fue la causa';
  await page.goto('/salud/mortalidad-infantil');
  await launch(page).click();
  await expect.poll(() => yearQueries).toEqual([{ filters: { 'AÑO': ['2024.0'] }, snapshot_id: 'same' }]);
  const requests: string[] = [];
  const capture = () => requests.push('request');
  page.on('request', capture);
  await context.setOffline(true);
  try {
    await ask(page, query);
    await expect(answer(page)).toContainText('12,5 ‰ en 2024');
    await expect(answer(page)).toContainText('Grupo B (7)');
    await expect(answer(page)).not.toContainText('Grupo A');
    await ask(page, 'compara marzo y abril');
    await expect(answer(page)).toContainText('2024 · Marzo (5) → Abril (3)');
    await expect(answer(page)).toContainText('2025 · Marzo (18) → Abril (11)');
    expect(requests).toEqual([]);
  } finally {
    page.off('request', capture);
    await context.setOffline(false);
  }
  canRead = false;
  await page.reload();
  await launch(page).click();
  await ask(page, query);
  await expect(answer(page)).toContainText('No tengo la tasa anual');
  expect(reads).toBe(1);
});
