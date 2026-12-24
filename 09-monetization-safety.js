// =========================================================================
// 09-monetization-safety.js - Analytics, Monetization Hub & Safety Hub
// =========================================================================

const ZYNQRA_ELIGIBILITY_RULES = {
  minFollowers: 500,
  minWatchHours: 2000,
  minViews: 5000000
};

const ZYNQRA_RATE_PER_1K_BDT = 1; // 1000 views = 1 BDT
const ZYNQRA_MIN_PAYOUT_BDT = 100;
const ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD = 10;
const ZYNQRA_MAX_RESTRICT_STRIKES = 7;
const ZYNQRA_AD_PAYMENT_NUMBER = '01902546598';
const ZYNQRA_AD_DAILY_RATE_BDT = 250;

let _zynqraMonetizationStep = 1;
let _zynqraSettingsTab = 'general';
let _zynqraPayoutFilter = 'all';
let _zynqraMonetizationBusy = false;
const _zynqraNavStack = [];
let _zynqraIsGoingBack = false;
let _zynqraPayoutUnsub = null;
let _zynqraNotifUnsub = null;
let _zynqraInjectTimer = null;

function _zynqraSafeNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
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

function zynqraIsSafeUrl(url) {
  try {
    const u = new URL(String(url || '').trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

function _zynqraDraftKey(email) {
  return `zynqra_monet_draft_${_zynqraNormEmail(email) || 'guest'}`;
}

function _zynqraLoadDraft(email) {
  try {
    return JSON.parse(localStorage.getItem(_zynqraDraftKey(email)) || '{}') || {};
  } catch (_) {
    return {};
  }
}

function _zynqraSaveDraft(email, patch) {
  try {
    const cur = _zynqraLoadDraft(email);
    localStorage.setItem(_zynqraDraftKey(email), JSON.stringify({ ...cur, ...patch }));
  } catch (_) {}
}

// =========================================================================
// PAGE CONTAINER ENSURER & NAVIGATION STACK (Clean Back & Solo Render)
// =========================================================================
function _zynqraEnsurePageContainer(pageId) {
  const cleanId = String(pageId || '').replace(/^page-/, '');
  let el = document.getElementById(`page-${cleanId}`);
  if (!el) {
    const host =
      document.querySelector('main') ||
      document.getElementById('appContent') ||
      document.getElementById('mainContent') ||
      document.body;
    el = document.createElement('section');
    el.id = `page-${cleanId}`;
    el.className = 'page-section hidden min-h-screen bg-[#0b0d12] text-white';
    host.appendChild(el);
  }
  return el;
}

function _zynqraCleanupDuplicateInjectedButtons() {
  document.querySelectorAll('[id^="page-"] [data-zynqra-settings-btn="1"]').forEach(el => el.remove());

  document.querySelectorAll('[data-zynqra-settings-btn="1"]').forEach(btn => {
    const parent = btn.parentElement;
    if (!parent) return;
    const dupes = Array.from(parent.querySelectorAll('[data-zynqra-settings-btn="1"]'));
    dupes.slice(1).forEach(d => d.remove());
  });
}

function _zynqraShowOnlyPage(pageId) {
  const cleanId = String(pageId || 'home').replace(/^page-/, '');
  const targetEl = _zynqraEnsurePageContainer(cleanId);

  document.querySelectorAll('[id^="page-"]').forEach(el => {
    if (el === targetEl) {
      el.classList.remove('hidden');
      el.style.display = 'block';
    } else {
      el.classList.add('hidden');
      el.style.display = 'none';
    }
  });

  if (cleanId !== 'messenger') {
    document.body.classList.remove('zynqra-messenger-active');
  }

  _zynqraCleanupDuplicateInjectedButtons();
  if (cleanId === 'analytics') loadAnalytics();
  if (cleanId === 'monetization') initializeMonetizationHub();
  if (cleanId === 'settings-hub') renderSettingsAndSafetyHub();
  if (cleanId === 'notifications') loadNotificationsList();
  if (cleanId === 'downloads') loadOfflineDownloadsUI();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

(function installZynqraNavigationGuard() {
  if (window._zynqraNavGuarded) return;
  window._zynqraNavGuarded = true;

  const origSwitchPage = typeof window.switchPage === 'function' ? window.switchPage : null;
  window.switchPage = function (pageId, opts = {}) {
    const cleanId = String(pageId || 'home').replace(/^page-/, '');
    const currentActive = Array.from(document.querySelectorAll('[id^="page-"]'))
      .find(el => !el.classList.contains('hidden') && el.style.display !== 'none');
    const currentId = currentActive ? currentActive.id.replace(/^page-/, '') : 'home';

    if (!_zynqraIsGoingBack && !opts.replace && currentId && currentId !== cleanId) {
      _zynqraNavStack.push(currentId);
      if (_zynqraNavStack.length > 40) _zynqraNavStack.shift();
      try { history.pushState({ zynqraPage: cleanId }, '', `#${cleanId}`); } catch (_) {}
    }

    if (origSwitchPage) {
      try { origSwitchPage(cleanId); } catch (_) {}
    }
    _zynqraShowOnlyPage(cleanId);
  };

  window.addEventListener('popstate', (ev) => {
    const target = ev.state?.zynqraPage || _zynqraNavStack.pop() || 'home';
    _zynqraIsGoingBack = true;
    try {
      _zynqraShowOnlyPage(target);
    } finally {
      _zynqraIsGoingBack = false;
    }
  });
})();

window.zynqraGoBack = function (fallbackPage = 'profile') {
  _zynqraIsGoingBack = true;
  try {
    while (_zynqraNavStack.length > 0) {
      const candidate = _zynqraNavStack.pop();
      const currentActive = Array.from(document.querySelectorAll('[id^="page-"]'))
        .find(el => !el.classList.contains('hidden') && el.style.display !== 'none');
      const currentId = currentActive ? currentActive.id.replace(/^page-/, '') : '';
      if (candidate && candidate !== currentId) {
        _zynqraShowOnlyPage(candidate);
        return;
      }
    }
    _zynqraShowOnlyPage(fallbackPage);
  } finally {
    _zynqraIsGoingBack = false;
  }
};

// =========================================================================
// HAMBURGER MENU SETTINGS AUTO-INJECTOR (Strict Drawer-Only, Zero Dupes)
// =========================================================================
function ensureHamburgerSettingsOption() {
  _zynqraEnsurePageContainer('settings-hub');
  _zynqraEnsurePageContainer('monetization');
  _zynqraEnsurePageContainer('analytics');
  _zynqraCleanupDuplicateInjectedButtons();

  const drawerIds = ['hamburgerMenuDrawer', 'sideDrawer', 'mobileMenuDrawer', 'navDrawer'];
  const drawers = new Set(drawerIds.map(id => document.getElementById(id)).filter(Boolean));

  Array.from(document.querySelectorAll('aside, nav')).forEach(el => {
    if (el.closest('[id^="page-"]')) return;
    const txt = el.textContent || '';
    if (txt.includes('Monetization Hub') && txt.includes('Privacy & Terms')) {
      drawers.add(el);
    }
  });

  drawers.forEach(container => {
    if (container.querySelector('[data-zynqra-settings-btn="1"]')) return;
    const items = Array.from(container.querySelectorAll('button, a, div[role="button"]'));
    const anchor = items.find(el => {
      const t = (el.textContent || '').trim();
      return t === 'Monetization Hub' || t.includes('Monetization Hub');
    });
    if (!anchor || !anchor.parentElement) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('data-zynqra-settings-btn', '1');
    btn.className = 'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-left text-sm font-bold text-white hover:bg-white/10 transition cursor-pointer';
    btn.innerHTML = `<i class="fa-solid fa-gear text-cyan-400 w-4 text-center"></i><span>Settings</span>`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.closeHamburgerMenu === 'function') {
        try { window.closeHamburgerMenu(); } catch (_) {}
      }
      _zynqraSettingsTab = 'general';
      window.switchPage('settings-hub');
    });
    anchor.parentElement.insertBefore(btn, anchor.nextSibling);
  });
}

function _zynqraScheduleInject() {
  if (_zynqraInjectTimer) clearTimeout(_zynqraInjectTimer);
  _zynqraInjectTimer = setTimeout(ensureHamburgerSettingsOption, 120);
}

document.addEventListener('DOMContentLoaded', () => {
  ensureHamburgerSettingsOption();
  const obs = new MutationObserver(() => _zynqraScheduleInject());
  obs.observe(document.body, { childList: true, subtree: true });
});

// =========================================================================
// ANTI-BOT / ANTI-CHEAT CREATOR METRICS
// =========================================================================
function _zynqraSessionGuardKey(email, allVideos) {
  const sig = allVideos.slice(0, 25).map(v => `${v.id || v.docId || ''}:${_zynqraSafeNum(v.views, 0)}`).join('|');
  let hash = 0;
  for (let i = 0; i < sig.length; i++) {
    hash = ((hash << 5) - hash + sig.charCodeAt(i)) | 0;
  }
  return `zynqra_guard_${email || 'guest'}_${Math.abs(hash)}`;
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

  let shortsViews = 0;
  let longViews = 0;
  const totalViews = myVideos.reduce((acc, v) => {
    const rv = _zynqraSafeNum(v.views, 0);
    const cap = _zynqraSafeNum(v.verifiedViewsCap, rv);
    const verified = Math.min(rv, cap > 0 ? cap : rv);
    if (v.isShort || v.aspectRatio === '9:16') shortsViews += verified;
    else longViews += verified;
    return acc + verified;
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
    window.currentUser?.isVerified || window.currentUser?.verified || firebase.auth?.()?.currentUser?.emailVerified
  );
  const restrictStrikes = _zynqraSafeNum(window.currentUser?.restrictStrikes ?? window.currentUser?.copyrightStrikes, 0);
  const isBlocked = Boolean(window.currentUser?.isBlocked || restrictStrikes >= ZYNQRA_MAX_RESTRICT_STRIKES);

  const shortsEstBdt = tamperDetected ? 0 : (shortsViews / 1000) * ZYNQRA_RATE_PER_1K_BDT;
  const longEstBdt = tamperDetected ? 0 : (longViews / 1000) * ZYNQRA_RATE_PER_1K_BDT;
  const estimatedBdt = tamperDetected ? 0 : (totalViews / 1000) * ZYNQRA_RATE_PER_1K_BDT;
  const withdrawnBdt = _zynqraSafeNum(window.currentUser?.withdrawnBdt ?? window.currentUser?.totalWithdrawnBdt, 0);
  const availableBdt = tamperDetected ? 0 : Math.max(0, estimatedBdt - withdrawnBdt);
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
    shortsViews,
    longViews,
    totalLikes,
    shortsCount,
    longCount,
    followersCount,
    watchHours,
    isVerified,
    restrictStrikes,
    isBlocked,
    tamperDetected,
    shortsEstBdt,
    longEstBdt,
    estimatedBdt,
    withdrawnBdt,
    availableBdt,
    eligible
  };
}

// =========================================================================
// ANALYTICS PAGE
// =========================================================================
function loadAnalytics() {
  const page = _zynqraEnsurePageContainer('analytics');
  const m = _zynqraGetCreatorMetrics();
  const fmt = (n) => (typeof window.formatNumber === 'function' ? window.formatNumber(n) : String(n));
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
          <td class="py-2.5 px-2 text-cyan-400 font-bold">${fmt(vViews)}</td>
          <td class="py-2.5 px-2 text-gray-300">${fmt(vLikes)}</td>
          <td class="py-2.5 px-2 text-emerald-400 font-bold">৳${vEst} BDT</td>
          <td class="py-2.5 pl-2 text-gray-400">${v.isShort ? 'Short' : 'Video'}</td>
        </tr>
      `;
    })
    .join('');

  page.innerHTML = `
    <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-4xl mx-auto">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-white font-extrabold text-lg sm:text-xl">Channel Analytics Pro</h2>
          <p class="text-xs text-gray-400">Anti-bot verified retention, CTR, format mix & BDT revenue</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" data-action="csv" class="px-3.5 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-xs font-bold cursor-pointer">CSV</button>
          <button type="button" data-action="back" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">← Back</button>
        </div>
      </div>
      ${m.tamperDetected ? `
        <div class="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold">
          Anti-Bot Guard: Abnormal spike detected. Earnings are temporarily held for audit.
        </div>
      ` : ''}
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4">
          <p class="text-gray-400 text-xs">Verified Views</p>
          <p class="text-white font-black text-xl mt-1">${fmt(m.totalViews)}</p>
          <p class="text-[11px] text-emerald-400 mt-1">Avg ${fmt(avgViews)} / upload</p>
        </div>
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4">
          <p class="text-gray-400 text-xs">Followers</p>
          <p class="text-cyan-400 font-black text-xl mt-1">${fmt(m.followersCount)}</p>
          <p class="text-[11px] text-gray-400 mt-1">Goal: ${fmt(ZYNQRA_ELIGIBILITY_RULES.minFollowers)}</p>
        </div>
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4">
          <p class="text-gray-400 text-xs">Watch Time</p>
          <p class="text-amber-300 font-black text-xl mt-1">${fmt(Math.round(m.watchHours))}h</p>
          <p class="text-[11px] text-gray-400 mt-1">Engagement ${engagementRate}%</p>
        </div>
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4">
          <p class="text-gray-400 text-xs">Est. CTR & Rate</p>
          <p class="text-purple-300 font-black text-xl mt-1">${estCtr}%</p>
          <p class="text-[11px] text-emerald-400 mt-1">৳${ZYNQRA_RATE_PER_1K_BDT} BDT / 1K</p>
        </div>
      </div>
      <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3">
        <div class="flex items-center justify-between text-xs">
          <span class="text-white font-bold">Content Format Split</span>
          <span class="text-gray-400">Long ${longShare}% (${m.longCount}) • Shorts ${shortsShare}% (${m.shortsCount})</span>
        </div>
        <div class="w-full h-3 rounded-full bg-black/60 overflow-hidden flex border border-white/10">
          <div style="width:${longShare}%" class="bg-cyan-400 h-full"></div>
          <div style="width:${shortsShare}%" class="bg-purple-500 h-full"></div>
        </div>
      </div>
      <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="text-white font-bold text-sm">Top Performing Content</h3>
          <button type="button" data-action="monetization" class="text-xs text-cyan-400 font-bold cursor-pointer">Open Monetization →</button>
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
            <tbody>${topRows || '<tr><td colspan="5" class="py-6 text-center text-xs text-gray-400">No uploads yet.</td></tr>'}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  page.onclick = (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const act = btn.getAttribute('data-action');
    if (act === 'back') window.zynqraGoBack('profile');
    if (act === 'csv') window.exportZynqraAnalyticsCSV();
    if (act === 'monetization') window.switchPage('monetization');
  };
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
// MULTI-STEP MONETIZATION HUB (Pro Wallet, Eligibility, Payouts & Audit)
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

function _zynqraBindMonetizationDraftListeners(email) {
  const map = [
    ['monetLegalName', 'legalName'],
    ['monetTaxId', 'taxId'],
    ['payoutChannelSelect', 'channel'],
    ['payoutAccountInput', 'account'],
    ['payoutAmountInput', 'amount']
  ];
  map.forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (!el) return;
    const handler = () => _zynqraSaveDraft(email, { [key]: el.value });
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });
}

function initializeMonetizationHub() {
  const page = _zynqraEnsurePageContainer('monetization');
  const m = _zynqraGetCreatorMetrics();
  const draft = _zynqraLoadDraft(m.authEmail);
  const fmt = (n) => (typeof window.formatNumber === 'function' ? window.formatNumber(n) : String(n));

  const followerPct = Math.min(100, Math.round((m.followersCount / ZYNQRA_ELIGIBILITY_RULES.minFollowers) * 100));
  const watchPct = Math.min(100, Math.round((m.watchHours / ZYNQRA_ELIGIBILITY_RULES.minWatchHours) * 100));
  const viewsPct = Math.min(100, Math.round((m.totalViews / ZYNQRA_ELIGIBILITY_RULES.minViews) * 100));
  const overallPct = Math.round(
    ((followerPct + watchPct + viewsPct + (m.isVerified && !m.isBlocked ? 100 : 0)) / 4)
  );

  const remFollowers = Math.max(0, ZYNQRA_ELIGIBILITY_RULES.minFollowers - m.followersCount);
  const remWatch = Math.max(0, Math.ceil(ZYNQRA_ELIGIBILITY_RULES.minWatchHours - m.watchHours));
  const remViews = Math.max(0, ZYNQRA_ELIGIBILITY_RULES.minViews - m.totalViews);

  const statusBadge = m.isBlocked
    ? '<span class="px-3 py-1 rounded-full bg-red-500/20 border border-red-400/40 text-red-300 text-xs font-bold">Blocked (7/7)</span>'
    : m.tamperDetected
      ? '<span class="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-xs font-bold">Audit Hold</span>'
      : m.eligible
        ? '<span class="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-bold">Eligible</span>'
        : '<span class="px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-xs font-bold">In Progress</span>';

  let stepContent = '';
  if (_zynqraMonetizationStep === 1) {
    stepContent = `
      <div class="bg-[#141820] border border-white/10 rounded-2xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-white font-bold text-sm">Step 1 • Creator Eligibility & Readiness (${overallPct}%)</h3>
            <p class="text-xs text-gray-400">Once verification, followers, watch time & public views pass, Step 2 unlocks.</p>
          </div>
          <button type="button" data-step="2" ${m.eligible ? '' : 'disabled'} class="px-4 py-2 rounded-xl text-xs font-extrabold ${m.eligible ? 'bg-emerald-400 hover:bg-emerald-300 text-black cursor-pointer' : 'bg-white/10 text-gray-500 cursor-not-allowed'}">
            ${m.eligible ? 'Next Step: Verification →' : 'Requirements Pending'}
          </button>
        </div>
        <div class="w-full h-2.5 rounded-full bg-black/60 overflow-hidden border border-white/10">
          <div style="width:${overallPct}%" class="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all"></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div class="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-gray-300 font-semibold">Verification & Strikes (${m.restrictStrikes}/${ZYNQRA_MAX_RESTRICT_STRIKES})</span>
              <span class="font-bold ${m.isVerified && !m.isBlocked ? 'text-emerald-400' : 'text-amber-300'}">${m.isBlocked ? 'Blocked' : (m.isVerified ? 'Verified' : 'Required')}</span>
            </div>
            <p class="text-[11px] text-gray-400">${m.isBlocked ? 'Account restricted due to strikes.' : (m.isVerified ? 'Identity/email verified.' : 'Verify your email or account to qualify.')}</p>
          </div>
          <div class="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-gray-300 font-semibold">Followers (${fmt(m.followersCount)} / ${fmt(ZYNQRA_ELIGIBILITY_RULES.minFollowers)})</span>
              <span class="font-bold text-cyan-400">${followerPct}%</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden"><div style="width:${followerPct}%" class="h-full bg-cyan-400"></div></div>
            <p class="text-[11px] text-gray-400">${remFollowers ? `${fmt(remFollowers)} more needed` : 'Requirement met'}</p>
          </div>
          <div class="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-gray-300 font-semibold">Watch Time (${fmt(Math.round(m.watchHours))}h / ${fmt(ZYNQRA_ELIGIBILITY_RULES.minWatchHours)}h)</span>
              <span class="font-bold text-amber-300">${watchPct}%</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden"><div style="width:${watchPct}%" class="h-full bg-amber-400"></div></div>
            <p class="text-[11px] text-gray-400">${remWatch ? `${fmt(remWatch)}h more needed` : 'Requirement met'}</p>
          </div>
          <div class="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-gray-300 font-semibold">Public Views (${fmt(m.totalViews)} / ${fmt(ZYNQRA_ELIGIBILITY_RULES.minViews)})</span>
              <span class="font-bold text-purple-300">${viewsPct}%</span>
            </div>
            <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden"><div style="width:${viewsPct}%" class="h-full bg-purple-400"></div></div>
            <p class="text-[11px] text-gray-400">${remViews ? `${fmt(remViews)} views needed` : 'Requirement met'}</p>
          </div>
        </div>
      </div>
    `;
  } else if (_zynqraMonetizationStep === 2) {
    stepContent = `
      <div class="bg-[#141820] border border-cyan-400/30 rounded-2xl p-5 space-y-4">
        <div>
          <h3 class="text-white font-bold text-sm">Step 2 • Identity, Tax & Originality Declaration</h3>
          <p class="text-xs text-gray-400">Drafts are automatically saved locally for faster submission.</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input id="monetLegalName" type="text" value="${_zynqraEscape(draft.legalName || '')}" placeholder="Full Legal Name (NID / Passport)" class="px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:border-cyan-400 outline-none">
          <input id="monetTaxId" type="text" value="${_zynqraEscape(draft.taxId || '')}" placeholder="e-TIN / Tax ID" class="px-3.5 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:border-cyan-400 outline-none">
        </div>
        <div class="flex items-center justify-between">
          <button type="button" data-step="1" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
          <button type="button" data-step="3" class="px-5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black text-xs font-extrabold cursor-pointer">Next: Payout Setup →</button>
        </div>
      </div>
    `;
  } else if (_zynqraMonetizationStep === 3) {
    const curChannel = draft.channel || 'bkash';
    stepContent = `
      <div class="bg-[#141820] border border-emerald-400/30 rounded-2xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-white font-bold text-sm">Step 3 • Payout Setup (BDT)</h3>
            <p class="text-xs text-gray-400">Minimum withdrawal: ৳${ZYNQRA_MIN_PAYOUT_BDT} BDT • Available: <span class="text-emerald-400 font-bold">৳${m.availableBdt.toFixed(2)} BDT</span></p>
          </div>
          <button type="button" data-action="fill-max" class="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold cursor-pointer">Use Max Available</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select id="payoutChannelSelect" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
            <option value="bkash" ${curChannel === 'bkash' ? 'selected' : ''}>bKash</option>
            <option value="nagad" ${curChannel === 'nagad' ? 'selected' : ''}>Nagad</option>
            <option value="bank_transfer" ${curChannel === 'bank_transfer' ? 'selected' : ''}>Bank Transfer</option>
          </select>
          <input id="payoutAccountInput" type="text" value="${_zynqraEscape(draft.account || '')}" placeholder="Account / Mobile Number" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
          <input id="payoutAmountInput" type="number" min="${ZYNQRA_MIN_PAYOUT_BDT}" step="0.01" value="${_zynqraEscape(draft.amount || '')}" placeholder="Withdraw Amount (BDT)" class="px-3 py-2.5 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
        </div>
        <div class="flex items-center justify-between">
          <button type="button" data-step="2" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
          <button type="button" data-step="4" class="px-5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-black text-xs font-extrabold cursor-pointer">Next: Final Review →</button>
        </div>
      </div>
    `;
  } else {
    stepContent = `
      <div class="bg-[#141820] border border-emerald-400/40 rounded-2xl p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-white font-bold text-sm">Step 4 • Final Review & Submit</h3>
            <p class="text-xs text-gray-400">Verify your details before sending application or payout request.</p>
          </div>
          <span class="text-xs font-extrabold text-emerald-400">Available: ৳${m.availableBdt.toFixed(2)} BDT</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-black/40 border border-white/10 rounded-xl p-3.5">
          <div><span class="text-gray-400 block text-[11px]">Legal Name</span><span class="text-white font-bold">${_zynqraEscape(draft.legalName || 'Not set')}</span></div>
          <div><span class="text-gray-400 block text-[11px]">Channel</span><span class="text-cyan-300 font-bold uppercase">${_zynqraEscape(draft.channel || 'bkash')}</span></div>
          <div><span class="text-gray-400 block text-[11px]">Account / Amount</span><span class="text-emerald-300 font-bold">${_zynqraEscape(draft.account || '-')} • ৳${_zynqraSafeNum(draft.amount, 0).toFixed(2)}</span></div>
        </div>
        <div class="flex flex-wrap items-center gap-2.5">
          <button type="button" data-step="3" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold text-white cursor-pointer">← Back</button>
          <button type="button" data-action="submit-app" ${_zynqraMonetizationBusy ? 'disabled' : ''} class="px-5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black text-xs font-extrabold cursor-pointer disabled:opacity-50">Submit Application</button>
          <button type="button" data-action="request-payout" ${_zynqraMonetizationBusy || m.isBlocked || m.tamperDetected ? 'disabled' : ''} class="px-5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-black text-xs font-extrabold cursor-pointer disabled:opacity-50">Request Payout</button>
        </div>
      </div>
    `;
  }

  page.innerHTML = `
    <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-4xl mx-auto">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-white font-extrabold text-lg sm:text-xl">Zynqra Monetization Hub</h2>
          <p class="text-xs text-gray-400">Multi-step eligibility, revenue ledger, BDT wallet & cash payout confirmation</p>
        </div>
        <div class="flex items-center gap-2">
          ${statusBadge}
          <button type="button" data-action="analytics" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">Analytics</button>
          <button type="button" data-action="settings" class="px-3.5 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 text-xs font-bold cursor-pointer">Settings</button>
          <button type="button" data-action="back" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">← Back</button>
        </div>
      </div>

      ${m.tamperDetected ? `
        <div class="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-bold">
          Security Hold: Abnormal view spike detected. Payouts are paused until anti-bot audit completes.
        </div>
      ` : ''}

      <div class="grid grid-cols-4 gap-2 text-center text-[11px] font-bold">
        ${['1. Eligibility', '2. Verify', '3. Payout', '4. Review'].map((lbl, idx) => {
          const stepNum = idx + 1;
          const active = _zynqraMonetizationStep === stepNum;
          const locked = stepNum > 1 && !m.eligible;
          return `<button type="button" data-step="${stepNum}" ${locked ? 'disabled' : ''} class="py-2 rounded-xl border ${active ? 'bg-cyan-400 text-black border-cyan-400' : locked ? 'bg-[#141820]/60 text-gray-600 border-white/5 cursor-not-allowed' : 'bg-[#141820] text-gray-300 border-white/10 cursor-pointer'}">${lbl}</button>`;
        }).join('')}
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="bg-gradient-to-br from-[#141c2b] to-[#11151d] border border-cyan-400/30 rounded-2xl p-4 space-y-1">
          <p class="text-xs text-gray-400">Estimated Earnings (1K = ৳${ZYNQRA_RATE_PER_1K_BDT})</p>
          <p class="text-2xl font-black text-cyan-400">৳${m.estimatedBdt.toFixed(2)} BDT</p>
          <p class="text-[11px] text-gray-400">Long: ৳${m.longEstBdt.toFixed(2)} • Shorts: ৳${m.shortsEstBdt.toFixed(2)}</p>
        </div>
        <div class="bg-gradient-to-br from-[#11231d] to-[#11151d] border border-emerald-400/30 rounded-2xl p-4 space-y-1">
          <p class="text-xs text-gray-400">Available to Withdraw</p>
          <p class="text-2xl font-black text-emerald-400">৳${m.availableBdt.toFixed(2)} BDT</p>
          <p class="text-[11px] text-gray-400">Min payout: ৳${ZYNQRA_MIN_PAYOUT_BDT} BDT</p>
        </div>
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-1">
          <p class="text-xs text-gray-400">Total Withdrawn</p>
          <p class="text-2xl font-black text-white">৳${m.withdrawnBdt.toFixed(2)} BDT</p>
          <p class="text-[11px] text-gray-400">BDT Settlement Ledger</p>
        </div>
      </div>

      <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-white font-bold text-sm">Admin Cash / Payout Status & Confirmation</h3>
            <p class="text-xs text-gray-400">Confirm receipt when Admin sends cash payout.</p>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            ${['all', 'action_needed', 'confirmed', 'pending'].map(f => `
              <button type="button" data-payout-filter="${f}" class="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${_zynqraPayoutFilter === f ? 'bg-cyan-400 text-black' : 'bg-white/10 text-gray-300'}">${f.replace('_', ' ')}</button>
            `).join('')}
            ${_zynqraIsAdminUser() ? `<button type="button" data-action="admin-cash" class="px-3.5 py-1.5 rounded-lg bg-emerald-400 text-black font-extrabold text-xs cursor-pointer">Admin: Send Cash</button>` : ''}
          </div>
        </div>
        <div id="myPayoutStatusList" class="space-y-2 text-xs text-gray-300">Loading payout status...</div>
      </div>

      ${stepContent}
    </div>
  `;

  _zynqraBindMonetizationDraftListeners(m.authEmail);

  page.onclick = (e) => {
    const filterBtn = e.target.closest('[data-payout-filter]');
    if (filterBtn) {
      _zynqraPayoutFilter = filterBtn.getAttribute('data-payout-filter') || 'all';
      initializeMonetizationHub();
      return;
    }
    const stepBtn = e.target.closest('[data-step]');
    if (stepBtn && !stepBtn.disabled) {
      window.goMonetizationStep(Number(stepBtn.getAttribute('data-step')));
      return;
    }
    const actBtn = e.target.closest('[data-action]');
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-action');
    if (act === 'back') window.zynqraGoBack('profile');
    if (act === 'analytics') window.switchPage('analytics');
    if (act === 'settings') {
      _zynqraSettingsTab = 'general';
      window.switchPage('settings-hub');
    }
    if (act === 'fill-max') {
      const amtInput = document.getElementById('payoutAmountInput');
      const val = Math.floor(m.availableBdt * 100) / 100;
      if (amtInput) amtInput.value = val > 0 ? String(val) : '';
      _zynqraSaveDraft(m.authEmail, { amount: amtInput?.value || '' });
    }
    if (act === 'admin-cash') window.adminSendCashPayout();
    if (act === 'submit-app') window.submitMonetizationApplication();
    if (act === 'request-payout') window.requestMonetizationPayout();
  };

  subscribeMyPayoutStatus(m.authEmail);
}

function subscribeMyPayoutStatus(email) {
  if (_zynqraPayoutUnsub) {
    try { _zynqraPayoutUnsub(); } catch (_) {}
    _zynqraPayoutUnsub = null;
  }
  const box = document.getElementById('myPayoutStatusList');
  if (!box) return;
  if (!email || typeof db === 'undefined') {
    box.innerHTML = '<p class="text-gray-400">Sign in to view cash payout confirmations.</p>';
    return;
  }

  _zynqraPayoutUnsub = db.collection('payoutRequests')
    .where('ownerEmail', '==', email)
    .limit(20)
    .onSnapshot(snap => {
      if (!snap || snap.empty) {
        box.innerHTML = '<p class="text-gray-400">No cash payouts sent or requested yet.</p>';
        return;
      }

      const docs = snap.docs.filter(doc => {
        const d = doc.data() || {};
        const isSent = d.status === 'cash_sent' || d.status === 'approved';
        const confirmed = Boolean(d.userConfirmedReceived);
        if (_zynqraPayoutFilter === 'action_needed') return isSent && !confirmed;
        if (_zynqraPayoutFilter === 'confirmed') return confirmed;
        if (_zynqraPayoutFilter === 'pending') return !isSent && !confirmed;
        return true;
      });

      if (!docs.length) {
        box.innerHTML = '<p class="text-gray-400">No payout entries match this filter.</p>';
        return;
      }

      box.innerHTML = docs.map(doc => {
        const d = doc.data() || {};
        const amt = _zynqraSafeNum(d.amountBdt, 0).toFixed(2);
        const isSent = d.status === 'cash_sent' || d.status === 'approved';
        const confirmed = Boolean(d.userConfirmedReceived);
        return `
          <div class="p-3 rounded-xl bg-black/50 border border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-white font-bold">৳${amt} BDT • ${_zynqraEscape(d.channel || 'cash')} <span class="text-gray-400 font-normal">(${_zynqraEscape(d.account || 'Verified')})</span></p>
              <p class="text-[11px] text-gray-400">${isSent ? (confirmed ? 'Received & Confirmed' : 'Admin sent cash — tap Confirm Received') : 'Pending review'}</p>
            </div>
            ${isSent && !confirmed
              ? `<button type="button" onclick="confirmCashPayoutReceived('${doc.id}', ${amt})" class="px-3 py-1.5 rounded-lg bg-emerald-400 text-black font-black text-[11px] cursor-pointer">Confirm Received</button>`
              : `<span class="px-2.5 py-1 rounded-full text-[10px] font-bold ${confirmed ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">${confirmed ? 'Confirmed' : _zynqraEscape(d.status || 'pending')}</span>`}
          </div>
        `;
      }).join('');
    }, () => {
      box.innerHTML = '<p class="text-gray-400">Unable to load payout ledger right now.</p>';
    });
}

window.adminSendCashPayout = async function () {
  if (!_zynqraIsAdminUser() || typeof db === 'undefined') return;
  const recipient = _zynqraNormEmail(prompt('Recipient user email:', window.currentUser?.email || ''));
  const amount = Number(prompt('Cash amount in BDT:', '500') || 0);
  if (!recipient || !Number.isFinite(amount) || amount <= 0) return;

  await db.collection('payoutRequests').add({
    ownerEmail: recipient,
    channel: 'admin_cash',
    account: 'Verified Cash',
    amountBdt: amount,
    status: 'cash_sent',
    userConfirmedReceived: false,
    sentBy: _zynqraNormEmail(window.currentUser?.email),
    sentAt: firebase.firestore.FieldValue.serverTimestamp()
  });

  await db.collection('notifications').add({
    recipientEmail: recipient,
    type: 'cash_payout',
    title: 'Cash Payout Sent by Admin',
    message: `Admin sent ৳${amount.toFixed(2)} BDT. Confirm receipt in Monetization Hub.`,
    read: false,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  }).catch(() => {});

  if (typeof showToast === 'function') showToast(`Cash ৳${amount} BDT sent to ${recipient}.`, 'success');
};

window.confirmCashPayoutReceived = async function (docId, amountBdt) {
  const email = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
  if (!email || !docId || typeof db === 'undefined') return;
  const amt = _zynqraSafeNum(amountBdt, 0);

  const payoutRef = db.collection('payoutRequests').doc(docId);
  const userRef = db.collection('users').doc(email);

  let nextWithdrawn = _zynqraSafeNum(window.currentUser?.withdrawnBdt, 0) + amt;
  await db.runTransaction(async (tx) => {
    const pSnap = await tx.get(payoutRef);
    const pData = pSnap.exists ? (pSnap.data() || {}) : {};
    if (pData.userConfirmedReceived) return;
    const uSnap = await tx.get(userRef);
    const prevW = _zynqraSafeNum(uSnap.data()?.withdrawnBdt ?? window.currentUser?.withdrawnBdt, 0);
    nextWithdrawn = prevW + _zynqraSafeNum(pData.amountBdt ?? amt, amt);
    tx.set(payoutRef, {
      userConfirmedReceived: true,
      confirmedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    tx.set(userRef, { withdrawnBdt: nextWithdrawn }, { merge: true });
  });

  if (window.currentUser) window.currentUser.withdrawnBdt = nextWithdrawn;
  if (typeof showToast === 'function') showToast('Cash receipt confirmed! Total Withdrawn updated.', 'success');
  initializeMonetizationHub();
};

window.submitMonetizationApplication = async function () {
  const m = _zynqraGetCreatorMetrics();
  if (!m.authEmail || !m.eligible) {
    if (typeof showToast === 'function') showToast('Eligibility requirements not met yet.', 'error');
    return;
  }
  if (_zynqraMonetizationBusy || typeof db === 'undefined') return;
  const draft = _zynqraLoadDraft(m.authEmail);
  const legalName = (document.getElementById('monetLegalName')?.value || draft.legalName || '').trim();
  const taxId = (document.getElementById('monetTaxId')?.value || draft.taxId || '').trim();
  if (!legalName) {
    if (typeof showToast === 'function') showToast('Please enter your full legal name.', 'error');
    return;
  }

  _zynqraMonetizationBusy = true;
  initializeMonetizationHub();
  try {
    await db.collection('monetizationApplications').doc(m.authEmail).set({
      email: m.authEmail,
      legalName: _zynqraEscape(legalName),
      taxId: _zynqraEscape(taxId),
      verifiedViews: m.totalViews,
      watchHours: Math.round(m.watchHours),
      followersCount: m.followersCount,
      status: 'pending',
      appliedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    _zynqraSaveDraft(m.authEmail, { legalName, taxId });
    if (typeof showToast === 'function') showToast('Monetization application submitted!', 'success');
  } finally {
    _zynqraMonetizationBusy = false;
    initializeMonetizationHub();
  }
};

window.requestMonetizationPayout = async function () {
  const m = _zynqraGetCreatorMetrics();
  if (!m.authEmail || m.isBlocked || m.tamperDetected || typeof db === 'undefined') return;
  if (_zynqraMonetizationBusy) return;

  const draft = _zynqraLoadDraft(m.authEmail);
  const channel = document.getElementById('payoutChannelSelect')?.value || draft.channel || 'bkash';
  const account = (document.getElementById('payoutAccountInput')?.value || draft.account || '').trim();
  const amount = Number(document.getElementById('payoutAmountInput')?.value || draft.amount || 0);

  if (!account || !Number.isFinite(amount) || amount < ZYNQRA_MIN_PAYOUT_BDT || amount > m.availableBdt) {
    if (typeof showToast === 'function') {
      showToast(`Enter valid account & amount within available BDT (min ৳${ZYNQRA_MIN_PAYOUT_BDT}).`, 'error');
    }
    return;
  }

  _zynqraMonetizationBusy = true;
  initializeMonetizationHub();
  try {
    await db.collection('payoutRequests').add({
      ownerEmail: m.authEmail,
      channel,
      account: _zynqraEscape(account),
      amountBdt: amount,
      status: 'pending',
      userConfirmedReceived: false,
      requestedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    _zynqraSaveDraft(m.authEmail, { channel, account, amount: '' });
    if (typeof showToast === 'function') showToast('Payout request submitted!', 'success');
  } finally {
    _zynqraMonetizationBusy = false;
    initializeMonetizationHub();
  }
};

// =========================================================================
// SETTINGS HUB (General, Copyright Strike & 16:9 Ad Campaign)
// =========================================================================
function renderSettingsAndSafetyHub() {
  ensureHamburgerSettingsOption();
  const page = _zynqraEnsurePageContainer('settings-hub');
  const m = _zynqraGetCreatorMetrics();
  const adSdkEnabled = localStorage.getItem('zynqra_ads_sdk_enabled') !== 'false';
  const eventTrackingEnabled = localStorage.getItem('zynqra_event_tracking_enabled') !== 'false';

  page.innerHTML = `
    <div class="p-4 sm:p-6 space-y-5 pb-24 max-w-4xl mx-auto">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-white font-extrabold text-lg sm:text-xl">Settings, Copyright & Ad Hub</h2>
          <p class="text-xs text-gray-400">Restrict Strikes: ${m.restrictStrikes}/${ZYNQRA_MAX_RESTRICT_STRIKES} • Auto-Hide: ${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD} Reports</p>
        </div>
        <div class="flex items-center gap-2">
          <button type="button" data-action="monetization" class="px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold cursor-pointer">Monetization</button>
          <button type="button" data-action="back" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer">← Back</button>
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2 text-xs font-bold">
        ${[
          ['general', 'General & Safety'],
          ['copyright', 'Copyright Report'],
          ['ads', 'Ad Campaign']
        ].map(([key, label]) => `
          <button type="button" data-tab="${key}" class="py-2.5 rounded-xl border cursor-pointer ${_zynqraSettingsTab === key ? 'bg-cyan-400 text-black border-cyan-400' : 'bg-[#141820] text-gray-300 border-white/10'}">${label}</button>
        `).join('')}
      </div>

      ${_zynqraSettingsTab === 'general' ? `
        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-gray-300">
          <div class="flex items-center justify-between py-2 border-b border-white/10">
            <div>
              <p class="text-white font-bold text-sm">Incognito Mode</p>
              <p class="text-gray-400 text-xs">Pause watch history & switch viewer mode</p>
            </div>
            <button type="button" data-action="incognito" class="px-3.5 py-1.5 rounded-full bg-white/10 text-white font-bold cursor-pointer">
              ${typeof isIncognitoMode !== 'undefined' && isIncognitoMode ? 'Active' : 'Toggle'}
            </button>
          </div>
          <div class="flex items-center justify-between py-2 border-b border-white/10">
            <div>
              <p class="text-white font-bold text-sm">Ads SDK & Event Tracking</p>
              <p class="text-gray-400 text-xs">SDK: ${adSdkEnabled ? 'Enabled' : 'Disabled'} • Events: ${eventTrackingEnabled ? 'Active' : 'Paused'}</p>
            </div>
            <button type="button" data-action="toggle-sdk" class="px-3.5 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-bold cursor-pointer">Toggle SDK</button>
          </div>
          <div class="flex items-center justify-between py-2">
            <div>
              <p class="text-white font-bold text-sm">10-Report Moderation Alert</p>
              <p class="text-gray-400 text-xs">At 10 reports, video hides & alerts Admin to review creator block</p>
            </div>
            <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">Active</span>
          </div>
        </div>
      ` : ''}

      ${_zynqraSettingsTab === 'copyright' ? `
        <div class="bg-[#141820] border border-red-500/30 rounded-2xl p-5 space-y-3">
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
            <input id="cpReasonInput" type="text" placeholder="Short reason for copyright claim..." class="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white">
            <button type="button" data-action="submit-copyright" class="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs cursor-pointer">Send Copyright Claim</button>
          </div>
          <div id="copyrightStrikesList" class="space-y-2 pt-2"></div>
        </div>
      ` : ''}

      ${_zynqraSettingsTab === 'ads' ? `
        <div class="bg-[#141820] border border-cyan-400/30 rounded-2xl p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-white font-bold text-sm">Paid Ad Campaign (16:9 • 5s Skip • Once/User)</h3>
            <span class="text-xs font-extrabold text-emerald-400">Pay: ${ZYNQRA_AD_PAYMENT_NUMBER} (৳${ZYNQRA_AD_DAILY_RATE_BDT} BDT/day)</span>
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
          <button type="button" data-action="submit-ad" class="px-5 py-2.5 rounded-xl bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">
            Submit Ad & Payment Proof
          </button>
          <div id="myAdRequestsList" class="space-y-2 pt-2"></div>
        </div>
      ` : ''}
    </div>
  `;

  page.onclick = (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      _zynqraSettingsTab = tabBtn.getAttribute('data-tab');
      renderSettingsAndSafetyHub();
      return;
    }
    const actBtn = e.target.closest('[data-action]');
    if (!actBtn) return;
    const act = actBtn.getAttribute('data-action');
    if (act === 'back') window.zynqraGoBack('home');
    if (act === 'monetization') window.switchPage('monetization');
    if (act === 'incognito' && typeof window.toggleIncognitoViewerMode === 'function') window.toggleIncognitoViewerMode();
    if (act === 'toggle-sdk') window.toggleZynqraAdSdkSettings();
    if (act === 'submit-copyright') window.submitCopyrightStrike();
    if (act === 'submit-ad') window.submitPaidAdRequest();
  };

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

window.submitCopyrightStrike = async function () {
  const m = _zynqraGetCreatorMetrics();
  if (!m.authEmail) return;
  const origLink = (document.getElementById('cpOrigLink')?.value || '').trim();
  const origId = (document.getElementById('cpOrigId')?.value || '').trim();
  const origTime = (document.getElementById('cpOrigTime')?.value || '').trim();
  const targetEmail = _zynqraNormEmail(document.getElementById('cpTargetEmail')?.value || '');
  const infrLink = (document.getElementById('cpInfrLink')?.value || '').trim();
  const infrId = (document.getElementById('cpInfrId')?.value || '').trim();
  const infrTime = (document.getElementById('cpInfrTime')?.value || '').trim();
  const reason = (document.getElementById('cpReasonInput')?.value || '').trim();
  if (!origLink || !infrLink || !targetEmail || !reason) {
    if (typeof showToast === 'function') showToast('Fill original link, infringing link, email & reason.', 'error');
    return;
  }
  const strikeRef = await db.collection('copyrightStrikes').add({
    reporterEmail: m.authEmail,
    targetEmail,
    original: { link: _zynqraEscape(origLink), videoId: _zynqraEscape(origId), publishedAt: _zynqraEscape(origTime) },
    infringing: { link: _zynqraEscape(infrLink), videoId: _zynqraEscape(infrId), publishedAt: _zynqraEscape(infrTime) },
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
  if (typeof showToast === 'function') showToast('Copyright report sent & user notified.', 'success');
  loadCopyrightStrikesList(m.authEmail);
};

window.disputeCopyrightStrike = async function (strikeId, reporterEmail) {
  const m = _zynqraGetCreatorMetrics();
  const note = (prompt('Why is this copyright claim false? (Sent to Admin)') || '').trim();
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
    nextStrikes = _zynqraSafeNum(snap.data()?.restrictStrikes, 0) + 1;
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
      box.innerHTML = '<p class="text-gray-400 text-xs">No copyright strikes on your account.</p>';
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
            <button type="button" onclick="openCopyrightChatNotice('${_zynqraEscape(d.reporterEmail || '')}', '${_zynqraEscape(d.reason || '')}')" class="px-3 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-[11px] font-bold cursor-pointer">Open Message</button>
            <button type="button" onclick="disputeCopyrightStrike('${doc.id}', '${_zynqraEscape(d.reporterEmail || '')}')" class="px-3 py-1 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-bold cursor-pointer">Report False Claim to Admin</button>
            ${_zynqraIsAdminUser() ? `<button type="button" onclick="adminApplyRestrictStrike('${doc.id}', '${_zynqraEscape(d.targetEmail || email)}')" class="px-3 py-1 rounded-lg bg-red-500/20 text-red-300 text-[11px] font-bold cursor-pointer">Admin: +1 Restrict</button>` : ''}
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
      const bar = document.getElementById('copyrightReasonBar') || document.getElementById('proChatMessageInput');
      if (bar && bar.tagName === 'INPUT' && !bar.value) bar.value = `Copyright Notice: ${reason}`;
    }, 400);
  }
};

window.submitPaidAdRequest = async function () {
  const m = _zynqraGetCreatorMetrics();
  if (!m.authEmail) return;
  const title = (document.getElementById('adCampaignTitleInput')?.value || '').trim();
  const targetUrl = (document.getElementById('adTargetUrlInput')?.value || '').trim();
  const ratio = document.getElementById('adRatioSelect')?.value || '16:9';
  const country = document.getElementById('adCountrySelect')?.value || 'BD';
  const placement = document.getElementById('adPlacementSelect')?.value || 'preroll';
  const days = Math.max(1, _zynqraSafeNum(document.getElementById('adDaysInput')?.value, 1));
  const senderNumber = (document.getElementById('adSenderNumberInput')?.value || '').trim();
  const trxId = (document.getElementById('adTrxIdInput')?.value || '').trim();
  const amountBdt = Math.max(days * ZYNQRA_AD_DAILY_RATE_BDT, _zynqraSafeNum(document.getElementById('adAmountBdtInput')?.value, days * ZYNQRA_AD_DAILY_RATE_BDT));

  if (!title || !zynqraIsSafeUrl(targetUrl) || !senderNumber || !trxId || ratio !== '16:9') {
    if (typeof showToast === 'function') showToast('Enter valid http(s) 16:9 ad link, title, sender number & TrxID.', 'error');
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

  if (typeof showToast === 'function') showToast(`Ad submitted! Pay ৳${amountBdt} BDT to ${ZYNQRA_AD_PAYMENT_NUMBER}.`, 'success');
  loadMyAdRequests(m.authEmail);
};

async function loadMyAdRequests(email) {
  const box = document.getElementById('myAdRequestsList');
  if (!box || !email || typeof db === 'undefined') return;
  try {
    const snap = await db.collection('adRequests').where('ownerEmail', '==', email).limit(10).get();
    if (snap.empty) {
      box.innerHTML = '<p class="text-gray-400 text-xs">No ad campaign requests yet.</p>';
      return;
    }
    box.innerHTML = snap.docs.map(doc => {
      const d = doc.data() || {};
      return `
        <div class="p-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between gap-2 text-xs">
          <div>
            <p class="text-white font-bold">${_zynqraEscape(d.campaignTitle)} • ৳${_zynqraSafeNum(d.amountBdt, 0)} BDT</p>
            <p class="text-[11px] text-gray-400">${_zynqraEscape(d.country || 'BD')} • ${_zynqraEscape(d.placement || 'preroll')} • 5s skip • TrxID: ${_zynqraEscape(d.trxId || '')}</p>
          </div>
          <div class="flex items-center gap-1.5">
            <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-cyan-300">${_zynqraEscape(d.status || 'pending')}</span>
            ${_zynqraIsAdminUser() && d.status !== 'approved' ? `<button type="button" onclick="adminApproveAdRequest('${doc.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-400 text-black text-[10px] font-black cursor-pointer">Approve</button>` : ''}
          </div>
        </div>
      `;
    }).join('');
  } catch (_) {}
}

window.adminApproveAdRequest = async function (docId) {
  if (!docId || typeof db === 'undefined') return;
  await db.collection('adRequests').doc(docId).set({ status: 'approved' }, { merge: true });
  if (typeof showToast === 'function') showToast('Ad campaign approved!', 'success');
};

window.playZynqraCampaignAdIfEligible = function (userCountry = 'BD', placement = 'preroll', onDone) {
  const email = _zynqraNormEmail(window.currentUser?.email || 'guest');
  const seenKey = `zynqra_ad_seen_${email}`;
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch (_) {}

  const campaigns = Array.isArray(window.zynqraApprovedAds) ? window.zynqraApprovedAds : [];
  const ad = campaigns.find(c =>
    c.status === 'approved' &&
    (c.country === 'ALL' || c.country === userCountry) &&
    c.placement === placement &&
    !seen.includes(c.id) &&
    zynqraIsSafeUrl(c.targetUrl)
  );
  if (!ad) {
    if (typeof onDone === 'function') onDone();
    return;
  }

  seen.push(ad.id);
  try { localStorage.setItem(seenKey, JSON.stringify(seen)); } catch (_) {}

  const overlay = document.createElement('div');
  overlay.className = 'fixed inset-0 bg-black/95 z-[100002] flex flex-col items-center justify-center p-4 text-white';
  let left = 5;
  overlay.innerHTML = `
    <div class="w-full max-w-2xl space-y-3">
      <div class="flex items-center justify-between text-xs">
        <span class="px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-300 font-bold">Sponsored • 16:9 • ${ad.country}</span>
        <button id="zynqraSkipAdBtn" disabled class="px-4 py-1.5 rounded-full bg-white/15 text-gray-300 font-bold">Skip in ${left}s</button>
      </div>
      <div class="aspect-video w-full rounded-2xl overflow-hidden bg-[#141820] border border-white/15 flex items-center justify-center">
        ${/\.(mp4|webm|mov)(\?|$)/i.test(ad.targetUrl)
          ? `<video src="${_zynqraEscape(ad.targetUrl)}" autoplay playsinline class="w-full h-full object-cover"></video>`
          : `<a href="${_zynqraEscape(ad.targetUrl)}" target="_blank" rel="noopener noreferrer" class="text-center p-6 space-y-2"><p class="text-lg font-black text-cyan-400">${_zynqraEscape(ad.campaignTitle)}</p><p class="text-xs underline text-gray-300">${_zynqraEscape(ad.targetUrl)}</p></a>`}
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
      skipBtn.className = 'px-4 py-1.5 rounded-full bg-cyan-400 text-black font-black cursor-pointer';
      skipBtn.onclick = () => {
        overlay.remove();
        if (typeof onDone === 'function') onDone();
      };
    } else {
      skipBtn.textContent = `Skip in ${left}s`;
    }
  }, 1000);
};

window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
  const cleanId = String(videoId || '').trim();
  if (!cleanId) return;
  const reporterEmail = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email || 'anonymous');
  const cleanReason = _zynqraEscape(reason || 'Policy violation').slice(0, 200);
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
    await db.collection('adminAlerts').add({ type: '10_reports_review', videoId: cleanId, creatorEmail: ownerEmail, reportsCount: newCount, reason: cleanReason, status: 'open' }).catch(() => {});
    if (typeof showToast === 'function') showToast('Video reached 10 reports: hidden & sent to Admin.', 'warning');
  } else if (typeof showToast === 'function') {
    showToast(`Report submitted (${newCount}/${ZYNQRA_AUTO_HIDE_REPORT_THRESHOLD}).`, 'success');
  }
};

function loadNotificationsList() {
  const container = document.getElementById('notificationsListContainer');
  if (!container) return;
  if (_zynqraNotifUnsub) {
    try { _zynqraNotifUnsub(); } catch (_) {}
    _zynqraNotifUnsub = null;
  }
  const email = _zynqraNormEmail(window.currentUser?.email || firebase.auth?.()?.currentUser?.email);
  if (!email || typeof db === 'undefined') {
    container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
    return;
  }

  _zynqraNotifUnsub = db.collection('notifications')
    .where('recipientEmail', '==', email)
    .limit(20)
    .onSnapshot(snap => {
      if (!snap || snap.empty) {
        container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
        return;
      }
      container.innerHTML = snap.docs.map(doc => {
        const n = doc.data() || {};
        const isCopyright = n.type === 'copyright_strike';
        return `
          <div onclick="${isCopyright ? `openCopyrightChatNotice('${_zynqraEscape(n.openChatWith || '')}', '${_zynqraEscape(n.message || '')}')` : 'window.switchPage(\'monetization\')'}" class="p-3.5 rounded-2xl bg-[#141820] border ${isCopyright ? 'border-red-500/40 cursor-pointer' : 'border-white/10 cursor-pointer'} space-y-1">
            <p class="text-xs font-extrabold ${isCopyright ? 'text-red-300' : 'text-white'}">${_zynqraEscape(n.title || 'Notification')}</p>
            <p class="text-xs text-gray-300">${_zynqraEscape(n.message || '')}</p>
          </div>
        `;
      }).join('');
    }, () => {
      container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">You are all caught up! No new notifications.</p>';
    });
}

function loadOfflineDownloadsUI() {
  const container = document.getElementById('downloadsListContainer');
  if (!container) return;
  container.innerHTML = '<p class="text-gray-400 text-xs text-center py-8">No offline videos saved yet.</p>';
}
