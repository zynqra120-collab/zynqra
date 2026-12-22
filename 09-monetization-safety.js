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
const ZYNQRA_MAX_STRIKES_BAN = 7;
const ZYNQRA_AD_PAYMENT_NUMBER = '01902546598';
const ZYNQRA_AD_DAILY_RATE_BDT = 250;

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

function _zynqraDeviceFingerprint() {
    try {
        const key = 'zynqra_device_fp_v1';
        let fp = localStorage.getItem(key);
        if (!fp) {
            const raw = [navigator.userAgent, screen.width, screen.height, navigator.language, Math.random().toString(36).slice(2)].join('|');
            fp = btoa(unescape(encodeURIComponent(raw))).slice(0, 32);
            localStorage.setItem(key, fp);
        }
        return fp;
    } catch (_) {
        return 'fp_default';
    }
}

// Anti-bot / anti-cheat guard for views, followers & watch time
window._zynqraIsLegitMetricSignal = function (actionType, targetId) {
    try {
        const fp = _zynqraDeviceFingerprint();
        const k = `zynqra_anti_cheat_${actionType}_${String(targetId || 'global')}`;
        const now = Date.now();
        const prev = JSON.parse(localStorage.getItem(k) || '[]').filter(t => now - t < 60000);
        const limit = actionType === 'view' ? 4 : 6;
        if (prev.length >= limit) return false;
        prev.push(now);
        localStorage.setItem(k, JSON.stringify(prev));
        return Boolean(fp);
    } catch (_) {
        return true;
    }
};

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
        const durSec = Math.min(_zynqraSafeNum(v.durationSec, 120), 600);
        const views = _zynqraSafeNum(v.views, 0);
        return acc + ((views * durSec) / 3600);
    }, 0);
    const watchHours = Math.min(estimatedWatchHours * 1.25 + 0.0001, Math.max(_zynqraSafeNum(window.currentUser?.watchHours, 0), estimatedWatchHours));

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

// Inject "Settings" option into Hamburger Menu if missing
function ensureZynqraHamburgerSettingsOption() {
    const candidates = Array.from(document.querySelectorAll('aside, nav, [id*="drawer"], [id*="sidebar"], [id*="menu"]'));
    candidates.forEach(container => {
        if (container.dataset.zynqraSettingsInjected === 'true') return;
        const privacyBtn = Array.from(container.querySelectorAll('button, a, div')).find(el =>
            /privacy\s*&\s*terms/i.test((el.textContent || '').trim())
        );
        if (!privacyBtn || !privacyBtn.parentElement) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.zynqraSettingsBtn = 'true';
        btn.className = privacyBtn.className || 'w-full flex items-center gap-3 px-4 py-3 text-left text-sm font-bold text-white hover:bg-white/10 rounded-xl cursor-pointer';
        btn.innerHTML = `<i class="fa-solid fa-gear text-brand-cyan"></i><span>Settings & Safety</span>`;
        btn.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.switchPage === 'function') window.switchPage('settings-hub');
            if (typeof window.renderSettingsAndSafetyHub === 'function') window.renderSettingsAndSafetyHub();
        };
        privacyBtn.parentElement.insertBefore(btn, privacyBtn);
        container.dataset.zynqraSettingsInjected = 'true';
    });
}

function loadAnalytics() {
    ensureZynqraHamburgerSettingsOption();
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
                    <p class="text-xs text-gray-400">Anti-bot guarded retention, CTR, format mix, revenue projection & CSV export</p>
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

// Next-step page when eligibility criteria are met
window.openMonetizationNextStepPage = function () {
    const m = _zynqraGetCreatorMetrics();
    let page = document.getElementById('page-monetization-next');
    if (!page) {
        page = document.createElement('div');
        page.id = 'page-monetization-next';
        page.className = 'fixed inset-0 bg-[#0b0f19] z-[99980] overflow-y-auto text-white';
        document.body.appendChild(page);
    }
    page.classList.remove('hidden');
    page.innerHTML = `
        <div class="p-4 sm:p-6 max-w-2xl mx-auto space-y-5 pb-24">
            <div class="flex items-center justify-between border-b border-white/10 pb-3">
                <div>
                    <span class="text-[11px] font-black uppercase text-emerald-400">Eligibility Verified • Next Step</span>
                    <h2 class="text-xl font-black text-white">Creator Onboarding & Revenue Activation</h2>
                </div>
                <button type="button" onclick="document.getElementById('page-monetization-next')?.classList.add('hidden')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-xs font-bold cursor-pointer">Close</button>
            </div>
            <div class="bg-[#161616] border border-emerald-400/30 rounded-2xl p-4 space-y-3 text-xs">
                <p class="text-gray-300">Account: <strong class="text-white">${_zynqraEscape(m.authEmail || 'Guest')}</strong> • Finalized Balance: <strong class="text-emerald-400">৳${m.finalizedBdt.toFixed(2)}</strong></p>
                <input id="monetLegalNameInput" type="text" placeholder="Legal Full Name (NID / Passport)" class="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-white">
                <input id="monetTaxIdInput" type="text" placeholder="TIN / Tax ID (Optional)" class="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-white">
                <select id="monetAdSlotMode" class="w-full px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-white">
                    <option value="pre_mid_roll">Pre-Roll + Mid-Roll (5s Skip)</option>
                    <option value="pre_roll_only">Pre-Roll Only (5s Skip)</option>
                    <option value="mid_roll_only">Mid-Roll Only (5s Skip)</option>
                </select>
                <button type="button" onclick="submitMonetizationApplication()" class="w-full py-3 rounded-xl bg-emerald-400 text-black font-black cursor-pointer">
                    Activate Monetization & Submit Application
                </button>
            </div>
        </div>
    `;
};

function initializeMonetizationHub() {
    ensureZynqraHamburgerSettingsOption();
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
                    <p class="text-xs text-gray-400">Eligibility Rules, Next-Step Onboarding, Wallet & Payout Pipeline</p>
                </div>
                <div class="flex items-center gap-2">
                    ${statusBadge}
                    <button type="button" onclick="switchPage('settings-hub')" class="px-3.5 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-xs font-bold cursor-pointer">Settings & Ads</button>
                    <button type="button" onclick="switchPage('profile')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Back</button>
                </div>
            </div>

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

            <div class="bg-[#161616] border border-white/10 rounded-2xl p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-white font-bold text-sm">Phase 2 • Creator Eligibility Rules</h3>
                    <div class="flex items-center gap-2">
                        <button
                            id="applyMonetizationBtn"
                            type="button"
                            ${m.eligible ? 'onclick="submitMonetizationApplication()"' : 'disabled'}
                            class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible
                                ? 'bg-emerald-400 hover:bg-emerald-300 text-black cursor-pointer'
                                : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
                            ${m.eligible ? 'Apply for Monetization' : 'Requirements Pending'}
                        </button>
                        <button
                            type="button"
                            ${m.eligible ? 'onclick="openMonetizationNextStepPage()"' : 'disabled'}
                            class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible
                                ? 'bg-brand-cyan text-black cursor-pointer'
                                : 'bg-white/5 text-gray-500 cursor-not-allowed'}">
                            Next Step Page →
                        </button>
                    </div>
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
            legalName: _zynqraEscape(document.getElementById('monetLegalNameInput')?.value || ''),
            taxId: _zynqraEscape(document.getElementById('monetTaxIdInput')?.value || ''),
            adSlotMode: document.getElementById('monetAdSlotMode')?.value || 'pre_mid_roll',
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
    const videoUrl = (document.getElementById('adVideoUrlInput')?.value || '').trim();
    const websiteUrl = (document.getElementById('adWebsiteUrlInput')?.value || '').trim();
    const ratio = document.getElementById('adAspectRatioSelect')?.value || '16:9';
    const placement = document.getElementById('adPlacementSelect')?.value || 'pre_roll';
    const targetCountry = document.getElementById('adCountrySelect')?.value || 'Bangladesh';
    const days = Math.max(1, Number(document.getElementById('adDurationDaysInput')?.value || 1));
    const senderNumber = (document.getElementById('adSenderNumberInput')?.value || '').trim();
    const computedAmount = days * ZYNQRA_AD_DAILY_RATE_BDT;
    const amountBdt = Number(document.getElementById('adAmountBdtInput')?.value || computedAmount);
    const trxId = (document.getElementById('adTrxIdInput')?.value || '').trim();

    if (ratio !== '16:9') {
        if (typeof showToast === 'function') showToast('Ad video must be 16:9 aspect ratio.', 'error');
        return;
    }
    if (!title || (!videoUrl && !websiteUrl) || !senderNumber || amountBdt <= 0) {
        if (typeof showToast === 'function') showToast('Fill campaign title, video/website link, sender number & amount.', 'error');
        return;
    }

    try {
        await db.collection('adRequests').add({
            ownerEmail: m.authEmail,
            campaignTitle: _zynqraEscape(title),
            videoUrl: _zynqraEscape(videoUrl),
            websiteUrl: _zynqraEscape(websiteUrl),
            aspectRatio: ratio,
            placement,
            targetCountry,
            durationDays: days,
            skipAfterSec: 5,
            oncePerUser: true,
            paymentToNumber: ZYNQRA_AD_PAYMENT_NUMBER,
            senderNumber: _zynqraEscape(senderNumber),
            amountBdt,
            trxId: _zynqraEscape(trxId),
            status: 'pending',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast(`Ad submitted! Pay ৳${amountBdt} to ${ZYNQRA_AD_PAYMENT_NUMBER} for Admin approval.`, 'success');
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
                        <p class="text-[11px] text-gray-400">${_zynqraEscape(d.placement || 'pre_roll')} • ${_zynqraEscape(d.targetCountry || 'Global')} • ${d.durationDays || 1}d • 5s skip</p>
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
        oncePerUser: true,
        skipAfterSec: 5,
        approvedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    if (typeof showToast === 'function') showToast('Ad campaign approved (1x per user, 5s skip)!', 'success');
};

// Skippable 5-second Pre-Roll / Mid-Roll Ad Player (shown once per user)
window.playZynqraSkippableAd = function (ad, onDone) {
    const finish = () => { if (typeof onDone === 'function') onDone(); };
    if (!ad || localStorage.getItem('zynqra_ads_sdk_enabled') === 'false') return finish();
    const seenKey = `zynqra_ad_seen_${String(ad.id || ad.campaignTitle || '')}`;
    if (ad.oncePerUser !== false && localStorage.getItem(seenKey) === '1') return finish();
    localStorage.setItem(seenKey, '1');

    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-black/95 z-[99999] flex flex-col items-center justify-center p-4 text-white';
    overlay.innerHTML = `
        <div class="w-full max-w-2xl space-y-3">
            <div class="flex items-center justify-between text-xs">
                <span class="px-2.5 py-1 rounded-full bg-brand-cyan/20 text-brand-cyan font-bold">Sponsored • ${_zynqraEscape(ad.placement || 'Pre-Roll')} (16:9)</span>
                <button type="button" id="zynqraSkipAdBtn" disabled class="px-4 py-1.5 rounded-full bg-white/15 text-gray-300 font-black">Skip in 5s</button>
            </div>
            <div class="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-white/15 flex items-center justify-center">
                ${ad.videoUrl ? `<video src="${_zynqraEscape(ad.videoUrl)}" autoplay playsinline class="w-full h-full object-cover"></video>` : `<p class="text-sm font-bold text-brand-cyan">${_zynqraEscape(ad.campaignTitle || 'Sponsored Ad')}</p>`}
            </div>
            ${ad.websiteUrl ? `<a href="${_zynqraEscape(ad.websiteUrl)}" target="_blank" rel="noopener" class="inline-block text-xs text-emerald-400 underline">Visit Advertiser Link →</a>` : ''}
        </div>
    `;
    document.body.appendChild(overlay);
    let left = 5;
    const skipBtn = overlay.querySelector('#zynqraSkipAdBtn');
    const timer = setInterval(() => {
        left -= 1;
        if (left <= 0) {
            clearInterval(timer);
            skipBtn.disabled = false;
            skipBtn.className = 'px-4 py-1.5 rounded-full bg-brand-cyan text-black font-black cursor-pointer';
            skipBtn.textContent = 'Skip Ad →';
            skipBtn.onclick = () => { overlay.remove(); finish(); };
        } else {
            skipBtn.textContent = `Skip in ${left}s`;
        }
    }, 1000);
};

// Copyright Claim + Notification + Message Thread Bridge + 7-Strike Admin Escalation
window.submitCopyrightClaim = async function () {
    const m = _zynqraGetCreatorMetrics();
    const myUrl = (document.getElementById('cpMyVideoUrl')?.value || '').trim();
    const myUid = (document.getElementById('cpMyVideoUid')?.value || '').trim();
    const myTime = (document.getElementById('cpMyVideoTime')?.value || '').trim();
    const targetEmail = (document.getElementById('cpTargetEmail')?.value || '').trim().toLowerCase();
    const targetUrl = (document.getElementById('cpTargetVideoUrl')?.value || '').trim();
    const targetUid = (document.getElementById('cpTargetVideoUid')?.value || '').trim();
    const targetTime = (document.getElementById('cpTargetVideoTime')?.value || '').trim();
    const reasonNote = (document.getElementById('cpShortReason')?.value || '').trim().slice(0, 160);

    if (!targetEmail || !targetUid || !myUid) {
        if (typeof showToast === 'function') showToast('Enter both your Video UID, target Email & target Video UID.', 'error');
        return;
    }

    const claimPayload = {
        claimantEmail: m.authEmail || 'anonymous',
        myVideoUrl: _zynqraEscape(myUrl),
        myVideoUid: _zynqraEscape(myUid),
        myUploadedAt: _zynqraEscape(myTime),
        targetEmail,
        targetVideoUrl: _zynqraEscape(targetUrl),
        targetVideoUid: _zynqraEscape(targetUid),
        targetUploadedAt: _zynqraEscape(targetTime),
        reasonNote: _zynqraEscape(reasonNote),
        status: 'pending_review',
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    try {
        const ref = await db.collection('copyrightClaims').add(claimPayload);
        await db.collection('copyrightNotifications').add({
            recipientEmail: targetEmail,
            claimId: ref.id,
            senderEmail: m.authEmail || 'system',
            shortMessage: reasonNote || `Copyright claim on UID ${targetUid}`,
            myVideoUid: myUid,
            targetVideoUid: targetUid,
            openMessageThread: true,
            read: false,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast('Copyright claim sent & user notified.', 'success');
        loadMyCopyrightNotifications();
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not submit copyright claim.', 'error');
    }
};

window.disputeCopyrightToAdmin = async function (claimId, targetEmail) {
    const m = _zynqraGetCreatorMetrics();
    try {
        await db.collection('adminEscalations').add({
            type: 'copyright_false_claim_dispute',
            claimId,
            disputedBy: m.authEmail || 'user',
            targetEmail,
            strikeRule: 'Admin reviews and issues strike; 7 strikes = account blocked',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        if (typeof showToast === 'function') showToast('Dispute sent to Admin for strike review.', 'info');
    } catch (_) {}
};

window.adminIssueCopyrightStrike = async function (targetEmail) {
    const email = String(targetEmail || '').toLowerCase().trim();
    if (!email || typeof db === 'undefined') return;
    const userRef = db.collection('users').doc(email);
    await db.runTransaction(async (tx) => {
        const snap = await tx.get(userRef);
        const strikes = _zynqraSafeNum(snap.data()?.copyrightStrikes, 0) + 1;
        const blocked = strikes >= ZYNQRA_MAX_STRIKES_BAN;
        tx.set(userRef, {
            copyrightStrikes: strikes,
            accountBlocked: blocked,
            status: blocked ? 'blocked_7_strikes' : 'restricted'
        }, { merge: true });
    });
    if (typeof showToast === 'function') showToast(`Strike issued to ${email} (7 strikes = blocked).`, 'warning');
};

window.openCopyrightNotificationMessage = function (senderEmail, shortReason) {
    if (typeof window.openChatWithUser === 'function' && senderEmail) {
        window.openChatWithUser(senderEmail);
    } else if (typeof window.switchPage === 'function') {
        window.switchPage('messenger');
    }
    if (typeof showToast === 'function') showToast(`Copyright note: ${shortReason || 'Check message thread'}`, 'info');
};

async function loadMyCopyrightNotifications() {
    const box = document.getElementById('copyrightNotificationsBox');
    const m = _zynqraGetCreatorMetrics();
    if (!box || !m.authEmail || typeof db === 'undefined') return;
    try {
        const snap = await db.collection('copyrightNotifications').where('recipientEmail', '==', m.authEmail).limit(10).get();
        if (snap.empty) {
            box.innerHTML = '<p class="text-[11px] text-gray-500">No copyright notices.</p>';
            return;
        }
        box.innerHTML = snap.docs.map(d => {
            const n = d.data() || {};
            return `
                <div class="p-3 rounded-xl bg-black/50 border border-amber-400/30 flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                        <p class="text-amber-300 font-bold truncate">Notice: ${_zynqraEscape(n.shortMessage || 'Copyright report')}</p>
                        <p class="text-[11px] text-gray-400">Your UID: ${_zynqraEscape(n.targetVideoUid || '-')} • Claimer UID: ${_zynqraEscape(n.myVideoUid || '-')}</p>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="openCopyrightNotificationMessage('${_zynqraEscape(n.senderEmail)}','${_zynqraEscape(n.shortMessage)}')" class="px-2.5 py-1 rounded-lg bg-brand-cyan text-black font-bold cursor-pointer">Message</button>
                        <button type="button" onclick="disputeCopyrightToAdmin('${_zynqraEscape(n.claimId)}','${_zynqraEscape(n.recipientEmail)}')" class="px-2.5 py-1 rounded-lg bg-white/10 text-white font-bold cursor-pointer">Dispute</button>
                    </div>
                </div>
            `;
        }).join('');
    } catch (_) {}
}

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
        showToast('Zynqra Policy: Original 16:9 ads, 7-strike copyright shield & verified payouts.', 'info');
    }
};

function renderSettingsAndSafetyHub() {
    ensureZynqraHamburgerSettingsOption();
    const page = document.getElementById('page-settings-hub');
    if (!page) return;

    const m = _zynqraGetCreatorMetrics();
    const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
    const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

    page.innerHTML = `
        <div class="p-4 sm:p-6 space-y-5 pb-24">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Ad SDK & Safety Hub</h2>
                    <p class="text-xs text-gray-400">Copyright Center, 16:9 Paid Ads (5s Skip), Country Targeting & 10-Report Admin Escalation</p>
                </div>
                <button type="button" onclick="switchPage('home')" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white text-xs font-bold cursor-pointer">Home</button>
            </div>

            <div class="flex flex-wrap gap-2">
                <button type="button" onclick="document.getElementById('settingsGeneralSection')?.scrollIntoView({behavior:'smooth'})" class="px-3 py-1.5 rounded-full bg-white/10 text-xs font-bold text-white cursor-pointer">General</button>
                <button type="button" onclick="document.getElementById('settingsCopyrightSection')?.scrollIntoView({behavior:'smooth'})" class="px-3 py-1.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold cursor-pointer">Copyright</button>
                <button type="button" onclick="document.getElementById('settingsAdsSection')?.scrollIntoView({behavior:'smooth'})" class="px-3 py-1.5 rounded-full bg-brand-cyan/20 text-brand-cyan text-xs font-bold cursor-pointer">Ad System</button>
            </div>

            <div id="settingsGeneralSection" class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-gray-300">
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
                        <p class="text-white font-bold text-sm">Auto-Hide + Admin Escalation</p>
                        <p class="text-gray-400 text-xs">At ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} reports: video hidden & Admin notified to block • 7 Copyright Strikes = Ban</p>
                    </div>
                    <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">Shield Active</span>
                </div>
            </div>

            <!-- Copyright Report & Dispute Page Section -->
            <div id="settingsCopyrightSection" class="bg-[#161616] border border-amber-400/30 rounded-2xl p-5 space-y-3">
                <h3 class="text-white font-bold text-sm">Copyright Report & Strike Center (7 Strikes = Account Block)</h3>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input id="cpMyVideoUrl" type="text" placeholder="Your Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="cpMyVideoUid" type="text" placeholder="Your Video UID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="cpMyVideoTime" type="text" placeholder="Your Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input id="cpTargetEmail" type="email" placeholder="Creator Email" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="cpTargetVideoUrl" type="text" placeholder="Reported Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="cpTargetVideoUid" type="text" placeholder="Reported Video UID" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="cpTargetVideoTime" type="text" placeholder="Reported Upload Time" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="flex flex-wrap gap-2">
                    <input id="cpShortReason" type="text" maxlength="160" placeholder="Short message (why copyright?)" class="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <button type="button" onclick="submitCopyrightClaim()" class="px-5 py-2 rounded-xl bg-amber-400 text-black font-extrabold text-xs cursor-pointer">Send Copyright Notice</button>
                </div>
                <div id="copyrightNotificationsBox" class="space-y-2 pt-2"></div>
            </div>

            <!-- Paid Ad System Page Section -->
            <div id="settingsAdsSection" class="bg-[#161616] border border-brand-cyan/30 rounded-2xl p-5 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h3 class="text-white font-bold text-sm">Ad System • 16:9 Paid Campaign (5s Skip • 1x/User)</h3>
                    <span class="text-xs font-extrabold text-emerald-400">Pay to: ${ZYNQRA_AD_PAYMENT_NUMBER} (৳${ZYNQRA_AD_DAILY_RATE_BDT}/day)</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input id="adCampaignTitleInput" type="text" placeholder="Campaign / Video title" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adVideoUrlInput" type="text" placeholder="16:9 Ad Video Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adWebsiteUrlInput" type="text" placeholder="Website / Landing Link" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <select id="adAspectRatioSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="16:9">Ratio: 16:9 (Required)</option>
                        <option value="9:16">Ratio: 9:16 (Rejected)</option>
                    </select>
                    <select id="adPlacementSelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="pre_roll">Pre-Roll (5s Skip)</option>
                        <option value="mid_roll">Mid-Roll (5s Skip)</option>
                    </select>
                    <select id="adCountrySelect" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                        <option value="Bangladesh">Country: Bangladesh</option>
                        <option value="Global">Country: Global</option>
                        <option value="India">Country: India</option>
                        <option value="USA">Country: USA</option>
                        <option value="UAE">Country: UAE</option>
                    </select>
                    <input id="adDurationDaysInput" type="number" min="1" value="1" placeholder="Days" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input id="adSenderNumberInput" type="text" placeholder="Your Sender Number" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adAmountBdtInput" type="number" min="50" placeholder="Amount (BDT)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                    <input id="adTrxIdInput" type="text" placeholder="Transaction ID (TrxID)" class="px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <button type="button" onclick="submitPaidAdRequest()" class="px-5 py-2 rounded-xl bg-brand-cyan text-black font-extrabold text-xs cursor-pointer">
                    Submit Ad Payment for Admin Approval
                </button>
                <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
            </div>
        </div>
    `;

    if (m.authEmail) {
        loadMyAdRequests(m.authEmail);
        loadMyCopyrightNotifications();
    }
}

window.toggleZynqraAdSdkSettings = function () {
    const next = localStorage.getItem('zynqra_ads_sdk_enabled') === 'false';
    localStorage.setItem('zynqra_ads_sdk_enabled', next ? 'true' : 'false');
    localStorage.setItem('zynqra_event_tracking_enabled', next ? 'true' : 'false');
    if (typeof showToast === 'function') showToast(`Ad SDK ${next ? 'enabled' : 'disabled'}.`, 'info');
    renderSettingsAndSafetyHub();
};

// 10-Report Auto-Hide + Admin Escalation to Block Account
window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
    const cleanId = String(videoId || '').trim();
    if (!cleanId) return;

    const reporterEmail = String(window.currentUser?.email || firebase.auth?.()?.currentUser?.email || 'anonymous').toLowerCase().trim();
    const cleanReason = _zynqraEscape(reason || 'Policy violation').slice(0, 200);

    try {
        const videoRef = db.collection('videos').doc(cleanId);
        let newCount = 1;
        let shouldHide = false;
        let ownerEmail = '';

        await db.runTransaction(async (tx) => {
            const snap = await tx.get(videoRef);
            const data = snap.exists ? (snap.data() || {}) : {};
            ownerEmail = String(data.uploaderEmail || data.email || '').toLowerCase().trim();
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
            await db.collection('adminEscalations').add({
                type: '10_reports_account_review',
                videoId: cleanId,
                ownerEmail,
                reportsCount: newCount,
                lastReason: cleanReason,
                action: 'Review and block creator account if harmful',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});

            if (Array.isArray(window.globalAllVideos)) {
                window.globalAllVideos = window.globalAllVideos.filter(v => String(v.id || v.docId || '') !== cleanId);
            }
            document.querySelectorAll(`[data-video-id="${cleanId}"]`).forEach(el => el.remove());
            if (typeof window.renderHomeFeed === 'function') {
                window.renderHomeFeed(window.activeCategoryFilter || 'all');
            }
            if (typeof showToast === 'function') {
                showToast('10 reports reached! Video hidden & sent to Admin to block account.', 'warning');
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

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureZynqraHamburgerSettingsOption);
} else {
    ensureZynqraHamburgerSettingsOption();
}
setTimeout(ensureZynqraHamburgerSettingsOption, 800);

function listenForIncomingCalls() {}
