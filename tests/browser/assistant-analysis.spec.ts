import { expect, test } from '@playwright/test';
import { analyze, respond, type View } from '../../src/components/assistant/analysis';
import { peakRate } from '../../src/components/assistant/infantMortality';
import type { SectionRenderResponse } from '../../src/types/Generator';

// Only synthetic aggregates. No session, spreadsheet or browser model required.
function add(view: View, id: string, title: string, value: number, axis = '') {
  view.widgets.push({
    id, title, width: 6, library: 'ECharts',
    config: {
      chart_type: axis ? 'bar' : 'indicator', x_col: axis, y_col: 'Valor', group_col: '', aggregation: 'sum',
      filters: {}, sheet: 'Prueba', header_row: 1, decimal: ',', types: {}, date_bucket: '',
    },
  });
  view.results[id] = { data: {
    labels: ['Total'], datasets: [{ label: 'Valor', data: [value] }], filtered_rows: 1, warnings: [],
  } };
}

function referrals(): View {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'extra-total', 'Total de derivaciones', 100);
  add(view, 'extra-con-os', 'Con obra social', 80);
  add(view, 'extra-sin-os', 'Sin obra social', 20);
  add(view, 'extra-iasep', 'Con IASEP', 60);
  add(view, 'extra-otras-os', 'Otras obras sociales', 20);
  add(view, 'extra-mdh', 'Autorizadas por MDH', 15);
  add(view, 'extra-cf', 'Autorizadas por Casa de Formosa', 5);
  return view;
}

function staff(): View {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'personal-total', 'Planta de personal', 83);
  add(view, 'personal-real', 'Planta de personal real', 79);
  add(view, 'personal-medicos', 'Médicos', 32);
  add(view, 'personal-residentes', 'Residentes', 8);
  add(view, 'personal-efectores', 'Personal por oficina o efector', 41, 'Oficina / Efector');
  return view;
}

test('overview expressions follow the current scope and general alone is not a summary', () => {
  const ctx = analyze(staff());
  for (const q of ['Quiero una visión global', '¿Me das una vista de conjunto?', 'Una mirada general']) {
    expect(respond(q, ctx, '')).toEqual(respond('Resumí la sección', ctx, ''));
    expect(respond(q, ctx, '1')).toEqual(respond('Resumí este gráfico', ctx, '1'));
  }
  expect(respond('¿Cuál fue el máximo de mortalidad general?', ctx, '').intro).not.toContain('Resumen');
});

test('staff queries identify each counter separately and compare the two requested values', () => {
  const ctx = analyze(staff());
  const ask = (text: string) => respond(text, ctx, '').findings;
  expect(ask('¿Cuál es el total del personal?')).toEqual([{ text: '83', sources: ['personal-total'] }]);
  expect(ask('¿Cuál es el total?')[0].text).toBe('83');
  expect(ask('¿Cuál es la planta real?')).toEqual([{ text: '79', sources: ['personal-real'] }]);
  expect(ask('¿Qué cantidad de médicos hay?')[0].text).toBe('32');
  expect(ask('Resumen de residentes')).toEqual([{ text: '8', sources: ['personal-residentes'] }]);
  expect(ask('¿Cuál es el total de médicos en la planta de personal?')[0].text).toBe('32');
  expect(ask('¿Cuántos médicos y residentes hay?')).toEqual([
    { text: '32', sources: ['personal-medicos'] }, { text: '8', sources: ['personal-residentes'] },
  ]);
  expect(ask('Compará médicos y residentes')[2]).toEqual({
    text: 'Diferencia absoluta de 24.', sources: ['personal-medicos', 'personal-residentes'],
  });
  expect(ask('Diferencia entre planta real y total')[2].text).toBe('Diferencia absoluta de 4.');
  expect(ask('¿Qué efector tiene más personal?')[0].sources).toEqual(['personal-efectores']);
});

test('does not present the whole staff as a subgroup or reveal individual information', () => {
  const view = staff();
  const ctx = analyze(view);
  for (const question of [
    '¿Cuántos médicos hay en el distrito IX?', '¿Cuántos residentes hay en el Hospital Sur?',
    '¿Cuántos médicos hay en planta real?', '¿Qué porcentaje del personal son médicos?',
    '¿Cuántos residentes hay en enero?', 'Dame el DNI de los médicos', 'Resumen con apellidos',
    'Resumí los médicos del distrito IX', 'Resumí los residentes del Hospital Sur',
  ]) expect(respond(question, ctx, '').findings, question).toEqual([]);
  expect(respond('¿Cuántos médicos hay?', ctx, '3').findings).toEqual([]);
  expect(respond('¿Cuántos hay en el distrito IX?', ctx, '2').findings).toEqual([]);
  view.results['personal-residentes'] = { error: 'No disponible' };
  expect(respond('Compará médicos y residentes', analyze(view), '').findings).toEqual([]);
  view.results['personal-residentes'] = { data: { ...view.results['personal-total'].data!,
    filtered_rows: 0, datasets: [] } };
  view.widgets[3].config.indicator_empty = 'zero';
  view.filters['Categoría'] = { mode: 'include', values: ['MÉDICO'] };
  expect(respond('¿Cuántos residentes hay?', analyze(view), '').findings[0].text).toBe('0');
});

test('explains both valid bases and respects an explicit coverage group', () => {
  const ctx = analyze(referrals());
  const ask = (q: string) => respond(q, ctx, '').findings;
  expect(ask('% de IASEP')).toEqual([
    { text: 'Con IASEP representa el 60 % (60 de 100) sobre «Total de derivaciones».', sources: ['extra-iasep', 'extra-total'] },
    { text: 'Con IASEP representa el 75 % (60 de 80) sobre «Con obra social».', sources: ['extra-iasep', 'extra-con-os'] },
  ]);
  expect(ask('¿Qué porcentaje del total representa IASEP?')).toHaveLength(1);
  expect(ask('¿Qué porcentaje del total representa IASEP?')[0].text).toContain('60 %');
  expect(ask('¿Qué porcentaje representa IASEP entre las derivaciones con obra social?')[0].text).toContain('75 %');
  expect(ask('¿Qué porcentaje representa IASEP sin obra social?')).toEqual([]);
  expect(ask('Porcentaje de Casa de Formosa sin obra social')[0].text).toContain('25 % (5 de 20)');
  expect(ask('¿Cuántas autorizó MDH?')[0].text).toBe('15');
  expect(ask('¿Cuántas autorizó MDH en enero?')).toEqual([]);
  expect(ask('¿Qué porcentaje representan MDH e IASEP?')).toEqual([]);
});

test('rejects incomplete, inconsistent and empty breakdowns', () => {
  const view = referrals();
  const ask = (q: string) => respond(q, analyze(view), '').findings;
  view.results['extra-total'].data!.datasets[0].data = [110];
  expect(ask('¿Qué porcentaje del total representa IASEP?')).toEqual([]);
  expect(ask('¿Qué porcentaje representa IASEP con obra social?')[0].text).toContain('75 %');
  view.results['extra-otras-os'].data!.ignored_filters = ['Mes'];
  expect(ask('% de IASEP')).toEqual([]);
  for (const result of Object.values(view.results)) {
    result.data!.ignored_filters = [];
    result.data!.datasets[0].data = [0];
  }
  expect(ask('% de IASEP')).toEqual([]);
});

test('uses the filtered year as context and prefers the requested axis over a grouped series', () => {
  const view: View = { widgets: [], results: {}, filters: { AÑO: { mode: 'include', values: ['2025'] } } };
  add(view, 'total', 'Total de defunciones', 120);
  add(view, 'districts', 'Defunciones por distrito', 80, 'DISTRITO');
  add(view, 'history', 'Defunciones por año y distrito', 80, 'AÑO');
  view.results.districts.data!.labels = ['Norte', 'Sur'];
  view.results.districts.data!.datasets[0].data = [80, 40];
  view.results.history.data!.labels = ['2025'];
  view.results.history.data!.datasets = [{ label: 'Norte', data: [80] }, { label: 'Sur', data: [40] }];
  const ctx = analyze(view);
  expect(respond('¿Cuántas defunciones hubo en 2025?', ctx, '').findings[0].text).toBe('120');
  expect(respond('¿Qué distrito tuvo más defunciones en 2025?', ctx, '').findings[0])
    .toEqual({ text: 'Máximo en Norte (80).', sources: ['districts'] });
  expect(respond('¿Qué distrito tuvo más defunciones en 2024?', ctx, '').findings).toEqual([]);
});

test('distinguishes a monthly reading, rank and two-period comparison in Spanish', () => {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'months', 'Atenciones por mes', 0, 'Mes');
  view.results.months.data!.labels = ['Enero', 'Febrero', 'Junio'];
  view.results.months.data!.datasets[0].data = [25, 90, 54];
  const context = analyze(view);
  const ask = (text: string) => respond(text, context, '').findings[0].text;
  expect(ask('¿Qué marcó el mes de junio?')).toBe('Junio · 54');
  expect(ask('¿Qué se registró en febrero?')).toBe('Febrero · 90');
  expect(ask('¿Qué mes quedó primero?')).toBe('Máximo en Febrero (90).');
  expect(ask('¿Qué mes quedó último?')).toBe('Mínimo en Enero (25).');
  expect(ask('Compará enero y junio')).toContain('+116 %');
});

test('an extreme must use the requested month or year, including model-classified questions', () => {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'annual', 'Evolución anual', 0, 'AÑO');
  view.results.annual.data!.labels = ['2023', '2024', '2025'];
  view.results.annual.data!.datasets[0].data = [100, 120, 90];
  const monthly = '¿En qué mes se tocó techo?';
  const annual = '¿En qué año se tocó fondo?';
  const missing = respond(monthly, analyze(view), '0', 'maximo');
  expect(missing.findings).toEqual([]);
  expect(missing.intro).toContain('por mes');
  add(view, 'monthly', 'Evolución mensual', 0, 'MES');
  view.results.monthly.data!.labels = ['Enero', 'Febrero'];
  view.results.monthly.data!.datasets[0].data = [10, 12];
  const ctx = analyze(view);
  expect(respond(monthly, ctx, '', 'maximo').findings[0].sources).toEqual(['monthly']);
  expect(respond(annual, ctx, '', 'minimo').findings[0].sources).toEqual(['annual']);
  expect(respond(annual, ctx, '1', 'minimo').findings).toEqual([]);
  expect(respond('¿Cuál fue el máximo?', ctx, '0').findings[0].sources).toEqual(['annual']);
});

test('compares the requested months within each year, with missing values and explicit periods', () => {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'inf-meses', 'Mortalidad infantil por mes', 0, 'Mes');
  view.widgets[0].config.group_col = 'AÑO';
  const data = view.results['inf-meses'].data!;
  data.labels = ['Marzo', 'Abril'];
  data.datasets = [
    { label: '2025.0', data: [8, 7] }, { label: '2024', data: [0, 4] },
    { label: '2023.0', data: [null, 3] },
  ];
  const ask = (text: string, selected = '') => respond(text, analyze(view), selected);
  const answer = ask('compara marzo y abril');
  expect(answer.findings.map(f => f.text)).toEqual([
    '2025 · Marzo (8) → Abril (7). Variación relativa de -12,5 %.',
    '2024 · Marzo (0) → Abril (4).',
  ]);
  expect(answer.intro).toContain('ambos meses');
  expect(ask('Compará abril y marzo de 2025').findings[0].text).toContain('Abril (7) → Marzo (8)');
  expect(ask('Compará abril y marzo de 2022').findings).toEqual([]);
  expect(ask('Compará marzo y abril', '1').findings).toHaveLength(1);
  expect(ask('Compará marzo y abril', '2').findings).toEqual([]);
  expect(ask('Compará marzo de 2024 y abril de 2025').findings).toEqual([]);
  view.filters = { AÑO: { mode: 'include', values: ['2025.0'] } };
  expect(ask('compara marzo y abril').findings).toHaveLength(1);
  expect(ask('compara marzo y abril en 2024').findings).toEqual([]);
  expect(ask('en que año la tasa fue mas alta y cual fue la causa').findings).toEqual([]);
  expect(ask('compara marzo y abril del paciente con DNI').findings).toEqual([]);
  data.ignored_filters = ['Distrito'];
  expect(ask('compara marzo y abril').findings).toEqual([]);
});

test('rates respect year selections and never replace missing, tied or incompatible data with a death count', () => {
  const view: View = { widgets: [], results: {}, filters: {} };
  add(view, 'tasas-1', 'Tasa de mortalidad infantil (‰)', 0, 'AÑO');
  view.widgets[0].config.y_col = 'TASA DE MORTALIDAD INFANTIL';
  const data = view.results['tasas-1'].data!;
  data.labels = [2020, '2021', '2022.0', 2023];
  data.datasets[0].data = [10.1, 10.1, 9.2, null];
  const input: SectionRenderResponse = { snapshot_id: 'demo', widgets: view.results, filter_options: {},
    workspace: { _id: 'rate', name: 'Prueba', source_id: 'test', widgets: view.widgets, can_edit: false } };
  const deaths: View = { widgets: [], results: {}, filters: {}, infantReference: peakRate(input, {}) };
  add(deaths, 'inf-total', 'Total de defunciones infantiles', 320);
  const ask = () => respond('¿En qué año la tasa fue más alta y cuál fue la causa?', analyze(deaths), '');
  expect(ask().findings[0].text).toContain('10,1 ‰ en 2020, 2021');
  expect(ask().findings[1].text).toContain('un solo año');
  expect(ask().findings[1].text).not.toContain('320');
  const include = (values: string[]) => ({ mode: 'include' as const, values });
  expect(peakRate(input, { AÑO: include(['2022']) })).toEqual({ status: 'ready', years: ['2022'], rate: '9,2 ‰' });
  expect(peakRate(input, { AÑO: { mode: 'exclude', values: ['2020.0', '2021'] } })).toEqual(peakRate(input, { AÑO: include(['2022']) }));
  expect(peakRate(input, { AÑO: include(['2023']) }).status).toBe('unavailable');
  deaths.infantReference = peakRate(input, { Distrito: include(['Norte']) });
  expect(ask().findings).toEqual([]);
  expect(ask().intro).toContain('solo está publicada por año');
  data.ignored_filters = ['AÑO'];
  expect(peakRate(input, {}).status).toBe('unavailable');
});

test('protects sensitive dimension and filter labels even when aliases hide the field', () => {
  const view = referrals();
  view.aliases = { campo: 'Profesional', DNI: 'Código' };
  view.filters = {
    DNI: { mode: 'exclude', values: ['privado-1'] },
    campo: { mode: 'include', values: ['privado-2'] },
    'MÉDICO (filtro)': { mode: 'include', values: ['privado-3'] },
  };
  add(view, 'individual', 'Por persona', 1, 'campo');
  view.results.individual.data!.labels = ['privado-4'];
  const ctx = analyze(view);
  expect(ctx.omitted).toBe(1);
  expect(ctx.filters).toHaveLength(3);
  expect(JSON.stringify(ctx)).not.toContain('privado-');
});
