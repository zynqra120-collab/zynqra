// =========================================================================
// 09-monetization-safety.js - Analytics, Monetization Hub & Safety Hub
// =========================================================================

const ZYNQRA_ELIGIBILITY_RULES = {
    minFollowers: 500,
    minWatchHours: 2000,
    minViews: 5000000
};

const ZYNQRA_RATE_PER_1K_BDT = 1; // Phase 3: 1000 views = 1 BDT
const ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD = 10;

function _zynqraSafeNum(val, fallback = 0) {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
}

function _zynqraEscape(str) {
    if (typeof window.sanitizeHTML === 'function') return window.sanitizeHTML(str ?? '');
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function _zynqraGetCreatorMetrics() {
    const authEmail = String(window.currentUser?.email || firebase.auth?.()?.currentUser?.email || '').toLowerCase().trim();
    const allVideos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
    const myVideos = authEmail
        ? allVideos.filter(v => {
            const email = typeof window.getVideoUploaderEmail === 'function'
                ? String(window.getVideoUploaderEmail(v) || '').toLowerCase().trim()
                : String(v.uploaderEmail || v.email || '').toLowerCase().trim();
            return email === authEmail;
        })
        : [];

    const totalViews = myVideos.reduce((acc, v) => acc + _zynqraSafeNum(v.views, 0), 0);
    const totalLikes = myVideos.reduce((acc, v) => acc + _zynqraSafeNum(v.likes, 0), 0);
    const shortsCount = myVideos.filter(v => v.isShort || v.aspectRatio === '9:16').length;
    const longCount = Math.max(0, myVideos.length - shortsCount);

    const followersCount = _zynqraSafeNum(window.currentUser?.followersCount ?? window.currentUser?.subs, 0);
    const estimatedWatchHours = myVideos.reduce((acc, v) => {
        const durSec = _zynqraSafeNum(v.durationSec, 120);
        const views = _zynqraSafeNum(v.views, 0);
        return acc + ((views * Math.min(durSec, 600)) / 3600);
    }, 0);
    const watchHours = Math.max(_zynqraSafeNum(window.currentUser?.watchHours, 0), estimatedWatchHours);

    const isVerified = Boolean(
        window.currentUser?.isVerified ||
        window.currentUser?.verified ||
        firebase.auth?.()?.currentUser?.emailVerified
    );

    const estimatedBdt = (totalViews / 1000) * ZYNQRA_RATE_PER_1K_BDT;
    const finalizedBdt = _zynqraSafeNum(
        window.currentUser?.finalizedEarningsBdt ?? window.currentUser?.walletBalanceBdt,
        estimatedBdt * 0.85
    );
    const usdRate = _zynqraSafeNum(window.USD_TO_BDT_RATE, 120);

    const eligible =
        isVerified &&
        followersCount >= ZYNQRA_ELIGIBILITY_RULES.minFollowers &&
        watchHours >= ZYNQRA_ELIGIBILITY_RULES.minWatchHours &&
        totalViews >= ZYNQRA_ELIGIBILITY_RULES.minViews;

    return {
        authEmail,
        myVideos,
        totalViews,
        totalLikes,
        shortsCount,
        longCount,
        followersCount,
        watchHours,
        isVerified,
        estimatedBdt,
        finalizedBdt,
        estimatedUsd: estimatedBdt / usdRate,
        finalizedUsd: finalizedBdt / usdRate,
        eligible
    };
}

function loadAnalytics() {
    const page = document.getElementById('page-analytics');
    if (!page) return;

    const m = _zynqraGetCreatorMetrics();
    const avgViews = m.myVideos.length ? Math.round(m.totalViews / m.myVideos.length) : 0;
    const engagementRate = m.totalViews > 0 ? ((m.totalLikes / m.totalViews) * 100).toFixed(2) : '0.00';
    const shortsShare = m.myVideos.length ? Math.round((m.shortsCount / m.myVideos.length) * 100) : 0;
    const longShare = 100 - shortsShare;
    const estCtr = Math.min(18, Math.max(1.2, Number((Number(engagementRate) * 1.4 + 2.1).toFixed(1))));

    const topRows = [...m.myVideos]
        .sort((a, b) => _zynqraSafeNum(b.views, 0) - _zynqraSafeNum(a.views, 0))
        .slice(0, 8)
        .map(v => {
            const vViews = _zynqraSafeNum(v.views, 0);
            const vLikes = _zynqraSafeNum(v.likes, 0);
            const vEst = ((vViews / 1000) * ZYNQRA_RATE_PER_1K_BDT).toFixed(2);
            return `
                <tr class="border-b border-white/5 text-xs">
                    <td class="py-2.5 pr-3 text-white font-semibold truncate max-w-[180px]">${_zynqraEscape(v.title || 'Untitled')}</td>
                    <td class="py-2.5 px-2 text-brand-cyan font-bold">${formatNumber(vViews)}</td>
                    <td class="py-2.5 px-2 text-gray-300">${formatNumber(vLikes)}</td>
                    <td class="py-2.5 px-2 text-emerald-400 font-bold">৳${vEst}</td>
                    <td class="py-2.5 pl-2 text-gray-400">${v.isShort ? 'Short' : 'Video'}</td>
                </tr>
            `;
        }).join('');

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Channel Analytics Pro</h2>
                    <p class="text-xs text-gray-400">Retention, CTR, format mix, revenue projection & CSV export</p>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" onclick="exportZynqraAnalyticsCSV()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">
                        <i class="fa-solid fa-download mr-1"></i>CSV
                    </button>
                    <button type="button" onclick="switchPage('profile')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Back to Channel</button>
                </div>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4">
                    <p class="text-gray-400 text-xs">Total Views</p>
                    <p class="text-white font-black text-xl mt-1">${formatNumber(m.totalViews)}</p>
                    <p class="text-[11px] text-emerald-400 mt-1">Avg ${formatNumber(avgViews)} / upload</p>
                </div>
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4">
                    <p class="text-gray-400 text-xs">Followers</p>
                    <p class="text-brand-cyan font-black text-xl mt-1">${formatNumber(m.followersCount)}</p>
                    <p class="text-[11px] text-gray-400 mt-1">Goal: ${formatNumber(ZYNQRA_ELIGIBILITY_RULES.minFollowers)}</p>
                </div>
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4">
                    <p class="text-gray-400 text-xs">Watch Time</p>
                    <p class="text-amber-300 font-black text-xl mt-1">${formatNumber(Math.round(m.watchHours))}h</p>
                    <p class="text-[11px] text-gray-400 mt-1">Engagement ${engagementRate}%</p>
                </div>
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4">
                    <p class="text-gray-400 text-xs">Est. CTR & RPM</p>
                    <p class="text-purple-300 font-black text-xl mt-1">${estCtr}%</p>
                    <p class="text-[11px] text-emerald-400 mt-1">৳${ZYNQRA_RATE_PER_1K_BDT} / 1K views</p>
                </div>
            </div>

            <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between text-xs">
                    <span class="text-white font-bold">Content Format Split</span>
                    <span class="text-gray-400">Long ${longShare}% (${m.longCount}) • Shorts ${shortsShare}% (${m.shortsCount})</span>
                </div>
                <div class="w-full h-3 rounded-full bg-black/60 overflow-hidden flex border border-white/10">
                    <div style="width:${longShare}%" class="bg-brand-cyan h-full"></div>
                    <div style="width:${shortsShare}%" class="bg-purple-500 h-full"></div>
                </div>
            </div>

            <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-bold text-sm">Top Performing Content</h3>
                    <button type="button" onclick="switchPage('monetization')" class="text-xs text-brand-cyan font-bold cursor-pointer">Open Monetization →</button>
                </div>
                <div class="overflow-x-auto">
                    <table class="w-full text-left">
                        <thead>
                            <tr class="text-[11px] text-gray-400 border-b border-white/10">
                                <th class="pb-2 pr-3">Title</th>
                                <th class="pb-2 px-2">Views</th>
                                <th class="pb-2 px-2">Likes</th>
                                <th class="pb-2 px-2">Est.</th>
                                <th class="pb-2 pl-2">Type</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${topRows || '<tr><td colspan="5" class="py-6 text-center text-xs text-gray-400">No uploads yet.</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `;
}

window.exportZynqraAnalyticsCSV = function () {
    const m = _zynqraGetCreatorMetrics();
    const lines = ['Title,Type,Views,Likes,EstimatedBDT'];
    m.myVideos.forEach(v => {
        const title = `"${String(v.title || 'Untitled').replace(/"/g, '""')}"`;
        const type = v.isShort ? 'Short' : 'Video';
        const views = _zynqraSafeNum(v.views, 0);
        const est = ((views / 1000) * ZYNQRA_RATE_PER_1K_BDT).toFixed(2);
        lines.push(`${title},${type},${views},${_zynqraSafeNum(v.likes, 0)},${est}`);
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zynqra-analytics.csv';
    a.click();
    URL.revokeObjectURL(url);
    if (typeof showToast === 'function') showToast('Analytics CSV downloaded.', 'success');
};

function initializeMonetizationHub() {
    const page = document.getElementById('page-monetization');
    if (!page) return;

    const m = _zynqraGetCreatorMetrics();
    const followerPct = Math.min(100, Math.round((m.followersCount / ZYNQRA_ELIGIBILITY_RULES.minFollowers) * 100));
    const watchPct = Math.min(100, Math.round((m.watchHours / ZYNQRA_ELIGIBILITY_RULES.minWatchHours) * 100));
    const viewsPct = Math.min(100, Math.round((m.totalViews / ZYNQRA_ELIGIBILITY_RULES.minViews) * 100));

    const statusBadge = m.eligible
        ? '<span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">Eligible</span>'
        : '<span class="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">In Progress</span>';

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Zynqra Monetization Hub</h2>
                    <p class="text-xs text-gray-400">Eligibility Rules, Internal Wallet (Estimated vs Finalized) & Payout Pipeline</p>
                </div>
                <div class="flex items-center gap-2">
                    ${statusBadge}
                    <button type="button" onclick="switchPage('settings-hub')" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Ad Settings</button>
                    <button type="button" onclick="switchPage('profile')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Back</button>
                </div>
            </div>

            <!-- Phase 3: Internal Wallet & Reports -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">Phase 3 • Estimated Earnings (1,000 views = ৳1)</p>
                    <p class="text-2xl font-black text-brand-cyan">৳${m.estimatedBdt.toFixed(2)} BDT</p>
                    <p class="text-xs text-gray-400">~$${m.estimatedUsd.toFixed(2)} USD</p>
                </div>
                <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">Phase 3 • Finalized Balance (Cleared)</p>
                    <p class="text-2xl font-black text-emerald-400">৳${m.finalizedBdt.toFixed(2)} BDT</p>
                    <p class="text-xs text-gray-400">~$${m.finalizedUsd.toFixed(2)} USD</p>
                </div>
            </div>

            <!-- Phase 2: Creator Eligibility Rules -->
            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-white font-bold text-sm">Phase 2 • Creator Eligibility Rules</h3>
                    <button
                        id="applyMonetizationBtn"
                        type="button"
                        ${m.eligible ? 'onclick="submitMonetizationApplication()"' : 'disabled'}
                        class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible
                            ? 'bg-emerald-400 hover:bg-emerald-300 text-black cursor-pointer'
                            : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
                        ${m.eligible ? 'Apply for Monetization' : 'Requirements Pending'}
                    </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Account Verification</span>
                        <span class="font-bold ${m.isVerified ? 'text-emerald-400' : 'text-amber-300'}">${m.isVerified ? 'Verified' : 'Required'}</span>
                    </div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Followers (${formatNumber(m.followersCount)} / 500)</span>
                        <span class="font-bold text-brand-cyan">${followerPct}%</span>
                    </div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Watch Time (${formatNumber(Math.round(m.watchHours))}h / 2,000h)</span>
                        <span class="font-bold text-amber-300">${watchPct}%</span>
                    </div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Public Views (${formatNumber(m.totalViews)} / 5,000,000)</span>
                        <span class="font-bold text-purple-300">${viewsPct}%</span>
                    </div>
                </div>
            </div>

            <!-- Phase 4: Payout Pipeline -->
            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-3">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-bold text-sm">Phase 4 • Payout Pipeline (Monthly / Weekly Settlement)</h3>
                    <button type="button" onclick="openZynqraPolicyModal()" class="text-xs text-brand-cyan font-bold cursor-pointer">Policy & Privacy</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select id="payoutChannelSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="payoneer">Payoneer</option>
                    </select>
                    <input id="payoutAccountInput" type="text" placeholder="Account / Mobile Number" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="payoutAmountInput" type="number" min="100" placeholder="Withdraw Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <button type="button" onclick="requestMonetizationPayout()" class="px-5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-black font-extrabold text-xs cursor-pointer">
                    Request Payout
                </button>
            </div>
        </div>
    `;
}

window.submitMonetizationApplication = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) {
        if (typeof showToast === 'function') showToast('Please sign in first.', 'error');
        return;
    }
    if (!m.eligible) {
        if (typeof showToast === 'function') showToast('Eligibility requirements not met yet.', 'error');
        return;
    }
    try {
        await db.collection('monetizationApplications').doc(m.authEmail).set({
            email: m.authEmail,
            followersCount: m.followersCount,
            watchHours: Math.round(m.watchHours),
            totalViews: m.totalViews,
            estimatedBdt: Number(m.estimatedBdt.toFixed(2)),
            status: 'pending',
            appliedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Monetization application submitted for review!', 'success');
    } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to submit application.', 'error');
    }
};

window.submitPaidAdRequest = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) {
        if (typeof showToast === 'function') showToast('Please sign in first.', 'error');
        return;
    }
    const title = (document.getElementById('adCampaignTitleInput')?.value || '').trim();
    const senderNumber = (document.getElementById('adSenderNumberInput')?.value || '').trim();
    const amountBdt = Number(document.getElementById('adAmountBdtInput')?.value || 0);
    const trxId = (document.getElementById('adTrxIdInput')?.value || '').trim();

    if (!title || !senderNumber || amountBdt <= 0) {
        if (typeof showToast === 'function') showToast('Enter campaign title, sender number, and amount.', 'error');
        return;
    }

    try {
        await db.collection('adRequests').add({
            ownerEmail: m.authEmail,
            campaignTitle: _zynqraEscape(title),
            senderNumber: _zynqraEscape(senderNumber),
            amountBdt,
            trxId: _zynqraEscape(trxId),
            status: 'pending',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast('Ad payment submitted! Awaiting Admin approval.', 'success');
        loadMyAdRequests(m.authEmail);
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not submit ad request.', 'error');
    }
};

async function loadMyAdRequests(email) {
    const box = document.getElementById('myAdRequestsList');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('adRequests').where('ownerEmail', '==', email).limit(10).get();
        if (snap.empty) {
            box.innerHTML = '<p class="text-[11px] text-gray-500">No ad campaign requests yet.</p>';
            return;
        }
        box.innerHTML = snap.docs.map(doc => {
            const d = doc.data() || {};
            const badgeColor = d.status === 'approved'
                ? 'bg-emerald-500/20 text-emerald-300'
                : d.status === 'rejected'
                    ? 'bg-red-500/20 text-red-300'
                    : 'bg-amber-500/20 text-amber-300';
            return `
                <div class="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between text-xs">
                    <div>
                        <p class="text-white font-bold">${_zynqraEscape(d.campaignTitle)} • ৳${_zynqraSafeNum(d.amountBdt, 0)}</p>
                        <p class="text-[11px] text-gray-400">From: ${_zynqraEscape(d.senderNumber)} ${d.trxId ? `• TrxID: ${_zynqraEscape(d.trxId)}` : ''}</p>
                    </div>
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}">${_zynqraEscape(d.status || 'pending')}</span>
                </div>
            `;
        }).join('');
    } catch (_) {}
}

window.adminApproveAdRequest = async function (docId) {
    if (!docId || typeof db === 'undefined') return;
    await db.collection('adRequests').doc(docId).set({
        status: 'approved',
        approvedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    if (typeof showToast === 'function') showToast('Ad campaign approved!', 'success');
};

window.requestMonetizationPayout = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) {
        if (typeof showToast === 'function') showToast('Please sign in first.', 'error');
        return;
    }
    const channel = document.getElementById('payoutChannelSelect')?.value || 'bank_transfer';
    const account = (document.getElementById('payoutAccountInput')?.value || '').trim();
    const amount = Number(document.getElementById('payoutAmountInput')?.value || 0);

    if (!account || amount < 100) {
        if (typeof showToast === 'function') showToast('Enter valid payout account and minimum ৳100.', 'error');
        return;
    }
    if (amount > m.finalizedBdt) {
        if (typeof showToast === 'function') showToast('Amount exceeds finalized balance.', 'error');
        return;
    }

    try {
        await db.collection('payoutRequests').add({
            ownerEmail: m.authEmail,
            channel,
            account: _zynqraEscape(account),
            amountBdt: amount,
            status: 'pending',
            requestedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast('Payout request queued for settlement.', 'success');
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not request payout.', 'error');
    }
};

window.openZynqraPolicyModal = function () {
    if (typeof showToast === 'function') {
        showToast('Zynqra Policy: Original content, zero NSFW, and verified payouts required.', 'info');
    }
};

function renderSettingsAndSafetyHub() {
    const page = document.getElementById('page-settings-hub');
    if (!page) return;

    const m = _zynqraGetCreatorMetrics();
    const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
    const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex items-center justify-between">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Ad SDK & Safety Hub</h2>
                    <p class="text-xs text-gray-400">Ad SDK, event tracking, paid ad approvals & 10-report auto-hide protection</p>
                </div>
                <button type="button" onclick="switchPage('home')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Home</button>
            </div>

            <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-gray-300">
                <div class="flex items-center justify-between py-2 border-b border-white/10">
                    <div>
                        <p class="text-white font-bold text-sm">Incognito Mode</p>
                        <p class="text-gray-400 text-xs">Pause watch history & switch viewer mode</p>
                    </div>
                    <button type="button" onclick="toggleIncognitoViewerMode()" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white font-bold cursor-pointer">
                        ${isIncognitoMode ? 'Active' : 'Toggle'}
                    </button>
                </div>
                <div class="flex items-center justify-between py-2 border-b border-white/10">
                    <div>
                        <p class="text-white font-bold text-sm">Ads SDK / Player & Event Tracking</p>
                        <p class="text-gray-400 text-xs">SDK: ${adSdkEnabled ? 'Enabled' : 'Disabled'} • Events: ${eventTrackingEnabled ? 'Active' : 'Paused'}</p>
                    </div>
                    <button type="button" onclick="toggleZynqraAdSdkSettings()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan font-bold cursor-pointer">
                        Toggle SDK
                    </button>
                </div>
                <div class="flex items-center justify-between py-2">
                    <div>
                        <p class="text-white font-bold text-sm">Auto-Hide Video Moderation</p>
                        <p class="text-gray-400 text-xs">Videos are automatically hidden after ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} reports</p>
                    </div>
                    <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">10-Report Shield</span>
                </div>
            </div>

            <!-- Moved from Monetization: Phase 1 Paid Ad Request (Admin Approval) -->
            <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-3">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-bold text-sm">Ad Settings • Paid Ad Campaign Request (Admin Approval)</h3>
                    <button type="button" onclick="openZynqraPolicyModal()" class="text-xs text-brand-cyan font-bold cursor-pointer">Policy & Privacy</button>
                </div>
                <p class="text-xs text-gray-400">
                    Submit sender number & TrxID to promote a video. Admin approves from the Admin Panel.
                </p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input id="adCampaignTitleInput" type="text" placeholder="Campaign / Video title" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adSenderNumberInput" type="text" placeholder="Sender Number (bKash/Nagad/Bank)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adAmountBdtInput" type="number" min="50" placeholder="Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex flex-wrap items-center gap-2">
                    <input id="adTrxIdInput" type="text" placeholder="Transaction ID (TrxID)" class="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <button type="button" onclick="submitPaidAdRequest()" class="px-5 py-2 rounded-xl bg-brand-cyan text-black font-extrabold text-xs cursor-pointer">
                        Submit Ad Payment
                    </button>
                </div>
                <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
            </div>
        </div>
    `;

    if (m.authEmail) loadMyAdRequests(m.authEmail);
}

window.toggleZynqraAdSdkSettings = function () {
    const next = localStorage.getItem('zynqra_ads_sdk_enabled') === 'false';
    localStorage.setItem('zynqra_ads_sdk_enabled', next ? 'true' : 'false');
    localStorage.setItem('zynqra_event_tracking_enabled', next ? 'true' : 'false');
    if (typeof showToast === 'function') showToast(`Ad SDK ${next ? 'enabled' : 'disabled'}.`, 'info');
    renderSettingsAndSafetyHub();
};

// 10-Report Auto-Hide Video Moderation
window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
    const cleanId = String(videoId || '').trim();
    if (!cleanId) return;

    const reporterEmail = String(window.currentUser?.email || firebase.auth?.()?.currentUser?.email || 'anonymous').toLowerCase().trim();
    const cleanReason = _zynqraEscape(reason || 'Policy violation').slice(0, 200);

    try {
        const videoRef = db.collection('videos').doc(cleanId);
        let newCount = 1;
        let shouldHide = false;

        await db.runTransaction(async (tx) => {
            const snap = await tx.get(videoRef);
            const data = snap.exists ? (snap.data() || {}) : {};
            const currentCount = _zynqraSafeNum(data.reportsCount, 0);
            newCount = currentCount + 1;
            shouldHide = newCount >= ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD;

            const reportLogRef = videoRef.collection('reports').doc();
            tx.set(reportLogRef, {
                reporterEmail,
                reason: cleanReason,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });

            tx.set(videoRef, {
                reportsCount: newCount,
                lastReportedAt: firebase.firestore.FieldValue.serverTimestamp(),
                ...(shouldHide ? { isFlagged: true, status: 'hidden_by_reports' } : {})
            }, { merge: true });
        });

        if (shouldHide) {
            if (Array.isArray(window.globalAllVideos)) {
                window.globalAllVideos = window.globalAllVideos.filter(v => String(v.id || v.docId || '') !== cleanId);
            }
            document.querySelectorAll(`[data-video-id="${cleanId}"]`).forEach(el => el.remove());
            if (typeof window.renderHomeFeed === 'function') {
                window.renderHomeFeed(window.activeCategoryFilter || 'all');
            }
            if (typeof showToast === 'function') {
                showToast('Video reached 10 reports and has been automatically hidden.', 'warning');
            }
        } else if (typeof showToast === 'function') {
            showToast(`Report submitted (${newCount}/${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD}).`, 'success');
        }
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not submit report.', 'error');
    }
};

function loadNotificationsList() {
    const container = document.getElementById('notificationsListContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
}

function loadOfflineDownloadsUI() {
    const container = document.getElementById('downloadsListContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">No offline videos saved yet.</p>';
}

function listenForIncomingCalls() {}

// =========================================================================
// PRO ADD-ON: Multi-Step Monetization, Anti-Bot Analytics, Hamburger Sync,
// Copyright Appeals (7-Strike Auto-Block), 16:9 Country Ad Engine & 10-Report Alert
// =========================================================================
const ZYNQRA_MAX_STRIKES = 7;
const ZYNQRA_AD_PAYMENT_NUMBER = '01902546598';
const ZYNQRA_DAY_RATE_BDT = 250;

function _zynqraDeviceFingerprint() {
    const raw = [navigator.userAgent, screen.width, screen.height, navigator.language, localStorage.getItem('zynqra_fp') || ''].join('|');
    let fp = localStorage.getItem('zynqra_fp');
    if (!fp) {
        let h = 0;
        for (let i = 0; i < raw.length; i++) h = ((h << 5) - h) + raw.charCodeAt(i) | 0;
        fp = 'fp_' + Math.abs(h).toString(36) + '_' + Date.now().toString(36);
        localStorage.setItem('zynqra_fp', fp);
    }
    return fp;
}

window.zynqraAntiBotGuard = function (metricType, videoId) {
    const fp = _zynqraDeviceFingerprint();
    const key = `zynqra_guard_${metricType}_${videoId || 'global'}`;
    const lastTs = Number(localStorage.getItem(key) || 0);
    const now = Date.now();
    if (now - lastTs < 25000) return false;
    localStorage.setItem(key, String(now));
    try {
        db.collection('analyticsAudit').add({
            metricType, videoId: String(videoId || ''), fingerprint: fp,
            email: String(window.currentUser?.email || 'guest').toLowerCase(),
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {});
    } catch (_) {}
    return true;
};

function _zynqraEnsureHamburgerSettingsItem() {
    const drawer = document.querySelector('#hamburgerMenu, #hamburgerDrawer, #navDrawer, #mobileMenu, [data-hamburger-menu]');
    if (!drawer) return;
    if (drawer.querySelector('[data-zynqra-settings-link]')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-zynqra-settings-link', '1');
    btn.className = 'w-full text-left px-4 py-3 text-sm font-bold text-brand-cyan hover:bg-white/10 flex items-center gap-2.5 cursor-pointer';
    btn.innerHTML = '<i class="fa-solid fa-gear"></i><span>Settings (Copyright, Report & Ads)</span>';
    btn.onclick = () => {
        if (typeof switchPage === 'function') switchPage('settings-hub');
        if (typeof renderSettingsAndSafetyHub === 'function') renderSettingsAndSafetyHub();
        drawer.classList.add('hidden');
    };
    drawer.appendChild(btn);
}

// Multi-Step Monetization Page Navigator
window.openMonetizationNextStepPage = function (step = 2) {
    const m = _zynqraGetCreatorMetrics();
    if (!m.eligible && step > 1) {
        if (typeof showToast === 'function') showToast('Complete eligibility rules first to unlock Next Step.', 'warning');
        return;
    }
    let page = document.getElementById('page-monetization-steps');
    if (!page) {
        page = document.createElement('div');
        page.id = 'page-monetization-steps';
        page.className = 'fixed inset-0 bg-[#0b0f19] z-[99990] overflow-y-auto p-4 sm:p-6 text-white space-y-5';
        document.body.appendChild(page);
    }
    page.classList.remove('hidden');
    page.innerHTML = `
        <div class="max-w-3xl mx-auto space-y-5 pb-20">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                    <h2 class="text-lg font-black text-brand-cyan">Monetization Setup • Step ${step} of 4</h2>
                    <p class="text-xs text-gray-400">Anti-bot verified creator onboarding</p>
                </div>
                <button type="button" onclick="document.getElementById('page-monetization-steps').classList.add('hidden')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-xs font-bold cursor-pointer">Close</button>
            </div>
            <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
                <div class="p-2 rounded-xl ${step >= 1 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/5 text-gray-500'}">1. Rules</div>
                <div class="p-2 rounded-xl ${step >= 2 ? 'bg-brand-cyan/20 text-brand-cyan' : 'bg-white/5 text-gray-500'}">2. Identity</div>
                <div class="p-2 rounded-xl ${step >= 3 ? 'bg-purple-500/20 text-purple-300' : 'bg-white/5 text-gray-500'}">3. Ad RPM</div>
                <div class="p-2 rounded-xl ${step >= 4 ? 'bg-amber-500/20 text-amber-300' : 'bg-white/5 text-gray-500'}">4. Payout</div>
            </div>
            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-3 text-xs">
                <p class="font-bold text-white text-sm">Stage Details</p>
                <p class="text-gray-300">• Device Guard: ${_zynqraDeviceFingerprint()}</p>
                <p class="text-gray-300">• Rate: ৳${ZYNQRA_RATE_PER_1K_BDT} / 1,000 views • Finalized: ৳${m.finalizedBdt.toFixed(2)}</p>
                <div class="flex gap-2 pt-2">
                    ${step > 1 ? `<button type="button" onclick="openMonetizationNextStepPage(${step - 1})" class="px-4 py-2 rounded-xl bg-white/10 font-bold cursor-pointer">Previous</button>` : ''}
                    ${step < 4 ? `<button type="button" onclick="openMonetizationNextStepPage(${step + 1})" class="px-4 py-2 rounded-xl bg-brand-cyan text-black font-black cursor-pointer">Next Step →</button>` : `<button type="button" onclick="submitMonetizationApplication()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black font-black cursor-pointer">Finish & Submit</button>`}
                </div>
            </div>
        </div>
    `;
};

// Copyright Claim + Mini Message Bar Appeal + 7-Strike Auto Block
window.submitCopyrightClaim = async function (payload) {
    const claimant = String(window.currentUser?.email || '').toLowerCase().trim();
    const targetEmail = String(payload.targetEmail || '').toLowerCase().trim();
    if (!targetEmail) return;
    const claimRef = await db.collection('copyrightClaims').add({
        claimant, targetEmail,
        claimedLink: _zynqraEscape(payload.claimedLink),
        claimedUid: _zynqraEscape(payload.claimedUid),
        claimedUploadedAt: _zynqraEscape(payload.claimedUploadedAt),
        ownLink: _zynqraEscape(payload.ownLink),
        ownUid: _zynqraEscape(payload.ownUid),
        ownUploadedAt: _zynqraEscape(payload.ownUploadedAt),
        reason: _zynqraEscape(payload.reason || 'Copyright match'),
        status: 'notified',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    await db.collection('notifications').add({
        toEmail: targetEmail, type: 'copyright', claimId: claimRef.id,
        title: 'Copyright Notice Received',
        body: `Claimed UID: ${payload.claimedUid || 'N/A'} • Tap to open appeal message bar`,
        read: false, createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});
    if (typeof showToast === 'function') showToast('Copyright notice sent & appeal channel opened.', 'info');
};

window.openCopyrightAppealMessageBar = function (claimId, reasonText = 'Copyright claim') {
    let bar = document.getElementById('zynqraCopyrightAppealBar');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'zynqraCopyrightAppealBar';
        bar.className = 'fixed bottom-4 left-1/2 -translate-x-1/2 w-[94%] max-w-lg bg-[#111827] border border-amber-400/50 rounded-2xl p-3.5 z-[99996] shadow-2xl text-white space-y-2';
        document.body.appendChild(bar);
    }
    bar.classList.remove('hidden');
    bar.innerHTML = `
        <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-amber-300">Copyright Appeal • ${_zynqraEscape(reasonText)}</span>
            <button type="button" onclick="document.getElementById('zynqraCopyrightAppealBar').classList.add('hidden')" class="font-black text-gray-300 cursor-pointer">×</button>
        </div>
        <div class="flex gap-2">
            <input id="copyrightAppealInput" type="text" placeholder="Explain why this copyright is false..." class="flex-1 bg-black/60 border border-white/15 rounded-xl px-3 py-2 text-xs text-white">
            <button type="button" id="sendCopyrightAppealBtn" class="px-3.5 py-2 rounded-xl bg-brand-cyan text-black font-black text-xs cursor-pointer">Send</button>
        </div>
    `;
    document.getElementById('sendCopyrightAppealBtn').onclick = async () => {
        const msg = (document.getElementById('copyrightAppealInput')?.value || '').trim();
        if (!msg) return;
        await db.collection('copyrightAppeals').add({
            claimId, email: String(window.currentUser?.email || '').toLowerCase(),
            message: _zynqraEscape(msg), status: 'pending_admin_review',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast('Appeal sent to Admin for review.', 'success');
        bar.classList.add('hidden');
    };
};

window.adminIssueStrikeOrReviewAppeal = async function (targetEmail, issueStrike = true, note = '') {
    const em = String(targetEmail || '').toLowerCase().trim();
    if (!em) return;
    const ref = db.collection('users').doc(em);
    let strikes = 0;
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const cur = _zynqraSafeNum(snap.data()?.strikes, 0);
        strikes = issueStrike ? cur + 1 : cur;
        const blocked = strikes >= ZYNQRA_MAX_STRIKES;
        tx.set(ref, { strikes, isBlocked: blocked, lastStrikeNote: _zynqraEscape(note) }, { merge: true });
    });
    if (typeof showToast === 'function') {
        showToast(strikes >= ZYNQRA_MAX_STRIKES ? `Account ${em} BLOCKED (7/7 strikes)!` : `Strikes: ${strikes}/${ZYNQRA_MAX_STRIKES}`, 'warning');
    }
};

// 16:9 Country-Targeted Ad Engine (01902546598, Once-Per-User, 5s Skip)
window.submitTargetedAdCampaign = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) return;
    const title = (document.getElementById('proAdTitle')?.value || '').trim();
    const url = (document.getElementById('proAdUrl')?.value || '').trim();
    const country = (document.getElementById('proAdCountry')?.value || 'BD').trim();
    const placement = (document.getElementById('proAdPlacement')?.value || 'preroll').trim();
    const days = Math.max(1, _zynqraSafeNum(document.getElementById('proAdDays')?.value, 1));
    const trxId = (document.getElementById('proAdTrx')?.value || '').trim();
    const ratio = (document.getElementById('proAdRatio')?.value || '16:9').trim();
    if (ratio !== '16:9') {
        if (typeof showToast === 'function') showToast('Ad video must be in 16:9 aspect ratio.', 'error');
        return;
    }
    const totalCost = days * ZYNQRA_DAY_RATE_BDT;
    await db.collection('adRequests').add({
        ownerEmail: m.authEmail, campaignTitle: _zynqraEscape(title), targetUrl: _zynqraEscape(url),
        country, placement, days, aspectRatio: '16:9', amountBdt: totalCost,
        paymentTo: ZYNQRA_AD_PAYMENT_NUMBER, trxId: _zynqraEscape(trxId),
        deliverOncePerUser: true, skipAfterSec: 5, status: 'pending',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast(`Ad submitted (৳${totalCost} to ${ZYNQRA_AD_PAYMENT_NUMBER}).`, 'success');
};

window.playZynqraSkippableAd = function (adObj, onDone) {
    const email = String(window.currentUser?.email || 'guest').toLowerCase();
    const seenKey = `zynqra_ad_seen_${adObj.id}_${email}`;
    if (localStorage.getItem(seenKey) === '1') { if (typeof onDone === 'function') onDone(); return; }
    const userCountry = localStorage.getItem('zynqra_user_country') || 'BD';
    if (adObj.country && adObj.country !== 'ALL' && adObj.country !== userCountry) { if (typeof onDone === 'function') onDone(); return; }

    let sec = 5;
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-black/95 z-[99999] flex flex-col items-center justify-center p-4 text-white';
    overlay.innerHTML = `
        <div class="w-full max-w-2xl aspect-video bg-dark-900 rounded-2xl overflow-hidden border border-white/15 relative flex items-center justify-center">
            <video src="${_zynqraEscape(adObj.videoUrl || '')}" autoplay playsinline class="w-full h-full object-cover"></video>
            <button type="button" id="zynqraSkipAdBtn" disabled class="absolute bottom-4 right-4 px-4 py-2 rounded-full bg-white/20 text-xs font-black">Skip in ${sec}s</button>
        </div>
    `;
    document.body.appendChild(overlay);
    const btn = overlay.querySelector('#zynqraSkipAdBtn');
    const timer = setInterval(() => {
        sec -= 1;
        if (sec <= 0) {
            clearInterval(timer);
            btn.disabled = false;
            btn.className = 'absolute bottom-4 right-4 px-4 py-2 rounded-full bg-brand-cyan text-black text-xs font-black cursor-pointer';
            btn.innerText = 'Skip Ad →';
            btn.onclick = () => { localStorage.setItem(seenKey, '1'); overlay.remove(); if (typeof onDone === 'function') onDone(); };
        } else {
            btn.innerText = `Skip in ${sec}s`;
        }
    }, 1000);
};

// Hook 10-report threshold to notify Admin panel for review & block
const _origReportZynqraVideo = window.reportZynqraVideo;
window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
    await _origReportZynqraVideo(videoId, reason);
    try {
        const snap = await db.collection('videos').doc(String(videoId)).get();
        if (_zynqraSafeNum(snap.data()?.reportsCount, 0) >= ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD) {
            await db.collection('adminAlerts').add({
                type: '10_reports_review', videoId: String(videoId),
                ownerEmail: String(snap.data()?.uploaderEmail || snap.data()?.email || '').toLowerCase(),
                reason: _zynqraEscape(reason), status: 'pending_review',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
        }
    } catch (_) {}
};

// Inject Next-Step button, Hamburger link & Settings Copyright/Ad panel
setTimeout(() => {
    _zynqraEnsureHamburgerSettingsItem();
    const origInitMono = window.initializeMonetizationHub;
    if (typeof initializeMonetizationHub === 'function') {
        const wrappedMono = () => {
            origInitMono();
            const m = _zynqraGetCreatorMetrics();
            const page = document.getElementById('page-monetization');
            if (page && !page.querySelector('#zynqraNextStepBtn')) {
                const btn = document.createElement('button');
                btn.id = 'zynqraNextStepBtn';
                btn.type = 'button';
                btn.onclick = () => openMonetizationNextStepPage(2);
                btn.className = `mx-4 mb-6 px-5 py-2.5 rounded-xl text-xs font-black ${m.eligible ? 'bg-brand-cyan text-black cursor-pointer' : 'bg-white/10 text-gray-500 cursor-not-allowed'}`;
                btn.innerText = m.eligible ? 'Continue to Next Step (Step 2/4) →' : 'Next Step Locked (Complete Rules)';
                page.appendChild(btn);
            }
        };
        window.initializeMonetizationHub = wrappedMono;
    }
    const origSettings = window.renderSettingsAndSafetyHub;
    if (typeof renderSettingsAndSafetyHub === 'function') {
        window.renderSettingsAndSafetyHub = () => {
            origSettings();
            _zynqraEnsureHamburgerSettingsItem();
            const page = document.getElementById('page-settings-hub');
            if (!page || page.querySelector('#zynqraProCopyrightAdBox')) return;
            const box = document.createElement('div');
            box.id = 'zynqraProCopyrightAdBox';
            box.className = 'mx-4 sm:mx-6 mb-24 space-y-4';
            box.innerHTML = `
                <div class="bg-[#161616] border border-amber-400/30 rounded-2xl p-5 space-y-2.5 text-xs">
                    <h3 class="text-amber-300 font-bold text-sm">Copyright Claim & 7-Strike Appeal</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input id="cpTargetEmail" placeholder="Target User Email" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <input id="cpClaimedLink" placeholder="Claimed Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <input id="cpClaimedUidTime" placeholder="Claimed UID & Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <input id="cpOwnLink" placeholder="Your Own Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <input id="cpOwnUidTime" placeholder="Your UID & Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <button type="button" onclick="submitCopyrightClaim({targetEmail:cpTargetEmail.value,claimedLink:cpClaimedLink.value,claimedUid:cpClaimedUidTime.value,claimedUploadedAt:cpClaimedUidTime.value,ownLink:cpOwnLink.value,ownUid:cpOwnUidTime.value,ownUploadedAt:cpOwnUidTime.value})" class="px-4 py-2 rounded-xl bg-amber-400 text-black font-black cursor-pointer">Send Copyright</button>
                    </div>
                </div>
                <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-2.5 text-xs">
                    <h3 class="text-emerald-300 font-bold text-sm">Pro Ad System (16:9 • Country • Once/User • 5s Skip • Pay ${ZYNQRA_AD_PAYMENT_NUMBER})</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input id="proAdTitle" placeholder="Ad Title" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <input id="proAdUrl" placeholder="Video / Website URL" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <select id="proAdRatio" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white"><option value="16:9">16:9 Required</option></select>
                        <select id="proAdCountry" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white"><option value="BD">Bangladesh (BD)</option><option value="ALL">All Countries</option><option value="IN">India</option><option value="US">USA</option></select>
                        <select id="proAdPlacement" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white"><option value="preroll">Pre-roll</option><option value="midroll">Mid-roll</option></select>
                        <input id="proAdDays" type="number" min="1" value="1" placeholder="Days (৳${ZYNQRA_DAY_RATE_BDT}/day)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                    </div>
                    <div class="flex gap-2">
                        <input id="proAdTrx" placeholder="Payment TrxID (Sent to ${ZYNQRA_AD_PAYMENT_NUMBER})" class="flex-1 px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-white">
                        <button type="button" onclick="submitTargetedAdCampaign()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black font-black cursor-pointer">Submit Ad</button>
                    </div>
                </div>
            `;
            page.appendChild(box);
        };
    }
}, 200);
