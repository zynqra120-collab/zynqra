// =========================================================================
// 08-messenger-pro.js - Full-Screen Pro Messenger, Groups, Requests, Encryption & WebRTC Calls
// =========================================================================

// নেভবার ও হেডার পুরোপুরি লুকিয়ে মেসেঞ্জারকে ফুল-স্ক্রিন করার স্টাইল ইনজেক্টর
function ensureProMessengerFullscreenStyles() {
    if (document.getElementById('zynqraProMessengerFixCSS')) return;
    const style = document.createElement('style');
    style.id = 'zynqraProMessengerFixCSS';
    style.textContent = `
        body.zynqra-messenger-active #topHeaderNavbar,
        body.zynqra-messenger-active header,
        body.zynqra-messenger-active #bottomNavbar,
        body.zynqra-messenger-active nav.fixed.bottom-0,
        body.zynqra-messenger-active .bottom-nav {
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
            height: var(--zynqra-vv-height, 100dvh) !important;
            max-height: var(--zynqra-vv-height, 100dvh) !important;
            top: var(--zynqra-vv-top, 0px) !important;
            margin: 0 !important;
            padding: 0 !important;
            z-index: 9990 !important;
            background: #0b0f19 !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
        }
        @keyframes zynqraTypingPulse {
            0%, 60%, 100% { transform: translateY(0); opacity: 0.45; }
            30% { transform: translateY(-4px); opacity: 1; }
        }
        .zynqra-typing-bubble span {
            display: inline-block;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #00f2fe;
            margin: 0 2px;
            animation: zynqraTypingPulse 1.2s infinite ease-in-out;
        }
        .zynqra-typing-bubble span:nth-child(2) { animation-delay: 0.2s; }
        .zynqra-typing-bubble span:nth-child(3) { animation-delay: 0.4s; }
    `;
    document.head.appendChild(style);
}

// কীবোর্ড খুললেও হেডার উপরে স্থির রাখতে ও ইনপুট বার ঠিক কীবোর্ডের উপরে রাখতে VisualViewport ফিক্স
function attachProKeyboardViewportFix() {
    if (window._proVvAttached || !window.visualViewport) return;
    window._proVvAttached = true;
    const syncViewport = () => {
        const vv = window.visualViewport;
        if (!vv) return;
        document.documentElement.style.setProperty('--zynqra-vv-height', `${vv.height}px`);
        document.documentElement.style.setProperty('--zynqra-vv-top', `${vv.offsetTop || 0}px`);
        const msgBox = document.getElementById('proChatMessagesBox');
        if (msgBox && document.getElementById('messengerActiveThreadView')?.classList.contains('flex')) {
            requestAnimationFrame(() => { msgBox.scrollTop = msgBox.scrollHeight; });
        }
    };
    window.visualViewport.addEventListener('resize', syncViewport);
    window.visualViewport.addEventListener('scroll', syncViewport);
    syncViewport();
}

const PRO_BLOCKED_KEY = 'zynqra_pro_blocked_users_v1';
const PRO_PREFS_KEY = 'zynqra_pro_messenger_prefs_v1';
const PRO_LOCAL_REQ_KEY = 'zynqra_pending_requests_inbox_v1';
const PRO_ACCEPTED_BRIDGE_KEY = 'zynqra_accepted_requests_v1';
const PRO_24H_MS = 24 * 60 * 60 * 1000;
let _proMediaRecorder = null;
let _proAudioChunks = [];
let _proIsRecording = false;
let _proReplyTarget = null;
let _proReqBadgeUnsub1 = null;
let _proReqBadgeUnsub2 = null;
let _proCallFacingMode = 'user';

const PRO_CHAT_THEMES = {
    cyan:    { name: 'Cyan Neon',    mineBg: '#00f2fe', mineText: '#090d16', peerBg: '#1e293b', peerText: '#f8fafc', accent: '#00f2fe' },
    purple:  { name: 'Royal Purple', mineBg: '#8b5cf6', mineText: '#ffffff', peerBg: '#27203a', peerText: '#f5f3ff', accent: '#a78bfa' },
    emerald: { name: 'Emerald Mint', mineBg: '#10b981', mineText: '#052e16', peerBg: '#172a26', peerText: '#ecfdf5', accent: '#34d399' },
    coral:   { name: 'Sunset Coral', mineBg: '#f97316', mineText: '#ffffff', peerBg: '#2d211b', peerText: '#fff7ed', accent: '#fb923c' },
    rose:    { name: 'Rose Gold',    mineBg: '#ec4899', mineText: '#ffffff', peerBg: '#2e1b26', peerText: '#fdf2f8', accent: '#f472b6' },
    ocean:   { name: 'Ocean Blue',   mineBg: '#2563eb', mineText: '#ffffff', peerBg: '#17253d', peerText: '#eff6ff', accent: '#60a5fa' },
    amber:   { name: 'Amber Flame',  mineBg: '#f59e0b', mineText: '#1c1917', peerBg: '#2c2516', peerText: '#fffbeb', accent: '#fbbf24' }
};

function _proNormEmail(email) {
    return String(email || '').toLowerCase().trim();
}

// Lightweight End-to-End Message Encryption (Room-key XOR + Base64)
function _proEncryptMessage(plainText, keySeed) {
    try {
        const text = String(plainText || '');
        const key = String(keySeed || 'zynqra_default_key_v1');
        if (!text) return '';
        const utf8 = unescape(encodeURIComponent(text));
        let out = '';
        for (let i = 0; i < utf8.length; i++) {
            out += String.fromCharCode(utf8.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        }
        return 'enc::' + btoa(out);
    } catch (e) {
        return String(plainText || '');
    }
}

function _proDecryptMessage(cipherText, keySeed) {
    try {
        const raw = String(cipherText || '');
        if (!raw.startsWith('enc::')) return raw;
        const key = String(keySeed || 'zynqra_default_key_v1');
        const bin = atob(raw.slice(5));
        let out = '';
        for (let i = 0; i < bin.length; i++) {
            out += String.fromCharCode(bin.charCodeAt(i) ^ key.charCodeAt(i % key.length));
        }
        return decodeURIComponent(escape(out));
    } catch (e) {
        return String(cipherText || '');
    }
}

function _proTimestampMs(ts) {
    if (!ts) return 0;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
    if (typeof ts === 'number') return ts;
    return 0;
}

function _proIsWithin24h(ts) {
    const ms = _proTimestampMs(ts);
    if (!ms) return true;
    return (Date.now() - ms) <= PRO_24H_MS;
}

function _proSyncAcceptedBridge(myEmail, peerEmail, add) {
    try {
        const me = _proNormEmail(myEmail);
        const peer = _proNormEmail(peerEmail);
        if (!me || !peer) return;
        const raw = JSON.parse(localStorage.getItem(PRO_ACCEPTED_BRIDGE_KEY) || '{}');
        const setObj = new Set((Array.isArray(raw?.[me]) ? raw[me] : []).map(_proNormEmail).filter(Boolean));
        if (add) setObj.add(peer);
        else setObj.delete(peer);
        raw[me] = Array.from(setObj);
        localStorage.setItem(PRO_ACCEPTED_BRIDGE_KEY, JSON.stringify(raw));

        const reqRaw = JSON.parse(localStorage.getItem('zynqra_requested_map_v1') || '{}');
        const reqSet = new Set((Array.isArray(reqRaw?.[me]) ? reqRaw[me] : []).map(_proNormEmail).filter(Boolean));
        reqSet.delete(peer);
        reqRaw[me] = Array.from(reqSet);
        localStorage.setItem('zynqra_requested_map_v1', JSON.stringify(reqRaw));
    } catch (e) {}
}

function _proGetBlockedSet(myEmail) {
    try {
        const me = _proNormEmail(myEmail);
        const raw = JSON.parse(localStorage.getItem(PRO_BLOCKED_KEY) || '{}');
        const list = Array.isArray(raw?.[me]) ? raw[me] : [];
        const setObj = new Set(list.map(_proNormEmail).filter(Boolean));
        const bridgeRaw = JSON.parse(localStorage.getItem('zynqra_blocked_requests_v1') || '{}');
        const bridgeList = Array.isArray(bridgeRaw?.[me]) ? bridgeRaw[me] : [];
        bridgeList.forEach(e => { if (_proNormEmail(e)) setObj.add(_proNormEmail(e)); });
        return setObj;
    } catch (e) {
        return new Set();
    }
}

function _proSaveBlockedSet(myEmail, setObj) {
    try {
        const me = _proNormEmail(myEmail);
        if (!me) return;
        const raw = JSON.parse(localStorage.getItem(PRO_BLOCKED_KEY) || '{}');
        raw[me] = Array.from(setObj);
        localStorage.setItem(PRO_BLOCKED_KEY, JSON.stringify(raw));
        const bridgeRaw = JSON.parse(localStorage.getItem('zynqra_blocked_requests_v1') || '{}');
        bridgeRaw[me] = Array.from(setObj);
        localStorage.setItem('zynqra_blocked_requests_v1', JSON.stringify(bridgeRaw));
    } catch (e) {}
}

function _proGetPrefs(myEmail) {
    try {
        const me = _proNormEmail(myEmail);
        const raw = JSON.parse(localStorage.getItem(PRO_PREFS_KEY) || '{}');
        const p = raw?.[me] || {};
        return {
            activeStatus: p.activeStatus !== false,
            safetyFilter: p.safetyFilter !== false,
            blockUnknownRequests: p.blockUnknownRequests === true,
            theme: PRO_CHAT_THEMES[p.theme] ? p.theme : 'cyan',
            storyPrivacy: ['all', 'custom_allow', 'hide_from'].includes(p.storyPrivacy) ? p.storyPrivacy : 'all',
            storyAllowList: Array.isArray(p.storyAllowList) ? p.storyAllowList.map(_proNormEmail).filter(Boolean) : [],
            storyHideList: Array.isArray(p.storyHideList) ? p.storyHideList.map(_proNormEmail).filter(Boolean) : []
        };
    } catch (e) {
        return { activeStatus: true, safetyFilter: true, blockUnknownRequests: false, theme: 'cyan', storyPrivacy: 'all', storyAllowList: [], storyHideList: [] };
    }
}

function _proSavePrefs(myEmail, prefs) {
    try {
        const me = _proNormEmail(myEmail);
        if (!me) return;
        const raw = JSON.parse(localStorage.getItem(PRO_PREFS_KEY) || '{}');
        raw[me] = prefs;
        localStorage.setItem(PRO_PREFS_KEY, JSON.stringify(raw));
    } catch (e) {}
}

function _proCanViewStory(story, viewerEmail) {
    const viewer = _proNormEmail(viewerEmail);
    const owner = _proNormEmail(story?.email);
    if (!viewer || !owner) return false;
    if (viewer === owner) return true;
    const privacy = story?.privacy || 'all';
    if (privacy === 'custom_allow') {
        const allowed = Array.isArray(story?.allowedViewers) ? story.allowedViewers.map(_proNormEmail) : [];
        return allowed.includes(viewer);
    }
    if (privacy === 'hide_from') {
        const hidden = Array.isArray(story?.hiddenFrom) ? story.hiddenFrom.map(_proNormEmail) : [];
        return !hidden.includes(viewer);
    }
    return true;
}

function _proReadLocalInboxRequests(myEmail) {
    try {
        const me = _proNormEmail(myEmail);
        const raw = JSON.parse(localStorage.getItem(PRO_LOCAL_REQ_KEY) || '{}');
        return Array.isArray(raw?.[me]) ? raw[me] : [];
    } catch (e) {
        return [];
    }
}

function _proUpdateLocalInboxRequest(myEmail, peerEmail, nextStatusOrDelete) {
    try {
        const me = _proNormEmail(myEmail);
        const peer = _proNormEmail(peerEmail);
        const raw = JSON.parse(localStorage.getItem(PRO_LOCAL_REQ_KEY) || '{}');
        const list = Array.isArray(raw?.[me]) ? raw[me] : [];
        if (nextStatusOrDelete === 'delete') {
            raw[me] = list.filter(r => _proNormEmail(r?.fromEmail || r?.senderEmail) !== peer);
        } else {
            raw[me] = list.map(r => _proNormEmail(r?.fromEmail || r?.senderEmail) === peer
                ? { ...r, status: nextStatusOrDelete }
                : r
            );
        }
        localStorage.setItem(PRO_LOCAL_REQ_KEY, JSON.stringify(raw));
    } catch (e) {}
}

function _proEscapeHtml(val) {
    if (typeof sanitizeHTML === 'function') return sanitizeHTML(val);
    return String(val || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function _proEscapeAttr(val) {
    if (typeof escapeAttr === 'function') return escapeAttr(val);
    return _proEscapeHtml(val);
}

function _proSafeUrl(url, fallback) {
    if (typeof safeUrl === 'function') return safeUrl(url, fallback);
    const s = String(url || '').trim();
    return /^https?:\/\//i.test(s) ? s : fallback;
}

function _proIsSafeMedia(url) {
    if (typeof isSafeMediaUrl === 'function') return isSafeMediaUrl(url);
    const s = String(url || '').trim();
    return /^https?:\/\/|^blob:/i.test(s);
}

function _proFormatText(text) {
    if (typeof formatTextWithLinks === 'function') return formatTextWithLinks(text);
    return _proEscapeHtml(text);
}

function _proOpenProfile(targetEmail) {
    const clean = _proNormEmail(targetEmail);
    const activeAuth = firebase.auth().currentUser || currentUser;
    const myEmail = _proNormEmail(activeAuth?.email);
    document.body.classList.remove('zynqra-messenger-active');
    if (clean && myEmail && clean === myEmail) {
        if (typeof switchPage === 'function') switchPage('profile');
    } else if (clean && typeof window.openExternalProfileByEmail === 'function') {
        window.openExternalProfileByEmail(clean);
    } else if (typeof switchPage === 'function') {
        switchPage('profile');
    }
}

// =========================================================================
// 1. MESSAGE REQUESTS SYNC & BADGES
// =========================================================================
function syncFirestoreMessageRequests(myEmail) {
    if (!myEmail) return;
    const me = _proNormEmail(myEmail);
    if (_proReqBadgeUnsub1) { _proReqBadgeUnsub1(); _proReqBadgeUnsub1 = null; }
    if (_proReqBadgeUnsub2) { _proReqBadgeUnsub2(); _proReqBadgeUnsub2 = null; }
    _proReqBadgeUnsub1 = db.collection("message_requests")
        .where("receiverEmail", "==", me)
        .onSnapshot(() => updateMessengerRequestBadges(), () => {});
    _proReqBadgeUnsub2 = db.collection("messageRequests")
        .where("toEmail", "==", me)
        .onSnapshot(() => updateMessengerRequestBadges(), () => {});
}

function updateMessengerRequestBadges() {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) return;
    const me = _proNormEmail(activeAuthUser.email);
    const blockedSet = _proGetBlockedSet(me);
    const uniqueSenders = new Set();

    _proReadLocalInboxRequests(me).forEach(r => {
        const s = _proNormEmail(r?.fromEmail || r?.senderEmail);
        if (r?.status === 'pending' && s && !blockedSet.has(s)) {
            uniqueSenders.add(s);
        }
    });

    const applyBadge = () => {
        const badge = document.getElementById('proMsgReqBadge');
        const settBadge = document.getElementById('settReqCountBadge');
        const countStr = String(uniqueSenders.size);
        if (badge) {
            badge.innerText = countStr;
            badge.classList.toggle('hidden', uniqueSenders.size === 0);
        }
        if (settBadge) {
            settBadge.innerText = countStr;
            settBadge.classList.toggle('hidden', uniqueSenders.size === 0);
        }
    };

    applyBadge();

    db.collection("message_requests")
        .where("receiverEmail", "==", me)
        .where("status", "==", "pending")
        .get()
        .then((snap) => {
            snap.forEach(d => {
                const s = _proNormEmail(d.data()?.senderEmail);
                if (s && !blockedSet.has(s)) uniqueSenders.add(s);
            });
            applyBadge();
        }).catch(applyBadge);

    db.collection("messageRequests")
        .where("toEmail", "==", me)
        .where("status", "==", "pending")
        .get()
        .then((snap) => {
            snap.forEach(d => {
                const s = _proNormEmail(d.data()?.fromEmail);
                if (s && !blockedSet.has(s)) uniqueSenders.add(s);
            });
            applyBadge();
        }).catch(applyBadge);
}

// =========================================================================
// 2. PRO MESSENGER FULL-SCREEN UI BUILDER
// =========================================================================
function buildProMessengerUI() {
    ensureProMessengerFullscreenStyles();
    attachProKeyboardViewportFix();
    const pageMessenger = document.getElementById('page-messenger');
    if (!pageMessenger || pageMessenger.dataset.proBuilt === 'true') return;
    pageMessenger.dataset.proBuilt = 'true';

    pageMessenger.innerHTML = `
        <!-- 1. INBOX VIEW -->
        <div id="messengerInboxView" class="flex flex-col w-full h-full bg-[#0b0f19] text-white overflow-hidden">
            <div class="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#0f172a] shrink-0">
                <div class="flex items-center space-x-3">
                    <button type="button" id="msgBackHomeBtn" class="w-9 h-9 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer transition" title="Back to Home">
                        <i class="fa-solid fa-house text-sm text-brand-cyan"></i>
                    </button>
                    <h1 class="text-lg font-black tracking-tight text-white">Messenger</h1>
                </div>
                <div class="flex items-center space-x-2">
                    <button type="button" id="proHeaderSearchToggleBtn" class="w-9 h-9 rounded-full bg-dark-800 hover:bg-brand-cyan hover:text-dark-950 text-white flex items-center justify-center cursor-pointer transition" title="Search">
                        <i class="fa-solid fa-magnifying-glass text-sm"></i>
                    </button>
                    <button type="button" id="proCreateGroupBtn" class="px-3 h-9 rounded-full bg-brand-cyan/20 hover:bg-brand-cyan hover:text-dark-950 text-brand-cyan border border-brand-cyan/40 flex items-center space-x-1.5 cursor-pointer transition text-xs font-bold" title="Create Group">
                        <i class="fa-solid fa-user-group text-xs"></i><span>Group</span>
                    </button>
                    <button type="button" id="proMsgSettingsBtn" class="relative w-9 h-9 rounded-full bg-dark-800 hover:bg-brand-cyan hover:text-dark-950 text-white flex items-center justify-center cursor-pointer transition" title="Message Requests & Settings">
                        <i class="fa-solid fa-gear text-sm"></i>
                        <span id="proMsgReqBadge" class="hidden absolute -top-1 -right-1 bg-red-600 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full">0</span>
                    </button>
                </div>
            </div>

            <!-- Header Search Drawer (Toggleable with ×) -->
            <div id="proHeaderSearchDrawer" class="hidden px-4 py-2.5 bg-[#0f172a] border-b border-white/10 shrink-0">
                <div class="flex items-center bg-dark-800 border border-brand-cyan/40 rounded-full px-3.5 py-2 gap-2">
                    <i class="fa-solid fa-magnifying-glass text-brand-cyan text-xs"></i>
                    <input type="text" id="proInboxSearchInput" placeholder="Search friends, groups, or emails..." class="bg-transparent text-white text-xs w-full outline-none">
                    <button type="button" id="proHeaderSearchCloseBtn" aria-label="Close Search" class="w-6 h-6 rounded-full bg-white/10 hover:bg-red-500/30 text-white flex items-center justify-center cursor-pointer text-xs font-black">×</button>
                </div>
            </div>

            <!-- Notes & Stories Strip -->
            <div id="proNotesStoriesBar" class="flex items-center space-x-2.5 px-4 py-2.5 overflow-x-auto border-b border-white/5 bg-[#0d1322] shrink-0"></div>

            <!-- Active Friends Strip (Own Profile first + floating Note bubbles) -->
            <div id="proActiveFriendsBar" class="flex items-end space-x-3 px-4 pt-5 pb-3 overflow-x-auto border-b border-white/5 shrink-0"></div>

            <!-- Conversations & Groups List -->
            <div id="proMessengerThreadsList" class="flex-1 overflow-y-auto divide-y divide-white/5 pb-6"></div>
        </div>

        <!-- 2. ACTIVE CHAT THREAD VIEW (FIXED HEADER + CLICKABLE PROFILE + SCROLLABLE MESSAGES + AUDIO/VIDEO/⋮) -->
        <div id="messengerActiveThreadView" class="hidden flex-col w-full h-full bg-[#0b0f19] text-white overflow-hidden">
            <div class="relative flex items-center justify-between px-3 py-2.5 border-b border-white/10 bg-[#0f172a] shrink-0 z-20">
                <div class="flex items-center space-x-2.5 min-w-0">
                    <button type="button" id="proBackToInboxBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer shrink-0">
                        <i class="fa-solid fa-chevron-left text-sm"></i>
                    </button>
                    <button type="button" id="proThreadHeaderProfileBtn" class="flex items-center space-x-2.5 min-w-0 text-left cursor-pointer hover:opacity-90 transition">
                        <img id="proThreadAvatar" src="https://picsum.photos/seed/user/100/100" class="w-10 h-10 rounded-full object-cover border border-brand-cyan shrink-0">
                        <div class="min-w-0">
                            <h3 id="proThreadName" class="text-[15px] font-bold text-white truncate">User</h3>
                            <p id="proThreadStatus" class="text-[11px] text-emerald-400 font-semibold truncate">Active now</p>
                        </div>
                    </button>
                </div>
                <div class="flex items-center space-x-1.5 shrink-0">
                    <button type="button" id="proStartAudioCallBtn" class="w-9 h-9 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-white flex items-center justify-center cursor-pointer transition" title="Audio Call">
                        <i class="fa-solid fa-phone text-xs"></i>
                    </button>
                    <button type="button" id="proStartVideoCallBtn" class="w-9 h-9 rounded-full bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-dark-950 flex items-center justify-center cursor-pointer transition" title="Video Call">
                        <i class="fa-solid fa-video text-xs"></i>
                    </button>
                    <button type="button" id="proThreadMoreBtn" class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer transition" title="More Options" aria-label="More Options">
                        <i class="fa-solid fa-ellipsis-vertical text-sm"></i>
                    </button>
                </div>

                <!-- 3-Dot Pro Menu Dropdown -->
                <div id="proThreadMoreMenu" class="hidden absolute right-3 top-14 w-48 rounded-2xl bg-[#111827] border border-white/15 shadow-2xl p-1.5 z-50 space-y-1">
                    <button type="button" id="proMenuBlockBtn" class="w-full text-left px-3 py-2 rounded-xl hover:bg-red-500/20 text-red-300 text-xs font-bold flex items-center gap-2 cursor-pointer">
                        <i class="fa-solid fa-ban"></i><span>Block User</span>
                    </button>
                    <button type="button" id="proMenuClearChatBtn" class="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 text-gray-200 text-xs font-bold flex items-center gap-2 cursor-pointer">
                        <i class="fa-solid fa-broom text-amber-300"></i><span>Clear Chat</span>
                    </button>
                    <button type="button" id="proMenuSettingsBtn" class="w-full text-left px-3 py-2 rounded-xl hover:bg-white/10 text-cyan-300 text-xs font-bold flex items-center gap-2 cursor-pointer">
                        <i class="fa-solid fa-gear"></i><span>Chat Settings</span>
                    </button>
                </div>
            </div>

            <!-- Incoming Request Banner -->
            <div id="proIncomingRequestBanner" class="hidden bg-[#111827] border-b border-white/10 p-3 text-center space-y-2 shrink-0">
                <p class="text-xs text-gray-300">Accept so this user can message and call you directly.</p>
                <div class="grid grid-cols-3 gap-2 max-w-sm mx-auto">
                    <button type="button" id="proReqBlockBtn" class="bg-dark-800 text-red-400 font-bold py-1.5 rounded-xl text-xs cursor-pointer">Block</button>
                    <button type="button" id="proReqDeleteBtn" class="bg-dark-800 text-gray-200 font-bold py-1.5 rounded-xl text-xs cursor-pointer">Delete</button>
                    <button type="button" id="proReqAcceptBtn" class="bg-brand-cyan text-dark-950 font-black py-1.5 rounded-xl text-xs cursor-pointer">Accept</button>
                </div>
            </div>

            <!-- Messages Feed (Flex-1 Scrollable) -->
            <div id="proChatMessagesBox" class="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 space-y-3.5"></div>

            <!-- Live Typing Indicator -->
            <div id="proTypingIndicatorBar" class="hidden px-4 py-1.5 flex items-center space-x-2 text-xs text-brand-cyan shrink-0">
                <div class="bg-dark-800 border border-white/10 px-3 py-1.5 rounded-full flex items-center space-x-1.5">
                    <span id="proTypingUserName" class="text-[11px] font-bold text-gray-300">Typing...</span>
                    <div class="zynqra-typing-bubble flex items-center"><span></span><span></span><span></span></div>
                </div>
            </div>

            <!-- Reply Preview Bar -->
            <div id="proReplyPreviewBar" class="hidden px-3 py-2 bg-[#111827] border-t border-brand-cyan/30 flex items-center justify-between gap-2 shrink-0">
                <div class="min-w-0">
                    <p class="text-[10px] font-bold text-brand-cyan">Replying to <span id="proReplyAuthor">User</span></p>
                    <p id="proReplySnippet" class="text-[11px] text-gray-300 truncate"></p>
                </div>
                <button type="button" id="proCancelReplyBtn" class="w-6 h-6 rounded-full bg-white/10 text-white text-xs font-black cursor-pointer shrink-0">×</button>
            </div>

            <!-- Emoji Picker Bar -->
            <div id="proEmojiPickerBar" class="hidden px-3 py-2 bg-[#0f172a] border-t border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
                ${['👍','❤️','😂','😮','😢','🙏','😀','😍','🥰','😎','🔥','👏','🎉','🤔','💯','🤝'].map(em => `
                    <button type="button" class="pro-emoji-item text-lg hover:scale-125 transition cursor-pointer" data-emoji="${em}">${em}</button>
                `).join('')}
            </div>

            <!-- Quick Greeting Chips -->
            <div class="flex items-center space-x-2 px-3 py-1.5 overflow-x-auto shrink-0 border-t border-white/5">
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">Assalamu Alaikum 🤝</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">How are you?</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">Hey 👋</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-red-400 text-xs px-2.5 py-1 rounded-full cursor-pointer">❤️</button>
            </div>

            <!-- Message Input Bar (Auto-expanding clean composer with > toggle) -->
            <form id="proChatSendForm" class="flex items-center gap-1.5 px-2.5 py-2 bg-[#0f172a] border-t border-white/10 shrink-0 w-full min-w-0">
                <input type="file" id="proChatMediaFile" accept="image/*,video/*" class="hidden">
                <button type="button" id="proExpandToolsBtn" class="hidden w-8 h-8 rounded-full bg-dark-800 hover:bg-dark-700 text-brand-cyan flex items-center justify-center cursor-pointer shrink-0" title="Show Tools">
                    <i class="fa-solid fa-chevron-right text-xs"></i>
                </button>
                <div id="proComposerToolsGroup" class="flex items-center gap-1 shrink-0 transition-all">
                    <button type="button" id="proChatEmojiBtn" class="w-8 h-8 rounded-full bg-dark-800 hover:bg-dark-700 text-amber-300 flex items-center justify-center cursor-pointer shrink-0" title="Emoji">
                        <i class="fa-regular fa-face-smile text-xs"></i>
                    </button>
                    <button type="button" id="proChatAttachMediaBtn" class="w-8 h-8 rounded-full bg-dark-800 hover:bg-dark-700 text-brand-cyan flex items-center justify-center cursor-pointer shrink-0" title="Attach Media">
                        <i class="fa-solid fa-image text-xs"></i>
                    </button>
                    <button type="button" id="proChatVoiceBtn" class="w-8 h-8 rounded-full bg-dark-800 hover:bg-dark-700 text-emerald-400 flex items-center justify-center cursor-pointer shrink-0" title="Record Voice">
                        <i class="fa-solid fa-microphone text-xs"></i>
                    </button>
                </div>
                <input type="text" id="proChatMessageInput" placeholder="Type a message..." autocomplete="off" class="flex-1 min-w-0 bg-dark-800 border border-white/10 rounded-full px-4 py-2.5 text-[13px] text-white outline-none focus:border-brand-cyan transition-all">
                <button type="submit" id="proChatSubmitBtn" class="bg-brand-cyan hover:bg-cyan-400 text-dark-950 font-black px-3.5 py-2 rounded-full text-xs cursor-pointer shrink-0 transition whitespace-nowrap">
                    Send
                </button>
            </form>
        </div>
    `;

    // Back to Home button
    document.getElementById('msgBackHomeBtn').onclick = () => {
        document.body.classList.remove('zynqra-messenger-active');
        switchPage('home');
    };

    // Header Profile Icon click -> Own or External Profile
    document.getElementById('proThreadHeaderProfileBtn').onclick = () => {
        if (window._proActivePeer?.email) {
            _proOpenProfile(window._proActivePeer.email);
        }
    };

    // Auto-expand composer when typing
    const msgInput = document.getElementById('proChatMessageInput');
    const toolsGroup = document.getElementById('proComposerToolsGroup');
    const expandBtn = document.getElementById('proExpandToolsBtn');
    const collapseTools = () => {
        toolsGroup?.classList.add('hidden');
        expandBtn?.classList.remove('hidden');
    };
    const showTools = () => {
        toolsGroup?.classList.remove('hidden');
        expandBtn?.classList.add('hidden');
    };
    expandBtn.onclick = () => showTools();
    msgInput.addEventListener('focus', () => {
        if (msgInput.value.trim().length > 0) collapseTools();
    });
    msgInput.addEventListener('input', () => {
        if (msgInput.value.length > 0) collapseTools();
        else showTools();
    });

    // Header Search Drawer Toggle & Close (×)
    const searchDrawer = document.getElementById('proHeaderSearchDrawer');
    const searchInput = document.getElementById('proInboxSearchInput');
    document.getElementById('proHeaderSearchToggleBtn').onclick = () => {
        searchDrawer.classList.toggle('hidden');
        if (!searchDrawer.classList.contains('hidden')) searchInput.focus();
    };
    document.getElementById('proHeaderSearchCloseBtn').onclick = () => {
        searchInput.value = '';
        searchDrawer.classList.add('hidden');
        renderProMessengerInbox('');
    };
    searchInput.addEventListener('input', (e) => renderProMessengerInbox(e.target.value.toLowerCase().trim()));

    document.getElementById('proCreateGroupBtn').onclick = () => openCreateGroupModal();
    document.getElementById('proMsgSettingsBtn').onclick = () => openProMessagingSettings();

    // Cancel reply
    document.getElementById('proCancelReplyBtn').onclick = () => {
        _proReplyTarget = null;
        document.getElementById('proReplyPreviewBar')?.classList.add('hidden');
    };

    // 3-Dot More Menu in Active Thread
    const moreMenu = document.getElementById('proThreadMoreMenu');
    document.getElementById('proThreadMoreBtn').onclick = (ev) => {
        ev.stopPropagation();
        moreMenu.classList.toggle('hidden');
    };
    document.addEventListener('click', (ev) => {
        if (!ev.target.closest('#proThreadMoreMenu') && !ev.target.closest('#proThreadMoreBtn')) {
            moreMenu?.classList.add('hidden');
        }
    });

    document.getElementById('proMenuBlockBtn').onclick = async () => {
        moreMenu.classList.add('hidden');
        if (!window._proActivePeer?.email) return;
        await proBlockUser(window._proActivePeer.email);
        document.getElementById('proBackToInboxBtn').click();
    };
    document.getElementById('proMenuClearChatBtn').onclick = async () => {
        moreMenu.classList.add('hidden');
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth) return;
        const myEmail = _proNormEmail(activeAuth.email);
        if (window._proActivePeer?.email) {
            const roomId = [myEmail, _proNormEmail(window._proActivePeer.email)].sort().join('_');
            const snap = await db.collection("messages").where("roomId", "==", roomId).get().catch(() => null);
            if (snap) await Promise.all(snap.docs.map(d => d.ref.delete().catch(() => {})));
            showToast('Chat cleared.');
        } else if (window._proActiveGroup?.id) {
            const snap = await db.collection("group_messages").where("groupId", "==", window._proActiveGroup.id).get().catch(() => null);
            if (snap) await Promise.all(snap.docs.map(d => d.ref.delete().catch(() => {})));
            showToast('Group chat cleared.');
        }
    };
    document.getElementById('proMenuSettingsBtn').onclick = () => {
        moreMenu.classList.add('hidden');
        openProMessagingSettings();
    };

    // Audio & Video Call Triggers
    document.getElementById('proStartAudioCallBtn').onclick = () => {
        if (!window._proActivePeer) { showToast('Open a friend chat to start an audio call.', 'error'); return; }
        startWebRTCCall(window._proActivePeer, 'audio');
    };
    document.getElementById('proStartVideoCallBtn').onclick = () => {
        if (!window._proActivePeer) { showToast('Open a friend chat to start a video call.', 'error'); return; }
        startWebRTCCall(window._proActivePeer, 'video');
    };

    document.getElementById('proBackToInboxBtn').onclick = () => {
        if (window._proChatUnsub) { window._proChatUnsub(); window._proChatUnsub = null; }
        if (window._proTypingUnsub) { window._proTypingUnsub(); window._proTypingUnsub = null; }
        window._proActivePeer = null;
        window._proActiveGroup = null;
        _proReplyTarget = null;
        document.getElementById('proReplyPreviewBar')?.classList.add('hidden');
        document.getElementById('messengerActiveThreadView').classList.add('hidden');
        document.getElementById('messengerInboxView').classList.remove('hidden');
        renderProMessengerInbox();
    };

    // Emoji picker toggle & insert
    const emojiBar = document.getElementById('proEmojiPickerBar');
    document.getElementById('proChatEmojiBtn').onclick = () => emojiBar.classList.toggle('hidden');
    emojiBar.querySelectorAll('.pro-emoji-item').forEach(btn => {
        btn.onclick = () => {
            msgInput.value = (msgInput.value || '') + btn.getAttribute('data-emoji');
            collapseTools();
            msgInput.focus();
        };
    });

    // Voice recording button
    document.getElementById('proChatVoiceBtn').onclick = async () => {
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth || (!window._proActivePeer && !window._proActiveGroup)) return;
        const voiceBtn = document.getElementById('proChatVoiceBtn');

        if (!_proIsRecording) {
            try {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                _proAudioChunks = [];
                _proMediaRecorder = new MediaRecorder(stream);
                _proMediaRecorder.ondataavailable = (ev) => { if (ev.data.size > 0) _proAudioChunks.push(ev.data); };
                _proMediaRecorder.onstop = async () => {
                    stream.getTracks().forEach(t => t.stop());
                    const blob = new Blob(_proAudioChunks, { type: 'audio/webm' });
                    const file = new File([blob], `voice_${Date.now()}.webm`, { type: 'audio/webm' });
                    showToast('Sending voice note...');
                    const url = typeof uploadMediaToCloudflareR2 === 'function'
                        ? await uploadMediaToCloudflareR2(file, 'chat_voice')
                        : URL.createObjectURL(blob);
                    const myEmail = _proNormEmail(activeAuth.email);
                    const myName = currentUser?.name || activeAuth.displayName || 'User';
                    const myAvatar = _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
                    if (window._proActiveGroup) {
                        await db.collection("group_messages").add({
                            groupId: window._proActiveGroup.id, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                            type: 'audio', mediaUrl: url, text: '', timestamp: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    } else {
                        const peerEmail = _proNormEmail(window._proActivePeer.email);
                        const roomId = [myEmail, peerEmail].sort().join('_');
                        await db.collection("messages").add({
                            roomId, sender: myEmail, senderName: myName, senderAvatar: myAvatar, receiver: peerEmail,
                            participants: [myEmail, peerEmail],
                            type: 'audio', mediaUrl: url, text: '', seen: false, timestamp: firebase.firestore.FieldValue.serverTimestamp()
                        });
                    }
                };
                _proMediaRecorder.start();
                _proIsRecording = true;
                voiceBtn.classList.add('bg-red-600', 'text-white');
                showToast('Recording voice... tap mic again to send.');
            } catch (e) {
                showToast('Microphone permission denied.', 'error');
            }
        } else {
            _proIsRecording = false;
            voiceBtn.classList.remove('bg-red-600', 'text-white');
            if (_proMediaRecorder && _proMediaRecorder.state !== 'inactive') _proMediaRecorder.stop();
        }
    };

    document.querySelectorAll('.pro-quick-chip').forEach(chip => {
        chip.onclick = () => {
            const inp = document.getElementById('proChatMessageInput');
            if (inp) {
                inp.value = chip.textContent.trim();
                document.getElementById('proChatSendForm').dispatchEvent(new Event('submit', { cancelable: true }));
            }
        };
    });

    let proTypingTimer = null;
    msgInput.addEventListener('input', () => {
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth || (!window._proActivePeer && !window._proActiveGroup)) return;
        const myEmail = _proNormEmail(activeAuth.email);
        const safeMyKey = myEmail.replace(/[.@]/g, '_');
        const roomId = window._proActiveGroup ? `group_${window._proActiveGroup.id}` : [myEmail, window._proActivePeer.email].sort().join('_');

        db.collection("typing_status").doc(roomId).set({
            [safeMyKey]: true,
            [`name_${safeMyKey}`]: currentUser?.name || 'Someone'
        }, { merge: true }).catch(() => {});
        clearTimeout(proTypingTimer);
        proTypingTimer = setTimeout(() => {
            db.collection("typing_status").doc(roomId).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});
        }, 2000);
    });

    document.getElementById('proChatSendForm').onsubmit = async (e) => {
        e.preventDefault();
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
        const rawText = msgInput.value.trim();
        const safePlain = _proEscapeHtml(rawText);
        if (!safePlain || (typeof containsNSFWText === 'function' && containsNSFWText(safePlain))) return;

        const myEmail = _proNormEmail(activeAuth.email);
        const safeMyKey = myEmail.replace(/[.@]/g, '_');
        const myName = currentUser?.name || activeAuth.displayName || myEmail.split('@')[0];
        const myAvatar = _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
        const replyData = _proReplyTarget ? { id: _proReplyTarget.id, senderName: _proReplyTarget.senderName, text: _proReplyTarget.text } : null;

        msgInput.value = '';
        showTools();
        emojiBar.classList.add('hidden');
        _proReplyTarget = null;
        document.getElementById('proReplyPreviewBar')?.classList.add('hidden');

        if (window._proActiveGroup) {
            const grpId = window._proActiveGroup.id;
            const encryptedText = _proEncryptMessage(safePlain, `group_${grpId}`);
            db.collection("typing_status").doc(`group_${grpId}`).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});
            await db.collection("group_messages").add({
                groupId: grpId, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                type: 'text', text: encryptedText, encrypted: true, replyTo: replyData, timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else if (window._proActivePeer) {
            const peerEmail = _proNormEmail(window._proActivePeer.email);
            const blockedSet = _proGetBlockedSet(myEmail);
            if (blockedSet.has(peerEmail)) {
                showToast('You blocked this user. Unblock in Settings to send messages.', 'error');
                return;
            }
            const roomId = [myEmail, peerEmail].sort().join('_');
            const encryptedText = _proEncryptMessage(safePlain, roomId);
            db.collection("typing_status").doc(roomId).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});

            await db.collection("messages").add({
                roomId, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                receiver: peerEmail, participants: [myEmail, peerEmail],
                type: 'text', text: encryptedText, encrypted: true, replyTo: replyData, seen: false, timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });

            const reqRef = db.collection("message_requests").doc(roomId);
            const reqSnap = await reqRef.get().catch(() => null);
            if (!reqSnap || !reqSnap.exists) {
                await reqRef.set({
                    users: [myEmail, peerEmail], senderEmail: myEmail, senderName: myName, senderAvatar: myAvatar,
                    receiverEmail: peerEmail, status: 'pending', lastText: safePlain, timestamp: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {});
            }
        }
    };

    const mediaBtn = document.getElementById('proChatAttachMediaBtn');
    const mediaInp = document.getElementById('proChatMediaFile');
    mediaBtn.onclick = () => mediaInp.click();
    mediaInp.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth || (!window._proActivePeer && !window._proActiveGroup)) return;

        showToast('Uploading attachment...');
        const url = await uploadMediaToCloudflareR2(file, 'chat_media');
        const myEmail = _proNormEmail(activeAuth.email);
        const myName = currentUser?.name || activeAuth.displayName || 'User';
        const myAvatar = _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
        const mediaType = file.type.startsWith('video/') ? 'video' : 'image';

        if (window._proActiveGroup) {
            await db.collection("group_messages").add({
                groupId: window._proActiveGroup.id, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                type: mediaType, mediaUrl: url, text: '', timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else {
            const peerEmail = _proNormEmail(window._proActivePeer.email);
            const roomId = [myEmail, peerEmail].sort().join('_');
            await db.collection("messages").add({
                roomId, sender: myEmail, senderName: myName, senderAvatar: myAvatar, receiver: peerEmail,
                participants: [myEmail, peerEmail],
                type: mediaType, mediaUrl: url, text: '', seen: false, timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        mediaInp.value = '';
    };
}

// =========================================================================
// MESSAGE ACTION SHEET (EDIT, REPLY, DELETE, EMOJI)
// =========================================================================
function openProMessageActionSheet(docId, msgData, isMine, isGroup, keySeed) {
    let sheet = document.getElementById('proMsgActionSheet');
    if (!sheet) {
        sheet = document.createElement('div');
        sheet.id = 'proMsgActionSheet';
        sheet.className = 'fixed inset-0 bg-black/75 z-[100001] flex items-end justify-center p-3';
        document.body.appendChild(sheet);
    }
    const collectionName = isGroup ? 'group_messages' : 'messages';
    const activeAuth = firebase.auth().currentUser || currentUser;
    const myEmail = _proNormEmail(activeAuth?.email);
    const decryptedText = _proDecryptMessage(msgData.text || '', keySeed);

    sheet.innerHTML = `
        <div class="bg-[#111827] border border-white/15 rounded-2xl w-full max-w-sm p-3.5 space-y-3 text-white shadow-2xl">
            <div class="flex items-center justify-around bg-dark-800 rounded-xl py-2">
                ${['👍','❤️','😂','😮','😢','🙏','🔥'].map(em => `
                    <button type="button" class="pro-sheet-emoji text-xl hover:scale-125 transition cursor-pointer" data-em="${em}">${em}</button>
                `).join('')}
            </div>
            <div class="space-y-1.5">
                <button type="button" id="proSheetReplyBtn" class="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold flex items-center gap-2.5 cursor-pointer">
                    <i class="fa-solid fa-reply text-brand-cyan"></i><span>Reply</span>
                </button>
                ${isMine ? `
                    <button type="button" id="proSheetEditBtn" class="w-full text-left px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold flex items-center gap-2.5 cursor-pointer">
                        <i class="fa-solid fa-pen text-amber-400"></i><span>Edit Message</span>
                    </button>
                    <button type="button" id="proSheetDeleteBtn" class="w-full text-left px-3.5 py-2.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-bold flex items-center gap-2.5 cursor-pointer">
                        <i class="fa-solid fa-trash"></i><span>Delete Message</span>
                    </button>
                ` : ''}
            </div>
            <button type="button" id="proSheetCloseBtn" class="w-full py-2 rounded-xl bg-dark-800 text-gray-300 text-xs font-bold cursor-pointer">Cancel</button>
        </div>
    `;
    sheet.classList.remove('hidden');

    sheet.querySelector('#proSheetCloseBtn').onclick = () => sheet.classList.add('hidden');
    sheet.onclick = (ev) => { if (ev.target === sheet) sheet.classList.add('hidden'); };

    sheet.querySelectorAll('.pro-sheet-emoji').forEach(btn => {
        btn.onclick = async () => {
            const em = btn.getAttribute('data-em');
            const key = myEmail.replace(/[.@]/g, '_');
            await db.collection(collectionName).doc(docId).set({ reactions: { [key]: em } }, { merge: true }).catch(() => {});
            sheet.classList.add('hidden');
        };
    });

    sheet.querySelector('#proSheetReplyBtn').onclick = () => {
        _proReplyTarget = { id: docId, senderName: msgData.senderName || msgData.sender || 'User', text: decryptedText || 'Media' };
        const bar = document.getElementById('proReplyPreviewBar');
        if (bar) {
            document.getElementById('proReplyAuthor').innerText = _proReplyTarget.senderName;
            document.getElementById('proReplySnippet').innerText = _proReplyTarget.text;
            bar.classList.remove('hidden');
        }
        document.getElementById('proChatMessageInput')?.focus();
        sheet.classList.add('hidden');
    };

    const editBtn = sheet.querySelector('#proSheetEditBtn');
    if (editBtn) {
        editBtn.onclick = async () => {
            const nextText = prompt('Edit your message:', decryptedText);
            if (nextText === null) return;
            const clean = _proEscapeHtml(nextText.trim());
            if (!clean) return;
            await db.collection(collectionName).doc(docId).update({
                text: _proEncryptMessage(clean, keySeed),
                encrypted: true,
                edited: true
            }).catch(() => {});
            sheet.classList.add('hidden');
        };
    }

    const delBtn = sheet.querySelector('#proSheetDeleteBtn');
    if (delBtn) {
        delBtn.onclick = async () => {
            await db.collection(collectionName).doc(docId).delete().catch(() => {});
            showToast('Message deleted.');
            sheet.classList.add('hidden');
        };
    }
}

// =========================================================================
// NOTES & STORIES (24H EXPIRY, VIEWS TRACKING, 2-COL GRID PAGE, PRIVACY)
// =========================================================================
async function openProNoteModal() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    const myEmail = _proNormEmail(activeAuth.email);
    const noteText = prompt('Share a short note (stays for 24h, up to 60 chars):');
    if (noteText === null) return;
    const clean = _proEscapeHtml(noteText.trim().slice(0, 60));
    await db.collection("messenger_notes").doc(myEmail).set({
        email: myEmail,
        name: currentUser?.name || myEmail.split('@')[0],
        avatar: _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100'),
        note: clean,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + PRO_24H_MS,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).catch(() => {});
    showToast(clean ? 'Note updated (24h)!' : 'Note cleared.');
    renderProMessengerInbox();
}

async function openProStoryModal() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    const myEmail = _proNormEmail(activeAuth.email);
    const prefs = _proGetPrefs(myEmail);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*';
    input.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        showToast('Uploading story (24h)...');
        const url = await uploadMediaToCloudflareR2(file, 'messenger_stories');
        await db.collection("messenger_stories").add({
            email: myEmail,
            name: currentUser?.name || myEmail.split('@')[0],
            avatar: _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100'),
            mediaUrl: url,
            type: file.type.startsWith('video/') ? 'video' : 'image',
            privacy: prefs.storyPrivacy || 'all',
            allowedViewers: prefs.storyAllowList || [],
            hiddenFrom: prefs.storyHideList || [],
            viewers: [],
            viewsCount: 0,
            createdAtMs: Date.now(),
            expiresAtMs: Date.now() + PRO_24H_MS,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        showToast('Story shared (visible for 24h)!');
        renderProMessengerInbox();
    };
    input.click();
}

async function openProStoriesPage() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const myEmail = _proNormEmail(activeAuth.email);

    let page = document.getElementById('proStoriesGridPage');
    if (!page) {
        page = document.createElement('div');
        page.id = 'proStoriesGridPage';
        page.className = 'fixed inset-0 bg-[#0b0f19] z-[99995] flex flex-col text-white';
        document.body.appendChild(page);
    }
    page.classList.remove('hidden');
    page.innerHTML = `
        <div class="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#0f172a] shrink-0">
            <div class="flex items-center gap-2.5">
                <button type="button" id="closeStoriesGridBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer">
                    <i class="fa-solid fa-chevron-left text-sm"></i>
                </button>
                <h2 class="text-base font-black text-white">Stories & Views</h2>
            </div>
            <button type="button" id="storiesGridAddBtn" class="w-9 h-9 rounded-full bg-brand-cyan text-dark-950 flex items-center justify-center font-black cursor-pointer" title="Add Story">
                <i class="fa-solid fa-plus text-sm"></i>
            </button>
        </div>
        <div id="storiesGridContainer" class="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-3 content-start">
            <p class="col-span-2 text-center text-xs text-gray-400 py-8">Loading stories...</p>
        </div>
    `;
    page.querySelector('#closeStoriesGridBtn').onclick = () => page.classList.add('hidden');
    page.querySelector('#storiesGridAddBtn').onclick = () => { page.classList.add('hidden'); openProStoryModal(); };

    let stories = [];
    try {
        const sSnap = await db.collection("messenger_stories").limit(40).get();
        sSnap.forEach(d => {
            const data = d.data() || {};
            if (!_proIsWithin24h(data.createdAtMs || data.createdAt)) {
                d.ref.delete().catch(() => {});
                return;
            }
            if (_proCanViewStory(data, myEmail)) {
                stories.push({ id: d.id, ...data });
            }
        });
        stories.sort((a, b) => (b.createdAtMs || _proTimestampMs(b.createdAt)) - (a.createdAtMs || _proTimestampMs(a.createdAt)));
    } catch (e) {}

    const grid = page.querySelector('#storiesGridContainer');
    if (stories.length === 0) {
        grid.innerHTML = `
            <div class="col-span-2 text-center py-12 space-y-3">
                <p class="text-xs text-gray-400">No active stories in the last 24 hours.</p>
                <button type="button" id="emptyAddStoryBtn" class="bg-brand-cyan text-dark-950 font-black px-4 py-2 rounded-full text-xs cursor-pointer">+ Add Story</button>
            </div>
        `;
        grid.querySelector('#emptyAddStoryBtn').onclick = () => { page.classList.add('hidden'); openProStoryModal(); };
        return;
    }

    grid.innerHTML = stories.map((st, idx) => {
        const viewCount = Array.isArray(st.viewers) ? st.viewers.length : (st.viewsCount || 0);
        return `
            <div data-grid-story-idx="${idx}" class="relative aspect-[9/14] rounded-2xl overflow-hidden bg-dark-900 border border-white/10 cursor-pointer group">
                ${st.type === 'video'
                    ? `<video src="${_proEscapeAttr(st.mediaUrl)}" muted playsinline class="w-full h-full object-cover"></video>`
                    : `<img src="${_proEscapeAttr(st.mediaUrl)}" class="w-full h-full object-cover">`}
                <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/40"></div>
                <div class="absolute top-2 left-2 right-2 flex items-center justify-between gap-1">
                    <span class="px-2 py-0.5 rounded-full bg-black/60 text-[10px] font-bold text-white flex items-center gap-1">
                        <i class="fa-solid fa-eye text-brand-cyan"></i>${viewCount} Views
                    </span>
                </div>
                <div class="absolute bottom-2 left-2 right-2 flex items-center gap-2">
                    <img src="${_proEscapeAttr(_proSafeUrl(st.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-7 h-7 rounded-full object-cover border border-brand-cyan shrink-0">
                    <p class="text-[11px] font-bold text-white truncate">${_proEscapeHtml(st.name || st.email)}</p>
                </div>
            </div>
        `;
    }).join('');

    grid.querySelectorAll('[data-grid-story-idx]').forEach(card => {
        card.onclick = () => viewProStoryModal(stories[Number(card.getAttribute('data-grid-story-idx'))]);
    });
}

async function viewProStoryModal(story) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    const myEmail = _proNormEmail(activeAuth?.email);
    const viewers = Array.isArray(story.viewers) ? [...story.viewers] : [];

    if (story.id && myEmail && _proNormEmail(story.email) !== myEmail && !viewers.includes(myEmail)) {
        viewers.push(myEmail);
        story.viewers = viewers;
        story.viewsCount = viewers.length;
        db.collection("messenger_stories").doc(story.id).update({
            viewers: firebase.firestore.FieldValue.arrayUnion(myEmail),
            viewsCount: viewers.length
        }).catch(() => {});
    }

    let modal = document.getElementById('proStoryViewerModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'proStoryViewerModal';
        modal.className = 'fixed inset-0 bg-black/95 z-[99997] flex flex-col items-center justify-center p-4';
        document.body.appendChild(modal);
    }
    const isOwner = myEmail && _proNormEmail(story.email) === myEmail;
    modal.innerHTML = `
        <div class="w-full max-w-md flex flex-col gap-3">
            <div class="flex items-center justify-between text-white">
                <div class="flex items-center gap-2">
                    <img src="${_proEscapeAttr(_proSafeUrl(story.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-9 h-9 rounded-full object-cover">
                    <div>
                        <span class="text-xs font-bold block">${_proEscapeHtml(story.name || story.email)}</span>
                        <span class="text-[10px] text-cyan-300"><i class="fa-solid fa-eye mr-1"></i>${viewers.length} Views</span>
                    </div>
                </div>
                <div class="flex items-center gap-2">
                    ${isOwner ? `<button type="button" id="deleteProStoryBtn" class="px-2.5 h-8 rounded-full bg-red-600/80 text-white text-[10px] font-bold cursor-pointer">Delete</button>` : ''}
                    <button type="button" id="closeProStoryViewer" class="w-8 h-8 rounded-full bg-white/15 text-white font-black cursor-pointer">×</button>
                </div>
            </div>
            <div class="rounded-2xl overflow-hidden bg-black border border-white/15">
                ${story.type === 'video'
                    ? `<video src="${_proEscapeAttr(story.mediaUrl)}" controls autoplay class="w-full max-h-[75vh] object-contain"></video>`
                    : `<img src="${_proEscapeAttr(story.mediaUrl)}" class="w-full max-h-[75vh] object-contain">`}
            </div>
        </div>
    `;
    modal.classList.remove('hidden');
    modal.querySelector('#closeProStoryViewer').onclick = () => modal.classList.add('hidden');
    const delBtn = modal.querySelector('#deleteProStoryBtn');
    if (delBtn && story.id) {
        delBtn.onclick = async () => {
            await db.collection("messenger_stories").doc(story.id).delete().catch(() => {});
            modal.classList.add('hidden');
            showToast('Story deleted.');
            renderProMessengerInbox();
            if (!document.getElementById('proStoriesGridPage')?.classList.contains('hidden')) openProStoriesPage();
        };
    }
}

// =========================================================================
// BLOCK / UNBLOCK & REQUEST ACTION HELPERS
// =========================================================================
async function _proResolveRequestAction(action, reqId, peerEmail, myEmail) {
    const me = _proNormEmail(myEmail);
    const peer = _proNormEmail(peerEmail);
    if (!me || !peer) return;
    const roomId = [me, peer].sort().join('_');

    if (action === 'accept') {
        _proUpdateLocalInboxRequest(me, peer, 'accepted');
        _proSyncAcceptedBridge(me, peer, true);
        await Promise.all([
            reqId ? db.collection("message_requests").doc(reqId).set({ status: 'accepted' }, { merge: true }).catch(() => {}) : Promise.resolve(),
            db.collection("message_requests").doc(roomId).set({ users: [me, peer], status: 'accepted' }, { merge: true }).catch(() => {}),
            db.collection("messageRequests").doc(`${peer}_${me}`).set({ fromEmail: peer, toEmail: me, status: 'accepted' }, { merge: true }).catch(() => {}),
            db.collection("messageRequests").doc(`${me}_${peer}`).set({ fromEmail: me, toEmail: peer, status: 'accepted' }, { merge: true }).catch(() => {}),
            db.collection("users").doc(me).collection("messenger_contacts").doc(peer).set({
                email: peer, acceptedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true }).catch(() => {}),
            db.collection("users").doc(peer).collection("messenger_contacts").doc(me).set({
                email: me, acceptedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true }).catch(() => {})
        ]);
        showToast('Request accepted! Added to Messenger.');
        renderProMessengerInbox();
    } else if (action === 'delete') {
        _proUpdateLocalInboxRequest(me, peer, 'delete');
        _proSyncAcceptedBridge(me, peer, false);
        await Promise.all([
            reqId ? db.collection("message_requests").doc(reqId).delete().catch(() => {}) : Promise.resolve(),
            db.collection("message_requests").doc(roomId).delete().catch(() => {}),
            db.collection("messageRequests").doc(`${peer}_${me}`).delete().catch(() => {}),
            db.collection("messageRequests").doc(`${me}_${peer}`).delete().catch(() => {})
        ]);
        showToast('Request deleted.');
    } else if (action === 'block') {
        _proUpdateLocalInboxRequest(me, peer, 'blocked');
        _proSyncAcceptedBridge(me, peer, false);
        const setObj = _proGetBlockedSet(me);
        setObj.add(peer);
        _proSaveBlockedSet(me, setObj);
        await Promise.all([
            reqId ? db.collection("message_requests").doc(reqId).set({ status: 'blocked', blockedBy: me }, { merge: true }).catch(() => {}) : Promise.resolve(),
            db.collection("message_requests").doc(roomId).set({ status: 'blocked', blockedBy: me }, { merge: true }).catch(() => {}),
            db.collection("messageRequests").doc(`${peer}_${me}`).set({ status: 'blocked', blockedBy: me }, { merge: true }).catch(() => {})
        ]);
        showToast('User blocked.');
    }
    updateMessengerRequestBadges();
    window.dispatchEvent(new CustomEvent('zynqra:message-requests-updated'));
}

async function proBlockUser(targetEmail) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    await _proResolveRequestAction('block', '', targetEmail, activeAuth.email);
}

async function proUnblockUser(targetEmail) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    const me = _proNormEmail(activeAuth.email);
    const peer = _proNormEmail(targetEmail);
    const setObj = _proGetBlockedSet(me);
    setObj.delete(peer);
    _proSaveBlockedSet(me, setObj);
    const roomId = [me, peer].sort().join('_');
    await Promise.all([
        db.collection("message_requests").doc(roomId).set({ status: 'accepted' }, { merge: true }).catch(() => {}),
        db.collection("messageRequests").doc(`${peer}_${me}`).set({ status: 'accepted' }, { merge: true }).catch(() => {})
    ]);
    showToast('User unblocked.');
    openProMessagingSettings();
}

document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.pro-req-accept, .pro-req-delete, .pro-req-block');
    if (!btn) return;
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    const peer = btn.getAttribute('data-req-email');
    const rid = btn.getAttribute('data-req-id') || '';
    if (!peer) return;
    ev.preventDefault();
    ev.stopPropagation();
    btn.disabled = true;
    const action = btn.classList.contains('pro-req-accept')
        ? 'accept'
        : btn.classList.contains('pro-req-delete') ? 'delete' : 'block';
    await _proResolveRequestAction(action, rid, peer, activeAuth.email);
    const row = btn.closest('[data-req-row]');
    if (row) row.remove();
    if (action === 'block') openProMessagingSettings();
}, true);

// =========================================================================
// 3. GROUP CREATION (WITH PROFILE AVATAR) & MESSAGING SETTINGS MODALS
// =========================================================================
async function openCreateGroupModal() {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const myEmail = _proNormEmail(activeAuthUser.email);

    let modal = document.getElementById('createGroupModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'createGroupModal';
        modal.className = 'fixed inset-0 bg-black/85 backdrop-blur-sm z-[100000] flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-[#111827] border border-white/15 rounded-2xl w-full max-w-md p-4 space-y-3 shadow-2xl">
                <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <h3 class="text-white font-bold text-sm"><i class="fa-solid fa-users text-brand-cyan mr-1.5"></i>Create Group</h3>
                    <button type="button" id="closeCreateGroupModal" class="text-gray-400 hover:text-white cursor-pointer font-black">×</button>
                </div>
                <div class="flex items-center gap-3">
                    <label class="relative w-14 h-14 rounded-full bg-dark-800 border border-brand-cyan/40 flex items-center justify-center overflow-hidden cursor-pointer shrink-0">
                        <img id="newGroupAvatarPreview" src="https://ui-avatars.com/api/?name=Group&background=00f2fe&color=090d16" class="w-full h-full object-cover">
                        <input type="file" id="newGroupAvatarFile" accept="image/*" class="hidden">
                    </label>
                    <input type="text" id="newGroupNameInput" placeholder="Group Name..." class="flex-1 bg-dark-800 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-brand-cyan">
                </div>
                <p class="text-[11px] font-bold text-gray-300">Select Members:</p>
                <div id="groupMembersChecklist" class="max-h-56 overflow-y-auto space-y-1.5"></div>
                <button type="button" id="confirmCreateGroupBtn" class="w-full bg-brand-cyan hover:bg-cyan-400 text-dark-950 font-black py-2.5 rounded-xl text-xs cursor-pointer transition">Create Group Now</button>
            </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('#closeCreateGroupModal').onclick = () => modal.classList.add('hidden');
    } else {
        modal.style.zIndex = '100000';
    }

    const nameInp = document.getElementById('newGroupNameInput');
    const avatarFileInp = document.getElementById('newGroupAvatarFile');
    const avatarPreview = document.getElementById('newGroupAvatarPreview');
    let selectedGroupAvatarFile = null;
    if (nameInp) nameInp.value = '';
    if (avatarPreview) avatarPreview.src = 'https://ui-avatars.com/api/?name=Group&background=00f2fe&color=090d16';
    if (avatarFileInp) {
        avatarFileInp.value = '';
        avatarFileInp.onchange = (ev) => {
            const f = ev.target.files?.[0];
            if (!f) return;
            selectedGroupAvatarFile = f;
            avatarPreview.src = URL.createObjectURL(f);
        };
    }

    const checklist = document.getElementById('groupMembersChecklist');
    if (checklist) checklist.innerHTML = `<p class="text-xs text-gray-400 text-center py-4">Loading members...</p>`;
    modal.classList.remove('hidden');

    let users = [];
    try {
        if (typeof getCachedOrFetchAllUsers === 'function') {
            users = await getCachedOrFetchAllUsers(true);
        }
    } catch (e) {}

    if (!Array.isArray(users) || users.length === 0) {
        try {
            const uSnap = await db.collection("users").limit(40).get();
            users = uSnap.docs.map(d => ({ email: d.id, ...d.data() }));
        } catch (e) {}
    }

    const blockedSet = _proGetBlockedSet(myEmail);
    const otherUsers = (users || []).filter(u => {
        const em = _proNormEmail(u.email);
        return em && em !== myEmail && !blockedSet.has(em);
    });

    if (checklist) {
        checklist.innerHTML = otherUsers.length === 0
            ? `<p class="text-xs text-gray-400 text-center py-4">No friends found.</p>`
            : otherUsers.map(u => `
                <label class="flex items-center justify-between bg-dark-800 p-2.5 rounded-xl border border-white/10 cursor-pointer hover:border-brand-cyan">
                    <div class="flex items-center space-x-2.5 min-w-0">
                        <img src="${_proEscapeAttr(_proSafeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-8 h-8 rounded-full object-cover">
                        <span class="text-xs font-bold text-white truncate">${_proEscapeHtml(u.name || u.email)}</span>
                    </div>
                    <input type="checkbox" value="${_proEscapeAttr(u.email)}" class="group-member-checkbox accent-brand-cyan w-4 h-4">
                </label>
            `).join('');
    }

    document.getElementById('confirmCreateGroupBtn').onclick = async () => {
        const rawName = document.getElementById('newGroupNameInput')?.value.trim() || '';
        const groupName = _proEscapeHtml(rawName);
        if (!groupName) { showToast('Please enter a group name.', 'error'); return; }
        const selectedMembers = [myEmail];
        document.querySelectorAll('.group-member-checkbox:checked').forEach(cb => {
            const em = _proNormEmail(cb.value);
            if (em && !selectedMembers.includes(em)) selectedMembers.push(em);
        });
        if (selectedMembers.length < 2) { showToast('Select at least 1 member.', 'error'); return; }

        try {
            let groupAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(rawName)}&background=00f2fe&color=090d16`;
            if (selectedGroupAvatarFile && typeof uploadMediaToCloudflareR2 === 'function') {
                showToast('Uploading group avatar...');
                groupAvatar = await uploadMediaToCloudflareR2(selectedGroupAvatarFile, 'group_avatars');
            }
            const grpDoc = await db.collection("chat_groups").add({
                name: rawName, members: selectedMembers, createdBy: myEmail,
                avatar: groupAvatar,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            modal.classList.add('hidden');
            showToast(`Group "${rawName}" created!`);
            await renderProMessengerInbox();
            openProGroupThread({ id: grpDoc.id, name: rawName, members: selectedMembers, avatar: groupAvatar });
        } catch (err) {
            showToast('Failed to create group: ' + _proEscapeHtml(err.message), 'error');
        }
    };
}
window.openCreateGroupModal = openCreateGroupModal;

// Settings Sub-Page Drawer
async function openProSettingsSubPage(section, myEmail, pendingList, prefs) {
    let sub = document.getElementById('zynqraSettingsSubPage');
    if (!sub) {
        sub = document.createElement('div');
        sub.id = 'zynqraSettingsSubPage';
        sub.className = 'fixed inset-0 bg-[#0b0f19] z-[99996] flex flex-col text-white';
        document.body.appendChild(sub);
    }
    const blockedSet = _proGetBlockedSet(myEmail);
    let title = 'Settings';
    let bodyHtml = '';

    if (section === 'requests') {
        title = `Message Requests (${pendingList.length})`;
        bodyHtml = pendingList.length === 0
            ? `<p class="text-xs text-gray-500 text-center py-10">No pending message requests.</p>`
            : pendingList.map(r => `
                <div data-req-row="${_proEscapeAttr(r.senderEmail)}" class="bg-dark-900 border border-white/10 p-3.5 rounded-2xl flex items-center justify-between gap-2">
                    <div class="flex items-center space-x-2.5 min-w-0">
                        <img src="${_proEscapeAttr(_proSafeUrl(r.senderAvatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-10 h-10 rounded-full object-cover shrink-0">
                        <div class="min-w-0">
                            <p class="text-xs font-bold text-white truncate">${_proEscapeHtml(r.senderName || r.senderEmail)}</p>
                            <p class="text-[11px] text-gray-400 truncate">${_proEscapeHtml(r.lastText || 'Sent a request')}</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" class="pro-req-accept bg-emerald-400 text-black font-black px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Accept</button>
                        <button type="button" class="pro-req-delete bg-white/10 text-gray-200 font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Delete</button>
                        <button type="button" class="pro-req-block bg-red-500/20 text-red-300 font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Block</button>
                    </div>
                </div>
            `).join('');
    } else if (section === 'blocked') {
        title = `Blocked Users (${blockedSet.size})`;
        bodyHtml = blockedSet.size === 0
            ? `<p class="text-xs text-gray-500 text-center py-10">No blocked users.</p>`
            : Array.from(blockedSet).map(email => `
                <div class="bg-dark-900 border border-red-500/20 p-3.5 rounded-2xl flex items-center justify-between gap-2">
                    <p class="text-xs font-bold text-white truncate">${_proEscapeHtml(email)}</p>
                    <button type="button" class="pro-unblock-btn bg-brand-cyan text-dark-950 font-black px-3 py-1.5 rounded-lg text-[11px] cursor-pointer shrink-0" data-unblock-email="${_proEscapeAttr(email)}">Unblock</button>
                </div>
            `).join('');
    } else if (section === 'blockRequest') {
        title = 'Block Unknown Requests';
        bodyHtml = `
            <div class="bg-dark-900 border border-white/10 rounded-2xl p-4 flex items-center justify-between">
                <div><p class="text-sm font-bold">Block Request</p><p class="text-xs text-gray-400">Prevent unknown users from sending requests</p></div>
                <button type="button" id="subToggleBlockReq" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-black text-xs cursor-pointer">${prefs.blockUnknownRequests ? 'Turn OFF' : 'Turn ON'}</button>
            </div>
        `;
    } else if (section === 'activeStatus') {
        title = 'Active Status';
        bodyHtml = `
            <div class="bg-dark-900 border border-white/10 rounded-2xl p-4 flex items-center justify-between">
                <div><p class="text-sm font-bold">Show Active Status</p><p class="text-xs text-gray-400">Let friends see when you are online</p></div>
                <button type="button" id="subToggleActive" class="px-4 py-2 rounded-xl bg-emerald-400 text-black font-black text-xs cursor-pointer">${prefs.activeStatus ? 'Turn OFF' : 'Turn ON'}</button>
            </div>
        `;
    } else {
        title = 'Safety & Story Privacy';
        let users = [];
        try {
            if (typeof getCachedOrFetchAllUsers === 'function') users = await getCachedOrFetchAllUsers(false);
        } catch (e) {}
        if (!Array.isArray(users) || users.length === 0) {
            try {
                const uSnap = await db.collection("users").limit(40).get();
                users = uSnap.docs.map(d => ({ email: d.id, ...d.data() }));
            } catch (e) {}
        }
        const otherUsers = (users || []).filter(u => _proNormEmail(u.email) && _proNormEmail(u.email) !== myEmail);
        const selMode = prefs.storyPrivacy || 'all';
        const checkedSet = new Set(selMode === 'hide_from' ? (prefs.storyHideList || []) : (prefs.storyAllowList || []));

        bodyHtml = `
            <div class="bg-dark-900 border border-white/10 rounded-2xl p-4 flex items-center justify-between">
                <div><p class="text-sm font-bold">Safety Filter</p><p class="text-xs text-gray-400">Filter spam and unsafe messages</p></div>
                <button type="button" id="subToggleSafety" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-black text-xs cursor-pointer">${prefs.safetyFilter ? 'Turn OFF' : 'Turn ON'}</button>
            </div>

            <div class="bg-dark-900 border border-white/10 rounded-2xl p-4 space-y-3">
                <div>
                    <p class="text-sm font-bold text-brand-cyan">Custom Story Privacy</p>
                    <p class="text-xs text-gray-400">Choose who can see your 24h stories</p>
                </div>
                <select id="subStoryPrivacyMode" class="w-full bg-dark-800 border border-white/15 rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-brand-cyan">
                    <option value="all" ${selMode === 'all' ? 'selected' : ''}>Everyone / All Friends</option>
                    <option value="custom_allow" ${selMode === 'custom_allow' ? 'selected' : ''}>Only Share With (Custom Select)</option>
                    <option value="hide_from" ${selMode === 'hide_from' ? 'selected' : ''}>Hide Story From (Custom Select)</option>
                </select>
                <div id="subStoryPrivacyUsersWrap" class="${selMode === 'all' ? 'hidden' : ''} space-y-1.5 max-h-56 overflow-y-auto pt-1">
                    ${otherUsers.map(u => {
                        const em = _proNormEmail(u.email);
                        return `
                            <label class="flex items-center justify-between bg-dark-800 px-3 py-2 rounded-xl border border-white/10 cursor-pointer">
                                <span class="text-xs font-bold text-white truncate">${_proEscapeHtml(u.name || em)}</span>
                                <input type="checkbox" value="${_proEscapeAttr(em)}" class="sub-story-privacy-cb accent-brand-cyan w-4 h-4" ${checkedSet.has(em) ? 'checked' : ''}>
                            </label>
                        `;
                    }).join('')}
                </div>
                <button type="button" id="subSaveStoryPrivacyBtn" class="w-full bg-brand-cyan text-dark-950 font-black py-2.5 rounded-xl text-xs cursor-pointer">Save Story Privacy</button>
            </div>
        `;
    }

    sub.classList.remove('hidden');
    sub.innerHTML = `
        <div class="flex items-center gap-3 px-4 py-3.5 border-b border-white/10 bg-[#0f172a]">
            <button type="button" id="closeProSubPageBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer">
                <i class="fa-solid fa-chevron-left text-sm"></i>
            </button>
            <h2 class="text-base font-black text-white">${_proEscapeHtml(title)}</h2>
        </div>
        <div class="flex-1 overflow-y-auto p-4 space-y-2.5">${bodyHtml}</div>
    `;
    sub.querySelector('#closeProSubPageBtn').onclick = () => { sub.classList.add('hidden'); openProMessagingSettings(); };
    sub.querySelectorAll('.pro-unblock-btn').forEach(btn => {
        btn.onclick = async () => { await proUnblockUser(btn.getAttribute('data-unblock-email')); openProSettingsSubPage('blocked', myEmail, pendingList, _proGetPrefs(myEmail)); };
    });
    const tBlock = sub.querySelector('#subToggleBlockReq');
    if (tBlock) tBlock.onclick = () => { _proSavePrefs(myEmail, { ...prefs, blockUnknownRequests: !prefs.blockUnknownRequests }); openProSettingsSubPage('blockRequest', myEmail, pendingList, _proGetPrefs(myEmail)); };
    const tAct = sub.querySelector('#subToggleActive');
    if (tAct) tAct.onclick = () => { _proSavePrefs(myEmail, { ...prefs, activeStatus: !prefs.activeStatus }); openProSettingsSubPage('activeStatus', myEmail, pendingList, _proGetPrefs(myEmail)); };
    const tSaf = sub.querySelector('#subToggleSafety');
    if (tSaf) tSaf.onclick = () => { _proSavePrefs(myEmail, { ...prefs, safetyFilter: !prefs.safetyFilter }); openProSettingsSubPage('safety', myEmail, pendingList, _proGetPrefs(myEmail)); };

    const privSelect = sub.querySelector('#subStoryPrivacyMode');
    const privWrap = sub.querySelector('#subStoryPrivacyUsersWrap');
    if (privSelect && privWrap) {
        privSelect.onchange = () => { privWrap.classList.toggle('hidden', privSelect.value === 'all'); };
    }
    const savePrivBtn = sub.querySelector('#subSaveStoryPrivacyBtn');
    if (savePrivBtn && privSelect) {
        savePrivBtn.onclick = () => {
            const mode = privSelect.value;
            const selected = [];
            sub.querySelectorAll('.sub-story-privacy-cb:checked').forEach(cb => selected.push(_proNormEmail(cb.value)));
            const nextPrefs = { ..._proGetPrefs(myEmail), storyPrivacy: mode };
            if (mode === 'custom_allow') nextPrefs.storyAllowList = selected;
            if (mode === 'hide_from') nextPrefs.storyHideList = selected;
            _proSavePrefs(myEmail, nextPrefs);
            showToast('Story privacy saved!');
        };
    }
}

async function openProMessagingSettings() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const myEmail = _proNormEmail(activeAuth.email);
    const prefs = _proGetPrefs(myEmail);

    let modal = document.getElementById('zynqraMessagingSettingsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraMessagingSettingsModal';
        modal.className = 'fixed inset-0 bg-[#0b0f19] z-[99993] flex flex-col';
        document.body.appendChild(modal);
    }

    const blockedSet = _proGetBlockedSet(myEmail);
    const [reqSnap1, reqSnap2] = await Promise.all([
        db.collection("message_requests").where("receiverEmail", "==", myEmail).get().catch(() => null),
        db.collection("messageRequests").where("toEmail", "==", myEmail).get().catch(() => null)
    ]);

    const dedupMap = new Map();
    const putReq = (sender, item) => {
        const s = _proNormEmail(sender);
        if (!s || s === myEmail || blockedSet.has(s)) return;
        const prev = dedupMap.get(s);
        if (!prev || (item.timestamp?.seconds || 0) >= (prev.timestamp?.seconds || 0)) {
            dedupMap.set(s, { ...(prev || {}), ...item, senderEmail: s });
        }
    };

    _proReadLocalInboxRequests(myEmail).forEach(r => {
        if (r?.status === 'pending') {
            putReq(r?.fromEmail || r?.senderEmail, {
                id: r.id || `${_proNormEmail(r?.fromEmail || r?.senderEmail)}_${myEmail}`,
                senderName: r.fromName || r.senderName || '',
                senderAvatar: r.fromAvatar || r.senderAvatar || '',
                lastText: r.lastText || 'Sent a request',
                status: 'pending'
            });
        }
    });
    if (reqSnap1) {
        reqSnap1.forEach(d => {
            const data = d.data() || {};
            if (data.status !== 'pending') return;
            putReq(data.senderEmail, { id: d.id, ...data });
        });
    }
    if (reqSnap2) {
        reqSnap2.forEach(d => {
            const data = d.data() || {};
            if (data.status !== 'pending') return;
            putReq(data.fromEmail, {
                id: d.id,
                senderName: data.fromName || '',
                senderAvatar: data.fromAvatar || '',
                lastText: data.lastText || 'Sent a message request',
                status: 'pending',
                timestamp: data.timestamp
            });
        });
    }
    const pendingList = Array.from(dedupMap.values());

    modal.classList.remove('hidden');
    modal.innerHTML = `
        <div class="flex items-center space-x-3 px-4 py-3.5 border-b border-white/10 bg-[#0f172a]">
            <button type="button" id="closeProMsgSettingsBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer">
                <i class="fa-solid fa-chevron-left text-sm"></i>
            </button>
            <h2 class="text-base font-black text-white">Message Requests & Settings</h2>
        </div>
        <div class="flex-1 overflow-y-auto p-4 space-y-4 text-white">
            <div id="settCreateGroupRow" class="bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                <div class="flex items-center space-x-3">
                    <i class="fa-solid fa-users text-brand-cyan text-base"></i>
                    <div><p class="text-sm font-bold">Create New Group</p><p class="text-[11px] text-gray-400">Start a group chat with profile photo</p></div>
                </div>
                <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
            </div>

            <!-- 7 Chat Theme Colors -->
            <div class="bg-dark-900 border border-white/10 rounded-xl p-3.5 space-y-2.5">
                <div class="flex items-center justify-between">
                    <p class="text-xs font-extrabold uppercase text-brand-cyan">Chat Theme Colors (7)</p>
                    <span class="text-[11px] text-gray-400">${PRO_CHAT_THEMES[prefs.theme]?.name || 'Cyan Neon'}</span>
                </div>
                <div class="grid grid-cols-7 gap-2">
                    ${Object.entries(PRO_CHAT_THEMES).map(([key, th]) => `
                        <button type="button" data-theme-key="${key}" title="${th.name}" class="pro-theme-swatch h-9 rounded-full border-2 cursor-pointer transition ${prefs.theme === key ? 'border-white scale-110' : 'border-white/20'}" style="background:${th.mineBg};"></button>
                    `).join('')}
                </div>
            </div>

            <!-- Page-style Settings Rows -->
            <div class="space-y-2">
                <button type="button" id="settOpenRequestsPageBtn" class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                    <span class="text-sm font-bold text-white">Message Requests</span>
                    <div class="flex items-center gap-2">
                        <span id="settReqCountBadge" class="${pendingList.length ? '' : 'hidden'} bg-red-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full">${pendingList.length}</span>
                        <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
                    </div>
                </button>
                <button type="button" id="settOpenBlockReqPageBtn" class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                    <span class="text-sm font-bold text-white">Block Request</span>
                    <div class="flex items-center gap-2">
                        <span class="text-xs font-bold text-cyan-300">${prefs.blockUnknownRequests ? 'ON' : 'OFF'}</span>
                        <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
                    </div>
                </button>
                <button type="button" id="settOpenActivePageBtn" class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                    <span class="text-sm font-bold text-white">Active Status</span>
                    <div class="flex items-center gap-2">
                        <span class="text-xs font-bold text-emerald-400">${prefs.activeStatus ? 'ON' : 'OFF'}</span>
                        <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
                    </div>
                </button>
                <button type="button" id="settOpenSafetyPageBtn" class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                    <span class="text-sm font-bold text-white">Safety & Story Privacy</span>
                    <div class="flex items-center gap-2">
                        <span class="text-xs font-bold text-cyan-300">${prefs.safetyFilter ? 'ON' : 'OFF'}</span>
                        <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
                    </div>
                </button>
                <button type="button" id="settOpenBlockedPageBtn" class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-red-400/50">
                    <span class="text-sm font-bold text-red-300">Blocked Users</span>
                    <div class="flex items-center gap-2">
                        <span class="text-xs font-bold text-red-300">${blockedSet.size}</span>
                        <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
                    </div>
                </button>
            </div>

            <div id="settRequestsSection" class="space-y-2">
                <h3 class="text-xs font-extrabold uppercase text-brand-cyan">Pending Message Requests</h3>
                <div id="settPendingRequestsContainer" class="space-y-2"></div>
            </div>
        </div>
    `;

    modal.querySelector('#closeProMsgSettingsBtn').onclick = () => modal.classList.add('hidden');
    modal.querySelector('#settCreateGroupRow').onclick = () => { modal.classList.add('hidden'); openCreateGroupModal(); };
    modal.querySelector('#settOpenRequestsPageBtn').onclick = () => openProSettingsSubPage('requests', myEmail, pendingList, prefs);
    modal.querySelector('#settOpenBlockReqPageBtn').onclick = () => openProSettingsSubPage('blockRequest', myEmail, pendingList, prefs);
    modal.querySelector('#settOpenActivePageBtn').onclick = () => openProSettingsSubPage('activeStatus', myEmail, pendingList, prefs);
    modal.querySelector('#settOpenSafetyPageBtn').onclick = () => openProSettingsSubPage('safety', myEmail, pendingList, prefs);
    modal.querySelector('#settOpenBlockedPageBtn').onclick = () => openProSettingsSubPage('blocked', myEmail, pendingList, prefs);

    modal.querySelectorAll('.pro-theme-swatch').forEach(sw => {
        sw.onclick = () => {
            const key = sw.getAttribute('data-theme-key');
            const next = { ..._proGetPrefs(myEmail), theme: key };
            _proSavePrefs(myEmail, next);
            showToast(`Theme changed to ${PRO_CHAT_THEMES[key]?.name || key}`);
            openProMessagingSettings();
        };
    });

    const reqContainer = document.getElementById('settPendingRequestsContainer');
    if (pendingList.length === 0) {
        reqContainer.innerHTML = `<p class="text-xs text-gray-500 text-center py-6 bg-dark-900 rounded-xl border border-white/5">No pending message requests.</p>`;
    } else {
        reqContainer.innerHTML = pendingList.map(r => `
            <div data-req-row="${_proEscapeAttr(r.senderEmail)}" class="bg-dark-900 border border-white/10 p-3 rounded-xl flex items-center justify-between gap-2">
                <div class="flex items-center space-x-2.5 min-w-0">
                    <img src="${_proEscapeAttr(_proSafeUrl(r.senderAvatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-10 h-10 rounded-full object-cover shrink-0">
                    <div class="min-w-0">
                        <p class="text-xs font-bold text-white truncate">${_proEscapeHtml(r.senderName || r.senderEmail)}</p>
                        <p class="text-[11px] text-gray-400 truncate">${_proEscapeHtml(r.lastText || 'Sent a request')}</p>
                    </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" class="pro-req-accept bg-emerald-400 text-black font-black px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Accept</button>
                    <button type="button" class="pro-req-delete bg-white/10 text-gray-200 font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Delete</button>
                    <button type="button" class="pro-req-block bg-red-500/20 text-red-300 font-bold px-2.5 py-1.5 rounded-lg text-[11px] cursor-pointer" data-req-id="${_proEscapeAttr(r.id)}" data-req-email="${_proEscapeAttr(r.senderEmail)}">Block</button>
                </div>
            </div>
        `).join('');
    }
}

// =========================================================================
// 4. INBOX, 1-ON-1 CHAT & GROUP CHAT THREADS
// =========================================================================
async function renderProMessengerInbox(searchFilter = '') {
    buildProMessengerUI();
    document.body.classList.add('zynqra-messenger-active');

    const activeAuth = firebase.auth().currentUser || currentUser;
    const threadsList = document.getElementById('proMessengerThreadsList');
    const activeBar = document.getElementById('proActiveFriendsBar');
    const notesStoriesBar = document.getElementById('proNotesStoriesBar');
    if (!threadsList) return;

    if (!activeAuth) {
        threadsList.innerHTML = `
            <div class="p-8 text-center space-y-3">
                <p class="text-sm text-gray-300 font-bold">Sign in to use Messenger & calls</p>
                <button type="button" onclick="openEasyAuthModal('login')" class="bg-brand-cyan text-dark-950 font-black px-5 py-2.5 rounded-full text-xs cursor-pointer">Sign In / Create Account</button>
            </div>
        `;
        return;
    }

    const myEmail = _proNormEmail(activeAuth.email);
    const myAvatar = _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
    const blockedSet = _proGetBlockedSet(myEmail);

    let users = [];
    try {
        if (typeof getCachedOrFetchAllUsers === 'function') {
            users = await getCachedOrFetchAllUsers(true);
        }
    } catch (e) {}
    if (!Array.isArray(users) || users.length === 0) {
        try {
            const uSnap = await db.collection("users").limit(40).get();
            users = uSnap.docs.map(d => ({ email: d.id, ...d.data() }));
        } catch (e) {}
    }

    const otherUsers = (users || []).filter(u => {
        const em = _proNormEmail(u.email);
        return em && em !== myEmail && !blockedSet.has(em);
    });

    const notesMap = new Map();
    try {
        const nSnap = await db.collection("messenger_notes").limit(40).get();
        nSnap.forEach(d => {
            const data = d.data() || {};
            if (!data.note) return;
            if (!_proIsWithin24h(data.createdAtMs || data.updatedAt)) {
                d.ref.delete().catch(() => {});
                return;
            }
            notesMap.set(_proNormEmail(data.email || d.id), data.note);
        });
    } catch (e) {}

    if (notesStoriesBar) {
        let activeStories = [];
        try {
            const sSnap = await db.collection("messenger_stories").limit(20).get();
            sSnap.forEach(d => {
                const data = d.data() || {};
                if (!_proIsWithin24h(data.createdAtMs || data.createdAt)) {
                    d.ref.delete().catch(() => {});
                    return;
                }
                if (_proCanViewStory(data, myEmail)) {
                    activeStories.push({ id: d.id, ...data });
                }
            });
        } catch (e) {}
        const myNote = notesMap.get(myEmail) || '';

        notesStoriesBar.innerHTML = `
            <button type="button" id="proAddNoteChip" class="shrink-0 px-3 py-1.5 rounded-full bg-brand-cyan/15 border border-brand-cyan/40 text-brand-cyan text-[11px] font-bold cursor-pointer">
                <i class="fa-solid fa-note-sticky mr-1"></i>${myNote ? _proEscapeHtml(myNote) : 'Add Note'}
            </button>
            <button type="button" id="proAddStoryChip" class="shrink-0 px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold cursor-pointer">
                <i class="fa-solid fa-plus mr-1"></i>Add Story
            </button>
            <button type="button" id="proOpenStoriesPageBtn" class="shrink-0 px-3 py-1.5 rounded-full bg-purple-500/20 border border-purple-400/40 text-purple-200 text-[11px] font-bold cursor-pointer">
                <i class="fa-solid fa-eye mr-1"></i>Views (${activeStories.length})
            </button>
        `;

        document.getElementById('proAddNoteChip').onclick = openProNoteModal;
        document.getElementById('proAddStoryChip').onclick = openProStoryModal;
        document.getElementById('proOpenStoriesPageBtn').onclick = openProStoriesPage;
    }

    // Active Friends Bar: প্রথমটি এখন নিজের প্রোফাইল (New Group এর জায়গায়)
    if (activeBar) {
        const myNote = notesMap.get(myEmail) || '';
        activeBar.innerHTML = `
            <div id="proOwnProfileBubble" class="relative flex flex-col items-center space-y-1 shrink-0 cursor-pointer w-16" title="Your Profile">
                ${myNote ? `<div class="absolute -top-4 left-1/2 -translate-x-1/2 max-w-[68px] truncate px-2 py-0.5 rounded-full bg-dark-800 border border-brand-cyan/60 text-[9px] font-bold text-white shadow z-10">${_proEscapeHtml(myNote)}</div>` : ''}
                <div class="relative">
                    <img src="${_proEscapeAttr(myAvatar)}" class="w-12 h-12 rounded-full object-cover border-2 border-brand-cyan">
                    <button type="button" id="proQuickAddNoteBadge" class="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-brand-cyan text-dark-950 flex items-center justify-center text-[10px] font-black border-2 border-[#0b0f19] cursor-pointer" title="Add Note">+</button>
                </div>
                <span class="text-[10px] font-bold text-brand-cyan truncate w-full text-center">You</span>
            </div>
        ` + otherUsers.slice(0, 15).map(u => {
            const em = _proNormEmail(u.email);
            const noteText = notesMap.get(em) || '';
            const online = typeof isUserOnline === 'function' ? isUserOnline(u.lastSeen) : false;
            return `
                <div class="relative flex flex-col items-center space-y-1 shrink-0 cursor-pointer w-16" data-peer-email="${_proEscapeAttr(u.email)}">
                    ${noteText ? `<div class="absolute -top-4 left-1/2 -translate-x-1/2 max-w-[68px] truncate px-2 py-0.5 rounded-full bg-dark-800 border border-brand-cyan/50 text-[9px] font-bold text-white shadow z-10">${_proEscapeHtml(noteText)}</div>` : ''}
                    <div class="relative">
                        <img src="${_proEscapeAttr(_proSafeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-12 h-12 rounded-full object-cover border border-white/15">
                        ${online ? '<span class="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-[#0b0f19] rounded-full"></span>' : ''}
                    </div>
                    <span class="text-[10px] text-gray-300 truncate w-full text-center">${_proEscapeHtml((u.name || '').split(' ')[0])}</span>
                </div>
            `;
        }).join('');

        document.getElementById('proOwnProfileBubble')?.addEventListener('click', (ev) => {
            if (ev.target.closest('#proQuickAddNoteBadge')) return;
            _proOpenProfile(myEmail);
        });
        document.getElementById('proQuickAddNoteBadge')?.addEventListener('click', (ev) => {
            ev.stopPropagation();
            openProNoteModal();
        });

        activeBar.querySelectorAll('[data-peer-email]').forEach(el => {
            el.onclick = () => openChatWithUser(el.getAttribute('data-peer-email'));
        });
    }

    let groupsHtml = '';
    try {
        const grpSnap = await db.collection("chat_groups").where("members", "array-contains", myEmail).get();
        grpSnap.forEach(doc => {
            const g = { id: doc.id, ...doc.data() };
            if (searchFilter && !(g.name || '').toLowerCase().includes(searchFilter)) return;
            const gAv = _proSafeUrl(g.avatar, `https://ui-avatars.com/api/?name=${encodeURIComponent(g.name || 'Group')}&background=00f2fe&color=090d16`);
            groupsHtml += `
                <div class="flex items-center space-x-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition" data-group-id="${_proEscapeAttr(g.id)}">
                    <img src="${_proEscapeAttr(gAv)}" class="w-12 h-12 rounded-full object-cover border border-brand-cyan shrink-0">
                    <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between"><h4 class="text-sm font-bold text-white truncate">${_proEscapeHtml(g.name)}</h4><span class="text-[10px] text-brand-cyan font-bold">Group</span></div>
                        <p class="text-xs text-gray-400 truncate">${(g.members || []).length} members • Tap to chat</p>
                    </div>
                </div>
            `;
        });
    } catch (e) {}

    let filteredUsers = otherUsers;
    if (searchFilter) filteredUsers = filteredUsers.filter(u => (u.name || '').toLowerCase().includes(searchFilter) || (u.email || '').toLowerCase().includes(searchFilter));

    const usersHtml = filteredUsers.map(u => {
        const online = typeof isUserOnline === 'function' ? isUserOnline(u.lastSeen) : false;
        return `
            <div class="flex items-center space-x-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition" data-thread-email="${_proEscapeAttr(u.email)}">
                <div class="relative shrink-0">
                    <img src="${_proEscapeAttr(_proSafeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-12 h-12 rounded-full object-cover border border-white/10">
                    ${online ? '<span class="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-[#0b0f19] rounded-full"></span>' : ''}
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between"><h4 class="text-sm font-bold text-white truncate">${_proEscapeHtml(u.name || u.email)}</h4><span class="text-[10px] ${online ? 'text-emerald-400' : 'text-gray-500'}">${online ? 'Active now' : ''}</span></div>
                    <p class="text-xs text-gray-400 truncate">Tap to send message or call</p>
                </div>
            </div>
        `;
    }).join('');

    threadsList.innerHTML = (groupsHtml + usersHtml) || `<p class="text-center text-gray-500 text-xs py-10">No conversations found.</p>`;

    threadsList.querySelectorAll('[data-thread-email]').forEach(row => {
        row.onclick = () => openChatWithUser(row.getAttribute('data-thread-email'));
    });
    threadsList.querySelectorAll('[data-group-id]').forEach(row => {
        row.onclick = async () => {
            const gid = row.getAttribute('data-group-id');
            const gDoc = await db.collection("chat_groups").doc(gid).get();
            if (gDoc.exists) openProGroupThread({ id: gDoc.id, ...gDoc.data() });
        };
    });

    updateMessengerRequestBadges();
}

window.openChatWithUser = async function (peerEmail) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const cleanPeer = _proNormEmail(peerEmail);
    const myEmail = _proNormEmail(activeAuth.email);
    if (!cleanPeer || cleanPeer === myEmail) return;

    switchPage('messenger');
    buildProMessengerUI();
    document.body.classList.add('zynqra-messenger-active');

    let users = [];
    try {
        if (typeof getCachedOrFetchAllUsers === 'function') {
            users = await getCachedOrFetchAllUsers(false);
        }
    } catch (e) {}
    let peerObj = (users || []).find(u => _proNormEmail(u.email) === cleanPeer);
    if (!peerObj) {
        const uSnap = await db.collection("users").doc(cleanPeer).get().catch(() => null);
        peerObj = uSnap && uSnap.exists ? { email: cleanPeer, ...uSnap.data() } : { email: cleanPeer, name: cleanPeer.split('@')[0], avatar: 'https://picsum.photos/seed/user/100/100' };
    }

    window._proActiveGroup = null;
    window._proActivePeer = peerObj;

    document.getElementById('messengerInboxView').classList.add('hidden');
    const threadView = document.getElementById('messengerActiveThreadView');
    threadView.classList.remove('hidden');
    threadView.classList.add('flex');

    const peerAvatar = _proSafeUrl(peerObj.avatar, 'https://picsum.photos/seed/user/100/100');
    const myAvatar = _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
    const theme = PRO_CHAT_THEMES[_proGetPrefs(myEmail).theme] || PRO_CHAT_THEMES.cyan;

    document.getElementById('proThreadName').innerText = peerObj.name || cleanPeer;
    document.getElementById('proThreadAvatar').src = peerAvatar;
    document.getElementById('proThreadStatus').innerText = (typeof isUserOnline === 'function' && isUserOnline(peerObj.lastSeen)) ? 'Active now' : 'Offline';

    const roomId = [myEmail, cleanPeer].sort().join('_');

    const banner = document.getElementById('proIncomingRequestBanner');
    if (banner) {
        banner.classList.add('hidden');
        try {
            const reqRef = db.collection("message_requests").doc(roomId);
            const reqSnap = await reqRef.get();
            if (reqSnap.exists && reqSnap.data().status === 'pending' && _proNormEmail(reqSnap.data().receiverEmail) === myEmail) {
                banner.classList.remove('hidden');
                document.getElementById('proReqAcceptBtn').onclick = async () => { await _proResolveRequestAction('accept', roomId, cleanPeer, myEmail); banner.classList.add('hidden'); };
                document.getElementById('proReqDeleteBtn').onclick = async () => { await _proResolveRequestAction('delete', roomId, cleanPeer, myEmail); banner.classList.add('hidden'); document.getElementById('proBackToInboxBtn').click(); };
                document.getElementById('proReqBlockBtn').onclick = async () => { await _proResolveRequestAction('block', roomId, cleanPeer, myEmail); banner.classList.add('hidden'); document.getElementById('proBackToInboxBtn').click(); };
            }
        } catch (e) {}
    }

    if (window._proTypingUnsub) window._proTypingUnsub();
    const safePeerKey = cleanPeer.replace(/[.@]/g, '_');
    window._proTypingUnsub = db.collection("typing_status").doc(roomId).onSnapshot((doc) => {
        const bar = document.getElementById('proTypingIndicatorBar');
        const nameEl = document.getElementById('proTypingUserName');
        if (!bar) return;
        const data = doc.exists ? doc.data() : {};
        if (data[safePeerKey] === true) {
            if (nameEl) nameEl.innerText = `${peerObj.name || 'User'} is typing...`;
            bar.classList.remove('hidden');
        } else {
            bar.classList.add('hidden');
        }
    }, () => {});

    if (window._proChatUnsub) window._proChatUnsub();
    const msgBox = document.getElementById('proChatMessagesBox');
    window._proChatUnsub = db.collection("messages").where("roomId", "==", roomId).onSnapshot((snap) => {
        if (!msgBox) return;
        msgBox.innerHTML = '';
        if (snap.empty) { msgBox.innerHTML = `<p class="text-center text-gray-500 text-xs py-8">Say Assalamu Alaikum or start chatting!</p>`; return; }
        const docs = snap.docs.slice().sort((a, b) => (a.data().timestamp?.seconds || 0) - (b.data().timestamp?.seconds || 0));
        docs.forEach(doc => {
            const m = doc.data();
            const sender = _proNormEmail(m.sender);
            const receiver = _proNormEmail(m.receiver);
            if (myEmail !== sender && myEmail !== receiver) return;

            const isMine = sender === myEmail;
            if (!isMine && m.seen === false) {
                doc.ref.update({ seen: true }).catch(() => {});
            }
            const bubble = document.createElement('div');
            bubble.className = `flex items-end gap-2 max-w-[82%] ${isMine ? 'ml-auto flex-row-reverse' : 'mr-auto'}`;
            const avatarSrc = _proSafeUrl(m.senderAvatar, isMine ? myAvatar : peerAvatar);
            const displayText = _proDecryptMessage(m.text || '', roomId);

            let mediaHtml = '';
            if (m.type === 'image' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<img src="${_proEscapeAttr(m.mediaUrl)}" class="rounded-xl max-h-60 object-cover mb-1.5">`;
            else if (m.type === 'video' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<video src="${_proEscapeAttr(m.mediaUrl)}" controls class="rounded-xl max-h-60 mb-1.5"></video>`;
            else if (m.type === 'audio' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<audio src="${_proEscapeAttr(m.mediaUrl)}" controls class="max-w-full mb-1.5"></audio>`;

            const replyHtml = m.replyTo ? `<div class="text-[11px] opacity-80 border-l-2 border-current pl-2 mb-1 truncate">↩ ${_proEscapeHtml(m.replyTo.senderName || '')}: ${_proEscapeHtml(m.replyTo.text || '')}</div>` : '';
            const reactions = m.reactions && typeof m.reactions === 'object' ? Object.values(m.reactions) : [];
            const rxHtml = reactions.length ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-white/15 text-xs mt-1 shadow">${reactions.join(' ')}</span>` : '';
            const statusTip = isMine ? `<span class="text-[10px] text-gray-400 mt-0.5 px-1">${m.edited ? 'Edited • ' : ''}${m.seen ? 'Seen' : 'Sent'}</span>` : '';

            bubble.innerHTML = `
                <img src="${_proEscapeAttr(avatarSrc)}" class="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0">
                <div class="flex flex-col ${isMine ? 'items-end' : 'items-start'} min-w-0">
                    <div class="pro-msg-bubble px-4 py-2.5 rounded-2xl text-[14px] leading-relaxed break-words shadow-md cursor-pointer" style="background:${isMine ? theme.mineBg : theme.peerBg};color:${isMine ? theme.mineText : theme.peerText};font-weight:${isMine ? '600' : '400'};">${replyHtml}${mediaHtml}${displayText ? `<span>${_proFormatText(displayText)}</span>` : ''}</div>
                    <div class="flex items-center gap-1 mt-0.5 px-1">${rxHtml}${statusTip}</div>
                </div>
            `;
            bubble.querySelector('.pro-msg-bubble').onclick = () => openProMessageActionSheet(doc.id, m, isMine, false, roomId);
            msgBox.appendChild(bubble);
        });
        msgBox.scrollTop = msgBox.scrollHeight;
    }, () => {});
};

function openProGroupThread(groupObj) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth || !groupObj) return;
    const myEmail = _proNormEmail(activeAuth.email);
    const theme = PRO_CHAT_THEMES[_proGetPrefs(myEmail).theme] || PRO_CHAT_THEMES.cyan;
    const grpKey = `group_${groupObj.id}`;

    window._proActivePeer = null;
    window._proActiveGroup = groupObj;

    document.getElementById('messengerInboxView').classList.add('hidden');
    const threadView = document.getElementById('messengerActiveThreadView');
    threadView.classList.remove('hidden');
    threadView.classList.add('flex');

    document.getElementById('proThreadName').innerText = groupObj.name || 'Group Chat';
    document.getElementById('proThreadAvatar').src = _proSafeUrl(groupObj.avatar, 'https://ui-avatars.com/api/?name=Group&background=00f2fe&color=090d16');
    document.getElementById('proThreadStatus').innerText = `${(groupObj.members || []).length} members`;
    document.getElementById('proIncomingRequestBanner')?.classList.add('hidden');

    if (window._proChatUnsub) window._proChatUnsub();
    const msgBox = document.getElementById('proChatMessagesBox');
    window._proChatUnsub = db.collection("group_messages").where("groupId", "==", groupObj.id).onSnapshot((snap) => {
        if (!msgBox) return;
        msgBox.innerHTML = '';
        if (snap.empty) { msgBox.innerHTML = `<p class="text-center text-gray-500 text-xs py-8">Group created! Send the first message.</p>`; return; }
        const docs = snap.docs.slice().sort((a, b) => (a.data().timestamp?.seconds || 0) - (b.data().timestamp?.seconds || 0));
        docs.forEach(doc => {
            const m = doc.data();
            const isMine = _proNormEmail(m.sender) === myEmail;
            const bubble = document.createElement('div');
            bubble.className = `flex items-end gap-2 max-w-[82%] ${isMine ? 'ml-auto flex-row-reverse' : 'mr-auto'}`;
            const avatarSrc = _proSafeUrl(m.senderAvatar, 'https://picsum.photos/seed/user/100/100');
            const displayText = _proDecryptMessage(m.text || '', grpKey);

            let mediaHtml = '';
            if (m.type === 'image' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<img src="${_proEscapeAttr(m.mediaUrl)}" class="rounded-xl max-h-60 object-cover mb-1.5">`;
            else if (m.type === 'video' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<video src="${_proEscapeAttr(m.mediaUrl)}" controls class="rounded-xl max-h-60 mb-1.5"></video>`;
            else if (m.type === 'audio' && _proIsSafeMedia(m.mediaUrl)) mediaHtml = `<audio src="${_proEscapeAttr(m.mediaUrl)}" controls class="max-w-full mb-1.5"></audio>`;

            const replyHtml = m.replyTo ? `<div class="text-[11px] opacity-80 border-l-2 border-current pl-2 mb-1 truncate">↩ ${_proEscapeHtml(m.replyTo.senderName || '')}: ${_proEscapeHtml(m.replyTo.text || '')}</div>` : '';
            const reactions = m.reactions && typeof m.reactions === 'object' ? Object.values(m.reactions) : [];
            const rxHtml = reactions.length ? `<span class="inline-flex items-center px-2 py-0.5 rounded-full bg-white/15 text-xs mt-1 shadow">${reactions.join(' ')}</span>` : '';

            bubble.innerHTML = `
                <img src="${_proEscapeAttr(avatarSrc)}" class="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0">
                <div class="flex flex-col ${isMine ? 'items-end' : 'items-start'} min-w-0">
                    ${!isMine ? `<span class="text-[10px] text-gray-400 mb-0.5 px-1">${_proEscapeHtml(m.senderName || 'Member')}</span>` : ''}
                    <div class="pro-msg-bubble px-4 py-2.5 rounded-2xl text-[14px] leading-relaxed break-words shadow-md cursor-pointer" style="background:${isMine ? theme.mineBg : theme.peerBg};color:${isMine ? theme.mineText : theme.peerText};font-weight:${isMine ? '600' : '400'};">${replyHtml}${mediaHtml}${displayText ? `<span>${_proFormatText(displayText)}</span>` : ''}</div>
                    <div class="flex items-center gap-1 mt-0.5 px-1">${rxHtml}${m.edited ? '<span class="text-[10px] text-gray-400">Edited</span>' : ''}</div>
                </div>
            `;
            bubble.querySelector('.pro-msg-bubble').onclick = () => openProMessageActionSheet(doc.id, m, isMine, true, grpKey);
            msgBox.appendChild(bubble);
        });
        msgBox.scrollTop = msgBox.scrollHeight;
    }, () => {});
}

// =========================================================================
// 5. FULL WEBRTC AUDIO & VIDEO CALLING ENGINE (WITH CAMERA SWITCH)
// =========================================================================
function ensureCallModalsExist() {
    if (!document.getElementById('zynqraIncomingCallModal')) {
        const incModal = document.createElement('div');
        incModal.id = 'zynqraIncomingCallModal';
        incModal.className = 'hidden fixed inset-0 bg-black/90 backdrop-blur-md z-[99998] flex items-center justify-center p-4';
        incModal.innerHTML = `
            <div class="bg-[#111827] border border-brand-cyan/40 rounded-3xl p-6 w-full max-w-sm text-center space-y-5 shadow-2xl">
                <img id="incomingCallerAvatar" src="https://picsum.photos/seed/user/100/100" class="w-20 h-20 rounded-full object-cover mx-auto border-2 border-brand-cyan animate-pulse">
                <div>
                    <p id="incomingCallTypeBadge" class="text-[11px] font-black uppercase text-brand-cyan tracking-wider">Incoming Call</p>
                    <h3 id="incomingCallerName" class="text-lg font-black text-white mt-1">Caller</h3>
                </div>
                <div class="flex items-center justify-center space-x-6 pt-2">
                    <button type="button" id="rejectIncomingCallBtn" class="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer shadow-lg">
                        <i class="fa-solid fa-phone-slash text-lg"></i>
                    </button>
                    <button type="button" id="acceptIncomingCallBtn" class="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-dark-950 flex items-center justify-center cursor-pointer shadow-lg animate-bounce">
                        <i class="fa-solid fa-phone text-lg"></i>
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(incModal);
    }

    if (!document.getElementById('zynqraActiveCallScreen')) {
        const callScreen = document.createElement('div');
        callScreen.id = 'zynqraActiveCallScreen';
        callScreen.className = 'hidden fixed inset-0 bg-[#050811] z-[99999] flex flex-col justify-between p-4 text-white';
        callScreen.innerHTML = `
            <div class="flex items-center justify-between z-10 bg-black/40 px-4 py-2.5 rounded-2xl border border-white/10">
                <div>
                    <h3 id="activeCallPeerName" class="text-sm font-black text-white">In Call</h3>
                    <p id="activeCallStatusText" class="text-[11px] text-emerald-400 font-bold">Connecting...</p>
                </div>
                <span class="bg-brand-cyan/20 text-brand-cyan text-[10px] font-black px-2.5 py-1 rounded-full">Encrypted WebRTC</span>
            </div>

            <div class="relative flex-1 my-3 rounded-3xl overflow-hidden bg-dark-900 border border-white/10 flex items-center justify-center">
                <video id="remoteCallVideo" autoplay playsinline class="w-full h-full object-cover"></video>
                <div id="audioCallAvatarPlaceholder" class="hidden flex flex-col items-center space-y-3">
                    <img id="activeCallPeerAvatar" src="https://picsum.photos/seed/user/100/100" class="w-28 h-28 rounded-full object-cover border-4 border-brand-cyan shadow-2xl">
                    <p class="text-xs text-gray-300 font-bold">Voice Call Active</p>
                </div>
                <video id="localCallVideo" autoplay muted playsinline class="w-28 h-40 object-cover rounded-2xl border-2 border-brand-cyan absolute bottom-3 right-3 bg-black shadow-xl"></video>
            </div>

            <div class="flex items-center justify-center space-x-4 pb-3 z-10">
                <button type="button" id="toggleCallMicBtn" class="w-12 h-12 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer border border-white/15" title="Mute/Unmute">
                    <i class="fa-solid fa-microphone text-base"></i>
                </button>
                <button type="button" id="switchCallCameraBtn" class="w-12 h-12 rounded-full bg-dark-800 hover:bg-dark-700 text-brand-cyan flex items-center justify-center cursor-pointer border border-white/15" title="Switch Front/Back Camera">
                    <i class="fa-solid fa-camera-rotate text-base"></i>
                </button>
                <button type="button" id="endActiveCallBtn" class="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer shadow-xl" title="End Call">
                    <i class="fa-solid fa-phone-slash text-lg"></i>
                </button>
                <button type="button" id="toggleCallCamBtn" class="w-12 h-12 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer border border-white/15" title="Camera On/Off">
                    <i class="fa-solid fa-video text-base"></i>
                </button>
            </div>
        `;
        document.body.appendChild(callScreen);
    }
}

async function switchWebRTCCamera() {
    if (!localStream || !peerConnection) return;
    _proCallFacingMode = _proCallFacingMode === 'user' ? 'environment' : 'user';
    try {
        const newStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: _proCallFacingMode },
            audio: false
        });
        const newVideoTrack = newStream.getVideoTracks()[0];
        if (!newVideoTrack) return;

        const sender = peerConnection.getSenders().find(s => s.track && s.track.kind === 'video');
        if (sender) await sender.replaceTrack(newVideoTrack);

        const oldVideoTrack = localStream.getVideoTracks()[0];
        if (oldVideoTrack) {
            localStream.removeTrack(oldVideoTrack);
            oldVideoTrack.stop();
        }
        localStream.addTrack(newVideoTrack);

        const localVid = document.getElementById('localCallVideo');
        if (localVid) localVid.srcObject = localStream;
        showToast(_proCallFacingMode === 'user' ? 'Front camera active' : 'Back camera active');
    } catch (err) {
        showToast('Could not switch camera.', 'error');
    }
}

function setupWebRTCUIHandlers() {
    ensureCallModalsExist();
    document.getElementById('endActiveCallBtn').onclick = () => endCurrentWebRTCCall();
    document.getElementById('switchCallCameraBtn').onclick = () => switchWebRTCCamera();

    document.getElementById('toggleCallMicBtn').onclick = (e) => {
        if (!localStream) return;
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            e.currentTarget.innerHTML = audioTrack.enabled ? '<i class="fa-solid fa-microphone text-base"></i>' : '<i class="fa-solid fa-microphone-slash text-red-400 text-base"></i>';
        }
    };

    document.getElementById('toggleCallCamBtn').onclick = (e) => {
        if (!localStream) return;
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            e.currentTarget.innerHTML = videoTrack.enabled ? '<i class="fa-solid fa-video text-base"></i>' : '<i class="fa-solid fa-video-slash text-red-400 text-base"></i>';
        }
    };
}

async function startWebRTCCall(peerObj, callType = 'video') {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth || !peerObj?.email) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    ensureCallModalsExist();
    setupWebRTCUIHandlers();

    const myEmail = _proNormEmail(activeAuth.email);
    const peerEmail = _proNormEmail(peerObj.email);
    _proCallFacingMode = 'user';

    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: callType === 'video' ? { facingMode: _proCallFacingMode } : false
        });
    } catch (err) {
        showToast('Microphone/Camera permission denied: ' + _proEscapeHtml(err.message), 'error');
        return;
    }

    const callScreen = document.getElementById('zynqraActiveCallScreen');
    callScreen.classList.remove('hidden');
    document.getElementById('activeCallPeerName').innerText = peerObj.name || peerEmail;
    document.getElementById('activeCallPeerAvatar').src = _proSafeUrl(peerObj.avatar, 'https://picsum.photos/seed/user/100/100');
    document.getElementById('activeCallStatusText').innerText = callType === 'video' ? 'Calling (Video)...' : 'Calling (Audio)...';

    const localVid = document.getElementById('localCallVideo');
    const remoteVid = document.getElementById('remoteCallVideo');
    const audioPlaceholder = document.getElementById('audioCallAvatarPlaceholder');

    if (callType === 'video') {
        localVid.classList.remove('hidden'); remoteVid.classList.remove('hidden'); audioPlaceholder.classList.add('hidden');
        localVid.srcObject = localStream;
    } else {
        localVid.classList.add('hidden'); remoteVid.classList.add('hidden'); audioPlaceholder.classList.remove('hidden');
    }

    peerConnection = new RTCPeerConnection(rtcConfig);
    remoteStream = new MediaStream();
    remoteVid.srcObject = remoteStream;

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = (event) => {
        event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
        document.getElementById('activeCallStatusText').innerText = 'Connected';
    };

    const callDocRef = db.collection("calls").doc();
    currentCallId = callDocRef.id;
    const offerCandidates = callDocRef.collection("offerCandidates");
    const answerCandidates = callDocRef.collection("answerCandidates");

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) offerCandidates.add(event.candidate.toJSON());
    };

    const offerDescription = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offerDescription);

    await callDocRef.set({
        callerEmail: myEmail,
        callerName: currentUser?.name || activeAuth.displayName || myEmail,
        callerAvatar: _proSafeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100'),
        receiverEmail: peerEmail,
        callType,
        status: 'ringing',
        offer: { type: offerDescription.type, sdp: offerDescription.sdp },
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
    });

    unsubscribeActiveCallDoc = callDocRef.onSnapshot(async (snapshot) => {
        const data = snapshot.data();
        if (!data) return;
        if (data.status === 'rejected' || data.status === 'ended') {
            showToast('Call ended.');
            endCurrentWebRTCCall(false);
            return;
        }
        if (!peerConnection.currentRemoteDescription && data.answer) {
            const answerDescription = new RTCSessionDescription(data.answer);
            await peerConnection.setRemoteDescription(answerDescription);
            document.getElementById('activeCallStatusText').innerText = 'Connected';
        }
    });

    answerCandidates.onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added' && peerConnection) {
                peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data())).catch(() => {});
            }
        });
    });
}

function listenForIncomingCalls() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    ensureCallModalsExist();
    const myEmail = _proNormEmail(activeAuth.email);

    if (unsubscribeCall) unsubscribeCall();
    unsubscribeCall = db.collection("calls").where("receiverEmail", "==", myEmail).where("status", "==", "ringing").onSnapshot((snap) => {
        const incModal = document.getElementById('zynqraIncomingCallModal');
        if (snap.empty) { incModal?.classList.add('hidden'); return; }

        const callDoc = snap.docs[0];
        const callData = callDoc.data();
        document.getElementById('incomingCallerName').innerText = callData.callerName || callData.callerEmail;
        document.getElementById('incomingCallerAvatar').src = _proSafeUrl(callData.callerAvatar, 'https://picsum.photos/seed/user/100/100');
        document.getElementById('incomingCallTypeBadge').innerText = callData.callType === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Audio Call';
        incModal.classList.remove('hidden');

        document.getElementById('rejectIncomingCallBtn').onclick = async () => {
            await db.collection("calls").doc(callDoc.id).update({ status: 'rejected' });
            incModal.classList.add('hidden');
        };

        document.getElementById('acceptIncomingCallBtn').onclick = async () => {
            incModal.classList.add('hidden');
            await answerIncomingWebRTCCall(callDoc.id, callData);
        };
    }, () => {});
}

async function answerIncomingWebRTCCall(callId, callData) {
    ensureCallModalsExist();
    setupWebRTCUIHandlers();
    currentCallId = callId;
    const callType = callData.callType || 'video';
    _proCallFacingMode = 'user';

    try {
        localStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: callType === 'video' ? { facingMode: _proCallFacingMode } : false
        });
    } catch (err) {
        showToast('Microphone/Camera permission denied.', 'error');
        return;
    }

    const callScreen = document.getElementById('zynqraActiveCallScreen');
    callScreen.classList.remove('hidden');
    document.getElementById('activeCallPeerName').innerText = callData.callerName || callData.callerEmail;
    document.getElementById('activeCallPeerAvatar').src = _proSafeUrl(callData.callerAvatar, 'https://picsum.photos/seed/user/100/100');
    document.getElementById('activeCallStatusText').innerText = 'Connected';

    const localVid = document.getElementById('localCallVideo');
    const remoteVid = document.getElementById('remoteCallVideo');
    const audioPlaceholder = document.getElementById('audioCallAvatarPlaceholder');

    if (callType === 'video') {
        localVid.classList.remove('hidden'); remoteVid.classList.remove('hidden'); audioPlaceholder.classList.add('hidden');
        localVid.srcObject = localStream;
    } else {
        localVid.classList.add('hidden'); remoteVid.classList.add('hidden'); audioPlaceholder.classList.remove('hidden');
    }

    peerConnection = new RTCPeerConnection(rtcConfig);
    remoteStream = new MediaStream();
    remoteVid.srcObject = remoteStream;

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = (event) => {
        event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
    };

    const callDocRef = db.collection("calls").doc(callId);
    const offerCandidates = callDocRef.collection("offerCandidates");
    const answerCandidates = callDocRef.collection("answerCandidates");

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) answerCandidates.add(event.candidate.toJSON());
    };

    await peerConnection.setRemoteDescription(new RTCSessionDescription(callData.offer));
    const answerDescription = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answerDescription);

    await callDocRef.update({
        status: 'connected',
        answer: { type: answerDescription.type, sdp: answerDescription.sdp }
    });

    offerCandidates.onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added' && peerConnection) {
                peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data())).catch(() => {});
            }
        });
    });

    unsubscribeActiveCallDoc = callDocRef.onSnapshot((snap) => {
        if (snap.data()?.status === 'ended') {
            showToast('Call ended.');
            endCurrentWebRTCCall(false);
        }
    });
}

async function endCurrentWebRTCCall(notifyRemote = true) {
    if (notifyRemote && currentCallId) {
        await db.collection("calls").doc(currentCallId).update({ status: 'ended' }).catch(() => {});
    }
    if (unsubscribeActiveCallDoc) { unsubscribeActiveCallDoc(); unsubscribeActiveCallDoc = null; }
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    currentCallId = null;
    document.getElementById('zynqraActiveCallScreen')?.classList.add('hidden');
}

// প্রোফাইল থেকে সরাসরি চ্যাটে আসার জন্য ব্রিজ
window.openDirectChatFromProfile = function (email) {
    window.openChatWithUser(email);
};
