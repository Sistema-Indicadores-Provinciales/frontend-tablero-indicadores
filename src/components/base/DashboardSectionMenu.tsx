import { useContext, useEffect, useState } from 'react';
import { IconButton, ListSubheader, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import { Link, useMatches } from 'react-router-dom';
import { AuthContext } from 'contexts/AuthContext';

export default function DashboardSectionMenu() {
  const { dashboards, accessKeynames, accessSections, catalogReady, catalogError } = useContext(AuthContext);
  const matches = useMatches();
  const { params: { dashboardKeyname, sectionKeyname }, pathname } = matches[matches.length - 1];
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);

  useEffect(() => { setAnchorEl(null); }, [pathname]);

  const dashboard = dashboards.find(item => item.keyname === dashboardKeyname && item.show && accessKeynames.includes(item.keyname));
  const sections = dashboard?.sections.filter(section => section.show && accessSections[dashboard.keyname]?.includes(section.keyname)) ?? [];

  if (!catalogReady || catalogError || !dashboard || !sections.length) return null;

  return <>
    <Tooltip title={open ? '' : 'Secciones del tablero'}>
      <IconButton
        id="dashboard-section-menu-button"
        aria-label="Secciones del tablero"
        aria-controls={open ? 'dashboard-section-menu' : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        color="inherit"
        onClick={event => setAnchorEl(event.currentTarget)}
        sx={{
          width: 64, height: 44, mr: 1, flexShrink: 0, gap: 0.5, borderRadius: 1,
          bgcolor: open ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.08)',
          '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.22)' },
          '&.Mui-focusVisible': { outline: '2px solid currentColor', outlineOffset: 2 },
        }}
      >
        <LayersOutlinedIcon />
        <ExpandMoreIcon sx={{ fontSize: 18, transform: open ? 'rotate(180deg)' : undefined }} />
      </IconButton>
    </Tooltip>
    <Menu
      id="dashboard-section-menu"
      anchorEl={anchorEl}
      open={open}
      onClose={() => setAnchorEl(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      MenuListProps={{ 'aria-labelledby': 'dashboard-section-menu-title', sx: { p: 1 } }}
      slotProps={{ paper: { sx: {
        mt: 1, width: 300, maxWidth: 'calc(100vw - 32px)', maxHeight: 'min(420px, calc(100dvh - 96px))',
        borderRadius: 2, bgcolor: 'background.paper',
        boxShadow: '0 8px 28px rgba(0, 0, 0, 0.22)',
      } } }}
    >
      <ListSubheader
        id="dashboard-section-menu-title"
        disableSticky
        role="presentation"
        sx={{ px: 1.5, py: 1, lineHeight: 1.5, fontSize: '0.8rem', color: 'text.secondary', bgcolor: 'transparent' }}
      >
        SECCIONES DEL TABLERO:
      </ListSubheader>
      {sections.map(section => {
        const selected = section.keyname === sectionKeyname;
        return <MenuItem
          key={section.keyname}
          component={Link}
          to={`/${dashboard.keyname}/${section.keyname}`}
          selected={selected}
          aria-current={selected ? 'page' : undefined}
          onClick={() => setAnchorEl(null)}
          sx={{
            minHeight: 44, px: 1.5, py: 1.25, my: 0.25, gap: 1.5, borderRadius: 1.5, whiteSpace: 'normal',
            '&:hover, &.Mui-focusVisible': { bgcolor: 'app.hover' },
            '&.Mui-selected': { bgcolor: 'app.selected', color: 'primary.main' },
            '&.Mui-selected:hover, &.Mui-selected.Mui-focusVisible': { bgcolor: 'app.selected' },
          }}
        >
          <Typography component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
            {section.name || section.keyname}
          </Typography>
          {selected && <CheckIcon sx={{ fontSize: 20, flexShrink: 0 }} />}
        </MenuItem>;
      })}
    </Menu>
  </>;
}
