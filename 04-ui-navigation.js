// =========================================================================
// 04-ui-navigation.js - Branding, Edge-to-Edge Layout, Sidebar, Search & Routing
// =========================================================================

const ZYNQRA_ALLOWED_PAGES = new Set([
    'home',
    'shorts',
    'upload',
    'profile',
    'external-profile',
    'messenger',
    'friends',
    'notifications',
    'downloads',
    'analytics',
    'monetization',
    'settings-hub'
]);

function isSafePageId(pageId) {
    return typeof pageId === 'string' && ZYNQRA_ALLOWED_PAGES.has(pageId.trim());
}

function getSafeText(val, fallback = '') {
    if (typeof window.sanitizeHTML === 'function') {
        return window.sanitizeHTML(val ?? fallback);
    }
    return String(val ?? fallback)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getSafeHrefUrl(url) {
    if (typeof window.safeUrl === 'function') {
        return window.safeUrl(url, '');
    }
    const trimmed = String(url || '').trim();
    if (/^(https?:\/\/|blob:)/i.test(trimmed) && !/javascript:|vbscript:|data:text\/html/i.test(trimmed)) {
        return trimmed;
    }
    return '';
}

function setPinnedLongPlayerHeaderMode(isPinnedWatchActive) {
    const topHeader = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    if (isPinnedWatchActive) {
        document.body.classList.add('zynqra-pinned-watch-active');
        if (topHeader) {
            topHeader.classList.add('yt-header-hidden');
            topHeader.style.display = 'none';
        }
    } else {
        document.body.classList.remove('zynqra-pinned-watch-active');
        const isMessengerOpen = document.body.classList.contains('zynqra-messenger-active') ||
            !document.getElementById('page-messenger')?.classList.contains('hidden');
        const isShortsOpen = !document.getElementById('page-shorts')?.classList.contains('hidden');
        if (topHeader && !isMessengerOpen && !isShortsOpen) {
            topHeader.style.display = 'flex';
            topHeader.classList.remove('yt-header-hidden', 'header-hidden');
        }
    }
}

function upgradeZynqraHeaderBranding() {
    const header = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    if (!header) return;

    const logoHome = document.getElementById('logoHome');
    if (logoHome) {
        logoHome.querySelectorAll('svg, .animate-spin, .zynqra-spin-icon, img[alt*="Zynqra" i]').forEach(el => {
            el.style.display = 'none';
            el.remove();
        });

        const textSpan = logoHome.querySelector('span') || logoHome;
        textSpan.className = 'zynqra-pro-wordmark text-xl sm:text-2xl font-black uppercase tracking-[0.14em] select-none';
        textSpan.textContent = 'ZYNQRA';
    }
}

function applyEdgeToEdgeSteadyLayout() {
    if (!document.getElementById('zynqraSteadyEdgeToEdgeStyles')) {
        const styleTag = document.createElement('style');
        styleTag.id = 'zynqraSteadyEdgeToEdgeStyles';
        styleTag.textContent = `
            html, body {
                overscroll-behavior: none !important;
                scroll-behavior: auto !important;
                -webkit-overflow-scrolling: touch;
            }
            .zynqra-pro-wordmark {
                background: linear-gradient(95deg, #00f2fe 0%, #38bdf8 45%, #a855f7 80%, #ffffff 100%);
                -webkit-background-clip: text;
                -webkit-text-fill-color: transparent;
                letter-spacing: 0.14em;
                filter: drop-shadow(0 0 12px rgba(0, 242, 254, 0.45));
                font-family: 'Inter', system-ui, -apple-system, sans-serif;
            }
            #topHeaderNavbar, header {
                transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease !important;
                will-change: transform, opacity;
                width: 100% !important;
                max-width: 100vw !important;
                overflow: hidden !important;
                box-sizing: border-box !important;
                padding-left: max(10px, env(safe-area-inset-left)) !important;
                padding-right: max(10px, env(safe-area-inset-right)) !important;
            }
            #topHeaderNavbar > *, header > * {
                min-width: 0;
            }
            #topHeaderNavbar button, #topHeaderNavbar a,
            header button, header a {
                flex-shrink: 0;
            }
            @media (max-width: 420px) {
                .zynqra-pro-wordmark {
                    font-size: 15px !important;
                    letter-spacing: 0.08em !important;
                }
                #topHeaderNavbar, header {
                    gap: 6px !important;
                }
                #topHeaderNavbar .gap-3, #topHeaderNavbar .gap-4,
                header .gap-3, header .gap-4 {
                    gap: 6px !important;
                }
            }
            #topHeaderNavbar.yt-header-hidden, header.yt-header-hidden {
                transform: translate3d(0, -100%, 0) !important;
                opacity: 0 !important;
                pointer-events: none !important;
            }
            body.zynqra-pinned-watch-active #topHeaderNavbar,
            body.zynqra-pinned-watch-active header {
                display: none !important;
            }
            body.zynqra-pinned-watch-active #page-home,
            body.zynqra-pinned-watch-active #inlineWatchContainer {
                padding-top: 0 !important;
                margin-top: 0 !important;
            }
            body.zynqra-pinned-watch-active #zynqraPinnedPlayerFrame {
                position: sticky !important;
                top: 0 !important;
                z-index: 48 !important;
                width: 100% !important;
                background: #000000 !important;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.85) !important;
            }
            body.zynqra-messenger-active #bottomNavbar,
            body.zynqra-messenger-active nav.fixed.bottom-0,
            body.zynqra-messenger-active .bottom-nav,
            body.zynqra-messenger-active #topHeaderNavbar,
            body.zynqra-messenger-active header {
                display: none !important;
                visibility: hidden !important;
                opacity: 0 !important;
                pointer-events: none !important;
                height: 0 !important;
                overflow: hidden !important;
            }
            body.zynqra-messenger-active #page-messenger {
                position: fixed !important;
                inset: 0 !important;
                width: 100vw !important;
                height: 100dvh !important;
                max-height: 100dvh !important;
                margin: 0 !important;
                padding: 0 !important;
                z-index: 9990 !important;
                background: #0b0f19 !important;
                display: flex !important;
                flex-direction: column !important;
                overflow: hidden !important;
            }
            .zynqra-cat-glow {
                background-color: #00f2fe !important;
                color: #090d16 !important;
                border-color: #00f2fe !important;
                font-weight: 800 !important;
                box-shadow: 0 0 14px rgba(0, 242, 254, 0.65) !important;
                transform: scale(1.03);
            }
            .yt-channel-tabs-bar {
                display: flex;
                align-items: center;
                gap: 22px;
                overflow-x: auto;
                scrollbar-width: none;
                border-bottom: 1px solid rgba(255,255,255,0.12);
                padding: 0 16px;
                background: #0f0f0f;
                position: sticky;
                top: 0;
                z-index: 20;
            }
            .yt-channel-tabs-bar::-webkit-scrollbar { display: none; }
            .yt-channel-tab {
                padding: 12px 2px;
                font-size: 13.5px;
                font-weight: 600;
                color: #9ca3af;
                border-bottom: 2.5px solid transparent;
                white-space: nowrap;
                cursor: pointer;
                transition: color 0.15s ease, border-color 0.15s ease;
            }
            .yt-channel-tab.active {
                color: #ffffff;
                border-bottom-color: #ffffff;
                font-weight: 700;
            }
            .yt-sort-chips-bar {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 12px 16px 8px 16px;
                overflow-x: auto;
                scrollbar-width: none;
            }
            .yt-sort-chips-bar::-webkit-scrollbar { display: none; }
            .yt-sort-chip {
                padding: 6px 14px;
                border-radius: 8px;
                font-size: 12px;
                font-weight: 600;
                background: #272727;
                color: #f1f1f1;
                cursor: pointer;
                white-space: nowrap;
                border: none;
                transition: background 0.15s ease, color 0.15s ease;
            }
            .yt-sort-chip.active {
                background: #ffffff;
                color: #0f0f0f;
                font-weight: 700;
            }
            .yt-video-row {
                display: flex;
                align-items: flex-start;
                gap: 12px;
                padding: 10px 16px;
                cursor: pointer;
                transition: background 0.12s ease;
            }
            .yt-video-row:hover {
                background: rgba(255,255,255,0.04);
            }
            @keyframes zynqraBounceDot {
                0%, 80%, 100% { transform: scale(0.6); opacity: 0.4; }
                40% { transform: scale(1); opacity: 1; }
            }
            .typing-dot {
                display: inline-block;
                width: 6px;
                height: 6px;
                border-radius: 9999px;
                background-color: #00f2fe;
                animation: zynqraBounceDot 1.3s infinite ease-in-out both;
            }
            .typing-dot:nth-child(1) { animation-delay: -0.32s; }
            .typing-dot:nth-child(2) { animation-delay: -0.16s; }
            #page-upload, #page-profile, #page-external-profile, #page-notifications, #page-friends, #page-analytics, #page-monetization, #page-settings-hub {
                width: 100% !important;
                max-width: 100% !important;
                margin-left: 0 !important;
                margin-right: 0 !important;
                padding-left: 0 !important;
                padding-right: 0 !important;
                overscroll-behavior: none !important;
            }
        `;
        document.head.appendChild(styleTag);
    }
}

function setHeaderAutoHideState(shouldHide) {
    const header = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    if (!header) return;
    const isMessengerOpen = document.body.classList.contains('zynqra-messenger-active') ||
        !document.getElementById('page-messenger')?.classList.contains('hidden');
    const isShortsOpen = !document.getElementById('page-shorts')?.classList.contains('hidden');
    const isPinnedWatchOpen = document.body.classList.contains('zynqra-pinned-watch-active');
    if (isMessengerOpen || isShortsOpen || isPinnedWatchOpen) return;

    if (shouldHide) {
        header.classList.add('yt-header-hidden');
        const switcher = document.getElementById('accountSwitcherDropdown');
        if (switcher) switcher.classList.add('hidden');
    } else {
        header.classList.remove('yt-header-hidden');
    }
}

function removeRedLiveButtonFromHeader() {
    const header = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    if (!header) return;
    const candidates = header.querySelectorAll('button, a, span, div');
    candidates.forEach(el => {
        const idOrClass = `${el.id || ''} ${el.className || ''}`.toLowerCase();
        const text = (el.textContent || '').trim().toLowerCase();
        if (
            idOrClass.includes('headerlive') ||
            idOrClass.includes('livebtn') ||
            idOrClass.includes('live-btn') ||
            (text === 'live' && (idOrClass.includes('red') || el.tagName === 'BUTTON' || el.tagName === 'A'))
        ) {
            el.classList.add('hidden');
            el.style.display = 'none';
        }
    });
}

function setupSmoothScrollListener() {
    lastWindowScrollY = Math.max(0, window.scrollY || window.pageYOffset || 0);

    const handleScrollDelta = (currentScrollY) => {
        if (document.body.classList.contains('zynqra-pinned-watch-active')) return;
        const safeY = Math.max(0, currentScrollY);
        const delta = safeY - lastWindowScrollY;

        if (safeY <= 36) {
            setHeaderAutoHideState(false);
        } else if (delta > 10) {
            setHeaderAutoHideState(true);
        } else if (delta < -8) {
            setHeaderAutoHideState(false);
        }
        lastWindowScrollY = safeY;
    };

    window.addEventListener('scroll', () => {
        if (headerScrollTicking) return;
        headerScrollTicking = true;
        scrollRafId = requestAnimationFrame(() => {
            handleScrollDelta(window.scrollY || window.pageYOffset || 0);
            headerScrollTicking = false;
            scrollRafId = null;
        });
    }, { passive: true });
}

function deduplicateDirectoryContainer(container) {
    if (!container) return;
    const seenKeys = new Set();
    const children = Array.from(container.children);
    children.forEach(child => {
        const emailAttr = (child.getAttribute('data-user-email') || '').toLowerCase().trim();
        const nameEl = child.querySelector('h4');
        const nameText = (nameEl ? nameEl.textContent : child.textContent || '').toLowerCase().trim().replace(/\s+/g, ' ');
        const key = emailAttr || nameText.split('•')[0].trim();
        if (!key) return;
        if (seenKeys.has(key)) {
            child.remove();
        } else {
            seenKeys.add(key);
        }
    });
}

function setupDirectoryDeduplicationObserver() {
    const container = document.getElementById('friendsListContainer');
    if (!container) return;
    deduplicateDirectoryContainer(container);
    if (window._zynqraDirectoryObserver) {
        window._zynqraDirectoryObserver.disconnect();
    }
    const observer = new MutationObserver(() => {
        observer.disconnect();
        deduplicateDirectoryContainer(container);
        observer.observe(container, { childList: true, subtree: false });
    });
    observer.observe(container, { childList: true, subtree: false });
    window._zynqraDirectoryObserver = observer;
}

function setupOnlinePresence(user) {
    if (!user || !user.email) return;
    const userRef = db.collection("users").doc(String(user.email).toLowerCase().trim());

    const updatePresence = () => {
        if (localStorage.getItem('zynqra_active_status') === 'false') return;
        userRef.set({ lastSeen: firebase.firestore.FieldValue.serverTimestamp(), isOnline: true }, { merge: true }).catch(() => {});
    };

    updatePresence();
    if (window._zynqraPresenceTimer) clearInterval(window._zynqraPresenceTimer);
    window._zynqraPresenceTimer = setInterval(updatePresence, 25000);

    window.addEventListener('beforeunload', () => {
        userRef.set({ isOnline: false, lastSeen: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
    });
}

function isUserOnline(lastSeenTimestamp) {
    if (!lastSeenTimestamp) return false;
    const now = Date.now();
    const lastSeenTime = lastSeenTimestamp.toDate ? lastSeenTimestamp.toDate().getTime() : new Date(lastSeenTimestamp).getTime();
    return Number.isFinite(lastSeenTime) && (now - lastSeenTime) < 55000;
}

function enforceSandButtonLabels() {
    ['sendChatBtn', 'postModalCommentBtn', 'postShortsCommentBtn', 'proChatSubmitBtn'].forEach(btnId => {
        const btn = document.getElementById(btnId);
        if (btn && btn.textContent.trim().toLowerCase() !== 'sand') {
            btn.textContent = 'Sand';
        }
    });
}

function toggleZynqraSidebar(forceClose = false) {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    if (forceClose) {
        sidebar.classList.add('-translate-x-full');
        sidebar.classList.remove('translate-x-0');
        return;
    }
    const isCurrentlyClosed = sidebar.classList.contains('-translate-x-full') || sidebar.classList.contains('hidden');
    if (isCurrentlyClosed) {
        sidebar.classList.remove('-translate-x-full', 'hidden');
        sidebar.classList.add('translate-x-0');
        sidebar.style.zIndex = '60';
    } else {
        sidebar.classList.add('-translate-x-full');
        sidebar.classList.remove('translate-x-0');
    }
    injectSidebarPremiumButton();
}
window.toggleZynqraSidebar = toggleZynqraSidebar;

// =========================================================================
// YEARLY PREMIUM (500 BDT / $5) - 1 YEAR LOCK/EXPIRY & CLOSE FIX
// =========================================================================
window.getZynqraPremiumStatus = function (userObj) {
    const u = userObj || window.currentUser || {};
    if (!u || !u.isPremium) {
        return { active: false, expired: false, expiresAt: null };
    }
    if (!u.premiumExpiresAt) {
        return { active: true, expired: false, expiresAt: null };
    }
    const expMs = u.premiumExpiresAt.toDate
        ? u.premiumExpiresAt.toDate().getTime()
        : new Date(u.premiumExpiresAt).getTime();
    if (!Number.isFinite(expMs)) {
        return { active: true, expired: false, expiresAt: null };
    }
    const active = expMs > Date.now();
    return { active, expired: !active, expiresAt: new Date(expMs) };
};

window.adminGrantYearlyPremium = async function (targetEmail) {
    const email = String(targetEmail || '').toLowerCase().trim();
    if (!email || typeof db === 'undefined') return;
    const oneYearMs = 365 * 24 * 60 * 60 * 1000;
    const nowMs = Date.now();
    const expiresAt = firebase.firestore.Timestamp.fromDate(new Date(nowMs + oneYearMs));

    await db.collection('users').doc(email).set({
        isPremium: true,
        premiumPlan: 'yearly_500_bdt_5_usd',
        premiumGrantedAt: firebase.firestore.FieldValue.serverTimestamp(),
        premiumExpiresAt: expiresAt,
        coursesLockedByExpiry: false
    }, { merge: true });

    await db.collection('premiumRequests').doc(email).set({
        status: 'approved',
        approvedAt: firebase.firestore.FieldValue.serverTimestamp(),
        premiumExpiresAt: expiresAt
    }, { merge: true }).catch(() => {});

    if (typeof showToast === 'function') {
        showToast(`${email} unlocked for 1 year (500 BDT / $5).`, 'success');
    }
};

function ensureZynqraPremiumModal() {
    let modal = document.getElementById('zynqraPremiumModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'zynqraPremiumModal';
    modal.className = 'hidden fixed inset-0 z-[9999] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
    modal.style.display = 'none';
    modal.innerHTML = `
        <div id="zynqraPremiumModalCard" class="bg-[#121622] border border-amber-400/40 rounded-2xl w-full max-w-md p-5 space-y-3.5 text-white my-auto shadow-2xl relative">
            <div class="flex items-center justify-between">
                <h3 class="font-extrabold text-base text-amber-300">
                    <i class="fa-solid fa-crown mr-1.5"></i> Zynqra Yearly Premium
                </h3>
                <button type="button" id="closeZynqraPremiumModalBtn" aria-label="Close" class="text-gray-300 hover:text-white text-2xl leading-none px-2 py-1 rounded-lg hover:bg-white/10 cursor-pointer">&times;</button>
            </div>
            <p class="text-xs text-gray-300">
                1 Year Plan: <strong class="text-amber-300">500 BDT / $5</strong> — Pay once for 1 year. After 1 year, course creation & existing courses lock until renewed.
            </p>
            <div id="zynqraPremiumStatusBanner" class="text-[11px] px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-gray-300"></div>
            <div class="bg-black/50 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                <p><span class="text-gray-400">Phone (bKash/Nagad):</span> <strong class="text-cyan-300 select-all">01902546598</strong></p>
                <p><span class="text-gray-400">Card Number:</span> <strong class="text-white select-all">XXXX-XXXX-XXXX-XXXX</strong></p>
                <p><span class="text-gray-400">Bank Account:</span> <strong class="text-white select-all">XXXXXXXXXXXX</strong></p>
            </div>
            <div class="space-y-2">
                <label class="text-[11px] text-gray-400">Payment Method</label>
                <select id="premPaymentMethod" class="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                    <option value="phone_01902546598">Phone (01902546598)</option>
                    <option value="card">Card Number</option>
                    <option value="bank">Bank Account</option>
                </select>
                <label class="text-[11px] text-gray-400">Sender Phone / Card / Bank Number & TrxID</label>
                <input id="premSenderRef" type="text" placeholder="e.g. 017xxxxxxxx / TrxID" class="w-full px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
            </div>
            <button type="button" id="submitYearlyPremiumRequestBtn" class="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black font-extrabold text-xs cursor-pointer">
                Submit Payment for Admin Approval
            </button>
        </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#closeZynqraPremiumModalBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeZynqraPremiumModal();
    });

    modal.querySelector('#submitYearlyPremiumRequestBtn')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        submitYearlyPremiumRequest();
    });

    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            closeZynqraPremiumModal();
        }
    });

    return modal;
}

window.openZynqraPremiumModal = function () {
    const modal = ensureZynqraPremiumModal();
    const status = window.getZynqraPremiumStatus(window.currentUser);
    const banner = modal.querySelector('#zynqraPremiumStatusBanner');
    if (banner) {
        if (status.active && status.expiresAt) {
            banner.className = 'text-[11px] px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200';
            banner.textContent = `Active until ${status.expiresAt.toLocaleDateString()}. Courses unlocked.`;
        } else if (status.expired && status.expiresAt) {
            banner.className = 'text-[11px] px-3 py-2 rounded-lg bg-red-500/15 border border-red-400/40 text-red-200';
            banner.textContent = `Expired on ${status.expiresAt.toLocaleDateString()}. Courses locked — renew for 1 year (500 BDT / $5).`;
        } else {
            banner.className = 'text-[11px] px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-gray-300';
            banner.textContent = 'Not subscribed. Submit payment reference for admin approval.';
        }
    }
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
};

window.closeZynqraPremiumModal = function () {
    const modal = document.getElementById('zynqraPremiumModal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.style.display = 'none';
};

window.submitYearlyPremiumRequest = async function () {
    const email = String(currentUser?.email || firebase.auth()?.currentUser?.email || '').toLowerCase().trim();
    if (!email) {
        if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login');
        else if (typeof showToast === 'function') showToast('Please sign in first.', 'error');
        return;
    }
    const method = document.getElementById('premPaymentMethod')?.value || 'phone_01902546598';
    const senderRef = (document.getElementById('premSenderRef')?.value || '').trim();
    if (!senderRef) {
        if (typeof showToast === 'function') showToast('Enter your phone, card, or bank reference.', 'error');
        return;
    }

    try {
        await db.collection('premiumRequests').doc(email).set({
            email,
            plan: 'yearly_500_bdt_5_usd',
            durationDays: 365,
            amountBdt: 500,
            amountUsd: 5,
            receiverPhone: '01902546598',
            method,
            senderRef,
            status: 'pending',
            requestedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });

        await db.collection('notifications').add({
            type: 'premium_request',
            fromEmail: email,
            title: 'Yearly Premium Request (500 BDT / $5)',
            message: `${email} sent payment ref "${senderRef}" via ${method}.`,
            read: false,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {});

        if (typeof showToast === 'function') showToast('Premium request sent! Admin will approve shortly.', 'success');
        closeZynqraPremiumModal();
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not submit request.', 'error');
    }
};

function injectSidebarPremiumButton() {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar || document.getElementById('zynqraSidebarPremiumBtn')) return;

    const btn = document.createElement('button');
    btn.id = 'zynqraSidebarPremiumBtn';
    btn.type = 'button';
    btn.className = 'w-full mt-3 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400/20 to-cyan-400/20 border border-amber-400/40 text-amber-300 font-bold text-xs flex items-center justify-between cursor-pointer';
    btn.innerHTML = `<span><i class="fa-solid fa-crown mr-2"></i>Premium (500৳ / $5)</span><span class="text-[10px] opacity-80">1 Yr</span>`;
    btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleZynqraSidebar(true);
        openZynqraPremiumModal();
    };

    const navList = sidebar.querySelector('nav, ul, .space-y-1, .space-y-2') || sidebar;
    navList.appendChild(btn);
}

function handlePageHeaderVisibility(pageId) {
    upgradeZynqraHeaderBranding();
    removeRedLiveButtonFromHeader();
    injectSidebarPremiumButton();
    const topHeader = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    const bottomNav = document.getElementById('bottomNavbar') || document.querySelector('nav.fixed.bottom-0');
    const messengerView = document.getElementById('page-messenger');

    if (pageId === 'messenger') {
        setPinnedLongPlayerHeaderMode(false);
        document.body.classList.add('zynqra-messenger-active');
        if (topHeader) {
            topHeader.classList.add('header-hidden');
            topHeader.style.display = 'none';
        }
        if (bottomNav) {
            bottomNav.classList.add('nav-hidden', 'hidden');
            bottomNav.style.display = 'none';
        }
        if (messengerView) {
            messengerView.style.height = '100dvh';
            messengerView.style.maxHeight = '100dvh';
            messengerView.style.overflow = 'hidden';
        }
        if (typeof buildProMessengerUI === 'function') buildProMessengerUI();
    } else if (pageId === 'shorts') {
        setPinnedLongPlayerHeaderMode(false);
        document.body.classList.remove('zynqra-messenger-active');
        if (topHeader) {
            topHeader.classList.add('header-hidden');
            topHeader.style.display = 'none';
        }
        if (bottomNav) {
            bottomNav.classList.remove('nav-hidden', 'hidden');
            bottomNav.style.display = 'flex';
        }
    } else {
        document.body.classList.remove('zynqra-messenger-active');
        const inlineContainer = document.getElementById('inlineWatchContainer');
        const isInlineOpen = pageId === 'home' && inlineContainer && !inlineContainer.classList.contains('hidden');
        if (isInlineOpen) {
            setPinnedLongPlayerHeaderMode(true);
        } else {
            setPinnedLongPlayerHeaderMode(false);
            if (topHeader) {
                topHeader.style.display = 'flex';
                topHeader.classList.remove('header-hidden');
                topHeader.classList.remove('yt-header-hidden');
            }
        }
        if (bottomNav) {
            bottomNav.style.display = 'flex';
            bottomNav.classList.remove('nav-hidden', 'hidden');
        }
    }
}

function switchPage(pageId) {
    const cleanPage = String(pageId || 'home').trim();
    if (!isSafePageId(cleanPage)) {
        if (typeof showToast === 'function') showToast('Invalid page route blocked.', 'error');
        return;
    }

    if (cleanPage === 'profile' && !currentUser && !firebase.auth()?.currentUser) {
        if (typeof openEasyAuthModal === 'function') {
            openEasyAuthModal('login');
            return;
        }
    }

    document.querySelectorAll('.page-view').forEach(p => p.classList.add('hidden'));
    const target = document.getElementById(`page-${cleanPage}`);
    if (target) target.classList.remove('hidden');

    if (cleanPage !== 'home') {
        const inlineVideoPlayer = document.getElementById('inlineVideoPlayer');
        if (inlineVideoPlayer && !inlineVideoPlayer.paused) {
            inlineVideoPlayer.pause();
        }
        setPinnedLongPlayerHeaderMode(false);
    }

    if (cleanPage !== 'shorts') {
        lastWindowScrollY = 0;
        window.scrollTo({ top: 0, behavior: 'auto' });
        document.querySelectorAll('.shorts-slide video').forEach(v => v.pause());
    }

    handlePageHeaderVisibility(cleanPage);
    applyEdgeToEdgeSteadyLayout();

    if (window.innerWidth < 768) {
        toggleZynqraSidebar(true);
    }

    if (cleanPage === 'analytics' && typeof loadAnalytics === 'function') loadAnalytics();
    if (cleanPage === 'profile' && typeof loadUserProfile === 'function') loadUserProfile();
    if (cleanPage === 'friends') {
        if (typeof loadFriendsList === 'function') loadFriendsList();
        setupDirectoryDeduplicationObserver();
    }
    if (cleanPage === 'messenger') {
        document.body.classList.add('zynqra-messenger-active');
        if (typeof buildProMessengerUI === 'function') buildProMessengerUI();
        document.getElementById('messengerInboxView')?.classList.remove('hidden');
        document.getElementById('messengerActiveThreadView')?.classList.add('hidden');
        if (typeof renderProMessengerInbox === 'function') {
            renderProMessengerInbox();
        } else if (typeof loadMessengerContacts === 'function') {
            loadMessengerContacts();
        }
    }
    if (cleanPage === 'shorts' && typeof loadShortsFeed === 'function') loadShortsFeed(activeShortsPlaylist, targetStartShortId);
    if (cleanPage === 'downloads' && typeof loadOfflineDownloadsUI === 'function') loadOfflineDownloadsUI();
    if (cleanPage === 'notifications' && typeof loadNotificationsList === 'function') loadNotificationsList();
    if (cleanPage === 'monetization' && typeof initializeMonetizationHub === 'function') initializeMonetizationHub();
    if (cleanPage === 'settings-hub' && typeof renderSettingsAndSafetyHub === 'function') renderSettingsAndSafetyHub();
}
window.switchPage = switchPage;

// =========================================================================
// HEADER SEARCH ENGINE (SAFE DOM RENDERING + KEYBOARD + OVERLAY)
// =========================================================================
function performZynqraHeaderSearch(rawQuery, boxEl, hideOverlayOnSelect = false) {
    const query = String(rawQuery || '').trim().toLowerCase();
    if (!boxEl) return;

    if (!query) {
        boxEl.classList.add('hidden');
        boxEl.replaceChildren();
        return;
    }

    const videos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
    const users = Array.isArray(window.globalAllUsers) ? window.globalAllUsers : [];

    const matchedVideos = videos.filter(v =>
        !v.isFlagged &&
        v.status !== 'hidden_nsfw' &&
        v.visibility !== 'Private' && (
            String(v.title || '').toLowerCase().includes(query) ||
            String(v.creatorName || '').toLowerCase().includes(query) ||
            String(v.category || '').toLowerCase().includes(query)
        )
    ).slice(0, 6);

    const matchedCreators = users.filter(u =>
        String(u.name || '').toLowerCase().includes(query) ||
        String(u.email || '').toLowerCase().includes(query)
    ).slice(0, 4);

    boxEl.replaceChildren();

    if (matchedVideos.length === 0 && matchedCreators.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'p-3 text-xs text-gray-400';
        empty.textContent = `No results found for "${query}"`;
        boxEl.appendChild(empty);
        boxEl.classList.remove('hidden');
        return;
    }

    matchedCreators.forEach(creator => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'w-full p-2.5 flex items-center gap-3 hover:bg-dark-700 text-left border-b border-dark-700/60 cursor-pointer';

        const img = document.createElement('img');
        img.src = getSafeHrefUrl(creator.avatar) || 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe';
        img.className = 'w-8 h-8 rounded-full object-cover shrink-0';

        const meta = document.createElement('div');
        meta.className = 'min-w-0 flex-1';
        const nameEl = document.createElement('div');
        nameEl.className = 'text-xs font-bold text-white truncate';
        nameEl.textContent = creator.name || creator.email;
        const tagEl = document.createElement('div');
        tagEl.className = 'text-[10px] text-brand-cyan';
        tagEl.textContent = 'Creator Channel';

        meta.append(nameEl, tagEl);
        row.append(img, meta);
        row.onclick = () => {
            boxEl.classList.add('hidden');
            if (hideOverlayOnSelect) document.getElementById('mobileSearchOverlay')?.classList.add('hidden');
            if (typeof window.openExternalProfile === 'function') window.openExternalProfile(creator.email);
            else if (typeof window.openExternalProfileByEmail === 'function') window.openExternalProfileByEmail(creator.email);
        };
        boxEl.appendChild(row);
    });

    matchedVideos.forEach(vid => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'w-full p-2.5 flex items-center gap-3 hover:bg-dark-700 text-left border-b border-dark-700/60 cursor-pointer';

        const img = document.createElement('img');
        img.src = getSafeHrefUrl(vid.thumbnailUrl || vid.creatorAvatar) || 'https://picsum.photos/seed/vid/160/90';
        img.className = 'w-14 h-9 object-cover rounded shrink-0 bg-black';

        const meta = document.createElement('div');
        meta.className = 'min-w-0 flex-1';
        const titleEl = document.createElement('div');
        titleEl.className = 'text-xs font-bold text-white truncate';
        titleEl.textContent = vid.title || 'Untitled Video';
        const subEl = document.createElement('div');
        subEl.className = 'text-[10px] text-gray-400 truncate';
        subEl.textContent = vid.creatorName || 'Creator';

        meta.append(titleEl, subEl);
        row.append(img, meta);
        row.onclick = () => {
            boxEl.classList.add('hidden');
            if (hideOverlayOnSelect) document.getElementById('mobileSearchOverlay')?.classList.add('hidden');
            if (vid.aspectRatio === '9:16' && typeof window.openShortsAtVideo === 'function') {
                window.openShortsAtVideo(vid);
            } else if (typeof window.playVideoInline === 'function') {
                window.playVideoInline(vid);
            }
        };
        boxEl.appendChild(row);
    });

    boxEl.classList.remove('hidden');
}

function setupHeaderSearchEngine() {
    const header = document.getElementById('topHeaderNavbar') || document.querySelector('header');
    const searchToggle = document.getElementById('searchIconToggleBtn') || header?.querySelector('[data-search-toggle], .search-toggle-btn');
    const mobileOverlay = document.getElementById('mobileSearchOverlay');
    const closeMobileSearch = document.getElementById('closeMobileSearch');

    const desktopInput = document.getElementById('searchInput') || header?.querySelector('input[type="search"], input[placeholder*="Search" i]');
    const mobileInput = document.getElementById('mobileSearchInput') || mobileOverlay?.querySelector('input');

    const desktopBox = document.getElementById('searchSuggestions');
    const mobileBox = document.getElementById('mobileSearchSuggestions');

    const submitSearchToHome = (queryText, boxToHide) => {
        const q = String(queryText || '').trim().toLowerCase();
        if (boxToHide) boxToHide.classList.add('hidden');
        if (mobileOverlay) mobileOverlay.classList.add('hidden');

        switchPage('home');
        const grid = document.getElementById('videoGrid');
        const videos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
        if (!grid) return;

        if (!q) {
            if (typeof window.renderHomeFeed === 'function') window.renderHomeFeed(activeCategoryFilter || 'all');
            return;
        }

        const results = videos.filter(v =>
            !v.isFlagged &&
            v.status !== 'hidden_nsfw' &&
            v.visibility !== 'Private' && (
                String(v.title || '').toLowerCase().includes(q) ||
                String(v.creatorName || '').toLowerCase().includes(q) ||
                String(v.category || '').toLowerCase().includes(q)
            )
        );

        grid.className = 'grid grid-cols-1 gap-3';
        grid.replaceChildren();

        if (results.length === 0) {
            const p = document.createElement('p');
            p.className = 'text-gray-400 text-xs text-center py-10';
            p.textContent = `No videos found for "${queryText.trim()}".`;
            grid.appendChild(p);
            return;
        }

        results.forEach(video => {
            const card = document.createElement('div');
            card.className = 'video-card bg-dark-900 border border-dark-700/80 rounded-xl overflow-hidden hover:border-brand-cyan transition cursor-pointer flex flex-col sm:flex-row';

            const thumbWrap = document.createElement('div');
            thumbWrap.className = 'relative bg-black shrink-0 overflow-hidden';
            const img = document.createElement('img');
            img.src = getSafeHrefUrl(video.thumbnailUrl || video.creatorAvatar) || 'https://picsum.photos/seed/vid/320/180';
            img.className = 'w-full sm:w-64 aspect-video object-cover';
            thumbWrap.appendChild(img);

            const body = document.createElement('div');
            body.className = 'p-3.5 flex-1 space-y-1';
            const h3 = document.createElement('h3');
            h3.className = 'font-bold text-white text-xs sm:text-sm line-clamp-2';
            h3.textContent = video.title || 'Untitled Video';
            const sub = document.createElement('p');
            sub.className = 'text-[11px] text-gray-400';
            sub.textContent = video.creatorName || 'Creator';
            body.append(h3, sub);

            card.append(thumbWrap, body);
            card.onclick = () => {
                if (video.aspectRatio === '9:16' && typeof window.openShortsAtVideo === 'function') window.openShortsAtVideo(video);
                else if (typeof window.playVideoInline === 'function') window.playVideoInline(video);
            };
            grid.appendChild(card);
        });
    };

    if (searchToggle && mobileOverlay) {
        searchToggle.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            mobileOverlay.classList.remove('hidden');
            setTimeout(() => mobileInput?.focus(), 60);
        };
    }

    if (closeMobileSearch && mobileOverlay) {
        closeMobileSearch.onclick = () => mobileOverlay.classList.add('hidden');
    }

    if (desktopInput) {
        desktopInput.addEventListener('input', (e) => performZynqraHeaderSearch(e.target.value, desktopBox, false));
        desktopInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitSearchToHome(desktopInput.value, desktopBox);
            }
        });
    }

    if (mobileInput) {
        mobileInput.addEventListener('input', (e) => performZynqraHeaderSearch(e.target.value, mobileBox, true));
        mobileInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                submitSearchToHome(mobileInput.value, mobileBox);
            }
        });
    }

    header?.querySelectorAll('button[type="submit"], #searchSubmitBtn, .search-submit-btn').forEach(btn => {
        btn.onclick = (e) => {
            e.preventDefault();
            submitSearchToHome(desktopInput?.value || mobileInput?.value || '', desktopBox);
        };
    });

    document.addEventListener('click', (e) => {
        if (!e.target.closest('#searchInput, #searchSuggestions')) desktopBox?.classList.add('hidden');
        if (!e.target.closest('#mobileSearchInput, #mobileSearchSuggestions')) mobileBox?.classList.add('hidden');
    });
}

function setupNavigation() {
    document.querySelectorAll('.nav-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const page = link.getAttribute('data-page');
            if (page) switchPage(page);
        });
    });

    const resetHome = (e) => {
        if (e) e.preventDefault();
        const inlineWatchContainer = document.getElementById('inlineWatchContainer');
        const homeDefaultFeedView = document.getElementById('homeDefaultFeedView');
        const inlineVideoPlayer = document.getElementById('inlineVideoPlayer');
        if (inlineWatchContainer) inlineWatchContainer.classList.add('hidden');
        if (homeDefaultFeedView) homeDefaultFeedView.classList.remove('hidden');
        if (inlineVideoPlayer) {
            inlineVideoPlayer.pause();
            inlineVideoPlayer.currentTime = 0;
        }
        setPinnedLongPlayerHeaderMode(false);
        switchPage('home');
    };

    const bottomNavHome = document.getElementById('bottomNavHome');
    if (bottomNavHome) bottomNavHome.onclick = resetHome;

    const logoHome = document.getElementById('logoHome');
    if (logoHome) logoHome.onclick = resetHome;

    const bottomNavShorts = document.getElementById('bottomNavShorts');
    if (bottomNavShorts) bottomNavShorts.onclick = (e) => {
        e.preventDefault();
        activeShortsPlaylist = null;
        targetStartShortId = null;
        switchPage('shorts');
    };

    const bottomNavUpload = document.getElementById('bottomNavUpload');
    if (bottomNavUpload) bottomNavUpload.onclick = (e) => { e.preventDefault(); switchPage('upload'); };

    const bottomNavProfile = document.getElementById('bottomNavProfile');
    if (bottomNavProfile) bottomNavProfile.onclick = (e) => { e.preventDefault(); switchPage('profile'); };

    const bottomNavMessenger = document.getElementById('bottomNavMessenger');
    if (bottomNavMessenger) bottomNavMessenger.onclick = (e) => { e.preventDefault(); switchPage('messenger'); };

    const headerNotificationBtn = document.getElementById('headerNotificationBtn');
    if (headerNotificationBtn) headerNotificationBtn.onclick = () => switchPage('notifications');

    const headerCreatorsBtn = document.getElementById('headerCreatorsBtn');
    if (headerCreatorsBtn) headerCreatorsBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        switchPage('friends');
    };

    const headerProfileBtn = document.getElementById('headerProfileBtn') || document.getElementById('headerAccountBtn');
    if (headerProfileBtn) headerProfileBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        switchPage('profile');
    };

    const viewAllShortsBtn = document.getElementById('viewAllShortsBtn');
    if (viewAllShortsBtn) viewAllShortsBtn.onclick = () => {
        activeShortsPlaylist = null;
        targetStartShortId = null;
        switchPage('shorts');
    };

    const headerMessengerBtn = document.getElementById('headerMessengerBtn');
    if (headerMessengerBtn) headerMessengerBtn.onclick = () => switchPage('messenger');

    document.addEventListener('click', (e) => {
        const closePremBtn = e.target.closest('#closeZynqraPremiumModalBtn, [data-close-premium]');
        if (closePremBtn) {
            e.preventDefault();
            e.stopPropagation();
            closeZynqraPremiumModal();
            return;
        }

        const hamTrigger = e.target.closest('#hamburgerBtn, [data-toggle="sidebar"], .hamburger-btn');
        if (hamTrigger) {
            e.preventDefault();
            e.stopPropagation();
            toggleZynqraSidebar(false);
            return;
        }

        const creatorsTrigger = e.target.closest('#headerCreatorsBtn, [data-page="friends"], [aria-label*="creators" i], [title*="creators" i]');
        if (creatorsTrigger && !creatorsTrigger.closest('#sidebar')) {
            e.preventDefault();
            e.stopPropagation();
            switchPage('friends');
            return;
        }

        const profileTrigger = e.target.closest('#headerProfileBtn, #headerAccountBtn, [data-nav="profile"]');
        if (profileTrigger) {
            e.preventDefault();
            e.stopPropagation();
            switchPage('profile');
            return;
        }

        const sidebar = document.getElementById('sidebar');
        if (sidebar && window.innerWidth < 768 && !sidebar.classList.contains('-translate-x-full')) {
            if (!e.target.closest('#sidebar')) {
                toggleZynqraSidebar(true);
            }
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeZynqraPremiumModal();
    });

    setupHeaderSearchEngine();
    injectSidebarPremiumButton();
}
