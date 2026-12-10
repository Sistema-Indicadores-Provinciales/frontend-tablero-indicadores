import { useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { isAxiosError } from 'axios';
import { errorMessage } from 'config/Analytics';
import { useGoogleConnection } from 'contexts/GoogleConnectionContext';

export default function GoogleSheetSource({ busy, onUseSheet }: {
  busy: boolean; onUseSheet: (url: string, token: string) => Promise<void>;
}) {
  const { token, setOpen } = useGoogleConnection();
  const [url, setUrl] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [needsAccount, setNeedsAccount] = useState(false);
  const useLink = async () => {
    setWorking(true); setError(''); setNeedsAccount(false);
    try { await onUseSheet(url.trim(), token); }
    catch (cause) {
      setError(errorMessage(cause));
      setNeedsAccount(!url.includes('/d/e/') && isAxiosError(cause) && cause.response?.status === 409);
    } finally { setWorking(false); }
  };
  return <Box component="section" aria-label="Google Sheets" sx={{ mt: 2 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} gap={1} alignItems="stretch">
      <TextField label="Enlace de Google Sheets" value={url} onChange={event => { setUrl(event.target.value); setError(''); setNeedsAccount(false); }}
        placeholder="Pegá aquí el enlace de tu hoja" fullWidth size="small" disabled={busy || working} />
      <Button variant="outlined" sx={{ flexShrink: 0 }} disabled={busy || working || !url.trim()} onClick={useLink}>{working ? 'Cargando…' : 'Usar hoja'}</Button>
    </Stack>
    <Typography variant="caption" color="text.secondary">Hojas privadas: conectá Google desde el menú de tu usuario. Los enlaces públicos no necesitan conexión.</Typography>
    {error && <Alert severity="warning" sx={{ mt: 1 }} action={needsAccount && <Button onClick={() => setOpen(true)}>Cuenta de Google</Button>}>{error}</Alert>}
  </Box>;
}
