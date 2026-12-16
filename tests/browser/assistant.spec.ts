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

test('an overview covers the entire section without selecting a chart or connecting a model', async ({ page, context }) => {
  await page.goto(demo);
  await launch(page).click();
  await expect(page.getByRole('dialog').getByRole('combobox')).toHaveValue('');
  const requests: string[] = [];
  page.on('request', req => requests.push(req.url()));
  await context.setOffline(true);
  try {
    await ask(page, overview);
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
    await ask(page, 'Compará enero y marzo');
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
  await ask(page, '¿Qué porcentaje representa sin cobertura en enero?');
  await expect(answer(page)).toContainText('40 % (40 de 100)');
  await answer(page).getByRole('button', { name: 'Total de atenciones' }).click();
  await expect(launch(page)).toBeVisible();
});

test('narrow dark layout, no model download and fallback without AI', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { value: { brands: [{ brand: 'Google Chrome' }] } });
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'downloadable',
      create: () => { document.title = 'Unexpected download'; },
    } });
  });
  await page.goto(demo);
  await page.getByRole('button', { name: 'Modo oscuro' }).click();
  await launch(page).click();
  await page.getByRole('button', { name: 'Usar Chrome' }).click();
  await expect(page.getByText('Solo clasificador integrado')).toBeVisible();
  await expect(page).not.toHaveTitle('Unexpected download');
  await ask(page, overview);
  await expect(answer(page)).toContainText(/Total de atenciones\s*860/);
  await ask(page, '¿En qué mes se tocó techo?');
  await expect(answer(page)).toContainText('Junio (180)');
  await expect(answer(page)).toContainText('similitud con ejemplos locales');
  await ask(page, 'Dame un pantallazo');
  await expect(answer(page)).toContainText('Resumen de los resultados visibles');
  await ask(page, 'Necesito una receta de cocina');
  await expect(answer(page)).not.toContainText('860');
  await page.getByRole('button', { name: 'Mínimo' }).click();
  await expect(answer(page)).toContainText('Enero (100)');
  await expect(page.getByRole('dialog').evaluate(el => el.scrollWidth <= el.clientWidth)).resolves.toBe(true);
  await page.keyboard.press('Escape');
  await expect(launch(page)).toBeVisible();
});

test('opt-in model can only classify questions, receives no dashboard and cannot supply numbers', async ({ page }) => {
  const prompts: string[] = [];
  await page.exposeFunction('recordPrompt', (text: string) => prompts.push(text));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', { value: { brands: [{ brand: 'Google Chrome' }] } });
    Object.defineProperty(window, 'LanguageModel', { value: {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (text: string) => {
          await (window as Window & { recordPrompt?: (text: string) => void }).recordPrompt?.(text);
          return JSON.stringify({ intent: text.includes('inventar') ? 'alterar' : 'maximo', value: 999999 });
        },
        destroy() { document.title = 'Sesión liberada'; },
      }),
    } });
  });
  await page.goto(demo);
  await launch(page).click();
  await ask(page, '¿En qué mes se alcanzó el tope?');
  expect(prompts).toEqual([]);
  await page.getByRole('button', { name: 'Usar Chrome' }).click();
  await expect(page.getByText('Desactivar IA')).toBeVisible();
  await ask(page, '¿En qué mes se registró el tope?');
  await expect(answer(page)).toContainText('Junio (180)');
  await expect(answer(page)).not.toContainText('999999');
  await expect(page).toHaveTitle('Sesión liberada');
  expect(prompts).toEqual(['¿En qué mes se registró el tope?']);
  await ask(page, 'inventar un resultado');
  await expect(answer(page)).not.toContainText('999999');
});

async function saved(page: Page, profileType: 'ADMIN' | 'INVITADO') {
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
  await page.route(/:(3000|8000)\//, route => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = { data: [] };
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
  await ask(page, 'Resumí la sección');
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

const ollama = 'http://127.0.0.1:11439/api/';
const localModel = {
  name: 'embeddinggemma:300m-qat-q4_0',
  digest: '101341d65c2ccbf23f16650b79d30b9fca94a45ffa09a9984c600157b81a58df',
};

test('Ollama only gets the current question after consent and a fresh local-only check', async ({ page }) => {
  const batches: string[][] = [];
  const vector = (index: number) => Array.from({ length: 768 }, (_, i) => Number(i === index));
  let cloudDisabled = true;
  let requests = 0;
  let top = 0;
  await page.route(ollama + '**', route => {
    requests++;
    const req = route.request();
    expect(req.headers().authorization).toBeUndefined();
    expect(req.headers().cookie).toBeUndefined();
    expect(req.headers().referer).toBeUndefined();
    if (req.url() === ollama + 'status') return route.fulfill({ json: { cloud: { disabled: cloudDisabled } } });
    if (req.url() === ollama + 'tags') return route.fulfill({ json: { models: [localModel] } });
    expect(req.url()).toBe(ollama + 'embed');
    const { input } = req.postDataJSON();
    expect(req.postDataJSON()).toEqual({ model: localModel.name, input, truncate: false, options: { num_thread: 2, num_ctx: 512 } });
    if (!batches.length) top = input.indexOf('¿Cuál es el máximo?');
    batches.push(input);
    return route.fulfill({ json: { model: localModel.name,
      embeddings: input.map((_: string, i: number) => vector(input.length === 1 ? top : i)) } });
  });
  await page.goto(demo);
  await launch(page).click();
  await ask(page, '¿Cuántas atenciones hubo?');
  expect(requests).toBe(0);
  await page.getByRole('button', { name: 'Activar Ollama' }).click();
  await expect(page.getByText('Ollama local · EmbeddingGemma')).toBeVisible();
  expect(batches).toHaveLength(1);
  expect(batches[0].join(' ')).not.toMatch(/Atenciones médicas|Cuántas atenciones hubo|860/);
  await ask(page, '¿En qué mes se alcanzó el tope?');
  await expect(answer(page)).toContainText('Junio (180)');
  await expect(answer(page)).toContainText('Interpretado por Ollama local');
  expect(batches[1]).toEqual(['¿En qué mes se alcanzó el tope?']);
  await ask(page, 'Compará enero y marzo');
  await expect(answer(page)).toContainText('+50 %');
  const box = page.getByRole('textbox', { name: 'Pregunta sobre la sección' });
  await box.fill('Buscá el DNI 12345678');
  await box.press('Enter');
  await expect(answer(page)).toContainText('Solo puedo consultar datos agrupados');
  await expect(page.getByRole('log')).not.toContainText('12345678');
  expect(requests).toBe(6);
  cloudDisabled = false;
  await ask(page, 'Dame un pantallazo');
  await expect(page.getByText('Se perdió la conexión', { exact: false })).toBeVisible();
  await expect(answer(page)).toContainText('Resumen de los resultados visibles');
  expect(batches).toHaveLength(2);
  await close(page);
  await launch(page).click();
  await expect(page.getByRole('button', { name: 'Activar Ollama' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('Ollama refuses other models, redirects and unverified local services', async ({ page }) => {
  let scenario = '';
  let redirected = false;
  let embeddings = 0;
  await page.route(ollama + '**', route => {
    const url = route.request().url();
    if (url === ollama + 'status') {
      if (scenario === 'unreachable') return route.abort();
      if (scenario === 'redirect') return route.fulfill({ status: 307, headers: { location: ollama + 'another' } });
      return route.fulfill({ json: { cloud: { disabled: scenario !== 'cloud' } } });
    }
    if (url === ollama + 'tags') return route.fulfill({ json: {
      models: [scenario === 'digest' ? { ...localModel, digest: 'other' } : localModel],
    } });
    if (url === ollama + 'another') redirected = true;
    if (url === ollama + 'embed') embeddings++;
    return route.abort();
  });
  await page.goto(demo);
  await launch(page).click();
  for (scenario of ['digest', 'cloud', 'redirect', 'unreachable']) {
    await page.getByRole('button', { name: 'Activar Ollama' }).click();
    await expect(page.getByText(/No se pudo verificar Ollama/)).toBeVisible();
  }
  expect(embeddings).toBe(0);
  expect(redirected).toBe(false);
  await ask(page, '¿Qué mes tuvo más atenciones?');
  await expect(answer(page)).toContainText('Junio (180)');
});

if (process.env.RUN_LOCAL_OLLAMA === '1') {
  test('real local Ollama interprets a synthetic saved section without receiving its data', async ({ page }) => {
    await saved(page, 'ADMIN');
    await launch(page).click();
    const inputs: string[][] = [];
    const unexpected: string[] = [];
    page.on('request', req => {
      if (req.url() === ollama + 'embed') inputs.push(req.postDataJSON().input);
      if (!['127.0.0.1', 'localhost'].includes(new URL(req.url()).hostname)) unexpected.push(req.url());
    });
    await page.getByRole('button', { name: 'Activar Ollama' }).click();
    await expect(page.getByText('Ollama local · EmbeddingGemma')).toBeVisible({ timeout: 22000 });
    await ask(page, overview);
    await expect(answer(page)).toContainText('Resumen de los resultados visibles');
    await expect(answer(page)).toContainText('100');
    expect(inputs).toHaveLength(1);
    const question = 'Explicame este tablero';
    await ask(page, question);
    await expect(answer(page)).toContainText('Interpretado por Ollama local');
    await expect(answer(page)).toContainText('Total de atenciones');
    await expect(answer(page)).toContainText('100');
    expect(inputs).toHaveLength(2);
    expect(inputs[0].join(' ')).not.toMatch(/Total de atenciones|Sin cobertura|Dato individual|100/);
    expect(inputs[1]).toEqual([question]);
    expect(unexpected).toEqual([]);
  });
}

test('the pilot is hidden from guests', async ({ page }) => {
  await saved(page, 'INVITADO');
  await expect(launch(page)).toHaveCount(0);
});
