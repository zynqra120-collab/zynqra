// =========================================================================
// 11-creators-directory.js - Fast Creators Directory, Follow Back, Search & Channel Bridge
// =========================================================================
(function () {
    const CACHE_KEY = 'zynqra_creators_cache_v1';
    const CACHE_TTL_MS = 2 * 60 * 1000;
    const ACCEPTED_STORAGE_KEY = 'zynqra_accepted_requests_v1';
    const FOLLOWING_STORAGE_KEY = 'zynqra_following_map_v1';
    const REQUESTED_STORAGE_KEY = 'zynqra_requested_map_v1';
    const BLOCKED_STORAGE_KEY = 'zynqra_blocked_requests_v1';
    const PENDING_INBOX_STORAGE_KEY = 'zynqra_pending_requests_inbox_v1';

    let _creatorsCache = [];
    let _followingSet = new Set();
    let _followerOfMeSet = new Set();
    let _requestedSet = new Set();
    let _acceptedSet = new Set();
    let _blockedSet = new Set();
    let _incomingRequestsMap = new Map();
    let _activeFilter = 'all';
    let _searchQuery = '';
    let _dirUnsub = null;
    let _outReqUnsub = null;
    let _inReqUnsub = null;
    let _outReqUnsubV2 = null;
    let _inReqUnsubV2 = null;
    let _followersUnsub = null;
    let _myFollowingUnsub = null;
    let _busyFollow = new Set();
    let _busyReq = new Set();
    let _activeExtEmail = '';
    let _profileObserver = null;
    let _rafSyncId = null;

    function _norm(email) {
        return String(email || '').toLowerCase().trim();
    }

    function _formatDisplayName(name, fallbackEmail) {
        const raw = String(name || fallbackEmail || 'Creator').trim();
        const base = raw.includes('@') ? raw.split('@')[0] : raw;
        const cleaned = base.replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (!cleaned) return 'Creator';
        return cleaned.replace(/\b([a-zA-Z])/g, (m) => m.toUpperCase());
    }

    function _getDb() {
        if (typeof db !== 'undefined' && db) return db;
        if (window.db) return window.db;
        if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') return firebase.firestore();
        return null;
    }

    function _getAuth() {
        if (typeof auth !== 'undefined' && auth) return auth;
        if (window.auth) return window.auth;
        if (typeof firebase !== 'undefined' && typeof firebase.auth === 'function') return firebase.auth();
        return null;
    }

    function _myEmail() {
        return _norm(window.currentUser?.email || _getAuth()?.currentUser?.email || '');
    }

    function _toast(msg, type = 'success') {
        if (typeof showToast === 'function') showToast(msg, type);
    }

    function _safeText(v, fallback = '') {
        const s = String(v ?? fallback);
        return typeof sanitizeHTML === 'function' ? sanitizeHTML(s) : s.replace(/[&<>"']/g, '');
    }

    function _safeImg(url, name) {
        const fb = `https://ui-avatars.com/api/?name=${encodeURIComponent(_formatDisplayName(name, 'Creator'))}&background=0f172a&color=00f2fe`;
        return typeof safeUrl === 'function' ? safeUrl(url, fb) : (url || fb);
    }

    function _safeBanner(url) {
        const fb = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop';
        return typeof safeUrl === 'function' ? safeUrl(url, fb) : (url || fb);
    }

    function _fmtNum(n) {
        const num = Number(n || 0);
        return typeof formatNumber === 'function' ? formatNumber(num) : String(num);
    }

    function _readLocalSet(storageKey) {
        try {
            const me = _myEmail();
            if (!me) return new Set();
            const raw = JSON.parse(localStorage.getItem(storageKey) || '{}');
            const list = Array.isArray(raw?.[me]) ? raw[me] : [];
            return new Set(list.map(_norm).filter(Boolean));
        } catch (e) {
            return new Set();
        }
    }

    function _writeLocalSet(storageKey, setObj) {
        try {
            const me = _myEmail();
            if (!me) return;
            const raw = JSON.parse(localStorage.getItem(storageKey) || '{}');
            raw[me] = Array.from(setObj);
            localStorage.setItem(storageKey, JSON.stringify(raw));
        } catch (e) {}
    }

    function _readInboxMap(targetEmail) {
        try {
            const who = _norm(targetEmail || _myEmail());
            if (!who) return new Map();
            const raw = JSON.parse(localStorage.getItem(PENDING_INBOX_STORAGE_KEY) || '{}');
            const list = Array.isArray(raw?.[who]) ? raw[who] : [];
            const map = new Map();
            list.forEach(item => {
                const from = _norm(item?.fromEmail || item?.senderEmail);
                if (from && from !== who) map.set(from, { ...item, fromEmail: from });
            });
            return map;
        } catch (e) {
            return new Map();
        }
    }

    function _writeInboxMap(targetEmail, mapObj) {
        try {
            const who = _norm(targetEmail || _myEmail());
            if (!who) return;
            const raw = JSON.parse(localStorage.getItem(PENDING_INBOX_STORAGE_KEY) || '{}');
            raw[who] = Array.from(mapObj.values());
            localStorage.setItem(PENDING_INBOX_STORAGE_KEY, JSON.stringify(raw));
            window.dispatchEvent(new CustomEvent('zynqra:message-requests-updated', {
                detail: { email: who, requests: raw[who] }
            }));
        } catch (e) {}
    }

    function _readAcceptedLocal() {
        return _readLocalSet(ACCEPTED_STORAGE_KEY);
    }

    function _writeAcceptedLocal(setObj) {
        _writeLocalSet(ACCEPTED_STORAGE_KEY, setObj);
    }

    function _readSessionCache() {
        try {
            const raw = sessionStorage.getItem(CACHE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || !Array.isArray(parsed.list)) return null;
            if (Date.now() - Number(parsed.ts || 0) > CACHE_TTL_MS) return null;
            return parsed.list;
        } catch (e) {
            return null;
        }
    }

    function _writeSessionCache(list) {
        try {
            sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), list: list.slice(0, 150) }));
        } catch (e) {}
    }

    function _syncFollowerDomEverywhere(email, followersCount, followingCount) {
        const cleanEmail = _norm(email);
        if (!cleanEmail) return;
        const safeFollowers = Math.max(0, Number(followersCount || 0));
        const safeFollowing = typeof followingCount === 'number' ? Math.max(0, followingCount) : undefined;

        document.querySelectorAll(`[data-followers-email="${cleanEmail}"]`).forEach(el => {
            const isProfileCap = /\bFollowers\b/.test(el.textContent || '') && !/\bfollowers\b/.test(el.textContent || '');
            const nextTxt = isProfileCap ? `${_fmtNum(safeFollowers)} Followers` : `${_fmtNum(safeFollowers)} followers`;
            if (el.textContent !== nextTxt) el.textContent = nextTxt;
        });
        if (typeof safeFollowing === 'number') {
            document.querySelectorAll(`[data-following-email="${cleanEmail}"]`).forEach(el => {
                const isProfileCap = /\bFollowing\b/.test(el.textContent || '') && !/\bfollowing\b/.test(el.textContent || '');
                const nextTxt = isProfileCap ? `${_fmtNum(safeFollowing)} Following` : `${_fmtNum(safeFollowing)} following`;
                if (el.textContent !== nextTxt) el.textContent = nextTxt;
            });
        }

        const me = _myEmail();
        if (me && cleanEmail === me) {
            const profSec = document.getElementById('page-profile');
            if (profSec) {
                profSec.querySelectorAll('span, p, div, button').forEach(node => {
                    if (node.children.length === 0) {
                        const t = (node.textContent || '').trim();
                        if (/^\d[\d,.\s]*\s*Followers$/i.test(t)) {
                            const nextTxt = `${_fmtNum(safeFollowers)} Followers`;
                            if (node.textContent !== nextTxt) node.textContent = nextTxt;
                        }
                        if (typeof safeFollowing === 'number' && /^\d[\d,.\s]*\s*Following$/i.test(t)) {
                            const nextTxt = `${_fmtNum(safeFollowing)} Following`;
                            if (node.textContent !== nextTxt) node.textContent = nextTxt;
                        }
                    }
                });
            }
        }
    }

    function _scheduleProfileSync() {
        if (_rafSyncId) return;
        _rafSyncId = requestAnimationFrame(() => {
            _rafSyncId = null;
            const me = _myEmail();
            if (!me) return;
            const f = Number(localStorage.getItem(`zynqra_followers_${me}`) || 0);
            const fg = Number(localStorage.getItem(`zynqra_following_${me}`) || 0);
            if (f > 0 || fg > 0) {
                _syncFollowerDomEverywhere(me, f, fg);
            }
            _renderPendingRequestsIntoSettingsDom();
        });
    }

    function _installProfileObserver() {
        if (_profileObserver) return;
        const target = document.getElementById('page-profile') || document.body;
        if (!target) return;
        _profileObserver = new MutationObserver(() => {
            _scheduleProfileSync();
        });
        _profileObserver.observe(target, { childList: true, subtree: true });
    }

    function _emitFollowerSync(email, followersCount, followingCount) {
        const cleanEmail = _norm(email);
        if (!cleanEmail) return;
        const safeFollowers = Math.max(0, Number(followersCount || 0));
        try {
            localStorage.setItem(`zynqra_followers_${cleanEmail}`, String(safeFollowers));
            if (typeof followingCount === 'number') {
                localStorage.setItem(`zynqra_following_${cleanEmail}`, String(Math.max(0, followingCount)));
            }
            _syncFollowerDomEverywhere(cleanEmail, safeFollowers, followingCount);
            window.dispatchEvent(new CustomEvent('zynqra:follower-count-updated', {
                detail: {
                    email: cleanEmail,
                    followersCount: safeFollowers,
                    followingCount: typeof followingCount === 'number' ? Math.max(0, followingCount) : undefined
                }
            }));
        } catch (e) {}
    }

    function _updateCachedFollowerCount(email, delta) {
        const cleanEmail = _norm(email);
        if (!cleanEmail) return null;
        let updatedCount = 0;
        let found = false;
        _creatorsCache = _creatorsCache.map(u => {
            if (_norm(u.email) !== cleanEmail) return u;
            found = true;
            updatedCount = Math.max(0, Number(u.followersCount || 0) + delta);
            return { ...u, followersCount: updatedCount };
        });
        if (!found) {
            updatedCount = Math.max(0, Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) || 0) + delta);
        }
        _writeSessionCache(_creatorsCache);
        _emitFollowerSync(cleanEmail, updatedCount);
        return updatedCount;
    }

    function _updateCachedFollowingCount(email, delta) {
        const cleanEmail = _norm(email);
        if (!cleanEmail) return null;
        const curFollowers = Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) || 0);
        const nextFollowing = Math.max(0, Number(localStorage.getItem(`zynqra_following_${cleanEmail}`) || 0) + delta);
        _creatorsCache = _creatorsCache.map(u => {
            if (_norm(u.email) !== cleanEmail) return u;
            return { ...u, followingCount: nextFollowing };
        });
        _writeSessionCache(_creatorsCache);
        _emitFollowerSync(cleanEmail, curFollowers, nextFollowing);
        return nextFollowing;
    }

    async function _recountAndSyncUserStats(email) {
        const clean = _norm(email);
        const dbInst = _getDb();
        if (!clean) return;
        const localF = Number(localStorage.getItem(`zynqra_followers_${clean}`) || 0);
        const localFg = Number(localStorage.getItem(`zynqra_following_${clean}`) || 0);
        if (!dbInst) {
            _emitFollowerSync(clean, localF, localFg);
            return;
        }
        try {
            const [fSnap, fgSnap] = await Promise.all([
                dbInst.collection('users').doc(clean).collection('followers').get().catch(() => null),
                dbInst.collection('users').doc(clean).collection('following').get().catch(() => null)
            ]);
            const fCount = fSnap ? fSnap.size : localF;
            const fgCount = fgSnap ? fgSnap.size : localFg;
            await dbInst.collection('users').doc(clean).set({
                followersCount: fCount,
                subs: fCount,
                followingCount: fgCount
            }, { merge: true }).catch(() => {});
            _creatorsCache = _creatorsCache.map(u => {
                if (_norm(u.email) !== clean) return u;
                return { ...u, followersCount: fCount, followingCount: fgCount };
            });
            _writeSessionCache(_creatorsCache);
            _emitFollowerSync(clean, fCount, fgCount);
        } catch (e) {
            _emitFollowerSync(clean, localF, localFg);
        }
    }

    function _mergeFallbackCreators(baseMap) {
        const vids = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
        const posts = Array.isArray(window.globalAllPosts) ? window.globalAllPosts : [];
        const me = _myEmail();
        const pushItem = (email, name, avatar, bio) => {
            const e = _norm(email);
            if (!e || !e.includes('@') || (me && e === me)) return;
            const existing = baseMap.get(e);
            const cachedFollowers = Number(localStorage.getItem(`zynqra_followers_${e}`) || 0);
            const displayName = _formatDisplayName(name, e);
            if (!existing) {
                baseMap.set(e, {
                    email: e,
                    name: displayName,
                    handle: '@' + e.split('@')[0],
                    avatar: _safeImg(avatar, displayName),
                    banner: _safeBanner(localStorage.getItem(`zynqra_banner_${e}`)),
                    bio: bio || 'Zynqra Creator',
                    followersCount: cachedFollowers,
                    followingCount: Number(localStorage.getItem(`zynqra_following_${e}`) || 0),
                    totalViews: 0,
                    verified: false
                });
            }
        };

        vids.forEach(v => pushItem(
            v.uploaderEmail || v.userEmail || v.email,
            v.uploaderName || v.channelName,
            v.uploaderAvatar || v.channelAvatar,
            ''
        ));
        posts.forEach(p => pushItem(
            p.authorEmail || p.email,
            p.authorName,
            p.authorAvatar,
            ''
        ));
    }

    function _getCreatorRecord(email) {
        const clean = _norm(email);
        const found = _creatorsCache.find(u => _norm(u.email) === clean);
        if (found) return found;
        const rawName = localStorage.getItem(`zynqra_name_${clean}`) || clean.split('@')[0] || 'Creator';
        const displayName = _formatDisplayName(rawName, clean);
        return {
            email: clean,
            name: displayName,
            handle: '@' + (clean.split('@')[0] || 'creator'),
            avatar: _safeImg(localStorage.getItem(`zynqra_avatar_${clean}`), displayName),
            banner: _safeBanner(localStorage.getItem(`zynqra_banner_${clean}`)),
            bio: localStorage.getItem(`zynqra_bio_${clean}`) || 'Zynqra Creator',
            followersCount: Number(localStorage.getItem(`zynqra_followers_${clean}`) || 0),
            followingCount: Number(localStorage.getItem(`zynqra_following_${clean}`) || 0),
            totalViews: 0,
            verified: false
        };
    }

    function _showTargetPage(pageId) {
        if (typeof switchPage === 'function') {
            try { switchPage(pageId.replace(/^page-/, '')); } catch (e) {}
        }
        const target = document.getElementById(pageId);
        if (target) {
            document.querySelectorAll('[id^="page-"]').forEach(p => {
                if (p !== target) p.classList.add('hidden');
            });
            target.classList.remove('hidden');
            target.style.display = '';
        }
        return target;
    }

    function _renderChannelStyleExternalProfile(targetEmail, userObj, videos) {
        const page = _showTargetPage('page-external-profile');
        if (!page) return;

        const me = _myEmail();
        const clean = _norm(targetEmail);
        const isFollowing = _followingSet.has(clean);
        const followsMe = _followerOfMeSet.has(clean);
        const isAccepted = _acceptedSet.has(clean);
        const isReq = _requestedSet.has(clean);
        const isBlocked = _blockedSet.has(clean);

        const followLabel = isFollowing ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
        const followClass = isFollowing
            ? 'bg-white/15 text-white border border-white/15'
            : (followsMe ? 'bg-cyan-400 text-black' : 'bg-white text-black');

        const safeName = _safeText(_formatDisplayName(userObj.name, clean));
        const msgActionHtml = isBlocked
            ? `<span class="px-4 py-2 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 font-bold text-xs">Blocked</span>`
            : isAccepted
                ? `<button type="button" data-msg-email="${clean}" data-msg-name="${safeName}" data-msg-avatar="${_safeImg(userObj.avatar, safeName)}" class="px-4 py-2 rounded-full bg-emerald-400 text-black font-extrabold text-xs cursor-pointer">
                       <i class="fa-solid fa-comment-dots mr-1"></i>Messenger
                   </button>`
                : `<button type="button" data-req-email="${clean}" class="px-4 py-2 rounded-full ${isReq ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-cyan-400 text-black'} font-bold text-xs cursor-pointer">
                       <i class="fa-solid fa-paper-plane mr-1"></i>${isReq ? 'Requested' : 'Request'}
                   </button>`;

        const bannerUrl = _safeBanner(userObj.banner);
        const avatarUrl = _safeImg(userObj.avatar, safeName);

        page.innerHTML = `
            <div class="w-full pb-24">
                <div class="relative w-full h-36 sm:h-48 bg-dark-800 overflow-hidden">
                    <img src="${bannerUrl}" class="w-full h-full object-cover">
                    <button type="button" id="zynqraExtBackBtn" class="absolute top-3 left-3 bg-black/75 text-white text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer">
                        <i class="fa-solid fa-arrow-left mr-1"></i> Back
                    </button>
                </div>
                <div class="px-4 pt-3 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 bg-[#0f0f0f]">
                    <div class="flex items-center space-x-3.5">
                        <img src="${avatarUrl}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/20 -mt-8 sm:-mt-10 bg-dark-900 shadow-xl">
                        <div>
                            <h2 class="text-white font-extrabold text-lg flex items-center gap-1.5">
                                <span>${safeName}</span>
                                ${userObj.verified ? '<i class="fa-solid fa-circle-check text-cyan-400 text-sm"></i>' : ''}
                            </h2>
                            <p class="text-gray-400 text-xs">@${_safeText(clean.split('@')[0])}</p>
                            <p class="text-gray-300 text-xs mt-1 max-w-md">${_safeText(userObj.bio || '')}</p>
                            <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                                <span class="text-white font-bold" data-followers-email="${clean}">${_fmtNum(userObj.followersCount)} Followers</span>
                                <span class="text-gray-300 font-bold" data-following-email="${clean}">${_fmtNum(userObj.followingCount || 0)} Following</span>
                                <span class="text-cyan-300 font-bold">${_fmtNum(userObj.totalViews)} Total Views</span>
                            </div>
                        </div>
                    </div>
                    ${me !== clean ? `
                        <div class="flex flex-wrap items-center gap-2">
                            <button type="button" data-follow-email="${clean}" class="px-5 py-2 rounded-full ${followClass} font-bold text-xs cursor-pointer transition">
                                ${followLabel}
                            </button>
                            ${msgActionHtml}
                        </div>
                    ` : ''}
                </div>
                <div id="externalProfileTabsContainer"></div>
            </div>
        `;

        if (typeof renderTabbedChannelContent === 'function') {
            renderTabbedChannelContent('externalProfileTabsContainer', clean, false);
        } else {
            const box = document.getElementById('externalProfileTabsContainer');
            if (box) {
                box.innerHTML = videos.length
                    ? `<div class="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">${videos.map(v => `
                        <div class="bg-[#161616] border border-white/10 rounded-xl overflow-hidden cursor-pointer" data-ext-play-id="${_safeText(v.id || '')}">
                            <img src="${_safeImg(v.thumbnail || v.thumb, v.title)}" class="w-full aspect-video object-cover bg-black">
                            <div class="p-2.5"><p class="text-xs font-bold text-white line-clamp-2">${_safeText(v.title || 'Video')}</p></div>
                        </div>
                    `).join('')}</div>`
                    : `<p class="text-gray-500 text-xs text-center py-10">No videos uploaded yet.</p>`;
            }
        }
    }

    function _renderPendingRequestsIntoSettingsDom() {
        const me = _myEmail();
        if (!me) return;
        const container = document.getElementById('settPendingRequestsContainer');
        if (!container) return;

        const inboxMap = _incomingRequestsMap.size ? _incomingRequestsMap : _readInboxMap(me);
        const dedup = new Map();
        inboxMap.forEach((r, key) => {
            const from = _norm(r?.fromEmail || key);
            if (!from || from === me) return;
            if (r?.status === 'pending' && !_blockedSet.has(from) && !_acceptedSet.has(from)) {
                dedup.set(from, { ...r, fromEmail: from });
            }
        });
        const pendingList = Array.from(dedup.values());

        if (!pendingList.length) {
            container.innerHTML = `<div class="rounded-xl bg-white/5 border border-white/10 p-4 text-center text-xs text-gray-400">কোনো পেন্ডিং মেসেজ রিকোয়েস্ট নেই।</div>`;
            return;
        }

        container.innerHTML = pendingList.map(r => {
            const from = _norm(r.fromEmail);
            const reqId = _safeText(r.id || [me, from].sort().join('_'));
            const name = _safeText(_formatDisplayName(r.fromName || r.senderName, from));
            const avatar = _safeImg(r.fromAvatar || r.senderAvatar, name);
            return `
                <div class="flex items-center justify-between gap-3 rounded-xl bg-[#121824] border border-white/10 p-3">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <img src="${avatar}" class="w-10 h-10 rounded-full object-cover shrink-0">
                        <div class="min-w-0">
                            <p class="text-xs font-bold text-white truncate">${name}</p>
                            <p class="text-[11px] text-gray-400 truncate">${_safeText(r.lastText || 'Sent a request')}</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="window.zynqraAcceptMessageRequest('${reqId}','${from}')" class="px-2.5 py-1.5 rounded-lg bg-emerald-400 text-black text-[11px] font-extrabold cursor-pointer">Accept</button>
                        <button type="button" onclick="window.zynqraDeleteMessageRequest('${reqId}','${from}')" class="px-2.5 py-1.5 rounded-lg bg-white/10 text-gray-200 text-[11px] font-bold cursor-pointer">Delete</button>
                        <button type="button" onclick="window.zynqraBlockMessageRequest('${reqId}','${from}')" class="px-2.5 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-[11px] font-bold cursor-pointer">Block</button>
                    </div>
                </div>
            `;
        }).join('');
    }

    window.closeExternalProfileOverlay = function () {
        const el = document.getElementById('zynqraExtProfileOverlay');
        if (el) el.classList.add('hidden');
        _activeExtEmail = '';
    };

    window.openExternalProfileByEmail = async function (email) {
        const clean = _norm(email);
        if (!clean) return;
        const me = _myEmail();
        window.closeCreatorsDirectoryPage();
        window.closeExternalProfileOverlay();

        if (me && clean === me) {
            _showTargetPage('page-profile');
            if (typeof window.loadUserProfile === 'function') window.loadUserProfile();
            _recountAndSyncUserStats(me);
            return;
        }

        _activeExtEmail = clean;
        let userObj = _getCreatorRecord(clean);
        const allVids = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
        let userVids = allVids.filter(v => _norm(v.uploaderEmail || v.userEmail || v.email) === clean);

        await _syncSocialSets();
        _renderChannelStyleExternalProfile(clean, userObj, userVids);

        const dbInst = _getDb();
        if (!dbInst) return;

        try {
            const [uDoc, vSnap, fSnap, fgSnap] = await Promise.all([
                dbInst.collection('users').doc(clean).get().catch(() => null),
                dbInst.collection('videos').where('uploaderEmail', '==', clean).limit(40).get().catch(() => null),
                dbInst.collection('users').doc(clean).collection('followers').get().catch(() => null),
                dbInst.collection('users').doc(clean).collection('following').get().catch(() => null)
            ]);
            if (uDoc && uDoc.exists) {
                const d = uDoc.data() || {};
                const fCount = fSnap ? fSnap.size : Number(d.followersCount ?? d.subs ?? userObj.followersCount ?? 0);
                const fgCount = fgSnap ? fgSnap.size : Number(d.followingCount ?? userObj.followingCount ?? 0);
                const dispName = _formatDisplayName(d.name || userObj.name, clean);
                userObj = {
                    email: clean,
                    name: dispName,
                    handle: d.handle || '@' + clean.split('@')[0],
                    avatar: _safeImg(d.avatar, dispName),
                    banner: _safeBanner(d.banner || userObj.banner),
                    bio: d.bio || userObj.bio || '',
                    followersCount: fCount,
                    followingCount: fgCount,
                    totalViews: Number(d.totalViews || userObj.totalViews || 0),
                    verified: Boolean(d.verified)
                };
                _emitFollowerSync(clean, userObj.followersCount, userObj.followingCount);
            }
            if (vSnap && !vSnap.empty) {
                userVids = [];
                vSnap.forEach(doc => userVids.push({ id: doc.id, ...doc.data() }));
            }
            if (_activeExtEmail === clean) {
                _renderChannelStyleExternalProfile(clean, userObj, userVids);
            }
        } catch (e) {}
    };

    // Messenger Settings Request Actions: Accept / Delete / Block (syncs BOTH message_requests & messageRequests)
    window.zynqraAcceptMessageRequest = async function (reqId, peerEmail) {
        const cleanPeer = _norm(peerEmail);
        const me = _myEmail();
        const dbInst = _getDb();
        if (cleanPeer) {
            _blockedSet.delete(cleanPeer);
            _requestedSet.delete(cleanPeer);
            _acceptedSet.add(cleanPeer);
            _writeAcceptedLocal(_acceptedSet);
            _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
            _writeLocalSet(BLOCKED_STORAGE_KEY, _blockedSet);
            const inbox = _readInboxMap(me);
            inbox.delete(cleanPeer);
            _incomingRequestsMap = inbox;
            _writeInboxMap(me, inbox);
        }
        if (dbInst && me && cleanPeer) {
            const roomId = [me, cleanPeer].sort().join('_');
            const ids = [reqId, `${cleanPeer}_${me}`, `${me}_${cleanPeer}`].filter(Boolean);
            await Promise.all([
                ...ids.map(id => dbInst.collection('messageRequests').doc(id).set({
                    status: 'accepted',
                    acceptedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {})),
                dbInst.collection('message_requests').doc(roomId).set({
                    users: [me, cleanPeer],
                    status: 'accepted',
                    acceptedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {})
            ]);
        }
        _toast('Message request accepted! Messenger is now available.');
        _renderDirectoryCards();
        _renderPendingRequestsIntoSettingsDom();
        if (typeof updateMessengerRequestBadges === 'function') updateMessengerRequestBadges();
        if (_activeExtEmail === cleanPeer) {
            _renderChannelStyleExternalProfile(cleanPeer, _getCreatorRecord(cleanPeer), []);
        }
    };

    window.zynqraDeleteMessageRequest = async function (reqId, peerEmail) {
        const cleanPeer = _norm(peerEmail);
        const me = _myEmail();
        const dbInst = _getDb();
        if (cleanPeer) {
            _requestedSet.delete(cleanPeer);
            _acceptedSet.delete(cleanPeer);
            _writeRequestedLocal();
            _writeAcceptedLocal(_acceptedSet);
            const inbox = _readInboxMap(me);
            inbox.delete(cleanPeer);
            _incomingRequestsMap = inbox;
            _writeInboxMap(me, inbox);
        }
        if (dbInst && me && cleanPeer) {
            const roomId = [me, cleanPeer].sort().join('_');
            const ids = [reqId, `${cleanPeer}_${me}`, `${me}_${cleanPeer}`].filter(Boolean);
            await Promise.all([
                ...ids.map(id => dbInst.collection('messageRequests').doc(id).delete().catch(() => {})),
                dbInst.collection('message_requests').doc(roomId).delete().catch(() => {})
            ]);
        }
        _toast('Message request deleted.');
        _renderDirectoryCards();
        _renderPendingRequestsIntoSettingsDom();
        if (typeof updateMessengerRequestBadges === 'function') updateMessengerRequestBadges();
        if (_activeExtEmail === cleanPeer) {
            _renderChannelStyleExternalProfile(cleanPeer, _getCreatorRecord(cleanPeer), []);
        }
    };

    window.zynqraBlockMessageRequest = async function (reqId, peerEmail) {
        const cleanPeer = _norm(peerEmail);
        const me = _myEmail();
        const dbInst = _getDb();
        if (cleanPeer) {
            _acceptedSet.delete(cleanPeer);
            _requestedSet.delete(cleanPeer);
            _blockedSet.add(cleanPeer);
            _writeAcceptedLocal(_acceptedSet);
            _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
            _writeLocalSet(BLOCKED_STORAGE_KEY, _blockedSet);
            const inbox = _readInboxMap(me);
            inbox.delete(cleanPeer);
            _incomingRequestsMap = inbox;
            _writeInboxMap(me, inbox);
        }
        if (dbInst && me && cleanPeer) {
            const roomId = [me, cleanPeer].sort().join('_');
            const ids = [reqId, `${cleanPeer}_${me}`, `${me}_${cleanPeer}`].filter(Boolean);
            await Promise.all([
                ...ids.map(id => dbInst.collection('messageRequests').doc(id).set({
                    status: 'blocked',
                    blockedBy: me,
                    blockedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {})),
                dbInst.collection('message_requests').doc(roomId).set({
                    status: 'blocked',
                    blockedBy: me,
                    blockedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {})
            ]);
        }
        _toast('User blocked from messaging.', 'error');
        _renderDirectoryCards();
        _renderPendingRequestsIntoSettingsDom();
        if (typeof updateMessengerRequestBadges === 'function') updateMessengerRequestBadges();
        if (_activeExtEmail === cleanPeer) {
            _renderChannelStyleExternalProfile(cleanPeer, _getCreatorRecord(cleanPeer), []);
        }
    };

    function _writeRequestedLocal() {
        _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
    }

    function _bindRequestListeners() {
        const dbInst = _getDb();
        const me = _myEmail();
        if (_outReqUnsub) { try { _outReqUnsub(); } catch (e) {} _outReqUnsub = null; }
        if (_inReqUnsub) { try { _inReqUnsub(); } catch (e) {} _inReqUnsub = null; }
        if (_outReqUnsubV2) { try { _outReqUnsubV2(); } catch (e) {} _outReqUnsubV2 = null; }
        if (_inReqUnsubV2) { try { _inReqUnsubV2(); } catch (e) {} _inReqUnsubV2 = null; }
        if (_followersUnsub) { try { _followersUnsub(); } catch (e) {} _followersUnsub = null; }
        if (_myFollowingUnsub) { try { _myFollowingUnsub(); } catch (e) {} _myFollowingUnsub = null; }

        _acceptedSet = _readAcceptedLocal();
        _followingSet = _readLocalSet(FOLLOWING_STORAGE_KEY);
        _requestedSet = _readLocalSet(REQUESTED_STORAGE_KEY);
        _blockedSet = _readLocalSet(BLOCKED_STORAGE_KEY);
        _incomingRequestsMap = _readInboxMap(me);

        _installProfileObserver();
        _renderPendingRequestsIntoSettingsDom();

        if (!dbInst || !me) return;

        const applySnapshot = () => {
            _writeAcceptedLocal(_acceptedSet);
            _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
            _writeLocalSet(BLOCKED_STORAGE_KEY, _blockedSet);
            _writeLocalSet(FOLLOWING_STORAGE_KEY, _followingSet);
            _renderDirectoryCards();
            _renderPendingRequestsIntoSettingsDom();
            if (_activeExtEmail) {
                _renderChannelStyleExternalProfile(_activeExtEmail, _getCreatorRecord(_activeExtEmail), []);
            }
        };

        _outReqUnsub = dbInst.collection('messageRequests').where('fromEmail', '==', me).onSnapshot((snap) => {
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.toEmail);
                if (!peer || peer === me) return;
                if (r.status === 'accepted') { _acceptedSet.add(peer); _requestedSet.delete(peer); _blockedSet.delete(peer); }
                else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); _requestedSet.delete(peer); }
                else if (r.status === 'pending') { _requestedSet.add(peer); }
            });
            applySnapshot();
        }, () => {});

        _inReqUnsub = dbInst.collection('messageRequests').where('toEmail', '==', me).onSnapshot((snap) => {
            const nextInbox = new Map(_readInboxMap(me));
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.fromEmail);
                if (!peer || peer === me) return;
                if (r.status === 'pending') {
                    nextInbox.set(peer, { id: d.id, ...r, fromEmail: peer, toEmail: me });
                } else {
                    nextInbox.delete(peer);
                }
                if (r.status === 'accepted') { _acceptedSet.add(peer); _blockedSet.delete(peer); _requestedSet.delete(peer); }
                else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); }
            });
            _incomingRequestsMap = nextInbox;
            _writeInboxMap(me, nextInbox);
            applySnapshot();
        }, () => {});

        // Also listen to 08-messenger-pro.js collection: message_requests
        _outReqUnsubV2 = dbInst.collection('message_requests').where('senderEmail', '==', me).onSnapshot((snap) => {
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.receiverEmail);
                if (!peer || peer === me) return;
                if (r.status === 'accepted') { _acceptedSet.add(peer); _requestedSet.delete(peer); _blockedSet.delete(peer); }
                else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); _requestedSet.delete(peer); }
                else if (r.status === 'pending') { _requestedSet.add(peer); }
            });
            applySnapshot();
        }, () => {});

        _inReqUnsubV2 = dbInst.collection('message_requests').where('receiverEmail', '==', me).onSnapshot((snap) => {
            const nextInbox = new Map(_readInboxMap(me));
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.senderEmail);
                if (!peer || peer === me) return;
                if (r.status === 'pending') {
                    nextInbox.set(peer, { id: d.id, ...r, fromEmail: peer, toEmail: me });
                } else {
                    nextInbox.delete(peer);
                }
                if (r.status === 'accepted') { _acceptedSet.add(peer); _blockedSet.delete(peer); _requestedSet.delete(peer); }
                else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); }
            });
            _incomingRequestsMap = nextInbox;
            _writeInboxMap(me, nextInbox);
            applySnapshot();
        }, () => {});

        _followersUnsub = dbInst.collection('users').doc(me).collection('followers').onSnapshot((snap) => {
            const nextFollowers = new Set();
            snap.forEach(d => nextFollowers.add(_norm(d.id)));
            _followerOfMeSet = nextFollowers;
            const myFg = Number(localStorage.getItem(`zynqra_following_${me}`) || _followingSet.size || 0);
            _emitFollowerSync(me, snap.size || 0, myFg);
            applySnapshot();
        }, () => {});

        _myFollowingUnsub = dbInst.collection('users').doc(me).collection('following').onSnapshot((snap) => {
            const nextFollowing = new Set();
            snap.forEach(d => nextFollowing.add(_norm(d.id)));
            _followingSet = nextFollowing;
            const myF = Number(localStorage.getItem(`zynqra_followers_${me}`) || _followerOfMeSet.size || 0);
            _emitFollowerSync(me, myF, snap.size || 0);
            applySnapshot();
        }, () => {});
    }

    async function _syncSocialSets() {
        const dbInst = _getDb();
        const me = _myEmail();
        _followingSet = _readLocalSet(FOLLOWING_STORAGE_KEY);
        _requestedSet = _readLocalSet(REQUESTED_STORAGE_KEY);
        _acceptedSet = _readAcceptedLocal();
        _blockedSet = _readLocalSet(BLOCKED_STORAGE_KEY);
        _incomingRequestsMap = _readInboxMap(me);
        _followerOfMeSet = new Set();
        if (!dbInst || !me) return;

        try {
            const [followersOfMeSnap, myFollowingSnap, outReqSnap, inReqSnap, outV2, inV2] = await Promise.all([
                dbInst.collection('users').doc(me).collection('followers').get().catch(() => null),
                dbInst.collection('users').doc(me).collection('following').get().catch(() => null),
                dbInst.collection('messageRequests').where('fromEmail', '==', me).get().catch(() => null),
                dbInst.collection('messageRequests').where('toEmail', '==', me).get().catch(() => null),
                dbInst.collection('message_requests').where('senderEmail', '==', me).get().catch(() => null),
                dbInst.collection('message_requests').where('receiverEmail', '==', me).get().catch(() => null)
            ]);
            const fCount = followersOfMeSnap ? followersOfMeSnap.size : Number(localStorage.getItem(`zynqra_followers_${me}`) || 0);
            if (followersOfMeSnap) {
                followersOfMeSnap.forEach(d => _followerOfMeSet.add(_norm(d.id)));
            }
            let fgCount = _followingSet.size;
            if (myFollowingSnap) {
                const cloudFg = new Set();
                myFollowingSnap.forEach(d => cloudFg.add(_norm(d.id)));
                if (cloudFg.size > 0 || myFollowingSnap.empty) {
                    _followingSet = cloudFg;
                }
                fgCount = _followingSet.size;
            }
            _emitFollowerSync(me, fCount, fgCount);

            const nextInbox = new Map(_incomingRequestsMap);
            const applyOut = (snap, isV2) => {
                if (!snap) return;
                snap.forEach(d => {
                    const r = d.data() || {};
                    const peer = _norm(isV2 ? r.receiverEmail : r.toEmail);
                    if (!peer || peer === me) return;
                    if (r.status === 'accepted') { _acceptedSet.add(peer); _requestedSet.delete(peer); _blockedSet.delete(peer); }
                    else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); _requestedSet.delete(peer); }
                    else if (r.status === 'pending') { _requestedSet.add(peer); }
                });
            };
            const applyIn = (snap, isV2) => {
                if (!snap) return;
                snap.forEach(d => {
                    const r = d.data() || {};
                    const peer = _norm(isV2 ? r.senderEmail : r.fromEmail);
                    if (!peer || peer === me) return;
                    if (r.status === 'pending') {
                        nextInbox.set(peer, { id: d.id, ...r, fromEmail: peer, toEmail: me });
                    } else {
                        nextInbox.delete(peer);
                    }
                    if (r.status === 'accepted') { _acceptedSet.add(peer); _blockedSet.delete(peer); _requestedSet.delete(peer); }
                    else if (r.status === 'blocked') { _blockedSet.add(peer); _acceptedSet.delete(peer); }
                });
            };
            applyOut(outReqSnap, false);
            applyOut(outV2, true);
            applyIn(inReqSnap, false);
            applyIn(inV2, true);

            _incomingRequestsMap = nextInbox;
            _writeInboxMap(me, nextInbox);
            _writeAcceptedLocal(_acceptedSet);
            _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
            _writeLocalSet(BLOCKED_STORAGE_KEY, _blockedSet);
            _writeLocalSet(FOLLOWING_STORAGE_KEY, _followingSet);
            _renderPendingRequestsIntoSettingsDom();
        } catch (e) {}
    }

    function _ensureDirectoryContainer() {
        let page = document.getElementById('zynqraCreatorsOverlay');
        if (!page) {
            page = document.createElement('section');
            page.id = 'zynqraCreatorsOverlay';
            page.className = 'hidden fixed inset-0 z-[9999] w-full h-full overflow-y-auto bg-[#0b0f17] text-white pb-24';
            document.body.appendChild(page);
        }
        return page;
    }

    function _closeSidebarsAndDrawers() {
        ['sidebar', 'sideDrawer', 'mobileSidebar', 'drawerBackdrop', 'sidebarOverlay', 'accountSwitcherDropdown'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.classList.add('hidden');
            el.classList.remove('translate-x-0', 'open', 'active');
            if (id === 'sidebar' || id === 'sideDrawer' || id === 'mobileSidebar') {
                el.style.transform = '';
            }
        });
        document.querySelectorAll('[data-sidebar-backdrop], .sidebar-backdrop').forEach(el => {
            el.classList.add('hidden');
        });
    }

    function _hideDuplicateLegacyCreatorBoxes() {
        document.querySelectorAll('#page-creators, #page-creators-views').forEach(el => {
            if (el.id !== 'zynqraCreatorsOverlay') el.classList.add('hidden');
        });
        document.querySelectorAll('input[placeholder*="Search creators" i]').forEach(inp => {
            if (inp.id !== 'zynqraCreatorSearchInput') {
                const box = inp.closest('section, div.p-4, div.rounded-2xl, div.space-y-4');
                if (box && !box.closest('#zynqraCreatorsOverlay')) box.style.display = 'none';
            }
        });
    }

    function _renderDirectoryCards() {
        const listEl = document.getElementById('zynqraCreatorsList');
        if (!listEl) return;

        const me = _myEmail();
        const q = _searchQuery.trim().toLowerCase();

        const seenEmails = new Set();
        const filtered = _creatorsCache.filter(u => {
            const em = _norm(u?.email);
            if (!em || (me && em === me) || seenEmails.has(em)) return false;
            seenEmails.add(em);
            if (_activeFilter === 'following' && !_followingSet.has(em)) return false;
            if (_activeFilter === 'followers' && !_followerOfMeSet.has(em)) return false;
            if (!q) return true;
            const hay = `${u.name} ${u.handle} ${em} ${u.bio}`.toLowerCase();
            return hay.includes(q);
        });

        if (filtered.length === 0) {
            listEl.innerHTML = `<div class="col-span-full text-center py-12 text-gray-400 text-xs">No creators found.</div>`;
            return;
        }

        listEl.innerHTML = filtered.map(u => {
            const em = _norm(u.email);
            const displayName = _formatDisplayName(u.name, em);
            const isFollowing = _followingSet.has(em);
            const followsMe = _followerOfMeSet.has(em);
            const isAccepted = _acceptedSet.has(em);
            const isReq = _requestedSet.has(em);
            const isBlocked = _blockedSet.has(em);

            const followLabel = isFollowing ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
            const followClass = isFollowing
                ? 'bg-white/15 text-white border border-white/15'
                : (followsMe ? 'bg-cyan-400 text-black' : 'bg-white text-black');

            const actionBtnHtml = isBlocked
                ? `<span class="px-3 py-2 rounded-xl text-xs font-bold bg-red-500/20 text-red-300 border border-red-500/40">Blocked</span>`
                : isAccepted
                    ? `<button type="button" data-msg-email="${em}" data-msg-name="${_safeText(displayName)}" data-msg-avatar="${_safeImg(u.avatar, displayName)}" class="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition bg-emerald-400 text-black hover:bg-emerald-300">
                           <i class="fa-solid fa-comment-dots mr-1"></i>Messenger
                       </button>`
                    : `<button type="button" data-req-email="${em}" class="px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${isReq ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/25'}">
                           <i class="fa-solid fa-paper-plane mr-1"></i>${isReq ? 'Requested' : 'Request'}
                       </button>`;

            return `
                <div class="bg-[#121824] border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between gap-3 hover:border-cyan-400/40 transition">
                    <div class="flex items-center gap-3 cursor-pointer" data-open-ext-profile="${em}">
                        <img src="${_safeImg(u.avatar, displayName)}" alt="${_safeText(displayName)}" loading="lazy" class="w-12 h-12 rounded-full object-cover border border-emerald-400/60 shrink-0">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                                <p class="text-sm font-bold text-white truncate">${_safeText(displayName)}</p>
                                ${u.verified ? '<i class="fa-solid fa-circle-check text-cyan-400 text-xs"></i>' : ''}
                                ${followsMe ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">Follows you</span>' : ''}
                            </div>
                            <p class="text-[11px] text-gray-400 truncate">${_safeText(u.handle || '@' + em.split('@')[0])}</p>
                            <p class="text-[11px] text-cyan-300/90 mt-0.5"><span data-followers-email="${em}">${_fmtNum(u.followersCount)} followers</span> • ${_fmtNum(u.totalViews)} views</p>
                        </div>
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" data-follow-email="${em}" class="flex-1 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${followClass}">
                            ${followLabel}
                        </button>
                        ${actionBtnHtml}
                    </div>
                </div>
            `;
        }).join('');
    }

    function _updateFilterTabsUI() {
        const page = _ensureDirectoryContainer();
        page.querySelectorAll('.zynqra-dir-tab').forEach(btn => {
            const f = btn.getAttribute('data-dir-filter');
            const active = f === _activeFilter;
            btn.className = `zynqra-dir-tab px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${active ? 'bg-cyan-400 text-black' : 'bg-white/10 text-gray-200'}`;
        });
    }

    function _renderDirectoryShell() {
        const page = _ensureDirectoryContainer();
        if (document.getElementById('zynqraCreatorsList')) {
            _updateFilterTabsUI();
            return;
        }

        page.innerHTML = `
            <div class="max-w-5xl mx-auto px-4 pt-4 space-y-4">
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div class="flex items-center gap-2.5">
                        <button id="zynqraDirBackBtn" type="button" aria-label="Back" class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0">
                            <i class="fa-solid fa-arrow-left text-sm"></i>
                        </button>
                        <div>
                            <h2 class="text-lg font-black text-white flex items-center gap-2">
                                <i class="fa-solid fa-users text-cyan-400"></i> Creators & Profile Views
                            </h2>
                            <p class="text-xs text-gray-400">Instant search, follow back, and message requests</p>
                        </div>
                    </div>
                    <div class="relative w-full sm:w-72">
                        <i class="fa-solid fa-magnifying-glass text-gray-400 text-xs absolute left-3.5 top-1/2 -translate-y-1/2"></i>
                        <input id="zynqraCreatorSearchInput" type="search" autocomplete="off" placeholder="Search name, @handle, email..." class="w-full pl-9 pr-3 py-2 rounded-xl bg-[#121824] border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400">
                    </div>
                </div>

                <div class="flex items-center gap-2 overflow-x-auto pb-1">
                    <button type="button" data-dir-filter="all" class="zynqra-dir-tab px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer bg-cyan-400 text-black">All Creators</button>
                    <button type="button" data-dir-filter="followers" class="zynqra-dir-tab px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer bg-white/10 text-gray-200">Follow Back</button>
                    <button type="button" data-dir-filter="following" class="zynqra-dir-tab px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer bg-white/10 text-gray-200">Following</button>
                </div>

                <div id="zynqraCreatorsList" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"></div>
            </div>
        `;

        const input = document.getElementById('zynqraCreatorSearchInput');
        if (input) {
            input.value = _searchQuery;
            input.addEventListener('input', (e) => {
                _searchQuery = e.target.value || '';
                _renderDirectoryCards();
            });
        }
    }

    async function loadCreatorsDirectory(forceRefresh = false) {
        _hideDuplicateLegacyCreatorBoxes();
        _renderDirectoryShell();
        _bindRequestListeners();

        const cached = !forceRefresh ? _readSessionCache() : null;
        const map = new Map();
        if (cached && cached.length) {
            cached.forEach(u => { if (u?.email) map.set(_norm(u.email), u); });
        }
        _mergeFallbackCreators(map);
        _creatorsCache = Array.from(map.values());
        _renderDirectoryCards();

        const dbInst = _getDb();
        if (!dbInst) return;

        if (_dirUnsub) {
            try { _dirUnsub(); } catch (e) {}
            _dirUnsub = null;
        }

        _dirUnsub = dbInst.collection('users').limit(150).onSnapshot(async (snap) => {
            const liveMap = new Map();
            const me = _myEmail();
            snap.forEach(doc => {
                const d = doc.data() || {};
                const email = _norm(d.email || doc.id);
                if (!email || !email.includes('@') || (me && email === me)) return;
                const name = _formatDisplayName(d.name, email);
                const followersCount = Number(d.followersCount ?? d.subs ?? 0);
                liveMap.set(email, {
                    email,
                    name,
                    handle: d.handle || '@' + email.split('@')[0],
                    avatar: _safeImg(d.avatar, name),
                    banner: _safeBanner(d.banner),
                    bio: d.bio || '',
                    followersCount,
                    followingCount: Number(d.followingCount || 0),
                    totalViews: Number(d.totalViews || 0),
                    verified: Boolean(d.verified)
                });
                _emitFollowerSync(email, followersCount, Number(d.followingCount || 0));
            });
            _mergeFallbackCreators(liveMap);
            _creatorsCache = Array.from(liveMap.values());
            _writeSessionCache(_creatorsCache);
            await _syncSocialSets();
            _renderDirectoryCards();
        }, () => {});
    }

    window.zynqraDirToggleFollow = async function (targetEmail, btnEl) {
        const cleanTarget = _norm(targetEmail);
        const me = _myEmail();
        if (!me) {
            if (typeof window.triggerGoogleLogin === 'function') window.triggerGoogleLogin();
            return;
        }
        if (!cleanTarget || me === cleanTarget || _busyFollow.has(cleanTarget)) return;

        _busyFollow.add(cleanTarget);
        if (btnEl) btnEl.disabled = true;

        const wasFollowing = _followingSet.has(cleanTarget);
        const delta = wasFollowing ? -1 : 1;
        if (wasFollowing) _followingSet.delete(cleanTarget);
        else _followingSet.add(cleanTarget);

        _writeLocalSet(FOLLOWING_STORAGE_KEY, _followingSet);
        _updateCachedFollowerCount(cleanTarget, delta);
        _updateCachedFollowingCount(me, delta);
        _renderDirectoryCards();
        if (_activeExtEmail === cleanTarget) {
            _renderChannelStyleExternalProfile(cleanTarget, _getCreatorRecord(cleanTarget), []);
        }

        try {
            const dbInst = _getDb();
            if (!dbInst) {
                _toast(wasFollowing ? 'Unfollowed channel.' : 'Following channel!');
                return;
            }
            const followerRef = dbInst.collection('users').doc(cleanTarget).collection('followers').doc(me);
            const myFollowingRef = dbInst.collection('users').doc(me).collection('following').doc(cleanTarget);
            const targetRec = _getCreatorRecord(cleanTarget);

            if (wasFollowing) {
                await Promise.all([
                    followerRef.delete().catch(() => {}),
                    myFollowingRef.delete().catch(() => {})
                ]);
                await Promise.all([
                    _recountAndSyncUserStats(cleanTarget),
                    _recountAndSyncUserStats(me)
                ]);
                _toast('Unfollowed channel.');
            } else {
                await Promise.all([
                    followerRef.set({
                        email: me,
                        name: window.currentUser?.name || me.split('@')[0],
                        avatar: _safeImg(window.currentUser?.avatar, me),
                        followedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }).catch(() => {}),
                    myFollowingRef.set({
                        email: cleanTarget,
                        name: targetRec.name || cleanTarget.split('@')[0],
                        avatar: _safeImg(targetRec.avatar, cleanTarget),
                        followedAt: firebase.firestore.FieldValue.serverTimestamp()
                    }).catch(() => {})
                ]);
                await Promise.all([
                    _recountAndSyncUserStats(cleanTarget),
                    _recountAndSyncUserStats(me)
                ]);
                _toast('Following channel!');
            }
        } catch (e) {
            _toast(wasFollowing ? 'Unfollowed.' : 'Followed.');
        } finally {
            _busyFollow.delete(cleanTarget);
            if (btnEl) btnEl.disabled = false;
            _renderDirectoryCards();
            if (_activeExtEmail === cleanTarget) {
                _renderChannelStyleExternalProfile(cleanTarget, _getCreatorRecord(cleanTarget), []);
            }
        }
    };

    window.zynqraDirSendRequest = async function (targetEmail, btnEl) {
        const cleanTarget = _norm(targetEmail);
        const me = _myEmail();
        if (!me) {
            if (typeof window.triggerGoogleLogin === 'function') window.triggerGoogleLogin();
            return;
        }
        if (!cleanTarget || me === cleanTarget || _busyReq.has(cleanTarget)) return;

        if (_blockedSet.has(cleanTarget)) {
            _toast('Cannot send request to a blocked user.', 'error');
            return;
        }

        if (_acceptedSet.has(cleanTarget)) {
            window.zynqraDirOpenMessenger(cleanTarget);
            return;
        }

        _busyReq.add(cleanTarget);
        if (btnEl) btnEl.disabled = true;

        const alreadyRequested = _requestedSet.has(cleanTarget);
        if (alreadyRequested) _requestedSet.delete(cleanTarget);
        else _requestedSet.add(cleanTarget);
        _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);

        const reqPayload = {
            id: [me, cleanTarget].sort().join('_'),
            fromEmail: me,
            toEmail: cleanTarget,
            fromName: _formatDisplayName(window.currentUser?.name, me),
            fromAvatar: _safeImg(window.currentUser?.avatar, me),
            status: 'pending'
        };
        const targetInbox = _readInboxMap(cleanTarget);
        if (alreadyRequested) targetInbox.delete(me);
        else targetInbox.set(me, reqPayload);
        _writeInboxMap(cleanTarget, targetInbox);

        _renderDirectoryCards();
        _renderPendingRequestsIntoSettingsDom();
        if (_activeExtEmail === cleanTarget) {
            _renderChannelStyleExternalProfile(cleanTarget, _getCreatorRecord(cleanTarget), []);
        }

        try {
            const dbInst = _getDb();
            if (!dbInst) {
                _toast(alreadyRequested ? 'Message request cancelled.' : 'Message request sent!');
                return;
            }
            const docId = `${me}_${cleanTarget}`;
            const revDocId = `${cleanTarget}_${me}`;
            const roomId = [me, cleanTarget].sort().join('_');
            const reqRef = dbInst.collection('messageRequests').doc(docId);
            const revRef = dbInst.collection('messageRequests').doc(revDocId);

            if (alreadyRequested) {
                await Promise.all([
                    reqRef.delete().catch(() => {}),
                    revRef.delete().catch(() => {}),
                    dbInst.collection('message_requests').doc(roomId).delete().catch(() => {})
                ]);
                _toast('Message request cancelled.');
                return;
            }

            const [existing, revExisting] = await Promise.all([
                reqRef.get().catch(() => null),
                revRef.get().catch(() => null)
            ]);

            if (
                (existing && existing.exists && existing.data()?.status === 'accepted') ||
                (revExisting && revExisting.exists && revExisting.data()?.status === 'accepted')
            ) {
                _acceptedSet.add(cleanTarget);
                _requestedSet.delete(cleanTarget);
                _writeAcceptedLocal(_acceptedSet);
                _writeLocalSet(REQUESTED_STORAGE_KEY, _requestedSet);
                _renderDirectoryCards();
                window.zynqraDirOpenMessenger(cleanTarget);
                return;
            }

            await Promise.all([
                reqRef.set({
                    fromEmail: me,
                    toEmail: cleanTarget,
                    fromName: _formatDisplayName(window.currentUser?.name, me),
                    fromAvatar: _safeImg(window.currentUser?.avatar, me),
                    status: 'pending',
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {}),
                dbInst.collection('message_requests').doc(roomId).set({
                    users: [me, cleanTarget],
                    senderEmail: me,
                    senderName: _formatDisplayName(window.currentUser?.name, me),
                    senderAvatar: _safeImg(window.currentUser?.avatar, me),
                    receiverEmail: cleanTarget,
                    status: 'pending',
                    lastText: 'Sent a message request',
                    timestamp: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {})
            ]);
            _toast('Message request sent! Accept in Messenger settings to unlock chat.');
        } catch (e) {
            _toast(alreadyRequested ? 'Request cancelled.' : 'Message request sent!');
        } finally {
            _busyReq.delete(cleanTarget);
            if (btnEl) btnEl.disabled = false;
            _renderDirectoryCards();
            _renderPendingRequestsIntoSettingsDom();
            if (_activeExtEmail === cleanTarget) {
                _renderChannelStyleExternalProfile(cleanTarget, _getCreatorRecord(cleanTarget), []);
            }
        }
    };

    // Keep Likes, Views, Comments & Messages persistent in Firebase
    window.zynqraRecordEngagement = async function (type, meta = {}) {
        const dbInst = _getDb();
        const me = _myEmail();
        if (!dbInst || !me) return;
        try {
            const payload = {
                type: String(type || 'action'),
                actorEmail: me,
                targetEmail: _norm(meta.targetEmail || ''),
                targetId: String(meta.targetId || ''),
                text: String(meta.text || '').slice(0, 500),
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            };
            await dbInst.collection('users').doc(me).collection('engagements').add(payload).catch(() => {});
            if (payload.targetEmail && payload.targetEmail !== me) {
                await dbInst.collection('users').doc(payload.targetEmail).collection('activity').add(payload).catch(() => {});
            }
        } catch (e) {}
    };

    window.zynqraDirOpenMessenger = function (targetEmail, name, avatar) {
        const cleanTarget = _norm(targetEmail);
        const me = _myEmail();
        if (_blockedSet.has(cleanTarget)) {
            _toast('This user is blocked.', 'error');
            return;
        }
        if (cleanTarget && me && cleanTarget !== me && !_acceptedSet.has(cleanTarget) && !_incomingRequestsMap.has(cleanTarget)) {
            _toast('Confirm request in Messenger settings first.', 'error');
            return;
        }
        window.closeExternalProfileOverlay();
        window.closeCreatorsDirectoryPage();
        document.body.classList.add('zynqra-messenger-active');
        _showTargetPage('page-messenger');

        if (typeof window.openChatWithUser === 'function') {
            window.openChatWithUser(cleanTarget);
        } else if (typeof window.__zynqraRawOpenDirectChat === 'function') {
            window.__zynqraRawOpenDirectChat(cleanTarget, name || cleanTarget.split('@')[0], avatar || '');
        } else if (typeof window.openDirectChatFromProfile === 'function') {
            window.openDirectChatFromProfile(cleanTarget, name || cleanTarget.split('@')[0], avatar || '');
        } else if (typeof window.openMessengerChatWith === 'function') {
            window.openMessengerChatWith(cleanTarget);
        }
    };

    window.closeCreatorsDirectoryPage = function () {
        const page = document.getElementById('zynqraCreatorsOverlay');
        if (page) page.classList.add('hidden');
    };

    window.openCreatorsDirectoryPage = function () {
        _closeSidebarsAndDrawers();
        _hideDuplicateLegacyCreatorBoxes();
        window.closeExternalProfileOverlay();
        const page = _ensureDirectoryContainer();
        page.classList.remove('hidden');
        loadCreatorsDirectory(false);
    };

    document.addEventListener('click', (e) => {
        const backDir = e.target.closest('#zynqraDirBackBtn');
        if (backDir) {
            e.preventDefault();
            e.stopPropagation();
            window.closeCreatorsDirectoryPage();
            _showTargetPage('page-home');
            return;
        }

        const backExt = e.target.closest('#zynqraExtBackBtn');
        if (backExt) {
            e.preventDefault();
            e.stopPropagation();
            window.closeExternalProfileOverlay();
            window.openCreatorsDirectoryPage();
            return;
        }

        const tabBtn = e.target.closest('.zynqra-dir-tab');
        if (tabBtn) {
            e.preventDefault();
            e.stopPropagation();
            _activeFilter = tabBtn.getAttribute('data-dir-filter') || 'all';
            _updateFilterTabsUI();
            _renderDirectoryCards();
            return;
        }

        const followBtn = e.target.closest('button[data-follow-email]');
        if (followBtn) {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraDirToggleFollow(followBtn.getAttribute('data-follow-email'), followBtn);
            return;
        }

        const reqBtn = e.target.closest('button[data-req-email]');
        if (reqBtn) {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraDirSendRequest(reqBtn.getAttribute('data-req-email'), reqBtn);
            return;
        }

        const msgBtn = e.target.closest('button[data-msg-email]');
        if (msgBtn) {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraDirOpenMessenger(
                msgBtn.getAttribute('data-msg-email'),
                msgBtn.getAttribute('data-msg-name'),
                msgBtn.getAttribute('data-msg-avatar')
            );
            return;
        }

        const myChanBtn = e.target.closest('button[data-view-my-channel], #zynqraExtOpenMyProfileBtn');
        if (myChanBtn) {
            e.preventDefault();
            e.stopPropagation();
            window.closeExternalProfileOverlay();
            window.closeCreatorsDirectoryPage();
            _showTargetPage('page-profile');
            if (typeof window.loadUserProfile === 'function') window.loadUserProfile();
            _recountAndSyncUserStats(_myEmail());
            return;
        }

        const extCard = e.target.closest('[data-open-ext-profile]');
        if (extCard) {
            e.preventDefault();
            e.stopPropagation();
            window.openExternalProfileByEmail(extCard.getAttribute('data-open-ext-profile'));
            return;
        }

        const playCard = e.target.closest('[data-ext-play-id]');
        if (playCard) {
            const vidId = playCard.getAttribute('data-ext-play-id');
            if (vidId && typeof window.playVideoById === 'function') {
                e.preventDefault();
                e.stopPropagation();
                window.closeExternalProfileOverlay();
                window.playVideoById(vidId);
            }
            return;
        }
    }, true);

    document.addEventListener('click', (e) => {
        const navItem = e.target.closest('[onclick*="switchPage"], #bottomNavHome, #bottomNavShorts, #bottomNavProfile, #bottomNavMessenger, [data-page]');
        if (navItem && !navItem.closest('#zynqraCreatorsOverlay') && !navItem.closest('#zynqraExtProfileOverlay')) {
            window.closeCreatorsDirectoryPage();
            window.closeExternalProfileOverlay();
            _scheduleProfileSync();
        }
    }, true);

    document.addEventListener('click', (e) => {
        if (e.target.closest('#zynqraCreatorsOverlay') || e.target.closest('#zynqraExtProfileOverlay')) return;
        const target = e.target.closest('[data-profile-email], [data-author-email], [data-uploader-email]');
        if (!target) return;
        const email = _norm(
            target.getAttribute('data-profile-email') ||
            target.getAttribute('data-author-email') ||
            target.getAttribute('data-uploader-email')
        );
        if (!email || !email.includes('@')) return;
        e.preventDefault();
        e.stopPropagation();
        window.openExternalProfileByEmail(email);
    }, true);

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('a, button, div');
        if (!btn || btn.closest('#zynqraCreatorsOverlay') || btn.closest('#zynqraExtProfileOverlay') || btn.closest('#accountSwitcherDropdown')) return;
        const txt = (btn.textContent || '').trim().toLowerCase();
        const hasCreatorsIcon = Boolean(btn.querySelector('i.fa-user-group, i.fa-users') && btn.closest('header, nav'));
        const isCreatorsHeaderBtn = Boolean(
            btn.id === 'navCreatorsBtn' ||
            btn.hasAttribute('data-creators-nav') ||
            btn.closest('[data-creators-nav]') ||
            txt === 'creators & profile views' ||
            txt === 'creators' ||
            hasCreatorsIcon
        );
        if (isCreatorsHeaderBtn) {
            e.preventDefault();
            e.stopPropagation();
            window.openCreatorsDirectoryPage();
        }
    }, true);

    window.addEventListener('zynqra:follower-count-updated', (e) => {
        const detail = e?.detail;
        if (!detail?.email) return;
        _syncFollowerDomEverywhere(detail.email, detail.followersCount, detail.followingCount);
    });

    window.addEventListener('zynqra:message-requests-updated', () => {
        _renderPendingRequestsIntoSettingsDom();
    });

    window.loadCreatorsDirectory = loadCreatorsDirectory;
})();
