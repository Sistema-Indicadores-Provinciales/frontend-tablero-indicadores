import type { ColumnAliases, SectionFilters, SectionWidgetRender, Widget } from 'types/Generator';
import { chartNumberText, indicatorText, seriesNumberText } from 'utils/chartNumbers';
import { columnLabel } from 'utils/generatorConfig';

export interface View {
  widgets: Widget[];
  results: Record<string, SectionWidgetRender>;
  filters: SectionFilters;
  aliases?: ColumnAliases;
}
type Point = { label: string; value: number; text: string };
type Series = {
  id: string; title: string; dimension: string; points: Point[]; kind: 'counter' | 'pie' | 'series'; seriesName?: string;
  incomplete: boolean; percent: boolean;
};
export type Finding = { text: string; sources: string[] };
export type Answer = { intro: string; findings: Finding[] };
export const intents = ['resumen', 'maximo', 'minimo', 'comparar', 'porcentaje', 'valor', 'desconocido'] as const;
export type Intent = typeof intents[number];

const number = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9%]+/g, ' ').trim();
const contains = (q: string, phrase: string) => !!phrase && (' ' + q + ' ').includes(' ' + phrase + ' ');
const answer = (intro: string, findings: Finding[] = []): Answer => ({ intro, findings });
const finding = (s: Series, text: string): Finding => ({ text: s.seriesName ? s.seriesName + ' · ' + text : text, sources: [s.id] });
const months = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');

// Only displayed aggregates. Never pass the workspace, rows, map points or credentials to a model.
function extract(widget: Widget, view: View): Series[] {
  const { config, id, title } = widget;
  const result = view.results[id];
  const data = result?.data;
  const kind = config.chart_type;
  if (!data || result.error || data.ignored_filters?.length || !data.filtered_rows && !(kind === 'indicator' && config.indicator_empty === 'zero')) return [];
  if (kind === 'indicator') {
    const value = data.datasets[0]?.data[0] ?? (config.indicator_empty === 'zero' ? 0 : null);
    if (config.indicator_text_column || value == null || !Number.isFinite(value)) return [];
    const text = indicatorText(value, config);
    return [{ id, title, kind: 'counter', dimension: '', points: [{ label: title, value, text }], percent: text.includes('%'), incomplete: false }];
  }
  if (!['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'stacked'].includes(kind)) return [];
  // Avoid repeating potentially identifying labels, even in a local summary.
  const dimensions = [config.x_col, config.group_col].map(col => col + ' ' + columnLabel(col, view.aliases));
  if (dimensions.some(col => /\b(dni|cuil|correo|email|paciente|profesional|medico|apellido|telefono|documento|legajo)\b/.test(normalize(col)))) return [];
  const pie = kind === 'pie' || kind === 'donut';
  const secondary = config.bar_label_mode === 'second_metric' && config.y_cols?.[0];
  const series = pie ? data.datasets.slice(0, 1) : data.datasets.filter(d => !secondary || d.metric !== secondary);
  return series.flatMap((d): Series[] => {
    const format = config.number_formats?.[d.metric || config.y_col];
    const percent = format ? format.style !== 'decimal' : ['percent', 'percent_points'].includes(config.value_format || '');
    const points = data.labels.flatMap((label, i) => {
      const value = d.data[i];
      if (value == null || !Number.isFinite(value)) return [];
      const text = chartNumberText(value, format) ?? (percent ? number(value * (config.value_format === 'percent' ? 100 : 1)) + ' %' : number(value));
      return [{ value, text, label: chartNumberText(label, config.number_formats?.[config.x_col]) ?? String(label ?? 'Sin dato') }];
    });
    if (!points.length) return [];
    const metric = columnLabel(d.metric || d.label, view.aliases);
    const name = d.group == null ? metric : metric + ' · ' + seriesNumberText(d.group, config.number_formats?.[config.group_col]);
    return [{ id, title: series.length > 1 ? title + ' · ' + name : title, seriesName: series.length > 1 ? name : undefined, kind: pie ? 'pie' : 'series',
      dimension: columnLabel(config.x_col, view.aliases), points, percent, incomplete: points.length !== data.labels.length }];
  });
}

export function analyze(view: View) {
  const series = view.widgets.flatMap(widget => extract(widget, view));
  const omitted = view.widgets.length - new Set(series.map(s => s.id)).size;
  const filters = Object.entries(view.filters).map(([name, selection]) =>
    columnLabel(name, view.aliases) + (selection.mode === 'exclude' ? ' excepto ' : ' · ') + selection.values.join(', '));
  const fixedPeriods = Object.entries(view.filters).flatMap(([key, selection]) =>
    /^(ano|mes)$/.test(normalize(columnLabel(key, view.aliases))) && selection.mode === 'include' && selection.values.length === 1
      ? [normalize(selection.values[0])] : []);
  return { series, omitted, filters, fixedPeriods };
}

export function interpret(q: string): Intent {
  const text = normalize(q);
  if (/\b(resum\w*|informe|sintesis|panorama|resena|destacados|principales indicadores|que se destaca|como estamos)\b/.test(text)) return 'resumen';
  if (/\b(compara\w*|diferencia\w*|versus|vs|frente a|contra|cambio|aumento|disminuyo|evolucion\w*|variacion|crecio|tendencia)\b/.test(text)) return 'comparar';
  if (/[%]|\b(porcentaje\w*|proporcion|participacion|representa\w*|por ciento|parte del total|pesa en el total)\b/.test(text)) return 'porcentaje';
  if (/\b(maxim[oa]s?|mayor\w*|mas|alto|alta|pico|lider\w*|superior)\b/.test(text)) return 'maximo';
  if (/\b(minim[oa]s?|menor\w*|menos|bajo|baja|inferior)\b/.test(text)) return 'minimo';
  if (/\b(total\w*|cuant\w*|valor\w*|cantidad\w*|cifra\w*|numero|dato)\b/.test(text)) return 'valor';
  return 'desconocido';
}

function extremeText(s: Series, maximum: boolean) {
  const value = s.points.reduce((a, b) => maximum ? Math.max(a, b.value) : Math.min(a, b.value), s.points[0].value);
  const ties = s.points.filter(p => p.value === value);
  const labels = ties.slice(0, 3).map(p => p.label).join(', ') + (ties.length > 3 ? ' y ' + (ties.length - 3) + ' más' : '');
  return (maximum ? 'Máximo' : 'Mínimo') + ' en ' + labels + ' (' + ties[0].text + ').';
}

const missingNote = (s: Series) => s.incomplete ? ' Se omitieron valores faltantes.' : '';

function compare(s: Series, a: Point, b: Point) {
  const diff = b.value - a.value;
  const delta = !s.percent && a.value > 0 && Number.isFinite(diff / a.value * 100)
    ? ' Variación relativa de ' + (diff > 0 ? '+' : '') + number(diff / a.value * 100) + ' %.' : '';
  return finding(s, a.label + ' (' + a.text + ') → ' + b.label + ' (' + b.text + ').' + delta);
}

// Named breakdowns only. Never infer a denominator by adding unrelated indicators.
const breakdowns: Record<string, string[]> = {
  'pdet-total': ['pdet-iasep', 'pdet-otras', 'pdet-sin', 'pdet-noespecificada'],
  'extra-total': ['extra-con-os', 'extra-sin-os'],
  'extra-con-os': ['extra-iasep', 'extra-otras-os'],
  'extra-sin-os': ['extra-mdh', 'extra-cf'],
  'prest-total': ['prest-con', 'prest-sin'],
};
function share(s: Series, all: Series[], match: Point[]) {
  const missing = answer('No hay un total comparable para calcular ese porcentaje con los datos visibles.');
  if (s.kind === 'counter') {
    if (s.percent) return answer('Porcentaje del indicador', [finding(s, s.points[0].text)]);
    const group = Object.entries(breakdowns).find(([, ids]) => ids.includes(s.id));
    if (!group) return missing;
    const total = all.find(t => t.id === group[0] && t.kind === 'counter' && !t.percent);
    const parts = all.filter(t => group[1].includes(t.id) && t.kind === 'counter' && !t.percent && t.points[0].value >= 0);
    if (!total || parts.length !== group[1].length || total.points[0].value <= 0 ||
        parts.reduce((sum, t) => sum + t.points[0].value, 0) !== total.points[0].value) return missing;
    const base = total.points[0];
    const p = s.points[0];
    return answer('Participación en «' + total.title + '»', [{
      text: s.title + ' representa el ' + number(p.value / base.value * 100) + ' % (' + p.text + ' de ' + base.text + ').',
      sources: [s.id, total.id],
    }]);
  }
  if (s.kind !== 'pie' || s.incomplete || s.points.some(p => p.value < 0)) return missing;
  const sum = s.points.reduce((acc, p) => acc + p.value, 0);
  if (!Number.isFinite(sum) || sum <= 0) return missing;
  if (!match.length) return answer('Escribí el nombre de una categoría de la torta para calcular su participación.');
  return answer('Porcentaje de las porciones visibles', match.map(p => finding(s, p.label + ' representa el ' + number(p.value / sum * 100) + ' %.')));
}

const stop = new Set('de en con sin por la el las los un una al del se y que para'.split(' '));
function score(q: string, s: Series) {
  const name = normalize(s.title);
  const words = new Set((name + ' ' + normalize(s.dimension)).split(' '));
  const exact = contains(q, name) ? 20 + name.length : 0;
  const labels = s.kind !== 'counter' && s.points.some(p => contains(q, normalize(p.label))) ? 5 : 0;
  return exact + labels + q.split(' ').filter(w => !stop.has(w) && words.has(w)).length;
}

function summary(series: Series[]) {
  const findings = series.map(s => {
    if (s.kind === 'counter') return finding(s, s.points[0].text);
    if (s.points.length === 1) return finding(s, s.points[0].label + ' · ' + s.points[0].text + ' (única categoría con datos).');
    if (s.points.every(p => p.value === s.points[0].value)) return finding(s, 'Todas las categorías con datos registran ' + s.points[0].text + '.');
    return finding(s, extremeText(s, true) + ' ' + extremeText(s, false) + missingNote(s));
  });
  return answer('Resumen de los resultados visibles', findings);
}

export function respond(question: string, context: ReturnType<typeof analyze>, selected: string, intent = interpret(question)): Answer {
  const q = normalize(question);
  const all = context.series;
  const scope = selected ? all.filter((_, index) => String(index) === selected) : all;
  if (!scope.length) return answer('No hay resultados numéricos compatibles con los filtros actuales.');
  if (/\b(por que|causa de que|motivo de que|predecir|pronostico|prediccion|futuro|proximo|anterior|ayer|hoy|manana)\b/.test(q))
    return answer('Solo puedo describir los valores visibles. Para comparar períodos, indicá dos etiquetas que aparezcan en el mismo gráfico.');
  const periods = q.split(' ').filter(w => (months.includes(w) || /^(19|20)\d\d$/.test(w)) && !context.fixedPeriods.includes(w));
  const matchesPeriod = (s: Series, period: string) => s.points.some(p => contains(normalize(p.label), period));
  if (periods.some(period => !scope.some(s => matchesPeriod(s, period))))
    return answer('Ese período no está entre las categorías visibles. Ajustá los filtros de la sección y volvé a consultar.');
  if (intent === 'resumen' && !periods.length) return summary(scope);
  if (periods.length && intent !== 'comparar' && intent !== 'valor')
    return answer('Para limitar el análisis a ese período, aplicá el filtro de la sección.');
  const mentionedCounter = all.find(s => s.kind === 'counter' && contains(q, normalize(s.title)));
  if (mentionedCounter && periods.length && !selected && !contains(normalize(mentionedCounter.title), 'total'))
    return answer('Ese contador no tiene un desglose por categoría en esta vista. Aplicá los filtros correspondientes.');
  const ranking = intent === 'maximo' || intent === 'minimo';
  const candidates = scope.filter(s => (!(ranking || intent === 'comparar') || s.kind !== 'counter') &&
    periods.every(period => matchesPeriod(s, period)));
  const asksCount = intent === 'valor' && /\b(cuantos|cuantas|cantidad)\b/.test(q);
  const totalCandidate = (s: Series) => asksCount && s.kind === 'counter' && contains(normalize(s.title), 'total') && score(q, s) > 0;
  const ranked = candidates.map(s => ({ s, score: score(q, s) + Number(totalCandidate(s)) })).sort((a, b) => b.score - a.score);
  if (!ranked.length) return answer('Elegí un gráfico con categorías y valores para esa consulta.');
  if (ranked[1]?.score === ranked[0].score || (!selected && !ranked[0].score && scope.length > 1))
    return answer('Para precisar la respuesta, elegí un gráfico en «Consultar» y volvé a preguntar.');
  const s = ranked[0].s;
  const matched = s.points.filter(p => contains(q, normalize(p.label)));
  if (mentionedCounter && ranking && !contains(normalize(s.title), normalize(mentionedCounter.title)))
    return answer('No puedo cruzar ese contador con este gráfico. Aplicá primero el filtro de la sección.');
  if (ranking) return answer('Entre las categorías visibles', [finding(s, extremeText(s, intent === 'maximo') + missingNote(s))]);
  if (intent === 'porcentaje') return share(s, all, matched);
  if (intent === 'comparar') {
    if (matched.length !== 2 || normalize(matched[0].label) === normalize(matched[1].label))
      return answer('Indicá dos categorías de la misma serie, por ejemplo «Compará enero y marzo».');
    const [a, b] = matched.sort((x, y) => (' ' + q + ' ').indexOf(' ' + normalize(x.label) + ' ') - (' ' + q + ' ').indexOf(' ' + normalize(y.label) + ' '));
    return answer('Comparación en el orden consultado', [compare(s, a, b)]);
  }
  if (intent === 'valor' || matched.length && q === normalize(matched[0].label)) {
    if (s.kind === 'counter' && (selected || totalCandidate(s) || contains(q, normalize(s.title)) || contains(q, 'total') && contains(normalize(s.title), 'total')))
      return answer('Valor del indicador', [finding(s, s.points[0].text)]);
    if (matched.length && matched.length <= 5) return answer('Valores visibles', matched.map(p => finding(s, p.label + ' · ' + p.text)));
  }
  return answer('No pude identificar un valor concreto. Probá con «Resumí la sección» o elegí un gráfico y preguntá por su máximo o mínimo.');
}
