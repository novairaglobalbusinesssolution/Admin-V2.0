import { useState, useEffect, useMemo, Fragment } from 'react';
import {
  Box, Typography, Paper, TextField, Button,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Checkbox, Chip, IconButton, useTheme, Snackbar, Alert, CircularProgress,
  Tooltip, Divider, InputAdornment, Tabs, Tab, Card, CardContent, Grid,
  LinearProgress, Stack, Collapse, ToggleButtonGroup, ToggleButton
} from '@mui/material';
import { supabase } from '../supabaseClient';
import { getApiBaseUrl, getApiHeaders } from '../utils/apiConfig';
import {
  matchMembersAgainstReviews,
  calculateMemberEconomics,
  syncAppLiveSubmissions
} from '../utils/liveMatchingUtils';
import Swal from 'sweetalert2';

// Icons
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp';
import DoneAllIcon from '@mui/icons-material/DoneAll';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import PlaylistAddCheckIcon from '@mui/icons-material/PlaylistAddCheck';
import TableChartIcon from '@mui/icons-material/TableChart';
import MonetizationOnIcon from '@mui/icons-material/MonetizationOn';

export default function BulkAutomaticLiveList() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [extractingMissing, setExtractingMissing] = useState(false);

  // Core data: array of app bundles
  const [appBundles, setAppBundles] = useState([]);
  const [bulkerDesksList, setBulkerDesksList] = useState([]);
  const [selectedAppIds, setSelectedAppIds] = useState([]); // app.id list checked for bulk submit
  const [expandedAppIds, setExpandedAppIds] = useState({}); // { [appId]: boolean }

  // Filters & controls
  const [activeTab, setActiveTab] = useState(0); // 0: Ready (Sheet + Reviews), 1: All Pending, 2: Missing/Empty Sheet
  const [matchThreshold, setMatchThreshold] = useState(80); // 80 or 100
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  // Bulk execution progress
  const [progressState, setProgressState] = useState({
    active: false,
    current: 0,
    total: 0,
    currentLabel: '',
    results: []
  });

  const [snack, setSnack] = useState({ open: false, message: '', severity: 'success' });

  const formatKolkataDate = (dateString) => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' });
    } catch {
      return String(dateString);
    }
  };

  /**
   * Fetch all pending apps ('Under Review' submissions) + their Excel/Google Sheet reviews in batch
   */
  const loadPendingAppsAndSheets = async (thresholdOverride = matchThreshold) => {
    setLoading(true);
    try {
      // 1. Find all app_ids that currently have at least one 'Under Review' submission
      const { data: pendingRows, error: pendErr } = await supabase
        .from('review_submit_data')
        .select('app_id')
        .eq('status', 'Under Review');

      if (pendErr) throw pendErr;

      const pendingAppIds = [...new Set((pendingRows || []).map(r => r.app_id).filter(Boolean))];

      if (pendingAppIds.length === 0) {
        setAppBundles([]);
        setSelectedAppIds([]);
        setLoading(false);
        return;
      }

      // 2. Fetch apps, all submissions for those apps, bulker desks, and acceptances
      const [appsRes, subsRes, desksRes, accRes] = await Promise.all([
        supabase.from('apps').select('*').in('id', pendingAppIds).order('task_id', { ascending: false }),
        supabase.from('review_submit_data').select('*').in('app_id', pendingAppIds).order('submitted_at', { ascending: true }),
        supabase.from('bulker_desks').select('id, bulker_id, full_name, account_type'),
        supabase.from('bulker_app_acceptances').select('app_id, bulker_id, assigned_amount, member_amount, status').in('app_id', pendingAppIds)
      ]);

      if (appsRes.error) throw appsRes.error;
      if (subsRes.error) throw subsRes.error;

      const apps = appsRes.data || [];
      const allSubs = subsRes.data || [];
      const loadedDesks = desksRes.data || [];
      const loadedAcceptances = accRes.data || [];

      setBulkerDesksList(loadedDesks);

      // 3. Fetch earner profile names in batch
      const earnerIds = [...new Set(allSubs.map(s => s.earner_id).filter(Boolean))];
      const nameMap = {};
      for (let i = 0; i < earnerIds.length; i += 200) {
        const chunk = earnerIds.slice(i, i + 200);
        const { data: profData } = await supabase
          .from('profiles')
          .select('earner_id, first_name, last_name')
          .in('earner_id', chunk);
        (profData || []).forEach(p => {
          nameMap[p.earner_id] = `${p.first_name || ''} ${p.last_name || ''}`.trim();
        });
      }

      // 4. Batch fetch Excel/Google Sheet data for all pending task_ids
      const taskIds = apps.map(a => String(a.task_id)).filter(Boolean);
      const baseUrl = getApiBaseUrl();
      let sheetsMap = {};

      try {
        const batchRes = await fetch(`${baseUrl}/api/live-sheets/apps-batch`, {
          method: 'POST',
          headers: getApiHeaders(),
          body: JSON.stringify({ taskIds })
        });

        if (batchRes.ok) {
          const batchJson = await batchRes.json();
          if (batchJson?.status === 'success' && batchJson.data) {
            sheetsMap = batchJson.data;
          }
        } else {
          throw new Error('Batch endpoint unavailable');
        }
      } catch (_) {
        // Fallback: call single-app endpoint in chunks of 5
        for (let i = 0; i < taskIds.length; i += 5) {
          const chunk = taskIds.slice(i, i + 5);
          const pairs = await Promise.all(
            chunk.map(async (tid) => {
              try {
                const r = await fetch(`${baseUrl}/api/live-sheets/app/${tid}`, { headers: getApiHeaders() });
                if (r.ok) {
                  const j = await r.json();
                  return [tid, j?.data || null];
                }
              } catch (_) {}
              return [tid, null];
            })
          );
          pairs.forEach(([tid, val]) => { sheetsMap[tid] = val; });
        }
      }

      // 5. Build enriched app bundles with fuzzy matching already applied
      const subsByApp = {};
      allSubs.forEach(s => {
        if (!subsByApp[s.app_id]) subsByApp[s.app_id] = [];
        subsByApp[s.app_id].push(s);
      });

      const accByApp = {};
      loadedAcceptances.forEach(a => {
        if (!accByApp[a.app_id]) accByApp[a.app_id] = [];
        accByApp[a.app_id].push(a);
      });

      const bundles = apps.map(app => {
        const rawSubs = subsByApp[app.id] || [];
        const formattedSubs = rawSubs.map(m => {
          let eName = nameMap[m.earner_id];
          if (!eName) {
            if (m.earner_id && !m.earner_id.startsWith('NOVAIRA/')) eName = m.earner_id;
            else if (m.submitted_username) eName = m.submitted_username;
            else eName = m.earner_id || 'Earner';
          }
          const eShortId = m.earner_id ? m.earner_id.split('/').pop() : '';
          const mShortBulker = m.bulker_id ? m.bulker_id.split('/').pop() : '';
          const bMatch = loadedDesks.find(b => {
            const dbShort = b.bulker_id ? b.bulker_id.split('/').pop() : '';
            return dbShort.toUpperCase() === mShortBulker.toUpperCase() || b.bulker_id === m.bulker_id;
          });

          return {
            ...m,
            bulker_account_type: bMatch?.account_type || 'Manual',
            bulker_full_name: bMatch?.full_name || 'Unknown',
            formatted_earner: `${eName} (${eShortId})`,
            formatted_bulker: `${bMatch?.full_name || 'Unknown'} (${mShortBulker})`
          };
        });

        const sheet = sheetsMap[String(app.task_id)] || null;
        const sheetReviews = sheet?.reviews || [];
        const { updatedMembers, autoMatchedIds } = matchMembersAgainstReviews(
          formattedSubs,
          sheetReviews,
          thresholdOverride
        );

        const appDetails = {
          id: app.id,
          taskId: app.task_id,
          name: app.app_name,
          package: app.app_package,
          rawMemberReward: parseFloat(app.members_reward) || 0,
          rawSponsorAmount: parseFloat(app.sponsor_amount) || 0,
          appDate: formatKolkataDate(app.app_date),
          rawAppDate: app.app_date || '',
          liveCheckingDate: formatKolkataDate(app.live_checking_date),
          rawLiveDate: app.live_checking_date || '',
          assignedBulkersList: app.assigned_bulkers || []
        };

        const pendingCount = updatedMembers.filter(m => m.status === 'Under Review').length;
        const hasSheetReviews = Boolean(sheet && sheetReviews.length > 0);

        return {
          appDetails,
          acceptances: accByApp[app.id] || [],
          sheet,
          hasSheetReviews,
          members: updatedMembers,
          selectedMemberIds: autoMatchedIds,
          pendingCount,
          submitStatus: 'idle', // idle | syncing | done | error
          submitMessage: ''
        };
      });

      setAppBundles(bundles);
      // Auto-check all pending apps that have Excel/Google Sheet reviews ready
      setSelectedAppIds(bundles.filter(b => b.hasSheetReviews).map(b => b.appDetails.id));

      setSnack({
        open: true,
        message: `Loaded ${bundles.length} pending apps (${bundles.filter(b => b.hasSheetReviews).length} ready with Excel/Sheet reviews).`,
        severity: 'success'
      });
    } catch (err) {
      console.error('Bulk load error:', err);
      setSnack({ open: true, message: 'Failed to load pending apps: ' + err.message, severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPendingAppsAndSheets(80);
  }, []);

  /**
   * Re-apply threshold (80% vs 100%) without refetching database
   */
  const handleThresholdChange = (_, nextThreshold) => {
    if (!nextThreshold) return;
    setMatchThreshold(nextThreshold);
    setAppBundles(prev =>
      prev.map(bundle => {
        const reviews = bundle.sheet?.reviews || [];
        const { updatedMembers, autoMatchedIds } = matchMembersAgainstReviews(
          bundle.members,
          reviews,
          nextThreshold
        );
        return {
          ...bundle,
          members: updatedMembers,
          selectedMemberIds: autoMatchedIds
        };
      })
    );
  };

  /**
   * Extract / Re-sync reviews for a single app or all missing-sheet apps
   */
  const extractSheetForBundle = async (bundle) => {
    const baseUrl = getApiBaseUrl();
    const res = await fetch(`${baseUrl}/api/live-sheets/manual-extract/${bundle.appDetails.taskId}`, {
      method: 'POST',
      headers: getApiHeaders()
    });
    const json = await res.json();
    if (!res.ok || json.status !== 'success') {
      throw new Error(json.error || `Failed extracting Task #${bundle.appDetails.taskId}`);
    }
    return json.data;
  };

  const handleExtractMissingSheets = async () => {
    const missingBundles = appBundles.filter(b => !b.hasSheetReviews);
    if (missingBundles.length === 0) {
      setSnack({ open: true, message: 'All pending apps already have Excel/Sheet reviews loaded.', severity: 'info' });
      return;
    }

    setExtractingMissing(true);
    let recoveredCount = 0;

    for (let i = 0; i < missingBundles.length; i++) {
      const target = missingBundles[i];
      setProgressState({
        active: true,
        current: i + 1,
        total: missingBundles.length,
        currentLabel: `Extracting Play Store reviews for #${target.appDetails.taskId} ${target.appDetails.name}...`,
        results: []
      });

      try {
        const newSheet = await extractSheetForBundle(target);
        const newReviews = newSheet?.reviews || [];
        const hasReviews = newReviews.length > 0;
        if (hasReviews) recoveredCount++;

        setAppBundles(prev =>
          prev.map(b => {
            if (b.appDetails.id !== target.appDetails.id) return b;
            const { updatedMembers, autoMatchedIds } = matchMembersAgainstReviews(
              b.members,
              newReviews,
              matchThreshold
            );
            return {
              ...b,
              sheet: newSheet,
              hasSheetReviews: hasReviews,
              members: updatedMembers,
              selectedMemberIds: autoMatchedIds
            };
          })
        );

        if (hasReviews) {
          setSelectedAppIds(prev => [...new Set([...prev, target.appDetails.id])]);
        }
      } catch (err) {
        console.warn(`Extract error for #${target.appDetails.taskId}:`, err.message);
      }
    }

    setExtractingMissing(false);
    setProgressState(prev => ({ ...prev, active: false }));
    setSnack({
      open: true,
      message: `Extraction finished: ${recoveredCount}/${missingBundles.length} apps now have Play Store reviews.`,
      severity: 'success'
    });
  };

  /**
   * Toggle selection of an app in the bulk list
   */
  const handleToggleApp = (appId) => {
    setSelectedAppIds(prev =>
      prev.includes(appId) ? prev.filter(id => id !== appId) : [...prev, appId]
    );
  };

  /**
   * Toggle individual member inside an expanded app
   */
  const handleToggleMember = (appId, memberId) => {
    setAppBundles(prev =>
      prev.map(b => {
        if (b.appDetails.id !== appId) return b;
        const exists = b.selectedMemberIds.includes(memberId);
        return {
          ...b,
          selectedMemberIds: exists
            ? b.selectedMemberIds.filter(id => id !== memberId)
            : [...b.selectedMemberIds, memberId]
        };
      })
    );
  };

  const toggleExpandApp = (appId) => {
    setExpandedAppIds(prev => ({ ...prev, [appId]: !prev[appId] }));
  };

  /**
   * Filtered app bundles for display
   */
  const visibleBundles = useMemo(() => {
    let list = appBundles;
    if (activeTab === 0) {
      list = list.filter(b => b.hasSheetReviews);
    } else if (activeTab === 2) {
      list = list.filter(b => !b.hasSheetReviews);
    }

    if (dateFilter) {
      list = list.filter(b =>
        String(b.appDetails.rawLiveDate || '').startsWith(dateFilter) ||
        String(b.appDetails.rawAppDate || '').startsWith(dateFilter)
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(b =>
        String(b.appDetails.taskId).includes(q) ||
        (b.appDetails.name || '').toLowerCase().includes(q) ||
        (b.appDetails.package || '').toLowerCase().includes(q)
      );
    }

    return list;
  }, [appBundles, activeTab, dateFilter, searchQuery]);

  /**
   * Global summary stats for selected apps
   */
  const summaryStats = useMemo(() => {
    const totalPendingApps = appBundles.length;
    const readyApps = appBundles.filter(b => b.hasSheetReviews).length;
    const missingSheetApps = totalPendingApps - readyApps;

    const selectedBundles = appBundles.filter(b => selectedAppIds.includes(b.appDetails.id));
    let toMarkLiveCount = 0;
    let toMarkNotLiveCount = 0;
    let estimatedPayout = 0;

    selectedBundles.forEach(b => {
      b.members.forEach(m => {
        const isSel = b.selectedMemberIds.includes(m.id);
        if (isSel && m.status !== 'Live') {
          toMarkLiveCount++;
          const eco = calculateMemberEconomics(m, b.appDetails, bulkerDesksList, b.acceptances);
          if (eco.shouldCreditUserWallet) estimatedPayout += eco.userReward;
          if (eco.shouldCreditBulkerWallet) estimatedPayout += eco.bulkerProfit;
        } else if (!isSel && m.status !== 'Not Live') {
          toMarkNotLiveCount++;
        }
      });
    });

    return {
      totalPendingApps,
      readyApps,
      missingSheetApps,
      selectedAppsCount: selectedBundles.length,
      toMarkLiveCount,
      toMarkNotLiveCount,
      estimatedPayout
    };
  }, [appBundles, selectedAppIds, bulkerDesksList]);

  /**
   * Execute Bulk Live List Submission across all selected apps
   */
  const handleBulkSubmitAll = async () => {
    const targets = appBundles.filter(b => selectedAppIds.includes(b.appDetails.id));
    if (targets.length === 0) {
      setSnack({ open: true, message: 'Please select at least one app to submit.', severity: 'warning' });
      return;
    }

    const confirm = await Swal.fire({
      title: `Bulk Submit ${targets.length} Apps?`,
      html: `
        <div style="text-align:left; font-size:14px; line-height:1.7;">
          <div><strong>Apps Selected:</strong> ${targets.length} Pending Apps</div>
          <div><strong>To Mark Live:</strong> <span style="color:#10b981;font-weight:bold;">${summaryStats.toMarkLiveCount}</span> submissions</div>
          <div><strong>To Mark Not Live:</strong> <span style="color:#ef4444;font-weight:bold;">${summaryStats.toMarkNotLiveCount}</span> submissions</div>
          <div><strong>Estimated Wallet Credits:</strong> <span style="color:#8b5cf6;font-weight:bold;">Rs. ${summaryStats.estimatedPayout.toFixed(2)}</span></div>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#10b981',
      confirmButtonText: `Yes, Submit All (${targets.length} Apps)`,
      background: isDark ? '#0f172a' : '#fff',
      color: isDark ? '#f8fafc' : '#0f172a'
    });

    if (!confirm.isConfirmed) return;

    setSubmitting(true);
    let successApps = 0;
    let totalLiveConfirmed = 0;
    let totalNotLive = 0;
    let errorApps = 0;

    for (let i = 0; i < targets.length; i++) {
      const bundle = targets[i];
      setProgressState({
        active: true,
        current: i + 1,
        total: targets.length,
        currentLabel: `Syncing [#${bundle.appDetails.taskId}] ${bundle.appDetails.name}...`,
        results: []
      });

      setAppBundles(prev =>
        prev.map(b => b.appDetails.id === bundle.appDetails.id
          ? { ...b, submitStatus: 'syncing', submitMessage: 'Syncing...' }
          : b
        )
      );

      try {
        const res = await syncAppLiveSubmissions({
          supabase,
          appDetails: bundle.appDetails,
          members: bundle.members,
          selectedIds: bundle.selectedMemberIds,
          desks: bulkerDesksList,
          acceptances: bundle.acceptances,
          getApiBaseUrl,
          getApiHeaders
        });

        successApps++;
        totalLiveConfirmed += res.markedLive || 0;
        totalNotLive += res.markedNotLive || 0;

        setAppBundles(prev =>
          prev.map(b => b.appDetails.id === bundle.appDetails.id
            ? {
                ...b,
                submitStatus: 'done',
                submitMessage: res.noChanges
                  ? 'No changes'
                  : `${res.markedLive} Live, ${res.markedNotLive} Not Live`
              }
            : b
          )
        );
      } catch (err) {
        errorApps++;
        setAppBundles(prev =>
          prev.map(b => b.appDetails.id === bundle.appDetails.id
            ? { ...b, submitStatus: 'error', submitMessage: err.message }
            : b
          )
        );
      }
    }

    setSubmitting(false);
    setProgressState(prev => ({ ...prev, active: false }));

    await Swal.fire({
      title: 'Bulk Submission Complete!',
      html: `
        <div style="text-align:left; font-size:14px; line-height:1.7;">
          <div><strong>Apps Processed:</strong> ${successApps} succeeded${errorApps > 0 ? `, ${errorApps} failed` : ''}</div>
          <div><strong>Marked Live:</strong> <span style="color:#10b981;font-weight:bold;">${totalLiveConfirmed}</span></div>
          <div><strong>Marked Not Live:</strong> <span style="color:#ef4444;font-weight:bold;">${totalNotLive}</span></div>
        </div>
      `,
      icon: errorApps === 0 ? 'success' : 'warning',
      confirmButtonColor: '#10b981',
      background: isDark ? '#0f172a' : '#fff',
      color: isDark ? '#f8fafc' : '#0f172a'
    });

    // Reload remaining pending apps
    await loadPendingAppsAndSheets(matchThreshold);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1600, margin: '0 auto' }}>
      {/* Header */}
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <PlaylistAddCheckIcon sx={{ color: '#10b981', fontSize: 30 }} />
            <Typography variant="h5" fontWeight="bold">
              Bulk Automatic Live List Submission
            </Typography>
            <Chip
              label="All Pending + Excel Ready"
              size="small"
              sx={{ bgcolor: '#10b981', color: '#fff', fontWeight: 'bold' }}
            />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Automatically loads every pending app, matches submissions against its Excel / Google Sheet reviews, and lets you submit them all together in one click.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} flexWrap="wrap">
          <Button
            variant="outlined"
            startIcon={loading ? <CircularProgress size={16} /> : <RefreshIcon />}
            onClick={() => loadPendingAppsAndSheets(matchThreshold)}
            disabled={loading || submitting || extractingMissing}
            sx={{ borderRadius: 1, fontWeight: 600 }}
          >
            Refresh Pending
          </Button>
          {summaryStats.missingSheetApps > 0 && (
            <Button
              variant="outlined"
              color="secondary"
              startIcon={extractingMissing ? <CircularProgress size={16} /> : <CloudSyncIcon />}
              onClick={handleExtractMissingSheets}
              disabled={loading || submitting || extractingMissing}
              sx={{ borderRadius: 1, fontWeight: 600, borderColor: '#8b5cf6', color: '#8b5cf6' }}
            >
              Extract Missing Sheets ({summaryStats.missingSheetApps})
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : <DoneAllIcon />}
            onClick={handleBulkSubmitAll}
            disabled={loading || submitting || extractingMissing || summaryStats.selectedAppsCount === 0}
            sx={{
              bgcolor: '#10b981',
              '&:hover': { bgcolor: '#059669' },
              px: 3,
              fontWeight: 'bold',
              borderRadius: 1
            }}
          >
            {submitting
              ? `Submitting (${progressState.current}/${progressState.total})...`
              : `Bulk Submit Selected (${summaryStats.selectedAppsCount} Apps)`}
          </Button>
        </Stack>
      </Box>

      {/* Live Progress Bar during Bulk Submit or Extraction */}
      {progressState.active && (
        <Paper sx={{ p: 2, mb: 3, borderRadius: 1, border: '1px solid #10b981', bgcolor: isDark ? '#064e3b33' : '#ecfdf5' }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
            <Typography variant="body2" fontWeight="bold" color="primary">
              {progressState.currentLabel}
            </Typography>
            <Typography variant="body2" fontWeight="bold">
              {progressState.current} / {progressState.total}
            </Typography>
          </Box>
          <LinearProgress
            variant="determinate"
            value={progressState.total > 0 ? Math.round((progressState.current / progressState.total) * 100) : 0}
            color="success"
            sx={{ height: 8, borderRadius: 4 }}
          />
        </Paper>
      )}

      {/* Summary KPI Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card sx={{ borderRadius: 1, border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
            <CardContent sx={{ py: 2 }}>
              <Typography variant="caption" color="text.secondary" fontWeight="bold">PENDING + EXCEL READY</Typography>
              <Typography variant="h4" fontWeight="bold" sx={{ color: '#10b981', mt: 0.5 }}>
                {summaryStats.readyApps} <Typography component="span" variant="body2" color="text.secondary">/ {summaryStats.totalPendingApps} apps</Typography>
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card sx={{ borderRadius: 1, border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
            <CardContent sx={{ py: 2 }}>
              <Typography variant="caption" color="text.secondary" fontWeight="bold">AUTO-MATCHED TO LIVE</Typography>
              <Typography variant="h4" fontWeight="bold" sx={{ color: '#8b5cf6', mt: 0.5 }}>
                {summaryStats.toMarkLiveCount} <Typography component="span" variant="body2" color="text.secondary">users</Typography>
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card sx={{ borderRadius: 1, border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
            <CardContent sx={{ py: 2 }}>
              <Typography variant="caption" color="text.secondary" fontWeight="bold">UNMATCHED TO NOT LIVE</Typography>
              <Typography variant="h4" fontWeight="bold" sx={{ color: '#f59e0b', mt: 0.5 }}>
                {summaryStats.toMarkNotLiveCount} <Typography component="span" variant="body2" color="text.secondary">users</Typography>
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Card sx={{ borderRadius: 1, border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
            <CardContent sx={{ py: 2 }}>
              <Typography variant="caption" color="text.secondary" fontWeight="bold">ESTIMATED PAYOUT</Typography>
              <Typography variant="h4" fontWeight="bold" sx={{ color: '#06b6d4', mt: 0.5, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <MonetizationOnIcon fontSize="medium" /> ₹{summaryStats.estimatedPayout.toFixed(0)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Toolbar: Tabs, Match Threshold, Search, Date Filter */}
      <Paper sx={{ p: 2, mb: 2, borderRadius: 1, border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
          <Tabs
            value={activeTab}
            onChange={(_, v) => setActiveTab(v)}
            sx={{
              '& .Mui-selected': { color: '#10b981 !important', fontWeight: 'bold' },
              '& .MuiTabs-indicator': { bgcolor: '#10b981' }
            }}
          >
            <Tab
              label={`Ready with Excel (${summaryStats.readyApps})`}
              icon={<CheckCircleIcon sx={{ color: '#10b981', fontSize: 18 }} />}
              iconPosition="start"
            />
            <Tab label={`All Pending (${summaryStats.totalPendingApps})`} />
            <Tab
              label={`No Sheet / 0 Reviews (${summaryStats.missingSheetApps})`}
              icon={<WarningAmberIcon sx={{ color: '#f59e0b', fontSize: 18 }} />}
              iconPosition="start"
            />
          </Tabs>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
            <Typography variant="caption" fontWeight="bold" color="text.secondary">
              Match Rule:
            </Typography>
            <ToggleButtonGroup
              size="small"
              exclusive
              value={matchThreshold}
              onChange={handleThresholdChange}
              disabled={submitting}
            >
              <ToggleButton value={80} sx={{ fontWeight: 'bold', fontSize: 12 }}>
                ≥80% Auto Match
              </ToggleButton>
              <ToggleButton value={100} sx={{ fontWeight: 'bold', fontSize: 12 }}>
                100% Exact Only
              </ToggleButton>
            </ToggleButtonGroup>
          </Box>
        </Box>

        <Divider sx={{ my: 1.5 }} />

        <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <TextField
            size="small"
            placeholder="Search by Task ID, App Name, or Package..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{ flex: 1, minWidth: 240 }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: searchQuery ? (
                <IconButton size="small" onClick={() => setSearchQuery('')}>
                  <ClearIcon fontSize="small" />
                </IconButton>
              ) : null
            }}
          />
          <TextField
            type="date"
            size="small"
            label="Filter Date"
            InputLabelProps={{ shrink: true }}
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            sx={{ width: 170 }}
          />
          {dateFilter && (
            <Button size="small" onClick={() => setDateFilter('')}>Clear Date</Button>
          )}
          <Button
            size="small"
            variant="outlined"
            onClick={() => setSelectedAppIds(visibleBundles.map(b => b.appDetails.id))}
            disabled={visibleBundles.length === 0 || submitting}
          >
            Select Visible ({visibleBundles.length})
          </Button>
          <Button
            size="small"
            variant="outlined"
            color="inherit"
            onClick={() => setSelectedAppIds([])}
            disabled={selectedAppIds.length === 0 || submitting}
          >
            Uncheck All
          </Button>
        </Box>
      </Paper>

      {/* Main Bulk Pending Apps Table */}
      <Paper sx={{ borderRadius: 1, overflow: 'hidden', border: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
        {loading ? (
          <Box sx={{ py: 8, textAlign: 'center' }}>
            <CircularProgress size={36} sx={{ color: '#10b981' }} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
              Scanning all pending tasks and syncing Excel / Google Sheets...
            </Typography>
          </Box>
        ) : (
          <TableContainer sx={{ maxHeight: 720 }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9' }}>
                    <Checkbox
                      checked={visibleBundles.length > 0 && visibleBundles.every(b => selectedAppIds.includes(b.appDetails.id))}
                      indeterminate={
                        visibleBundles.some(b => selectedAppIds.includes(b.appDetails.id)) &&
                        !visibleBundles.every(b => selectedAppIds.includes(b.appDetails.id))
                      }
                      onChange={() => {
                        const allSelected = visibleBundles.every(b => selectedAppIds.includes(b.appDetails.id));
                        if (allSelected) {
                          const visSet = new Set(visibleBundles.map(b => b.appDetails.id));
                          setSelectedAppIds(prev => prev.filter(id => !visSet.has(id)));
                        } else {
                          setSelectedAppIds(prev => [...new Set([...prev, ...visibleBundles.map(b => b.appDetails.id)])]);
                        }
                      }}
                    />
                  </TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', width: 40 }} />
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold' }}>Task ID</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold' }}>Application</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold' }}>Dates (Rel / Live)</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold', textAlign: 'center' }}>Excel / Sheet</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold', textAlign: 'center' }}>Pending</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold', textAlign: 'center' }}>Live Match</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold', textAlign: 'center' }}>Not Live</TableCell>
                  <TableCell sx={{ bgcolor: isDark ? '#1e293b' : '#f1f5f9', fontWeight: 'bold', textAlign: 'center' }}>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {visibleBundles.map(bundle => {
                  const appId = bundle.appDetails.id;
                  const isChecked = selectedAppIds.includes(appId);
                  const isExpanded = !!expandedAppIds[appId];
                  const liveCount = bundle.members.filter(m => bundle.selectedMemberIds.includes(m.id)).length;
                  const notLiveCount = bundle.members.length - liveCount;
                  const reviewCount = bundle.sheet?.reviews?.length || 0;

                  return (
                    <Fragment key={appId}>
                      <TableRow
                        hover
                        selected={isChecked}
                        sx={{
                          bgcolor: isChecked ? (isDark ? 'rgba(16,185,129,0.08)' : 'rgba(16,185,129,0.05)') : 'inherit'
                        }}
                      >
                        <TableCell padding="checkbox">
                          <Checkbox
                            checked={isChecked}
                            disabled={submitting}
                            onChange={() => handleToggleApp(appId)}
                          />
                        </TableCell>
                        <TableCell>
                          <Tooltip title="Preview & Edit Matched Users">
                            <IconButton size="small" onClick={() => toggleExpandApp(appId)}>
                              {isExpanded ? <KeyboardArrowUpIcon fontSize="small" /> : <KeyboardArrowDownIcon fontSize="small" />}
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                        <TableCell sx={{ fontWeight: 'bold', color: '#8b5cf6' }}>
                          #{bundle.appDetails.taskId}
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" fontWeight="bold">{bundle.appDetails.name}</Typography>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 280, display: 'block' }}>
                            {bundle.appDetails.package}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="caption" display="block">Rel: <strong>{bundle.appDetails.appDate}</strong></Typography>
                          <Typography variant="caption" color="text.secondary">Live: <strong>{bundle.appDetails.liveCheckingDate}</strong></Typography>
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center' }}>
                          {bundle.hasSheetReviews ? (
                            <Stack direction="row" spacing={0.5} justifyContent="center" alignItems="center">
                              <Chip
                                icon={<TableChartIcon />}
                                label={`${reviewCount} Reviews`}
                                size="small"
                                color="success"
                                variant="outlined"
                                sx={{ fontWeight: 'bold' }}
                              />
                              {bundle.sheet?.sheet_url && (
                                <IconButton
                                  size="small"
                                  component="a"
                                  href={bundle.sheet.sheet_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  color="primary"
                                >
                                  <OpenInNewIcon fontSize="inherit" />
                                </IconButton>
                              )}
                            </Stack>
                          ) : (
                            <Chip
                              label={bundle.sheet ? '0 Reviews' : 'No Sheet'}
                              size="small"
                              color="warning"
                              variant="outlined"
                            />
                          )}
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center' }}>
                          <Chip label={`${bundle.pendingCount} Pending`} size="small" sx={{ fontWeight: 'bold' }} />
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center' }}>
                          <Chip
                            label={`${liveCount} Live`}
                            size="small"
                            color={liveCount > 0 ? 'success' : 'default'}
                            sx={{ fontWeight: 'bold' }}
                          />
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center' }}>
                          <Chip
                            label={`${notLiveCount} Not Live`}
                            size="small"
                            color={notLiveCount > 0 ? 'error' : 'default'}
                            variant="outlined"
                          />
                        </TableCell>
                        <TableCell sx={{ textAlign: 'center' }}>
                          {bundle.submitStatus === 'syncing' && <CircularProgress size={18} />}
                          {bundle.submitStatus === 'done' && (
                            <Chip label={bundle.submitMessage || 'Submitted'} size="small" color="success" />
                          )}
                          {bundle.submitStatus === 'error' && (
                            <Tooltip title={bundle.submitMessage}>
                              <Chip label="Error" size="small" color="error" />
                            </Tooltip>
                          )}
                          {bundle.submitStatus === 'idle' && (
                            <Chip
                              label={isChecked ? 'Queued' : 'Skipped'}
                              size="small"
                              color={isChecked ? 'info' : 'default'}
                              variant="outlined"
                            />
                          )}
                        </TableCell>
                      </TableRow>

                      {/* Expanded Row: Individual Submissions Preview & Manual Override */}
                      <TableRow>
                        <TableCell colSpan={10} sx={{ p: 0, border: 0 }}>
                          <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                            <Box sx={{ p: 2, bgcolor: isDark ? '#0f172a' : '#f8fafc', borderBottom: `1px solid ${isDark ? '#334155' : '#e2e8f0'}` }}>
                              <Typography variant="subtitle2" fontWeight="bold" sx={{ mb: 1, color: '#8b5cf6' }}>
                                Submissions for Task #{bundle.appDetails.taskId} ({bundle.members.length} total) — Toggle checkboxes to adjust before Bulk Submit:
                              </Typography>
                              <Table size="small">
                                <TableHead>
                                  <TableRow>
                                    <TableCell padding="checkbox" />
                                    <TableCell sx={{ fontWeight: 'bold' }}>Submitted Username</TableCell>
                                    <TableCell sx={{ fontWeight: 'bold' }}>Match %</TableCell>
                                    <TableCell sx={{ fontWeight: 'bold' }}>Matched Play Store Reviewer</TableCell>
                                    <TableCell sx={{ fontWeight: 'bold' }}>Earner</TableCell>
                                    <TableCell sx={{ fontWeight: 'bold' }}>Bulker</TableCell>
                                    <TableCell sx={{ fontWeight: 'bold' }}>Current / Next Status</TableCell>
                                  </TableRow>
                                </TableHead>
                                <TableBody>
                                  {[...bundle.members]
                                    .sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0))
                                    .map(m => {
                                      const mChecked = bundle.selectedMemberIds.includes(m.id);
                                      return (
                                        <TableRow
                                          key={m.id}
                                          hover
                                          onClick={() => !submitting && handleToggleMember(appId, m.id)}
                                          sx={{ cursor: 'pointer' }}
                                        >
                                          <TableCell padding="checkbox">
                                            <Checkbox size="small" checked={mChecked} disabled={submitting} />
                                          </TableCell>
                                          <TableCell sx={{ fontWeight: 'bold' }}>{m.submitted_username || 'Anonymous'}</TableCell>
                                          <TableCell>
                                            <Chip
                                              label={`${m.matchScore || 0}%`}
                                              size="small"
                                              color={(m.matchScore || 0) >= matchThreshold ? 'success' : 'default'}
                                            />
                                          </TableCell>
                                          <TableCell>
                                            {m.matchedReview ? (
                                              <Typography variant="caption" fontWeight="bold" sx={{ color: '#8b5cf6' }}>
                                                {m.matchedReview.userName}
                                              </Typography>
                                            ) : (
                                              <Typography variant="caption" color="text.secondary">No match</Typography>
                                            )}
                                          </TableCell>
                                          <TableCell>{m.formatted_earner}</TableCell>
                                          <TableCell>{m.formatted_bulker}</TableCell>
                                          <TableCell>
                                            <Chip
                                              label={`${m.status} → ${mChecked ? 'Live' : 'Not Live'}`}
                                              size="small"
                                              color={mChecked ? 'success' : 'error'}
                                              variant="outlined"
                                            />
                                          </TableCell>
                                        </TableRow>
                                      );
                                    })}
                                </TableBody>
                              </Table>
                            </Box>
                          </Collapse>
                        </TableCell>
                      </TableRow>
                    </Fragment>
                  );
                })}

                {visibleBundles.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} sx={{ textAlign: 'center', py: 6, color: 'text.secondary' }}>
                      {appBundles.length === 0
                        ? '🎉 No pending apps left! All Under Review submissions have been processed.'
                        : 'No apps match the current tab or filter.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      <Snackbar
        open={snack.open}
        autoHideDuration={4500}
        onClose={() => setSnack(prev => ({ ...prev, open: false }))}
      >
        <Alert severity={snack.severity} sx={{ width: '100%' }}>
          {snack.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}
