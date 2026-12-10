import { createContext, PropsWithChildren, useContext, useState } from 'react';
import { AuthContext } from './AuthContext';

const GoogleConnectionContext = createContext({
  token: '', version: 0, open: false,
  setOpen: (_open: boolean) => {},
  connectionChanged: (_token: string) => {},
});

function UserGoogleConnection({ children }: PropsWithChildren) {
  const [token, setToken] = useState('');
  const [version, setVersion] = useState(0);
  const [open, setOpen] = useState(false);
  return <GoogleConnectionContext.Provider value={{ token, version, open, setOpen,
    connectionChanged: value => { setToken(value); setVersion(previous => previous + 1); },
  }}>{children}</GoogleConnectionContext.Provider>;
}

export function GoogleConnectionProvider({ children }: PropsWithChildren) {
  const { authUser, validateUser } = useContext(AuthContext);
  // Discard in-memory OAuth state and pending dialogs when the system user changes.
  const user = authUser || validateUser();
  return <UserGoogleConnection key={user?._id || 'signed-out'}>{children}</UserGoogleConnection>;
}

export const useGoogleConnection = () => useContext(GoogleConnectionContext);
