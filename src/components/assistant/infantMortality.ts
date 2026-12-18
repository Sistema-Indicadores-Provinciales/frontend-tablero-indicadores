import type { SectionFilters, SectionRenderResponse } from 'types/Generator';
import type { Answer, Intent, Series } from './analysis';
import { groupedResults } from './aggregateViews';
import { normalize } from './privacy';

export function yearLabel(label: string) {
  return /^((?:19|20)\d{2})(?:[.,]0+)?$/.exec(String(label).trim())?.[1];
}

export type InfantReference = { status: 'loading' | 'incompatible' | 'unavailable' } | {
  status: 'ready'; years: string[]; rate: string; causes?: string;
};

export function peakRate(data: SectionRenderResponse, filters: SectionFilters): InfantReference {
  const config = data.workspace.widgets.find(w => w.id === 'tasas-1')?.config;
  const item = data.widgets['tasas-1'];
  const chart = item?.data;
  if (!config || normalize(config.y_col) !== 'tasa de mortalidad infantil' || normalize(config.x_col) !== 'ano' ||
      item?.error || !chart?.filtered_rows || chart.ignored_filters?.length || chart.datasets.length !== 1)
    return { status: 'unavailable' };
  if (Object.keys(filters).some(k => normalize(k) !== 'ano')) return { status: 'incompatible' };
  const filter = Object.values(filters)[0];
  const picked = filter?.values.map(yearLabel);
  const rates = chart.labels.flatMap((label, index) => {
    const year = yearLabel(String(label));
    const value = chart.datasets[0].data[index];
    if (!year || value == null || !Number.isFinite(value) || value < 0 ||
      (filter && picked.includes(year) !== (filter.mode === 'include'))) return [];
    return [{ year, value }];
  });
  if (!rates.length || new Set(rates.map(r => r.year)).size !== rates.length) return { status: 'unavailable' };
  const peak = Math.max(...rates.map(r => r.value));
  const years = rates.filter(r => r.value === peak).map(r => r.year);
  return { status: 'ready', years, rate: peak.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + ' ‰' };
}

export function leadingCauses(data: SectionRenderResponse) {
  const widget = data.workspace.widgets.find(w => w.id === 'inf-causas');
  const item = data.widgets['inf-causas'];
  const table = item?.data;
  if (!widget || widget.config.chart_type !== 'table' || normalize(widget.config.x_col) !== 'causas de defuncion infantil' ||
      widget.config.aggregation !== 'sum' || normalize(widget.config.y_col) !== 'valor' ||
      item?.error || !table?.filtered_rows || table.ignored_filters?.length) return;
  const [series] = groupedResults(widget, table, data.workspace.column_aliases);
  if (!series || series.incomplete || series.points.some(p => !Number.isSafeInteger(p.value) || p.value < 0)) return;
  const peak = Math.max(...series.points.map(p => p.value));
  if (!peak) return;
  const top = series.points.filter(p => p.value === peak);
  return (top.length === 1 ? 'Causa registrada más frecuente' : 'Causas empatadas en primer lugar') +
    ' · ' + top.slice(0, 3).map(p => p.label).join(', ') + (top.length > 3 ? ' y ' + (top.length - 3) + ' más' : '') +
    ' (' + top[0].text + (top.length > 1 ? ' cada una' : '') + ').';
}

export function infantAnswer(q: string, intent: Intent, scope: Series[], reference: InfantReference | undefined,
  selected: boolean): Answer | undefined {
  if (!scope.some(s => ['inf-meses', 'inf-causas', 'inf-total', 'inf-distritos', 'inf-periodos'].includes(s.id)) ||
      !/\btasas?\b/.test(q)) return;
  const notice = (intro: string): Answer => ({ intro, findings: [] });
  if (selected) return notice('Este gráfico muestra cantidades. Elegí «Toda la sección» para consultar la tasa de mortalidad infantil.');
  if (reference?.status === 'incompatible')
    return notice('La tasa solo está publicada por año. Para consultarla, dejá únicamente el filtro de año o limpiá los filtros.');
  if (intent !== 'maximo' || /\b(?:mes|distrito|area|periodo|(?:19|20)\d\d|general|materna|natalidad)\b/.test(q))
    return notice('La tasa de mortalidad infantil está en «Principales indicadores sanitarios». Acá podés preguntar por el año de mayor tasa y la causa más frecuente.');
  if (reference?.status === 'loading') return { ...notice('Consultando los indicadores anuales de la sección…'), pending: true };
  if (reference?.status !== 'ready')
    return notice('No tengo la tasa anual para esta selección. Revisá «Principales indicadores sanitarios». Las cantidades de defunciones no equivalen a una tasa.');
  const { years, rate, causes } = reference;
  const findings: Answer['findings'] = [{ text: 'Según «Principales indicadores sanitarios», la mayor tasa de los años con datos fue de ' +
    rate + ' en ' + years.join(', ') + '.', sources: [] }];
  if (/\b(causas?|motivos?)\b/.test(q)) findings.push({
    text: causes && years.length === 1 ? years[0] + ' · ' + causes + ' Esa frecuencia por sí sola no explica por qué la tasa fue más alta.'
      : 'Para revisar las causas, filtrá un solo año en «Mortalidad infantil». La tabla de todos los años no identifica la causa de ese año.',
    sources: [],
  });
  return { intro: 'Mortalidad infantil por año', findings };
}
