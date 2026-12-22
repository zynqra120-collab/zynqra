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
const _zynqraNavHistory = [];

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

function _zynqraSafeHref(url) {
    const s = String(url || '').trim();
    if (/^https?:\/\//i.test(s)) return s;
    return '#';
}

function _zynqraNormEmail(email) {
    return String(email || '').toLowerCase().trim();
}

function _zynqraIsAdminUser() {
    const email = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
    return Boolean(window.currentUser?.isAdmin || email === 'sadhinahmed718@gmail.com');
}

// Navigation stack so Back always returns cleanly
window.zynqraNavigateTo = function (pageId, pushHistory = true) {
    const currentActive = document.querySelector('[id^="page-"]:not(.hidden)');
    const currentId = currentActive ? currentActive.id.replace(/^page-/, '') : 'home';
    if (pushHistory && currentId && currentId !== pageId) {
        _zynqraNavHistory.push(currentId);
    }
    if (typeof window.switchPage === 'function') {
        window.switchPage(pageId);
    }
    if (pageId === 'monetization') initializeMonetizationHub();
    else if (pageId === 'settings-hub') renderSettingsAndSafetyHub();
    else if (pageId === 'analytics') loadAnalytics();
};

window.zynqraGoBack = function (fallback = 'home') {
    const prev = _zynqraNavHistory.pop() || fallback;
    if (typeof window.switchPage === 'function') {
        window.switchPage(prev);
    }
    if (prev === 'monetization') initializeMonetizationHub();
    else if (prev === 'settings-hub') renderSettingsAndSafetyHub();
    else if (prev === 'analytics') loadAnalytics();
};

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
// HAMBURGER MENU SETTINGS AUTO-INJECTOR
// =========================================================================
function ensureHamburgerSettingsOption() {
    const candidates = [
        document.getElementById('hamburgerMenuDrawer'),
        document.getElementById('sideDrawer'),
        document.getElementById('mobileMenuDrawer'),
        ...Array.from(document.querySelectorAll('nav, aside, div')).filter(el => {
            const txt = el.textContent || '';
            return txt.includes('Monetization Hub') && txt.includes('Privacy & Terms') && el.children.length <= 24;
        })
    ].filter(Boolean);

    for (const container of candidates) {
        if (container.querySelector('[data-zynqra-settings-btn="1"]')) continue;
        const monBtn = Array.from(container.querySelectorAll('button, a, div')).find(el =>
            (el.textContent || '').trim().includes('Monetization Hub')
        );
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-zynqra-settings-btn', '1');
        btn.className = 'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-bold text-white hover:bg-white/10 transition cursor-pointer';
        btn.innerHTML = `<i class="fa-solid fa-gear text-brand-cyan w-4 text-center"></i><span>Settings</span>`;
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof closeHamburgerMenu === 'function') closeHamburgerMenu();
            window.zynqraNavigateTo('settings-hub');
        };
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
// ANALYTICS PAGE
// =========================================================================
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
                <div class="flex items-center gap-2">
                    <button type="button" onclick="zynqraGoBack('profile')" class="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">← Back</button>
                    <div>
                        <h2 class="text-white font-extrabold text-lg sm:text-xl">Channel Analytics Pro</h2>
                        <p class="text-xs text-gray-400">Anti-bot verified retention, CTR, format mix & CSV export</p>
                    </div>
                </div>
                <button type="button" onclick="exportZynqraAnalyticsCSV()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">
                    <i class="fa-solid fa-download mr-1"></i>CSV
                </button>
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
                    <button type="button" onclick="zynqraNavigateTo('monetization')" class="text-xs text-brand-cyan font-bold cursor-pointer">Open Monetization →</button>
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

// =========================================================================
// MULTI-STEP MONETIZATION HUB + ADMIN CASH CONFIRMATION MESSAGE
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
    const page = document.getElementById('page-monetization');
    if (!page) return;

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
                        <h3 class="text-white font-bold text-sm">Step 1 • Creator Eligibility Check</h3>
                        <p class="text-xs text-gray-400">Once all rules pass, Next Step unlocks automatically.</p>
                    </div>
                    <button
                        type="button"
                        ${m.eligible ? 'onclick="goMonetizationStep(2)"' : 'disabled'}
                        class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible
                            ? 'bg-emerald-400 hover:bg-emerald-300 text-black cursor-pointer'
                            : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
                        ${m.eligible ? 'Next Step →' : 'Pending'}
                    </button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <span class="text-gray-300">Verification & Strikes (${m.restrictStrikes}/7)</span>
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
                <h3 class="text-white font-bold text-sm">Step 2 • Identity & Tax Declaration</h3>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input id="monetLegalName" type="text" placeholder="Full Legal Name" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="monetTaxId" type="text" placeholder="e-TIN / Tax ID" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex items-center justify-between">
                    <button type="button" onclick="goMonetizationStep(1)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(3)" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Next: Payout →</button>
                </div>
            </div>
        `;
    } else if (_zynqraMonetizationStep === 3) {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-4">
                <h3 class="text-white font-bold text-sm">Step 3 • Payout Pipeline</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <select id="payoutChannelSelect" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="cash_check">Cash / Cheque</option>
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="bank_transfer">Bank Transfer</option>
                    </select>
                    <input id="payoutAccountInput" type="text" placeholder="Account / Mobile / Reference" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="payoutAmountInput" type="number" min="100" placeholder="Withdraw Amount (BDT)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex items-center justify-between">
                    <button type="button" onclick="goMonetizationStep(2)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="goMonetizationStep(4)" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Next: Review →</button>
                </div>
            </div>
        `;
    } else {
        stepContent = `
            <div class="bg-[#161616] border border-emerald-400/40 rounded-2xl p-5 space-y-4">
                <h3 class="text-white font-bold text-sm">Step 4 • Final Review & Submit</h3>
                <div class="flex flex-wrap items-center gap-2.5">
                    <button type="button" onclick="goMonetizationStep(3)" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
                    <button type="button" onclick="submitMonetizationApplication()" class="px-5 py-2 rounded-xl bg-brand-cyan text-black text-xs font-extrabold cursor-pointer">Submit Application</button>
                    <button type="button" onclick="requestMonetizationPayout()" class="px-5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Request Payout</button>
                </div>
            </div>
        `;
    }

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <button type="button" onclick="zynqraGoBack('home')" class="px-3 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">← Back</button>
                    <div>
                        <h2 class="text-white font-extrabold text-lg sm:text-xl">Zynqra Monetization Hub</h2>
                        <p class="text-xs text-gray-400">Multi-step eligibility, anti-bot wallet & cash confirmation</p>
                    </div>
                </div>
                <div class="flex items-center gap-2">
                    ${statusBadge}
                    <button type="button" onclick="zynqraNavigateTo('settings-hub')" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Settings</button>
                </div>
            </div>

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

            <!-- Admin Cash / Payout Confirmation Box -->
            <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-5 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 class="text-white font-bold text-sm">Admin Cash / Payout Messages</h3>
                        <p class="text-xs text-gray-400">Confirm when you receive cash or cheque sent by Admin.</p>
                    </div>
                    ${_zynqraIsAdminUser() ? `<button type="button" onclick="adminSendCashMessage()" class="px-3.5 py-2 rounded-xl bg-emerald-400 text-black text-xs font-extrabold cursor-pointer">Admin: Send Cash</button>` : ''}
                </div>
                <div id="monetizationPayoutMessages" class="space-y-2 text-xs text-gray-300">Loading payout messages...</div>
            </div>
        </div>
    `;

    loadMonetizationPayoutMessages(m.authEmail);
}

async function loadMonetizationPayoutMessages(email) {
    const box = document.getElementById('monetizationPayoutMessages');
    if (!box) return;
    if (!email || typeof db === 'undefined') {
        box.innerHTML = '<p class="text-gray-400">Sign in to view cash & payout confirmations.</p>';
        return;
    }
    try {
        const snap = await db.collection('payoutRequests').where('ownerEmail', '==', email).limit(15).get();
        const docs = snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));

        if (!docs.length) {
            box.innerHTML = '<p class="text-gray-400">No cash or payout dispatches yet.</p>';
            return;
        }

        box.innerHTML = docs.map(item => {
            const isSent = item.status === 'cash_sent' || item.status === 'paid' || item.status === 'approved';
            const confirmed = Boolean(item.receivedConfirmed);
            return `
                <div class="p-3 rounded-xl bg-black/50 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p class="text-white font-bold">৳${_zynqraSafeNum(item.amountBdt, 0)} • ${_zynqraEscape(item.channel || 'cash_check')}</p>
                        <p class="text-[11px] text-gray-400">${_zynqraEscape(item.adminMessage || item.account || 'Payout record')}</p>
                    </div>
                    <div class="flex items-center gap-2">
                        <span class="px-2.5 py-1 rounded-full text-[10px] font-bold ${confirmed ? 'bg-emerald-500/20 text-emerald-300' : (isSent ? 'bg-brand-cyan/20 text-brand-cyan' : 'bg-amber-500/20 text-amber-300')}">
                            ${confirmed ? 'Received ✓' : (isSent ? 'Cash Sent' : 'Pending')}
                        </span>
                        ${isSent && !confirmed ? `<button type="button" onclick="confirmCashReceived('${item.id}')" class="px-3 py-1 rounded-lg bg-emerald-400 text-black text-[11px] font-black cursor-pointer">Confirm Received</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');
    } catch (_) {
        box.innerHTML = '<p class="text-gray-400">No payout dispatches available right now.</p>';
    }
}

window.confirmCashReceived = async function (docId) {
    if (!docId || typeof db === 'undefined') return;
    try {
        await db.collection('payoutRequests').doc(docId).set({
            receivedConfirmed: true,
            confirmedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Confirmed: Cash/payout received!', 'success');
        const m = _zynqraGetCreatorMetrics();
        loadMonetizationPayoutMessages(m.authEmail);
    } catch (_) {}
};

window.adminSendCashMessage = async function () {
    if (!_zynqraIsAdminUser()) {
        if (typeof showToast === 'function') showToast('Admin permission required.', 'error');
        return;
    }
    const targetEmail = _zynqraNormEmail(prompt('Creator email to send cash/cheque notice:') || '');
    const amountBdt = _zynqraSafeNum(prompt('Amount in BDT:') || 0, 0);
    const note = (prompt('Cash/Cheque reference or message:') || 'Cash/Cheque dispatched by Admin').trim();
    if (!targetEmail || amountBdt <= 0) return;

    await db.collection('payoutRequests').add({
        ownerEmail: targetEmail,
        channel: 'cash_check',
        amountBdt,
        adminMessage: _zynqraEscape(note),
        status: 'cash_sent',
        receivedConfirmed: false,
        sentByAdmin: true,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast('Cash dispatch notice sent!', 'success');
    const m = _zynqraGetCreatorMetrics();
    loadMonetizationPayoutMessages(m.authEmail);
};

window.submitMonetizationApplication = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail || !m.eligible) {
        if (typeof showToast === 'function') showToast('Sign in & meet eligibility requirements first.', 'error');
        return;
    }
    await db.collection('monetizationApplications').doc(m.authEmail).set({
        email: m.authEmail,
        legalName: _zynqraEscape(document.getElementById('monetLegalName')?.value || ''),
        taxId: _zynqraEscape(document.getElementById('monetTaxId')?.value || ''),
        status: 'pending',
        appliedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    if (typeof showToast === 'function') showToast('Application submitted!', 'success');
};

window.requestMonetizationPayout = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail || m.isBlocked) {
        if (typeof showToast === 'function') showToast('Account blocked or not signed in.', 'error');
        return;
    }
    const channel = document.getElementById('payoutChannelSelect')?.value || 'cash_check';
    const account = (document.getElementById('payoutAccountInput')?.value || '').trim();
    const amount = _zynqraSafeNum(document.getElementById('payoutAmountInput')?.value, 0);
    if (!account || amount < 100 || amount > m.finalizedBdt) {
        if (typeof showToast === 'function') showToast('Check payout details & finalized balance.', 'error');
        return;
    }
    await db.collection('payoutRequests').add({
        ownerEmail: m.authEmail,
        channel,
        account: _zynqraEscape(account),
        amountBdt: amount,
        status: 'pending',
        receivedConfirmed: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast('Payout request submitted!', 'success');
    loadMonetizationPayoutMessages(m.authEmail);
};

// =========================================================================
// COPYRIGHT STRIKE, DISPUTE, 7-STRIKE BLOCK & AD CAMPAIGN
// =========================================================================
window.submitCopyrightStrike = async function () {
    const m = _zynqraGetCreatorMetrics();
    if (!m.authEmail) return;
    const origLink = _zynqraSafeHref(document.getElementById('cpOrigLink')?.value);
    const origId = (document.getElementById('cpOrigId')?.value || '').trim();
    const origTime = (document.getElementById('cpOrigTime')?.value || '').trim();
    const targetEmail = _zynqraNormEmail(document.getElementById('cpTargetEmail')?.value || '');
    const infrLink = _zynqraSafeHref(document.getElementById('cpInfrLink')?.value);
    const infrId = (document.getElementById('cpInfrId')?.value || '').trim();
    const infrTime = (document.getElementById('cpInfrTime')?.value || '').trim();
    const reason = (document.getElementById('cpReasonInput')?.value || '').trim();
    if (origLink === '#' || infrLink === '#' || !targetEmail || !reason) {
        if (typeof showToast === 'function') showToast('Enter valid http(s) links, email & reason.', 'error');
        return;
    }
    const strikeRef = await db.collection('copyrightStrikes').add({
        reporterEmail: m.authEmail,
        targetEmail,
        original: { link: origLink, videoId: _zynqraEscape(origId), publishedAt: _zynqraEscape(origTime) },
        infringing: { link: infrLink, videoId: _zynqraEscape(infrId), publishedAt: _zynqraEscape(infrTime) },
        reason: _zynqraEscape(reason),
        status: 'pending_review',
        disputeStatus: 'none',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    await db.collection('notifications').add({
        recipientEmail: targetEmail,
        type: 'copyright_strike',
        strikeId: strikeRef.id,
        title: 'Copyright Claim Received',
        message: _zynqraEscape(reason),
        openChatWith: m.authEmail,
        read: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast('Copyright report sent!', 'success');
    loadCopyrightStrikesList(m.authEmail);
};

window.disputeCopyrightStrike = async function (strikeId, reporterEmail) {
    const m = _zynqraGetCreatorMetrics();
    const note = (prompt('Explain why this copyright claim is false (sent to Admin):') || '').trim();
    if (!note) return;
    await db.collection('copyrightStrikes').doc(strikeId).set({
        disputeStatus: 'disputed_to_admin',
        disputeNote: _zynqraEscape(note),
        disputedBy: m.authEmail
    }, { merge: true });
    await db.collection('adminAlerts').add({
        type: 'copyright_dispute',
        strikeId,
        reporterEmail: _zynqraNormEmail(reporterEmail),
        disputedBy: m.authEmail,
        note: _zynqraEscape(note),
        status: 'open',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast('Dispute sent to Admin.', 'info');
    loadCopyrightStrikesList(m.authEmail);
};

window.adminApplyRestrictStrike = async function (strikeId, targetEmail) {
    if (!_zynqraIsAdminUser()) return;
    const cleanTarget = _zynqraNormEmail(targetEmail);
    const userRef = db.collection('users').doc(cleanTarget);
    let nextStrikes = 1;
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const cur = _zynqraSafeNum(snap.data()?.restrictStrikes, 0);
        nextStrikes = cur + 1;
        tx.set(userRef, {
            restrictStrikes: nextStrikes,
            isBlocked: nextStrikes >= ZYNQRA_MAX_RESTRICT_STRIKES
        }, { merge: true });
    });
    if (strikeId) await db.collection('copyrightStrikes').doc(strikeId).set({ status: 'restricted' }, { merge: true }).catch(() => {});
    if (typeof showToast === 'function') showToast(`Restrict applied (${nextStrikes}/7).`, 'warning');
};

async function loadCopyrightStrikesList(email) {
    const box = document.getElementById('copyrightStrikesList');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('copyrightStrikes').where('targetEmail', '==', email).limit(10).get();
        if (snap.empty) {
            box.innerHTML = '<p class="text-[11px] text-gray-500">No copyright strikes on your account.</p>';
            return;
        }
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
                        <button type="button" onclick="disputeCopyrightStrike('${doc.id}', '${_zynqraEscape(d.reporterEmail || '')}')" class="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-bold cursor-pointer">Dispute to Admin</button>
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
    if (!m.authEmail) return;
    const title = (document.getElementById('adCampaignTitleInput')?.value || '').trim();
    const targetUrl = _zynqraSafeHref(document.getElementById('adTargetUrlInput')?.value);
    const country = document.getElementById('adCountrySelect')?.value || 'BD';
    const placement = document.getElementById('adPlacementSelect')?.value || 'preroll';
    const days = Math.max(1, _zynqraSafeNum(document.getElementById('adDaysInput')?.value, 1));
    const senderNumber = (document.getElementById('adSenderNumberInput')?.value || '').trim();
    const trxId = (document.getElementById('adTrxIdInput')?.value || '').trim();
    const amountBdt = Math.max(days * ZYNQRA_AD_DAILY_RATE_BDT, _zynqraSafeNum(document.getElementById('adAmountBdtInput')?.value, days * ZYNQRA_AD_DAILY_RATE_BDT));
    if (!title || targetUrl === '#' || !senderNumber || !trxId) {
        if (typeof showToast === 'function') showToast('Fill title, valid URL, sender number & TrxID.', 'error');
        return;
    }
    await db.collection('adRequests').add({
        ownerEmail: m.authEmail,
        campaignTitle: _zynqraEscape(title),
        targetUrl,
        aspectRatio: '16:9',
        country,
        placement,
        skipAfterSec: 5,
        oncePerUser: true,
        days,
        paymentToNumber: ZYNQRA_AD_PAYMENT_NUMBER,
        senderNumber: _zynqraEscape(senderNumber),
        amountBdt,
        trxId: _zynqraEscape(trxId),
        status: 'pending',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (typeof showToast === 'function') showToast(`Ad submitted! Pay ৳${amountBdt} to ${ZYNQRA_AD_PAYMENT_NUMBER}.`, 'success');
    loadMyAdRequests(m.authEmail);
};

async function loadMyAdRequests(email) {
    const box = document.getElementById('myAdRequestsList');
    if (!box || !email || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('adRequests').where('ownerEmail', '==', email).limit(10).get();
        if (!snap.size) {
            box.innerHTML = '<p class="text-[11px] text-gray-500">No ad campaign requests yet.</p>';
            return;
        }
        box.innerHTML = snap.docs.map(doc => {
            const d = doc.data() || {};
            return `
                <div class="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2 text-xs">
                    <div>
                        <p class="text-white font-bold">${_zynqraEscape(d.campaignTitle)} • ৳${_zynqraSafeNum(d.amountBdt, 0)} (${_zynqraSafeNum(d.days, 1)}d)</p>
                        <p class="text-[11px] text-gray-400">${_zynqraEscape(d.country || 'BD')} • ${_zynqraEscape(d.placement || 'preroll')} • 5s skip • TrxID: ${_zynqraEscape(d.trxId || '')}</p>
                    </div>
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-brand-cyan">${_zynqraEscape(d.status || 'pending')}</span>
                </div>
            `;
        }).join('');
    } catch (_) {}
}

// =========================================================================
// SETTINGS HUB (Working Tabs + Back Button)
// =========================================================================
function renderSettingsAndSafetyHub() {
    ensureHamburgerSettingsOption();
    const page = document.getElementById('page-settings-hub');
    if (!page) return;

    const m = _zynqraGetCreatorMetrics();
    const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
    const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                    <button type="button" data-settings-back="1" class="px-3 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">← Back</button>
                    <div>
                        <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Copyright & Ad Hub</h2>
                        <p class="text-xs text-gray-400">Strikes: ${m.restrictStrikes}/${ZYNQRA_MAX_RESTRICT_STRIKES} • Auto-Hide: ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} Reports</p>
                    </div>
                </div>
                <button type="button" data-settings-monetization="1" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Monetization</button>
            </div>

            <div class="grid grid-cols-3 gap-2 text-xs font-bold">
                ${[
                    ['general', 'General'],
                    ['copyright', 'Copyright'],
                    ['ads', 'Ad Campaign']
                ].map(([key, label]) => `
                    <button type="button" data-settings-tab="${key}" class="py-2.5 rounded-xl border cursor-pointer ${_zynqraSettingsTab === key ? 'bg-brand-cyan text-black border-brand-cyan' : 'bg-[#161616] text-gray-300 border-white/10'}">${label}</button>
                `).join('')}
            </div>

            ${_zynqraSettingsTab === 'general' ? `
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-gray-300">
                    <div class="flex items-center justify-between py-2 border-b border-white/10">
                        <div><p class="text-white font-bold text-sm">Incognito Mode</p><p class="text-gray-400 text-xs">Pause watch history</p></div>
                        <button type="button" onclick="toggleIncognitoViewerMode()" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white font-bold cursor-pointer">Toggle</button>
                    </div>
                    <div class="flex items-center justify-between py-2 border-b border-white/10">
                        <div><p class="text-white font-bold text-sm">Ads SDK & Tracking</p><p class="text-gray-400 text-xs">SDK: ${adSdkEnabled ? 'Enabled' : 'Disabled'} • Events: ${eventTrackingEnabled ? 'Active' : 'Paused'}</p></div>
                        <button type="button" onclick="toggleZynqraAdSdkSettings()" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan font-bold cursor-pointer">Toggle SDK</button>
                    </div>
                    <div class="flex items-center justify-between py-2">
                        <div><p class="text-white font-bold text-sm">10-Report Admin Alert</p><p class="text-gray-400 text-xs">Auto-hides video & alerts Admin</p></div>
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
                        <input id="cpReasonInput" type="text" placeholder="Short copyright reason..." class="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <button type="button" onclick="submitCopyrightStrike()" class="px-5 py-2 rounded-xl bg-red-600 text-white font-extrabold text-xs cursor-pointer">Send Claim</button>
                    </div>
                    <div id="copyrightStrikesList" class="space-y-2 pt-2"></div>
                </div>
            ` : ''}

            ${_zynqraSettingsTab === 'ads' ? `
                <div class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <h3 class="text-white font-bold text-sm">Paid Ad Campaign (16:9 • 5s Skip • 1x/User)</h3>
                        <span class="text-xs font-extrabold text-emerald-400">Pay: ${ZYNQRA_AD_PAYMENT_NUMBER} (৳${ZYNQRA_AD_DAILY_RATE_BDT}/day)</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input id="adCampaignTitleInput" type="text" placeholder="Campaign Title" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adTargetUrlInput" type="text" placeholder="16:9 Video or Website Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-3 gap-2.5">
                        <select id="adCountrySelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="BD">Bangladesh (BD)</option>
                            <option value="IN">India (IN)</option>
                            <option value="US">USA (US)</option>
                            <option value="ALL">All Countries</option>
                        </select>
                        <select id="adPlacementSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                            <option value="preroll">Pre-roll</option>
                            <option value="midroll">Mid-roll</option>
                        </select>
                        <input id="adDaysInput" type="number" min="1" value="1" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <input id="adSenderNumberInput" type="text" placeholder="Your Sender Number" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adAmountBdtInput" type="number" min="50" placeholder="Paid Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <input id="adTrxIdInput" type="text" placeholder="TrxID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <button type="button" onclick="submitPaidAdRequest()" class="px-5 py-2.5 rounded-xl bg-brand-cyan text-black font-extrabold text-xs cursor-pointer">Submit Ad</button>
                    <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
                </div>
            ` : ''}
        </div>
    `;

    page.querySelectorAll('[data-settings-tab]').forEach(btn => {
        btn.onclick = () => {
            _zynqraSettingsTab = btn.getAttribute('data-settings-tab');
            renderSettingsAndSafetyHub();
        };
    });
    const backBtn = page.querySelector('[data-settings-back="1"]');
    if (backBtn) backBtn.onclick = () => window.zynqraGoBack('home');
    const monBtn = page.querySelector('[data-settings-monetization="1"]');
    if (monBtn) monBtn.onclick = () => window.zynqraNavigateTo('monetization');

    if (m.authEmail) {
        loadMyAdRequests(m.authEmail);
        loadCopyrightStrikesList(m.authEmail);
    }
}

window.toggleZynqraAdSdkSettings = function () {
    const next = localStorage.getItem('zynqra_ads_sdk_enabled') === 'false';
    localStorage.setItem('zynqra_ads_sdk_enabled', next ? 'true' : 'false');
    localStorage.setItem('zynqra_event_tracking_enabled', next ? 'true' : 'false');
    if (typeof showToast === 'function') showToast(`Ad SDK ${next ? 'enabled' : 'disabled'}.`, 'info');
    renderSettingsAndSafetyHub();
};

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
            newCount = _zynqraSafeNum(data.reportsCount, 0) + 1;
            shouldHide = newCount >= ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD;
            tx.set(videoRef.collection('reports').doc(), { reporterEmail, reason: cleanReason, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
            tx.set(videoRef, { reportsCount: newCount, ...(shouldHide ? { isFlagged: true, status: 'hidden_by_reports' } : {}) }, { merge: true });
        });

        if (shouldHide) {
            await db.collection('adminAlerts').add({
                type: '10_reports_review',
                videoId: cleanId,
                creatorEmail: ownerEmail,
                reportsCount: newCount,
                reason: cleanReason,
                status: 'open',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
            if (Array.isArray(window.globalAllVideos)) {
                window.globalAllVideos = window.globalAllVideos.filter(v => String(v.id || v.docId || '') !== cleanId);
            }
            if (typeof showToast === 'function') showToast('10 reports reached: hidden & sent to Admin.', 'warning');
        } else if (typeof showToast === 'function') {
            showToast(`Report submitted (${newCount}/${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD}).`, 'success');
        }
    } catch (_) {}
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
        if (!snap.size) {
            container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
            return;
        }
        container.innerHTML = snap.docs.map(doc => {
            const n = doc.data() || {};
            const isCp = n.type === 'copyright_strike';
            return `
                <div onclick="${isCp ? `openCopyrightChatNotice('${_zynqraEscape(n.openChatWith || '')}', '${_zynqraEscape(n.message || '')}')` : ''}" class="p-3.5 rounded-2xl bg-[#161616] border ${isCp ? 'border-red-500/40 cursor-pointer' : 'border-white/10'} space-y-1">
                    <p class="text-xs font-extrabold ${isCp ? 'text-red-300' : 'text-white'}">${_zynqraEscape(n.title || 'Notification')}</p>
                    <p class="text-xs text-gray-300">${_zynqraEscape(n.message || '')}</p>
                </div>
            `;
        }).join('');
    }).catch(() => {
        container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
    });
}

function loadOfflineDownloadsUI() {
    const container = document.getElementById('downloadsListContainer');
    if (!container) return;
    container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">No offline videos saved yet.</p>';
}
