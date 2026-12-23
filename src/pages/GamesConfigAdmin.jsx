import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, FormControlLabel, Grid,
  IconButton, Stack, Switch, TextField, Typography
} from '@mui/material';
import CasinoIcon from '@mui/icons-material/Casino';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveIcon from '@mui/icons-material/Save';
import { getApiBaseUrl, getApiHeaders } from '../utils/apiConfig';

const DEFAULT_PRIZES = [
  { id: 'p1', label: '5 Fun Pts', points: 5, weight: 40 },
  { id: 'p2', label: '10 Fun Pts', points: 10, weight: 30 },
  { id: 'p3', label: '20 Fun Pts', points: 20, weight: 18 },
  { id: 'p4', label: '50 Fun Pts', points: 50, weight: 9 },
  { id: 'p5', label: '100 Fun Pts', points: 100, weight: 3 },
];

export default function GamesConfigAdmin() {
  const [form, setForm] = useState({
    id: 'spin_wheel',
    is_enabled: true,
    banner_url: '',
    daily_free_spins: 3,
    daily_ad_spins: 2,
    prizes: DEFAULT_PRIZES,
  });
  const [status, setStatus] = useState({ type: '', text: '' });

  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch(`${getApiBaseUrl()}/api/admin/games/spin_wheel`, {
          headers: getApiHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) {
          setStatus({ type: 'error', text: json.error || 'Failed to load game settings.' });
        } else if (json.data) {
          const data = json.data;
          setForm({
            id: data.id,
            is_enabled: Boolean(data.is_enabled),
            banner_url: data.banner_url || '',
            daily_free_spins: data.daily_free_spins ?? 3,
            daily_ad_spins: data.daily_ad_spins ?? 2,
            prizes: Array.isArray(data.prizes) && data.prizes.length ? data.prizes : DEFAULT_PRIZES,
          });
        }
      } catch (err) {
        setStatus({ type: 'error', text: `Backend unreachable: ${err.message}` });
      }
    })();
  }, []);

  const totalWeight = form.prizes.reduce((acc, p) => acc + (Number(p.weight) || 0), 0);

  const updatePrize = (idx, key, value) => {
    setForm((prev) => ({
      ...prev,
      prizes: prev.prizes.map((p, i) => (i === idx ? { ...p, [key]: value } : p)),
    }));
  };

  const addPrize = () => {
    setForm((prev) => ({
      ...prev,
      prizes: [...prev.prizes, { id: `p${Date.now()}`, label: '15 Fun Pts', points: 15, weight: 5 }],
    }));
  };

  const removePrize = (idx) => {
    setForm((prev) => ({
      ...prev,
      prizes: prev.prizes.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async () => {
    if (form.banner_url && !form.banner_url.startsWith('https://')) {
      setStatus({ type: 'error', text: 'Banner URL must start with https://' });
      return;
    }
    if (totalWeight <= 0) {
      setStatus({ type: 'error', text: 'Total prize weight must be greater than 0.' });
      return;
    }
    const payload = {
      id: 'spin_wheel',
      is_enabled: Boolean(form.is_enabled),
      banner_url: form.banner_url.trim() || null,
      daily_free_spins: Math.max(0, Math.min(20, Number(form.daily_free_spins) || 0)),
      daily_ad_spins: Math.max(0, Math.min(10, Number(form.daily_ad_spins) || 0)),
      prizes: form.prizes.map((p) => ({
        id: String(p.id).trim(),
        label: String(p.label).trim().slice(0, 24),
        points: Math.max(0, Number(p.points) || 0),
        weight: Math.max(0, Number(p.weight) || 0),
      })),
      updated_at: new Date().toISOString(),
    };
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/games/spin_wheel`, {
        method: 'POST',
        headers: getApiHeaders(),
        body: JSON.stringify(payload),
      });
      const json = await resp.json();
      if (!resp.ok) setStatus({ type: 'error', text: json.error || 'Failed to save game settings.' });
      else setStatus({ type: 'success', text: 'Spin Wheel settings saved.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 920 }}>
      <Typography variant="h5" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }} mb={0.5}>
        <CasinoIcon color="primary" /> Games Hub Settings (Spin Wheel)
      </Typography>
      <Typography variant="body2" color="text.secondary" mb={3}>
        Cosmetic fun points only — isolated from wallets and withdrawals. Odds are computed live from weights.
      </Typography>

      {status.text && (
        <Alert severity={status.type || 'info'} sx={{ mb: 2 }} onClose={() => setStatus({ type: '', text: '' })}>
          {status.text}
        </Alert>
      )}

      <Card variant="outlined" sx={{ mb: 2.5 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, sm: 4 }}>
              <FormControlLabel
                control={<Switch checked={form.is_enabled} onChange={(e) => setForm({ ...form, is_enabled: e.target.checked })} />}
                label="Spin Wheel Enabled"
              />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField fullWidth type="number" label="Daily Free Spins" value={form.daily_free_spins} onChange={(e) => setForm({ ...form, daily_free_spins: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 6, sm: 4 }}>
              <TextField fullWidth type="number" label="Daily Ad Spins" value={form.daily_ad_spins} onChange={(e) => setForm({ ...form, daily_ad_spins: e.target.value })} />
            </Grid>
            <Grid size={{ xs: 12 }}>
              <TextField fullWidth label="Banner Image URL (https:// optional)" value={form.banner_url} onChange={(e) => setForm({ ...form, banner_url: e.target.value })} />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card variant="outlined">
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
            <Typography variant="subtitle1" fontWeight={700}>
              Prizes &amp; Odds (Total Weight: {totalWeight})
            </Typography>
            <Button size="small" startIcon={<AddIcon />} onClick={addPrize}>Add Prize</Button>
          </Stack>

          <Stack spacing={1.5}>
            {form.prizes.map((p, idx) => {
              const pct = totalWeight > 0 ? ((Number(p.weight) || 0) / totalWeight) * 100 : 0;
              return (
                <Grid container spacing={1.5} key={p.id || idx} alignItems="center">
                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField fullWidth size="small" label="Label" value={p.label} onChange={(e) => updatePrize(idx, 'label', e.target.value)} />
                  </Grid>
                  <Grid size={{ xs: 4, sm: 3 }}>
                    <TextField fullWidth size="small" type="number" label="Fun Pts" value={p.points} onChange={(e) => updatePrize(idx, 'points', e.target.value)} />
                  </Grid>
                  <Grid size={{ xs: 4, sm: 2.5 }}>
                    <TextField fullWidth size="small" type="number" label="Weight" value={p.weight} onChange={(e) => updatePrize(idx, 'weight', e.target.value)} />
                  </Grid>
                  <Grid size={{ xs: 3, sm: 1.5 }}>
                    <Typography variant="body2" fontWeight={700} color="primary">
                      {pct.toFixed(1)}%
                    </Typography>
                  </Grid>
                  <Grid size={{ xs: 1, sm: 1 }}>
                    <IconButton color="error" size="small" disabled={form.prizes.length <= 2} onClick={() => removePrize(idx)}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Grid>
                </Grid>
              );
            })}
          </Stack>

          <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave} sx={{ mt: 3 }}>
            Save Game Settings
          </Button>
        </CardContent>
      </Card>
    </Box>
  );
}
