/**
 * Shared Fuzzy Matching, Wallet Economics, and Live List Sync utilities
 * Used by both AutomaticLiveList and BulkAutomaticLiveList.
 */

export function normalizeMatchText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function calculateNameMatch(submittedName, playStoreName) {
  if (!submittedName || !playStoreName) return 0;

  const s1 = normalizeMatchText(submittedName);
  const s2 = normalizeMatchText(playStoreName);

  if (!s1 || !s2) return 0;
  if (s1 === s2) return 100;

  // Compact match ignoring spaces (e.g. "Subha Deep" vs "Subhadeep")
  const c1 = s1.replace(/\s+/g, '');
  const c2 = s2.replace(/\s+/g, '');
  if (c1 === c2) return 99;

  // Substring or contain match
  if (c1.length > 2 && c2.length > 2) {
    if (s1.includes(s2) || s2.includes(s1) || c1.includes(c2) || c2.includes(c1)) {
      const ratio = Math.min(c1.length, c2.length) / Math.max(c1.length, c2.length);
      return Math.round(85 + (ratio * 15));
    }
  }

  // Token matching (supports single-character initials like "Rahul S" vs "Rahul Sharma")
  const words1 = s1.split(' ').filter(Boolean);
  const words2 = s2.split(' ').filter(Boolean);
  if (words1.length > 0 && words2.length > 0) {
    let matchedScore = 0;
    for (const w1 of words1) {
      if (words2.some(w2 => w2 === w1 || (w1.length > 2 && w2.includes(w1)) || (w2.length > 2 && w1.includes(w2)))) {
        matchedScore += 1;
      } else if (w1.length === 1 && words2.some(w2 => w2.startsWith(w1))) {
        matchedScore += 0.85;
      } else if (words2.some(w2 => w2.length === 1 && w1.startsWith(w2))) {
        matchedScore += 0.85;
      }
    }
    const tokenRatio = matchedScore / Math.max(words1.length, words2.length);
    if (tokenRatio >= 0.8) return Math.min(98, Math.round(tokenRatio * 95));
    if (tokenRatio >= 0.5) return Math.round(tokenRatio * 85);
  }

  // Levenshtein distance
  const len1 = s1.length;
  const len2 = s2.length;
  if (Math.abs(len1 - len2) > 8) return 0;

  const matrix = Array.from({ length: len1 + 1 }, () => Array(len2 + 1).fill(0));
  for (let i = 0; i <= len1; i++) matrix[i][0] = i;
  for (let j = 0; j <= len2; j++) matrix[0][j] = j;

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  const dist = matrix[len1][len2];
  const maxLen = Math.max(len1, len2);
  const score = Math.max(0, Math.round((1 - dist / maxLen) * 100));
  return score >= 60 ? score : 0;
}

/**
 * Match a list of review_submit_data members against Play Store reviews
 */
export function matchMembersAgainstReviews(membersList, playStoreReviews = [], threshold = 80) {
  const autoMatchedIds = [];

  const updated = (membersList || []).map(m => {
    let bestScore = 0;
    let matchedReview = null;

    const subName = (m.submitted_username || '').trim();
    const earnerName = (m.formatted_earner || '').split('(')[0].trim();

    for (const rev of playStoreReviews) {
      const pName = (rev.userName || '').trim();
      const score1 = calculateNameMatch(subName, pName);
      const score2 = calculateNameMatch(earnerName, pName);
      const score = Math.max(score1, score2);

      if (score > bestScore) {
        bestScore = score;
        matchedReview = rev;
      }
    }

    const isLiveAlready = m.status === 'Live';
    const isAutoMatched = bestScore >= threshold;

    if (isAutoMatched || isLiveAlready) {
      autoMatchedIds.push(m.id);
    }

    return {
      ...m,
      matchScore: bestScore,
      matchedReview,
      isAutoMatched
    };
  });

  return {
    updatedMembers: updated,
    autoMatchedIds: [...new Set(autoMatchedIds)]
  };
}

/**
 * Economics calculation (user reward & bulker profit)
 */
export function calculateMemberEconomics(m, details, desks = [], acceptances = []) {
  if (!details) {
    return {
      userReward: 0,
      bulkerProfit: 0,
      fullBulkerId: null,
      shouldCreditUserWallet: false,
      shouldCreditBulkerWallet: false,
      bulkerCode: 'DIRECT',
      bulkerName: 'Direct'
    };
  }

  const normalizeId = (val) => String(val ?? '').trim();
  const getShortBulkerCode = (id) => normalizeId(id).replace(/^NOVAIRA\/BULKER\//i, '').toUpperCase();

  const isPratik1 = (id) => {
    const short = getShortBulkerCode(id);
    return short === 'PRATIK1' || normalizeId(id).toUpperCase().includes('PRATIK1');
  };

  const rawBulkerId = m.bulker_id;
  const shortCode = getShortBulkerCode(rawBulkerId);

  const bulkerDesk = (desks || []).find(b => {
    const dbShort = getShortBulkerCode(b.bulker_id);
    return dbShort === shortCode || normalizeId(b.bulker_id).toLowerCase() === normalizeId(rawBulkerId).toLowerCase();
  });

  const fullBulkerId = bulkerDesk?.bulker_id || (rawBulkerId ? (rawBulkerId.includes('NOVAIRA/BULKER/') ? rawBulkerId : `NOVAIRA/BULKER/${rawBulkerId}`) : null);
  const bulkerCode = getShortBulkerCode(fullBulkerId || rawBulkerId) || 'DIRECT';
  const bulkerName = bulkerDesk?.full_name || m.bulker_full_name || bulkerCode;

  const isPratik = isPratik1(rawBulkerId) || isPratik1(fullBulkerId);

  const acceptance = (acceptances || []).find(a => {
    const aShort = getShortBulkerCode(a.bulker_id);
    return aShort === shortCode || normalizeId(a.bulker_id).toLowerCase() === normalizeId(rawBulkerId).toLowerCase();
  });

  const assignedList = details.assignedBulkersList || [];
  const bulkerAssignment = assignedList.find(b => getShortBulkerCode(b.bulker_id) === shortCode);

  let bulkerAssignedAmount = 0;
  if (acceptance && acceptance.assigned_amount && !isNaN(parseFloat(acceptance.assigned_amount))) {
    bulkerAssignedAmount = parseFloat(acceptance.assigned_amount);
  } else if (bulkerAssignment && bulkerAssignment.amount && !isNaN(parseFloat(bulkerAssignment.amount))) {
    bulkerAssignedAmount = parseFloat(bulkerAssignment.amount);
  } else {
    bulkerAssignedAmount = details.rawMemberReward || 0;
  }

  let userReward = 0;
  let bulkerProfit = 0;
  let shouldCreditUserWallet = false;
  let shouldCreditBulkerWallet = false;

  if (isPratik) {
    userReward = 8.00;
    bulkerProfit = Math.max(0, bulkerAssignedAmount - 8.00);
    shouldCreditUserWallet = true;
    shouldCreditBulkerWallet = bulkerProfit > 0;
  } else {
    const deskAccountType = String(bulkerDesk?.account_type || '').trim().toLowerCase();
    if (deskAccountType === 'wallet system') {
      userReward = 8.00;
      bulkerProfit = Math.max(0, bulkerAssignedAmount - 8.00);
      shouldCreditUserWallet = true;
      shouldCreditBulkerWallet = bulkerProfit > 0;
    } else {
      userReward = 0;
      bulkerProfit = bulkerAssignedAmount;
      shouldCreditUserWallet = false;
      shouldCreditBulkerWallet = bulkerProfit > 0;
    }
  }

  return {
    userReward,
    bulkerProfit,
    fullBulkerId,
    shouldCreditUserWallet,
    shouldCreditBulkerWallet,
    bulkerCode,
    bulkerName
  };
}

/**
 * Build referral bonus wallet transactions for selected Live earners.
 * - Credits ₹0.60 to the referrer whenever the referred earner is Live and the referrer exists in profiles
 *   (no longer requires the referrer to be Live on the same app).
 * - Matches earner_id / referral_code case-insensitively while preserving canonical DB earner_id.
 * - Treats null/empty bulker account_type as 'Wallet System' to match BulkerWalletList & BulkerInvoicesList.
 */
export async function buildReferralBonusTransactions({
  supabase,
  appId,
  appName = '',
  selectedEarners,
  members = [],
  desks = [],
  liveProfiles = [],
  existingDescriptions = new Set(),
  generateTrxId
}) {
  const normalizeId = (v) => String(v ?? '').trim();
  const normalizeKey = (v) => normalizeId(v).toUpperCase();
  const getShortBulkerCode = (id) => normalizeId(id).replace(/^NOVAIRA\/BULKER\//i, '').toUpperCase();

  const isPratik1 = (id) => {
    const short = getShortBulkerCode(id);
    return short === 'PRATIK1' || normalizeKey(id).includes('PRATIK1');
  };

  const findBulkerDesk = (bId) => {
    if (!bId) return null;
    const short = getShortBulkerCode(bId);
    const normLower = normalizeId(bId).toLowerCase();
    return (desks || []).find(b => {
      const dbShort = getShortBulkerCode(b.bulker_id);
      return dbShort === short || normalizeId(b.bulker_id).toLowerCase() === normLower;
    });
  };

  const profileByKey = {};
  (liveProfiles || []).forEach(p => {
    const k = normalizeKey(p.earner_id);
    if (k) profileByKey[k] = p;
  });

  // Collect referrer IDs missing from liveProfiles (e.g. referrer didn't submit this same app)
  const missingReferrerIds = [];
  const missingKeysSeen = new Set();

  selectedEarners.forEach(earnerId => {
    const earnerKey = normalizeKey(earnerId);
    const profile = profileByKey[earnerKey];
    const refId = normalizeId(profile?.referral_code);
    const refKey = normalizeKey(refId);
    if (refKey && refKey !== earnerKey && !profileByKey[refKey] && !missingKeysSeen.has(refKey)) {
      missingKeysSeen.add(refKey);
      missingReferrerIds.push(refId);
    }
  });

  if (missingReferrerIds.length > 0) {
    const { data: extraRefProfiles = [], error: refFetchErr } = await supabase
      .from('profiles')
      .select('earner_id, referral_code, bulker_id, fcm_token')
      .in('earner_id', missingReferrerIds);

    if (refFetchErr) {
      console.warn('Failed to fetch referrer profiles.', refFetchErr);
    } else {
      (extraRefProfiles || []).forEach(p => {
        const k = normalizeKey(p.earner_id);
        if (k) profileByKey[k] = p;
      });
    }
  }

  const existingDescKeys = new Set(
    Array.from(existingDescriptions || []).map(d => normalizeKey(d))
  );

  const memberByKey = {};
  (members || []).forEach(m => {
    const k = normalizeKey(m.earner_id);
    if (k && !memberByKey[k]) memberByKey[k] = m;
  });

  const referralTransactions = [];
  const referralNotifications = [];
  const processedEarnerKeys = new Set();

  selectedEarners.forEach(rawEarnerId => {
    const earnerKey = normalizeKey(rawEarnerId);
    if (!earnerKey || processedEarnerKeys.has(earnerKey)) return;
    processedEarnerKeys.add(earnerKey);

    const profile = profileByKey[earnerKey];
    const rawReferrerId = normalizeId(profile?.referral_code);
    const referrerKey = normalizeKey(rawReferrerId);

    if (!referrerKey || referrerKey === earnerKey) return;

    const referrerProfile = profileByKey[referrerKey];
    if (!referrerProfile) return;

    const earnerBulkerId = profile?.bulker_id || memberByKey[earnerKey]?.bulker_id;
    const isPratik = isPratik1(earnerBulkerId);
    const bulkerDesk = findBulkerDesk(earnerBulkerId);
    const rawAccountType = String(bulkerDesk?.account_type || '').trim().toLowerCase();
    const isWalletSystem = rawAccountType === '' || rawAccountType === 'wallet system';

    if (!isPratik && !isWalletSystem) return;

    const canonicalEarnerId = normalizeId(profile?.earner_id) || normalizeId(rawEarnerId);
    const canonicalReferrerId = normalizeId(referrerProfile.earner_id);
    const refDesc = `Referral bonus for inviting ${canonicalEarnerId}`;
    const refDescKey = normalizeKey(refDesc);

    if (!existingDescKeys.has(refDescKey)) {
      referralTransactions.push({
        transaction_id: generateTrxId(),
        earner_id: canonicalReferrerId,
        app_id: appId,
        amount: 0.60,
        transaction_type: 'Credit',
        description: refDesc,
        status: 'Completed'
      });

      const earnerShortId = canonicalEarnerId.split('/').pop() || canonicalEarnerId;
      const appSuffix = appName ? ` (${appName})` : '';
      referralNotifications.push({
        earner_id: canonicalReferrerId,
        fcm_token: referrerProfile.fcm_token || null,
        title: 'Referral Bonus Credited',
        body: `You received Rs. 0.60 referral bonus for inviting ${earnerShortId}${appSuffix}.`,
        type: 'wallet'
      });

      existingDescKeys.add(refDescKey);
      existingDescriptions?.add?.(refDesc);
    }
  });

  return { referralTransactions, referralNotifications };
}

/**
 * Commit Live / Not Live statuses, wallet transactions, and notifications for a single app
 */
export async function syncAppLiveSubmissions({
  supabase,
  appDetails,
  members,
  selectedIds,
  desks,
  acceptances,
  getApiBaseUrl,
  getApiHeaders
}) {
  const toMarkLive = members.filter(m => selectedIds.includes(m.id) && m.status !== 'Live');
  const toMarkNotLive = members.filter(m => !selectedIds.includes(m.id) && m.status !== 'Not Live');

  const normalizeId = (v) => String(v ?? '').trim();
  const allSelectedEarnersArr = [...new Set(
    members
      .filter(m => selectedIds.includes(m.id))
      .map(m => normalizeId(m.earner_id))
      .filter(Boolean)
  )];

  if (toMarkLive.length === 0 && toMarkNotLive.length === 0 && allSelectedEarnersArr.length === 0) {
    return { markedLive: 0, markedNotLive: 0, transactionsCreated: 0, noChanges: true };
  }

  let transactionsCreated = 0;

  if (toMarkLive.length > 0 || allSelectedEarnersArr.length > 0) {
    if (toMarkLive.length > 0) {
      const { error: updateErr } = await supabase
        .from('review_submit_data')
        .update({ status: 'Live' })
        .in('id', toMarkLive.map(m => m.id));
      if (updateErr) throw updateErr;
    }

    const generateTrxId = () => {
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let res = '';
      for (let i = 0; i < 16; i++) res += chars.charAt(Math.floor(Math.random() * chars.length));
      return res;
    };

    const { data: liveProfiles = [] } = await supabase
      .from('profiles')
      .select('earner_id, referral_code, bulker_id, fcm_token')
      .in('earner_id', allSelectedEarnersArr);

    const { data: existingTxns } = await supabase
      .from('individual_wallet_transactions')
      .select('earner_id, description')
      .eq('app_id', appDetails.id);

    const existingDescriptions = new Set((existingTxns || []).map(t => t.description));
    const existingEarnersReward = new Set((existingTxns || [])
      .filter(t => t.description && t.description.startsWith('Reward for Task ID'))
      .map(t => t.earner_id)
    );

    const profileByEarner = Object.fromEntries((liveProfiles || []).map(p => [normalizeId(p.earner_id), p]));
    const walletTransactions = [];
    const primaryNotifications = [];

    toMarkLive.forEach(m => {
      const normEarnerId = normalizeId(m.earner_id);
      const earnerProfile = profileByEarner[normEarnerId];
      const eco = calculateMemberEconomics(m, appDetails, desks, acceptances);

      if (eco.shouldCreditUserWallet && eco.userReward > 0) {
        if (!existingEarnersReward.has(normEarnerId)) {
          walletTransactions.push({
            transaction_id: generateTrxId(),
            earner_id: normEarnerId,
            app_id: appDetails.id,
            amount: eco.userReward,
            transaction_type: 'Credit',
            description: `Reward for Task ID ${appDetails.taskId}: ${appDetails.name}`,
            status: 'Completed'
          });
          existingEarnersReward.add(normEarnerId);

          primaryNotifications.push({
            earner_id: normEarnerId,
            fcm_token: earnerProfile?.fcm_token || null,
            title: 'Wallet Credited',
            body: `You received Rs. ${eco.userReward} for completing ${appDetails.name}.`,
            type: 'wallet'
          });
        }
      }

      if (eco.shouldCreditBulkerWallet && eco.fullBulkerId && eco.bulkerProfit > 0) {
        const bulkerDesc = `Bulker Reward for Task ID ${appDetails.taskId}: ${appDetails.name} (${normEarnerId})`;
        if (!existingDescriptions.has(bulkerDesc)) {
          walletTransactions.push({
            transaction_id: generateTrxId(),
            earner_id: eco.fullBulkerId,
            app_id: appDetails.id,
            amount: eco.bulkerProfit,
            transaction_type: 'Credit',
            description: bulkerDesc,
            status: 'Completed'
          });
          existingDescriptions.add(bulkerDesc);
        }
      }
    });

    // Referral Bonuses (for all selected Live earners, including backfilling missed bonuses)
    const { referralTransactions, referralNotifications } = await buildReferralBonusTransactions({
      supabase,
      appId: appDetails.id,
      appName: appDetails.name,
      selectedEarners: allSelectedEarnersArr,
      members,
      desks,
      liveProfiles,
      existingDescriptions,
      generateTrxId
    });
    if (referralTransactions.length > 0) {
      walletTransactions.push(...referralTransactions);
      primaryNotifications.push(...referralNotifications);
    }

    if (walletTransactions.length > 0) {
      const { error: wErr } = await supabase.from('individual_wallet_transactions').insert(walletTransactions);
      if (wErr) throw wErr;
      transactionsCreated = walletTransactions.length;

      if (primaryNotifications.length > 0 && typeof getApiBaseUrl === 'function') {
        const baseUrl = getApiBaseUrl();
        Promise.all(primaryNotifications.map(notif =>
          fetch(`${baseUrl}/api/send-notification`, {
            method: 'POST',
            headers: getApiHeaders(),
            body: JSON.stringify(notif)
          }).catch(e => console.warn(e))
        )).catch(() => {});
      }
    }
  }

  if (toMarkNotLive.length > 0) {
    const { error: notLiveErr } = await supabase
      .from('review_submit_data')
      .update({ status: 'Not Live' })
      .in('id', toMarkNotLive.map(m => m.id));
    if (notLiveErr) throw notLiveErr;

    const revertEarnerIds = toMarkNotLive.map(m => m.earner_id);
    const revertDescriptions = revertEarnerIds.map(id => `Referral bonus for inviting ${id}`);
    const revertBulkerDescriptions = revertEarnerIds.map(id => `Bulker Reward for Task ID ${appDetails.taskId}: ${appDetails.name} (${id})`);

    // Only revert the personal task reward — NEVER delete referral bonuses or bulker rewards earned by this user
    await supabase
      .from('individual_wallet_transactions')
      .delete()
      .eq('app_id', appDetails.id)
      .in('earner_id', revertEarnerIds)
      .ilike('description', 'Reward for Task ID%');

    await supabase
      .from('individual_wallet_transactions')
      .delete()
      .eq('app_id', appDetails.id)
      .in('description', revertDescriptions);

    await supabase
      .from('individual_wallet_transactions')
      .delete()
      .eq('app_id', appDetails.id)
      .in('description', revertBulkerDescriptions);
  }

  if (toMarkLive.length === 0 && toMarkNotLive.length === 0 && transactionsCreated === 0) {
    return { markedLive: 0, markedNotLive: 0, transactionsCreated: 0, noChanges: true };
  }

  return {
    markedLive: toMarkLive.length,
    markedNotLive: toMarkNotLive.length,
    transactionsCreated,
    noChanges: false
  };
}
