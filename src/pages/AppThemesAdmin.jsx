import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, Chip, Divider, FormControlLabel,
  Grid, MenuItem, Stack, Switch, TextField, Typography
} from '@mui/material';
import PaletteIcon from '@mui/icons-material/Palette';
import AddIcon from '@mui/icons-material/Add';
import SaveIcon from '@mui/icons-material/Save';
import PowerSettingsNewIcon from '@mui/icons-material/PowerSettingsNew';
import RestoreIcon from '@mui/icons-material/Restore';
import { supabaseSystem } from '../novairaDatabases';

const ANIMATION_OPTIONS = ['none', 'sparkles', 'confetti', 'diya'];

const EMPTY_FORM = {
  id: null,
  name: '',
  priority: 10,
  min_app_version: 1,
  schema_version: 1,
  is_active: false,
  is_default: false,
  is_kill_switch: false,
  start_at: '',
  end_at: '',
  config: {
    primary_color: '#7954E8',
    accent_color: '#A855F7',
    gradient_start: '#7954E8',
    gradient_end: '#087EFF',
    background_light: '#FFFFFF',
    background_dark: '#080B18',
    header_image_url: '',
    home_banner_url: '',
    greeting_text: '',
    festival_animation: 'none',
  },
};

function toLocalInput(iso) {
  if (!iso) return '';
  return iso.slice(0, 16);
}

function toUtcIso(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export default function AppThemesAdmin() {
  const [themes, setThemes] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [versionInfo, setVersionInfo] = useState({ themes_version: 0, kill_switch_active: false });
  const [status, setStatus] = useState({ type: '', text: '' });
  const [loading, setLoading] = useState(false);

  const loadThemes = async () => {
    setLoading(true);
    const [{ data, error }, { data: ver }] = await Promise.all([
      supabaseSystem.from('app_themes').select('*').order('priority', { ascending: false }).order('updated_at', { ascending: false }),
      supabaseSystem.from('app_config_version').select('*').eq('id', 1).maybeSingle(),
    ]);
    if (error) {
      setStatus({ type: 'error', text: error.message });
    } else {
      setThemes(data || []);
    }
    if (ver) setVersionInfo(ver);
    setLoading(false);
  };

  useEffect(() => {
    loadThemes();
  }, []);

  const updateConfig = (key, value) => {
    setForm((prev) => ({
      ...prev,
      config: { ...prev.config, [key]: value },
    }));
  };

  const selectTheme = (row) => {
    setForm({
      id: row.id,
      name: row.name || '',
      priority: row.priority ?? 0,
      min_app_version: row.min_app_version ?? 1,
      schema_version: row.schema_version ?? 1,
      is_active: Boolean(row.is_active),
      is_default: Boolean(row.is_default),
      is_kill_switch: Boolean(row.is_kill_switch),
      start_at: toLocalInput(row.start_at),
      end_at: toLocalInput(row.end_at),
      config: {
        ...EMPTY_FORM.config,
        ...(row.config || {}),
      },
    });
    setStatus({ type: '', text: '' });
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setStatus({ type: 'error', text: 'Theme name is required.' });
      return;
    }
    for (const urlKey of ['header_image_url', 'home_banner_url']) {
      const val = (form.config[urlKey] || '').trim();
      if (val && !val.startsWith('https://')) {
        setStatus({ type: 'error', text: `${urlKey} must start with https://` });
        return;
      }
    }

    const payload = {
      name: form.name.trim(),
      priority: Number(form.priority) || 0,
      min_app_version: Number(form.min_app_version) || 1,
      schema_version: Number(form.schema_version) || 1,
      is_active: Boolean(form.is_active),
      is_default: Boolean(form.is_default),
      is_kill_switch: Boolean(form.is_kill_switch),
      start_at: toUtcIso(form.start_at),
      end_at: toUtcIso(form.end_at),
      config: form.config,
      updated_at: new Date().toISOString(),
    };

    const res = form.id
      ? await supabaseSystem.from('app_themes').update(payload).eq('id', form.id).select().single()
      : await supabaseSystem.from('app_themes').insert([payload]).select().single();

    if (res.error) {
      setStatus({ type: 'error', text: res.error.message });
    } else {
      setStatus({ type: 'success', text: `Saved "${res.data.name}" successfully.` });
      await loadThemes();
      selectTheme(res.data);
    }
  };

  const toggleActive = async (row, nextActive) => {
    const { error } = await supabaseSystem
      .from('app_themes')
      .update({ is_active: nextActive, updated_at: new Date().toISOString() })
      .eq('id', row.id);
    if (error) {
      setStatus({ type: 'error', text: error.message });
    } else {
      setStatus({ type: 'success', text: `${row.name} ${nextActive ? 'published' : 'deactivated'}.` });
      loadThemes();
    }
  };

  const rollbackTo = async (row) => {
    // Deactivate other non-kill-switch themes and activate this selected previous version
    const { error: offErr } = await supabaseSystem
      .from('app_themes')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .neq('id', row.id)
      .eq('is_kill_switch', false);
    if (offErr) {
      setStatus({ type: 'error', text: offErr.message });
      return;
    }
    await toggleActive(row, true);
  };

  const toggleKillSwitch = async () => {
    const existing = themes.find((t) => t.is_kill_switch);
    if (existing) {
      await toggleActive(existing, !existing.is_active);
    } else {
      const { error } = await supabaseSystem.from('app_themes').insert([{
        name: 'Emergency Kill Switch',
        priority: 9999,
        is_active: true,
        is_default: false,
        is_kill_switch: true,
        config: {},
      }]);
      if (error) setStatus({ type: 'error', text: error.message });
      else {
        setStatus({ type: 'warning', text: 'Kill switch activated — app reverted to bundled default theme.' });
        loadThemes();
      }
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={2} mb={3}>
        <Box>
          <Typography variant="h5" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <PaletteIcon color="primary" /> Remote App Themes
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Config Version: <b>v{versionInfo.themes_version}</b> · Priority: Kill Switch &gt; Festival &gt; Default &gt; Bundled
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant={versionInfo.kill_switch_active ? 'contained' : 'outlined'}
            color="error"
            startIcon={<PowerSettingsNewIcon />}
            onClick={toggleKillSwitch}
          >
            {versionInfo.kill_switch_active ? 'Disable Kill Switch' : 'Activate Kill Switch'}
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setForm(EMPTY_FORM)}>
            New Theme
          </Button>
        </Stack>
      </Stack>

      {status.text && (
        <Alert severity={status.type || 'info'} sx={{ mb: 2 }} onClose={() => setStatus({ type: '', text: '' })}>
          {status.text}
        </Alert>
      )}

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={1.5}>
                Saved Themes ({loading ? '...' : themes.length})
              </Typography>
              <Stack spacing={1.2}>
                {themes.map((t) => (
                  <Box
                    key={t.id}
                    sx={{
                      p: 1.5,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: form.id === t.id ? 'primary.main' : 'divider',
                      cursor: 'pointer',
                    }}
                    onClick={() => selectTheme(t)}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Box>
                        <Typography fontWeight={700}>{t.name}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          Priority {t.priority} · Min v{t.min_app_version}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={0.5}>
                        {t.is_kill_switch && <Chip label="KILL" color="error" size="small" />}
                        {t.is_default && <Chip label="DEFAULT" color="info" size="small" />}
                        <Chip label={t.is_active ? 'LIVE' : 'OFF'} color={t.is_active ? 'success' : 'default'} size="small" />
                      </Stack>
                    </Stack>
                    <Stack direction="row" spacing={1} mt={1}>
                      <Button size="small" onClick={(e) => { e.stopPropagation(); toggleActive(t, !t.is_active); }}>
                        {t.is_active ? 'Deactivate' : 'Publish'}
                      </Button>
                      {!t.is_kill_switch && (
                        <Button size="small" startIcon={<RestoreIcon />} onClick={(e) => { e.stopPropagation(); rollbackTo(t); }}>
                          Rollback here
                        </Button>
                      )}
                    </Stack>
                  </Box>
                ))}
                {!loading && themes.length === 0 && (
                  <Typography variant="body2" color="text.secondary">No themes created yet.</Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 7 }}>
          <Card variant="outlined">
            <CardContent>
              <Typography variant="subtitle1" fontWeight={700} mb={2}>
                {form.id ? `Edit: ${form.name}` : 'Create New Theme'}
              </Typography>

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth label="Theme Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 6, sm: 3 }}>
                  <TextField fullWidth type="number" label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 6, sm: 3 }}>
                  <TextField fullWidth type="number" label="Min App Ver" value={form.min_app_version} onChange={(e) => setForm({ ...form, min_app_version: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth type="datetime-local" label="Start (UTC)" InputLabelProps={{ shrink: true }} value={form.start_at} onChange={(e) => setForm({ ...form, start_at: e.target.value })} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth type="datetime-local" label="End (UTC)" InputLabelProps={{ shrink: true }} value={form.end_at} onChange={(e) => setForm({ ...form, end_at: e.target.value })} />
                </Grid>

                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField fullWidth type="color" label="Primary Color" value={form.config.primary_color} onChange={(e) => updateConfig('primary_color', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField fullWidth type="color" label="Gradient Start" value={form.config.gradient_start} onChange={(e) => updateConfig('gradient_start', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 6, sm: 4 }}>
                  <TextField fullWidth type="color" label="Gradient End" value={form.config.gradient_end} onChange={(e) => updateConfig('gradient_end', e.target.value)} />
                </Grid>

                <Grid size={{ xs: 12, sm: 8 }}>
                  <TextField fullWidth label="Greeting Text (max 80 chars)" value={form.config.greeting_text} onChange={(e) => updateConfig('greeting_text', e.target.value.slice(0, 80))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField select fullWidth label="Animation" value={form.config.festival_animation} onChange={(e) => updateConfig('festival_animation', e.target.value)}>
                    {ANIMATION_OPTIONS.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}
                  </TextField>
                </Grid>

                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth label="Home Banner Image URL (https://)" value={form.config.home_banner_url} onChange={(e) => updateConfig('home_banner_url', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth label="Header Image URL (https://)" value={form.config.header_image_url} onChange={(e) => updateConfig('header_image_url', e.target.value)} />
                </Grid>
              </Grid>

              <Divider sx={{ my: 2 }} />

              <Typography variant="caption" color="text.secondary" display="block" mb={1}>
                Live Preview
              </Typography>
              <Box
                sx={{
                  p: 2,
                  borderRadius: 3,
                  color: '#fff',
                  background: `linear-gradient(135deg, ${form.config.gradient_start}, ${form.config.gradient_end})`,
                  mb: 2,
                }}
              >
                <Typography fontWeight={800}>{form.name || 'Novaira Theme Preview'}</Typography>
                <Typography variant="body2" sx={{ opacity: 0.9 }}>
                  {form.config.greeting_text || 'Welcome back to Novaira Earn & Grow'}
                </Typography>
              </Box>

              <Stack direction="row" flexWrap="wrap" spacing={2} mb={2}>
                <FormControlLabel control={<Switch checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />} label="Published (Active)" />
                <FormControlLabel control={<Switch checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />} label="Default Theme" />
              </Stack>

              <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave}>
                Save Theme
              </Button>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
