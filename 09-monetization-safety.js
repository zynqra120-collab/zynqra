// =========================================================================
// 09-monetization-safety.js - Analytics, Monetization Hub & Safety Hub (PRO)
// =========================================================================

const ZYNQRA_ELIGIBILITY_RULES = {
    minFollowers: 500,
    minWatchHours: 2000,
    minViews: 5000000
};

const ZYNQRA_RATE_PER_1K_BDT = 1; // 1000 views = 1 BDT
const ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD = 10;
const ZYNQRA_MAX_RESTRICT_STRIKES = 7;
const ZYNQRA_AD_PAYMENT_NUMBER = '01902546598';
const ZYNQRA_AD_DAILY_RATE_BDT = 250;

let _zynqraMonetizationStep = 1;
let _zynqraSettingsTab = 'general';
let _zynqraPrevPage = 'home';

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

function _zynqraNormEmail(email) {
    return String(email || '').toLowerCase().trim();
}

function _zynqraIsAdminUser() {
    const email = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
    return Boolean(window.currentUser?.isAdmin || email === 'sadhinahmed718@gmail.com');
}

function _zynqraFmtBdt(amount) {
    return `৳${_zynqraSafeNum(amount, 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BDT`;
}

// =========================================================================
// SAFE HOST / BACK / CLOSE (Fixes Home Double Render & Stuck Settings)
// =========================================================================
function _zynqraEnsureHost(id = 'zynqraSafetyHubOverlay') {
    let host = document.getElementById(id);
    if (!host) {
        host = document.createElement('div');
        host.id = id;
        host.className = 'fixed inset-0 z-[99995] bg-[#0b0b0c]/98 backdrop-blur-md overflow-y-auto hidden';
        document.body.appendChild(host);
    }
    return host;
}

window.zynqraOpenHub = function (hubName, fromPage) {
    if (fromPage) _zynqraPrevPage = fromPage;
    if (typeof closeHamburgerMenu === 'function') {
        try { closeHamburgerMenu(); } catch (_) {}
    }
    const host = _zynqraEnsureHost();
    host.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    if (hubName === 'monetization') {
        initializeMonetizationHub();
    } else if (hubName === 'analytics') {
        loadAnalytics();
    } else {
        renderSettingsAndSafetyHub();
    }
};

window.zynqraCloseHub = function (targetPage) {
    const host = document.getElementById('zynqraSafetyHubOverlay');
    if (host) {
        host.classList.add('hidden');
        host.innerHTML = '';
    }
    document.body.style.overflow = '';
    const dest = targetPage || _zynqraPrevPage || 'home';
    if (typeof window.switchPage === 'function') {
        try { window.switchPage(dest); } catch (_) {}
    }
};

// =========================================================================
// METRICS & ANTI-BOT GUARD
// =========================================================================
function _zynqraSessionGuardKey(email, allVideos) {
    const sig = allVideos.slice(0, 20).map(v => `${v.id || v.docId || ''}:${_zynqraSafeNum(v.views, 0)}`).join('|');
    let hash = 0;
    for (let i = 0; i < sig.length; i++) {
        hash = ((hash << 5) - hash + sig.charCodeAt(i)) | 0;
    }
    return `zynqra_metrics_guard_${email || 'guest'}_${Math.abs(hash)}`;
}

function _zynqraGetCreatorMetrics() {
    const authEmail = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
    const allVideos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
    const myVideos = authEmail
        ? allVideos.filter(v => {
            const email = typeof window.getVideoUploaderEmail === 'function'
                ? _zynqraNormEmail(window.getVideoUploaderEmail(v))
                : _zynqraNormEmail(v.uploaderEmail || v.email);
            return email === authEmail;
        })
        : [];

    const guardKey = _zynqraSessionGuardKey(authEmail, myVideos);
    let tamperDetected = false;
    try {
        const prev = Number(sessionStorage.getItem(guardKey) || '0');
        const rawViews = myVideos.reduce((acc, v) => acc + _zynqraSafeNum(v.views, 0), 0);
        if (prev > 0 && rawViews > prev * 2.5 && rawViews - prev > 50000) {
            tamperDetected = true;
        }
        sessionStorage.setItem(guardKey, String(rawViews));
    } catch (_) {}

    const totalViews = myVideos.reduce((acc, v) => {
        const rv = _zynqraSafeNum(v.views, 0);
        const cap = _zynqraSafeNum(v.verifiedViewsCap, rv);
        return acc + Math.min(rv, cap > 0 ? cap : rv);
    }, 0);
    const totalLikes = myVideos.reduce((acc, v) => acc + _zynqraSafeNum(v.likes, 0), 0);
    const shortsCount = myVideos.filter(v => v.isShort || v.aspectRatio === '9:16').length;
    const longCount = Math.max(0, myVideos.length - shortsCount);

    const followersCount = _zynqraSafeNum(window.currentUser?.followersCount ?? window.currentUser?.subs, 0);
    const estimatedWatchHours = myVideos.reduce((acc, v) => {
        const durSec = Math.min(_zynqraSafeNum(v.durationSec, 120), 600);
        const views = _zynqraSafeNum(v.views, 0);
        return acc + ((views * durSec) / 3600);
    }, 0);
    const watchHours = Math.max(_zynqraSafeNum(window.currentUser?.watchHours, 0), estimatedWatchHours);

    const isVerified = Boolean(
        window.currentUser?.isVerified ||
        window.currentUser?.verified ||
        firebase.auth?.()?.currentUser?.emailVerified
    );

    const restrictStrikes = _zynqraSafeNum(window.currentUser?.restrictStrikes ?? window.currentUser?.copyrightStrikes, 0);
    const isBlocked = Boolean(window.currentUser?.isBlocked || restrictStrikes >= ZYNQRA_MAX_RESTRICT_STRIKES);

    const estimatedBdt = (totalViews / 1000) * ZYNQRA_RATE_PER_1K_BDT;
    const withdrawnBdt = _zynqraSafeNum(
        window.currentUser?.totalWithdrawnBdt ?? window.currentUser?.paidOutBdt ?? 0,
        0
    );
    const finalizedBdt = Math.max(0, estimatedBdt - withdrawnBdt);
    const usdRate = _zynqraSafeNum(window.USD_TO_BDT_RATE, 120);

    const eligible =
        !isBlocked &&
        isVerified &&
        followersCount >= ZYNQRA_ELIGIBILITY_RULES.minFollowers &&
        watchHours >= ZYNQRA_ELIGIBILITY_RULES.minWatchHours &&
        totalViews >= ZYNQRA_ELIGIBILITY_RULES.minViews;

    return {
        authEmail, myVideos, totalViews, totalLikes, shortsCount, longCount,
        followersCount, watchHours, isVerified, restrictStrikes, isBlocked,
        tamperDetected, estimatedBdt, withdrawnBdt, finalizedBdt,
        estimatedUsd: estimatedBdt / usdRate,
        withdrawnUsd: withdrawnBdt / usdRate,
        eligible
    };
}

// =========================================================================
// HAMBURGER MENU SETTINGS AUTO-INJECTOR (Idempotent)
// =========================================================================
function ensureHamburgerSettingsOption() {
    const candidates = [
        document.getElementById('hamburgerMenuDrawer'),
        document.getElementById('sideDrawer'),
        document.getElementById('mobileMenuDrawer'),
        ...Array.from(document.querySelectorAll('nav, aside, div')).filter(el => {
            const txt = el.textContent || '';
            return txt.includes('Monetization Hub') && txt.includes('Privacy & Terms') && el.children.length <= 20;
        })
    ].filter(Boolean);

    for (const container of candidates) {
        if (container.querySelector('[data-zynqra-settings-btn="1"]')) continue;
        const monBtn = Array.from(container.querySelectorAll('button, a, div')).find(el =>
            (el.textContent || '').trim().includes('Monetization Hub') && el.offsetParent !== null
        );
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-zynqra-settings-btn', '1');
        btn.className = 'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-bold text-white hover:bg-white/10 transition cursor-pointer';
        btn.innerHTML = `<i class="fa-solid fa-gear text-brand-cyan w-4 text-center"></i><span>Settings</span>`;
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraOpenHub('settings', 'home');
        };
        if (monBtn && monBtn.parentElement) {
            monBtn.parentElement.insertBefore(btn, monBtn.nextSibling);
        }
    }
}

if (!window.__zynqraMenuObserverAttached) {
    window.__zynqraMenuObserverAttached = true;
    document.addEventListener('DOMContentLoaded', () => {
        ensureHamburgerSettingsOption();
        const obs = new MutationObserver(() => ensureHamburgerSettingsOption());
        obs.observe(document.body, { childList: true, subtree: true });
    });
}

// =========================================================================
// ADMIN CASH / CHEQUE PAYOUT NOTIFICATION (Firestore + Local Ack)
// =========================================================================
window.adminSendCashChequePayout = async function (recipientEmail, method, amountBdt, refCode = '') {
    if (!_zynqraIsAdminUser()) {
        if (typeof showToast === 'function') showToast('Admin permission required.', 'error');
        return;
    }
    const cleanEmail = _zynqraNormEmail(recipientEmail);
    const amt = _zynqraSafeNum(amountBdt, 0);
    const payMethod = (method || 'cash').toLowerCase() === 'cheque' ? 'cheque' : 'cash';
    if (!cleanEmail || amt <= 0) {
        if (typeof showToast === 'function') showToast('Enter valid creator email and amount.', 'error');
        return;
    }

    try {
        await db.collection('payoutNotifications').add({
            recipientEmail: cleanEmail,
            method: payMethod,
            amountBdt: amt,
            referenceCode: _zynqraEscape(refCode || `${payMethod.toUpperCase()}-${Date.now().toString().slice(-6)}`),
            status: 'paid',
            seenByCreator: false,
            paidAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        await db.collection('notifications').add({
            recipientEmail: cleanEmail,
            type: 'payout_received',
            title: `${payMethod.toUpperCase()} Payment Received`,
            message: `Admin sent ${_zynqraFmtBdt(amt)} via ${payMethod.toUpperCase()}.`,
            read: false,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast(`${payMethod.toUpperCase()} payout sent!`, 'success');
    } catch (_) {
        if (typeof showToast === 'function') showToast('Failed to send payout notice.', 'error');
    }
};

window.ackPayoutNotification = async function (docId, amountBdt) {
    const m = _zynqraGetCreatorMetrics();
    const ackKey = `zynqra_payout_ack_${docId}`;
    try { localStorage.setItem(ackKey, '1'); } catch (_) {}

    if (window.currentUser) {
        window.currentUser.totalWithdrawnBdt = _zynqraSafeNum(window.currentUser.totalWithdrawnBdt, 0) + _zynqraSafeNum(amountBdt, 0);
    }
    if (typeof db !== 'undefined' && docId && !docId.startsWith('local_')) {
        await db.collection('payoutNotifications').doc(docId).set({ seenByCreator: true }, { merge: true }).catch(() => {});
    }
    if (typeof showToast === 'function') showToast('Payment receipt confirmed!', 'success');
    initializeMonetizationHub();
};

async function loadPayoutInbox(email) {
    const box = document.getElementById('zynqraPayoutInbox');
    if (!box) return;
    if (!email || typeof db === 'undefined') {
        box.innerHTML = '';
        return;
    }
    try {
        const snap = await db.collection('payoutNotifications')
            .where('recipientEmail', '==', email)
            .where('seenByCreator', '==', false)
            .limit(10)
            .get();
        const items = snap.docs
            .map(d => ({ id: d.id, ...(d.data() || {}) }))
            .filter(p => !localStorage.getItem(`zynqra_payout_ack_${p.id}`));

        if (!items.length) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = items.map(p => `
            <div class="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 flex flex-wrap items-center justify-between gap-3">
                <div class="space-y-0.5">
                    <p class="text-xs font-black text-emerald-300 uppercase">Admin ${_zynqraEscape(p.method || 'cash')} Payment Received</p>
                    <p class="text-sm font-extrabold text-white">${_zynqraFmtBdt(p.amountBdt)} ${p.referenceCode ? `<span class="text-xs text-gray-300 font-normal">• Ref: ${_zynqraEscape(p.referenceCode)}</span>` : ''}</p>
                </div>
                <button type="button" onclick="ackPayoutNotification('${_zynqraEscape(p.id)}', ${_zynqraSafeNum(p.amountBdt, 0)})" class="px-4 py-2 rounded-xl bg-emerald-400 text-black text-xs font-black cursor-pointer">
                    Confirm Received
                </button>
            </div>
        `).join('');
    } catch (_) {
        box.innerHTML = '';
    }
}

// =========================================================================
// MULTI-STEP MONETIZATION HUB (Card 1: New Views Earnings, Card 2: Withdrawn BDT)
// =========================================================================
window.goMonetizationStep = function (step) {
    const m = _zynqraGetCreatorMetrics();
    if (step > 1 && !m.eligible) {
        if (typeof showToast === 'function') showToast('Complete all eligibility requirements first.', 'error');
        return;
    }
    _zynqraMonetizationStep = Math.max(1, Math.min(4, step));
    initializeMonetizationHub();
};

function initializeMonetizationHub() {
    const host = _zynqraEnsureHost();
    host.classList.remove('hidden');

    const m = _zynqraGetCreatorMetrics();
    const followerPct = Math.min(100, Math.round((m.followersCount / ZYNQRA_ELIGIBILITY_RULES.minFollowers) * 100));
    const watchPct = Math.min(100, Math.round((m.watchHours / ZYNQRA_ELIGIBILITY_RULES.minWatchHours) * 100));
    const viewsPct = Math.min(100, Math.round((m.totalViews / ZYNQRA_ELIGIBILITY_RULES.minViews) * 100));

    const statusBadge = m.isBlocked
        ? '<span class="px-3 py-1 rounded-full bg-red-500/20 text-red-300 text-xs font-bold">Blocked (7/7)</span>'
        : m.eligible
            ? '<span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">Eligible</span>'
            : '<span class="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">In Progress</span>';

    let stepContent = '';
    if (_zynqraMonetizationStep === 1) {
        stepContent = `
            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 class="text-white font-bold text-sm">Step 1 • Eligibility Progress</h3>
                        <p class="text-xs text-gray-400">Available balance: ${_zynqraFmtBdt(m.finalizedBdt)}</p>
                    </div>
                    <button type="button" ${m.eligible ? 'onclick="goMonetizationStep(2)"' : 'disabled'}
                        class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible ? 'bg-emerald-400 text-black cursor-pointer' : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
                        ${m.eligible ? 'Next Step →' : 'Pending'}
                    </button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex justify-between"><span>Followers (${formatNumber(m.followersCount)}/500)</span><span class="font-bold text-brand-cyan">${followerPct}%</span></div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex justify-between"><span>Watch Time (${formatNumber(Math.round(m.watchHours))}h/2,000h)</span><span class="font-bold text-amber-300">${watchPct}%</span></div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex justify-between"><span>Views (${formatNumber(m.totalViews)}/5M)</span><span class="font-bold text-purple-300">${viewsPct}%</span></div>
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex justify-between"><span>Strikes</span><span class="font-bold ${m.isBlocked ? 'text-red-400' : 'text-emerald-400'}">${m.restrictStrikes}/7</span></div>
                </div>
            </div>
        `;
    } else if (_zynqraMonetizationStep === 2) {
        stepContent = `
            <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-3">
                <h3 class="text-white font-bold text-sm">Step 2 • Identity & Tax (BDT)</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input id="monetLegalName" type="text" placeholder="Full Legal Name (NID / Passport)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="monetTaxId" type="text" placeholder="e-TIN / Tax ID" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex justify-between">
                    <button type="button" onclick="goMonetizationStep(1)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(3)" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Next →</button>
                </div>
            </div>
        `;
    } else if (_zynqraMonetizationStep === 3) {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-3">
                <h3 class="text-white font-bold text-sm">Step 3 • Payout Method (Cash / Cheque / Bank / MFS)</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select id="payoutChannelSelect" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="cash">Cash (Admin Office)</option>
                        <option value="cheque">Cheque</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                    </select>
                    <input id="payoutAccountInput" type="text" placeholder="Account / Mobile / NID" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="payoutAmountInput" type="number" min="100" placeholder="Withdraw Amount (BDT)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex justify-between">
                    <button type="button" onclick="goMonetizationStep(2)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(4)" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Next →</button>
                </div>
            </div>
        `;
    } else {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/40 rounded-2xl p-5 space-y-3">
                <h3 class="text-white font-bold text-sm">Step 4 • Submit & Request Payout</h3>
                <div class="flex flex-wrap gap-2.5">
                    <button type="button" onclick="goMonetizationStep(3)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="submitMonetizationApplication()" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Submit Application</button>
                    <button type="button" onclick="requestMonetizationPayout()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Request Payout</button>
                </div>
            </div>
        `;
    }

    host.innerHTML = `
        <div class="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 pb-24">
            <div class="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 py-3 bg-[#0b0b0c]/95 border-b border-white/10">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Zynqra Monetization Hub</h2>
                    <p class="text-xs text-gray-400">Views: ${formatNumber(m.totalViews)} • Rate: ৳${ZYNQRA_RATE_PER_1K_BDT} / 1K views</p>
                </div>
                <div class="flex items-center gap-2">
                    ${statusBadge}
                    <button type="button" onclick="zynqraOpenHub('settings','monetization')" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Settings</button>
                    <button type="button" onclick="zynqraCloseHub()" class="px-3.5 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold cursor-pointer">← Back / Close</button>
                </div>
            </div>

            <div id="zynqraPayoutInbox" class="space-y-2"></div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">1. Estimated Earnings (New Views)</p>
                    <p class="text-2xl font-black text-brand-cyan">${_zynqraFmtBdt(m.estimatedBdt)}</p>
                    <p class="text-xs text-emerald-400 font-bold">BDT • ~$${m.estimatedUsd.toFixed(2)} USD</p>
                </div>
                <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">2. Total Withdrawn / Paid Out</p>
                    <p class="text-2xl font-black text-emerald-400">${_zynqraFmtBdt(m.withdrawnBdt)}</p>
                    <p class="text-xs text-gray-300 font-bold">BDT • Available: ${_zynqraFmtBdt(m.finalizedBdt)}</p>
                </div>
            </div>

            <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
                ${['1. Eligibility', '2. Verify', '3. Payout', '4. Review'].map((lbl, idx) => {
                    const s = idx + 1;
                    const active = _zynqraMonetizationStep === s;
                    return `<button type="button" onclick="goMonetizationStep(${s})" class="py-2 rounded-xl border cursor-pointer ${active ? 'bg-brand-cyan text-black border-brand-cyan' : 'bg-[#161616] text-gray-400 border-white/10'}">${lbl}</button>`;
                }).join('')}
            </div>

            ${stepContent}
        </div>
    `;

    if (m.authEmail) loadPayoutInbox(m.authEmail);
}

// =========================================================================
// SETTINGS HUB (Clean Close/Back + Copyright + Ad Campaign + Admin Cash/Cheque)
// =========================================================================
function renderSettingsAndSafetyHub() {
    ensureHamburgerSettingsOption();
    const host = _zynqraEnsureHost();
    host.classList.remove('hidden');

    const m = _zynqraGetCreatorMetrics();
    const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
    const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

    host.innerHTML = `
        <div class="max-w-4xl mx-auto p-4 sm:p-6 space-y-5 pb-24">
            <div class="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 py-3 bg-[#0b0b0c]/95 border-b border-white/10">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Copyright & Ad Hub</h2>
                    <p class="text-xs text-gray-400">Restrict Strikes: ${m.restrictStrikes}/${ZYNQRA_MAX_RESTRICT_STRIKES} • Auto-Hide: ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} Reports</p>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" onclick="zynqraOpenHub('monetization','settings')" class="px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold cursor-pointer">Monetization</button>
                    <button type="button" onclick="zynqraCloseHub()" class="px-3.5 py-1.5 rounded-full bg-white/15 text-white text-xs font-bold cursor-pointer">← Back</button>
                    <button type="button" onclick="zynqraCloseHub('home')" class="px-3.5 py-1.5 rounded-full bg-red-500/20 border border-red-400/40 text-red-200 text-xs font-bold cursor-pointer">✕ Close</button>
                </div>
            </div>

            <div class="grid grid-cols-3 gap-2 text-xs font-bold">
                ${[
                    ['general', 'General & Safety'],
                    ['copyright', 'Copyright Report'],
                    ['ads', 'Ad Campaign']
                ].map(([key, label]) => `
                    <button type="button" onclick="_zynqraSettingsTab='${key}';renderSettingsAndSafetyHub();" class="py-2.5 rounded-xl border cursor-pointer ${_zynqraSettingsTab === key ? 'bg-brand-cyan text-black border-brand-cyan' : 'bg-[#161616] text-gray-300 border-white/10'}">${label}</button>
                `).join('')}
            </div>

            ${_zynqraSettingsTab === 'general' ? `
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-gray-300">
                    <div class="flex items-center justify-between py-2 border-b border-white/10">
                        <div>
                            <p class="text-white font-bold text-sm">Incognito Mode</p>
                            <p class="text-gray-400 text-xs">Pause watch history & switch viewer mode</p>
                        </div>
                        <button type="button" onclick="if(typeof toggleIncognitoViewerMode==='function')toggleIncognitoViewerMode();" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white font-bold cursor-pointer">Toggle</button>
                    </div>
                    <div class="flex items-center justify-between py-2 border-b border-white/10">
                        <div>
                            <p class="text-white font-bold text-sm">Ads SDK & Event Tracking</p>
                            <p class="text-gray-400 text-xs">SDK: ${adSdkEnabled ? 'Enabled' : 'Disabled'} • Events: ${eventTrackingEnabled ? 'Active' : 'Paused'}</p>
                        </div>
                        <button type="button" onclick="toggleZynqraAdSdkSettings()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan font-bold cursor-pointer">Toggle SDK</button>
                    </div>
                    ${_zynqraIsAdminUser() ? `
                        <div class="pt-2 space-y-2">
                            <p class="text-emerald-300 font-extrabold text-xs">Admin: Send Cash / Cheque Payout Notice</p>
                            <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input id="admPayEmail" type="email" placeholder="Creator Email" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                                <select id="admPayMethod" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                                    <option value="cash">Cash</option>
                                    <option value="cheque">Cheque</option>
                                </select>
                                <input id="admPayAmount" type="number" placeholder="Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                                <button type="button" onclick="adminSendCashChequePayout(document.getElementById('admPayEmail').value, document.getElementById('admPayMethod').value, document.getElementById('admPayAmount').value)" class="px-4 py-2 rounded-xl bg-emerald-400 text-black font-black text-xs cursor-pointer">Send Payout</button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            ` : ''}

            ${_zynqraSettingsTab === 'copyright' ? `
                <div class="bg-[#161616] border border-red-500/30 rounded-2xl p-5 space-y-3">
                    <h3 class="text-white font-bold text-sm">Copyright Report & Strike System</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input id="cpOrigLink" type="text" placeholder="Your Original Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="cpOrigId" type="text" placeholder="Original Video ID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="cpOrigTime" type="text" placeholder="Original Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                        <input id="cpTargetEmail" type="email" placeholder="Infringing Creator Email" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="cpInfrLink" type="text" placeholder="Copied Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="cpInfrId" type="text" placeholder="Copied Video ID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="cpInfrTime" type="text" placeholder="Copied Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="flex flex-wrap gap-2">
                        <input id="cpReasonInput" type="text" placeholder="Short reason why you are claiming copyright..." class="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <button type="button" onclick="submitCopyrightStrike()" class="px-5 py-2 rounded-xl bg-red-600 text-white font-extrabold text-xs cursor-pointer">Send Claim</button>
                    </div>
                    <div id="copyrightStrikesList" class="space-y-2 pt-2"></div>
                </div>
            ` : ''}

            ${_zynqraSettingsTab === 'ads' ? `
                <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-white font-bold text-sm">Paid Ad Campaign (16:9 • 5s Skip • Once/User)</h3>
                        <span class="text-xs font-extrabold text-emerald-400">Pay: ${ZYNQRA_AD_PAYMENT_NUMBER} (৳${ZYNQRA_AD_DAILY_RATE_BDT}/day)</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input id="adCampaignTitleInput" type="text" placeholder="Campaign / Ad Title" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adTargetUrlInput" type="text" placeholder="Ad Video (16:9) or Website Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <select id="adRatioSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white"><option value="16:9">16:9</option></select>
                        <select id="adCountrySelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="BD">BD</option><option value="IN">IN</option><option value="US">US</option><option value="ALL">ALL</option>
                        </select>
                        <select id="adPlacementSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="preroll">Pre-roll</option><option value="midroll">Mid-roll</option>
                        </select>
                        <input id="adDaysInput" type="number" min="1" value="1" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input id="adSenderNumberInput" type="text" placeholder="Sender Number" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adAmountBdtInput" type="number" min="50" placeholder="Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adTrxIdInput" type="text" placeholder="TrxID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <button type="button" onclick="submitPaidAdRequest()" class="px-5 py-2.5 rounded-xl bg-brand-cyan text-black font-extrabold text-xs cursor-pointer">Submit Ad</button>
                    <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
                </div>
            ` : ''}
        </div>
    `;

    if (m.authEmail && typeof loadMyAdRequests === 'function') loadMyAdRequests(m.authEmail);
    if (m.authEmail && typeof loadCopyrightStrikesList === 'function') loadCopyrightStrikesList(m.authEmail);
}
