import Toolbar from '@mui/material/Toolbar';
import IconButton from '@mui/material/IconButton';
import MenuIcon from '@mui/icons-material/Menu';
import AppBar from 'styled-components/base/AppBar';
import ThemeToggle from './ThemeToggle';
import { navbarBackground } from 'config/constants';
import UserMenu from './UserMenu';
import NavbarTitle from './NavbarTitle';

interface propTypes {
  open: boolean
  handleOpen: () => void
}

const NavBar = ({ open, handleOpen }: propTypes) => {

  return (
    <AppBar position="fixed" style={navbarBackground} open={open} >
      <Toolbar > {/* variant="dense" */}
        <IconButton aria-label="Abrir menú" color="inherit" onClick={handleOpen} edge="start" sx={{ mr: 2, ...(open && { display: 'none' }) }}>
          <MenuIcon />
        </IconButton>
        <NavbarTitle />
        <ThemeToggle />
        <UserMenu />
      </Toolbar>
    </AppBar>
  )
}

export default NavBar
