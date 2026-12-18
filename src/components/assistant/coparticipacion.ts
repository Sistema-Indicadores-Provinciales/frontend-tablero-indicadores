import type { ChartSeries } from '../../utils/chartHelpers';
import { buildFormatter } from '../../utils/charts/numberFormat';
import { analyze, interpret, respond, type Answer, type Series, type View } from './analysis';
import { normalize, privateField, sensitiveQuestion } from './privacy';

// The three chart inputs, after the page has applied the filters of each sheet.
export interface CfiView {
  pesos: ChartSeries[];
  usd: ChartSeries[];
  variations: ChartSeries[];
  variation: string;
  province: string;
  year: string;
  months: string[];
  library: 'ECharts' | 'Plotly';
}

export function analyzeCfi(view: CfiView) {
  const { province, year, months, variation, library } = view;
  const sources = [
    { id: 'cfi-pesos', title: 'Total por categoría y mes' },
    { id: 'cfi-usd', title: 'Total USD por categoría y mes' },
    { id: 'cfi-variacion', title: variation + ' por provincia y mes' },
  ];
  const decimal = buildFormatter({});
  const rate = buildFormatter({ numberFormat: 'percent-decimal' });
  const pesos = buildFormatter({ numberFormat: library === 'ECharts' ? 'integer' : 'decimal', numberSuffix: ' millones de pesos' });
  const formats = [
    pesos,
    buildFormatter({ numberSuffix: ' miles de USD' }),
    (n: number) => library === 'ECharts' ? rate(n) : rate(n) + ' (eje ' + decimal(n) + ')',
  ];
  const series: Series[] = [];
  for (const [i, group] of [view.pesos, view.usd, view.variations].entries()) {
    for (const { name, x, y } of group) {
      const points = x.flatMap((month, j) => {
        const value = y[j];
        return value == null || !Number.isFinite(value) ? [] : [{ label: String(month), value, text: formats[i](value) }];
      });
      if (!points.length) continue;
      const title = i === 2 ? variation + ' · ' + name : name + (i ? ' en USD' : ' en pesos') + ' · ' + province;
      series.push({ id: sources[i].id, title, seriesName: name, dimension: 'Mes', kind: 'series',
        percent: i === 2, points, incomplete: points.length !== x.length });
    }
  }
  return {
    kind: 'cfi' as const, sources, series, province, variation, pesosId: sources[0].id, usdId: sources[1].id,
    provinces: [...new Set([province, ...view.variations.map(s => s.name)])],
    omitted: sources.length - new Set(series.map(s => s.id)).size,
    fixedPeriods: [year, ...(months.length === 1 ? [normalize(months[0])] : [])],
    filters: ['Año · ' + year, 'Mes · ' + months.join(', '), 'Provincia · ' + province,
      'Categoría · ' + view.pesos.map(s => s.name).join(', '), variation],
  };
}

// The generator version uses two sheets. The currency charts never receive
// the variation selector, and the province comparison spans all provinces.
export function analyzeSavedCfi(view: View): ReturnType<typeof analyzeCfi> | undefined {
  if (view.widgets.length !== 3) return;
  const find = (metric: string, group: string) => view.widgets.find(({ config: c }) =>
    c.chart_type === 'bar' && c.x_col === 'MES' && c.aggregation === 'sum' && c.y_col === metric &&
    c.group_col === group && !c.y_cols?.length && !privateField(metric, view.aliases));
  const pesos = find('TOTAL', 'CATEGORIA');
  const usd = find('TOTAL USD', 'CATEGORIA');
  const rate = find('VARIACION', 'PROVINCIA');
  if (!pesos || !usd || !rate || rate.config.number_formats?.VARIACION?.style !== 'percentage') return;
  const single = (key: string) => {
    const filter = view.filters[key];
    if (filter?.mode === 'include' && filter.values.length === 1 && !privateField(key, view.aliases)) return filter.values[0];
  };
  const province = single('PROVINCIA1');
  const variation = single('TIPO VARIACION');
  if (!province || !variation || sensitiveQuestion(province) || sensitiveQuestion(variation)) return;
  const results = { ...view.results };
  for (const { id } of view.widgets) {
    const data = results[id]?.data;
    if (!data?.ignored_filters?.length) continue;
    const independent = id === rate.id ? ['PROVINCIA1', 'CATEGORIA'] : ['TIPO VARIACION'];
    const ignored_filters = data.ignored_filters.filter(key => !independent.includes(key));
    results[id] = { ...results[id], data: { ...data, ignored_filters } };
  }
  const result = analyze({ ...view, results });
  const provinces = new Set([province]);
  for (const s of result.series) {
    if (!s.seriesName || s.percent !== (s.id === rate.id)) return;
    if (s.id === rate.id) provinces.add(s.seriesName);
  }
  return { ...result, kind: 'cfi', province, variation, provinces: [...provinces], pesosId: pesos.id, usdId: usd.id,
    sources: view.widgets.map(({ id, title }) => ({ id, title })) };
}

const clarify = (intro: string): Answer => ({ intro, findings: [] });

export function respondCfi(question: string, ctx: ReturnType<typeof analyzeCfi>, selected: string, intent = interpret(question)): Answer {
  const q = normalize(question);
  if (sensitiveQuestion(question) || !ctx.series.length)
    return respond(question, ctx, selected, intent);
  const focus = selected ? ctx.series[Number(selected)] : undefined;
  const requestedRate = q.match(/\b(interanual|intermensual|acumulada)\b/)?.[1];
  const pesos = /\b(pesos?|ars)\b/.test(q);
  const usd = /\b(usd|dolar|dolares)\b/.test(q);
  const transfers = /\btransferencias?\b/.test(q);
  const cfi = /\bcfi\b/.test(q);
  const rate = !!requestedRate || /\bvariacion\b/.test(q) && !pesos && !usd && !transfers;
  const provinces = ctx.provinces.filter(p => (' ' + q + ' ').includes(' ' + normalize(p) + ' '));
  if (requestedRate && !normalize(ctx.variation).includes(requestedRate))
    return clarify('Elegí ese tipo de variación en los filtros de la sección.');
  const pair = rate && intent === 'comparar' && provinces.length === 2 && /\b(compara\w*|versus|vs|frente a|contra|diferencia)\b/.test(q);
  if (usd && pesos || transfers && cfi || rate && (pesos || usd || transfers) || provinces.length > 1 && !pair)
    return clarify('Consultá una moneda y categoría por vez. Para comparar dos provincias, indicá la variación y el mes.');
  // Here “variación” names an existing metric, not a request to calculate a change.
  if (rate && intent === 'comparar') {
    const other = interpret(q.replace(/\bvariacion\b/g, ''));
    intent = other === 'desconocido' ? 'valor' : other;
  }
  if (intent === 'desconocido' && (cfi || transfers || rate)) intent = 'valor';
  const selection = ctx.series.filter(s => {
    if (focus && s !== focus) return false;
    if (rate && !s.percent || (pesos || usd || transfers || cfi && !rate && !focus) && s.percent) return false;
    if (pesos && s.id !== ctx.pesosId || usd && s.id !== ctx.usdId) return false;
    if (provinces.length && !provinces.includes(s.percent ? s.seriesName! : ctx.province)) return false;
    return s.percent || !(cfi || transfers) || normalize(s.seriesName!) === (cfi ? 'cfi' : 'transferencias totales');
  });
  if (!selection.length) return clarify('Ese cruce no está visible. Revisá la provincia, la categoría y la serie elegida.');
  if (intent === 'resumen') return respond(question, { ...ctx, series: selection }, '', intent);
  if (pair || rate && /\bprovincias?\b/.test(q) && (intent === 'maximo' || intent === 'minimo')) {
    if (focus || !pair && provinces.length) return clarify('Elegí «Toda la sección» para comparar provincias.');
    const labels = [...new Set(selection.flatMap(s => s.points.map(p => p.label)))];
    const mentioned = labels.filter(label => (' ' + q + ' ').includes(' ' + normalize(label) + ' '));
    const month = mentioned.length === 1 ? mentioned[0] : labels.length === 1 ? labels[0] : undefined;
    if (!month) return clarify('Indicá un único mes visible para comparar la variación entre provincias.');
    const points = selection.flatMap(s => s.points.filter(p => p.label === month).map(p => ({ ...p, label: s.seriesName! })));
    if (pair && points.length !== 2) return clarify('Falta la variación de una de esas provincias en el mes indicado.');
    const byProvince = { ...selection[0], dimension: 'Provincia', seriesName: month, points, incomplete: points.length !== selection.length };
    return respond(question, { ...ctx, series: [byProvince], fixedPeriods: [...ctx.fixedPeriods, normalize(month)] }, '0', intent);
  }
  if (selection.length > 1)
    return clarify('Elegí una serie en «Consultar». Para importes, indicá categoría y moneda. Para variaciones, indicá la provincia.');
  return respond(question, { ...ctx, series: selection }, '0', intent);
}
