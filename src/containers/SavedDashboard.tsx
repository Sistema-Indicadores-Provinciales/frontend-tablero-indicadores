import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import Assistant from 'components/assistant/Pilot';
import { prepareInfantReference } from './infantReference';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import { isAxiosError } from 'axios';
import { analytics, errorMessage } from 'config/Analytics';
import { useGoogleConnection } from 'contexts/GoogleConnectionContext';
import NavbarContext from 'contexts/NavbarContext';
import { FilterOptions, SectionFilters, SectionRenderResponse, SectionWidgetRender, WorkspaceView } from 'types/Generator';
import SectionContent from 'components/analytics/SectionContent';
import SectionFilterBar from 'components/analytics/SectionFilterBar';
import { suggestFilterColumns } from 'utils/sectionFilters';
import './chart-generator.css';

type Props = { workspaceId: string; title: string; dashboardName?: string; dashboardPath?: string; infantRatesId?: string };
type RequestFilters = Record<string, string[] | { exclude: string[] }>;

export default function SavedDashboard(props: Props) { return <SectionDashboard key={props.workspaceId} {...props} />; }

function requestFilters(filters: SectionFilters): RequestFilters {
  return Object.fromEntries(Object.entries(filters).map(([column, selection]) => [
    column,
    selection.mode === 'exclude' ? { exclude: selection.values } : selection.values,
  ]));
}

function catalogFrom(options: FilterOptions): FilterOptions {
  return Object.fromEntries(Object.entries(options).map(([column, option]) => [column, {
    values: [], type: option.type, total: option.unfiltered_total ?? option.total,
  }]));
}

function SectionDashboard({ workspaceId, title, dashboardName, dashboardPath, infantRatesId }: Props) {
  const { changeNavTitle } = useContext(NavbarContext);
  const [workspace, setWorkspace] = useState<WorkspaceView | null>(null);
  const [lastRender, setLastRender] = useState<{ signature: string; widgets: Record<string, SectionWidgetRender>;
    prepareReference?: ReturnType<typeof prepareInfantReference> }>();
  const [viewAttempt, setViewAttempt] = useState(0);
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({});
  const [catalog, setCatalog] = useState<FilterOptions>({});
  const [filters, setFilters] = useState<SectionFilters>({});
  const [error, setError] = useState('');
  const [snapshotExpired, setSnapshotExpired] = useState(false);
  const [viewLoading, setViewLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { token: googleToken, version: connectionVersion, setOpen: openGoogleAccount } = useGoogleConnection();
  const snapshotId = useRef('');
  const request = useRef<AbortController | null>(null);
  const requestVersion = useRef(0);

  const legacyColumns = useMemo(() => new Set(workspace?.widgets.flatMap(({ config }) => [
    config.x_col, config.y_col, ...(config.y_cols || []), config.group_col, ...Object.keys(config.filters || {}),
    config.latitude_col || '', config.longitude_col || '', config.label_col || '', config.size_col || '', ...(config.map_metric_cols || []),
  ])), [workspace]);
  const legacyOptions = useMemo(() => Object.fromEntries(
    Object.entries(catalog).filter(([column]) => legacyColumns.has(column)),
  ), [catalog, legacyColumns]);
  const columns = workspace?.filter_columns ?? [...new Set([
    ...suggestFilterColumns(legacyOptions),
    ...Object.keys(filters).filter(column => filters[column].values.length),
  ])];
  const filterSignature = JSON.stringify(Object.fromEntries(Object.entries(filters).filter(([column, selection]) =>
    columns.includes(column) && selection.values.length,
  )));
  const activeFilters = useMemo<SectionFilters>(() => JSON.parse(filterSignature), [filterSignature]);
  const loadedId = workspace?._id;
  // A failed refresh can keep the current view, but never reuse figures for different filters.
  const hasCurrentResults = lastRender?.signature === filterSignature;
  const results = hasCurrentResults ? lastRender.widgets : {};

  const renderSection = useCallback(async (selectedFilters: SectionFilters, refresh = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const version = ++requestVersion.current;
    setRendering(true); setRefreshing(refresh); setError(''); setSnapshotExpired(false);
    try {
      const body: { filters: RequestFilters; refresh?: boolean; snapshot_id?: string } = {
        filters: requestFilters(selectedFilters),
      };
      if (refresh) body.refresh = true;
      if (snapshotId.current) body.snapshot_id = snapshotId.current;
      const { data } = await analytics.post<SectionRenderResponse>(`/v2/workspaces/${encodeURIComponent(workspaceId)}/render`, body, {
        signal: controller.signal,
        headers: googleToken ? { 'X-Google-Access-Token': googleToken } : {},
      });
      if (controller.signal.aborted || version !== requestVersion.current) return;
      snapshotId.current = data.snapshot_id;
      setWorkspace(data.workspace);
      setLastRender({ signature: JSON.stringify(selectedFilters), widgets: data.widgets,
        prepareReference: infantRatesId && data.widgets['inf-meses'] && data.widgets['inf-causas']
          ? prepareInfantReference(infantRatesId, data, selectedFilters, googleToken) : undefined });
      setFilterOptions(data.filter_options || {});
      setCatalog(previous => ({ ...previous, ...catalogFrom(data.filter_options || {}) }));
    } catch (cause) {
      if (controller.signal.aborted || version !== requestVersion.current) return;
      const status = isAxiosError(cause) ? cause.response?.status : undefined;
      if ([401, 403, 404].includes(status || 0)) {
        snapshotId.current = '';
        setWorkspace(null); setLastRender(undefined); setFilterOptions({}); setCatalog({}); setFilters({});
      }
      setSnapshotExpired(status === 409 && !!snapshotId.current && !refresh);
      setError(errorMessage(cause));
    } finally {
      if (!controller.signal.aborted && version === requestVersion.current) {
        setRendering(false); setRefreshing(false);
      }
    }
  }, [googleToken, workspaceId, infantRatesId]);

  useEffect(() => { changeNavTitle(title); }, [title, changeNavTitle]);

  useEffect(() => {
    const controller = new AbortController();
    request.current?.abort();
    requestVersion.current++;
    snapshotId.current = '';
    setWorkspace(null); setLastRender(undefined); setFilterOptions({}); setCatalog({}); setFilters({});
    setViewLoading(true); setRendering(false); setRefreshing(false); setError(''); setSnapshotExpired(false);
    analytics.get<WorkspaceView>(`/v2/workspaces/${encodeURIComponent(workspaceId)}/view`, { signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) {
        setWorkspace(data);
        setFilters(Object.fromEntries(Object.entries(data.default_filters || {}).map(([column, values]) => [column, { mode: 'include', values }])));
      } })
      .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); })
      .finally(() => { if (!controller.signal.aborted) setViewLoading(false); });
    return () => controller.abort();
  }, [workspaceId, viewAttempt]);

  useEffect(() => {
    snapshotId.current = '';
    request.current?.abort();
    requestVersion.current++;
    setLastRender(undefined); setFilterOptions({}); setSnapshotExpired(false);
  }, [connectionVersion]);

  useEffect(() => {
    if (loadedId) void renderSection(activeFilters);
  }, [loadedId, activeFilters, connectionVersion, renderSection]);

  useEffect(() => () => request.current?.abort(), []);

  const widgets = workspace?._id === workspaceId ? workspace.widgets : [];
  const retry = () => {
    if (!workspace) setViewAttempt(attempt => attempt + 1);
    else void renderSection(activeFilters);
  };
  const refreshData = () => { void renderSection(activeFilters, true); };
  const busy = viewLoading || rendering;
  const statusText = viewLoading ? 'Cargando sección…' : rendering
    ? (refreshing ? 'Actualizando datos…' : 'Aplicando filtros…')
    : error ? (hasCurrentResults ? 'Se muestran los últimos datos disponibles para estos filtros.' : 'No se pudieron cargar los resultados.')
    : 'Los filtros se aplican a los gráficos compatibles de la sección';

  return <main className="generator saved-dashboard">
    {dashboardPath && <Link className="generator-link-button" to={dashboardPath}>← Volver a {dashboardName}</Link>}
    <header className="generator-hero">
      <div><span className="generator-eyebrow">SECCIÓN · {dashboardName || 'GRÁFICOS'}</span><h1>{title}</h1><p>{workspace?.widgets.length ?? '…'} {workspace?.widgets.length === 1 ? 'gráfico' : 'gráficos'} · {statusText}</p></div>
      <div className="generator-controls"><button onClick={refreshData} disabled={busy || !workspace}><Icon icon="material-symbols:refresh" width={20} /> Actualizar datos</button>
        {workspace?.can_edit && <Link className="generator-link-button" to={`/generador?editar=${encodeURIComponent(workspaceId)}`}><Icon icon="material-symbols:edit-outline" width={20} /> Editar gráficos y accesos</Link>}
      </div>
    </header>
    {error && <p role="alert" className="generator-error">{error} <button type="button" onClick={snapshotExpired ? refreshData : retry} disabled={busy}>{snapshotExpired ? 'Actualizar datos' : 'Reintentar'}</button></p>}
    {(workspace?.requires_google || workspace?.source_kind === 'google') && (error || Object.values(results).some(result => result.error)) &&
      <p className="generator-hint">Si la hoja necesita autorización, administrá tu <button type="button" onClick={() => openGoogleAccount(true)}>Cuenta de Google</button> desde el menú del usuario.</p>}
    {workspace && columns.length > 0 && <SectionFilterBar columns={columns} options={error && !hasCurrentResults ? {} : filterOptions} values={activeFilters} loading={rendering} onChange={setFilters} aliases={workspace.column_aliases} />}
    {(!error || hasCurrentResults) && <SectionContent widgets={widgets} results={results} updating={rendering} onRetry={retry} aliases={workspace?.column_aliases} />}
    <Assistant ready={!busy && !error && widgets.length > 0 && Object.keys(results).length > 0}
      prepareReference={infantRatesId && hasCurrentResults ? lastRender.prepareReference : undefined}
      revision={JSON.stringify([connectionVersion, filterSignature, requestVersion.current, infantRatesId])}
      title={title} widgets={widgets} results={results} filters={activeFilters} aliases={workspace?.column_aliases} />
  </main>;
}
