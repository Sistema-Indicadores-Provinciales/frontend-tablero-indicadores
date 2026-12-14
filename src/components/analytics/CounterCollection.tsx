import type { ReactNode } from 'react';
import type { Widget } from 'types/Generator';

// Presentation only: stable imported IDs, never totals inferred from other cards.
const derivations = {
  total: 'extra-total',
  branches: [
    { parent: 'extra-con-os', children: ['extra-iasep', 'extra-otras-os'] },
    { parent: 'extra-sin-os', children: ['extra-mdh', 'extra-cf'] },
  ],
};
const summaryTrees = [
  { total: 'pdet-total', children: ['pdet-iasep', 'pdet-sin', 'pdet-otras', 'pdet-noespecificada'], label: 'Resumen de atenciones por cobertura', grid: true },
  { total: 'costos-total', children: ['costos-iasep', 'costos-sin-os'], label: 'Resumen de montos por cobertura' },
  { total: 'ucpim-total', children: ['ucpim-iasep', 'ucpim-mdh'], label: 'Resumen de montos por cobertura' },
  { total: 'vencidos-total', children: ['vencidos-iasep', 'vencidos-mdh'], label: 'Resumen de montos por cobertura' },
  { total: 'camas-det-total', children: ['camas-det-capital', 'camas-det-interior'], label: 'Resumen de camas por ámbito' },
  { total: 'tub-total', children: ['tub-capital', 'tub-interior', 'tub-otros'], label: 'Resumen de notificaciones por zona' },
  { total: 'vac-dengue-poblacion', children: ['vac-dengue-dosis', 'vac-dengue-cobertura'], label: 'Resumen de cobertura de vacunación' },
];

export default function CounterCollection({ widgets, renderWidget }: {
  widgets: Widget[];
  renderWidget: (widget: Widget) => ReactNode;
}) {
  if (!widgets.length) return null;
  const byId = new Map(widgets.map(widget => [widget.id, widget]));
  const total = byId.get(derivations.total);
  const summary = summaryTrees.find(tree => byId.has(tree.total));
  const branches = derivations.branches.map(branch => ({
    parent: byId.get(branch.parent),
    children: branch.children.flatMap(id => byId.has(id) ? [byId.get(id)!] : []),
  }));
  // A removed parent must not leave children linked to an unrelated counter.
  const used = new Set<string>();
  if (summary) [summary.total, ...summary.children].forEach(id => used.add(id));
  if (total) used.add(total.id);
  if (total) branches.forEach(branch => {
    if (branch.parent) {
      used.add(branch.parent.id);
      branch.children.forEach(widget => used.add(widget.id));
    }
  });
  const remaining = widgets.filter(widget => !used.has(widget.id));
  return <>
    {summary && <section className="health-counter-tree health-counter-tree-summary" aria-label={summary.label}>
      {renderWidget(byId.get(summary.total)!)}
      <div className={summary.grid ? 'health-counter-branches' : 'health-counter-children'}>{summary.children.flatMap(id => {
        const widget = byId.get(id);
        return widget ? [<div className={summary.grid ? 'health-counter-branch' : 'health-counter-child'} key={id}>{renderWidget(widget)}</div>] : [];
      })}</div>
    </section>}
    {total && <section className="health-counter-tree" aria-label="Resumen de derivaciones por cobertura">
      <div className="health-counter-total">{renderWidget(total)}</div>
      <div className="health-counter-branches">{branches.filter(branch => branch.parent).map(branch => <div className="health-counter-branch" key={branch.parent!.id}>
        {renderWidget(branch.parent!)}
        {!!branch.children.length && <div className="health-counter-children">{branch.children.map(widget => <div className="health-counter-child" key={widget.id}>{renderWidget(widget)}</div>)}</div>}
      </div>)}</div>
    </section>}
    {!!remaining.length && <section className="generator-counters" aria-label="Contadores de la sección">{remaining.map(renderWidget)}</section>}
  </>;
}
