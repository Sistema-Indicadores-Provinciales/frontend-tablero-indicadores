import { analytics } from 'config/Analytics';
import type { SectionFilters, SectionRenderResponse } from 'types/Generator';
import { leadingCauses, peakRate, yearLabel, type InfantReference } from 'components/assistant/infantMortality';

// Normal dashboard reads, prepared once per view. The callback only accepts
// a cancellation signal. Neither the question nor the answer enters a request.
export function prepareInfantReference(ratesId: string, data: SectionRenderResponse, filters: SectionFilters, googleToken?: string | null) {
  const { snapshot_id, workspace, filter_options } = data;
  return async (signal: AbortSignal): Promise<InfantReference> => {
    if (Object.keys(filters).some(key => key !== 'AÑO')) return { status: 'incompatible' };
    const load = async (id: string, body: object) => {
      const response = await analytics.post<SectionRenderResponse>('/v2/workspaces/' + encodeURIComponent(id) + '/render', body, {
        signal, headers: googleToken ? { 'X-Google-Access-Token': googleToken } : {},
      });
      return response.data;
    };
    const rates = await load(ratesId, { filters: {} });
    if (rates.workspace._id !== ratesId) return { status: 'unavailable' };
    const peak = peakRate(rates, filters);
    if (peak.status !== 'ready' || peak.years.length !== 1 || signal.aborted) return peak;
    const year = peak.years[0];
    const active = filters['AÑO'];
    if (active?.mode === 'include' && active.values.length === 1 && yearLabel(active.values[0]) === year)
      return { ...peak, causes: leadingCauses(data) };
    const option = filter_options['AÑO']?.values.find(v => yearLabel(v) === year);
    if (!option || !snapshot_id) return peak;
    try {
      const detail = await load(workspace._id, { filters: { 'AÑO': [option] }, snapshot_id });
      if (detail.snapshot_id === snapshot_id && detail.workspace._id === workspace._id)
        return { ...peak, causes: leadingCauses(detail) };
    } catch { /* A missing or expired snapshot cannot be replaced with all-year totals. */ }
    return peak;
  };
}
