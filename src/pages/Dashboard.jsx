import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Typography,
  Card,
  Box,
  useTheme,
  Avatar,
  Divider,
  Skeleton,
  Button,
  IconButton,
  Chip,
  LinearProgress,
  Grid,
  Tooltip,
  Paper,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';

// Icons
import GroupIcon from '@mui/icons-material/Group';
import AppsIcon from '@mui/icons-material/Apps';
import BusinessIcon from '@mui/icons-material/Business';
import StorefrontIcon from '@mui/icons-material/Storefront';
import HandshakeIcon from '@mui/icons-material/Handshake';
import RateReviewIcon from '@mui/icons-material/RateReview';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import RefreshIcon from '@mui/icons-material/Refresh';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import CampaignIcon from '@mui/icons-material/Campaign';
import LibraryAddIcon from '@mui/icons-material/LibraryAdd';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import CardGiftcardIcon from '@mui/icons-material/CardGiftcard';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlineOutlined';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import BarChartIcon from '@mui/icons-material/BarChart';
import TodayIcon from '@mui/icons-material/Today';

import { supabase } from '../supabaseClient';

const IST_TZ = 'Asia/Kolkata';

const getKolkataDayKey = (value = new Date()) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: IST_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(value));
  } catch {
    return '';
  }
};

const getKolkataStartIso = (daysAgo = 0) => {
  const nowKey = getKolkataDayKey(new Date());
  const [y, m, d] = nowKey.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d - daysAgo, 0, 0, 0) - 5.5 * 60 * 60 * 1000;
  return new Date(utc).toISOString();
};

const formatINR = (val) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number(val) % 1 === 0 ? 0 : 2,
  }).format(Number(val) || 0);

const formatShortINR = (val) => {
  const n = Number(val) || 0;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(1)}k`;
  return `₹${n.toFixed(0)}`;
};

const timeAgo = (dateStr) => {
  if (!dateStr) return '';
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return `${Math.max(1, seconds)}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
};

const isSuccessStatus = (s) =>
  ['completed', 'success', 'successful'].includes(String(s || '').trim().toLowerCase());

async function fetchAllRows(buildQuery, step = 1000) {
  let rows = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + step - 1);
    if (error) {
      if (error.code === '42P01') return rows;
      throw error;
    }
    if (!data || data.length === 0) break;
    rows = rows.concat(data);
    if (data.length < step) break;
    from += step;
  }
  return rows;
}

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: 'all', label: 'All Time' },
];

export default function Dashboard() {
  const theme = useTheme();
  const navigate = useNavigate();
  const isDark = theme.palette.mode === 'dark';

  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState('today');
  const [lastRefreshed, setLastRefreshed] = useState(new Date());

  const [finance, setFinance] = useState({
    companyBalance: 0,
    totalComing: 0,
    totalGoing: 0,
    pendingWithdrawalsCount: 0,
    pendingWithdrawalsAmount: 0,
  });

  const [entities, setEntities] = useState({
    users: 0,
    apps: 0,
    bulkers: 0,
    providers: 0,
    clients: 0,
  });

  const [reviewBreakdown, setReviewBreakdown] = useState({
    live: 0,
    underReview: 0,
    notLive: 0,
  });

  const [rangeStats, setRangeStats] = useState({
    newUsers: 0,
    appsAdded: 0,
    liveReviews: 0,
    underReview: 0,
    referralCount: 0,
    referralAmount: 0,
    walletCreditsAmount: 0,
    walletCreditsCount: 0,
  });

  const [trend7d, setTrend7d] = useState([]);
  const [recentUsers, setRecentUsers] = useState([]);
  const [recentApps, setRecentApps] = useState([]);

  // Card styling helper
  const glassCard = {
    borderRadius: '18px',
    bgcolor: isDark ? 'rgba(15, 23, 42, 0.7)' : 'rgba(255, 255, 255, 0.92)',
    backdropFilter: 'blur(16px)',
    border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(15,23,42,0.08)',
    boxShadow: isDark ? 'none' : '0 4px 20px rgba(15,23,42,0.04)',
  };

  const fetchDashboard = useCallback(async (activeRange = range) => {
    setLoading(true);
    try {
      const startIso =
        activeRange === 'today'
          ? getKolkataStartIso(0)
          : activeRange === '7d'
          ? getKolkataStartIso(6)
          : activeRange === '30d'
          ? getKolkataStartIso(29)
          : null;

      const trendStartIso = getKolkataStartIso(6);

      // Build range-scoped queries
      const rangeUsersQ = () => {
        let q = supabase.from('profiles').select('*', { count: 'exact', head: true });
        if (startIso) q = q.gte('created_at', startIso);
        return q;
      };
      const rangeAppsQ = () => {
        let q = supabase.from('apps').select('*', { count: 'exact', head: true });
        if (startIso) q = q.gte('created_at', startIso);
        return q;
      };
      const rangeLiveQ = () => {
        let q = supabase.from('review_submit_data').select('*', { count: 'exact', head: true }).in('status', ['Live', 'Approved']);
        if (startIso) q = q.gte('submitted_at', startIso);
        return q;
      };
      const rangePendingQ = () => {
        let q = supabase.from('review_submit_data').select('*', { count: 'exact', head: true }).eq('status', 'Under Review');
        if (startIso) q = q.gte('submitted_at', startIso);
        return q;
      };

      const [
        usersRes,
        appsRes,
        bulkersRes,
        providersRes,
        clientsRes,
        liveAllRes,
        underAllRes,
        notLiveAllRes,
        pendingWdRes,
        companyTxns,
        rangeUsersRes,
        rangeAppsRes,
        rangeLiveRes,
        rangePendingRes,
        trendReviews,
        rangeWalletTxns,
        latestUsersRes,
        latestAppsRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabase.from('apps').select('*', { count: 'exact', head: true }),
        supabase.from('bulker_desks').select('*', { count: 'exact', head: true }),
        supabase.from('providers').select('*', { count: 'exact', head: true }),
        supabase.from('clients').select('*', { count: 'exact', head: true }),
        supabase.from('review_submit_data').select('*', { count: 'exact', head: true }).in('status', ['Live', 'Approved']),
        supabase.from('review_submit_data').select('*', { count: 'exact', head: true }).eq('status', 'Under Review'),
        supabase.from('review_submit_data').select('*', { count: 'exact', head: true }).eq('status', 'Not Live'),
        supabase
          .from('individual_wallet_transactions')
          .select('amount')
          .eq('status', 'Pending')
          .eq('transaction_type', 'Debit')
          .ilike('description', 'Withdrawal:%'),
        fetchAllRows(() =>
          supabase
            .from('company_fund_transactions')
            .select('transaction_type, amount, status')
            .order('created_at', { ascending: false })
        ),
        rangeUsersQ(),
        rangeAppsQ(),
        rangeLiveQ(),
        rangePendingQ(),
        fetchAllRows(() =>
          supabase
            .from('review_submit_data')
            .select('submitted_at, status')
            .gte('submitted_at', trendStartIso)
            .in('status', ['Live', 'Approved'])
            .order('submitted_at', { ascending: true })
        ),
        fetchAllRows(() => {
          let q = supabase
            .from('individual_wallet_transactions')
            .select('amount, transaction_type, description, status, created_at')
            .eq('transaction_type', 'Credit')
            .order('created_at', { ascending: true });
          q = q.gte('created_at', startIso && startIso < trendStartIso ? startIso : (startIso || trendStartIso));
          return q;
        }),
        supabase
          .from('profiles')
          .select('earner_id, first_name, last_name, created_at, status')
          .order('created_at', { ascending: false })
          .limit(6),
        supabase
          .from('apps')
          .select('task_id, app_name, sponsor_amount, members_reward, created_at, status')
          .order('created_at', { ascending: false })
          .limit(6),
      ]);

      // Finance totals (Credit-only for Total Coming)
      let totalComing = 0;
      let totalGoing = 0;
      companyTxns.forEach((tx) => {
        if (!isSuccessStatus(tx.status)) return;
        const amt = Number(tx.amount) || 0;
        const type = String(tx.transaction_type || '').trim().toLowerCase();
        if (type === 'credit') totalComing += amt;
        else if (type === 'debit') totalGoing += amt;
      });

      const wdRows = pendingWdRes.data || [];
      const pendingWithdrawalsAmount = wdRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);

      setFinance({
        companyBalance: totalComing - totalGoing,
        totalComing,
        totalGoing,
        pendingWithdrawalsCount: wdRows.length,
        pendingWithdrawalsAmount,
      });

      setEntities({
        users: usersRes.count || 0,
        apps: appsRes.count || 0,
        bulkers: bulkersRes.count || 0,
        providers: providersRes.count || 0,
        clients: clientsRes.count || 0,
      });

      setReviewBreakdown({
        live: liveAllRes.count || 0,
        underReview: underAllRes.count || 0,
        notLive: notLiveAllRes.count || 0,
      });

      // Range wallet credits & referrals (for all-time fallback, show fetched counts or query summary)
      let referralCount = 0;
      let referralAmount = 0;
      let walletCreditsAmount = 0;
      let walletCreditsCount = 0;

      // 7-day trend buckets (IST)
      const trendMap = {};
      const dayKeys = [];
      for (let i = 6; i >= 0; i--) {
        const iso = getKolkataStartIso(i);
        const key = getKolkataDayKey(iso);
        const label = new Date(iso).toLocaleDateString('en-IN', {
          timeZone: IST_TZ,
          day: '2-digit',
          month: 'short',
        });
        dayKeys.push(key);
        trendMap[key] = { key, label, live: 0, payout: 0 };
      }

      trendReviews.forEach((r) => {
        const k = getKolkataDayKey(r.submitted_at);
        if (trendMap[k]) trendMap[k].live += 1;
      });

      rangeWalletTxns.forEach((tx) => {
        if (!isSuccessStatus(tx.status)) return;
        const amt = Number(tx.amount) || 0;
        const desc = String(tx.description || '').toLowerCase();
        const k = getKolkataDayKey(tx.created_at);
        if (trendMap[k]) trendMap[k].payout += amt;

        if (!startIso || tx.created_at >= startIso) {
          walletCreditsAmount += amt;
          walletCreditsCount += 1;
          if (desc.includes('referral')) {
            referralCount += 1;
            referralAmount += amt;
          }
        }
      });

      setRangeStats({
        newUsers: rangeUsersRes.count || 0,
        appsAdded: rangeAppsRes.count || 0,
        liveReviews: rangeLiveRes.count || 0,
        underReview: rangePendingRes.count || 0,
        referralCount,
        referralAmount,
        walletCreditsAmount,
        walletCreditsCount,
      });

      setTrend7d(dayKeys.map((k) => trendMap[k]));
      setRecentUsers(latestUsersRes.data || []);
      setRecentApps(latestAppsRes.data || []);
      setLastRefreshed(new Date());
    } catch (err) {
      console.error('CRM Dashboard fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    fetchDashboard(range);
  }, [range]);

  const totalReviews = reviewBreakdown.live + reviewBreakdown.underReview + reviewBreakdown.notLive;
  const maxTrendLive = useMemo(() => Math.max(1, ...trend7d.map((d) => d.live)), [trend7d]);
  const maxTrendPayout = useMemo(() => Math.max(1, ...trend7d.map((d) => d.payout)), [trend7d]);

  const todayLabel = new Date().toLocaleDateString('en-IN', {
    timeZone: IST_TZ,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const activeRangeLabel = RANGE_OPTIONS.find((r) => r.key === range)?.label || 'Today';

  const financeCards = [
    {
      title: 'Company Balance',
      value: formatINR(finance.companyBalance),
      subtitle: 'Coming − Going (Net)',
      icon: <AccountBalanceWalletIcon fontSize="small" />,
      color: finance.companyBalance >= 0 ? '#10b981' : '#ef4444',
      path: '/payments',
    },
    {
      title: 'Total Coming',
      value: formatINR(finance.totalComing),
      subtitle: 'Total Credits received',
      icon: <TrendingUpIcon fontSize="small" />,
      color: '#3b82f6',
      path: '/payments',
    },
    {
      title: 'Total Going',
      value: formatINR(finance.totalGoing),
      subtitle: 'Total Debits paid out',
      icon: <TrendingDownIcon fontSize="small" />,
      color: '#f97316',
      path: '/payments',
    },
    {
      title: 'Pending Withdrawals',
      value: formatINR(finance.pendingWithdrawalsAmount),
      subtitle: `${finance.pendingWithdrawalsCount} requests waiting`,
      icon: <RequestQuoteIcon fontSize="small" />,
      color: '#f59e0b',
      path: '/payments/individuals/withdrawals',
    },
  ];

  const reportCards = [
    { title: 'New Users', value: rangeStats.newUsers.toLocaleString(), icon: <GroupIcon fontSize="small" />, color: '#06b6d4', path: '/users' },
    { title: 'Apps Added', value: rangeStats.appsAdded.toLocaleString(), icon: <AppsIcon fontSize="small" />, color: '#6366f1', path: '/app-list' },
    { title: 'Live Reviews', value: rangeStats.liveReviews.toLocaleString(), icon: <CheckCircleOutlineIcon fontSize="small" />, color: '#10b981', path: '/live-list' },
    { title: 'Under Review', value: rangeStats.underReview.toLocaleString(), icon: <RateReviewIcon fontSize="small" />, color: '#f59e0b', path: '/add-live' },
    { title: 'Referral Bonus', value: formatINR(rangeStats.referralAmount), sub: `${rangeStats.referralCount} txns`, icon: <CardGiftcardIcon fontSize="small" />, color: '#ec4899', path: '/payments' },
    { title: 'Wallet Credits', value: formatINR(rangeStats.walletCreditsAmount), sub: `${rangeStats.walletCreditsCount} txns`, icon: <AccountBalanceWalletIcon fontSize="small" />, color: '#8b5cf6', path: '/payments' },
  ];

  const quickActions = [
    { title: 'Add Live List', desc: 'Verify & credit', icon: <FactCheckIcon fontSize="small" />, color: '#10b981', path: '/add-live' },
    { title: 'Deploy App', desc: 'Create new task', icon: <LibraryAddIcon fontSize="small" />, color: '#3b82f6', path: '/add-app' },
    { title: 'Withdrawals', desc: `${finance.pendingWithdrawalsCount} pending`, icon: <RequestQuoteIcon fontSize="small" />, color: '#f59e0b', path: '/payments/individuals/withdrawals' },
    { title: 'Provider Invoices', desc: `${entities.providers} providers`, icon: <ReceiptLongIcon fontSize="small" />, color: '#6366f1', path: '/payments/providers/invoices' },
    { title: 'Bulker Invoices', desc: `${entities.bulkers} bulkers`, icon: <HandshakeIcon fontSize="small" />, color: '#06b6d4', path: '/payments/bulkers/invoices' },
    { title: 'Push Broadcast', desc: 'Send alert', icon: <CampaignIcon fontSize="small" />, color: '#ec4899', path: '/push-notifications' },
  ];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pb: 4 }}>
      {/* HEADER + RANGE SWITCHER */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'flex-start', md: 'center' },
          gap: 1.5,
        }}
      >
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 900,
                fontSize: { xs: '1.25rem', sm: '1.45rem' },
                letterSpacing: '-0.02em',
              }}
            >
              CRM Analytics & Operations
            </Typography>
            <Chip
              label="LIVE"
              size="small"
              sx={{
                height: 20,
                fontSize: '0.62rem',
                fontWeight: 800,
                bgcolor: 'rgba(16,185,129,0.14)',
                color: '#10b981',
                border: '1px solid rgba(16,185,129,0.3)',
              }}
            />
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.6, mt: 0.3 }}>
            <TodayIcon sx={{ fontSize: 13 }} />
            {todayLabel} • Updated {lastRefreshed.toLocaleTimeString('en-IN', { timeZone: IST_TZ, hour: '2-digit', minute: '2-digit' })}
          </Typography>
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <Paper
            elevation={0}
            sx={{
              p: 0.4,
              borderRadius: '12px',
              display: 'flex',
              gap: 0.4,
              bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)',
              border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(15,23,42,0.08)',
            }}
          >
            {RANGE_OPTIONS.map((opt) => {
              const active = range === opt.key;
              return (
                <Button
                  key={opt.key}
                  size="small"
                  onClick={() => setRange(opt.key)}
                  sx={{
                    minWidth: 0,
                    px: 1.4,
                    py: 0.5,
                    borderRadius: '9px',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    textTransform: 'none',
                    bgcolor: active ? '#6366f1' : 'transparent',
                    color: active ? '#fff' : 'text.secondary',
                    '&:hover': {
                      bgcolor: active ? '#4f46e5' : isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                    },
                  }}
                >
                  {opt.label}
                </Button>
              );
            })}
          </Paper>

          <Tooltip title="Refresh all analytics">
            <IconButton
              onClick={() => fetchDashboard(range)}
              disabled={loading}
              sx={{
                borderRadius: '12px',
                bgcolor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.04)',
                border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(15,23,42,0.08)',
              }}
            >
              <RefreshIcon
                sx={{
                  fontSize: 19,
                  animation: loading ? 'spin 1s linear infinite' : 'none',
                  '@keyframes spin': { '100%': { transform: 'rotate(360deg)' } },
                }}
              />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {/* ROW 1: FINANCIAL PULSE (ALL-TIME) */}
      <Grid container spacing={2}>
        {financeCards.map((c) => (
          <Grid item xs={12} sm={6} lg={3} key={c.title}>
            <Card
              elevation={0}
              onClick={() => navigate(c.path)}
              sx={{
                ...glassCard,
                p: 2.2,
                cursor: 'pointer',
                transition: 'transform 0.18s ease, border-color 0.18s ease',
                '&:hover': {
                  transform: 'translateY(-2px)',
                  borderColor: c.color,
                },
              }}
            >
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.2 }}>
                <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.68rem' }}>
                  {c.title}
                </Typography>
                <Box
                  sx={{
                    width: 34,
                    height: 34,
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    bgcolor: `${c.color}18`,
                    color: c.color,
                    border: `1px solid ${c.color}30`,
                  }}
                >
                  {c.icon}
                </Box>
              </Box>
              {loading ? (
                <Skeleton variant="text" width="65%" height={38} />
              ) : (
                <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.02em', color: c.title === 'Company Balance' ? c.color : 'text.primary' }}>
                  {c.value}
                </Typography>
              )}
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                {c.subtitle}
              </Typography>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* ROW 2: SELECTED PERIOD REPORT (TODAY / 7D / 30D / ALL) */}
      <Card elevation={0} sx={{ ...glassCard, p: 2.2 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.8, flexWrap: 'wrap', gap: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <BarChartIcon sx={{ fontSize: 20, color: '#6366f1' }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
              {activeRangeLabel} Performance Report
            </Typography>
          </Box>
          {range === 'all' && (
            <Typography variant="caption" color="text.secondary">
              Wallet credit/referral totals reflect recent 30-day ledger slice for speed
            </Typography>
          )}
        </Box>

        <Grid container spacing={1.5}>
          {reportCards.map((item) => (
            <Grid item xs={6} sm={4} md={2} key={item.title}>
              <Box
                onClick={() => navigate(item.path)}
                sx={{
                  p: 1.6,
                  borderRadius: '14px',
                  cursor: 'pointer',
                  bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.025)',
                  border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(15,23,42,0.06)',
                  transition: 'border-color 0.15s ease',
                  '&:hover': { borderColor: item.color },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.8 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.67rem' }}>
                    {item.title}
                  </Typography>
                  <Box sx={{ color: item.color, display: 'flex' }}>{item.icon}</Box>
                </Box>
                {loading ? (
                  <Skeleton variant="text" width="55%" height={28} />
                ) : (
                  <Typography variant="h6" sx={{ fontWeight: 900, fontSize: '1.15rem', lineHeight: 1.2 }}>
                    {item.value}
                  </Typography>
                )}
                {item.sub && (
                  <Typography variant="caption" color="text.disabled" sx={{ fontSize: '0.65rem' }}>
                    {item.sub}
                  </Typography>
                )}
              </Box>
            </Grid>
          ))}
        </Grid>
      </Card>

      {/* ROW 3: 7-DAY TREND CHART + PIPELINE & ACTION QUEUE */}
      <Grid container spacing={2.2} alignItems="stretch">
        {/* Left: 7-Day Trend Bar Chart */}
        <Grid item xs={12} lg={7} sx={{ display: 'flex' }}>
          <Card elevation={0} sx={{ ...glassCard, p: 2.5, width: '100%', display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                  7-Day Live Reviews & Payout Trend
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Daily verified live deliverables vs total wallet credits (IST)
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '3px', bgcolor: '#10b981' }} />
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Live</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                  <Box sx={{ width: 9, height: 9, borderRadius: '3px', bgcolor: '#6366f1' }} />
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: '0.7rem' }}>Credits</Typography>
                </Box>
              </Box>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(7, 1fr)',
                gap: 1.2,
                alignItems: 'end',
                height: 200,
                pt: 2,
                borderBottom: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(15,23,42,0.08)',
              }}
            >
              {(loading ? Array.from({ length: 7 }) : trend7d).map((day, idx) => {
                if (loading) {
                  return <Skeleton key={idx} variant="rounded" height={120} sx={{ borderRadius: '8px' }} />;
                }
                const liveH = Math.max(4, Math.round((day.live / maxTrendLive) * 145));
                const payH = Math.max(4, Math.round((day.payout / maxTrendPayout) * 145));
                return (
                  <Tooltip
                    key={day.key}
                    arrow
                    title={`${day.label}: ${day.live} Live reviews • ${formatINR(day.payout)} credited`}
                  >
                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.6, cursor: 'pointer' }}>
                      <Typography variant="caption" sx={{ fontSize: '0.62rem', fontWeight: 800, color: '#10b981' }}>
                        {day.live}
                      </Typography>
                      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.4, height: 150 }}>
                        <Box
                          sx={{
                            width: { xs: 8, sm: 13 },
                            height: liveH,
                            borderRadius: '6px 6px 2px 2px',
                            background: 'linear-gradient(180deg, #10b981 0%, #059669 100%)',
                            transition: 'height 0.4s ease',
                          }}
                        />
                        <Box
                          sx={{
                            width: { xs: 8, sm: 13 },
                            height: payH,
                            borderRadius: '6px 6px 2px 2px',
                            background: 'linear-gradient(180deg, #6366f1 0%, #4f46e5 100%)',
                            transition: 'height 0.4s ease',
                          }}
                        />
                      </Box>
                    </Box>
                  </Tooltip>
                );
              })}
            </Box>

            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1 }}>
              {trend7d.map((day) => (
                <Box key={day.key} sx={{ textAlign: 'center' }}>
                  <Typography variant="caption" sx={{ fontWeight: 700, fontSize: '0.66rem', color: 'text.secondary', display: 'block' }}>
                    {day.label}
                  </Typography>
                  <Typography variant="caption" sx={{ fontSize: '0.6rem', color: '#6366f1', fontWeight: 700 }}>
                    {formatShortINR(day.payout)}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Card>
        </Grid>

        {/* Right: Review Pipeline & Entity Snapshot */}
        <Grid item xs={12} lg={5} sx={{ display: 'flex' }}>
          <Card elevation={0} sx={{ ...glassCard, p: 2.5, width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 2 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 0.4 }}>
                Review Pipeline Breakdown
              </Typography>
              <Typography variant="caption" color="text.secondary">
                All-time total: {totalReviews.toLocaleString()} submissions
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.4, mt: 2 }}>
                {[
                  { label: 'Live / Approved', count: reviewBreakdown.live, color: '#10b981' },
                  { label: 'Under Review (Pending)', count: reviewBreakdown.underReview, color: '#f59e0b' },
                  { label: 'Not Live / Rejected', count: reviewBreakdown.notLive, color: '#ef4444' },
                ].map((row) => {
                  const pct = totalReviews > 0 ? Math.round((row.count / totalReviews) * 100) : 0;
                  return (
                    <Box key={row.label}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.5 }}>
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          {row.label}
                        </Typography>
                        <Typography variant="caption" sx={{ fontWeight: 800, color: row.color }}>
                          {row.count.toLocaleString()} ({pct}%)
                        </Typography>
                      </Box>
                      <LinearProgress
                        variant="determinate"
                        value={pct}
                        sx={{
                          height: 8,
                          borderRadius: 4,
                          bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)',
                          '& .MuiLinearProgress-bar': { bgcolor: row.color, borderRadius: 4 },
                        }}
                      />
                    </Box>
                  );
                })}
              </Box>
            </Box>

            <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)' }} />

            {/* Platform Entities Compact Strip */}
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', mb: 1.2 }}>
                Platform Entities
              </Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 1 }}>
                {[
                  { label: 'Users', val: entities.users, color: '#06b6d4', icon: <GroupIcon sx={{ fontSize: 15 }} />, path: '/users' },
                  { label: 'Apps', val: entities.apps, color: '#10b981', icon: <AppsIcon sx={{ fontSize: 15 }} />, path: '/app-list' },
                  { label: 'Bulkers', val: entities.bulkers, color: '#f59e0b', icon: <HandshakeIcon sx={{ fontSize: 15 }} />, path: '/payments/bulkers' },
                  { label: 'Providers', val: entities.providers, color: '#6366f1', icon: <StorefrontIcon sx={{ fontSize: 15 }} />, path: '/payments/providers' },
                  { label: 'Clients', val: entities.clients, color: '#8b5cf6', icon: <BusinessIcon sx={{ fontSize: 15 }} />, path: '/payments/clients' },
                ].map((e) => (
                  <Box
                    key={e.label}
                    onClick={() => navigate(e.path)}
                    sx={{
                      p: 1,
                      borderRadius: '11px',
                      textAlign: 'center',
                      cursor: 'pointer',
                      bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.025)',
                      border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(15,23,42,0.06)',
                      '&:hover': { borderColor: e.color },
                    }}
                  >
                    <Box sx={{ color: e.color, display: 'flex', justifyContent: 'center', mb: 0.2 }}>{e.icon}</Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 900, lineHeight: 1.1 }}>
                      {loading ? '—' : e.val.toLocaleString()}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.6rem', fontWeight: 700 }}>
                      {e.label}
                    </Typography>
                  </Box>
                ))}
              </Box>
            </Box>
          </Card>
        </Grid>
      </Grid>

      {/* ROW 4: QUICK ACTIONS BAR */}
      <Card elevation={0} sx={{ ...glassCard, p: 2 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(3, 1fr)', lg: 'repeat(6, 1fr)' }, gap: 1.2 }}>
          {quickActions.map((act) => (
            <Box
              key={act.title}
              onClick={() => navigate(act.path)}
              sx={{
                p: 1.4,
                borderRadius: '13px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 1.2,
                bgcolor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.02)',
                border: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(15,23,42,0.06)',
                transition: 'all 0.15s ease',
                '&:hover': {
                  borderColor: act.color,
                  bgcolor: `${act.color}10`,
                },
              }}
            >
              <Box
                sx={{
                  width: 34,
                  height: 34,
                  borderRadius: '10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: `${act.color}18`,
                  color: act.color,
                  flexShrink: 0,
                }}
              >
                {act.icon}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="caption" sx={{ fontWeight: 800, display: 'block', lineHeight: 1.2 }} noWrap>
                  {act.title}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.64rem' }} noWrap>
                  {act.desc}
                </Typography>
              </Box>
            </Box>
          ))}
        </Box>
      </Card>

      {/* ROW 5: RECENT ACTIVITY FEEDS */}
      <Grid container spacing={2.2}>
        <Grid item xs={12} md={6}>
          <Card elevation={0} sx={{ ...glassCard, p: 2.2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                Recent Earner Signups
              </Typography>
              <Button size="small" endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />} onClick={() => navigate('/users')} sx={{ fontWeight: 700, fontSize: '0.72rem', textTransform: 'none' }}>
                View All
              </Button>
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="rounded" height={46} />)
                : recentUsers.map((u) => {
                    const name = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.earner_id;
                    return (
                      <Box
                        key={u.earner_id}
                        sx={{
                          px: 1.4,
                          py: 1,
                          borderRadius: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                          bgcolor: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.02)',
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
                          <Avatar sx={{ width: 32, height: 32, fontSize: '0.78rem', fontWeight: 800, bgcolor: 'rgba(6,182,212,0.18)', color: '#06b6d4' }}>
                            {name[0]?.toUpperCase() || 'U'}
                          </Avatar>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="caption" sx={{ fontWeight: 800, display: 'block' }} noWrap>
                              {name}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem', fontFamily: 'monospace' }} noWrap>
                              {u.earner_id}
                            </Typography>
                          </Box>
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexShrink: 0 }}>
                          <Typography variant="caption" color="text.disabled" sx={{ fontSize: '0.65rem', display: 'flex', alignItems: 'center', gap: 0.3 }}>
                            <AccessTimeOutlinedIcon sx={{ fontSize: 12 }} />
                            {timeAgo(u.created_at)}
                          </Typography>
                          <Chip
                            size="small"
                            label={u.status || 'Active'}
                            sx={{
                              height: 19,
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              bgcolor: 'rgba(16,185,129,0.14)',
                              color: '#10b981',
                            }}
                          />
                        </Box>
                      </Box>
                    );
                  })}
            </Box>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card elevation={0} sx={{ ...glassCard, p: 2.2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                Recent Published Apps
              </Typography>
              <Button size="small" endIcon={<ArrowForwardIcon sx={{ fontSize: 14 }} />} onClick={() => navigate('/app-list')} sx={{ fontWeight: 700, fontSize: '0.72rem', textTransform: 'none' }}>
                View All
              </Button>
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
              {loading
                ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} variant="rounded" height={46} />)
                : recentApps.map((a) => (
                    <Box
                      key={a.task_id}
                      sx={{
                        px: 1.4,
                        py: 1,
                        borderRadius: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                        bgcolor: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.02)',
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 0 }}>
                        <Chip
                          size="small"
                          label={`#${a.task_id}`}
                          sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800, bgcolor: 'rgba(99,102,241,0.15)', color: '#6366f1' }}
                        />
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="caption" sx={{ fontWeight: 800, display: 'block' }} noWrap>
                            {a.app_name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.65rem' }}>
                            Sponsor ₹{a.sponsor_amount || 0} • User ₹{a.members_reward || 0}
                          </Typography>
                        </Box>
                      </Box>
                      <Typography variant="caption" color="text.disabled" sx={{ fontSize: '0.65rem', flexShrink: 0 }}>
                        {timeAgo(a.created_at)}
                      </Typography>
                    </Box>
                  ))}
            </Box>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
