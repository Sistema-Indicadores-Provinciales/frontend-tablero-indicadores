import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Close from '@mui/icons-material/Close';
import Send from '@mui/icons-material/SendRounded';
import Insights from '@mui/icons-material/InsightsRounded';
import Shield from '@mui/icons-material/ShieldOutlined';
import Arrow from '@mui/icons-material/ArrowOutwardRounded';
import { analyze, interpret, respond, sensitiveQuestion, temporalSeries, type Answer, type View } from './analysis';
import { available, classify } from './localModel';
import { connectOllama, type LocalClassifier } from './ollama';
import { classifyExamples } from './examples';
import './assistant.css';

type Props = View & { title: string };
type Exchange = { id: number; question: string; answer: Answer; method?: string };

export default function SectionAssistant(props: Props) {
  const [open, setOpen] = useState(false);
  return createPortal(open
    ? <Conversation {...props} onClose={() => setOpen(false)} />
    : <button className="local-assistant-launch" type="button" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <Insights /> Consultar sección
      </button>, document.body);
}

function Conversation({ title, widgets, filters, results, aliases, onClose }: Props & { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const nextId = useRef(0);
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<Exchange[]>([]);
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState('');
  const [mode, setMode] = useState<'basic' | 'chrome' | 'ollama'>('basic');
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');
  const model = useRef<LocalClassifier | null>(null);
  const busy = pending || checking;
  const context = useMemo(() => analyze({ widgets, results, filters, aliases }), [widgets, results, filters, aliases]);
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
    return () => { active.current?.abort(); model.current = null; element.close(); };
  }, []);
  useEffect(() => {
    const panel = log.current;
    if (!panel?.lastElementChild) return;
    const offset = panel.lastElementChild.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.scrollTop = history.length || pending ? panel.scrollTop + offset - 12 : 0;
  }, [history, pending]);

  function goTo(id: string) {
    const element = Array.from(document.querySelectorAll<HTMLElement>('.saved-dashboard [data-widget-id]'))
      .find(node => node.dataset.widgetId === id);
    onClose();
    element?.scrollIntoView({ block: 'center' });
  }

  function disableModel(message = '') {
    model.current = null;
    setMode('basic');
    setNotice(message);
  }

  async function activate(provider: 'chrome' | 'ollama') {
    const controller = new AbortController();
    active.current = controller;
    setNotice('');
    setChecking(true);
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
      const classifier = provider === 'ollama' ? await connectOllama(signal) : await available() ? classify : null;
      if (controller.signal.aborted) return;
      if (!classifier) {
        disableModel('Solo clasificador integrado');
        return;
      }
      model.current = classifier;
      setMode(provider);
    } catch {
      if (!controller.signal.aborted) disableModel(provider === 'ollama'
        ? 'No se pudo verificar Ollama local. Revisá que esté iniciado con la nube desactivada y el modelo instalado.'
        : 'El modelo de Chrome no está disponible. Sigue disponible el cálculo local.');
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }

  async function ask(input: string, quick = false) {
    const text = input.trim();
    if (!text || busy) return;
    setQuestion('');
    const controller = new AbortController();
    active.current = controller;
    const sensitive = sensitiveQuestion(text);
    const intent = interpret(text);
    let inferred = intent;
    let method: string | undefined;
    if (model.current && !quick && intent === 'desconocido' && !sensitive) {
      setPending(true);
      const timeout = AbortSignal.timeout(12000);
      try {
        inferred = await model.current(text, AbortSignal.any([controller.signal, timeout]));
      } catch { disableModel('Se perdió la conexión con el modelo. Sigue disponible el cálculo local.'); }
      if (controller.signal.aborted) return;
      setPending(false);
      if (inferred !== 'desconocido') method = mode === 'ollama'
        ? 'Interpretado por Ollama local · EmbeddingGemma' : 'Interpretado por el modelo local de Chrome';
    }
    if (!sensitive && inferred === 'desconocido') {
      inferred = classifyExamples(text);
      if (inferred !== 'desconocido') method = 'Interpretado por similitud con ejemplos locales';
    }
    const scope = quick && quickActions.includes(text) && sample ? String(context.series.indexOf(sample)) : selected;
    const answer = respond(text, context, scope, inferred);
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

  return <dialog ref={dialog} className="local-assistant" aria-labelledby="assistant-title"
    onCancel={onClose} onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="assistant-panel">
      <header>
        <div><small><Insights fontSize="small" /> ASISTENTE LOCAL</small><h2 id="assistant-title">{title}</h2></div>
        <button type="button" aria-label="Cerrar y borrar la conversación" onClick={onClose}><Close /></button>
      </header>
      <div className="assistant-scope">
        <label>Consultar
          <select value={selected} disabled={busy} onChange={e => { setSelected(e.target.value); setHistory([]); setQuestion(''); }}>
            <option value="">Toda la sección</option>
            {context.series.map((s, index) => <option key={index} value={index}>{s.title}</option>)}
          </select>
        </label>
        <div className="assistant-filters">{context.filters.length ? context.filters.join('  ·  ') : 'Sin filtros de sección'}</div>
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
          <p>{focus?.kind === 'note' ? focus.description : context.series.length ? 'Consultá los indicadores de esta vista o elegí un gráfico para comparar categorías.' : 'No hay resultados compatibles. Revisá los filtros de la sección.'}</p>
          <div className="assistant-privacy"><Shield fontSize="small" /> <span>Las preguntas se procesan en este equipo y se borran al cerrar. Evitá incluir datos personales.</span></div>
        </div>}
        {history.map(({ id, question: text, answer, method }) => <article key={id}>
          <div className="assistant-question">{text}</div>
          <div className="assistant-answer">
            <strong>{answer.intro}</strong>
            {findings(answer)}
            {method && <small>{method}</small>}
          </div>
        </article>)}
        {pending && <p>Interpretando en el equipo…</p>}
      </div>
      <footer>
        {!!context.series.length && <>
          {sample && !focus && <div className="assistant-hint">Para máximos y comparaciones · {sample.title}</div>}
          <div className="assistant-actions">{choices.map(label =>
            <button type="button" key={label} disabled={busy} onClick={() => ask(label, true)}>{label}</button>)}</div>
          <form autoComplete="off" onSubmit={event => { event.preventDefault(); void ask(question); }}>
            <input autoComplete="off" aria-label="Pregunta sobre la sección" placeholder="Escribí tu pregunta…" spellCheck={false}
              autoCorrect="off" maxLength={320} disabled={busy} value={question} onChange={event => setQuestion(event.target.value)} />
            <button aria-label="Enviar pregunta" type="submit" disabled={busy || !question.trim()}><Send fontSize="small" /></button>
          </form>
        </>}
        <div className="assistant-mode"><span role="status"><Shield sx={{ fontSize: 15 }} />{checking ? 'Comprobando…'
          : mode === 'ollama' ? 'Ollama local · EmbeddingGemma' : mode === 'chrome' ? 'IA local de Chrome' : 'Cálculo local'}</span>
          {mode === 'basic' ? <>
            <button type="button" disabled={busy} onClick={() => activate('ollama')}>Activar Ollama</button>
            <button type="button" disabled={busy} onClick={() => activate('chrome')}>Usar Chrome</button>
          </> : <button type="button" disabled={busy} onClick={() => disableModel()}>Desactivar IA</button>}
        </div>
        {notice && <div className="assistant-note" role="status">{notice}</div>}
      </footer>
    </div>
  </dialog>;
}
