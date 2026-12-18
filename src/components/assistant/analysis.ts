import type { ColumnAliases, SectionFilters, SectionWidgetRender, Widget } from 'types/Generator';
import { chartNumberText, indicatorText, seriesNumberText } from '../../utils/chartNumbers';
import { columnLabel } from '../../utils/generatorConfig';
import { groupedResults, indicatorNote, professionalSummary } from './aggregateViews';
import { normalize, privateField, sensitiveQuestion } from './privacy';
import { infantAnswer, type InfantReference, yearLabel } from './infantMortality';
export { sensitiveQuestion } from './privacy';

export interface View {
  widgets: Widget[];
  results: Record<string, SectionWidgetRender>;
  filters: SectionFilters;
  aliases?: ColumnAliases;
  infantReference?: InfantReference;
}
export type Point = { label: string; value: number; text: string; parts?: string[] };
export type Series = {
  id: string; title: string; dimension: string; points: Point[]; kind: 'counter' | 'pie' | 'series' | 'detail' | 'note'; seriesName?: string;
  description?: string; year?: string;
  incomplete: boolean; percent: boolean;
};
export type Finding = { text: string; sources: string[] };
export type Answer = { intro: string; findings: Finding[]; highlights?: number[]; pending?: boolean };
export const intents = ['resumen', 'maximo', 'minimo', 'comparar', 'porcentaje', 'valor', 'desconocido'] as const;
export type Intent = typeof intents[number];

const number = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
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
  if (!data || result.error || data.ignored_filters?.length) return [];
  if (kind === 'indicator') {
    if (!data.filtered_rows && config.indicator_empty !== 'zero') return indicatorNote(widget, data, view);
    const value = data.datasets[0]?.data[0] ?? (config.indicator_empty === 'zero' ? 0 : null);
    if (config.indicator_text_column || value == null || !Number.isFinite(value)) return indicatorNote(widget, data, view);
    const text = indicatorText(value, config);
    return [{ id, title, kind: 'counter', dimension: '', points: [{ label: title, value, text }], percent: text.includes('%'), incomplete: false }];
  }
  if (!data.filtered_rows) return [];
  if (kind === 'table' || kind === 'map') return groupedResults(widget, data, view.aliases);
  if (id === 'pdet-profesionales') return professionalSummary(widget, data);
  if (!['bar', 'horizontal', 'line', 'area', 'pie', 'donut', 'stacked', 'heatmap'].includes(kind)) return [];
  // Avoid repeating potentially identifying labels, even in a local summary.
  if ([config.x_col, config.group_col].some(col => col && privateField(col, view.aliases))) return [];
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
    const metric = config.group_col && !d.metric ? seriesNumberText(d.label, config.number_formats?.[config.group_col])
      : columnLabel(d.metric || d.label, view.aliases);
    const year = config.group_col && normalize(config.group_col) === 'ano' ? yearLabel(d.group ?? d.label) : undefined;
    const name = d.group == null ? year ?? metric : metric + ' · ' + (year ?? seriesNumberText(d.group, config.number_formats?.[config.group_col]));
    const showName = series.length > 1 || !!config.group_col;
    return [{ id, title: showName ? title + ' · ' + name : title, seriesName: showName ? name : undefined, kind: pie ? 'pie' : 'series',
      dimension: columnLabel(config.x_col, view.aliases), year, points, percent, incomplete: points.length !== data.labels.length }];
  });
}

export function analyze(view: View) {
  const series = view.widgets.flatMap(widget => extract(widget, view));
  const omitted = view.widgets.length - new Set(series.map(s => s.id)).size;
  const filters = Object.entries(view.filters).map(([name, selection]) =>
    columnLabel(name, view.aliases) + (privateField(name, view.aliases) ? ' · filtro activo' :
      (selection.mode === 'exclude' ? ' excepto ' : ' · ') + selection.values.join(', ')));
  const fixedPeriods = Object.entries(view.filters).flatMap(([key, selection]) =>
    /^(ano|mes)$/.test(normalize(columnLabel(key, view.aliases))) && selection.mode === 'include' && selection.values.length === 1
      ? [yearLabel(selection.values[0]) ?? normalize(selection.values[0])] : []);
  return { series, omitted, filters, fixedPeriods, ...(view.infantReference && { infantReference: view.infantReference }) };
}

export function interpret(q: string): Intent {
  const text = normalize(q);
  if (/\b(mirada|vista|vision|perspectiva|lectura|balance) (general|global|de conjunto)\b/.test(text)) return 'resumen';
  if (/\b(resum\w*|informe|sintesis|panorama|resena|destacados|principales indicadores|que se destaca|como estamos)\b/.test(text)) return 'resumen';
  if (/\b(por que no (aparece|veo|sale|hay|se muestra)|sin datos|que filtro falta)\b/.test(text)) return 'valor';
  if (/\b(compara\w*|diferencia\w*|versus|vs|frente a|contra|cambio|aumento|disminuyo|evolucion\w*|variacion|crecio|tendencia)\b/.test(text)) return 'comparar';
  if (/[%]|\b(porcentaje\w*|proporcion|participacion|representa\w*|por ciento|parte del total|pesa en el total)\b/.test(text)) return 'porcentaje';
  if (/\b(maxim[oa]s?|mayor\w*|mas|alto|alta|pico|lider\w*|superior|quedo (?:en (?:el )?primer lugar|primer[oa]))\b/.test(text)) return 'maximo';
  if (/\b(minim[oa]s?|menor\w*|menos|bajo|baja|inferior|quedo (?:en (?:el )?ultimo lugar|ultim[oa]))\b/.test(text)) return 'minimo';
  if (/\b(positividad|barrios trabajados|que barrios|cual es la cobertura|cual es la poblacion|por profesional)\b/.test(text)) return 'valor';
  if (/\b(total\w*|cuant\w*|valor\w*|cantidad\w*|cifra\w*|numero|dato|tasa|matricula|que (?:se )?(?:marco|registro))\b/.test(text)) return 'valor';
  return 'desconocido';
}

function extremeText(s: Series, maximum: boolean) {
  const value = s.points.reduce((a, b) => maximum ? Math.max(a, b.value) : Math.min(a, b.value), s.points[0].value);
  const ties = s.points.filter(p => p.value === value);
  const labels = ties.slice(0, 3).map(p => p.label).join(', ') + (ties.length > 3 ? ' y ' + (ties.length - 3) + ' más' : '');
  return (maximum ? 'Máximo' : 'Mínimo') + ' en ' + labels + ' (' + ties[0].text + ').';
}

const missingNote = (s: Series) => (s.incomplete ? ' Se omitieron valores faltantes.' : '') +
  (s.kind === 'detail' && s.description ? ' ' + s.description : '');

function compare(s: Series, a: Point, b: Point) {
  const diff = b.value - a.value;
  const delta = !s.percent && a.value > 0 && Number.isFinite(diff / a.value * 100)
    ? ' Variación relativa de ' + (diff > 0 ? '+' : '') + number(diff / a.value * 100) + ' %.' : '';
  return finding(s, a.label + ' (' + a.text + ') → ' + b.label + ' (' + b.text + ').' + delta);
}

// The year can be in the legend rather than on the X axis. Keep each year's
// two observations together, even when the same month occurs in every series.
function compareMonths(q: string, scope: Series[], fixed: string[]): Answer | undefined {
  const words = q.split(' ');
  const pair = words.filter(w => months.includes(w));
  if (pair.length !== 2 || pair[0] === pair[1]) return;
  const years = new Set(words.filter(w => yearLabel(w)));
  const fixedYear = fixed.find(w => yearLabel(w));
  const monthly = scope.filter(s => s.kind === 'series' && hasTimeAxis(s, 'mes'));
  if (!monthly.some(s => s.year)) return;
  if (years.size > 1) return answer('Indicá un único año o pedí la comparación de esos dos meses sin especificar el año.');
  const entries = monthly.filter(s => !s.year || ((!years.size || years.has(s.year)) && (!fixedYear || s.year === fixedYear)));
  if (!entries.length) return answer('Ese año no aparece en las series visibles. Revisá el filtro de año.');
  const ranked = entries.map(s => ({ s, score: score(q, s) })).sort((a, b) => b.score - a.score);
  const best = ranked[0];
  if (!best.s.year) return;
  if (ranked.some(row => row.score === best.score && row.s.id !== best.s.id))
    return answer('Hay varios indicadores por mes. Elegí el gráfico o la serie en «Consultar».');
  const rows = entries.filter(s => s.id === best.s.id && s.year);
  if (new Set(rows.map(s => s.year)).size !== rows.length)
    return answer('Hay varias métricas para el mismo año. Elegí una en «Consultar».');
  const findings = rows.flatMap(s => {
    const [a, b] = pair.map(m => s.points.filter(p => normalize(p.label) === m));
    return a.length === 1 && b.length === 1 ? [compare(s, a[0], b[0])] : [];
  });
  if (!findings.length) return answer('No hay datos de ambos meses en un mismo año visible. Revisá los filtros.');
  return { intro: 'Comparación por año, de ' + pair[0] + ' a ' + pair[1] + '.' +
    (findings.length < rows.length ? ' Solo se incluyen años con datos de ambos meses.' : ''), findings,
    highlights: findings.length > 3 ? [0, 1, 2] : undefined };
}

// Named breakdowns only. Never infer a denominator by adding unrelated indicators.
const breakdowns: Record<string, string[]> = {
  'pdet-total': ['pdet-iasep', 'pdet-otras', 'pdet-sin', 'pdet-noespecificada'],
  'extra-total': ['extra-con-os', 'extra-sin-os'],
  'extra-con-os': ['extra-iasep', 'extra-otras-os'],
  'extra-sin-os': ['extra-mdh', 'extra-cf'],
  'prest-total': ['prest-con', 'prest-sin'],
  'extendido-total': ['extendido-masculino', 'extendido-femenino'],
  'camas-total': ['camas-capital', 'camas-interior'],
  'camas-det-total': ['camas-det-capital', 'camas-det-interior'],
  'tub-total': ['tub-capital', 'tub-interior', 'tub-otros'],
};
function verifiedTotal(id: string, all: Series[]) {
  const ids = breakdowns[id];
  if (!ids) return;
  const total = all.find(t => t.id === id && t.kind === 'counter' && !t.percent);
  const parts = all.filter(t => ids.includes(t.id) && t.kind === 'counter' && !t.percent && t.points[0].value >= 0);
  if (!total || parts.length !== ids.length || total.points[0].value <= 0 ||
      parts.reduce((sum, t) => sum + t.points[0].value, 0) !== total.points[0].value) return;
  return total;
}

function share(s: Series, all: Series[], match: Point[], q: string) {
  const missing = answer('No hay un total comparable para calcular ese porcentaje con los datos visibles.');
  if (s.kind === 'counter') {
    if (s.percent) return answer('Porcentaje del indicador', [finding(s, s.points[0].text)]);
    const group = Object.entries(breakdowns).find(([, ids]) => ids.includes(s.id));
    if (!group) return missing;
    const parent = verifiedTotal(group[0], all);
    if (!parent) return missing;
    let bases = [parent];
    if (breakdowns['extra-total'].includes(parent.id)) {
      const parentName = parent.id === 'extra-con-os' ? 'con obra social' : 'sin obra social';
      const opposite = parent.id === 'extra-con-os' ? 'sin obra social' : 'con obra social';
      if (contains(q, opposite)) return missing;
      if (!contains(q, parentName)) {
        const total = verifiedTotal('extra-total', all);
        if (contains(q, 'total') || contains(q, 'derivaciones')) {
          if (!total) return missing;
          bases = [total];
        } else if (total) bases = [total, parent];
      }
    }
    const p = s.points[0];
    return answer(bases.length > 1 ? 'El porcentaje depende de la base elegida' : 'Participación en «' + bases[0].title + '»',
      bases.map(base => ({
        text: s.title + ' representa el ' + number(p.value / base.points[0].value * 100) + ' % (' + p.text + ' de ' + base.points[0].text + ')' +
          (bases.length > 1 ? ' sobre «' + base.title + '»' : '') + '.',
        sources: [s.id, base.id],
      })));
  }
  if (s.kind !== 'pie' || s.incomplete || s.points.some(p => p.value < 0)) return missing;
  const sum = s.points.reduce((acc, p) => acc + p.value, 0);
  if (!Number.isFinite(sum) || sum <= 0) return missing;
  if (!match.length) return answer('Escribí el nombre de una categoría de la torta para calcular su participación.');
  return answer('Porcentaje de las porciones visibles', match.map(p => finding(s, p.label + ' representa el ' + number(p.value / sum * 100) + ' %.')));
}

const stop = new Set('de en con sin por la el las los un una al del se y que para'.split(' '));
const coverageCodes: Record<string, string> = {
  'extra-iasep': 'iasep', 'extra-mdh': 'mdh', 'extra-cf': 'casa de formosa', 'extra-otras-os': 'otras obras sociales',
};
function score(q: string, s: Series) {
  const name = normalize(s.title);
  const axis = normalize(s.dimension);
  const words = new Set((name + ' ' + axis).split(' '));
  const exact = contains(q, name) ? 20 + name.length : 0;
  const dimension = contains(q, axis) ? 3 : 0;
  const labels = s.kind !== 'counter' && s.points.some(p => contains(q, normalize(p.label))) ? 5 : 0;
  const source = s.kind === 'detail' && (contains(q, 'mapa') && s.seriesName?.startsWith('Detalle del mapa') ||
    contains(q, 'tabla') && s.seriesName?.startsWith('Tabla completa')) ? 8 : 0;
  return exact + dimension + labels + source + q.split(' ').filter(w => !stop.has(w) && words.has(w)).length;
}

// These cards have different counting rules. A subgroup is never the whole staff.
const staffCounters = ['personal-total', 'personal-real', 'personal-medicos', 'personal-residentes'];
const staffWords = new Set(('que cual cuales es son hay cuantos cuantas cuanto cuanta cantidad numero total valor de del en la el los las ' +
  'personas personal planta real salud medicos residentes trabajan tenemos y vs versus con compara comparar diferencia entre ' +
  'decime dame mostra mostrame por favor resumen resumi').split(' '));

function staffAnswer(q: string, intent: Intent, scope: Series[]): Answer | undefined {
  const counters = scope.filter(s => s.kind === 'counter' && staffCounters.includes(s.id));
  if (!counters.length) return;
  const medical = contains(q, 'medicos');
  const residents = contains(q, 'residentes');
  const real = contains(q, 'real');
  const staff = /\b(planta|personal|personas)\b/.test(q) || /^(?:cual es el )?total$/.test(q);
  if (!medical && !residents && !staff) return;
  if (intent === 'resumen' && !medical && !residents && !real) return;
  if (!medical && !residents && (intent === 'maximo' || intent === 'minimo')) return;
  const unsupported = answer('Los contadores solo reflejan los filtros activos. Para consultar un grupo, aplicá primero un filtro disponible en la sección.');
  if (q.split(' ').some(word => !staffWords.has(word))) return unsupported;
  if ((medical || residents) && real) return unsupported;
  const ids: string[] = [];
  if (medical) ids.push('personal-medicos');
  if (residents) ids.push('personal-residentes');
  if (!ids.length) {
    if (!real || contains(q, 'total')) ids.push('personal-total');
    if (real) ids.push('personal-real');
  }
  const cards = counters.filter(s => ids.includes(s.id));
  if (cards.length !== ids.length) return answer('Falta un indicador para esa consulta. Revisá los filtros o elegí «Toda la sección».');
  if (intent === 'comparar' && cards.length !== 2) return answer('Indicá los dos contadores que querés comparar.');
  if (!['valor', 'comparar', 'resumen', 'desconocido'].includes(intent)) return unsupported;
  const findings = cards.map(s => finding(s, s.points[0].text));
  if (intent === 'comparar') {
    const difference = Math.abs(cards[0].points[0].value - cards[1].points[0].value);
    findings.push({ text: 'Diferencia absoluta de ' + number(difference) + '.', sources: cards.map(s => s.id) });
  }
  return answer(cards.length === 1 ? 'Valor del indicador' : 'Valores por indicador', findings);
}

export const temporalSeries = (s: Series) => s.kind === 'series' && s.points.length > 1 && /^(mes|año|per[ií]odo)$/i.test(s.dimension);

function hasTimeAxis(series: Series, period: 'mes' | 'ano') {
  const axis = normalize(series.dimension);
  if (axis === period) return true;
  if (period === 'ano') return series.points.every(p => /^(19|20)\d\d$/.test(p.label));
  return series.points.every(p => months.includes(normalize(p.label)));
}

function summary(series: Series[]): Answer {
  const findings = series.map(s => {
    if (s.kind === 'note') return finding(s, s.description!);
    if (s.kind === 'counter') return finding(s, s.points[0].text);
    if (s.points.length === 1) return finding(s, s.points[0].label + ' · ' + s.points[0].text + ' (única categoría con datos).' + missingNote(s));
    if (s.points.every(p => p.value === s.points[0].value)) return finding(s, 'Todas las categorías con datos registran ' + s.points[0].text + '.' + missingNote(s));
    return finding(s, extremeText(s, true) + ' ' + extremeText(s, false) + missingNote(s));
  });
  const result = answer('Resumen de los resultados visibles', findings);
  if (findings.length <= 3) return result;
  // Give the total and trend priority, then cover different charts before repeating one.
  const priority = [
    series.find(s => s.kind === 'counter' && (s.id === 'personal-total' || contains(normalize(s.title), 'total'))),
    series.find(temporalSeries),
    series.find(s => s.kind !== 'counter' && !temporalSeries(s) && s.points.length > 1),
    ...series,
  ];
  const highlights: number[] = [];
  for (const item of priority) {
    if (item && !highlights.some(index => series[index].id === item.id)) highlights.push(series.indexOf(item));
    if (highlights.length === 3) break;
  }
  for (let i = 0; highlights.length < 3; i++) if (!highlights.includes(i)) highlights.push(i);
  return { ...result, highlights };
}

function staffDistrict(q: string, intent: Intent, scope: Series[]) {
  // A direct lookup of an existing cell, never a sum across categories or districts.
  const table = scope.find(s => s.id === 'personal-categorias' && s.kind === 'detail');
  const unavailable = answer('Consultá la tabla «Personal por categoría y distrito». Elegí una categoría y un distrito visibles para ver su valor.');
  if (!table) return unavailable;
  if (intent === 'resumen' && contains(q, 'personal por categoria y distrito')) return summary([table]);
  if (intent !== 'valor') return unavailable;
  const category = (v: string) => normalize(v).replace(/\b(medico|residente)s\b/g, '$1');
  const query = category(q);
  const hits = table.points.filter(p => {
    if (p.parts?.length !== 2) return false;
    const [district, group] = p.parts.map(category);
    const place = district.startsWith('distrito ') ? district : 'distrito ' + district;
    if (!contains(query, place) || !contains(query, group)) return false;
    return query.replace(place, '').replace(group, '').split(' ').every(w => !w || staffWords.has(w) &&
      !['real', 'planta', 'personal', 'total'].includes(w));
  });
  return hits.length === 1 ? answer('Valor de la tabla', [finding(table, hits[0].label + ' · ' + hits[0].text)]) : unavailable;
}

function publishedCard(q: string, intent: Intent, scope: Series[]) {
  if (!['valor', 'porcentaje', 'desconocido'].includes(intent)) return;
  if (contains(q, 'positividad')) {
    const rates = scope.filter(s => s.id === 'covid-positividad' || s.id === 'covid-positividad-dia');
    if (!rates.length) return;
    const daily = /\b(24 (horas|hs|h)|dia|diaria|diario|ultima jornada)\b/.test(q);
    const overall = /\b(hasta la fecha|acumulad[ao]|general|total)\b/.test(q);
    const chosen = rates.filter(s => daily === overall || s.id === (daily ? 'covid-positividad-dia' : 'covid-positividad'));
    if (!chosen.length) return answer('Elegí el indicador de positividad que corresponde al período consultado.');
    return answer('Positividad publicada', chosen.map(s => finding(s, s.description ?? s.points[0].text)));
  }
  const id = !/\b(cuantos|cantidad|numero)\b/.test(q) && /\b(que barrios|cuales (son |fueron )?los barrios|barrios trabajados)\b/.test(q)
    ? 'dengue-barrios-detalle' : contains(q, 'por profesional') ? 'pdet-profesionales' : undefined;
  const card = id && scope.find(s => s.id === id && s.kind === 'note');
  if (card) return summary([card]);
}

export function respond(question: string, context: ReturnType<typeof analyze>, selected: string, intent = interpret(question)): Answer {
  const q = normalize(question);
  const all = context.series;
  const scope = selected ? all.filter((_, index) => String(index) === selected) : all;
  if (!scope.length) return answer('No hay resultados numéricos compatibles con los filtros actuales.');
  if (sensitiveQuestion(question))
    return answer('Solo puedo consultar datos agrupados. No muestro identificadores ni datos de contacto.');
  const note = scope.find(s => s.kind === 'note' && (selected || contains(q, normalize(s.title))));
  if (note?.description?.startsWith('Sin datos') && /\b(por que|falta|sin datos|no aparece)\b/.test(q)) return summary([note]);
  if (/\b(por que|causa de que|motivo de que|predecir|pronostico|prediccion|futuro|proximo|anterior|ayer|hoy|manana)\b/.test(q))
    return answer('Solo puedo describir los valores visibles. Para comparar períodos, indicá dos etiquetas que aparezcan en el mismo gráfico.');
  const infant = infantAnswer(q, intent, scope, context.infantReference, !!selected);
  if (infant) return infant;
  if (intent === 'comparar') {
    const comparison = compareMonths(q, scope, context.fixedPeriods);
    if (comparison) return comparison;
  }
  const periods = q.split(' ').filter(w => (months.includes(w) || /^(19|20)\d\d$/.test(w)) && !context.fixedPeriods.includes(w));
  const matchesPeriod = (s: Series, period: string) => s.points.some(p => contains(normalize(p.label), period));
  if (periods.some(period => !scope.some(s => matchesPeriod(s, period))))
    return answer('Ese período no está entre las categorías visibles. Ajustá los filtros de la sección y volvé a consultar.');
  if (/\bdistritos?\b/.test(q) && all.some(s => staffCounters.includes(s.id)) &&
      !(selected && scope[0]?.kind === 'detail' && (intent === 'resumen' || intent === 'comparar')))
    return staffDistrict(q, intent, scope);
  if (periods.length && intent !== 'comparar' && intent !== 'valor' && intent !== 'porcentaje')
    return answer('Para limitar el análisis a ese período, aplicá el filtro de la sección.');
  if (!periods.length) {
    const card = publishedCard(q, intent, scope);
    if (card) return card;
  }
  if (note && !periods.length) return summary([note]);
  if (intent === 'resumen' && selected) return summary(scope);
  const staff = staffAnswer(q, intent, scope);
  if (staff) return staff;
  if (intent === 'resumen') return summary(scope);
  const mentionedCounter = all.find(s => s.kind === 'counter' && contains(q, normalize(s.title)));
  const specific = Object.entries(coverageCodes).filter(([, phrase]) => contains(q, phrase));
  if (!selected && specific.length && all.some(s => s.id === 'extra-total')) {
    const item = all.find(s => s.id === specific[0][0]);
    if (specific.length > 1 || !item || periods.length || !['porcentaje', 'valor'].includes(intent))
      return answer('Consultá una cobertura por vez. Para acotar el período, aplicá el filtro de la sección.');
    return intent === 'porcentaje' ? share(item, all, [], q) : answer('Valor del indicador', [finding(item, item.points[0].text)]);
  }
  if (mentionedCounter && periods.length && !selected && !contains(normalize(mentionedCounter.title), 'total'))
    return answer('Ese contador no tiene un desglose por categoría en esta vista. Aplicá los filtros correspondientes.');
  const ranking = intent === 'maximo' || intent === 'minimo';
  const period = ranking && q.match(/\b(?:que|cual (?:es|fue) el|por|entre) (mes(?:es)?|anos?)\b/)?.[1];
  const axis = period && (period.startsWith('mes') ? 'mes' : 'ano');
  const candidates = scope.filter(s => s.kind !== 'note' && (!(ranking || intent === 'comparar') || s.kind !== 'counter') &&
    (!axis || hasTimeAxis(s, axis)) &&
    periods.every(period => matchesPeriod(s, period)));
  if (axis && !candidates.length)
    return answer('La selección actual no tiene un desglose por ' + (axis === 'mes' ? 'mes' : 'año') + '. Revisá el gráfico elegido y los filtros.');
  const asksCount = intent === 'valor' && /\b(cuantos|cuantas|cantidad)\b/.test(q);
  // A filtered year describes the entire section, not just the graph with that year on its axis.
  const subject = q.split(' ').filter(word => !context.fixedPeriods.includes(word)).join(' ');
  const totalCandidate = (s: Series) => asksCount && s.kind === 'counter' && contains(normalize(s.title), 'total') && score(subject, s) > 0;
  const ranked = candidates.map(s => ({ s, score: score(subject, s) + Number(totalCandidate(s)) })).sort((a, b) => b.score - a.score);
  if (!ranked.length) return answer('Elegí un gráfico con categorías y valores para esa consulta.');
  if (ranked[1]?.score === ranked[0].score || (!selected && !ranked[0].score && scope.length > 1))
    return answer('Para precisar la respuesta, elegí un gráfico en «Consultar» y volvé a preguntar.');
  const s = ranked[0].s;
  let matched = s.points.filter(p => contains(q, normalize(p.label)));
  if (s.kind === 'detail') {
    // A short label may also occur inside a longer one ("Sur" / "Zona Sur").
    if (matched.length > 1) matched = matched.filter(p => !matched.some(other =>
      other !== p && normalize(other.label) !== normalize(p.label) && contains(normalize(other.label), normalize(p.label))));
    if (intent === 'valor' && !matched.length && s.points[0].parts?.length && s.points[0].parts.length > 1) {
      matched = s.points.filter(p => p.parts?.every(part => contains(q, normalize(part))));
    }
    if (intent === 'valor' && matched.length > 1)
      return answer('Hay varios grupos posibles. Indicá los campos de una fila o aplicá los filtros de la sección.');
  }
  if (mentionedCounter && ranking && !contains(normalize(s.title), normalize(mentionedCounter.title)))
    return answer('No puedo cruzar ese contador con este gráfico. Aplicá primero el filtro de la sección.');
  if (ranking) {
    let target = s;
    if (s.kind === 'detail' && (s.points[0].parts?.length || 0) > 1) {
      const subset = s.points.filter(p => p.parts?.some(part => contains(q, normalize(part))));
      if (subset.length) target = { ...s, points: subset };
    }
    return answer(s.kind === 'detail' ? 'Entre los grupos del detalle' : 'Entre las categorías visibles',
      [finding(s, extremeText(target, intent === 'maximo') + missingNote(s))]);
  }
  if (intent === 'porcentaje') {
    if (s.percent && matched.length && matched.length <= 5 && s.kind !== 'counter' && s.kind !== 'pie')
      return answer('Porcentajes publicados', matched.map(p => finding(s, p.label + ' · ' + p.text)));
    if (periods.length) return answer('Para calcular una participación de ese período, aplicá el filtro de la sección.');
    return share(s, all, matched, q);
  }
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
