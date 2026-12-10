import { ReactNode } from 'react';
import './pie-chart.css';

export default function PieChartFrame({ labels, colors, children }: {
  labels: string[]; colors: string[]; children: ReactNode;
}) {
  return <div className="pie-chart-container"><div className="pie-chart-layout">
    <div className="pie-chart-plot">{children}</div>
    <ul className="pie-chart-legend" aria-label="Leyenda del gráfico" tabIndex={0}>
      {labels.map((label, index) => <li key={index}>
        <span className="pie-chart-key" aria-hidden="true" style={{ backgroundColor: colors[index % colors.length] }} />
        <span>{label}</span>
      </li>)}
    </ul>
  </div></div>;
}
