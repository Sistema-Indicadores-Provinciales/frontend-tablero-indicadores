import { useContext, useId, useState } from 'react';
import { Box, ButtonBase, Menu, MenuItem, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import { Link, useMatches } from 'react-router-dom';
import { AuthContext } from 'contexts/AuthContext';
import NavbarContext from 'contexts/NavbarContext';
import type Sections from 'types/Sections';

function SectionTitleMenu({ title, dashboardKeyname, sections }: {
  title: string;
  dashboardKeyname: string;
  sections: Sections[];
}) {
  const id = useId();
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const open = Boolean(anchorEl);
  const close = () => setAnchorEl(null);

  return <>
    <ButtonBase
      id={`${id}-title`}
      title={title}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? `${id}-sections` : undefined}
      onClick={event => setAnchorEl(event.currentTarget)}
      sx={{
        maxWidth: '100%', minHeight: 44, justifyContent: 'flex-start', gap: 0.5, px: 1, borderRadius: 1, textAlign: 'left',
        '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.12)' },
        '&.Mui-focusVisible': { outline: '2px solid currentColor', outlineOffset: 2 },
      }}
    >
      <Typography variant="h6" component="span" textTransform="uppercase" fontWeight="bold" noWrap sx={{ minWidth: 0 }}>
        {title}
      </Typography>
      <ExpandMoreIcon sx={{ fontSize: 20, flexShrink: 0, transform: open ? 'rotate(180deg)' : undefined }} />
    </ButtonBase>
    <Menu
      anchorEl={anchorEl}
      open={open}
      onClose={close}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      transformOrigin={{ vertical: 'top', horizontal: 'left' }}
      MenuListProps={{ id: `${id}-sections`, 'aria-labelledby': `${id}-title`, sx: { p: 1 } }}
      slotProps={{ paper: { sx: {
        mt: 0.5, width: 300, maxWidth: 'calc(100vw - 32px)', maxHeight: 'min(420px, calc(100dvh - 96px))',
        borderRadius: 2,
      } } }}
    >
      {sections.map(section => <MenuItem
        key={section.keyname}
        component={Link}
        to={`/${dashboardKeyname}/${section.keyname}`}
        onClick={close}
        sx={{
          minHeight: 44, px: 1.5, py: 1.25, borderRadius: 1.5, whiteSpace: 'normal', overflowWrap: 'anywhere', textTransform: 'uppercase',
          '&:hover, &.Mui-focusVisible': { bgcolor: 'app.hover' },
        }}
      >
        {section.name || section.keyname}
      </MenuItem>)}
    </Menu>
  </>;
}

export default function NavbarTitle() {
  const { navTitle } = useContext(NavbarContext);
  const { dashboards, accessKeynames, accessSections, catalogReady, catalogError } = useContext(AuthContext);
  const matches = useMatches();
  const { params: { dashboardKeyname, sectionKeyname }, pathname } = matches[matches.length - 1];
  const dashboard = catalogReady && !catalogError && sectionKeyname
    ? dashboards.find(item => item.keyname === dashboardKeyname && item.show && accessKeynames.includes(item.keyname))
    : undefined;
  const visibleSections = dashboard?.sections.filter(section => section.show && accessSections[dashboard.keyname]?.includes(section.keyname)) ?? [];
  const current = visibleSections.find(section => section.keyname === sectionKeyname);
  const otherSections = visibleSections.filter(section => section.keyname !== sectionKeyname);
  const title = current ? current.name || current.keyname : navTitle ?? 'TABLERO INDICADORES';

  return <Box sx={{ flexGrow: 1, minWidth: 0 }}>
    {dashboard && current && otherSections.length > 0
      ? <SectionTitleMenu key={pathname} title={title} dashboardKeyname={dashboard.keyname} sections={otherSections} />
      : <Typography variant="h6" component="div" textTransform="uppercase" fontWeight="bold" noWrap>{title}</Typography>}
  </Box>;
}
