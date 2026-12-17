import { expect, test } from '@playwright/test';
import type { ChartConfig, ChartData } from '../../src/types/Generator';
import { analyze, interpret, respond, type View } from '../../src/components/assistant/analysis';

function makeView(config: Partial<ChartConfig>, data: Partial<ChartData>, id = 'test', title = 'Resultado'): View {
  return {
    filters: {}, widgets: [{ id, title, width: 6, library: 'ECharts', config: {
      sheet: 'Prueba', header_row: 1, decimal: ',', types: {}, date_bucket: '', filters: {},
      chart_type: 'table', table_mode: 'summary', x_col: 'Localidad', group_col: '', y_col: 'Cantidad',
      aggregation: 'sum', ...config,
    } }],
    results: { [id]: { data: { filtered_rows: 10, labels: [], datasets: [], warnings: [], ...data } } },
  };
}

test('summary tables cover every page and keep measures, ties and units separate', () => {
  const records = Array.from({ length: 102 }, (_, i) => ({
    Localidad: 'Zona ' + i, Cantidad: Math.min(i, 100), Tasa: i === 0 ? null : 0.12,
  }));
  const view = makeView({ y_cols: ['Tasa'], number_formats: { Tasa: { style: 'percentage', digits: 1, group_digits: false } } },
    { records, columns: ['Localidad', 'Cantidad', 'Tasa'] });
  const ctx = analyze(view);
  expect(ctx.series).toHaveLength(2);
  expect(ctx.omitted).toBe(0);
  expect(respond('Máximo', ctx, '0').findings[0].text).toContain('Zona 100, Zona 101 (100)');
  expect(respond('Mínimo', ctx, '1').findings[0].text).toContain('12,0 %');
  expect(respond('Resumí el gráfico', ctx, '1').findings[0].text).toContain('faltantes');
  expect(respond('Compará Zona 101 y Zona 1', ctx, '0').findings[0].text).toContain('Zona 101 (100) → Zona 1 (1)');
});

test('map detail retains unlocated groups and never reads coordinates or individual markers', () => {
  const view = makeView({ chart_type: 'map', map_lookup: { column: 'Localidad', locations: {} } }, {
    columns: ['Localidad', 'Cantidad'], records: [{ Localidad: 'Norte', Cantidad: 7 }, { Localidad: 'Otros', Cantidad: 9 }],
    map_unlocated: [{ Localidad: 'Otros' }], map_points: [{ id: 'x', label: 'privado', lat: -26, lng: -58, value: 999 }],
  });
  const ctx = analyze(view);
  expect(JSON.stringify(ctx)).not.toMatch(/privado|999|"lat"|"lng"/);
  const max = respond('¿Qué localidad tiene más?', ctx, '').findings[0].text;
  expect(max).toContain('Otros (9)');
  expect(max).toContain('sin ubicación');
  expect(respond('¿Cuántos en Norte?', ctx, '').findings[0].text).toContain('Norte · 7');
  view.widgets[0].config.map_lookup = null;
  expect(analyze(view).series).toEqual([]);
});

test('grouped lookups distinguish origin and destination, avoiding ambiguous sums', () => {
  const view = makeView({ x_col: 'Localidad origen', group_col: 'Localidad destino', aggregation: 'count' }, {
    columns: ['Localidad origen', 'Localidad destino', 'Registros'],
    records: [['Norte', 'Sur', 3], ['Sur', 'Norte', 8]].map(([a,b,n]) => ({
      'Localidad origen': a, 'Localidad destino': b, Registros: n,
    })),
  });
  const ctx = analyze(view);
  expect(respond('Máximo', ctx, '0').findings[0].text).toContain('Sur · Norte (8)');
  expect(respond('Cantidad Norte Sur', ctx, '0').findings[0].text).toContain('Norte · Sur · 3');
  expect(respond('¿Cuántos en Norte?', ctx, '0').findings).toEqual([]);
});

test('the district and category must exist together before answering a staff question', () => {
  const view = makeView({ x_col: 'Categoría', aggregation: 'count', table_dimensions: ['Distrito','Categoría'] },
    { columns: ['Distrito','CATEGORIA','Registros'], records: [
      { Distrito: 'Distrito IX', CATEGORIA: 'Médico', Registros: 4 },
      { Distrito: 'Distrito VI', CATEGORIA: 'Residentes', Registros: 8 },
    ] }, 'personal-categorias','Personal por categoría y distrito');
  const counter = makeView({ chart_type: 'indicator' }, { datasets: [{ label: 'Total', data: [90] }] }, 'personal-total', 'Planta total');
  view.widgets.push(...counter.widgets);
  Object.assign(view.results, counter.results);
  const ctx = analyze(view);
  expect(respond('¿Cuántos médicos hay en el distrito IX?', ctx, '').findings[0].text).toContain('Distrito IX · Médico · 4');
  for (const q of ['¿Cuántos residentes hay en el distrito IX?', '¿Cuántos médicos hay en el distrito VI?', '¿Cuántos médicos hay en el distrito IX del Hospital Sur?'])
    expect(respond(q, ctx, '').findings).toEqual([]);
});

test('private columns, ungrouped rows, filtered-out and mismatched records cannot enter the assistant', () => {
  const data = { columns: ['Localidad','Cantidad'], records: [{ Localidad: 'privado', Cantidad: 9 }] };
  const view = makeView({}, data);
  view.aliases = { Localidad: 'Nombre del paciente' };
  expect(analyze(view).series).toHaveLength(0);
  for (const v of [makeView({ table_mode: 'rows' }, data), makeView({ x_col: 'DNI' }, data),
    makeView({}, { ...data, ignored_filters: ['Mes'] }), makeView({}, { ...data, filtered_rows: 0 }),
    makeView({}, { ...data, records: [{ Localidad: 'privado@example.test', Cantidad: 9 }] })]) {
    expect(analyze(v).series).toHaveLength(0);
    expect(JSON.stringify(analyze(v))).not.toContain('privado');
  }
});

test('published rates retain the exact percentage and other free text is not exposed', () => {
  const config = { chart_type: 'indicator' as const, indicator_text_column: 'POSITIVIDAD' };
  const view = makeView(config, { indicator_text: '1,20%' }, 'covid-positividad', 'Positividad hasta la fecha');
  expect(respond('¿Qué porcentaje?', analyze(view), '0').findings[0].text).toBe('1,20%');
  expect(analyze(makeView(config, { indicator_text: 'dato libre' })).series).toHaveLength(0);
  const areas = { ...config, indicator_text_column: 'BARRIOS TRABAJADOS DETALLE' };
  const ctx = analyze(makeView(areas, { indicator_text: 'Norte y Sur' }, 'dengue-barrios-detalle'));
  expect(respond('Resumen', ctx, '').findings[0].text).toBe('Norte y Sur');
  expect(analyze(makeView(areas, { indicator_text: 'DNI 12345678' }, 'dengue-barrios-detalle')).series).toHaveLength(0);
});

test('explains missing selections and conflicting filters without fabricating a zero', () => {
  const view = makeView({ chart_type: 'indicator', indicator_single_value_columns: ['Dosis','Vacuna'] },
    { datasets: [{ label: 'Cobertura', data: [null] }] }, 'vac-cal-cobertura', 'Cobertura');
  expect(respond('Resumen', analyze(view), '').findings[0].text).toContain('Dosis y Vacuna');
  expect(interpret('¿Por qué no aparece la cobertura?')).toBe('valor');
  expect(respond('¿Por qué no aparece la cobertura?', analyze(view), '').findings[0].text).toContain('Dosis y Vacuna');
  view.filters.Vacuna = { mode: 'include', values: ['A'] };
  expect(respond('¿Cuál es la cobertura?', analyze(view), '').findings[0].text).toContain('en Dosis para');
  view.filters.Dosis = { mode: 'include', values: ['1'] };
  view.results['vac-cal-cobertura'].data!.datasets[0].data[0] = 24;
  expect(respond('Resumen', analyze(view), '').findings[0].text).toBe('24');
  const other = makeView({ chart_type: 'indicator', filter_rules: [{ column:'Organismo', operator:'equal', value:'MDH', values:[] }] },
    { filtered_rows: 0 }, 'vencidos-mdh','MDH');
  other.filters.Organismo = { mode: 'include', values: ['IASEP'] };
  expect(respond('Resumen', analyze(other), '').findings[0].text).toContain('requiere «MDH»');
  expect(respond('Resumen', analyze(other), '').findings[0].text).not.toContain('0');
});

test('distinguishes cumulative and daily positivity without guessing the period', () => {
  const config = { chart_type: 'indicator' as const, indicator_text_column: 'POSITIVIDAD' };
  const view = makeView(config, { indicator_text: '1,20%' }, 'covid-positividad', 'Positividad hasta la fecha');
  const daily = makeView(config, { indicator_text: '0,80%' }, 'covid-positividad-dia', 'Positividad en las últimas 24 horas');
  view.widgets.push(...daily.widgets);
  Object.assign(view.results, daily.results);
  const ctx = analyze(view);
  const read = (q: string) => respond(q, ctx, '').findings.map(f => f.text);
  expect(read('¿Cuál es la positividad?')).toEqual(['1,20%', '0,80%']);
  expect(read('¿Cuál fue la positividad de las últimas 24 horas?')).toEqual(['0,80%']);
  expect(read('Positividad acumulada')).toEqual(['1,20%']);
  expect(read('Positividad en enero')).toEqual([]);
  expect(respond('Positividad diaria', ctx, '0').findings).toEqual([]);
});

test('professional pie answers with grouped figures only and withholds incomplete totals', () => {
  const view = makeView({ chart_type: 'pie', x_col: 'Profesional', y_col: 'Atenciones' },
    { labels: ['Nombre privado', 'Segundo privado', 'Otros'], datasets: [{label:'Atenciones', data:[7,5,9]}] },
    'pdet-profesionales', 'Atenciones por profesional');
  const ctx = analyze(view);
  expect(JSON.stringify(ctx)).not.toContain('privado');
  const result = respond('Resumen', ctx, '').findings[0].text;
  expect(result).toContain('suman 21 atenciones');
  expect(result).toContain('«Otros» reúne 9');
  expect(respond('Dame los nombres de los profesionales', ctx, '').findings).toEqual([]);
  view.results['pdet-profesionales'].data!.datasets[0].data[0] = null;
  expect(analyze(view).series).toHaveLength(0);
});
