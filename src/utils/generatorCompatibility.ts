import type { ChartConfig, NumberPresentation } from 'types/Generator';

type PreviousNumberFormat = {
  style: 'number' | 'percent' | 'literal';
  decimals: number;
  grouping: boolean;
  prefix: string;
  suffix: string;
  empty: string;
  decimal_separator: string;
  thousands_separator: string;
};

const numberStyles = { number: 'decimal', percent: 'percentage', literal: 'percentage_points' } as const;
const barLabels = { value: 'value', second_metric: 'second_metric', percent_stack: 'percent_of_stack' } as const;

export function chartForCopy(config: ChartConfig): ChartConfig {
  // Drafts copied from the other branch serialize calculated fields as an array.
  if (!Array.isArray(config.calculated_fields)) return config;

  const copied: ChartConfig & {
    display_condition?: unknown;
    hide_zero?: boolean;
    numeric_formats?: Record<string, PreviousNumberFormat>;
    empty_text?: string;
    table_unique?: boolean;
    bar_labels?: 'none' | keyof typeof barLabels;
  } = { ...config };

  const { display_condition, hide_zero, numeric_formats, empty_text, table_unique, bar_labels } = copied;
  // Reject active settings that this branch cannot reproduce in the copy.
  if (config.calculated_fields.length || display_condition || hide_zero || table_unique || (empty_text && empty_text !== '—')) {
    throw new Error('Esta configuración usa cálculos o condiciones que esta versión no puede copiar.');
  }

  const formats: Record<string, NumberPresentation> = { ...config.number_formats };
  for (const [column, format] of Object.entries(numeric_formats || {})) {
    if (formats[column]) continue;
    const style = numberStyles[format.style];
    if (!style || format.decimals > 6 || format.prefix || format.suffix || format.empty !== '—' ||
      format.decimal_separator !== ',' || (format.grouping && format.thousands_separator !== '.')) {
      throw new Error(`El formato guardado de ${column} no se puede copiar en esta versión.`);
    }
    formats[column] = { style, digits: format.decimals, group_digits: format.grouping };
  }

  delete copied.calculated_fields;
  delete copied.display_condition;
  delete copied.hide_zero;
  delete copied.numeric_formats;
  delete copied.empty_text;
  delete copied.table_unique;
  delete copied.bar_labels;
  if (Object.keys(formats).length) copied.number_formats = formats;
  if (!copied.bar_label_mode && bar_labels && bar_labels !== 'none') copied.bar_label_mode = barLabels[bar_labels];
  return copied;
}
