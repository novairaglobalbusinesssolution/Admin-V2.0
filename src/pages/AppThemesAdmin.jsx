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
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteIcon from '@mui/icons-material/Delete';
import { getApiBaseUrl, getApiHeaders } from '../utils/apiConfig';

const ANIMATION_OPTIONS = ['none', 'snow', 'sparkles', 'confetti', 'diya'];

const THEME_PRESETS = [
  {
    key: 'default',
    label: 'Novaira Default',
    emoji: '💜',
    name: 'Novaira Default',
    config: {
      primary_color: '#7954E8',
      accent_color: '#A855F7',
      gradient_start: '#7954E8',
      gradient_end: '#087EFF',
      background_light: '#FFFFFF',
      background_dark: '#080B18',
      greeting_text: 'Welcome back to Novaira!',
      festival_animation: 'none',
    },
  },
  {
    key: 'christmas',
    label: 'Christmas',
    emoji: '🎄',
    name: 'Christmas Festival',
    config: {
      primary_color: '#C81E3A',
      accent_color: '#16A34A',
      gradient_start: '#C81E3A',
      gradient_end: '#0F5132',
      background_light: '#FFF8F8',
      background_dark: '#140B0E',
      greeting_text: 'Merry Christmas! Enjoy festive rewards',
      festival_animation: 'confetti',
    },
  },
  {
    key: 'winter',
    label: 'Winter Snow',
    emoji: '❄️',
    name: 'Winter Special',
    config: {
      primary_color: '#0284C7',
      accent_color: '#38BDF8',
      gradient_start: '#0EA5E9',
      gradient_end: '#1E3A8A',
      background_light: '#F4FAFF',
      background_dark: '#07111F',
      greeting_text: 'Winter vibes on Novaira!',
      festival_animation: 'snow',
    },
  },
  {
    key: 'diwali',
    label: 'Diwali',
    emoji: '🪔',
    name: 'Diwali Celebration',
    config: {
      primary_color: '#EA580C',
      accent_color: '#F59E0B',
      gradient_start: '#EA580C',
      gradient_end: '#7C2D12',
      background_light: '#FFFBF5',
      background_dark: '#1A0E08',
      greeting_text: 'Happy Diwali! Shine bright today',
      festival_animation: 'diya',
      seasonal_mode: 'DEFAULT',
      snow_effect_enabled: false,
      aurora_enabled: false,
      twinkle_enabled: true,
    },
  },
  {
    key: 'durga_puja',
    label: 'Durga Puja',
    emoji: '🌺',
    name: 'Durga Puja',
    config: {
      primary_color: '#C2410C',
      accent_color: '#F59E0B',
      gradient_start: '#991B1B',
      gradient_end: '#EA580C',
      background_light: '#FFF8F2',
      background_dark: '#1A0B0A',
      greeting_text: 'Shubho Sharodiya!',
      festival_animation: 'diya',
      seasonal_mode: 'DEFAULT',
      snow_effect_enabled: false,
      aurora_enabled: false,
      twinkle_enabled: true,
    },
  },
  {
    key: 'new_year',
    label: 'New Year',
    emoji: '🎉',
    name: 'New Year Special',
    config: {
      primary_color: '#D97706',
      accent_color: '#FBBF24',
      gradient_start: '#1E1B4B',
      gradient_end: '#D97706',
      background_light: '#FFFDF7',
      background_dark: '#09091A',
      greeting_text: 'Happy New Year! Let us grow together',
      festival_animation: 'confetti',
    },
  },
  {
    key: 'clean_blue',
    label: 'Clean Blue',
    emoji: '💠',
    name: 'Novaira Clean Blue',
    config: {
      primary_color: '#0077C8',
      accent_color: '#00A8E8',
      gradient_start: '#00A8E8',
      gradient_end: '#002970',
      background_light: '#F5F9FC',
      background_dark: '#06111F',
      greeting_text: 'Explore tasks, rewards & games',
      festival_animation: 'none',
    },
  },
];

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
    bg_image_url: '',
    zone_title: 'Christmas Zone',
    zone_subtitle: 'Free to play · Spin Wheel & festive fun points',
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
  const [previewDark, setPreviewDark] = useState(true);

  const loadThemes = async () => {
    setLoading(true);
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes`, {
        headers: getApiHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setStatus({ type: 'error', text: json.error || 'Failed to load themes.' });
      } else {
        setThemes(json.themes || []);
        if (json.version) setVersionInfo(json.version);
      }
    } catch (err) {
      setStatus({ type: 'error', text: `Backend unreachable: ${err.message}` });
    }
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

    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes`, {
        method: 'POST',
        headers: getApiHeaders(),
        body: JSON.stringify({ ...payload, id: form.id || undefined }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setStatus({ type: 'error', text: json.error || 'Failed to save theme.' });
      } else {
        setStatus({ type: 'success', text: `Saved "${json.data.name}" successfully.` });
        await loadThemes();
        selectTheme(json.data);
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const toggleActive = async (row, nextActive) => {
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes/${row.id}/active`, {
        method: 'PATCH',
        headers: getApiHeaders(),
        body: JSON.stringify({ is_active: nextActive }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setStatus({ type: 'error', text: json.error || 'Failed to update theme.' });
      } else {
        setStatus({ type: 'success', text: `${row.name} ${nextActive ? 'published' : 'deactivated'}.` });
        loadThemes();
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const rollbackTo = async (row) => {
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes/${row.id}/rollback`, {
        method: 'POST',
        headers: getApiHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setStatus({ type: 'error', text: json.error || 'Rollback failed.' });
      } else {
        setStatus({ type: 'success', text: `Rolled back to "${row.name}".` });
        loadThemes();
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const duplicateTheme = async (row) => {
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes/${row.id}/duplicate`, {
        method: 'POST',
        headers: getApiHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) setStatus({ type: 'error', text: json.error || 'Duplicate failed.' });
      else {
        setStatus({ type: 'success', text: `Duplicated "${row.name}" as draft.` });
        loadThemes();
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const deleteDraft = async (row) => {
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes/${row.id}`, {
        method: 'DELETE',
        headers: getApiHeaders(),
      });
      const json = await resp.json();
      if (!resp.ok) setStatus({ type: 'error', text: json.error || 'Delete failed.' });
      else {
        setStatus({ type: 'success', text: `Deleted draft "${row.name}".` });
        if (form.id === row.id) setForm(EMPTY_FORM);
        loadThemes();
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const toggleKillSwitch = async () => {
    const existing = themes.find((t) => t.is_kill_switch);
    if (existing) {
      await toggleActive(existing, !existing.is_active);
    } else {
      try {
        const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes`, {
          method: 'POST',
          headers: getApiHeaders(),
          body: JSON.stringify({
            name: 'Emergency Kill Switch',
            priority: 9999,
            is_active: true,
            is_default: false,
            is_kill_switch: true,
            config: {},
          }),
        });
        const json = await resp.json();
        if (!resp.ok) setStatus({ type: 'error', text: json.error || 'Failed to activate kill switch.' });
        else {
          setStatus({ type: 'warning', text: 'Kill switch activated — app reverted to bundled default theme.' });
          loadThemes();
        }
      } catch (err) {
        setStatus({ type: 'error', text: err.message });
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

      <Card variant="outlined" sx={{ mb: 2.5 }}>
        <CardContent>
          <Typography variant="subtitle1" fontWeight={700} mb={1}>
            1-Click Festival Presets (Easy Design)
          </Typography>
          <Typography variant="body2" color="text.secondary" mb={1.5}>
            Click any preset to auto-fill colors, gradient, greeting &amp; animation — then click <b>Save Theme</b> &amp; <b>Publish</b>.
          </Typography>
          <Grid container spacing={1.5}>
            {THEME_PRESETS.map((preset) => (
              <Grid size={{ xs: 6, sm: 4, md: 2 }} key={preset.key}>
                <Box
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      name: preset.name,
                      priority: preset.key === 'default' ? 0 : 20,
                      is_default: preset.key === 'default',
                      config: { ...prev.config, ...preset.config },
                    }));
                    setStatus({ type: 'info', text: `Loaded "${preset.label}" preset — click Save Theme to apply.` });
                  }}
                  sx={{
                    p: 1.5,
                    borderRadius: 2.5,
                    color: '#fff',
                    cursor: 'pointer',
                    background: `linear-gradient(135deg, ${preset.config.gradient_start}, ${preset.config.gradient_end})`,
                    transition: 'transform 0.15s ease',
                    '&:hover': { transform: 'translateY(-2px)' },
                  }}
                >
                  <Typography fontSize={20} lineHeight={1.2}>{preset.emoji}</Typography>
                  <Typography variant="caption" fontWeight={800} display="block" mt={0.5}>
                    {preset.label}
                  </Typography>
                </Box>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>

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
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" mt={1}>
                      <Button size="small" onClick={(e) => { e.stopPropagation(); toggleActive(t, !t.is_active); }}>
                        {t.is_active ? 'Deactivate' : 'Publish'}
                      </Button>
                      {!t.is_kill_switch && (
                        <>
                          <Button size="small" startIcon={<RestoreIcon />} onClick={(e) => { e.stopPropagation(); rollbackTo(t); }}>
                            Rollback
                          </Button>
                          <Button size="small" startIcon={<ContentCopyIcon />} onClick={(e) => { e.stopPropagation(); duplicateTheme(t); }}>
                            Copy
                          </Button>
                        </>
                      )}
                      {!t.is_active && !t.is_default && !t.is_kill_switch && (
                        <Button size="small" color="error" startIcon={<DeleteIcon />} onClick={(e) => { e.stopPropagation(); deleteDraft(t); }}>
                          Delete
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

                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth label="Home Hero Banner (Video .mp4 / GIF / Image URL https://)" placeholder="https://your-cdn.com/winter-banner.mp4" value={form.config.home_banner_url} onChange={(e) => updateConfig('home_banner_url', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth type="number" label="Banner Card Height (dp, 100–300)" inputProps={{ min: 100, max: 300 }} value={form.config.banner_height_dp ?? 156} onChange={(e) => updateConfig('banner_height_dp', Number(e.target.value) || 156)} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth label="Header Background Image / GIF URL (https://)" placeholder="https://your-cdn.com/header-bg.gif" value={form.config.header_image_url} onChange={(e) => updateConfig('header_image_url', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth label="Full-Page Background Image / GIF URL (https://)" placeholder="https://your-cdn.com/winter-snow-bg.gif" value={form.config.bg_image_url || ''} onChange={(e) => updateConfig('bg_image_url', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <TextField fullWidth label="Card Background Texture / Image URL (https:// optional)" placeholder="https://your-cdn.com/frosted-card-bg.webp" value={form.config.card_bg_image_url || ''} onChange={(e) => updateConfig('card_bg_image_url', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth label="Seasonal Zone Name (replaces Games Hub)" placeholder="Christmas Zone" value={form.config.zone_title || ''} onChange={(e) => updateConfig('zone_title', e.target.value.slice(0, 40))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth label="Zone Subtitle" placeholder="Free to play · Spin Wheel & fun" value={form.config.zone_subtitle || ''} onChange={(e) => updateConfig('zone_subtitle', e.target.value.slice(0, 80))} />
                </Grid>
              </Grid>

              <Divider sx={{ my: 2 }} />

              <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1.5}>
                <Typography variant="subtitle2" fontWeight={700}>
                  Real-Time Mobile Preview (In-App Look)
                </Typography>
                <FormControlLabel
                  control={<Switch size="small" checked={previewDark} onChange={(e) => setPreviewDark(e.target.checked)} />}
                  label={previewDark ? 'Dark Mode' : 'Light Mode'}
                />
              </Stack>

              <Box
                sx={{
                  mx: 'auto',
                  maxWidth: 320,
                  borderRadius: '28px',
                  border: '6px solid',
                  borderColor: previewDark ? '#1e293b' : '#cbd5e1',
                  overflow: 'hidden',
                  bgcolor: previewDark ? (form.config.background_dark || '#080B18') : (form.config.background_light || '#FFFFFF'),
                  color: previewDark ? '#F8FAFC' : '#0F172A',
                  boxShadow: '0 20px 40px rgba(0,0,0,0.28)',
                  mb: 2.5,
                }}
              >
                {/* Mock Header (updates live with header_image_url & primary_color) */}
                <Box
                  sx={{
                    p: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    position: 'relative',
                    backgroundImage: form.config.header_image_url ? `url(${form.config.header_image_url})` : 'none',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    borderBottom: '1px solid',
                    borderColor: previewDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
                  }}
                >
                  {form.config.header_image_url && (
                    <Box sx={{ position: 'absolute', inset: 0, bgcolor: previewDark ? 'rgba(0,0,0,0.52)' : 'rgba(0,0,0,0.35)' }} />
                  )}
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ position: 'relative', zIndex: 1 }}>
                    <Box
                      sx={{
                        width: 28,
                        height: 28,
                        borderRadius: '8px',
                        bgcolor: '#021430',
                        border: `1.5px solid ${form.config.primary_color}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#fff',
                        fontSize: 12,
                        fontWeight: 900,
                      }}
                    >
                      N
                    </Box>
                    <Box>
                      <Typography fontSize={9} sx={{ opacity: 0.78, color: form.config.header_image_url ? '#fff' : 'inherit' }}>
                        Novaira Global
                      </Typography>
                      <Typography fontSize={12} fontWeight={800} sx={{ lineHeight: 1.1, color: form.config.header_image_url ? '#fff' : 'inherit' }}>
                        Home
                      </Typography>
                    </Box>
                  </Stack>
                  <Stack direction="row" spacing={0.5} sx={{ position: 'relative', zIndex: 1 }}>
                    <Box sx={{ width: 22, height: 22, borderRadius: '50%', bgcolor: 'rgba(128,128,128,0.22)' }} />
                    <Box sx={{ width: 22, height: 22, borderRadius: '50%', bgcolor: form.config.primary_color }} />
                  </Stack>
                </Box>

                {/* Mock Content Body */}
                <Box sx={{ p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.2 }}>
                  {/* Greeting chip */}
                  {form.config.greeting_text && (
                    <Box
                      sx={{
                        px: 1.2,
                        py: 0.6,
                        borderRadius: 1.5,
                        fontSize: 10,
                        fontWeight: 700,
                        background: `linear-gradient(90deg, ${form.config.gradient_start}26, ${form.config.gradient_end}18)`,
                      }}
                    >
                      ✨ {form.config.greeting_text}
                    </Box>
                  )}

                  {/* Search */}
                  <Box
                    sx={{
                      px: 1.2,
                      py: 0.6,
                      borderRadius: 3,
                      fontSize: 10,
                      opacity: 0.65,
                      border: '1px solid',
                      borderColor: previewDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
                    }}
                  >
                    🔍 Search tasks, wallet, games...
                  </Box>

                  {/* Banner Carousel */}
                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: 2.5,
                      color: '#fff',
                      minHeight: 74,
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      backgroundImage: form.config.home_banner_url
                        ? `linear-gradient(90deg, rgba(0,0,0,0.6), rgba(0,0,0,0.2)), url(${form.config.home_banner_url})`
                        : `linear-gradient(135deg, ${form.config.gradient_start}, ${form.config.gradient_end})`,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                  >
                    <Typography fontSize={12} fontWeight={800}>{form.name || 'Novaira Featured'}</Typography>
                    <Typography fontSize={9.5} sx={{ opacity: 0.9 }}>
                      Animation: {form.config.festival_animation}
                    </Typography>
                  </Box>

                  {/* Quick Actions Grid */}
                  <Grid container spacing={0.8}>
                    {['Tasks', 'My Tasks', 'Withdraw', 'Refer'].map((lbl) => (
                      <Grid size={{ xs: 3 }} key={lbl}>
                        <Box
                          sx={{
                            p: 0.7,
                            borderRadius: 2,
                            textAlign: 'center',
                            border: '1px solid',
                            borderColor: previewDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
                          }}
                        >
                          <Box
                            sx={{
                              width: 22,
                              height: 22,
                              mx: 'auto',
                              mb: 0.3,
                              borderRadius: '7px',
                              bgcolor: `${form.config.primary_color}24`,
                            }}
                          />
                          <Typography fontSize={8.5} fontWeight={700}>{lbl}</Typography>
                        </Box>
                      </Grid>
                    ))}
                  </Grid>

                  {/* Games Hub Row */}
                  <Box
                    sx={{
                      p: 1,
                      borderRadius: 2,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      border: '1px solid',
                      borderColor: previewDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)',
                    }}
                  >
                    <Box>
                      <Typography fontSize={10.5} fontWeight={800}>🎰 Spin Wheel</Typography>
                      <Typography fontSize={8.5} sx={{ opacity: 0.7 }}>Free to play · Fun points</Typography>
                    </Box>
                    <Box sx={{ px: 1, py: 0.3, borderRadius: 2, fontSize: 9, fontWeight: 800, color: '#fff', bgcolor: form.config.primary_color }}>
                      Play
                    </Box>
                  </Box>
                </Box>
              </Box>

              <Stack direction="row" flexWrap="wrap" spacing={2} mb={2}>
                <FormControlLabel control={<Switch checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />} label="Published (Active)" />
                <FormControlLabel control={<Switch checked={form.is_default} onChange={(e) => setForm({ ...form, is_default: e.target.checked })} />} label="Default Theme" />
                <FormControlLabel control={<Switch checked={Boolean(form.config.snow_effect_enabled)} onChange={(e) => updateConfig('snow_effect_enabled', e.target.checked)} />} label="❄️ Full-Screen Snowfall" />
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
