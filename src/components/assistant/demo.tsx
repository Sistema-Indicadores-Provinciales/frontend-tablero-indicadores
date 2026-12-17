import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useColorScheme } from '@mui/material/styles';
import AppThemeProvider from 'theme/AppThemeProvider';
import SectionContent from 'components/analytics/SectionContent';
import SectionFilterBar from 'components/analytics/SectionFilterBar';
import type { ChartType, SectionFilters, SectionWidgetRender, Widget } from 'types/Generator';
import SectionAssistant from './SectionAssistant';
import 'containers/chart-generator.css';

// Standalone development fixture. No authentication, database or Sheets client.
const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio'];
const monthly = [
  [30, 40, 25, 5], [28, 54, 34, 4], [38, 65, 42, 5],
  [35, 55, 44, 6], [47, 68, 48, 7], [42, 78, 54, 6],
];
const parts = ['IASEP', 'Sin cobertura', 'Otras obras sociales', 'Sin especificar'];
function chart(id: string, title: string, chart_type: ChartType, x_col = ''): Widget {
  return { id, title, width: 6, library: 'ECharts', config: {
    sheet: 'Demo', header_row: 1, decimal: ',', types: {}, chart_type, aggregation: 'sum', x_col, y_col: 'Atenciones',
    group_col: '', date_bucket: 'none', filters: {}, pie_label_mode: 'percent',
  } };
}
const widgets = [
  chart('pdet-total', 'Total de atenciones', 'indicator'),
  ...['iasep', 'sin', 'otras', 'noespecificada'].map((key, i) => chart('pdet-' + key, parts[i], 'indicator')),
  chart('pdet-meses', 'Atenciones por mes', 'bar', 'Mes'),
  chart('coverage', 'Atenciones por cobertura', 'donut', 'Cobertura'),
];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export function Demo() {
  const { mode, setMode } = useColorScheme();
  const [filters, setFilters] = useState<SectionFilters>({});
  const chosen = months.map((_, i) => i).filter(i => !filters.Mes ||
    filters.Mes.values.includes(months[i]) === (filters.Mes.mode === 'include'));
  const totals = parts.map((_, j) => sum(chosen.map(i => monthly[i][j])));
  const results: Record<string, SectionWidgetRender> = {};
  function fill(id: string, labels: string[], data: number[]) {
    results[id] = { data: { labels, datasets: [{ label: 'Atenciones', data }], filtered_rows: chosen.length, warnings: [] } };
  }
  [sum(totals), ...totals].forEach((n, i) => fill(widgets[i].id, ['Total'], [n]));
  fill('pdet-meses', chosen.map(i => months[i]), chosen.map(i => sum(monthly[i])));
  fill('coverage', parts, totals);
  return <main className="generator saved-dashboard" style={{ maxWidth: 1120, paddingBottom: 90 }}>
    <header className="generator-hero">
      <div><span className="generator-eyebrow">PRUEBA LOCAL · DATOS FICTICIOS</span>
        <h1>Atenciones médicas</h1>
        <p>Elegí un mes o abrí «Consultar sección» para explorar los resultados.</p></div>
      <button onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}>Modo {mode === 'dark' ? 'claro' : 'oscuro'}</button>
    </header>
    <SectionFilterBar columns={['Mes']} options={{ Mes: { values: months, total: months.length } }} values={filters}
      loading={false} onChange={setFilters} />
    <SectionContent widgets={widgets} results={results} updating={false} onRetry={() => {}} />
    <SectionAssistant key={JSON.stringify(filters)} title="Atenciones médicas · Demo" widgets={widgets} results={results} filters={filters} />
  </main>;
}
if (import.meta.env.DEV && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname))
  createRoot(document.getElementById('root')!).render(<AppThemeProvider><Demo /></AppThemeProvider>);
