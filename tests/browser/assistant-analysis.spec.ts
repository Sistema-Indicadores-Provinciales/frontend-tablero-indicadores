import { expect, test } from '@playwright/test';
import { analyze, respond, type View } from '../../src/components/assistant/analysis';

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
