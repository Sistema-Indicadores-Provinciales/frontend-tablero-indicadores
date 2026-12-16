import { forwardRef, useId, useMemo, useRef, useState } from 'react';
import type { ComponentPropsWithoutRef } from 'react';
import { Box, Button, Checkbox, Divider, FormControlLabel, InputAdornment, Popover, TextField, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import SearchIcon from '@mui/icons-material/Search';
import { FixedSizeList } from 'react-window';
import type { ListChildComponentProps } from 'react-window';
import { ColumnAliases, FilterOptions, SectionFilterSelection, SectionFilters } from 'types/Generator';
import { sortFilterValues } from 'utils/sectionFilters';
import { columnLabel } from 'utils/generatorConfig';

const searchable = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
const emptyValues: string[] = [];
const optionHeight = 40;

type FilterListData = {
  values: string[];
  selected: string[];
  unavailable: string[];
  mode?: SectionFilterSelection['mode'];
  pendingAll: boolean;
  loading: boolean;
  hasOptions: boolean;
  toggleValue: (value: string) => void;
  removeValue: (value: string) => void;
  selectOnly: (value: string) => void;
};

const ScrollableOptions = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<'div'>>(function ScrollableOptions(props, ref) {
  return <div {...props} ref={ref} role="region" aria-label="Valores del filtro" tabIndex={0} />;
});

const OptionList = styled('ul')({ listStyle: 'none', margin: 0, padding: 0 });

function FilterOptionRow({ index, style, data }: ListChildComponentProps<FilterListData>) {
  const value = data.values[index];
  const label = value || '(Vacío)';
  const selected = data.selected.includes(value);
  const unavailable = data.unavailable.includes(value);
  const checked = !data.pendingAll && (data.mode === 'include' ? selected : data.mode === 'exclude' ? !selected : true);
  return <Box component="li" style={style} aria-posinset={index + 1} aria-setsize={data.values.length}
    sx={{ boxSizing: 'border-box', display: 'flex', alignItems: 'center', px: 1.5, '&:hover': { bgcolor: 'action.hover' } }}>
    <FormControlLabel sx={{ m: 0, flex: 1, minWidth: 0, '.MuiFormControlLabel-label': { minWidth: 0 } }}
      control={<Checkbox size="small" checked={checked}
        disabled={data.loading || (!data.pendingAll && !!data.mode && !selected && data.selected.length >= 100)}
        onChange={() => data.toggleValue(value)} />}
      label={<Box><Typography fontSize={12} noWrap title={value}>{label}</Typography>
        {unavailable && <Typography component="span" display="block" fontSize={11} color="text.secondary"
          noWrap title="Sin datos con los otros filtros">Sin datos con los otros filtros</Typography>}</Box>} />
    {unavailable
      ? <Button size="small" aria-label={`Quitar ${label}`} sx={{ fontSize: 10, minWidth: 66, ml: .5 }}
          onClick={() => data.removeValue(value)}>Quitar</Button>
      : <Button size="small" disabled={data.loading || !data.hasOptions} aria-label={`Solamente ${label}`}
          sx={{ fontSize: 10, minWidth: 66, ml: .5 }} onClick={() => data.selectOnly(value)}>Solamente</Button>}
  </Box>;
}

function FilterControl({ column, displayName, options, selection, loading, onChange }: {
  column: string; displayName: string; options?: FilterOptions[string]; selection?: SectionFilterSelection; loading: boolean;
  onChange: (selection?: SectionFilterSelection) => void;
}) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [search, setSearch] = useState('');
  const [pendingAll, setPendingAll] = useState(false);
  const list = useRef<FixedSizeList<FilterListData>>(null);
  const open = !!anchor;
  const selectedValues = selection?.values ?? emptyValues;
  const mode = selectedValues.length ? selection?.mode : undefined;
  const close = () => { setAnchor(null); setSearch(''); setPendingAll(false); };
  const availableSelected = options?.available_selected ?? selectedValues.filter(value =>
    options?.values.includes(value) || (options?.total || 0) > (options?.values.length || 0));
  const unavailable = !loading && options
    ? selectedValues.filter(value => !availableSelected.includes(value) && !options.values.includes(value))
    : [];
  const all = useMemo(() => {
    if (!open) return emptyValues;
    const combined = [...new Set([...(options?.values ?? emptyValues), ...selectedValues])];
    return options?.sort_applied ? combined : sortFilterValues(column, combined);
  }, [column, open, options, selectedValues]);
  const query = searchable(search);
  const isSearching = !!query;
  const searchKeys = useMemo(() => isSearching ? all.map(searchable) : emptyValues, [all, isSearching]);
  const shown = useMemo(() => query ? all.filter((_, index) => searchKeys[index].includes(query)) : all, [all, query, searchKeys]);
  const custom = search.trim();
  const canAddCustom = !loading && !!options && options.total > options.values.length;
  const canUseCustom = canAddCustom && (!mode || mode === 'include' || selectedValues.includes(custom));
  const allSelected = !mode || (mode === 'include' && !!options && options.total > 0 &&
    options.total <= options.values.length && options.values.every(value => selectedValues.includes(value)));
  const active = !!mode;

  const toggleValue = (value: string) => {
    if (pendingAll) {
      onChange({ mode: 'include', values: [value] });
      setPendingAll(false);
      return;
    }
    if (!mode) {
      onChange({ mode: 'exclude', values: [value] });
      return;
    }

    if (mode === 'include') {
      const next = selectedValues.includes(value)
        ? selectedValues.filter(item => item !== value)
        : [...selectedValues, value];
      if (!next.length) { onChange(); return; }
      const coversAll = !!options && options.total > 0 && options.total <= options.values.length &&
        options.values.every(item => next.includes(item));
      onChange(coversAll ? undefined : { mode: 'include', values: next });
      return;
    }

    const next = selectedValues.includes(value)
      ? selectedValues.filter(item => item !== value)
      : [...selectedValues, value];
    if (!next.length) { onChange(); return; }
    const excludesAll = !!options && options.total > 0 && options.total <= options.values.length &&
      options.values.every(item => next.includes(item));
    onChange(excludesAll ? undefined : { mode: 'exclude', values: next });
  };

  const removeValue = (value: string) => {
    const next = selectedValues.filter(item => item !== value);
    onChange(next.length ? { mode: mode || 'include', values: next } : undefined);
  };

  const addCustom = () => {
    if (!canAddCustom || !custom) return;
    if (!mode || pendingAll) onChange({ mode: 'include', values: [custom] });
    else if (mode === 'include' && !selectedValues.includes(custom) && selectedValues.length < 100) {
      onChange({ mode: 'include', values: [...selectedValues, custom] });
    } else if (mode === 'exclude' && selectedValues.includes(custom)) removeValue(custom);
    setPendingAll(false);
    setSearch('');
  };

  const label = !active ? displayName : mode === 'exclude'
    ? `${displayName} (excepto ${selectedValues.length})`
    : selectedValues.length === 1 ? `${displayName}: ${selectedValues[0]}` : `${displayName} (${selectedValues.length})`;

  return <>
    <Button variant="outlined" className="section-filter-control" data-active={active}
      aria-label={`Filtrar por ${displayName}`} title={`${displayName}: ${!active ? 'Todos' : mode === 'exclude' ? `Todos excepto ${selectedValues.join(', ')}` : selectedValues.join(', ')}`}
      aria-haspopup="dialog" aria-expanded={!!anchor} aria-controls={anchor ? id : undefined}
      disabled={!options && !selectedValues.length} endIcon={<ArrowDropDownIcon />}
      onClick={event => { setPendingAll(false); setAnchor(event.currentTarget); }}><span className="section-filter-label">{label}</span></Button>
    <Popover open={open} anchorEl={anchor} onClose={close} disableScrollLock
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      slotProps={{ paper: { id, role: 'dialog', 'aria-label': `Filtrar por ${displayName}`, sx: {
        width: 310, maxWidth: 'calc(100vw - 24px)', maxHeight: 'min(460px, calc(100dvh - 100px))',
        display: 'flex', flexDirection: 'column', border: 1, borderColor: 'divider', mt: .5,
      } } }}>
      <Typography fontWeight={600} fontSize={13} sx={{ px: 2, py: 1, bgcolor: 'app.elevated' }}>{displayName}</Typography>
      <Box sx={{ px: 1.5, pt: 1 }}>
        <TextField autoFocus fullWidth size="small" value={search} placeholder="Buscar un valor"
          onChange={event => {
            setSearch(event.target.value);
            list.current?.scrollTo(0);
          }} onKeyDown={event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (loading || !custom) return;
            if (shown.length === 1 && !mode) {
              onChange({ mode: 'include', values: [shown[0]] });
              setPendingAll(false);
            } else if (shown.length === 1) {
              if (pendingAll || selectedValues.includes(shown[0]) || selectedValues.length < 100) toggleValue(shown[0]);
            } else if (!shown.length) addCustom();
          }}
          inputProps={{ 'aria-label': `Buscar en ${displayName}`, maxLength: 2000 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <FormControlLabel control={<Checkbox size="small" checked={pendingAll ? false : allSelected}
            indeterminate={!pendingAll && active && !allSelected} onChange={() => {
              if (pendingAll) { onChange(); setPendingAll(false); }
              else if (allSelected) setPendingAll(true);
              else { onChange(); setPendingAll(false); }
            }} />} label={<Typography fontSize={13}>Todos</Typography>} />
          <Typography fontSize={11} color="text.secondary">
            {pendingAll ? 'Elegí al menos un valor' : !active ? 'Sin restricciones' : mode === 'exclude' ? `${selectedValues.length} excluidos` : `${selectedValues.length} seleccionados`}
          </Typography>
        </Box>
      </Box>
      <Divider />
      {loading && <Typography role="status" fontSize={12} color="text.secondary" sx={{ px: 1.5, py: 1 }}>Actualizando opciones…</Typography>}
      {shown.length > 0 && <FixedSizeList ref={list} width="100%" height={Math.min(shown.length, 8) * optionHeight}
        itemSize={optionHeight} itemCount={shown.length} itemKey={(index, data) => data.values[index]}
        outerElementType={ScrollableOptions} innerElementType={OptionList} style={{ minHeight: 0 }}
        itemData={{ values: shown, selected: selectedValues, unavailable, mode, pendingAll, loading, hasOptions: !!options,
          toggleValue, removeValue, selectOnly: value => { onChange({ mode: 'include', values: [value] }); close(); } }}>
        {FilterOptionRow}
      </FixedSizeList>}
      {open && !shown.length && !loading && <Typography fontSize={12} color="text.secondary" sx={{ p: 1.5 }}>
        {!options ? 'No se pudieron cargar las opciones. Reintentá el gráfico.' : search ? 'Sin coincidencias' : 'Sin opciones para los filtros seleccionados'}
      </Typography>}
      {canUseCustom && custom && !shown.length && <Button size="small"
        disabled={mode === 'include' && !selectedValues.includes(custom) && selectedValues.length >= 100}
        onClick={addCustom} sx={{ flexShrink: 0 }}>Usar «{custom}»</Button>}
      {canAddCustom && <Typography fontSize={11} color="text.secondary" sx={{ px: 1.5, py: 1 }}>Se muestran {options?.values.length} sugerencias. Podés escribir otro valor y presionar Enter.</Typography>}
    </Popover>
  </>;
}

export default function SectionFilterBar({ columns, options, values, loading, onChange, aliases }: {
  columns: string[]; options: FilterOptions; values: SectionFilters; loading: boolean; aliases?: ColumnAliases; onChange: (values: SectionFilters) => void;
}) {
  const update = (column: string, selection?: SectionFilterSelection) => {
    const next = { ...values };
    if (selection?.values.length) next[column] = selection;
    else delete next[column];
    onChange(next);
  };
  return <Box component="section" aria-label="Filtros de la sección" className="section-filter-bar">
    <div className="section-filter-controls">
      {columns.map(column => <FilterControl key={column} column={column} displayName={columnLabel(column, aliases)} options={options[column]} selection={values[column]} loading={loading}
        onChange={selection => update(column, selection)} />)}
    </div>
    <Button className="section-filter-clear" size="small" variant="contained" onClick={() => onChange({})}>Limpiar filtros</Button>
  </Box>;
}
