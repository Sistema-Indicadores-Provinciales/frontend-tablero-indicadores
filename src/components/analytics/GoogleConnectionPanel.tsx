import { useContext, useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Link, Stack, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import GoogleIcon from '@mui/icons-material/Google';
import { useGoogleConnection } from 'contexts/GoogleConnectionContext';
import { AuthContext } from 'contexts/AuthContext';
import { analytics, errorMessage } from 'config/Analytics';
import { authorizeGoogle, connectGoogle, disconnectGoogle, loadGoogleIdentity } from 'config/googleSheets';

interface Settings { client_id: string; public_access: boolean; persistent_available?: boolean; connected?: boolean; }
export default function GoogleConnectionPanel({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const { token, connectionChanged, setOpen } = useGoogleConnection();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const { profileType } = useContext(AuthContext);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [ready, setReady] = useState(false), [working, setWorking] = useState(false);
  const [error, setError] = useState(''), [settingsError, setSettingsError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => { onBusy(working); }, [working, onBusy]);
  const configuredId = settings?.client_id || import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || '';
  const isAdmin = profileType === 'ADMIN';
  const connected = !!token || !!settings?.connected;

  useEffect(() => {
    const controller = new AbortController();
    setSettingsError('');
    analytics.get<Settings>('/v2/google/status', { signal: controller.signal }).then(({ data }) => setSettings(data))
      .catch(e => { if (!controller.signal.aborted) setSettingsError(errorMessage(e)); });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    setReady(false);
    if (!configuredId) return;
    let active = true;
    loadGoogleIdentity().then(() => { if (active) setReady(true); }).catch(e => { if (active) setSettingsError(errorMessage(e)); });
    return () => { active = false; };
  }, [configuredId, retry]);

  const connect = () => {
    setError(''); setWorking(true);
    // Start consent directly inside the click, before any HTTP request.
    const persistent = settings?.persistent_available;
    (persistent ? authorizeGoogle(configuredId) : connectGoogle(configuredId)).then(async value => {
      if (!active.current) return;
      if (persistent) {
        const { data } = await analytics.post<Settings>('/v2/google/connect', { code: value, client_id: configuredId }, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
        if (!active.current) return;
        setSettings(data); connectionChanged('');
      } else {
        connectionChanged(value);
      }
    }).catch(e => { if (active.current) setError(errorMessage(e)); }).finally(() => { if (active.current) setWorking(false); });
  };
  const disconnect = async () => {
    setError(''); setWorking(true);
    try {
      const { data } = await analytics.delete<{ revoked: boolean }>('/v2/google/connection');
      if (!active.current) return;
      if (token) disconnectGoogle(token);
      connectionChanged(''); setSettings(prev => prev ? { ...prev, connected: false } : prev);
      if (!data.revoked) setError('Se desconectó del sistema. Google no respondió al quitar el permiso; podés retirarlo también desde tu cuenta Google.');
    } catch (e) { setError(errorMessage(e)); }
    finally { setWorking(false); }
  };
  return <Box component="section" aria-label="Google Sheets" sx={{ py: 1 }}>
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Typography variant="h6" component="h3" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><GoogleIcon color="secondary" /> Google Sheets</Typography>
        {connected && <Chip size="small" color="success" label="Cuenta conectada" />}
      </Stack>
      <Typography variant="body2">{connected ? 'Tu cuenta está disponible para las hojas privadas de tus secciones.' : 'Conectá la cuenta que tiene acceso a tus hojas privadas.'}</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" gap={1.5} flexWrap="wrap">
        {configuredId && !connected && <Button variant="contained" startIcon={<GoogleIcon />} disabled={!settings || !ready || working} onClick={connect}>{!ready ? 'Preparando Google…' : 'Conectar Google'}</Button>}
        {connected && <Button disabled={!settings || !ready || working} onClick={connect}>Cambiar / renovar cuenta</Button>}
        {connected && <Button disabled={working} onClick={disconnect}>Desconectar cuenta</Button>}
      </Stack>
      {settingsError && <Alert severity="warning" action={<Button onClick={() => setRetry(v => v + 1)}>Reintentar</Button>}>No se pudo preparar la conexión de cuentas Google. Podés seguir usando enlaces públicos.</Alert>}
      {settings && !configuredId && <Alert severity="info">
        El acceso a hojas privadas todavía no está habilitado. {isAdmin ? <Link component={RouterLink} to="/administracion/conexiones" onClick={() => setOpen(false)}>Habilitarlo desde Administración → Conexiones</Link> : 'Un administrador debe habilitarlo desde Administración → Conexiones.'}
      </Alert>}
      {settings?.persistent_available && <Typography variant="body2" color="text.secondary">La conexión se guarda para tu usuario y se mantiene al recargar o volver a ingresar. Podés desconectarla cuando quieras.</Typography>}
      {configuredId && settings && !settings.persistent_available && <Alert severity="info">La conexión actual dura mientras esta página esté abierta. {isAdmin ? <Link component={RouterLink} to="/administracion/conexiones" onClick={() => setOpen(false)}>Habilitar conexión permanente</Link> : 'Un administrador puede habilitar que tu cuenta quede conectada.'}</Alert>}
      <Typography variant="body2" color="text.secondary">Solo se lee la hoja. Los datos se consultan nuevamente al generar o actualizar los gráficos.</Typography>
    </Stack>
  </Box>;
}
