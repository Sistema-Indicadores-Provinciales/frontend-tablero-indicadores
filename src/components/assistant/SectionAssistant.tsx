import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Close from '@mui/icons-material/Close';
import Send from '@mui/icons-material/SendRounded';
import Insights from '@mui/icons-material/InsightsRounded';
import Shield from '@mui/icons-material/ShieldOutlined';
import Arrow from '@mui/icons-material/ArrowOutwardRounded';
import { analyze, interpret, respond, sensitiveQuestion, temporalSeries, type Answer, type View } from './analysis';
import { classifyInBrowser } from './browserModel';
import { classifyExamples } from './examples';
import { analyzeCfi, analyzeSavedCfi, respondCfi, type CfiView } from './coparticipacion';
import './assistant.css';

type Props = (View | { coparticipacion: CfiView }) & { title: string };
type Exchange = { id: number; question: string; answer: Answer; method?: string };

export default function SectionAssistant(props: Props) {
  const [open, setOpen] = useState(false);
  return createPortal(open
    ? <Conversation view={props} onClose={() => setOpen(false)} />
    : <button className="local-assistant-launch" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Insights /> Consultar sección
      </button>, document.body);
}

function Conversation({ view, onClose }: { view: Props; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const nextId = useRef(0);
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Exchange[]>([]);
  const [selected, setSelected] = useState('');
  const context = useMemo(() => 'coparticipacion' in view
    ? analyzeCfi(view.coparticipacion)
    : analyzeSavedCfi(view) ?? { ...analyze(view), kind: 'saved' as const, sources: view.widgets.map(({ id, title }) => ({ id, title })) }, [view]);
  const widgets = context.sources;
  const focus = selected ? context.series[Number(selected)] : undefined;
  const sample = focus ?? context.series.find(temporalSeries)
    ?? context.series.find(s => s.kind !== 'counter' && s.points.length > 1);
  const comparison = sample && sample.points.length > 1 && sample.points[0].label !== sample.points[sample.points.length - 1].label
    ? 'Compará ' + sample.points[0].label + ' y ' + sample.points[sample.points.length - 1].label : '';
  const quickActions = sample && sample.kind !== 'counter' && sample.kind !== 'note'
    ? ['Máximo', 'Mínimo', ...(comparison && comparison.length < 90 ? [comparison] : [])] : [];
  const shareQuestion = useMemo(() => {
    const field = context.series.find(s => s.id === 'extra-iasep' || s.id === 'pdet-sin');
    if (!field) return;
    const text = field.id === 'extra-iasep' ? '% de IASEP' : '% sin cobertura';
    if (respond(text, context, '').findings.length) return text;
  }, [context]);
  const choices = [focus ? 'Resumí este gráfico' : 'Resumí la sección', ...quickActions];
  if (!focus && shareQuestion) choices.push(shareQuestion);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  useEffect(() => {
    const panel = log.current;
    if (!panel?.lastElementChild) return;
    const offset = panel.lastElementChild.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.scrollTop = history.length ? panel.scrollTop + offset - 12 : 0;
  }, [history]);

  function goTo(id: string) {
    const element = Array.from(document.querySelectorAll<HTMLElement>('[data-widget-id]'))
      .find(node => node.dataset.widgetId === id);
    onClose();
    element?.scrollIntoView({ block: 'center' });
  }

  function ask(input: string, quick = false) {
    const text = input.trim();
    if (!text) return;
    setQuestion('');
    const sensitive = sensitiveQuestion(text);
    let inferred = interpret(text);
    let method: string | undefined;
    if (!sensitive && inferred === 'desconocido') {
      const prediction = quick ? undefined : classifyInBrowser(text);
      inferred = prediction ?? classifyExamples(text);
      if (inferred !== 'desconocido') {
        method = prediction ? 'Interpretado en el navegador' : 'Interpretado por similitud con ejemplos locales';
      }
    }
    const scope = quick && quickActions.includes(text) && sample ? String(context.series.indexOf(sample)) : selected;
    const answer = context.kind === 'cfi' ? respondCfi(text, context, scope, inferred) : respond(text, context, scope, inferred);
    const id = nextId.current++;
    const entry = { id, question: sensitive ? 'Consulta con posibles datos personales' : text, answer, method };
    setHistory(previous => [...previous.slice(-9), entry]);
  }

  function findings({ findings: items, highlights }: Answer) {
    const cards = items.map((item, index) => <div className="assistant-finding" key={index}>
      {item.sources.map(id => <button key={id} type="button" title="Cerrar la consulta y ver gráfico" onClick={() => goTo(id)}>
        {widgets.find(w => w.id === id)?.title} <Arrow sx={{ fontSize: 14 }} />
      </button>)}
      <div>{item.text}</div>
    </div>);
    if (!highlights) return cards;
    const more = cards.filter((_, i) => !highlights.includes(i));
    return <>
      {highlights.map(i => cards[i])}
      <details>
        <summary>{more.length === 1 ? '1 resultado adicional' : more.length + ' resultados adicionales'}</summary>
        {more}
      </details>
    </>;
  }

  return <dialog ref={dialog} className="local-assistant" aria-labelledby="assistant-title" translate="no"
    onCancel={onClose} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="assistant-panel">
      <header>
        <div><small><Insights fontSize="small" /> ASISTENTE LOCAL</small><h2 id="assistant-title">{view.title}</h2></div>
        <button type="button" aria-label="Cerrar y borrar la conversación" onClick={onClose}><Close /></button>
      </header>
      <div className="assistant-scope">
        <label>Consultar
          <select value={selected} onChange={e => { setSelected(e.target.value); setHistory([]); setQuestion(''); }}>
            <option value="">Toda la sección</option>
            {context.series.map((s, index) => <option key={index} value={index}>{s.title}</option>)}
          </select>
        </label>
        <div className="assistant-filters">{context.filters.length ? context.filters.join('  ·  ') : 'Sin filtros de sección'}</div>
        {context.kind === 'cfi' && <div className="assistant-filters">Provincia y categoría solo filtran los importes. La variación compara provincias.</div>}
        {focus?.kind === 'detail' && <div className="assistant-filters">
          {focus.seriesName?.startsWith('Detalle del mapa') ? 'Uso el detalle completo del mapa, incluso los grupos sin punto.' :
            'Uso todas las páginas de la tabla agrupada.'} Comparo cada grupo por separado.
        </div>}
        {context.omitted > 0 && <div className="assistant-note">Se omiten {context.omitted} de {widgets.length} gráficos por su formato, filtros incompatibles o falta de datos.</div>}
      </div>
      <div ref={log} className="assistant-log" role="log" aria-label="Conversación">
        {!history.length && <div className="assistant-intro">
          <Insights fontSize="large" />
          <h3>¿Qué querés saber?</h3>
          <p>{focus?.kind === 'note' ? focus.description : !context.series.length ? 'No hay resultados compatibles. Revisá los filtros de la sección.'
            : context.kind === 'cfi' && !focus ? 'Para consultar importes, indicá la categoría y la moneda. Para comparar provincias, preguntá cuál tuvo la mayor variación en un mes visible.'
            : 'Consultá los indicadores de esta vista o elegí un gráfico para comparar categorías.'}</p>
          <div className="assistant-privacy"><Shield fontSize="small" /> <span>Las preguntas se procesan en este equipo y se borran al cerrar. Evitá incluir datos personales.</span></div>
        </div>}
        {history.map(({ id, question: text, answer: original, method }) => {
          const answer = original.pending && context.kind === 'saved' ? respond(text, context, '', 'maximo') : original;
          return <article key={id}>
            <div className="assistant-question">{text}</div>
            <div className="assistant-answer">
              <strong>{answer.intro}</strong>
              {findings(answer)}
              {method && <small>{method}</small>}
            </div>
          </article>;
        })}
      </div>
      <footer>
        {!!context.series.length && <>
          {sample && !focus && <div className="assistant-hint">Para máximos y comparaciones · {sample.title}</div>}
          <div className="assistant-actions">{choices.map(label =>
            <button type="button" key={label} onClick={() => ask(label, true)}>{label}</button>)}</div>
          <form autoComplete="off" onSubmit={event => { event.preventDefault(); ask(question); }}>
            <input autoComplete="off" aria-label="Pregunta sobre la sección" placeholder="Escribí tu pregunta…" spellCheck={false}
              autoCorrect="off" maxLength={320} value={question} onChange={event => setQuestion(event.target.value)} />
            <button aria-label="Enviar pregunta" type="submit" disabled={!question.trim()}><Send fontSize="small" /></button>
          </form>
        </>}
        <div className="assistant-mode"><Shield sx={{ fontSize: 15 }} />Procesamiento en el navegador</div>
      </footer>
    </div>
  </dialog>;
}
