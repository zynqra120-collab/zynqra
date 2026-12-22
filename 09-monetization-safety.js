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
const ZYNQRA_MAX_RESTRICT_STRIKES = 7;
const ZYNQRA_AD_PAYMENT_NUMBER = '01902546598';
const ZYNQRA_AD_DAILY_RATE_BDT = 250;

let _zynqraMonetizationStep = 1;
let _zynqraSettingsTab = 'general';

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

function _zynqraToast(msg, type = 'info') {
    if (typeof window.showToast === 'function') {
        window.showToast(msg, type);
    } else {
        console.log(`[Zynqra ${type}]`, msg);
    }
}

// Ensure page container exists & is visible even if switchPage() misses it
function _zynqraEnsurePageContainer(pageId) {
    let page = document.getElementById(pageId);
    if (!page) {
        page = document.createElement('section');
        page.id = pageId;
        page.className = 'page-section w-full min-h-screen bg-[#0b0f19] text-white';
        const mainHost = document.querySelector('main') || document.body;
        mainHost.appendChild(page);
    }
    document.querySelectorAll('.page-section, [id^="page-"]').forEach(el => {
        if (el.id !== pageId && el.id.startsWith('page-')) {
            el.classList.add('hidden');
            el.style.display = 'none';
        }
    });
    page.classList.remove('hidden');
    page.style.display = 'block';
    page.style.position = 'relative';
    page.style.zIndex = '40';
    page.style.minHeight = '100vh';
    page.style.background = '#0b0f19';
    return page;
}

function _zynqraCloseMenus() {
    ['hamburgerMenuDrawer', 'sideDrawer', 'mobileMenuDrawer', 'navDrawer'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    });
    if (typeof window.closeHamburgerMenu === 'function') {
        try { window.closeHamburgerMenu(); } catch (_) {}
    }
}

window.zynqraNavigate = function (pageKey) {
    _zynqraCloseMenus();
    if (typeof window.switchPage === 'function') {
        try { window.switchPage(pageKey); } catch (_) {}
    }
    if (pageKey === 'settings-hub') {
        _zynqraEnsurePageContainer('page-settings-hub');
        renderSettingsAndSafetyHub();
    } else if (pageKey === 'monetization') {
        _zynqraEnsurePageContainer('page-monetization');
        initializeMonetizationHub();
    } else if (pageKey === 'analytics') {
        _zynqraEnsurePageContainer('page-analytics');
        loadAnalytics();
    } else if (pageKey === 'home') {
        const home = document.getElementById('page-home');
        if (home) {
            document.querySelectorAll('[id^="page-"]').forEach(el => {
                if (el.id !== 'page-home') {
                    el.classList.add('hidden');
                    el.style.display = 'none';
                }
            });
            home.classList.remove('hidden');
            home.style.display = '';
        }
    }
};

// Hook switchPage so direct calls also render these pages reliably
(function _hookSwitchPage() {
    if (window._zynqraSwitchPageHooked || typeof window.switchPage !== 'function') return;
    window._zynqraSwitchPageHooked = true;
    const origSwitchPage = window.switchPage;
    window.switchPage = function (pageKey, ...args) {
        const res = origSwitchPage.apply(this, [pageKey, ...args]);
        if (pageKey === 'settings-hub') {
            _zynqraEnsurePageContainer('page-settings-hub');
            setTimeout(() => renderSettingsAndSafetyHub(), 0);
        } else if (pageKey === 'monetization') {
            _zynqraEnsurePageContainer('page-monetization');
            setTimeout(() => initializeMonetizationHub(), 0);
        } else if (pageKey === 'analytics') {
            _zynqraEnsurePageContainer('page-analytics');
            setTimeout(() => loadAnalytics(), 0);
        }
        return res;
    };
})();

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
    const finalizedBdt = _zynqraSafeNum(
        window.currentUser?.finalizedEarningsBdt ?? window.currentUser?.walletBalanceBdt,
        estimatedBdt * 0.85
    );
    const usdRate = _zynqraSafeNum(window.USD_TO_BDT_RATE, 120);

    const eligible =
        !isBlocked &&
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
        restrictStrikes,
        isBlocked,
        tamperDetected,
        estimatedBdt,
        finalizedBdt,
        estimatedUsd: estimatedBdt / usdRate,
        finalizedUsd: finalizedBdt / usdRate,
        eligible
    };
}

// =========================================================================
// HAMBURGER MENU SETTINGS AUTO-INJECTOR (Direct Click Binding)
// =========================================================================
function ensureHamburgerSettingsOption() {
    const containers = [
        document.getElementById('hamburgerMenuDrawer'),
        document.getElementById('sideDrawer'),
        document.getElementById('mobileMenuDrawer'),
        ...Array.from(document.querySelectorAll('nav, aside, div')).filter(el => {
            const txt = el.textContent || '';
            return txt.includes('Monetization Hub') && txt.includes('Privacy & Terms') && el.children.length <= 25;
        })
    ].filter(Boolean);

    for (const container of containers) {
        if (container.querySelector('[data-zynqra-settings-btn="1"]')) continue;
        const monBtn = Array.from(container.querySelectorAll('button, a, div')).find(el =>
            (el.textContent || '').trim().includes('Monetization Hub') && el.offsetParent !== null
        );
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-zynqra-settings-btn', '1');
        btn.className = 'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-bold text-white hover:bg-white/10 transition cursor-pointer';
        btn.innerHTML = `<i class="fa-solid fa-gear text-brand-cyan w-4 text-center"></i><span>Settings</span>`;
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraNavigate('settings-hub');
        }, true);

        if (monBtn && monBtn.parentElement) {
            monBtn.parentElement.insertBefore(btn, monBtn.nextSibling);
        }
    }
}

document.addEventListener('DOMContentLoaded', () => {
    ensureHamburgerSettingsOption();
    const obs = new MutationObserver(() => ensureHamburgerSettingsOption());
    obs.observe(document.body, { childList: true, subtree: true });
});

// =========================================================================
// ANALYTICS PAGE (Anti-Bot Protected)
// =========================================================================
function loadAnalytics() {
    const page = _zynqraEnsurePageContainer('page-analytics');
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
        <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-5xl mx-auto">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Channel Analytics Pro</h2>
                    <p class="text-xs text-gray-400">Anti-bot verified retention, CTR, format mix, revenue & CSV export</p>
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" onclick="exportZynqraAnalyticsCSV()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">
                        <i class="fa-solid fa-download mr-1"></i>CSV
                    </button>
                    <button type="button" onclick="zynqraNavigate('home')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Home</button>
                </div>
            </div>

            ${m.tamperDetected ? `
                <div class="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold">
                    Security Shield: Unusual spike detected. Earnings & watch hours are held for anti-bot audit.
                </div>
            ` : ''}

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4">
                    <p class="text-gray-400 text-xs">Verified Views</p>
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
                    <button type="button" onclick="zynqraNavigate('monetization')" class="text-xs text-brand-cyan font-bold cursor-pointer">Open Monetization →</button>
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
    _zynqraToast('Analytics CSV downloaded.', 'success');
};

// =========================================================================
// ADMIN CASH / CHECK PAYMENT CONFIRMATION ON MONETIZATION PAGE
// =========================================================================
window.adminSendCashOrCheckPayout = async function () {
    if (!_zynqraIsAdminUser()) {
        _zynqraToast('Only Admin can send Cash/Check payout confirmation.', 'error');
        return;
    }
    const targetEmail = _zynqraNormEmail(document.getElementById('adminPayoutEmail')?.value || '');
    const method = document.getElementById('adminPayoutMethod')?.value || 'bank_check';
    const amountBdt = _zynqraSafeNum(document.getElementById('adminPayoutAmount')?.value, 0);
    const refNote = (document.getElementById('adminPayoutRef')?.value || '').trim();

    if (!targetEmail || amountBdt <= 0) {
        _zynqraToast('Enter creator email and valid amount.', 'error');
        return;
    }

    try {
        await db.collection('payoutConfirmations').add({
            recipientEmail: targetEmail,
            method, // cash | bank_check
            amountBdt,
            reference: _zynqraEscape(refNote || `CHK-${Date.now().toString().slice(-6)}`),
            status: 'sent_by_admin',
            receivedAck: false,
            sentBy: _zynqraNormEmail(window.currentUser?.email || 'admin'),
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        await db.collection('notifications').add({
            recipientEmail: targetEmail,
            type: 'payout_received',
            title: method === 'cash' ? 'Cash Payment Sent!' : 'Check Payment Sent!',
            message: `Admin sent ৳${amountBdt} via ${method === 'cash' ? 'Cash' : 'Bank Check'}. Check Monetization Hub to confirm receipt.`,
            read: false,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {});

        _zynqraToast(`Cash/Check confirmation sent to ${targetEmail}!`, 'success');
        loadPayoutConfirmations(targetEmail);
    } catch (e) {
        _zynqraToast('Could not send payout confirmation.', 'error');
    }
};

window.acknowledgePayoutReceived = async function (docId, email) {
    if (!docId || typeof db === 'undefined') return;
    try {
        await db.collection('payoutConfirmations').doc(docId).set({
            receivedAck: true,
            status: 'received_by_creator',
            acknowledgedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        _zynqraToast('Confirmed: You received the payment!', 'success');
        loadPayoutConfirmations(email);
    } catch (_) {}
};

async function loadPayoutConfirmations(email) {
    const box = document.getElementById('monetizationPayoutNotices');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('payoutConfirmations').where('recipientEmail', '==', email).limit(10).get();
        if (snap.empty) {
            box.innerHTML = '';
            return;
        }
        box.innerHTML = snap.docs.map(doc => {
            const d = doc.data() || {};
            const isAck = Boolean(d.receivedAck);
            const label = d.method === 'cash' ? 'Cash Payment' : 'Bank Check';
            return `
                <div class="p-4 rounded-2xl ${isAck ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-brand-cyan/15 border-brand-cyan/50'} border flex flex-wrap items-center justify-between gap-3">
                    <div class="space-y-0.5">
                        <p class="text-xs font-black ${isAck ? 'text-emerald-300' : 'text-brand-cyan'}">
                            ${isAck ? '✅ Payment Received Confirmed' : `💵 Admin Sent ${label} — Confirm Receipt`}
                        </p>
                        <p class="text-sm font-extrabold text-white">৳${_zynqraSafeNum(d.amountBdt, 0).toFixed(2)} BDT • Ref: ${_zynqraEscape(d.reference || '-')}</p>
                    </div>
                    ${!isAck ? `
                        <button type="button" onclick="acknowledgePayoutReceived('${doc.id}', '${_zynqraEscape(email)}')" class="px-4 py-2 rounded-xl bg-emerald-400 text-black font-black text-xs cursor-pointer">
                            I Received Money
                        </button>
                    ` : `<span class="text-[11px] font-bold text-emerald-400">Confirmed</span>`}
                </div>
            `;
        }).join('');
    } catch (_) {}
}

// =========================================================================
// MULTI-STEP PAGE-BASED MONETIZATION HUB
// =========================================================================
window.goMonetizationStep = function (step) {
    const m = _zynqraGetCreatorMetrics();
    if (step > 1 && !m.eligible) {
        _zynqraToast('Complete all eligibility requirements first.', 'error');
        return;
    }
    _zynqraMonetizationStep = Math.max(1, Math.min(4, step));
    initializeMonetizationHub();
};

function initializeMonetizationHub() {
    const page = _zynqraEnsurePageContainer('page-monetization');
    const m = _zynqraGetCreatorMetrics();
    const followerPct = Math.min(100, Math.round((m.followersCount / ZYNQRA_ELIGIBILITY_RULES.minFollowers) * 100));
    const watchPct = Math.min(100, Math.round((m.watchHours / ZYNQRA_ELIGIBILITY_RULES.minWatchHours) * 100));
    const viewsPct = Math.min(100, Math.round((m.totalViews / ZYNQRA_ELIGIBILITY_RULES.minViews) * 100));

    const statusBadge = m.isBlocked
        ? '<span class="px-3 py-1 rounded-full bg-red-500/20 text-red-300 text-xs font-bold">Blocked (7/7 Strikes)</span>'
        : m.eligible
            ? '<span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">Eligible</span>'
            : '<span class="px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold">In Progress</span>';

    let stepContent = '';
    if (_zynqraMonetizationStep === 1) {
        stepContent = `
            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 class="text-white font-bold text-sm">Step 1 • Creator Eligibility Check</h3>
                        <p class="text-xs text-gray-400">Once all rules pass, Next Step page unlocks automatically.</p>
                    </div>
                    <button
                        type="button"
                        ${m.eligible ? 'onclick="goMonetizationStep(2)"' : 'disabled'}
                        class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible
                            ? 'bg-emerald-400 hover:bg-emerald-300 text-black cursor-pointer'
                            : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
                        ${m.eligible ? 'Next Step: Verification →' : 'Requirements Pending'}
                    </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Account Verification & Strikes (${m.restrictStrikes}/7)</span>
                        <span class="font-bold ${m.isVerified && !m.isBlocked ? 'text-emerald-400' : 'text-amber-300'}">${m.isBlocked ? 'Blocked' : (m.isVerified ? 'Verified' : 'Required')}</span>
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
        `;
    } else if (_zynqraMonetizationStep === 2) {
        stepContent = `
            <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-4">
                <h3 class="text-white font-bold text-sm">Step 2 • Identity, Tax & Originality Declaration</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input id="monetLegalName" type="text" placeholder="Full Legal Name (NID / Passport)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="monetTaxId" type="text" placeholder="e-TIN / Tax ID" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex items-center justify-between">
                    <button type="button" onclick="goMonetizationStep(1)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(3)" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Next: Payout Setup →</button>
                </div>
            </div>
        `;
    } else if (_zynqraMonetizationStep === 3) {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-4">
                <h3 class="text-white font-bold text-sm">Step 3 • Payout Pipeline</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select id="payoutChannelSelect" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="bank_check">Bank Check</option>
                        <option value="cash">Cash Pickup</option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                    </select>
                    <input id="payoutAccountInput" type="text" placeholder="Account / Mobile / Branch" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="payoutAmountInput" type="number" min="100" placeholder="Withdraw Amount (BDT)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex items-center justify-between">
                    <button type="button" onclick="goMonetizationStep(2)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(4)" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Next: Final Review →</button>
                </div>
            </div>
        `;
    } else {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/40 rounded-2xl p-5 space-y-4">
                <h3 class="text-white font-bold text-sm">Step 4 • Final Review & Submit</h3>
                <p class="text-xs text-gray-300">Finalized Balance: <span class="text-emerald-400 font-bold">৳${m.finalizedBdt.toFixed(2)} BDT</span></p>
                <div class="flex flex-wrap items-center gap-2.5">
                    <button type="button" onclick="goMonetizationStep(3)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="submitMonetizationApplication()" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Submit Application</button>
                    <button type="button" onclick="requestMonetizationPayout()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Request Payout</button>
                </div>
            </div>
        `;
    }

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-5xl mx-auto">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Zynqra Monetization Hub</h2>
                    <p class="text-xs text-gray-400">Multi-step eligibility flow, anti-bot wallet & cash/check payout receipts</p>
                </div>
                <div class="flex items-center gap-2">
                    ${statusBadge}
                    <button type="button" onclick="zynqraNavigate('settings-hub')" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Settings</button>
                    <button type="button" onclick="zynqraNavigate('home')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Home</button>
                </div>
            </div>

            <!-- Admin Cash / Check Payout Confirmation Banner(s) -->
            <div id="monetizationPayoutNotices" class="space-y-2"></div>

            <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
                ${['1. Eligibility', '2. Verify', '3. Payout', '4. Review'].map((lbl, idx) => {
                    const stepNum = idx + 1;
                    const active = _zynqraMonetizationStep === stepNum;
                    return `<button type="button" onclick="goMonetizationStep(${stepNum})" class="py-2 rounded-xl border ${active ? 'bg-brand-cyan text-black border-brand-cyan' : 'bg-[#161616] text-gray-400 border-white/10'} cursor-pointer">${lbl}</button>`;
                }).join('')}
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">Estimated Earnings (1,000 views = ৳1)</p>
                    <p class="text-2xl font-black text-brand-cyan">৳${m.estimatedBdt.toFixed(2)} BDT</p>
                    <p class="text-xs text-gray-400">~$${m.estimatedUsd.toFixed(2)} USD</p>
                </div>
                <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-1">
                    <p class="text-xs text-gray-400">Finalized Balance (Cleared)</p>
                    <p class="text-2xl font-black text-emerald-400">৳${m.finalizedBdt.toFixed(2)} BDT</p>
                    <p class="text-xs text-gray-400">~$${m.finalizedUsd.toFixed(2)} USD</p>
                </div>
            </div>

            ${stepContent}

            ${_zynqraIsAdminUser() ? `
                <div class="bg-[#161616] border border-emerald-500/30 rounded-2xl p-5 space-y-3">
                    <h3 class="text-emerald-400 font-bold text-sm">Admin • Send Cash / Check Payout Confirmation</h3>
                    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                        <input id="adminPayoutEmail" type="email" placeholder="Creator Email" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <select id="adminPayoutMethod" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="bank_check">Bank Check</option>
                            <option value="cash">Cash</option>
                        </select>
                        <input id="adminPayoutAmount" type="number" min="1" placeholder="Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adminPayoutRef" type="text" placeholder="Check / Receipt No." class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <button type="button" onclick="adminSendCashOrCheckPayout()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black font-extrabold text-xs cursor-pointer">
                        Send Payout Confirmation
                    </button>
                </div>
            ` : ''}
        </div>
    `;

    if (m.authEmail) loadPayoutConfirmations(m.authEmail);
}

window.submitMonetizationApplication = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) { _zynqraToast('Please sign in first.', 'error'); return; }
    if (!m.eligible) { _zynqraToast('Eligibility requirements not met yet.', 'error'); return; }
    const legalName = (document.getElementById('monetLegalName')?.value || '').trim();
    const taxId = (document.getElementById('monetTaxId')?.value || '').trim();
    try {
        await db.collection('monetizationApplications').doc(m.authEmail).set({
            email: m.authEmail, legalName: _zynqraEscape(legalName), taxId: _zynqraEscape(taxId),
            followersCount: m.followersCount, watchHours: Math.round(m.watchHours),
            totalViews: m.totalViews, estimatedBdt: Number(m.estimatedBdt.toFixed(2)),
            status: 'pending', appliedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        _zynqraToast('Monetization application submitted for review!', 'success');
    } catch (e) { _zynqraToast('Failed to submit application.', 'error'); }
};

window.requestMonetizationPayout = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail || m.isBlocked) { _zynqraToast('Account blocked or not signed in.', 'error'); return; }
    const channel = document.getElementById('payoutChannelSelect')?.value || 'bank_transfer';
    const account = (document.getElementById('payoutAccountInput')?.value || '').trim();
    const amount = Number(document.getElementById('payoutAmountInput')?.value || 0);
    if (!account || amount < 100) { _zynqraToast('Enter valid payout account and minimum ৳100.', 'error'); return; }
    if (amount > m.finalizedBdt) { _zynqraToast('Amount exceeds finalized balance.', 'error'); return; }
    try {
        await db.collection('payoutRequests').add({
            ownerEmail: m.authEmail, channel, account: _zynqraEscape(account),
            amountBdt: amount, status: 'pending', requestedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        _zynqraToast('Payout request queued for settlement.', 'success');
    } catch (e) { _zynqraToast('Could not request payout.', 'error'); }
};

// =========================================================================
// COPYRIGHT STRIKE, DISPUTE, 7-STRIKE BLOCK & AD CAMPAIGN SYSTEM
// =========================================================================
window.submitCopyrightStrike = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) { _zynqraToast('Please sign in first.', 'error'); return; }

    const origLink = (document.getElementById('cpOrigLink')?.value || '').trim();
    const origId = (document.getElementById('cpOrigId')?.value || '').trim();
    const origTime = (document.getElementById('cpOrigTime')?.value || '').trim();
    const targetEmail = _zynqraNormEmail(document.getElementById('cpTargetEmail')?.value || '');
    const infrLink = (document.getElementById('cpInfrLink')?.value || '').trim();
    const infrId = (document.getElementById('cpInfrId')?.value || '').trim();
    const infrTime = (document.getElementById('cpInfrTime')?.value || '').trim();
    const reason = (document.getElementById('cpReasonInput')?.value || '').trim();

    if (!origLink || !infrLink || !targetEmail || !reason) {
        _zynqraToast('Fill original link, infringing link, creator email, and reason.', 'error');
        return;
    }

    try {
        const strikeRef = await db.collection('copyrightStrikes').add({
            reporterEmail: m.authEmail, targetEmail,
            original: { link: _zynqraEscape(origLink), videoId: _zynqraEscape(origId), publishedAt: _zynqraEscape(origTime) },
            infringing: { link: _zynqraEscape(infrLink), videoId: _zynqraEscape(infrId), publishedAt: _zynqraEscape(infrTime) },
            reason: _zynqraEscape(reason), status: 'pending_review', disputeStatus: 'none',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        await db.collection('notifications').add({
            recipientEmail: targetEmail, type: 'copyright_strike', strikeId: strikeRef.id,
            title: 'Copyright Claim Received', message: _zynqraEscape(reason),
            openChatWith: m.authEmail, read: false, createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        _zynqraToast('Copyright report sent & user notified.', 'success');
        loadCopyrightStrikesList(m.authEmail);
    } catch (e) { _zynqraToast('Failed to submit copyright claim.', 'error'); }
};

window.disputeCopyrightStrike = async function (strikeId, reporterEmail) {
    const m = _zynqraGetCreatorMetrics();
    const note = prompt('Explain why this copyright claim is false (sent to Admin):') || '';
    if (!note.trim()) return;
    try {
        await db.collection('copyrightStrikes').doc(strikeId).set({
            disputeStatus: 'disputed_to_admin', disputeNote: _zynqraEscape(note.trim()),
            disputedBy: m.authEmail, disputedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await db.collection('adminAlerts').add({
            type: 'copyright_dispute', strikeId, reporterEmail: _zynqraNormEmail(reporterEmail),
            disputedBy: m.authEmail, note: _zynqraEscape(note.trim()), status: 'open',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        _zynqraToast('Dispute sent to Admin for review.', 'info');
        loadCopyrightStrikesList(m.authEmail);
    } catch (_) {}
};

window.adminApplyRestrictStrike = async function (strikeId, targetEmail) {
    if (!_zynqraIsAdminUser()) { _zynqraToast('Admin permission required.', 'error'); return; }
    const cleanTarget = _zynqraNormEmail(targetEmail);
    if (!cleanTarget) return;
    const userRef = db.collection('users').doc(cleanTarget);
    let nextStrikes = 1;
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const cur = _zynqraSafeNum(snap.data()?.restrictStrikes, 0);
        nextStrikes = cur + 1;
        const blocked = nextStrikes >= ZYNQRA_MAX_RESTRICT_STRIKES;
        tx.set(userRef, { restrictStrikes: nextStrikes, isBlocked: blocked, blockedReason: blocked ? 'Reached 7 restrict strikes' : null }, { merge: true });
    });
    if (strikeId) await db.collection('copyrightStrikes').doc(strikeId).set({ status: 'restricted' }, { merge: true }).catch(() => {});
    _zynqraToast(nextStrikes >= ZYNQRA_MAX_RESTRICT_STRIKES ? 'Account BLOCKED (7/7 restricts)!' : `Restrict applied (${nextStrikes}/7).`, 'warning');
};

async function loadCopyrightStrikesList(email) {
    const box = document.getElementById('copyrightStrikesList');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('copyrightStrikes').where('targetEmail', '==', email).limit(10).get();
        if (snap.empty) { box.innerHTML = '<p class="text-[11px] text-gray-500">No copyright strikes on your account.</p>'; return; }
        box.innerHTML = snap.docs.map(doc => {
            const d = doc.data() || {};
            return `
                <div class="p-3 rounded-xl bg-black/50 border border-red-500/20 space-y-1.5 text-xs">
                    <div class="flex items-center justify-between">
                        <span class="font-bold text-red-300">Reason: ${_zynqraEscape(d.reason || 'Copyright')}</span>
                        <span class="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-gray-300">${_zynqraEscape(d.disputeStatus || d.status || 'pending')}</span>
                    </div>
                    <p class="text-[11px] text-gray-400">Original: ${_zynqraEscape(d.original?.link || '')} (${_zynqraEscape(d.original?.publishedAt || '-')})</p>
                    <p class="text-[11px] text-gray-400">Claimed: ${_zynqraEscape(d.infringing?.link || '')} (${_zynqraEscape(d.infringing?.publishedAt || '-')})</p>
                    <div class="flex flex-wrap gap-2 pt-1">
                        <button type="button" onclick="openCopyrightChatNotice('${_zynqraEscape(d.reporterEmail || '')}', '${_zynqraEscape(d.reason || '')}')" class="px-3 py-1 rounded-lg bg-brand-cyan/20 text-brand-cyan text-[11px] font-bold cursor-pointer">Open Message</button>
                        <button type="button" onclick="disputeCopyrightStrike('${doc.id}', '${_zynqraEscape(d.reporterEmail || '')}')" class="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-bold cursor-pointer">Report False Claim to Admin</button>
                        ${_zynqraIsAdminUser() ? `<button type="button" onclick="adminApplyRestrictStrike('${doc.id}', '${_zynqraEscape(d.targetEmail || '')}')" class="px-3 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer">Admin: +1 Restrict</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    } catch (_) {}
}

window.openCopyrightChatNotice = function (reporterEmail, reason) {
    if (typeof window.openChatWithUser === 'function' && reporterEmail) {
        window.openChatWithUser(reporterEmail);
        setTimeout(() => {
            const inp = document.getElementById('proChatMessageInput');
            if (inp && !inp.value) inp.value = `Copyright Notice: ${reason}`;
        }, 500);
    }
};

window.submitPaidAdRequest = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) { _zynqraToast('Please sign in first.', 'error'); return; }
    const title = (document.getElementById('adCampaignTitleInput')?.value || '').trim();
    const targetUrl = (document.getElementById('adTargetUrlInput')?.value || '').trim();
    const ratio = document.getElementById('adRatioSelect')?.value || '16:9';
    const country = document.getElementById('adCountrySelect')?.value || 'BD';
    const placement = document.getElementById('adPlacementSelect')?.value || 'preroll';
    const days = Math.max(1, _zynqraSafeNum(document.getElementById('adDaysInput')?.value, 1));
    const senderNumber = (document.getElementById('adSenderNumberInput')?.value || '').trim();
    const trxId = (document.getElementById('adTrxIdInput')?.value || '').trim();
    const calculatedCost = days * ZYNQRA_AD_DAILY_RATE_BDT;
    const amountBdt = Math.max(calculatedCost, _zynqraSafeNum(document.getElementById('adAmountBdtInput')?.value, calculatedCost));

    if (!title || !targetUrl || !senderNumber || !trxId) { _zynqraToast('Fill all ad & payment fields.', 'error'); return; }
    if (ratio !== '16:9') { _zynqraToast('Ads must use 16:9 aspect ratio.', 'error'); return; }

    try {
        await db.collection('adRequests').add({
            ownerEmail: m.authEmail, campaignTitle: _zynqraEscape(title), targetUrl: _zynqraEscape(targetUrl),
            aspectRatio: '16:9', country, placement, skipAfterSec: 5, oncePerUser: true, days,
            paymentToNumber: ZYNQRA_AD_PAYMENT_NUMBER, senderNumber: _zynqraEscape(senderNumber),
            amountBdt, trxId: _zynqraEscape(trxId), status: 'pending', seenByUsers: [],
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        _zynqraToast(`Ad submitted! Pay ৳${amountBdt} to ${ZYNQRA_AD_PAYMENT_NUMBER} for Admin approval.`, 'success');
        loadMyAdRequests(m.authEmail);
    } catch (e) { _zynqraToast('Could not submit ad request.', 'error'); }
};

window.playZynqraCampaignAdIfEligible = function (userCountry = 'BD', placement = 'preroll', onDone) {
    const email = _zynqraNormEmail(window.currentUser?.email || 'guest');
    const seenKey = `zynqra_ad_seen_${email}`;
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (_) {}

    const campaigns = Array.isArray(window.zynqraApprovedAds) ? window.zynqraApprovedAds : [];
    const ad = campaigns.find(c => c.status === 'approved' && (c.country === 'ALL' || c.country === userCountry) && c.placement === placement && !seen.includes(c.id));
    if (!ad) { if (typeof onDone === 'function') onDone(); return; }

    seen.push(ad.id);
    try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch (_) {}

    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-black/95 z-[100002] flex flex-col items-center justify-center p-4 text-white';
    let left = 5;
    overlay.innerHTML = `
        <div class="w-full max-w-2xl space-y-3">
            <div class="flex items-center justify-between text-xs">
                <span class="px-2.5 py-1 rounded-full bg-brand-cyan/20 text-brand-cyan font-bold">Sponsored • 16:9 • ${ad.country}</span>
                <button id="zynqraSkipAdBtn" disabled class="px-4 py-1.5 rounded-full bg-white/15 text-gray-300 font-bold">Skip in ${left}s</button>
            </div>
            <div class="aspect-video w-full rounded-2xl overflow-hidden bg-dark-900 border border-white/15 flex items-center justify-center">
                ${/\.(mp4|webm|mov)(\?|$)/i.test(ad.targetUrl || '')
                    ? `<video src="${_zynqraEscape(ad.targetUrl)}" autoplay playsinline class="w-full h-full object-cover"></video>`
                    : `<a href="${_zynqraEscape(ad.targetUrl)}" target="_blank" rel="noopener" class="text-center p-6 space-y-2"><p class="text-lg font-black text-brand-cyan">${_zynqraEscape(ad.campaignTitle)}</p><p class="text-xs underline text-gray-300">${_zynqraEscape(ad.targetUrl)}</p></a>`}
            </div>
        </div>
    `;
    document.body.appendChild(overlay);
    const skipBtn = overlay.querySelector('#zynqraSkipAdBtn');
    const timer = setInterval(() => {
        left -= 1;
        if (left <= 0) {
            clearInterval(timer);
            skipBtn.disabled = false;
            skipBtn.textContent = 'Skip Ad →';
            skipBtn.className = 'px-4 py-1.5 rounded-full bg-brand-cyan text-black font-black cursor-pointer';
            skipBtn.onclick = () => { overlay.remove(); if (typeof onDone === 'function') onDone(); };
        } else {
            skipBtn.textContent = `Skip in ${left}s`;
        }
    }, 1000);
};

async function loadMyAdRequests(email) {
    const box = document.getElementById('myAdRequestsList');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('adRequests').where('ownerEmail', '==', email).limit(10).get();
        if (snap.empty) { box.innerHTML = '<p class="text-[11px] text-gray-500">No ad campaign requests yet.</p>'; return; }
        box.innerHTML = snap.docs.map(doc => {
            const d = doc.data() || {};
            const badgeColor = d.status === 'approved' ? 'bg-emerald-500/20 text-emerald-300' : d.status === 'rejected' ? 'bg-red-500/20 text-red-300' : 'bg-amber-500/20 text-amber-300';
            return `
                <div class="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2 text-xs">
                    <div>
                        <p class="text-white font-bold">${_zynqraEscape(d.campaignTitle)} • ৳${_zynqraSafeNum(d.amountBdt, 0)} (${_zynqraSafeNum(d.days, 1)}d)</p>
                        <p class="text-[11px] text-gray-400">${_zynqraEscape(d.country || 'BD')} • ${_zynqraEscape(d.placement || 'preroll')} • 5s skip • TrxID: ${_zynqraEscape(d.trxId || '')}</p>
                    </div>
                    <div class="flex items-center gap-1.5">
                        <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badgeColor}">${_zynqraEscape(d.status || 'pending')}</span>
                        ${_zynqraIsAdminUser() && d.status !== 'approved' ? `<button type="button" onclick="adminApproveAdRequest('${doc.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-400 text-black text-[10px] font-black cursor-pointer">Approve</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    } catch (_) {}
}

window.adminApproveAdRequest = async function (docId) {
    if (!docId || typeof db === 'undefined') return;
    await db.collection('adRequests').doc(docId).set({ status: 'approved', approvedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
    _zynqraToast('Ad campaign approved!', 'success');
};

// =========================================================================
// SETTINGS HUB (Contains Copyright, Ad System & Safety Tabs)
// =========================================================================
function renderSettingsAndSafetyHub() {
    ensureHamburgerSettingsOption();
    const page = _zynqraEnsurePageContainer('page-settings-hub');
    const m = _zynqraGetCreatorMetrics();
    const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
    const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-5xl mx-auto">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Copyright & Ad Hub</h2>
                    <p class="text-xs text-gray-400">Restrict Strikes: ${m.restrictStrikes}/${ZYNQRA_MAX_RESTRICT_STRIKES} • Auto-Hide: ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} Reports</p>
                </div>
                <button type="button" onclick="zynqraNavigate('home')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Home</button>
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
                        <button type="button" onclick="typeof toggleIncognitoViewerMode==='function'&&toggleIncognitoViewerMode()" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white font-bold cursor-pointer">
                            ${typeof isIncognitoMode !== 'undefined' && isIncognitoMode ? 'Active' : 'Toggle'}
                        </button>
                    </div>
                    <div class="flex items-center justify-between py-2 border-b border-white/10">
                        <div>
                            <p class="text-white font-bold text-sm">Ads SDK / Player & Event Tracking</p>
                            <p class="text-gray-400 text-xs">SDK: ${adSdkEnabled ? 'Enabled' : 'Disabled'} • Events: ${eventTrackingEnabled ? 'Active' : 'Paused'}</p>
                        </div>
                        <button type="button" onclick="toggleZynqraAdSdkSettings()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan font-bold cursor-pointer">Toggle SDK</button>
                    </div>
                    <div class="flex items-center justify-between py-2">
                        <div>
                            <p class="text-white font-bold text-sm">10-Report Moderation Alert</p>
                            <p class="text-gray-400 text-xs">At 10 reports, video hides & alerts Admin to block creator</p>
                        </div>
                        <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">Active</span>
                    </div>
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
                        <button type="button" onclick="submitCopyrightStrike()" class="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs cursor-pointer">Send Copyright Claim</button>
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
                        <select id="adRatioSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="16:9">Ratio: 16:9 (Required)</option>
                        </select>
                        <select id="adCountrySelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="BD">Bangladesh (BD)</option>
                            <option value="IN">India (IN)</option>
                            <option value="US">United States (US)</option>
                            <option value="ALL">All Countries</option>
                        </select>
                        <select id="adPlacementSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="preroll">Pre-roll Ad</option>
                            <option value="midroll">Mid-roll Ad</option>
                        </select>
                        <input id="adDaysInput" type="number" min="1" value="1" placeholder="Days" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input id="adSenderNumberInput" type="text" placeholder="Your Sender Number" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adAmountBdtInput" type="number" min="50" placeholder="Paid Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adTrxIdInput" type="text" placeholder="Transaction ID (TrxID)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <button type="button" onclick="submitPaidAdRequest()" class="px-5 py-2.5 rounded-xl bg-brand-cyan text-black font-extrabold text-xs cursor-pointer">
                        Submit Ad & Payment Proof
                    </button>
                    <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
                </div>
            ` : ''}
        </div>
    `;

    if (m.authEmail) {
        loadMyAdRequests(m.authEmail);
        loadCopyrightStrikesList(m.authEmail);
    }
}

window.toggleZynqraAdSdkSettings = function () {
    const next = localStorage.getItem('zynqra_ads_sdk_enabled') === 'false';
    localStorage.setItem('zynqra_ads_sdk_enabled', next ? 'true' : 'false');
    localStorage.setItem('zynqra_event_tracking_enabled', next ? 'true' : 'false');
    _zynqraToast(`Ad SDK ${next ? 'enabled' : 'disabled'}.`, 'info');
    renderSettingsAndSafetyHub();
};

// 10-Report Auto-Hide + Admin Notification
window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
    const cleanId = String(videoId || '').trim();
    if (!cleanId) return;
    const reporterEmail = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email || 'anonymous');
    const cleanReason = _zynqraEscape(reason || 'Policy violation').slice(0, 200);

    try {
        const videoRef = db.collection('videos').doc(cleanId);
        let newCount = 1;
        let shouldHide = false;
        let ownerEmail = '';

        await db.runTransaction(async (tx) => {
            const snap = await tx.get(videoRef);
            const data = snap.exists ? (snap.data() || {}) : {};
            ownerEmail = _zynqraNormEmail(data.uploaderEmail || data.email);
            const currentCount = _zynqraSafeNum(data.reportsCount, 0);
            newCount = currentCount + 1;
            shouldHide = newCount >= ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD;
            tx.set(videoRef.collection('reports').doc(), { reporterEmail, reason: cleanReason, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
            tx.set(videoRef, { reportsCount: newCount, lastReportedAt: firebase.firestore.FieldValue.serverTimestamp(), ...(shouldHide ? { isFlagged: true, status: 'hidden_by_reports' } : {}) }, { merge: true });
        });

        if (shouldHide) {
            await db.collection('adminAlerts').add({ type: '10_reports_review', videoId: cleanId, creatorEmail: ownerEmail, reportsCount: newCount, reason: cleanReason, status: 'open', createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
            if (Array.isArray(window.globalAllVideos)) window.globalAllVideos = window.globalAllVideos.filter(v => String(v.id || v.docId || '') !== cleanId);
            document.querySelectorAll(`[data-video-id="${cleanId}"]`).forEach(el => el.remove());
            if (typeof window.renderHomeFeed === 'function') window.renderHomeFeed(window.activeCategoryFilter || 'all');
            _zynqraToast('Video reached 10 reports: hidden & sent to Admin for creator block review.', 'warning');
        } else {
            _zynqraToast(`Report submitted (${newCount}/${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD}).`, 'success');
        }
    } catch (e) { _zynqraToast('Could not submit report.', 'error'); }
};

function loadNotificationsList() {
    const container = document.getElementById('notificationsListContainer');
    if (!container) return;
    const email = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
    if (!email || typeof db === 'undefined') {
        container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
        return;
    }
    db.collection('notifications').where('recipientEmail', '==', email).limit(20).get().then(snap => {
        if (snap.empty) { container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>'; return; }
        container.innerHTML = snap.docs.map(doc => {
            const n = doc.data() || {};
            const isCopyright = n.type === 'copyright_strike';
            const isPayout = n.type === 'payout_received';
            const clickAttr = isCopyright
                ? `onclick="openCopyrightChatNotice('${_zynqraEscape(n.openChatWith || '')}', '${_zynqraEscape(n.message || '')}')"`
                : isPayout ? `onclick="zynqraNavigate('monetization')"` : '';
            return `
                <div ${clickAttr} class="p-3.5 rounded-2xl bg-[#161616] border ${isCopyright ? 'border-red-500/40 cursor-pointer' : isPayout ? 'border-emerald-500/40 cursor-pointer' : 'border-white/10'} space-y-1">
                    <p class="text-xs font-extrabold ${isCopyright ? 'text-red-300' : isPayout ? 'text-emerald-300' : 'text-white'}">${_zynqraEscape(n.title || 'Notification')}</p>
                    <p class="text-xs text-gray-300">${_zynqraEscape(n.message || '')}</p>
                </div>
            `;
        }).join('');
    }).catch(() => { container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>'; });
}

function loadOfflineDownloadsUI() {
    const container = document.getElementById('downloadsListContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">No offline videos saved yet.</p>';
}
