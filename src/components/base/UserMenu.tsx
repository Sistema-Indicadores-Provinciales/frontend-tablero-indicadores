import { Box, Avatar, Button, ListItemIcon, Menu, MenuItem, Typography, Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material'
import GoogleIcon from '@mui/icons-material/Google';
import GoogleConnectionPanel from 'components/analytics/GoogleConnectionPanel';
import { useGoogleConnection } from 'contexts/GoogleConnectionContext';
import LogoutIcon from '@mui/icons-material/Logout';
import { useState } from 'react';
import { useContext } from 'react';
import { AuthContext } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';

const UserMenu = () => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const { open, setOpen } = useGoogleConnection();
  const userName = ''
  const userImg = ''

  const handleOpenMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleCloseMenu = () => {
    setAnchorEl(null);
  };

  const { logoutUser } = useContext(AuthContext);

  const navigate = useNavigate();


  return (
    <Box>
      <Button
        color='inherit'
        // size="large"
        aria-label="Menú de usuario"
        aria-expanded={Boolean(anchorEl)}
        // aria-controls="menu-appbar"
        aria-haspopup="true"
        onClick={handleOpenMenu}
        startIcon={<Avatar src={userImg} />} // sx={{ width: 24, height: 24 }}
      >
        {userName}
      </Button>
      <Menu
        id="menu-appbar"
        anchorEl={anchorEl}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'left',
        }}
        keepMounted
        transformOrigin={{
          vertical: 'top',
          horizontal: 'left',
        }}
        open={Boolean(anchorEl)}
        onClose={handleCloseMenu}
        MenuListProps={{ sx: { minWidth: 220 } }}
      >
        <MenuItem onClick={() => { handleCloseMenu(); setOpen(true); }}>
          <ListItemIcon><GoogleIcon /></ListItemIcon>
          <Typography>Cuenta de Google</Typography>
        </MenuItem>
        <MenuItem onClick={() => {
          logoutUser();
          handleCloseMenu();
          navigate('/login');
        }}>
          <ListItemIcon>
            <LogoutIcon />
          </ListItemIcon>
          <Typography variant="inherit" noWrap>
            Salir
          </Typography>
        </MenuItem>
      </Menu>
      <Dialog open={open} onClose={() => { if (!googleBusy) setOpen(false); }} fullWidth maxWidth="sm" aria-labelledby="google-account-title">
        <DialogTitle id="google-account-title">Cuenta de Google</DialogTitle>
        <DialogContent>{open && <GoogleConnectionPanel onBusy={setGoogleBusy} />}</DialogContent>
        <DialogActions><Button disabled={googleBusy} onClick={() => setOpen(false)}>Cerrar</Button></DialogActions>
      </Dialog>
    </Box>
  )
}

export default UserMenu