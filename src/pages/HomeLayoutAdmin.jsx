import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Card, CardContent, IconButton, MenuItem, Stack,
  Switch, TextField, Typography
} from '@mui/material';
import ViewAgendaIcon from '@mui/icons-material/ViewAgenda';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import SaveIcon from '@mui/icons-material/Save';
import { getApiBaseUrl, getApiHeaders } from '../utils/apiConfig';

const DEFAULT_SECTIONS = [
  { type: 'search_header', label: 'Search Header & Greeting', visible: true },
  { type: 'hero_section', label: 'Hero Profile Section', visible: true },
  { type: 'banner_carousel', label: 'Banner Carousel', visible: true },
  { type: 'balance_card', label: 'Balance Card', visible: true },
  { type: 'active_task_banner', label: 'Active Task Banner', visible: true },
  { type: 'quick_actions', label: 'Quick Actions Grid', visible: true },
  { type: 'stats_bento_grid', label: 'Stats Bento Grid', visible: true },
  { type: 'offer_cards', label: 'Highlight / Offer Cards', visible: true },
  { type: 'games_row', label: 'Games Hub Row', visible: true },
  { type: 'recent_activity', label: 'Recent Activity', visible: true },
  { type: 'bulker_card', label: 'Bulker Desk Card', visible: true },
  { type: 'referral_card', label: 'Referral Card', visible: true },
  { type: 'security_footer', label: 'Security Footer', visible: true },
];

const LABEL_MAP = Object.fromEntries(DEFAULT_SECTIONS.map((s) => [s.type, s.label]));

export default function HomeLayoutAdmin() {
  const [themes, setThemes] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  const [status, setStatus] = useState({ type: '', text: '' });

  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes`, {
          headers: getApiHeaders(),
        });
        const json = await resp.json();
        if (!resp.ok) {
          setStatus({ type: 'error', text: json.error || 'Failed to load themes.' });
          return;
        }
        const data = json.themes || [];
        setThemes(data);
        if (data.length) {
          setSelectedId(data[0].id);
          hydrateSections(data[0]);
        }
      } catch (err) {
        setStatus({ type: 'error', text: `Backend unreachable: ${err.message}` });
      }
    })();
  }, []);

  const hydrateSections = (themeRow) => {
    const raw = themeRow?.config?.home_layout?.sections;
    if (!Array.isArray(raw) || raw.length === 0) {
      setSections(DEFAULT_SECTIONS);
      return;
    }
    const mapped = raw
      .map((item) => {
        const type = typeof item === 'string' ? item : item?.type;
        if (!LABEL_MAP[type]) return null;
        return {
          type,
          label: LABEL_MAP[type],
          visible: typeof item === 'string' ? true : item?.visible !== false,
        };
      })
      .filter(Boolean);
    const seen = new Set(mapped.map((m) => m.type));
    const missing = DEFAULT_SECTIONS.filter((d) => !seen.has(d.type));
    setSections([...mapped, ...missing]);
  };

  const handleSelectTheme = (id) => {
    setSelectedId(id);
    const row = themes.find((t) => t.id === id);
    if (row) hydrateSections(row);
  };

  const move = (idx, dir) => {
    const next = [...sections];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    setSections(next);
  };

  const handleSave = async () => {
    const row = themes.find((t) => t.id === selectedId);
    if (!row) {
      setStatus({ type: 'error', text: 'Create or select a theme first in Remote App Themes.' });
      return;
    }
    const nextConfig = {
      ...(row.config || {}),
      home_layout: {
        ...(row.config?.home_layout || {}),
        sections: sections.map((s) => ({ type: s.type, visible: s.visible })),
      },
    };
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/admin/themes`, {
        method: 'POST',
        headers: getApiHeaders(),
        body: JSON.stringify({ ...row, config: nextConfig }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        setStatus({ type: 'error', text: json.error || 'Failed to save Home layout.' });
      } else {
        setStatus({ type: 'success', text: `Saved Home layout order for "${row.name}".` });
        setThemes((prev) => prev.map((t) => (t.id === row.id ? { ...t, config: nextConfig } : t)));
      }
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 820 }}>
      <Typography variant="h5" fontWeight={800} sx={{ display: 'flex', alignItems: 'center', gap: 1 }} mb={0.5}>
        <ViewAgendaIcon color="primary" /> Home Layout Ordering
      </Typography>
      <Typography variant="body2" color="text.secondary" mb={3}>
        Reorder and toggle allowlisted Home sections. Unknown types are ignored by the Android app.
      </Typography>

      {status.text && (
        <Alert severity={status.type || 'info'} sx={{ mb: 2 }} onClose={() => setStatus({ type: '', text: '' })}>
          {status.text}
        </Alert>
      )}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} mb={2}>
        <TextField select fullWidth label="Target Theme" value={selectedId} onChange={(e) => handleSelectTheme(e.target.value)}>
          {themes.map((t) => (
            <MenuItem key={t.id} value={t.id}>{t.name} ({t.is_active ? 'LIVE' : 'OFF'})</MenuItem>
          ))}
        </TextField>
        <Button variant="contained" startIcon={<SaveIcon />} onClick={handleSave} sx={{ minWidth: 160 }}>
          Save Order
        </Button>
      </Stack>

      <Card variant="outlined">
        <CardContent>
          <Stack spacing={1}>
            {sections.map((s, idx) => (
              <Box
                key={s.type}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  p: 1.2,
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: 'divider',
                  opacity: s.visible ? 1 : 0.55,
                }}
              >
                <Box>
                  <Typography fontWeight={600}>{idx + 1}. {s.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{s.type}</Typography>
                </Box>
                <Stack direction="row" alignItems="center" spacing={0.5}>
                  <IconButton size="small" disabled={idx === 0} onClick={() => move(idx, -1)}>
                    <ArrowUpwardIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" disabled={idx === sections.length - 1} onClick={() => move(idx, 1)}>
                    <ArrowDownwardIcon fontSize="small" />
                  </IconButton>
                  <Switch
                    checked={s.visible}
                    onChange={(e) => setSections((prev) => prev.map((it) => (it.type === s.type ? { ...it, visible: e.target.checked } : it)))}
                  />
                </Stack>
              </Box>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
