import type { ColumnAliases, SectionFilters, SectionWidgetRender, Widget } from 'types/Generator';
import { chartNumberText, indicatorText, seriesNumberText } from '../../utils/chartNumbers';
import { columnLabel } from '../../utils/generatorConfig';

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
export type Answer = { intro: string; findings: Finding[]; highlights?: number[] };
export const intents = ['resumen', 'maximo', 'minimo', 'comparar', 'porcentaje', 'valor', 'desconocido'] as const;
export type Intent = typeof intents[number];

const number = (n: number) => n.toLocaleString('es-AR', { maximumFractionDigits: 2 });
const normalize = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9%]+/g, ' ').trim();
const contains = (q: string, phrase: string) => !!phrase && (' ' + q + ' ').includes(' ' + phrase + ' ');
const answer = (intro: string, findings: Finding[] = []): Answer => ({ intro, findings });
const finding = (s: Series, text: string): Finding => ({ text: s.seriesName ? s.seriesName + ' · ' + text : text, sources: [s.id] });
const months = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const personal = (field: string) => /\b(dni|cuil|correo|email|pacientes?|profesional(?:es)?|medicos?|apellidos?|telefonos?|documentos?|legajos?|nombres?|domicilio)\b/.test(normalize(field));
const privateField = (key: string, aliases?: ColumnAliases) => personal(key) || personal(columnLabel(key, aliases));
export const sensitiveQuestion = (text: string) =>
  /\b(dni|cuil|cuit|documentos?|legajos?|domicilios?|telefonos?|correos?|emails?|apellidos?|contrasenas?|nombres? de (los |las )?(pacientes?|medicos?|profesionales?))\b/.test(normalize(text)) ||
  /@|https?:\/\/|(?:\d[ .-]?){7}/i.test(text);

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
    columnLabel(name, view.aliases) + (privateField(name, view.aliases) ? ' · filtro activo' :
      (selection.mode === 'exclude' ? ' excepto ' : ' · ') + selection.values.join(', ')));
  const fixedPeriods = Object.entries(view.filters).flatMap(([key, selection]) =>
    /^(ano|mes)$/.test(normalize(columnLabel(key, view.aliases))) && selection.mode === 'include' && selection.values.length === 1
      ? [normalize(selection.values[0])] : []);
  return { series, omitted, filters, fixedPeriods };
}

export function interpret(q: string): Intent {
  const text = normalize(q);
  if (/\b(mirada|vista|vision|perspectiva|lectura|balance) (general|global|de conjunto)\b/.test(text)) return 'resumen';
  if (/\b(resum\w*|informe|sintesis|panorama|resena|destacados|principales indicadores|que se destaca|como estamos)\b/.test(text)) return 'resumen';
  if (/\b(compara\w*|diferencia\w*|versus|vs|frente a|contra|cambio|aumento|disminuyo|evolucion\w*|variacion|crecio|tendencia)\b/.test(text)) return 'comparar';
  if (/[%]|\b(porcentaje\w*|proporcion|participacion|representa\w*|por ciento|parte del total|pesa en el total)\b/.test(text)) return 'porcentaje';
  if (/\b(maxim[oa]s?|mayor\w*|mas|alto|alta|pico|lider\w*|superior|quedo (?:en (?:el )?primer lugar|primer[oa]))\b/.test(text)) return 'maximo';
  if (/\b(minim[oa]s?|menor\w*|menos|bajo|baja|inferior|quedo (?:en (?:el )?ultimo lugar|ultim[oa]))\b/.test(text)) return 'minimo';
  if (/\b(total\w*|cuant\w*|valor\w*|cantidad\w*|cifra\w*|numero|dato|que (?:se )?(?:marco|registro))\b/.test(text)) return 'valor';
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
  return exact + dimension + labels + q.split(' ').filter(w => !stop.has(w) && words.has(w)).length;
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
    if (s.kind === 'counter') return finding(s, s.points[0].text);
    if (s.points.length === 1) return finding(s, s.points[0].label + ' · ' + s.points[0].text + ' (única categoría con datos).');
    if (s.points.every(p => p.value === s.points[0].value)) return finding(s, 'Todas las categorías con datos registran ' + s.points[0].text + '.');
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

export function respond(question: string, context: ReturnType<typeof analyze>, selected: string, intent = interpret(question)): Answer {
  const q = normalize(question);
  const all = context.series;
  const scope = selected ? all.filter((_, index) => String(index) === selected) : all;
  if (!scope.length) return answer('No hay resultados numéricos compatibles con los filtros actuales.');
  if (sensitiveQuestion(question))
    return answer('Solo puedo consultar datos agrupados. No muestro identificadores ni datos de contacto.');
  if (/\b(por que|causa de que|motivo de que|predecir|pronostico|prediccion|futuro|proximo|anterior|ayer|hoy|manana)\b/.test(q))
    return answer('Solo puedo describir los valores visibles. Para comparar períodos, indicá dos etiquetas que aparezcan en el mismo gráfico.');
  const periods = q.split(' ').filter(w => (months.includes(w) || /^(19|20)\d\d$/.test(w)) && !context.fixedPeriods.includes(w));
  const matchesPeriod = (s: Series, period: string) => s.points.some(p => contains(normalize(p.label), period));
  if (periods.some(period => !scope.some(s => matchesPeriod(s, period))))
    return answer('Ese período no está entre las categorías visibles. Ajustá los filtros de la sección y volvé a consultar.');
  if (/\bdistritos?\b/.test(q) && all.some(s => staffCounters.includes(s.id)))
    return answer('Los contadores reflejan los filtros activos de la sección. Para ver el desglose por distrito, consultá la tabla «Personal por categoría y distrito».');
  if (periods.length && intent !== 'comparar' && intent !== 'valor')
    return answer('Para limitar el análisis a ese período, aplicá el filtro de la sección.');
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
  const candidates = scope.filter(s => (!(ranking || intent === 'comparar') || s.kind !== 'counter') &&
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
  const matched = s.points.filter(p => contains(q, normalize(p.label)));
  if (mentionedCounter && ranking && !contains(normalize(s.title), normalize(mentionedCounter.title)))
    return answer('No puedo cruzar ese contador con este gráfico. Aplicá primero el filtro de la sección.');
  if (ranking) return answer('Entre las categorías visibles', [finding(s, extremeText(s, intent === 'maximo') + missingNote(s))]);
  if (intent === 'porcentaje') return share(s, all, matched, q);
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
