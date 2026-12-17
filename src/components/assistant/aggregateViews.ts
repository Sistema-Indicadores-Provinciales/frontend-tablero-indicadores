import type { ChartData, ColumnAliases, Scalar, Widget } from 'types/Generator';
import { chartNumberText } from '../../utils/chartNumbers';
import { columnLabel } from '../../utils/generatorConfig';
import type { Point, Series, View } from './analysis';
import { normalize, privateField, sensitiveQuestion } from './privacy';

// Only already grouped dimensions. A raw table or a list of individual map
// markers must never become searchable via the assistant.
const dimensions = new Set([
  'causas de defuncion infantil', 'localidad origen', 'localidad destino', 'diagnostico normalizado',
  'localidad', 'localizacion', 'tipo', 'ano', 'mes', 'organismo', 'categoria', 'efector',
  'lugar de coordinacion', 'rango etario', 'distrito', 'adscripto a', 'area programatica',
  'obrasocial', 'obra social', 'departamento', 'provincia', 'region', 'vacuna', 'dosis',
  'nivel', 'nivel educativo', 'modalidad', 'curso', 'ciclo', 'gestion', 'ambito', 'sector', 'delegacion zonal',
  'delegacionzonal', 'tipo de indicador', 'nivel de desempeno', 'indicador', 'area', 'genero', 'estado',
  'jurisdiccion', 'programa', 'municipio', 'trimestre', 'semestre', 'periodo', 'tipo de intervencion',
]);

function cell(value: Scalar, column: string, widget: Widget) {
  return chartNumberText(value, widget.config.number_formats?.[column]) ??
    (value == null ? 'Sin dato' : typeof value === 'number' ? value.toLocaleString('es-AR')
      : typeof value === 'boolean' ? value ? 'Sí' : 'No' : value);
}

export function groupedResults(widget: Widget, data: ChartData, aliases?: ColumnAliases): Series[] {
  const { config: c, id, title } = widget;
  const map = c.chart_type === 'map';
  const { columns, records } = data;
  if (!columns?.length || !records?.length || (map ? !c.map_lookup : c.table_mode !== 'summary')) return [];
  const keys = map ? [c.map_lookup!.column, c.map_lookup!.category_col || ''].filter(Boolean)
    : c.table_dimensions?.length ? c.table_dimensions : [c.x_col, c.group_col].filter(Boolean);
  const metrics = c.aggregation === 'count' ? ['Registros'] : [...new Set([c.y_col, ...c.y_cols || []].filter(Boolean))];
  // Match only the declared columns. Older snapshots may differ in case or accents.
  const declared = [...keys, ...metrics];
  if (!keys.length || !metrics.length || columns.length !== declared.length ||
      declared.some((col, i) => normalize(col) !== normalize(columns[i]) || privateField(col, aliases) || privateField(columns[i], aliases))) return [];
  const fields = columns.slice(0, keys.length);
  if (!fields.every(col => dimensions.has(normalize(col)) || (id === 'vencidos-tabla' && normalize(col) === 'detalle'))) return [];
  const names = fields.map(col => columnLabel(col, aliases));
  const rows = records.map(row => fields.map(col => cell(row[col], col, widget)));
  if (rows.some(parts => parts.some(v => sensitiveQuestion(v) || v.length > 250))) return [];
  const dimension = names.join(' · ');
  return columns.slice(keys.length).flatMap((metric): Series[] => {
    const format = c.number_formats?.[metric];
    const points: Point[] = [];
    records.forEach((row, index) => {
      const value = row[metric];
      if (typeof value !== 'number' || !Number.isFinite(value)) return;
      const parts = rows[index];
      points.push({ parts, label: parts.join(' · '), value, text: cell(value, metric, widget) });
    });
    if (!points.length) return [];
    const label = columnLabel(metric, aliases);
    const seriesName = [map ? 'Detalle del mapa' : 'Tabla completa', label, dimension].join(' · ');
    return [{ id, title: metrics.length > 1 ? title + ' · ' + label : title, seriesName, dimension, points,
      kind: 'detail', incomplete: points.length !== records.length, percent: !!format && format.style !== 'decimal',
      description: map && data.map_unlocated?.length ? 'Incluye grupos sin ubicación puntual.' : undefined }];
  });
}

function note({ id, title }: Widget, description: string): Series[] {
  return [{ id, title, kind: 'note', dimension: '', points: [], percent: false, incomplete: false, description }];
}

export function indicatorNote(widget: Widget, data: ChartData, view: View): Series[] {
  const { config: c, id, title } = widget;
  const field = c.indicator_text_column;
  if (field && data.filtered_rows && !privateField(field, view.aliases)) {
    const text = data.indicator_text?.trim();
    if (!text) return note(widget, 'Sin datos. Elegí una única fecha para consultar este indicador.');
    // These are already published percentages. Never multiply by 100 again.
    if (/^-?\d+(?:[.,]\d+)?\s*%$/.test(text)) {
      const value = Number(text.replace(/\s*%$/, '').replace(',', '.'));
      if (Number.isFinite(value)) return [{ id, title, dimension: '', kind: 'counter', percent: true,
        points: [{ label: title, text, value }], incomplete: false }];
    }
    if (id === 'dengue-barrios-detalle' && normalize(field) === 'barrios trabajados detalle' &&
        text.length <= 500 && !sensitiveQuestion(text)) return note(widget, text);
    return [];
  }
  const required = c.indicator_single_value_columns || [];
  if (data.filtered_rows && required.length) {
    const missing = required.filter(col => view.filters[col]?.mode !== 'include' || view.filters[col].values.length !== 1);
    if (missing.length) return note(widget, 'Sin datos. Elegí una única opción en ' +
      missing.map(col => columnLabel(col, view.aliases)).join(' y ') + ' para ver el indicador.');
    return note(widget, 'Sin datos para la combinación seleccionada.');
  }
  const conflict = c.filter_rules?.find(rule => {
    const filter = view.filters[rule.column];
    return rule.operator === 'equal' && filter?.values.length && !privateField(rule.column, view.aliases) &&
      (filter.mode === 'include') !== filter.values.includes(rule.value);
  });
  if (!data.filtered_rows && conflict && !sensitiveQuestion(conflict.value)) {
    return note(widget, 'Sin datos. El gráfico requiere «' + conflict.value + '» en ' +
      columnLabel(conflict.column, view.aliases) + '. Cambiá o limpiá ese filtro.');
  }
  return [];
}

// Retain no names, labels, individual extrema or individual percentages.
// "Otros" is a grouped slice. It cannot be counted as a professional.
export function professionalSummary(widget: Widget, data: ChartData): Series[] {
  const c = widget.config;
  if (!['pie', 'donut'].includes(c.chart_type) || c.aggregation !== 'sum' ||
      normalize(c.x_col) !== 'profesional' || normalize(c.y_col) !== 'atenciones') return [];
  const values = data.datasets[0]?.data;
  if (!values?.length || values.length !== data.labels.length ||
      values.some(n => n == null || !Number.isSafeInteger(n) || n < 0)) return [];
  const total = values.reduce<number>((sum, n) => sum + n!, 0);
  if (!Number.isSafeInteger(total)) return [];
  const others = data.labels.findIndex(label => normalize(String(label)) === 'otros');
  const grouped = others < 0 ? '' : ' «Otros» reúne ' + values[others]!.toLocaleString('es-AR') + ' de esas atenciones.';
  return note(widget, 'Las porciones visibles suman ' + total.toLocaleString('es-AR') +
    ' atenciones.' + grouped + ' Solo se informan cifras agrupadas, sin nombres.');
}
