import { test, expect, type Page } from '@playwright/test';
import { analyzeCfi, analyzeSavedCfi, respondCfi, type CfiView } from '../../src/components/assistant/coparticipacion';
import { analyze, respond, type View } from '../../src/components/assistant/analysis';
import type { ChartConfig } from '../../src/types/Generator';

const months = ['ENERO', 'FEBRERO', 'MARZO'];
const series = (name: string, ...y: (number | null)[]) => ({ name, x: months, y });
const cfi: CfiView = {
  pesos: [series('CFI', 100, 0, 160), series('TRANSFERENCIAS TOTALES', 200, 90, 180)],
  usd: [series('CFI', 50, 0, 80), series('TRANSFERENCIAS TOTALES', 100, 45, 90)],
  variations: [series('CHACO', -0.05, 0.2, null), series('FORMOSA', 0, 0.2, -0.1)],
  months, variation: 'VARIACIÓN INTERANUAL', province: 'FORMOSA', year: '2026', library: 'Plotly',
};

test('saved CFI recognizes the two filter scopes and still drops any incompatible year', () => {
  const view: View = { widgets: [], results: {}, filters: {
    PROVINCIA1: { mode: 'include', values: ['FORMOSA'] }, 'TIPO VARIACION': { mode: 'include', values: ['VARIACIÓN INTERANUAL'] },
    'AÑO': { mode: 'include', values: ['2026'] },
  } };
  for (const [i, rows] of [cfi.pesos, cfi.usd, cfi.variations].entries()) {
    const id = 'saved-' + i;
    const y_col = ['TOTAL', 'TOTAL USD', 'VARIACION'][i];
    view.widgets.push({ id, title: y_col, width: 6, library: 'ECharts', config: {
      chart_type: 'bar', x_col: 'MES', y_col, group_col: i === 2 ? 'PROVINCIA' : 'CATEGORIA', aggregation: 'sum',
      number_formats: { [y_col]: { style: i === 2 ? 'percentage' : 'decimal', digits: 2, group_digits: true } },
    } as ChartConfig });
    view.results[id] = { data: { filtered_rows: 6, labels: months, warnings: [],
      datasets: rows.map(s => ({ label: s.name, data: s.y })), ignored_filters: [i === 2 ? 'PROVINCIA1' : 'TIPO VARIACION'] } };
  }
  const ctx = analyzeSavedCfi(view)!;
  expect(respondCfi('Resumen', ctx, '').findings).toHaveLength(6);
  expect(respondCfi('CFI en pesos en enero', ctx, '').findings[0]).toMatchObject({ sources: ['saved-0'], text: expect.stringContaining('100,00') });
  expect(respondCfi('CFI en USD en enero', ctx, '').findings[0]).toMatchObject({ sources: ['saved-1'], text: expect.stringContaining('50,00') });
  expect(respondCfi('Variación de Chaco en enero', ctx, '').findings[0].text).toContain('-5,00 %');
  expect(respondCfi('CFI en pesos en Chaco en enero', ctx, '').findings).toEqual([]);
  expect(analyze(view).series).toHaveLength(0);
  view.results['saved-1'].data!.ignored_filters!.push('AÑO');
  expect(respondCfi('CFI en USD en enero', analyzeSavedCfi(view)!, '').findings).toEqual([]);
  view.widgets[2].config.group_col = 'OTRO';
  expect(analyzeSavedCfi(view)).toBeUndefined();
});

test('CFI keeps currency, province, rate, ties and missing values separate', () => {
  const ctx = analyzeCfi(cfi);
  const ask = (q: string, selected = '') => respondCfi(q, ctx, selected).findings;
  expect(ask('Resumen')).toHaveLength(6);
  expect(ask('¿Cuál es el CFI en pesos en febrero?')[0].text).toContain('0,00 millones de pesos');
  expect(ask('Compará enero y marzo del CFI en USD')[0].text).toContain('+60 %');
  expect(ask('¿Qué mes tuvo menos transferencias en dólares?')[0].text).toContain('FEBRERO (45,00 miles de USD)');
  expect(ask('¿Cuál fue la variación de Chaco en enero?')[0].text).toContain('-5,00%');
  expect(ask('¿Qué provincia tuvo mayor variación en febrero?')[0].text).toContain('CHACO, FORMOSA');
  expect(ask('¿Qué provincia tuvo la menor variación en marzo?')[0].text).toContain('FORMOSA (-10,00%');
  expect(ask('Compará la variación de Formosa y Chaco en enero')[0].text).toMatch(/FORMOSA \(0,00%.*→ CHACO \(-5,00%/);
  expect(ask('Compará la variación de Formosa y Chaco en marzo')).toEqual([]);
  expect(ask('Resumí las transferencias en USD')).toHaveLength(1);
  expect(ask('Resumí la variación intermensual')).toEqual([]);
  expect(ask('Compará enero y febrero', '5')[0].text).not.toContain('Variación relativa');
  expect(ask('¿Cuál es el CFI en dólares en marzo?', '0')).toEqual([]);
  for (const q of ['Monto de enero', 'CFI en pesos y dólares', 'CFI en pesos de Chaco en enero',
    'CFI en pesos en 2024', 'Variación intermensual de Chaco en enero', 'Variación de Chaco en marzo',
    '¿Qué provincia tuvo mayor variación?', 'DNI de alumnos']) expect(ask(q)).toEqual([]);
});

const launch = (page: Page) => page.getByRole('button', { name: 'Consultar sección', exact: true });
const panel = (page: Page) => page.getByRole('dialog');
async function ask(page: Page, text: string) {
  const input = panel(page).getByRole('textbox');
  await input.fill(text);
  await input.press('Enter');
  return panel(page).getByRole('article').last().locator('.assistant-answer');
}

async function routeBoard(page: Page, key: string, section: string, role: string, view?: View) {
  const board = { _id: 'board', keyname: key, name: key, show: true,
    sections: [{ _id: 'section', keyname: section, name: section, show: true, workspaceId: view ? 'saved' : undefined }] };
  const workspace = { _id: 'saved', name: section, source_id: 'local', source_kind: 'upload',
    can_edit: false, widgets: view?.widgets, filter_columns: [] };
  await page.addInitScript(profileType => localStorage.setItem('user', JSON.stringify({
    profileType, _id: 'demo', username: 'Demo', access_token: 'mock',
  })), role);
  await page.route('**/*', route => {
    const req = route.request();
    const { hostname, port, pathname: requestPath } = new URL(req.url());
    const appHost = new URL(test.info().project.use.baseURL!).hostname;
    if (![appHost, 'localhost', '127.0.0.1'].includes(hostname)) return route.abort();
    if (!['3000', '8000'].includes(port) && !/^\/(api|analytics)\//.test(requestPath)) return route.continue();
    const pathname = requestPath.replace(/^\/(api|analytics)(?=\/)/, '');
    let json: unknown = { data: [] };
    if (pathname === '/user') json = { data: { _id: 'demo', profileType: role } };
    if (pathname === '/dashboard/get-all') json = { data: [board] };
    if (pathname === '/user/my-dashboards') json = { data: [{ ...board, sections: [section] }] };
    if (pathname.endsWith('/saved/view')) json = workspace;
    if (pathname.endsWith('/saved/render')) json = { workspace, snapshot_id: 'test', widgets: view?.results };
    if (pathname.endsWith('/read-columns/')) {
      const variation = req.postData()?.includes('VARIACIONES');
      json = { data: months.flatMap((MES, i) => (variation ? cfi.variations : cfi.pesos).map(({ name, y }, j) => ({
        MES, ORDEN: i + 1, AÑO: 2026, ...(variation
          ? { PROVINCIA: name, 'TIPO VARIACION': cfi.variation, VARIACION: y[i] }
          : { PROVINCIA1: 'FORMOSA', CATEGORIA: name, TOTAL: y[i], 'TOTAL USD': cfi.usd[j].y[i] }),
      }))) };
    }
    return route.fulfill({ json });
  });
  await page.goto('/' + key + '/' + section);
}

const cfiPage = (page: Page, role: string) => routeBoard(page, 'economia', 'coparticipacion---cfi-y-totales', role);

test('Coparticipación follows the native filters and links back to each chart offline', async ({ page, context }) => {
  await cfiPage(page, 'ADMIN');
  await expect(page.locator('.js-plotly-plot')).toHaveCount(3);
  await launch(page).click();
  await expect(panel(page).getByRole('option')).toHaveCount(7);
  await expect(panel(page)).not.toContainText(/Ollama|Activar IA/);
  const requests: string[] = [];
  page.on('request', r => requests.push(r.url()));
  const summary = await ask(page, 'Explicame este tablero');
  await expect(summary.locator('.assistant-finding')).toHaveCount(6);
  await expect(summary).toContainText('Interpretado en el navegador');
  expect(requests).toEqual([]);
  await context.setOffline(true);
  const answer = await ask(page, '¿Qué provincia tuvo mayor variación en enero?');
  await expect(answer).toContainText('FORMOSA (0,00%');
  await answer.getByRole('button', { name: /VARIACIÓN INTERANUAL/ }).click();
  await expect(page.locator('[data-widget-id="cfi-variacion"]')).toBeInViewport();
  await page.getByText('ECharts', { exact: true }).click();
  await page.getByText('MES', { exact: true }).first().click();
  await page.locator('div').filter({ has: page.getByText('ENERO', { exact: true }) })
    .filter({ has: page.getByText('Solamente', { exact: true }) }).last().locator('.dropdown-only-btn').click();
  await launch(page).click();
  await expect(panel(page).getByRole('article')).toHaveCount(0);
  await expect(panel(page)).toContainText('Mes · ENERO ·');
  await expect(await ask(page, '¿Cuál fue la variación de Chaco en enero?')).toContainText('-5,00%');
  await expect(await ask(page, '¿Cuánto fue el CFI en pesos en febrero?')).toContainText('Ese período no está');
  await expect(await ask(page, '¿Cuánto fue el CFI en pesos en enero?')).toContainText('100 millones de pesos');
  expect(requests).toEqual([]);
});

test('Coparticipación keeps the admin restriction even when the data loads', async ({ page }) => {
  await cfiPage(page, 'INVITADO');
  await expect(page.locator('[data-widget-id]')).toHaveCount(3);
  await expect(launch(page)).toHaveCount(0);
});

function example(title: string, config: Partial<ChartConfig>, labels: string[], data: number[]): View {
  return { filters: {}, widgets: [{ id: 'widget', width: 6, library: 'ECharts', title,
    config: { sheet: 'Ejemplo', header_row: 1, decimal: ',', types: {}, date_bucket: '', filters: {},
      chart_type: 'bar', x_col: 'Zona', group_col: '', y_col: 'Total', aggregation: 'sum', ...config } }],
    results: { widget: { data: { filtered_rows: 12, labels, datasets: [{ label: 'Total', data }], warnings: [] } } } };
}

test('education reads published rates and grouped tables, without exposing individual students', () => {
  const rates = example('Promoción', { chart_type: 'heatmap', x_col: 'AÑO', group_col: 'NIVEL',
    number_formats: { Total: { style: 'percentage_points', digits: 2, group_digits: false } } }, ['2023', '2024'], [88.35, 91]);
  rates.results.widget.data!.datasets[0].label = 'Primario';
  const ctx = analyze(rates);
  expect(respond('¿Qué porcentaje de promoción hubo en 2023?', ctx, '').findings[0].text).toContain('Primario · 2023 · 88,35 %');
  expect(respond('¿Cuál fue la tasa de promoción en 2024?', ctx, '').findings[0].text).toContain('91,00 %');
  expect(respond('¿Cuál fue la tasa de promoción en 2025?', ctx, '').findings).toEqual([]);
  const table = example('Matrícula', { chart_type: 'table', x_col: 'Nivel', table_mode: 'summary' }, [], []);
  Object.assign(table.results.widget.data!, { columns: ['Nivel', 'Total'], records: [{ Nivel: 'Secundario', Total: 300 }] });
  expect(respond('¿Qué matrícula hay en secundario?', analyze(table), '').findings[0].text).toContain('300');
  table.widgets[0].config.y_col = 'total_docente';
  table.results.widget.data!.columns = ['Nivel', 'total_docente'];
  table.results.widget.data!.records = [{ Nivel: 'Secundario', total_docente: 20 }];
  expect(respond('¿Cuántos docentes hay en secundario?', analyze(table), '').findings[0].text).toContain('20');
  table.aliases = { Nivel: 'Alumno' };
  expect(analyze(table).series).toEqual([]);
  expect(respond('Nombres de los alumnos', ctx, '').findings).toEqual([]);
});

for (const [board, section, kind] of [
  ['educacion', 'setic-demandas', 'donut'], ['ciencia-y-tecnologia', 'proyectos', 'line'],
  ['obras-publicas', 'obras', 'horizontal'], ['equipamiento-medico', 'equipos', 'bar'],
  ['administracion-publica-provincial', 'tramites', 'area'], ['instituto-de-pensiones-sociales', 'pensiones', 'pie'],
  ['centro-de-medicina-nuclear-y-radioterapia', 'estudios', 'stacked'],
] as const) {
  test('synthetic saved section · ' + board, async ({ page, context }) => {
    await routeBoard(page, board, section, 'ADMIN', example(section, { chart_type: kind }, ['Norte', 'Sur'], [25, 75]));
    await launch(page).click();
    await expect(panel(page).getByRole('button', { name: /Ollama|Activar IA/ })).toHaveCount(0);
    await context.setOffline(true);
    const requests: string[] = [];
    page.on('request', r => requests.push(r.url()));
    await expect(await ask(page, 'Explicame este tablero')).toContainText('Máximo en Sur (75)');
    await expect(await ask(page, 'Compará Norte y Sur')).toContainText('+200 %');
    if (kind === 'pie' || kind === 'donut') await expect(await ask(page, '¿Qué porcentaje representa Norte?')).toContainText('25 %');
    expect(requests).toEqual([]);
  });
}
