import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box, Typography, Paper, Grid, Card, Table, TableBody,
  TableCell, TableContainer, TableHead, TableRow, TextField,
  MenuItem, Button, IconButton, Chip, Avatar, Stack, CircularProgress,
  Divider, useTheme, Snackbar, FormControl, Select, Dialog,
  DialogTitle, DialogContent, DialogActions, Checkbox, FormControlLabel,
  InputAdornment, Tooltip
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DownloadIcon from '@mui/icons-material/Download';
import RefreshIcon from '@mui/icons-material/Refresh';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import CalendarTodayIcon from '@mui/icons-material/CalendarToday';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import CloseIcon from '@mui/icons-material/Close';
import PrintIcon from '@mui/icons-material/Print';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import PaymentIcon from '@mui/icons-material/Payment';
import VerifiedIcon from '@mui/icons-material/Verified';
import BusinessIcon from '@mui/icons-material/Business';
import PhoneIcon from '@mui/icons-material/Phone';
import EmailIcon from '@mui/icons-material/Email';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { supabase } from '../supabaseClient';
import {
  getProviderIdVariants,
  calculateProviderFinances,
  formatINR,
  formatMonthTitle,
  getAppMonthKey
} from '../utils/providerPaymentCalculations';
import { invalidateProviderFinancesCache } from '../utils/providerFinancesCache';

export default function ProviderInvoiceDetails() {
  const theme = useTheme();
  const navigate = useNavigate();
  const { providerId: rawProviderId } = useParams();
  const identifier = decodeURIComponent(rawProviderId || '');

  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [provider, setProvider] = useState(null);
  const [apps, setApps] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [transactions, setTransactions] = useState([]);

  // Active billing month (YYYY-MM)
  const [selectedMonth, setSelectedMonth] = useState('');

  // Settle Payment Modal State
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('DIRECT_BANK_TRANSFER');
  const [payUtr, setPayUtr] = useState('');
  const [payNote, setPayNote] = useState('');
  const [syncToCompanyFund, setSyncToCompanyFund] = useState(true);
  const [markFullyPaidWithCutoff, setMarkFullyPaidWithCutoff] = useState(false);
  const [paying, setPaying] = useState(false);

  const [toast, setToast] = useState({ open: false, type: 'success', title: '', message: '' });

  const showToast = (type, title, message = '') => {
    setToast({ open: true, type, title, message });
  };

  const copyToClipboard = (text, label = 'Copied') => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    showToast('success', `${label} Copied!`, text);
  };

  const formatKolkataDate = (dateStr) => {
    if (!dateStr) return '—';
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return dateStr;
    }
  };

  const fetchProviderAndBilling = async () => {
    if (!identifier) return;
    setLoading(true);
    try {
      // 1. Fetch Provider Profile
      let pData = null;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);

      if (isUuid) {
        const { data: byId } = await supabase
          .from('providers')
          .select('*')
          .eq('id', identifier)
          .maybeSingle();
        pData = byId;
      }

      if (!pData) {
        const { data: byProviderId } = await supabase
          .from('providers')
          .select('*')
          .eq('provider_id', identifier)
          .maybeSingle();
        pData = byProviderId;
      }

      if (!pData && !isUuid) {
        const { data: fallbackById } = await supabase
          .from('providers')
          .select('*')
          .eq('id', identifier)
          .maybeSingle();
        pData = fallbackById;
      }

      setProvider(pData);

      const targetVariants = getProviderIdVariants(pData?.provider_id || identifier);

      // 2. Fetch ALL apps sponsored by this provider (paginated in 1000-row chunks to bypass Supabase PostgREST row cap)
      let appsData = [];
      let appFrom = 0;
      const appStep = 1000;
      while (true) {
        const { data: appPage, error: aErr } = await supabase
          .from('apps')
          .select('id, app_name, app_package, task_id, sponsor_type, sponsor_id, sponsor_amount, members_reward, app_date, created_at')
          .eq('sponsor_type', 'Provider')
          .order('app_date', { ascending: true, nullsFirst: false })
          .order('id', { ascending: true })
          .range(appFrom, appFrom + appStep - 1);

        if (aErr) throw aErr;
        appsData = appsData.concat(appPage || []);
        if (!appPage || appPage.length < appStep) break;
        appFrom += appStep;
      }

      const providerApps = (appsData || []).filter((a) => {
        if (!a.sponsor_id) return false;
        const sId = String(a.sponsor_id).trim().toLowerCase();
        const sClean = sId.replace(/^novaira\/provider\//i, '');
        return targetVariants.some((v) => {
          const vClean = String(v).replace(/^NOVAIRA\/PROVIDER\//i, '').toLowerCase();
          return sClean === vClean || sId === String(v).toLowerCase();
        });
      });

      setApps(providerApps);

      const appIds = providerApps.map((a) => a.id);

      // 3. Concurrently fetch reviews and transactions
      let allReviews = [];
      if (appIds.length > 0) {
        // Chunk fetching reviews if many apps
        const chunkSize = 200;
        for (let i = 0; i < appIds.length; i += chunkSize) {
          const sliceIds = appIds.slice(i, i + chunkSize);
          let from = 0;
          const step = 1000;
          while (true) {
            const { data: revPage, error: revErr } = await supabase
              .from('review_submit_data')
              .select('id, app_id, status, submitted_at')
              .in('app_id', sliceIds)
              .in('status', ['Live', 'Approved'])
              .range(from, from + step - 1);

            if (revErr) {
              console.error('Reviews fetch error:', revErr);
              break;
            }
            allReviews = allReviews.concat(revPage || []);
            if (!revPage || revPage.length < step) break;
            from += step;
          }
        }
      }

      // Fetch payment transactions matching this provider
      const { data: txData } = await supabase
        .from('individual_wallet_transactions')
        .select('*')
        .in('earner_id', targetVariants)
        .order('created_at', { ascending: false });

      setReviews(allReviews);
      setTransactions(txData || []);
    } catch (err) {
      console.error('Failed to load provider bill details:', err);
      showToast('error', 'Failed to Load', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProviderAndBilling();
  }, [identifier]);

  // Calculated Finances using APP DATE grouping
  const calculatedFinances = useMemo(() => {
    return calculateProviderFinances({
      provider,
      apps,
      reviews,
      transactions
    });
  }, [provider, apps, reviews, transactions]);

  const { byMonth, monthKeys } = calculatedFinances;

  // Auto-select latest month
  useEffect(() => {
    if (monthKeys.length > 0) {
      if (!selectedMonth || !monthKeys.includes(selectedMonth)) {
        setSelectedMonth(monthKeys[0]);
      }
    }
  }, [monthKeys, selectedMonth]);

  const currentMonthData = byMonth[selectedMonth] || {
    monthKey: selectedMonth,
    grossTotal: 0,
    liveCount: 0,
    apps: {}
  };

  const currentMonthApps = useMemo(() => {
    return Object.values(currentMonthData.apps).sort((a, b) => {
      const dateA = a.appDate ? new Date(a.appDate).getTime() : 0;
      const dateB = b.appDate ? new Date(b.appDate).getTime() : 0;
      if (dateA !== dateB) return dateA - dateB;
      return String(a.taskId || '').localeCompare(String(b.taskId || ''), undefined, { numeric: true });
    });
  }, [currentMonthData.apps]);

  // Corporate Invoice Number
  const cleanProviderCode = (provider?.provider_id || identifier || 'PRV1').replace(/[^a-zA-Z0-9]/g, '');
  const invoiceNumber = `NV-PRV-INV-${(selectedMonth || '2026-10').replace('-', '')}-${cleanProviderCode}`;

  const paymentMethodLabels = {
    DIRECT_BANK_TRANSFER: 'Direct Bank Transfer (IMPS/NEFT)',
    UPI: 'UPI Auto-Settlement',
    NEFT_RTGS: 'Corporate RTGS Settlement',
    WALLET_TRANSFER: 'Novaira Pay Partner Wallet'
  };

  // Matched payments for this specific month / invoice
  const matchedPaymentTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (tx.transaction_type !== 'Debit') return false;
      const st = (tx.status || 'Completed').toLowerCase();
      if (st === 'cancelled' || st === 'rejected' || st === 'failed') return false;

      const payout = tx.payout_details || tx.metadata || {};
      const desc = String(tx.description || '').toLowerCase();
      const invNumLower = invoiceNumber.toLowerCase();
      const monthLower = String(selectedMonth || '').toLowerCase();

      return (
        payout.invoice_number === invoiceNumber ||
        payout.billing_month === selectedMonth ||
        desc.includes(invNumLower) ||
        (desc.includes('invoice') && desc.includes(monthLower))
      );
    });
  }, [transactions, invoiceNumber, selectedMonth]);

  const totalPaidAmount = useMemo(() => {
    return matchedPaymentTransactions.reduce((acc, tx) => acc + (parseFloat(tx.amount) || 0), 0);
  }, [matchedPaymentTransactions]);

  const totalCutOffAmount = useMemo(() => {
    return matchedPaymentTransactions.reduce(
      (acc, tx) => acc + (parseFloat(tx.payout_details?.cut_off_amount || tx.metadata?.cut_off_amount) || 0),
      0
    );
  }, [matchedPaymentTransactions]);

  const grossTotal = currentMonthData.grossTotal || 0;
  const remainingBalance = Math.max(0, grossTotal - totalPaidAmount - totalCutOffAmount);
  const isFullyPaid = grossTotal > 0 && remainingBalance <= 0.01;
  const isPartiallyPaid = (totalPaidAmount > 0 || totalCutOffAmount > 0) && remainingBalance > 0.01;
  const isUnpaid = totalPaidAmount === 0 && totalCutOffAmount === 0;

  // Live preview of optional cut-off / deduction inside settle modal
  const enteredPayAmount = parseFloat(payAmount) || 0;
  const potentialCutoff =
    enteredPayAmount > 0 && enteredPayAmount < remainingBalance - 0.01
      ? Number((remainingBalance - enteredPayAmount).toFixed(2))
      : 0;

  const activePaymentStatus = isFullyPaid ? 'PAID' : isPartiallyPaid ? 'PARTIAL' : 'PENDING';

  const allUtrList = matchedPaymentTransactions
    .map((tx) => tx.utr_id || tx.payout_details?.utr_number || tx.metadata?.utr_number || tx.transaction_id)
    .filter(Boolean);

  const activePaymentUtr = allUtrList.length > 0 ? allUtrList.join(', ') : 'Pending Settlement';

  const activePaymentMethod =
    matchedPaymentTransactions[0]?.payout_details?.payment_method ||
    matchedPaymentTransactions[0]?.metadata?.payment_method ||
    'DIRECT_BANK_TRANSFER';

  const activePaymentDate = matchedPaymentTransactions.length > 0
    ? matchedPaymentTransactions
        .map((tx) => (tx.created_at ? formatKolkataDate(tx.created_at) : ''))
        .filter(Boolean)
        .join(', ')
    : 'Awaiting Settlement';

  const handleOpenPayModal = () => {
    const defaultPayAmount = remainingBalance > 0 ? remainingBalance : grossTotal;
    setPayAmount(defaultPayAmount > 0 ? String(defaultPayAmount) : '');
    setPayMethod('DIRECT_BANK_TRANSFER');
    setPayUtr(`UTR-${Date.now().toString().slice(-6)}`);
    setPayNote(
      isPartiallyPaid
        ? `Partial settlement for ${formatMonthTitle(selectedMonth)} provider invoice (${invoiceNumber})`
        : `Settlement for ${formatMonthTitle(selectedMonth)} provider invoice (${invoiceNumber})`
    );
    setSyncToCompanyFund(true);
    setMarkFullyPaidWithCutoff(false);
    setPayModalOpen(true);
  };

  const handleExecutePayment = async () => {
    const numAmt = parseFloat(payAmount);
    if (!payAmount || isNaN(numAmt) || numAmt <= 0) {
      showToast('warning', 'Invalid Amount', 'Please enter a valid payout amount.');
      return;
    }

    const appliedCutOff =
      markFullyPaidWithCutoff && numAmt < remainingBalance - 0.01
        ? Number((remainingBalance - numAmt).toFixed(2))
        : 0;

    setPaying(true);
    try {
      const providerCode = provider?.provider_id || identifier;
      const providerUuid = provider?.id;
      const generatedTrxId = `PRV-PAY-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

      const payoutDetails = {
        provider_id: providerCode,
        provider_uuid: providerUuid,
        provider_name: provider?.name,
        invoice_number: invoiceNumber,
        billing_month: selectedMonth,
        payment_method: payMethod,
        utr_number: payUtr || null,
        synced_to_company_fund: Boolean(syncToCompanyFund),
        cut_off_amount: appliedCutOff,
        is_cutoff_settlement: appliedCutOff > 0,
        settled_in_full: appliedCutOff > 0 || numAmt >= remainingBalance - 0.01,
        processed_by: 'Admin Treasury Desk'
      };

      const baseDescription = payNote || `Provider invoice settlement for ${formatMonthTitle(selectedMonth)}`;
      const finalDescription =
        appliedCutOff > 0
          ? `${baseDescription} [Cut-off: ₹${appliedCutOff.toFixed(2)} — Settled in Full]`
          : baseDescription;

      const walletPayload = {
        transaction_id: generatedTrxId,
        earner_id: providerCode,
        amount: numAmt,
        transaction_type: 'Debit',
        description: finalDescription,
        status: 'Completed',
        utr_id: payUtr || null,
        payout_details: payoutDetails,
        // Disable DB trigger copy (which always copies as Debit / individual_wallet)
        // We manually log provider settlements as Credit in company_fund_transactions below.
        sync_to_company_fund: false
      };

      const { data: insertedWallet, error: wErr } = await supabase
        .from('individual_wallet_transactions')
        .insert(walletPayload)
        .select('id')
        .single();

      if (wErr) {
        console.error('Transaction insert error:', wErr);
        throw wErr;
      }

      if (syncToCompanyFund) {
        const companyFundPayload = {
          transaction_id: generatedTrxId,
          transaction_type: 'Credit',
          amount: numAmt,
          reference_type: 'provider',
          reference_id: invoiceNumber,
          party_type: 'provider',
          party_id: providerCode,
          description: finalDescription,
          status: 'Completed',
          related_transaction_id: insertedWallet?.id || null,
          metadata: {
            ...payoutDetails,
            utr_id: payUtr || null,
            source_table: 'individual_wallet_transactions',
            source: 'provider_invoice'
          }
        };

        const { error: cfErr } = await supabase
          .from('company_fund_transactions')
          .upsert(companyFundPayload, { onConflict: 'transaction_id' });

        if (cfErr) {
          console.error('Company fund Credit sync error:', cfErr);
          throw new Error(`Payment recorded in provider ledger, but failed to sync Credit to Company Fund: ${cfErr.message}`);
        }
      } else {
        await supabase
          .from('company_fund_transactions')
          .delete()
          .eq('transaction_id', generatedTrxId);
      }

      setPayModalOpen(false);
      showToast(
        'success',
        appliedCutOff > 0 ? 'Invoice Settled in Full!' : 'Payment Recorded!',
        `Provider invoice ${invoiceNumber} settled with ₹${numAmt.toFixed(2)}${appliedCutOff > 0 ? ` + ₹${appliedCutOff.toFixed(2)} cut-off` : ''}${syncToCompanyFund ? ' (Credited to Company Fund)' : ''}.`
      );

      invalidateProviderFinancesCache();
      await fetchProviderAndBilling();
    } catch (err) {
      console.error('Payment error:', err);
      showToast('error', 'Payment Failed', err.message);
    } finally {
      setPaying(false);
    }
  };

  // Helper: Format plain INR currency safely for jsPDF standard fonts (no broken glyph)
  const formatPdfINR = (num) => {
    const val = Number(num) || 0;
    return `INR ${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  // Helper: Convert numeric amount to Indian English words (classic Tally style)
  const amountToIndianWords = (amount) => {
    const num = Math.max(0, Number(amount) || 0);
    const rupees = Math.floor(num);
    const paise = Math.round((num - rupees) * 100);

    const ones = [
      '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
      'Seventeen', 'Eighteen', 'Nineteen'
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const twoDigits = (n) => {
      if (n < 20) return ones[n];
      return tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : '');
    };

    const threeDigits = (n) => {
      const h = Math.floor(n / 100);
      const r = n % 100;
      return (h ? `${ones[h]} Hundred${r ? ' ' : ''}` : '') + (r ? twoDigits(r) : '');
    };

    const convert = (n) => {
      if (n === 0) return 'Zero';
      const crore = Math.floor(n / 10000000);
      n %= 10000000;
      const lakh = Math.floor(n / 100000);
      n %= 100000;
      const thousand = Math.floor(n / 1000);
      n %= 1000;
      const parts = [];
      if (crore) parts.push(`${twoDigits(crore)} Crore`);
      if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
      if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
      if (n) parts.push(threeDigits(n));
      return parts.join(' ');
    };

    const rupeeWords = convert(rupees);
    if (paise > 0) {
      return `INR ${rupeeWords} and ${twoDigits(paise)} Paise Only`;
    }
    return `INR ${rupeeWords} Only`;
  };

  // Classic Tally-Style Text-Form A4 Invoice PDF (No GST / No Tax Mentioned, Crisp INR Formatting)
  const handleDownloadVectorPdf = async () => {
    setDownloadingPdf(true);
    showToast('success', 'Generating PDF...', 'Compiling Tally-style A4 Invoice.');

    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 10;
      const contentWidth = pageWidth - margin * 2;
      const halfWidth = contentWidth / 2;
      const qtrWidth = contentWidth / 4;
      const rightColX = margin + halfWidth;

      const invoiceDateStr = new Date().toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });

      const drawThinRect = (x, y, w, h) => {
        doc.setDrawColor(40, 40, 40);
        doc.setLineWidth(0.25);
        doc.rect(x, y, w, h);
      };

      const drawThinLine = (x1, y1, x2, y2) => {
        doc.setDrawColor(40, 40, 40);
        doc.setLineWidth(0.25);
        doc.line(x1, y1, x2, y2);
      };

      // 1. Centered Top Title (Strictly "INVOICE" - no GST / no Tax)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(0, 0, 0);
      doc.text('INVOICE', pageWidth / 2, margin + 5, { align: 'center' });

      // 2. Top Header Box: Seller (Left) & Invoice Meta Grid (Right)
      const topBoxY = margin + 8;
      const sellerBoxH = 30;
      drawThinRect(margin, topBoxY, contentWidth, sellerBoxH);
      drawThinLine(rightColX, topBoxY, rightColX, topBoxY + sellerBoxH);

      // Left: Seller / Company Details
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(0, 0, 0);
      doc.text('Novaira Global Business Solutions Pvt. Ltd.', margin + 3, topBoxY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 30, 30);
      doc.text('Department: Partner & Provider Settlements', margin + 3, topBoxY + 11.5);
      doc.text('E-Mail: support@payments.novairasolution.com', margin + 3, topBoxY + 16.5);
      doc.text('Website: novairasolution.com', margin + 3, topBoxY + 21.5);
      doc.text('Currency: INR (Indian Rupee)', margin + 3, topBoxY + 26.5);

      // Right: Classic Tally 4-row Metadata Grid
      const metaRowH = sellerBoxH / 3;
      drawThinLine(rightColX, topBoxY + metaRowH, margin + contentWidth, topBoxY + metaRowH);
      drawThinLine(rightColX, topBoxY + metaRowH * 2, margin + contentWidth, topBoxY + metaRowH * 2);
      drawThinLine(rightColX + qtrWidth, topBoxY, rightColX + qtrWidth, topBoxY + metaRowH * 2);

      // Row 1: Invoice No. | Dated
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(60, 60, 60);
      doc.text('Invoice No.', rightColX + 2, topBoxY + 3.2);
      doc.text('Dated', rightColX + qtrWidth + 2, topBoxY + 3.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text(invoiceNumber, rightColX + 2, topBoxY + 7.5, { maxWidth: qtrWidth - 3 });
      doc.text(invoiceDateStr, rightColX + qtrWidth + 2, topBoxY + 7.5);

      // Row 2: Billing Cycle | Payment Status
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(60, 60, 60);
      doc.text('Billing Cycle', rightColX + 2, topBoxY + metaRowH + 3.2);
      doc.text('Payment Status', rightColX + qtrWidth + 2, topBoxY + metaRowH + 3.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text(formatMonthTitle(selectedMonth, true), rightColX + 2, topBoxY + metaRowH + 7.5);
      const statusLabel = isFullyPaid ? 'PAID' : isPartiallyPaid ? 'PARTIALLY PAID' : 'PENDING';
      doc.text(statusLabel, rightColX + qtrWidth + 2, topBoxY + metaRowH + 7.5);

      // Row 3: Mode / Terms of Payment & Ref
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(60, 60, 60);
      doc.text('Mode / Reference (UTR)', rightColX + 2, topBoxY + metaRowH * 2 + 3.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(0, 0, 0);
      const methodText = paymentMethodLabels[activePaymentMethod] || activePaymentMethod;
      doc.text(`${methodText} | UTR: ${activePaymentUtr}`, rightColX + 2, topBoxY + metaRowH * 2 + 7.5, {
        maxWidth: halfWidth - 4
      });

      // 3. Buyer (Bill To) Box + Settlement Snapshot Box
      const buyerY = topBoxY + sellerBoxH;
      const buyerH = 24;
      drawThinRect(margin, buyerY, contentWidth, buyerH);
      drawThinLine(rightColX, buyerY, rightColX, buyerY + buyerH);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(60, 60, 60);
      doc.text('Buyer (Bill to)', margin + 3, buyerY + 4);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(0, 0, 0);
      doc.text(provider?.name || 'Provider Agency', margin + 3, buyerY + 9);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(25, 25, 25);
      doc.text(`Provider ID: ${provider?.provider_id || identifier}`, margin + 3, buyerY + 13.8);
      const contactLine = [
        provider?.phone ? `Phone: ${provider.phone}` : null,
        provider?.email ? `Email: ${provider.email}` : null
      ].filter(Boolean).join('  |  ');
      if (contactLine) {
        doc.text(contactLine, margin + 3, buyerY + 18.5, { maxWidth: halfWidth - 6 });
      }
      doc.text('Account Type: Sponsor Provider / Agency', margin + 3, buyerY + 22.3);

      // Right side of Buyer row: Payment Dates & Balance Summary
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(60, 60, 60);
      doc.text('Settlement Details', rightColX + 2, buyerY + 4);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(25, 25, 25);
      doc.text(`Payment Date(s): ${activePaymentDate}`, rightColX + 2, buyerY + 9.2, { maxWidth: halfWidth - 4 });
      doc.text(`Disbursed / Paid: ${formatPdfINR(totalPaidAmount)}`, rightColX + 2, buyerY + 14.2);
      if (totalCutOffAmount > 0.01) {
        doc.text(`Cut-off / Deduction: ${formatPdfINR(totalCutOffAmount)}`, rightColX + 2, buyerY + 18.5);
      }
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      doc.text(`Balance Due: ${formatPdfINR(remainingBalance)}`, rightColX + 2, buyerY + 22.5);

      // 4. Tally-Style Itemized Particulars Table (Serially sorted by appDate ascending)
      const tableRows = currentMonthApps.map((item, idx) => [
        String(idx + 1),
        `${item.appName}\nTask ID: #${item.taskId}`,
        formatKolkataDate(item.appDate),
        String(item.liveCount),
        Number(item.rate || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
        'Review',
        formatPdfINR(item.appTotal)
      ]);

      if (tableRows.length === 0) {
        tableRows.push(['1', `Provider Operations (${formatMonthTitle(selectedMonth, true)})`, '—', '0', '0.00', 'Review', 'INR 0.00']);
      }

      autoTable(doc, {
        startY: buyerY + buyerH,
        margin: { left: margin, right: margin, bottom: 14 },
        head: [['Sl No.', 'Description of Services', 'App Date', 'Quantity', 'Rate (INR)', 'per', 'Amount (INR)']],
        body: tableRows,
        foot: [[
          '',
          'Total',
          '',
          String(currentMonthData.liveCount || 0),
          '',
          '',
          formatPdfINR(grossTotal)
        ]],
        showFoot: 'lastPage',
        theme: 'grid',
        headStyles: {
          fillColor: [242, 242, 242],
          textColor: [0, 0, 0],
          fontSize: 7.5,
          fontStyle: 'bold',
          halign: 'center',
          lineColor: [40, 40, 40],
          lineWidth: 0.25
        },
        footStyles: {
          fillColor: [245, 245, 245],
          textColor: [0, 0, 0],
          fontSize: 8,
          fontStyle: 'bold',
          lineColor: [40, 40, 40],
          lineWidth: 0.25
        },
        styles: {
          font: 'helvetica',
          fontSize: 7.5,
          textColor: [0, 0, 0],
          cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
          lineColor: [40, 40, 40],
          lineWidth: 0.2,
          valign: 'middle'
        },
        columnStyles: {
          0: { cellWidth: 11, halign: 'center' },
          1: { cellWidth: 'auto', fontStyle: 'bold' },
          2: { cellWidth: 23, halign: 'center' },
          3: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
          4: { cellWidth: 22, halign: 'right' },
          5: { cellWidth: 15, halign: 'center' },
          6: { cellWidth: 32, halign: 'right', fontStyle: 'bold' }
        }
      });

      // 5. Bottom Tally Footer Grid: Amount in Words + Settlement Summary + Signatory
      let curY = doc.lastAutoTable.finalY;
      const hasCutOff = totalCutOffAmount > 0.01;
      const wordsBoxH = 14;
      const summaryBoxH = hasCutOff ? 34 : 28;
      const signBoxH = 26;
      const neededHeight = wordsBoxH + summaryBoxH + signBoxH + 10;

      if (curY + neededHeight > pageHeight - margin) {
        doc.addPage();
        curY = margin;
      }

      // Amount Chargeable (in words)
      drawThinRect(margin, curY, contentWidth, wordsBoxH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(60, 60, 60);
      doc.text('Amount Chargeable (in words)', margin + 3, curY + 4.2);
      doc.setFont('helvetica', 'italic');
      doc.text('E. & O.E.', margin + contentWidth - 3, curY + 4.2, { align: 'right' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text(amountToIndianWords(grossTotal), margin + 3, curY + 9.8, { maxWidth: contentWidth - 6 });
      curY += wordsBoxH;

      // Settlement Summary Row (Left: Payment History, Right: Totals)
      drawThinRect(margin, curY, contentWidth, summaryBoxH);
      drawThinLine(rightColX, curY, rightColX, curY + summaryBoxH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text('Payment / Settlement Summary', margin + 3, curY + 5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(30, 30, 30);
      if (matchedPaymentTransactions.length === 0) {
        doc.text('No settlement payments recorded yet for this billing cycle.', margin + 3, curY + 10.5);
      } else {
        matchedPaymentTransactions.slice(0, 4).forEach((tx, idx) => {
          const pDate = tx.created_at ? formatKolkataDate(tx.created_at) : '—';
          const pAmt = formatPdfINR(tx.amount);
          const pUtr = tx.utr_id || tx.payout_details?.utr_number || tx.transaction_id || '-';
          doc.text(`${idx + 1}. ${pDate}  |  ${pAmt}  |  Ref: ${pUtr}`, margin + 3, curY + 10 + idx * 4.5, {
            maxWidth: halfWidth - 6
          });
        });
      }

      // Right: Totals Table (strictly no Tax/GST)
      const labelX = rightColX + 3;
      const valueX = margin + contentWidth - 3;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(30, 30, 30);
      doc.text('Gross Invoice Total', labelX, curY + 6);
      doc.setFont('helvetica', 'bold');
      doc.text(formatPdfINR(grossTotal), valueX, curY + 6, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.text('Less: Paid / Disbursed', labelX, curY + 11.5);
      doc.setFont('helvetica', 'bold');
      doc.text(`- ${formatPdfINR(totalPaidAmount)}`, valueX, curY + 11.5, { align: 'right' });

      let balanceLineY = curY + 16;
      if (hasCutOff) {
        doc.setFont('helvetica', 'normal');
        doc.text('Less: Cut-off / Deduction', labelX, curY + 17);
        doc.setFont('helvetica', 'bold');
        doc.text(`- ${formatPdfINR(totalCutOffAmount)}`, valueX, curY + 17, { align: 'right' });
        balanceLineY = curY + 21.5;
      }

      drawThinLine(rightColX, balanceLineY, margin + contentWidth, balanceLineY);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text('Net Balance Due', labelX, balanceLineY + 6.5);
      doc.text(formatPdfINR(remainingBalance), valueX, balanceLineY + 6.5, { align: 'right' });

      curY += summaryBoxH;

      // Declaration & Authorised Signatory Row
      drawThinRect(margin, curY, contentWidth, signBoxH);
      drawThinLine(rightColX, curY, rightColX, curY + signBoxH);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 0, 0);
      doc.text('Declaration', margin + 3, curY + 5.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(40, 40, 40);
      doc.text(
        'We declare that this invoice shows the actual value of the services described and that all particulars are true and correct.',
        margin + 3,
        curY + 10.5,
        { maxWidth: halfWidth - 6 }
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(0, 0, 0);
      doc.text('for Novaira Global Business Solutions Pvt. Ltd.', margin + contentWidth - 3, curY + 6, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text('Authorised Signatory', margin + contentWidth - 3, curY + signBoxH - 4, { align: 'right' });

      // Footer note + Page Numbers on every page
      const totalPages = doc.internal.getNumberOfPages();
      for (let p = 1; p <= totalPages; p++) {
        doc.setPage(p);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(80, 80, 80);
        doc.text('This is a Computer Generated Invoice', pageWidth / 2, pageHeight - 5, { align: 'center' });
        if (totalPages > 1) {
          doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 5, { align: 'right' });
        }
      }

      // Save PDF file
      const fileName = `Novaira_Invoice_${cleanProviderCode}_${selectedMonth || 'Statement'}.pdf`;
      doc.save(fileName);
      showToast('success', 'PDF Ready!', `Downloaded ${fileName}`);
    } catch (err) {
      console.error('Error generating vector PDF:', err);
      showToast('error', 'PDF Export Failed', err.message);
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 8, textAlign: 'center', maxWidth: 800, mx: 'auto' }}>
        <CircularProgress size={46} thickness={4} />
        <Typography variant="body1" sx={{ fontWeight: 750, mt: 3, color: 'text.primary' }}>
          Compiling Provider Invoice Records...
        </Typography>
        <Typography variant="caption" color="text.secondary">
          Auditing sponsored campaigns, verified live deliverables, and billing cycles.
        </Typography>
      </Box>
    );
  }

  if (!provider) {
    return (
      <Box sx={{ p: 6, textAlign: 'center', maxWidth: 640, mx: 'auto' }}>
        <Typography variant="h5" sx={{ fontWeight: 900, mb: 1 }}>Provider Agency Not Found</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          Could not locate any active provider matching identifier "{identifier}".
        </Typography>
        <Button
          variant="contained"
          onClick={() => navigate('/payments/providers/invoices')}
          sx={{ borderRadius: '12px', fontWeight: 800, textTransform: 'none' }}
        >
          Return to Provider Invoices
        </Button>
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1240, mx: 'auto', px: { xs: 1.5, sm: 3 }, py: 3 }}>
      {/* 1. TOP EXECUTIVE HEADER BANNER */}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2.5, sm: 3 },
          mb: 3,
          borderRadius: '24px',
          border: `1px solid ${theme.palette.divider}`,
          background: theme.palette.mode === 'dark'
            ? 'linear-gradient(135deg, rgba(30,41,59,0.7) 0%, rgba(15,23,42,0.9) 100%)'
            : 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
          boxShadow: theme.palette.mode === 'dark'
            ? '0 10px 30px rgba(0,0,0,0.35)'
            : '0 10px 25px rgba(15,23,42,0.04)'
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, flexWrap: 'wrap', gap: 2.5 }}>
          {/* Provider Profile */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Button
              startIcon={<ArrowBackIcon />}
              onClick={() => navigate('/payments/providers/invoices')}
              sx={{
                borderRadius: '12px',
                fontWeight: 750,
                textTransform: 'none',
                minWidth: 'auto',
                px: 1.5,
                bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
                color: 'text.primary',
                '&:hover': {
                  bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : '#e2e8f0'
                }
              }}
            >
              Providers
            </Button>

            <Avatar
              sx={{
                width: 52,
                height: 52,
                fontSize: '1.25rem',
                fontWeight: 900,
                bgcolor: '#f59e0b',
                boxShadow: '0 4px 14px rgba(245, 158, 11, 0.3)'
              }}
            >
              {(provider.name || 'P').charAt(0).toUpperCase()}
            </Avatar>

            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.02em', color: 'text.primary' }}>
                  {provider.name}
                </Typography>
                <Chip
                  icon={<VerifiedIcon sx={{ fontSize: '14px !important', color: '#f59e0b !important' }} />}
                  label={provider.provider_id}
                  size="small"
                  onClick={() => copyToClipboard(provider.provider_id, 'Provider ID')}
                  clickable
                  sx={{
                    fontFamily: 'monospace',
                    fontWeight: 800,
                    fontSize: '0.75rem',
                    borderRadius: '8px',
                    bgcolor: 'rgba(245, 158, 11, 0.12)',
                    color: '#d97706',
                    border: '1px solid rgba(245, 158, 11, 0.25)'
                  }}
                />
                <Chip
                  label="Provider Agency"
                  size="small"
                  color="warning"
                  sx={{ fontWeight: 800, fontSize: '0.72rem', borderRadius: '8px', height: 24 }}
                />
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 0.6, flexWrap: 'wrap' }}>
                {provider.phone && (
                  <Box
                    component="span"
                    onClick={() => copyToClipboard(provider.phone, 'Phone')}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.5,
                      fontSize: '0.78rem',
                      color: 'text.secondary',
                      cursor: 'pointer',
                      '&:hover': { color: 'primary.main' }
                    }}
                  >
                    <PhoneIcon sx={{ fontSize: 13 }} />
                    {provider.phone}
                  </Box>
                )}
                {provider.email && (
                  <Box
                    component="span"
                    onClick={() => copyToClipboard(provider.email, 'Email')}
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.5,
                      fontSize: '0.78rem',
                      color: 'text.secondary',
                      cursor: 'pointer',
                      '&:hover': { color: 'primary.main' }
                    }}
                  >
                    <EmailIcon sx={{ fontSize: 13 }} />
                    {provider.email}
                  </Box>
                )}
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <BusinessIcon sx={{ fontSize: 13 }} />
                  {apps.length} Managed Campaigns
                </Typography>
              </Box>
            </Box>
          </Box>

          {/* Action Hub Buttons */}
          <Stack direction="row" spacing={1.2} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Button
              variant="outlined"
              size="small"
              startIcon={<PrintIcon />}
              onClick={() => window.print()}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 750,
                fontSize: '0.82rem',
                borderWidth: '1.5px',
                px: 2
              }}
            >
              Print
            </Button>

            <Button
              variant="contained"
              size="small"
              color="primary"
              startIcon={downloadingPdf ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />}
              disabled={downloadingPdf}
              onClick={handleDownloadVectorPdf}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 800,
                fontSize: '0.82rem',
                px: 2.2,
                boxShadow: '0 4px 14px rgba(37,99,235,0.3)'
              }}
            >
              {downloadingPdf ? 'Exporting...' : 'PDF Bill'}
            </Button>

            <Button
              variant="contained"
              size="small"
              color={isFullyPaid ? 'success' : isPartiallyPaid ? 'warning' : 'success'}
              startIcon={<PaymentIcon />}
              disabled={isFullyPaid}
              onClick={handleOpenPayModal}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 800,
                fontSize: '0.82rem',
                px: 2.4,
                boxShadow: isFullyPaid ? 'none' : '0 4px 14px rgba(16,185,129,0.3)'
              }}
            >
              {isFullyPaid ? 'Settled (Paid)' : isPartiallyPaid ? `Settle Bal (${formatINR(remainingBalance)})` : 'Settle Payment'}
            </Button>
          </Stack>
        </Box>
      </Paper>

      {/* 2. BILLING MONTH & YEAR DROPDOWN SELECTOR */}
      <Paper
        elevation={0}
        sx={{
          p: 2,
          mb: 3,
          borderRadius: '20px',
          border: `1px solid ${theme.palette.divider}`,
          bgcolor: theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.6)' : '#ffffff'
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4 }}>
            <Avatar sx={{ width: 38, height: 38, bgcolor: 'rgba(245, 158, 11, 0.12)', color: '#d97706' }}>
              <CalendarMonthIcon sx={{ fontSize: 22 }} />
            </Avatar>
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 850, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'text.secondary', fontSize: '0.74rem' }}>
                Billing Cycle (Month & Year):
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Select invoice statement period grouped by App Release Date
              </Typography>
            </Box>
          </Box>

          {/* Month & Year Select Dropdown */}
          <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 380 } }}>
            <Select
              value={selectedMonth || ''}
              onChange={(e) => setSelectedMonth(e.target.value)}
              displayEmpty
              renderValue={(selected) => {
                if (!selected) return <span style={{ color: '#94a3b8' }}>Select Month & Year</span>;
                const mData = byMonth[selected] || {};
                return (
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', pr: 0.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <CalendarTodayIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                      <Typography sx={{ fontWeight: 800, fontSize: '0.88rem', color: 'text.primary' }}>
                        {formatMonthTitle(selected)}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      label={`${mData.liveCount || 0} Live (${formatINR(mData.grossTotal || 0)})`}
                      color="primary"
                      sx={{ fontWeight: 800, fontSize: '0.72rem', height: 22, borderRadius: '6px' }}
                    />
                  </Box>
                );
              }}
              sx={{
                borderRadius: '14px',
                bgcolor: theme.palette.mode === 'dark' ? 'rgba(30,41,59,0.7)' : '#f8fafc',
                fontWeight: 800,
                border: `1px solid ${theme.palette.divider}`,
                '& .MuiSelect-select': {
                  py: 1,
                  px: 1.8,
                  display: 'flex',
                  alignItems: 'center'
                }
              }}
            >
              {monthKeys.map((mk) => {
                const mData = byMonth[mk] || {};
                return (
                  <MenuItem
                    key={mk}
                    value={mk}
                    sx={{
                      py: 1.3,
                      px: 2,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 2
                    }}
                  >
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
                      <CalendarTodayIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                      <Typography sx={{ fontWeight: 800, fontSize: '0.88rem' }}>
                        {formatMonthTitle(mk)}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      label={`${mData.liveCount || 0} Live • ${formatINR(mData.grossTotal || 0)}`}
                      sx={{
                        fontWeight: 750,
                        fontSize: '0.72rem',
                        bgcolor: selectedMonth === mk ? 'primary.main' : 'rgba(100,116,139,0.1)',
                        color: selectedMonth === mk ? '#fff' : 'text.secondary',
                        borderRadius: '8px'
                      }}
                    />
                  </MenuItem>
                );
              })}
              {monthKeys.length === 0 && (
                <MenuItem value="" disabled>No billing cycles recorded</MenuItem>
              )}
            </Select>
          </FormControl>
        </Box>
      </Paper>

      {/* 3. 4 EXECUTIVE FINTECH TELEMETRY KPI PODS */}
      <Grid container spacing={2.5} sx={{ mb: 3.5 }}>
        {/* Metric 1: Month Gross */}
        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: '20px',
              border: '1.5px solid rgba(37,99,235,0.25)',
              bgcolor: theme.palette.mode === 'dark' ? 'rgba(37,99,235,0.06)' : 'rgba(37,99,235,0.03)',
              height: '100%'
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 800, color: 'primary.main', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Gross Billed
              </Typography>
              <Avatar sx={{ width: 34, height: 34, bgcolor: 'rgba(37,99,235,0.12)', color: 'primary.main' }}>
                <ReceiptLongIcon sx={{ fontSize: 18 }} />
              </Avatar>
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 900, color: 'text.primary', letterSpacing: '-0.02em' }}>
              {formatINR(grossTotal)}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.6 }}>
              {currentMonthData.liveCount} verified live deliverables
            </Typography>
          </Paper>
        </Grid>

        {/* Metric 2: Paid Disbursed */}
        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: '20px',
              border: '1.5px solid rgba(16,185,129,0.25)',
              bgcolor: theme.palette.mode === 'dark' ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.03)',
              height: '100%'
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 800, color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Paid / Disbursed
              </Typography>
              <Avatar sx={{ width: 34, height: 34, bgcolor: 'rgba(16,185,129,0.12)', color: '#10b981' }}>
                <CheckCircleIcon sx={{ fontSize: 18 }} />
              </Avatar>
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 900, color: '#10b981', letterSpacing: '-0.02em' }}>
              {formatINR(totalPaidAmount)}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.6 }}>
              {matchedPaymentTransactions.length} settlement transaction(s) recorded
              {totalCutOffAmount > 0.01 ? ` • ${formatINR(totalCutOffAmount)} cut-off` : ''}
            </Typography>
          </Paper>
        </Grid>

        {/* Metric 3: Outstanding Due */}
        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: '20px',
              border: `1.5px solid ${remainingBalance > 0.01 ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
              bgcolor: remainingBalance > 0.01
                ? theme.palette.mode === 'dark' ? 'rgba(239,68,68,0.06)' : 'rgba(239,68,68,0.03)'
                : theme.palette.mode === 'dark' ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.03)',
              height: '100%'
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: 800,
                  color: remainingBalance > 0.01 ? '#dc2626' : '#10b981',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em'
                }}
              >
                Outstanding Due
              </Typography>
              <Avatar
                sx={{
                  width: 34,
                  height: 34,
                  bgcolor: remainingBalance > 0.01 ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)',
                  color: remainingBalance > 0.01 ? '#dc2626' : '#10b981'
                }}
              >
                <AccountBalanceIcon sx={{ fontSize: 18 }} />
              </Avatar>
            </Box>
            <Typography
              variant="h4"
              sx={{
                fontWeight: 900,
                color: remainingBalance > 0.01 ? '#dc2626' : '#10b981',
                letterSpacing: '-0.02em'
              }}
            >
              {formatINR(remainingBalance)}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.6 }}>
              {isFullyPaid
                ? 'Fully settled & cleared'
                : isPartiallyPaid
                ? `Partial balance of ${formatINR(grossTotal)}`
                : 'Awaiting settlement payout'}
            </Typography>
          </Paper>
        </Grid>

        {/* Metric 4: Campaign Apps */}
        <Grid item xs={12} sm={6} md={3}>
          <Paper
            elevation={0}
            sx={{
              p: 2.5,
              borderRadius: '20px',
              border: `1px solid ${theme.palette.divider}`,
              bgcolor: theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.6)' : '#ffffff',
              height: '100%'
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Campaign Apps
              </Typography>
              <Avatar sx={{ width: 34, height: 34, bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : '#f1f5f9', color: 'text.primary' }}>
                <VerifiedIcon sx={{ fontSize: 18 }} />
              </Avatar>
            </Box>
            <Typography variant="h4" sx={{ fontWeight: 900, color: 'text.primary', letterSpacing: '-0.02em' }}>
              {currentMonthApps.length} Apps
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.6 }}>
              {formatMonthTitle(selectedMonth)} operational cycle
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* 4. THE OFFICIAL CORPORATE PROVIDER BILL (CENTERPIECE DOCUMENT) */}
      <Box
        sx={{
          bgcolor: '#ffffff',
          color: '#0f172a',
          p: { xs: 2.5, sm: 4, md: 5 },
          borderRadius: '24px',
          border: '1px solid #e2e8f0',
          boxShadow: '0 16px 48px rgba(15,23,42,0.06)',
          maxWidth: 1040,
          mx: 'auto',
          mb: 4,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'
        }}
      >
        {/* Bill Top Bar */}
        <Box
          sx={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            pb: 3,
            borderBottom: '2px solid #f1f5f9',
            flexWrap: 'wrap',
            gap: 2
          }}
        >
          {/* Novaira Corporate Logo & Registered Entity */}
          <Box>
            <Box sx={{ mb: 1.5 }}>
              <Box
                component="img"
                src="/novaira_logo.jpg"
                alt="Novaira Business Solutions"
                sx={{
                  height: 54,
                  width: 'auto',
                  borderRadius: '12px',
                  objectFit: 'contain',
                  display: 'block',
                  boxShadow: '0 3px 10px rgba(0,0,0,0.08)'
                }}
                onError={(e) => {
                  e.target.style.display = 'none';
                }}
              />
            </Box>
            <Typography sx={{ fontSize: '0.82rem', color: '#475569', lineHeight: 1.5 }}>
              <strong style={{ color: '#0f172a' }}>Novaira Global Business Solutions Pvt. Ltd.</strong><br />
              Corporate Treasury & Provider Sponsorship Desk<br />
              <b>Email:</b> support@payments.novairasolution.com | <b>Web:</b> novairasolution.com
            </Typography>
          </Box>

          {/* Bill Meta & Status */}
          <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
            <Typography sx={{ fontSize: '1.9rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.02em', lineHeight: 1 }}>
              PROVIDER INVOICE
            </Typography>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                mt: 0.8,
                px: 1.2,
                py: 0.4,
                borderRadius: '8px',
                bgcolor: '#f1f5f9',
                cursor: 'pointer',
                '&:hover': { bgcolor: '#e2e8f0' }
              }}
              onClick={() => copyToClipboard(invoiceNumber, 'Invoice Number')}
            >
              <Typography sx={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '0.84rem', color: '#334155' }}>
                #{invoiceNumber}
              </Typography>
              <ContentCopyIcon sx={{ fontSize: 13, color: '#64748b' }} />
            </Box>

            <Box sx={{ mt: 1.5 }}>
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.8,
                  bgcolor: isFullyPaid ? '#ecfdf5' : isPartiallyPaid ? '#fff7ed' : '#fffbeb',
                  color: isFullyPaid ? '#059669' : isPartiallyPaid ? '#ea580c' : '#d97706',
                  px: 1.8,
                  py: 0.5,
                  borderRadius: '100px',
                  border: '1px solid',
                  borderColor: isFullyPaid ? '#a7f3d0' : isPartiallyPaid ? '#fed7aa' : '#fde68a'
                }}
              >
                <CheckCircleIcon sx={{ fontSize: 15 }} />
                <Typography sx={{ fontWeight: 800, fontSize: '0.74rem', letterSpacing: '0.04em' }}>
                  {isFullyPaid
                    ? 'SETTLED & FULLY PAID'
                    : isPartiallyPaid
                    ? `PARTIALLY PAID (${formatINR(totalPaidAmount)})`
                    : 'PENDING DISBURSEMENT'}
                </Typography>
              </Box>
            </Box>
          </Box>
        </Box>

        {/* Two-Column Information Cards */}
        <Grid container spacing={2.5} sx={{ py: 3, borderBottom: '1px solid #f1f5f9' }}>
          {/* Card 1: Billed To / Agency */}
          <Grid item xs={12} sm={6}>
            <Box sx={{ p: 2, borderRadius: '16px', bgcolor: '#f8fafc', border: '1px solid #e2e8f0', height: '100%' }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', mb: 0.8 }}>
                BILLED TO / AGENCY PARTNER
              </Typography>
              <Typography sx={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>
                {provider.name}
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, mt: 0.4 }}>
                <Typography sx={{ fontSize: '0.8rem', color: '#475569', fontFamily: 'monospace', fontWeight: 700 }}>
                  ID: {provider.provider_id}
                </Typography>
                <IconButton size="small" onClick={() => copyToClipboard(provider.provider_id, 'Provider ID')} sx={{ p: 0.2 }}>
                  <ContentCopyIcon sx={{ fontSize: 12, color: '#94a3b8' }} />
                </IconButton>
              </Box>
              {provider.phone && (
                <Typography sx={{ fontSize: '0.8rem', color: '#475569', mt: 0.3 }}>
                  <b>Phone:</b> {provider.phone}
                </Typography>
              )}
              {provider.email && (
                <Typography sx={{ fontSize: '0.8rem', color: '#475569', mt: 0.2 }}>
                  <b>Email:</b> {provider.email}
                </Typography>
              )}
              <Typography sx={{ fontSize: '0.8rem', color: '#f59e0b', fontWeight: 750, mt: 0.4 }}>
                <b>Account Class:</b> Agency Sponsor Account
              </Typography>
            </Box>
          </Grid>

          {/* Card 2: Settlement & Audit */}
          <Grid item xs={12} sm={6}>
            <Box sx={{ p: 2, borderRadius: '16px', bgcolor: '#f8fafc', border: '1px solid #e2e8f0', height: '100%' }}>
              <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.08em', mb: 0.8 }}>
                TREASURY SETTLEMENT & AUDIT
              </Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#334155', mb: 0.4 }}>
                <b>Billing Cycle:</b> <span style={{ fontWeight: 800 }}>{formatMonthTitle(selectedMonth)}</span>
              </Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#334155', mb: 0.4 }}>
                <b>Disbursement Method:</b> {paymentMethodLabels[activePaymentMethod] || activePaymentMethod}
              </Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#334155', mb: 0.4 }}>
                <b>Disbursed So Far:</b> <span style={{ color: '#059669', fontWeight: 800 }}>{formatINR(totalPaidAmount)}</span>
              </Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#334155', mb: 0.4, wordBreak: 'break-all' }}>
                <b>Bank Reference / UTR:</b>{' '}
                <span style={{ fontFamily: 'monospace', fontWeight: 700, color: totalPaidAmount > 0 ? '#2563eb' : '#64748b' }}>
                  {activePaymentUtr}
                </span>
              </Typography>
              <Typography sx={{ fontSize: '0.82rem', color: '#334155' }}>
                <b>Disbursement Date(s):</b> {activePaymentDate}
              </Typography>
            </Box>
          </Grid>
        </Grid>

        {/* Itemized Deliverables Table Header */}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 3, mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
          <Typography sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a', letterSpacing: '-0.01em' }}>
            Itemized Campaign Deliverables — {formatMonthTitle(selectedMonth)}
          </Typography>
          <Chip
            size="small"
            label={`${currentMonthApps.length} Applications • ${currentMonthData.liveCount} Total Live Reviews`}
            sx={{ fontWeight: 750, fontSize: '0.72rem', bgcolor: '#f1f5f9', color: '#475569' }}
          />
        </Box>

        {/* Itemized Table with APP DATE */}
        <TableContainer sx={{ border: '1px solid #e2e8f0', borderRadius: '16px', overflow: 'hidden', mb: 3 }}>
          <Table size="small">
            <TableHead sx={{ bgcolor: '#f8fafc' }}>
              <TableRow>
                <TableCell align="center" sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', py: 1.4, width: '60px' }}>
                  NO.
                </TableCell>
                <TableCell sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', minWidth: '220px' }}>
                  APPLICATION NAME & TASK
                </TableCell>
                <TableCell align="center" sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', width: '130px' }}>
                  APP DATE
                </TableCell>
                <TableCell align="center" sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', width: '120px' }}>
                  LIVE REVIEWS
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', width: '130px' }}>
                  SPONSOR RATE
                </TableCell>
                <TableCell align="right" sx={{ fontWeight: 850, fontSize: '0.74rem', color: '#475569', width: '140px' }}>
                  GROSS TOTAL (₹)
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {currentMonthApps.length > 0 ? (
                currentMonthApps.map((item, idx) => (
                  <TableRow
                    key={item.appId}
                    sx={{
                      '&:nth-of-type(even)': { bgcolor: '#fafafa' },
                      '&:hover': { bgcolor: '#f1f5f9' },
                      transition: 'background-color 0.15s'
                    }}
                  >
                    {/* Index */}
                    <TableCell align="center" sx={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 750, fontFamily: 'monospace' }}>
                      {String(idx + 1).padStart(2, '0')}
                    </TableCell>

                    {/* App Name & Task ID */}
                    <TableCell sx={{ py: 1.2 }}>
                      <Typography sx={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.3 }}>
                        {item.appName}
                      </Typography>
                      <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, mt: 0.3 }}>
                        <Chip
                          label={`Task ID: #${item.taskId}`}
                          size="small"
                          sx={{
                            height: 18,
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            fontFamily: 'monospace',
                            borderRadius: '6px',
                            bgcolor: '#f1f5f9',
                            color: '#475569'
                          }}
                        />
                      </Box>
                    </TableCell>

                    {/* APP DATE */}
                    <TableCell align="center">
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.6,
                          px: 1,
                          py: 0.35,
                          borderRadius: '8px',
                          bgcolor: item.appDate ? '#f1f5f9' : 'transparent',
                          border: item.appDate ? '1px solid #e2e8f0' : 'none'
                        }}
                      >
                        <CalendarTodayIcon sx={{ fontSize: 12, color: '#64748b' }} />
                        <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#334155' }}>
                          {formatKolkataDate(item.appDate)}
                        </Typography>
                      </Box>
                    </TableCell>

                    {/* Live Reviews Count */}
                    <TableCell align="center">
                      <Chip
                        label={`${item.liveCount} Live`}
                        size="small"
                        sx={{
                          height: 22,
                          fontSize: '0.72rem',
                          fontWeight: 800,
                          borderRadius: '8px',
                          bgcolor: item.liveCount > 0 ? '#ecfdf5' : '#f8fafc',
                          color: item.liveCount > 0 ? '#059669' : '#64748b',
                          border: `1px solid ${item.liveCount > 0 ? '#a7f3d0' : '#e2e8f0'}`
                        }}
                      />
                    </TableCell>

                    {/* Sponsor Rate */}
                    <TableCell align="right" sx={{ fontSize: '0.84rem', fontWeight: 700, color: '#475569' }}>
                      {formatINR(item.rate)}
                    </TableCell>

                    {/* Gross Total */}
                    <TableCell align="right" sx={{ fontSize: '0.9rem', fontWeight: 900, color: '#0f9d72' }}>
                      {formatINR(item.appTotal)}
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 5, color: '#64748b', fontSize: '0.86rem' }}>
                    No verified campaign review submissions recorded for {formatMonthTitle(selectedMonth)}.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {/* Calculation Summary Box */}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 3 }}>
          <Box
            sx={{
              width: { xs: '100%', sm: 360 },
              p: 2.2,
              borderRadius: '16px',
              bgcolor: '#f8fafc',
              border: '1px solid #e2e8f0'
            }}
          >
            <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>Verified Deliverables:</Typography>
              <Typography sx={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a' }}>
                {currentMonthData.liveCount} Reviews
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>Month Gross Invoiced:</Typography>
              <Typography sx={{ fontSize: '0.92rem', fontWeight: 850, color: '#0f172a' }}>
                {formatINR(grossTotal)}
              </Typography>
            </Box>

            <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
              <Typography sx={{ fontSize: '0.82rem', color: '#16a34a', fontWeight: 700 }}>
                Disbursed / Paid So Far:
              </Typography>
              <Typography sx={{ fontSize: '0.92rem', fontWeight: 850, color: '#16a34a' }}>
                - {formatINR(totalPaidAmount)}
              </Typography>
            </Box>

            {totalCutOffAmount > 0.01 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
                <Typography sx={{ fontSize: '0.82rem', color: '#d97706', fontWeight: 700 }}>
                  Cut-off / Deduction Applied:
                </Typography>
                <Typography sx={{ fontSize: '0.92rem', fontWeight: 850, color: '#d97706' }}>
                  - {formatINR(totalCutOffAmount)}
                </Typography>
              </Box>
            )}

            <Divider sx={{ my: 1.2, borderColor: '#cbd5e1' }} />

            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.5 }}>
              <Typography
                sx={{
                  fontSize: '0.95rem',
                  fontWeight: 900,
                  color: remainingBalance > 0.01 ? '#dc2626' : '#0f9d72'
                }}
              >
                {remainingBalance > 0.01 ? 'Outstanding Balance Due:' : 'Net Balance Due:'}
              </Typography>
              <Typography
                sx={{
                  fontSize: '1.25rem',
                  fontWeight: 900,
                  color: remainingBalance > 0.01 ? '#dc2626' : '#0f9d72'
                }}
              >
                {formatINR(remainingBalance)}
              </Typography>
            </Box>
          </Box>
        </Box>

        {/* Compliance Footer */}
        <Box sx={{ p: 2, borderRadius: '14px', bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <Typography sx={{ fontSize: '0.72rem', color: '#64748b', lineHeight: 1.6 }}>
            <b>COMPLIANCE & LEGAL NOTICE:</b> This monthly statement is dynamically compiled from verified live reviews for applications sponsored by <b>{provider.name}</b> in Novaira Database. Disbursed via {paymentMethodLabels[activePaymentMethod] || activePaymentMethod} under reference/UTR <code>{activePaymentUtr}</code>. Valid as an authorized digital statement.
          </Typography>
        </Box>
      </Box>

      {/* 5. SETTLEMENT PAYMENT LEDGER */}
      {matchedPaymentTransactions.length > 0 && (
        <Paper
          elevation={0}
          sx={{
            p: 3,
            mb: 4,
            borderRadius: '24px',
            border: `1px solid ${theme.palette.divider}`,
            bgcolor: theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.6)' : '#ffffff'
          }}
        >
          <Typography variant="h6" sx={{ fontWeight: 850, mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
            <AccountBalanceIcon sx={{ color: '#10b981' }} />
            Settlement Payment Ledger ({matchedPaymentTransactions.length} Recorded)
          </Typography>

          <TableContainer sx={{ border: `1px solid ${theme.palette.divider}`, borderRadius: '16px', overflow: 'hidden' }}>
            <Table size="small">
              <TableHead sx={{ bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : '#f8fafc' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem' }}>TRANSACTION ID / UTR</TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem' }}>DATE</TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem' }}>METHOD</TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.74rem' }}>SYNCED TO FUND</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, fontSize: '0.74rem' }}>AMOUNT</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {matchedPaymentTransactions.map((tx) => (
                  <TableRow key={tx.id || tx.transaction_id}>
                    <TableCell>
                      <Typography sx={{ fontFamily: 'monospace', fontWeight: 800, fontSize: '0.82rem', color: 'primary.main' }}>
                        {tx.transaction_id}
                      </Typography>
                      {tx.utr_id && (
                        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', fontFamily: 'monospace' }}>
                          UTR: {tx.utr_id}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem', color: 'text.secondary' }}>
                      {formatKolkataDate(tx.created_at)}
                    </TableCell>
                    <TableCell sx={{ fontSize: '0.8rem' }}>
                      {paymentMethodLabels[tx.payout_details?.payment_method] || tx.payout_details?.payment_method || 'Bank Transfer'}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={(tx.sync_to_company_fund || tx.payout_details?.synced_to_company_fund) ? 'Synced (Credit)' : 'Provider Only'}
                        size="small"
                        color={(tx.sync_to_company_fund || tx.payout_details?.synced_to_company_fund) ? 'success' : 'default'}
                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 900, color: '#10b981', fontSize: '0.88rem' }}>
                      {formatINR(tx.amount)}
                      {Number(tx.payout_details?.cut_off_amount || tx.metadata?.cut_off_amount || 0) > 0.01 && (
                        <Typography variant="caption" sx={{ display: 'block', color: '#d97706', fontWeight: 700, fontSize: '0.7rem' }}>
                          Cut-off: {formatINR(tx.payout_details?.cut_off_amount || tx.metadata?.cut_off_amount)}
                        </Typography>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {/* 6. PAY / SETTLE INVOICE DIALOG MODAL (1 ROW - 2 COLUMN COLLAPSED NO-SCROLL LAYOUT) */}
      <Dialog
        open={payModalOpen}
        onClose={() => !paying && setPayModalOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{
          backdrop: {
            sx: {
              backdropFilter: 'blur(8px)',
              backgroundColor: theme.palette.mode === 'dark' ? 'rgba(2, 6, 23, 0.65)' : 'rgba(15, 23, 42, 0.35)'
            }
          }
        }}
        PaperProps={{
          sx: {
            borderRadius: '24px',
            border: `1px solid ${theme.palette.divider}`,
            bgcolor: 'background.paper',
            p: 0,
            width: 'min(940px, 96vw)',
            maxWidth: 'none',
            maxHeight: '92vh',
            overflow: 'hidden',
            boxShadow: theme.palette.mode === 'dark'
              ? '0 24px 64px rgba(0,0,0,0.6)'
              : '0 24px 64px rgba(15,23,42,0.18)'
          }
        }}
      >
        <DialogTitle
          sx={{
            py: 2,
            px: 3,
            fontWeight: 900,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: `1px solid ${theme.palette.divider}`,
            bgcolor: theme.palette.mode === 'dark' ? 'rgba(30,41,59,0.55)' : '#f8fafc'
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4 }}>
            <Box
              sx={{
                width: 40,
                height: 40,
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(16,185,129,0.22) 0%, rgba(5,150,105,0.12) 100%)',
                border: '1px solid rgba(16,185,129,0.3)',
                color: '#10b981',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <PaymentIcon sx={{ fontSize: 20 }} />
            </Box>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 900, lineHeight: 1.2, letterSpacing: '-0.01em' }}>
                Settle Provider Invoice
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontSize: '0.74rem' }}>
                Verify invoice dues and record official settlement transaction
              </Typography>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
            <Chip
              label={`CYCLE: ${formatMonthTitle(selectedMonth).toUpperCase()}`}
              size="small"
              sx={{
                fontWeight: 800,
                fontSize: '0.68rem',
                letterSpacing: '0.04em',
                bgcolor: 'rgba(37, 99, 235, 0.1)',
                color: '#2563eb',
                border: '1px solid rgba(37, 99, 235, 0.25)',
                borderRadius: '8px'
              }}
            />
            <IconButton
              size="small"
              onClick={() => !paying && setPayModalOpen(false)}
              sx={{
                bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : '#eef2f6',
                '&:hover': { bgcolor: theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#e2e8f0' }
              }}
            >
              <CloseIcon sx={{ fontSize: 18 }} />
            </IconButton>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ px: 3, pb: 3, pt: '28px !important', overflowY: 'auto' }}>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: '1fr', md: '340px minmax(0, 1fr)' },
              gap: 3,
              alignItems: 'stretch'
            }}
          >
            {/* LEFT COLUMN: AUDIT DOSSIER */}
            <Box
              sx={{
                p: 2.4,
                borderRadius: '20px',
                border: '1px solid',
                borderColor: theme.palette.mode === 'dark' ? 'rgba(59,130,246,0.28)' : 'rgba(37,99,235,0.18)',
                background: theme.palette.mode === 'dark'
                  ? 'linear-gradient(160deg, rgba(30,58,138,0.18) 0%, rgba(15,23,42,0.7) 100%)'
                  : 'linear-gradient(160deg, #eff6ff 0%, #f8fafc 100%)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 2
              }}
            >
              <Box>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 850,
                      color: 'primary.main',
                      textTransform: 'uppercase',
                      letterSpacing: '0.07em',
                      fontSize: '0.68rem'
                    }}
                  >
                    Invoice Audit Dossier
                  </Typography>
                  <Chip
                    label={isFullyPaid ? 'FULLY PAID' : isPartiallyPaid ? 'PARTIAL DUE' : 'UNPAID'}
                    size="small"
                    color={isFullyPaid ? 'success' : isPartiallyPaid ? 'warning' : 'error'}
                    sx={{ height: 20, fontSize: '0.62rem', fontWeight: 850, borderRadius: '6px' }}
                  />
                </Box>

                {/* Copyable Invoice Number */}
                <Box
                  sx={{
                    px: 1.4,
                    py: 1.1,
                    borderRadius: '12px',
                    bgcolor: theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.65)' : '#ffffff',
                    border: `1px solid ${theme.palette.divider}`,
                    mb: 2,
                    cursor: 'pointer',
                    transition: 'border-color 0.15s',
                    '&:hover': { borderColor: 'primary.main' }
                  }}
                  onClick={() => copyToClipboard(invoiceNumber, 'Invoice Number')}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.62rem', fontWeight: 750, letterSpacing: '0.05em' }}>
                    INVOICE NUMBER
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mt: 0.2 }}>
                    <Typography sx={{ fontFamily: 'monospace', fontWeight: 850, fontSize: '0.82rem', color: 'primary.main' }}>
                      #{invoiceNumber}
                    </Typography>
                    <ContentCopyIcon sx={{ fontSize: 13, color: 'text.secondary' }} />
                  </Box>
                </Box>

                {/* Beneficiary Agency Profile */}
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, mb: 1.6 }}>
                  <Avatar
                    sx={{
                      width: 42,
                      height: 42,
                      bgcolor: 'rgba(245, 158, 11, 0.16)',
                      color: '#d97706',
                      fontWeight: 900,
                      border: '1px solid rgba(245, 158, 11, 0.3)'
                    }}
                  >
                    {(provider.name || 'P').charAt(0).toUpperCase()}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 900, lineHeight: 1.25 }} noWrap>
                      {provider.name}
                    </Typography>
                    <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary', fontWeight: 700, fontSize: '0.72rem' }}>
                      {provider.provider_id}
                    </Typography>
                  </Box>
                </Box>

                <Stack spacing={0.8} sx={{ pl: 0.3 }}>
                  {provider.phone && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                      <PhoneIcon sx={{ fontSize: 14, color: 'text.secondary' }} />
                      <Typography variant="caption" sx={{ fontWeight: 700 }}>
                        {provider.phone}
                      </Typography>
                    </Box>
                  )}
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                    <VerifiedIcon sx={{ fontSize: 14, color: '#10b981' }} />
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700 }}>
                      {currentMonthData.liveCount} Deliverables &bull; {currentMonthApps.length} Campaigns
                    </Typography>
                  </Box>
                </Stack>
              </Box>

              {/* Financial Summary Box */}
              <Box
                sx={{
                  p: 1.8,
                  borderRadius: '14px',
                  bgcolor: theme.palette.mode === 'dark' ? 'rgba(15,23,42,0.75)' : '#ffffff',
                  border: `1px solid ${theme.palette.divider}`,
                  boxShadow: theme.palette.mode === 'dark' ? 'none' : '0 4px 14px rgba(15,23,42,0.04)'
                }}
              >
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.6 }}>
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Total Invoiced</Typography>
                  <Typography variant="caption" sx={{ fontWeight: 850 }}>{formatINR(grossTotal)}</Typography>
                </Box>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.6 }}>
                  <Typography variant="caption" sx={{ color: '#10b981', fontWeight: 600 }}>Paid So Far</Typography>
                  <Typography variant="caption" sx={{ fontWeight: 850, color: '#10b981' }}>− {formatINR(totalPaidAmount)}</Typography>
                </Box>
                {totalCutOffAmount > 0.01 && (
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.6 }}>
                    <Typography variant="caption" sx={{ color: '#d97706', fontWeight: 600 }}>Cut-off Applied</Typography>
                    <Typography variant="caption" sx={{ fontWeight: 850, color: '#d97706' }}>− {formatINR(totalCutOffAmount)}</Typography>
                  </Box>
                )}

                <Divider sx={{ my: 1, borderColor: theme.palette.divider }} />

                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="body2" sx={{ fontWeight: 850, color: remainingBalance > 0.01 ? '#dc2626' : '#10b981' }}>
                    Outstanding Due
                  </Typography>
                  <Typography variant="h6" sx={{ fontWeight: 900, letterSpacing: '-0.02em', color: remainingBalance > 0.01 ? '#dc2626' : '#10b981' }}>
                    {formatINR(remainingBalance)}
                  </Typography>
                </Box>

                {/* Live Settlement Preview */}
                {enteredPayAmount > 0 && remainingBalance > 0.01 && (
                  <Box
                    sx={{
                      mt: 1.2,
                      px: 1.2,
                      py: 0.7,
                      borderRadius: '10px',
                      bgcolor: (markFullyPaidWithCutoff && potentialCutoff > 0) || enteredPayAmount >= remainingBalance - 0.01
                        ? 'rgba(16,185,129,0.1)'
                        : 'rgba(245,158,11,0.1)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}
                  >
                    <Typography variant="caption" sx={{ fontWeight: 750, fontSize: '0.68rem', color: 'text.secondary' }}>
                      After Settlement:
                    </Typography>
                    <Typography
                      variant="caption"
                      sx={{
                        fontWeight: 900,
                        fontSize: '0.72rem',
                        color: (markFullyPaidWithCutoff && potentialCutoff > 0) || enteredPayAmount >= remainingBalance - 0.01
                          ? '#059669'
                          : '#d97706'
                      }}
                    >
                      {(markFullyPaidWithCutoff && potentialCutoff > 0) || enteredPayAmount >= remainingBalance - 0.01
                        ? '₹0.00 (FULLY PAID)'
                        : `${formatINR(Math.max(0, remainingBalance - enteredPayAmount))} Due`}
                    </Typography>
                  </Box>
                )}
              </Box>
            </Box>

            {/* RIGHT COLUMN: SETTLEMENT CONTROLS */}
            <Box sx={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 2, minWidth: 0 }}>
              <Stack spacing={1.8}>
                {/* Payout Amount */}
                <TextField
                  label="Received / Settlement Amount (INR)"
                  type="number"
                  fullWidth
                  size="small"
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  helperText={
                    remainingBalance > 0
                      ? `Pending balance: ${formatINR(remainingBalance)}${potentialCutoff > 0 ? ` • Cut-off diff: ${formatINR(potentialCutoff)}` : ''}`
                      : 'Invoice is already settled in full'
                  }
                  slotProps={{
                    input: {
                      startAdornment: <InputAdornment position="start">₹</InputAdornment>,
                      endAdornment: (
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={() => setPayAmount(String(remainingBalance > 0 ? remainingBalance : grossTotal))}
                          sx={{
                            textTransform: 'none',
                            fontWeight: 800,
                            fontSize: '0.72rem',
                            py: 0.25,
                            px: 1.1,
                            minWidth: 'auto',
                            whiteSpace: 'nowrap',
                            borderRadius: '8px'
                          }}
                        >
                          Full Balance
                        </Button>
                      )
                    }
                  }}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px' } }}
                />

                {/* Channel & UTR Side-by-Side */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                    gap: 1.6
                  }}
                >
                  <TextField
                    select
                    label="Payment Channel / Method"
                    fullWidth
                    size="small"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px' } }}
                  >
                    <MenuItem value="DIRECT_BANK_TRANSFER">Direct Bank Transfer (IMPS/NEFT)</MenuItem>
                    <MenuItem value="UPI">UPI Auto-Settlement</MenuItem>
                    <MenuItem value="NEFT_RTGS">Corporate RTGS Settlement</MenuItem>
                    <MenuItem value="WALLET_TRANSFER">Novaira Pay Partner Wallet</MenuItem>
                  </TextField>

                  <TextField
                    label="Bank UTR / Reference No."
                    fullWidth
                    size="small"
                    value={payUtr}
                    onChange={(e) => setPayUtr(e.target.value)}
                    placeholder="e.g. UTR982348123"
                    slotProps={{
                      input: {
                        endAdornment: (
                          <Button
                            size="small"
                            onClick={() => setPayUtr(`UTR-${Date.now().toString().slice(-6)}`)}
                            sx={{ textTransform: 'none', fontWeight: 750, fontSize: '0.7rem', minWidth: 'auto', whiteSpace: 'nowrap' }}
                          >
                            Auto UTR
                          </Button>
                        )
                      }
                    }}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px' } }}
                  />
                </Box>

                {/* Notes */}
                <TextField
                  label="Settlement Description / Note"
                  multiline
                  rows={2}
                  fullWidth
                  size="small"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Enter audit remarks or transaction description..."
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px' } }}
                />

                {/* Optional Cut-off / Write-off to Mark Invoice Fully Paid */}
                {potentialCutoff > 0 && (
                  <Paper
                    elevation={0}
                    sx={{
                      p: 1.3,
                      borderRadius: '14px',
                      border: '1.5px solid',
                      borderColor: markFullyPaidWithCutoff ? 'rgba(245,158,11,0.55)' : theme.palette.divider,
                      bgcolor: markFullyPaidWithCutoff
                        ? theme.palette.mode === 'dark' ? 'rgba(245,158,11,0.12)' : 'rgba(245,158,11,0.07)'
                        : 'transparent',
                      transition: 'all 0.15s'
                    }}
                  >
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={markFullyPaidWithCutoff}
                          onChange={(e) => setMarkFullyPaidWithCutoff(e.target.checked)}
                          color="warning"
                          size="small"
                          sx={{ p: 0.5, mr: 0.6 }}
                        />
                      }
                      label={
                        <Box>
                          <Typography variant="body2" sx={{ fontWeight: 850, fontSize: '0.82rem', color: markFullyPaidWithCutoff ? '#d97706' : 'text.primary' }}>
                            Mark Invoice Fully Paid (Cut-off {formatINR(potentialCutoff)})
                          </Typography>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.7rem', lineHeight: 1.35 }}>
                            {markFullyPaidWithCutoff
                              ? `✅ ${formatINR(remainingBalance)} − ${formatINR(enteredPayAmount)} = ${formatINR(potentialCutoff)} recorded as cut-off. Invoice cleared! Only ${formatINR(enteredPayAmount)} credited to Company Fund.`
                              : `Optional: Check if provider deducted ${formatINR(potentialCutoff)} and you want to close this bill as FULLY PAID.`}
                          </Typography>
                        </Box>
                      }
                      sx={{ m: 0, width: '100%' }}
                    />
                  </Paper>
                )}

                {/* Sync to Company Fund */}
                <Paper
                  elevation={0}
                  sx={{
                    p: 1.3,
                    borderRadius: '14px',
                    border: '1.5px solid',
                    borderColor: syncToCompanyFund ? 'rgba(37,99,235,0.35)' : theme.palette.divider,
                    bgcolor: syncToCompanyFund
                      ? theme.palette.mode === 'dark' ? 'rgba(37,99,235,0.1)' : 'rgba(37,99,235,0.04)'
                      : 'transparent',
                    transition: 'all 0.15s'
                  }}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={syncToCompanyFund}
                        onChange={(e) => setSyncToCompanyFund(e.target.checked)}
                        color="primary"
                        size="small"
                        sx={{ p: 0.5, mr: 0.6 }}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 850, fontSize: '0.82rem' }}>
                          Sync to Company Fund Transactions
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontSize: '0.7rem', lineHeight: 1.35 }}>
                          {syncToCompanyFund
                            ? '✅ Automatically logs incoming provider payment (Credit) in Company Treasury ledger.'
                            : '❌ Only records in Provider ledger without affecting company funds.'}
                        </Typography>
                      </Box>
                    }
                    sx={{ m: 0, width: '100%' }}
                  />
                </Paper>
              </Stack>

              {/* Modal Action Buttons */}
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: 1.5,
                  pt: 1.6,
                  borderTop: `1px solid ${theme.palette.divider}`
                }}
              >
                <Button
                  onClick={() => setPayModalOpen(false)}
                  disabled={paying}
                  sx={{ borderRadius: '12px', fontWeight: 750, textTransform: 'none', px: 2.5 }}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleExecutePayment}
                  variant="contained"
                  color="success"
                  disabled={paying}
                  startIcon={paying ? <CircularProgress size={16} color="inherit" /> : <PaymentIcon />}
                  sx={{
                    borderRadius: '12px',
                    fontWeight: 850,
                    textTransform: 'none',
                    px: 3.5,
                    py: 1,
                    boxShadow: '0 6px 16px rgba(16,185,129,0.32)'
                  }}
                >
                  {paying ? 'Recording...' : markFullyPaidWithCutoff && potentialCutoff > 0 ? 'Settle & Clear Invoice' : 'Confirm & Record Payment'}
                </Button>
              </Box>
            </Box>
          </Box>
        </DialogContent>
      </Dialog>

      {/* 7. FLOATING TOAST NOTIFICATION */}
      <Snackbar
        open={toast.open}
        autoHideDuration={3200}
        onClose={() => setToast(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{ top: { xs: 20, sm: 28 }, zIndex: 99999 }}
      >
        <Paper
          elevation={12}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.4,
            py: 1,
            px: 2.2,
            borderRadius: '100px',
            bgcolor: theme.palette.mode === 'dark' ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
            border: '1px solid',
            borderColor:
              toast.type === 'success'
                ? 'rgba(16, 185, 129, 0.45)'
                : toast.type === 'warning'
                ? 'rgba(245, 158, 11, 0.45)'
                : 'rgba(239, 68, 68, 0.45)',
            boxShadow: '0 12px 36px rgba(0,0,0,0.2)',
            minWidth: { xs: 290, sm: 360 }
          }}
        >
          <Avatar
            sx={{
              width: 30,
              height: 30,
              bgcolor:
                toast.type === 'success'
                  ? 'rgba(16, 185, 129, 0.15)'
                  : toast.type === 'warning'
                  ? 'rgba(245, 158, 11, 0.15)'
                  : 'rgba(239, 68, 68, 0.15)',
              color:
                toast.type === 'success'
                  ? '#10b981'
                  : toast.type === 'warning'
                  ? '#f59e0b'
                  : '#ef4444'
            }}
          >
            {toast.type === 'success' && <CheckCircleIcon sx={{ fontSize: 18 }} />}
            {toast.type === 'warning' && <WarningAmberIcon sx={{ fontSize: 18 }} />}
            {toast.type === 'error' && <CloseIcon sx={{ fontSize: 18 }} />}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.86rem' }}>
              {toast.title}
            </Typography>
            {toast.message && (
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.78rem' }} noWrap>
                {toast.message}
              </Typography>
            )}
          </Box>
        </Paper>
      </Snackbar>
    </Box>
  );
}
