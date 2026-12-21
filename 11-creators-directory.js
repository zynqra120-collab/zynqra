// =========================================================================
// 11-creators-directory.js - Fast Creators Directory, Follow Back, Search & Profile Clicks
// =========================================================================
(function () {
    const CACHE_KEY = 'zynqra_creators_cache_v1';
    const CACHE_TTL_MS = 2 * 60 * 1000;
    const ACCEPTED_STORAGE_KEY = 'zynqra_accepted_requests_v1';
    const FOLLOWING_STORAGE_KEY = 'zynqra_following_map_v1';
    let _creatorsCache = [];
    let _followingSet = new Set();
    let _followerOfMeSet = new Set();
    let _requestedSet = new Set();
    let _acceptedSet = new Set();
    let _activeFilter = 'all';
    let _searchQuery = '';
    let _dirUnsub = null;
    let _outReqUnsub = null;
    let _inReqUnsub = null;
    let _followersUnsub = null;
    let _busyFollow = new Set();
    let _busyReq = new Set();

    function _norm(email) {
        return String(email || '').toLowerCase().trim();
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
        if (typeof showToast === 'function') {
            showToast(msg, type);
            return;
        }
        try {
            const t = document.createElement('div');
            t.textContent = msg;
            t.className = `fixed bottom-24 left-1/2 -translate-x-1/2 z-[100000] px-4 py-2 rounded-xl text-xs font-bold shadow-lg ${type === 'error' ? 'bg-rose-500 text-white' : 'bg-cyan-400 text-black'}`;
            document.body.appendChild(t);
            setTimeout(() => t.remove(), 2200);
        } catch (e) {}
    }

    function _safeText(v, fallback = '') {
        const s = String(v ?? fallback);
        return typeof sanitizeHTML === 'function' ? sanitizeHTML(s) : s.replace(/[&<>"']/g, '');
    }

    function _safeImg(url, name) {
        const fb = `https://ui-avatars.com/api/?name=${encodeURIComponent(name || 'Creator')}&background=0f172a&color=00f2fe`;
        return typeof safeUrl === 'function' ? safeUrl(url, fb) : (url || fb);
    }

    function _fmtNum(n) {
        const num = Number(n || 0);
        return typeof formatNumber === 'function' ? formatNumber(num) : String(num);
    }

    function _readAcceptedLocal() {
        try {
            const me = _myEmail();
            const raw = JSON.parse(localStorage.getItem(ACCEPTED_STORAGE_KEY) || '{}');
            const list = Array.isArray(raw?.[me]) ? raw[me] : [];
            return new Set(list.map(_norm).filter(Boolean));
        } catch (e) {
            return new Set();
        }
    }

    function _writeAcceptedLocal(setObj) {
        try {
            const me = _myEmail();
            if (!me) return;
            const raw = JSON.parse(localStorage.getItem(ACCEPTED_STORAGE_KEY) || '{}');
            raw[me] = Array.from(setObj);
            localStorage.setItem(ACCEPTED_STORAGE_KEY, JSON.stringify(raw));
        } catch (e) {}
    }

    function _readFollowingLocal() {
        try {
            const me = _myEmail();
            const raw = JSON.parse(localStorage.getItem(FOLLOWING_STORAGE_KEY) || '{}');
            const list = Array.isArray(raw?.[me]) ? raw[me] : [];
            return new Set(list.map(_norm).filter(Boolean));
        } catch (e) {
            return new Set();
        }
    }

    function _writeFollowingLocal(setObj) {
        try {
            const me = _myEmail();
            if (!me) return;
            const raw = JSON.parse(localStorage.getItem(FOLLOWING_STORAGE_KEY) || '{}');
            raw[me] = Array.from(setObj);
            localStorage.setItem(FOLLOWING_STORAGE_KEY, JSON.stringify(raw));
        } catch (e) {}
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
            if (el.closest('#zynqraCreatorsList')) {
                el.textContent = `${_fmtNum(safeFollowers)} followers`;
            } else {
                el.textContent = `${_fmtNum(safeFollowers)} Followers`;
            }
        });
        if (typeof safeFollowing === 'number') {
            document.querySelectorAll(`[data-following-email="${cleanEmail}"]`).forEach(el => {
                el.textContent = `${_fmtNum(safeFollowing)} Following`;
            });
        }

        const me = _myEmail();
        if (me && cleanEmail === me) {
            document.querySelectorAll('#profileFollowersCount, #channelFollowersCount, [data-profile-followers]').forEach(el => {
                el.textContent = _fmtNum(safeFollowers);
            });
            if (typeof safeFollowing === 'number') {
                document.querySelectorAll('#profileFollowingCount, #channelFollowingCount, [data-profile-following]').forEach(el => {
                    el.textContent = _fmtNum(safeFollowing);
                });
            }
        }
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

    function _mergeFallbackCreators(baseMap) {
        const vids = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
        const posts = Array.isArray(window.globalAllPosts) ? window.globalAllPosts : [];
        const pushItem = (email, name, avatar, bio) => {
            const e = _norm(email);
            if (!e || !e.includes('@')) return;
            const existing = baseMap.get(e);
            const cachedFollowers = Number(localStorage.getItem(`zynqra_followers_${e}`) || 0);
            if (!existing) {
                baseMap.set(e, {
                    email: e,
                    name: name || e.split('@')[0],
                    handle: '@' + e.split('@')[0],
                    avatar: _safeImg(avatar, name || e.split('@')[0]),
                    bio: bio || 'Zynqra Creator',
                    followersCount: cachedFollowers,
                    totalViews: 0,
                    verified: false
                });
            }
        };

        const authUser = _getAuth()?.currentUser;
        if (authUser?.email) {
            const ae = _norm(authUser.email);
            pushItem(
                ae,
                window.currentUser?.name || authUser.displayName || localStorage.getItem(`zynqra_name_${ae}`) || ae.split('@')[0],
                window.currentUser?.avatar || localStorage.getItem(`zynqra_avatar_${ae}`) || authUser.photoURL,
                window.currentUser?.bio || 'Zynqra Creator'
            );
        }

        try {
            const saved = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
            if (Array.isArray(saved)) {
                saved.forEach(acc => {
                    if (acc?.email) pushItem(acc.email, acc.name, acc.avatar, '');
                });
            }
        } catch (e) {}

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

    function _applyReadOnlyProfileMode(targetEmail) {
        const me = _myEmail();
        const target = _norm(targetEmail);
        const isExternal = Boolean(target && (!me || target !== me));

        setTimeout(() => {
            const profilePage = document.getElementById('page-profile') || document.getElementById('externalProfileModal') || document.body;
            if (!profilePage) return;

            const selectors = [
                '[data-owner-only]',
                '[onclick*="editProfile"]',
                '[onclick*="openEditProfile"]',
                '[onclick*="deleteVideo"]',
                '[onclick*="openStudio"]',
                '[onclick*="uploadVideo"]',
                '#editProfileBtn',
                '#studioUploadBtn'
            ];

            profilePage.querySelectorAll(selectors.join(',')).forEach(el => {
                if (el.closest('#zynqraCreatorsOverlay')) return;
                if (isExternal) {
                    el.setAttribute('data-zynqra-ro-hidden', '1');
                    el.style.display = 'none';
                } else if (el.getAttribute('data-zynqra-ro-hidden') === '1') {
                    el.style.display = '';
                    el.removeAttribute('data-zynqra-ro-hidden');
                }
            });
        }, 120);
    }

    function _bindRequestListeners() {
        const dbInst = _getDb();
        const me = _myEmail();
        if (_outReqUnsub) { try { _outReqUnsub(); } catch (e) {} _outReqUnsub = null; }
        if (_inReqUnsub) { try { _inReqUnsub(); } catch (e) {} _inReqUnsub = null; }
        if (_followersUnsub) { try { _followersUnsub(); } catch (e) {} _followersUnsub = null; }
        _acceptedSet = _readAcceptedLocal();
        _followingSet = _readFollowingLocal();
        if (!dbInst || !me) return;

        const applySnapshot = () => {
            _writeAcceptedLocal(_acceptedSet);
            _renderDirectoryCards();
        };

        _outReqUnsub = dbInst.collection('messageRequests').where('fromEmail', '==', me).onSnapshot((snap) => {
            const nextReq = new Set();
            const nextAcc = new Set(_acceptedSet);
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.toEmail);
                if (!peer) return;
                if (r.status === 'accepted') {
                    nextAcc.add(peer);
                    nextReq.delete(peer);
                } else if (r.status === 'pending') {
                    nextReq.add(peer);
                }
            });
            _requestedSet = nextReq;
            _acceptedSet = nextAcc;
            applySnapshot();
        }, () => {});

        _inReqUnsub = dbInst.collection('messageRequests').where('toEmail', '==', me).onSnapshot((snap) => {
            const nextAcc = new Set(_acceptedSet);
            snap.forEach(d => {
                const r = d.data() || {};
                const peer = _norm(r.fromEmail);
                if (!peer) return;
                if (r.status === 'accepted') {
                    nextAcc.add(peer);
                    _requestedSet.delete(peer);
                }
            });
            _acceptedSet = nextAcc;
            applySnapshot();
        }, () => {});

        _followersUnsub = dbInst.collection('users').doc(me).collection('followers').onSnapshot((snap) => {
            const nextFollowers = new Set();
            snap.forEach(d => nextFollowers.add(_norm(d.id)));
            _followerOfMeSet = nextFollowers;
            _emitFollowerSync(me, snap.size || 0);
            applySnapshot();
        }, () => {});
    }

    async function _syncSocialSets() {
        const dbInst = _getDb();
        const me = _myEmail();
        _followingSet = _readFollowingLocal();
        _followerOfMeSet = new Set();
        _requestedSet = new Set();
        _acceptedSet = _readAcceptedLocal();
        if (!dbInst || !me) return;

        try {
            const [followersOfMeSnap, outReqSnap, inReqSnap] = await Promise.all([
                dbInst.collection('users').doc(me).collection('followers').get().catch(() => null),
                dbInst.collection('messageRequests').where('fromEmail', '==', me).get().catch(() => null),
                dbInst.collection('messageRequests').where('toEmail', '==', me).get().catch(() => null)
            ]);
            if (followersOfMeSnap) {
                followersOfMeSnap.forEach(d => _followerOfMeSet.add(_norm(d.id)));
                _emitFollowerSync(me, followersOfMeSnap.size || 0);
            }
            if (outReqSnap) {
                outReqSnap.forEach(d => {
                    const r = d.data() || {};
                    const peer = _norm(r.toEmail);
                    if (!peer) return;
                    if (r.status === 'accepted') _acceptedSet.add(peer);
                    else if (r.status === 'pending') _requestedSet.add(peer);
                });
            }
            if (inReqSnap) {
                inReqSnap.forEach(d => {
                    const r = d.data() || {};
                    const peer = _norm(r.fromEmail);
                    if (!peer) return;
                    if (r.status === 'accepted') _acceptedSet.add(peer);
                });
            }
            _writeAcceptedLocal(_acceptedSet);

            const checkList = _creatorsCache.slice(0, 60);
            const serverFollowing = new Set(_followingSet);
            await Promise.all(checkList.map(async (u) => {
                if (!u.email || u.email === me) return;
                const d = await dbInst.collection('users').doc(u.email).collection('followers').doc(me).get().catch(() => null);
                if (d && d.exists) serverFollowing.add(u.email);
            }));
            _followingSet = serverFollowing;
            _writeFollowingLocal(_followingSet);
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

        const filtered = _creatorsCache.filter(u => {
            if (!u || !u.email) return false;
            if (_activeFilter === 'following' && !_followingSet.has(u.email)) return false;
            if (_activeFilter === 'followers' && !_followerOfMeSet.has(u.email)) return false;
            if (!q) return true;
            const hay = `${u.name} ${u.handle} ${u.email} ${u.bio}`.toLowerCase();
            return hay.includes(q);
        });

        if (filtered.length === 0) {
            listEl.innerHTML = `<div class="col-span-full text-center py-12 text-gray-400 text-xs">No creators found.</div>`;
            return;
        }

        listEl.innerHTML = filtered.map(u => {
            const isSelf = me && u.email === me;
            const isFollowing = _followingSet.has(u.email);
            const followsMe = _followerOfMeSet.has(u.email);
            const isAccepted = _acceptedSet.has(u.email);
            const isReq = _requestedSet.has(u.email);

            const followLabel = isFollowing ? 'Following' : (followsMe ? 'Follow Back' : 'Follow');
            const followClass = isFollowing
                ? 'bg-white/15 text-white border border-white/15'
                : (followsMe ? 'bg-cyan-400 text-black' : 'bg-white text-black');

            const actionBtnHtml = isAccepted
                ? `<button type="button" data-msg-email="${u.email}" onclick="event.stopPropagation(); window.zynqraDirOpenMessenger('${u.email}', '${_safeText(u.name)}', '${_safeImg(u.avatar, u.name)}')" class="px-3 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition bg-emerald-400 text-black hover:bg-emerald-300">
                       <i class="fa-solid fa-comment-dots mr-1"></i>Messenger
                   </button>`
                : `<button type="button" data-req-email="${u.email}" onclick="event.stopPropagation(); window.zynqraDirSendRequest('${u.email}', this)" class="px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${isReq ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 hover:bg-cyan-500/25'}">
                       <i class="fa-solid fa-paper-plane mr-1"></i>${isReq ? 'Requested' : 'Request'}
                   </button>`;

            return `
                <div class="bg-[#121824] border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between gap-3 hover:border-cyan-400/40 transition">
                    <div class="flex items-center gap-3 cursor-pointer" data-profile-email="${u.email}" onclick="event.stopPropagation(); window.closeCreatorsDirectoryPage(); window.openExternalProfileByEmail('${u.email}')">
                        <img src="${_safeImg(u.avatar, u.name)}" alt="${_safeText(u.name)}" loading="lazy" class="w-12 h-12 rounded-full object-cover border border-emerald-400/60 shrink-0">
                        <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-1.5">
                                <p class="text-sm font-bold text-white truncate">${_safeText(u.name)}</p>
                                ${u.verified ? '<i class="fa-solid fa-circle-check text-cyan-400 text-xs"></i>' : ''}
                                ${followsMe && !isSelf ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">Follows you</span>' : ''}
                            </div>
                            <p class="text-[11px] text-gray-400 truncate">${_safeText(u.handle || '@' + u.email.split('@')[0])}</p>
                            <p class="text-[11px] text-cyan-300/90 mt-0.5"><span data-followers-email="${u.email}">${_fmtNum(u.followersCount)} followers</span> • ${_fmtNum(u.totalViews)} views</p>
                        </div>
                    </div>
                    ${!isSelf ? `
                        <div class="flex items-center gap-2">
                            <button type="button" data-follow-email="${u.email}" onclick="event.stopPropagation(); window.zynqraDirToggleFollow('${u.email}', this)" class="flex-1 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition ${followClass}">
                                ${followLabel}
                            </button>
                            ${actionBtnHtml}
                        </div>
                    ` : `
                        <button type="button" onclick="event.stopPropagation(); window.closeCreatorsDirectoryPage(); if (typeof switchPage === 'function') switchPage('profile');" class="w-full py-2 rounded-xl text-xs font-bold bg-white/10 text-cyan-300 cursor-pointer">
                            View My Channel
                        </button>
                    `}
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

        const backBtn = document.getElementById('zynqraDirBackBtn');
        if (backBtn) {
            backBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.closeCreatorsDirectoryPage();
                if (typeof switchPage === 'function') switchPage('home');
            });
        }

        const input = document.getElementById('zynqraCreatorSearchInput');
        if (input) {
            input.value = _searchQuery;
            input.addEventListener('input', (e) => {
                _searchQuery = e.target.value || '';
                _renderDirectoryCards();
            });
        }

        page.querySelectorAll('.zynqra-dir-tab').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                _activeFilter = btn.getAttribute('data-dir-filter') || 'all';
                _updateFilterTabsUI();
                _renderDirectoryCards();
            });
        });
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
            snap.forEach(doc => {
                const d = doc.data() || {};
                const email = _norm(d.email || doc.id);
                if (!email || !email.includes('@')) return;
                const name = d.name || email.split('@')[0];
                const followersCount = Number(d.followersCount ?? d.subs ?? 0);
                liveMap.set(email, {
                    email,
                    name,
                    handle: d.handle || '@' + email.split('@')[0],
                    avatar: _safeImg(d.avatar, name),
                    bio: d.bio || '',
                    followersCount,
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
        _writeFollowingLocal(_followingSet);
        _updateCachedFollowerCount(cleanTarget, delta);
        _renderDirectoryCards();

        try {
            const dbInst = _getDb();
            if (!dbInst) {
                _toast(wasFollowing ? 'Unfollowed channel.' : 'Following channel!');
                return;
            }
            const followerRef = dbInst.collection('users').doc(cleanTarget).collection('followers').doc(me);
            const targetRef = dbInst.collection('users').doc(cleanTarget);
            const meRef = dbInst.collection('users').doc(me);
            const snap = await followerRef.get().catch(() => null);

            if (snap && snap.exists) {
                await followerRef.delete();
                await targetRef.set({
                    email: cleanTarget,
                    followersCount: firebase.firestore.FieldValue.increment(-1),
                    subs: firebase.firestore.FieldValue.increment(-1)
                }, { merge: true }).catch(() => {});
                await meRef.set({
                    email: me,
                    followingCount: firebase.firestore.FieldValue.increment(-1)
                }, { merge: true }).catch(() => {});
                _toast('Unfollowed channel.');
            } else {
                await followerRef.set({
                    email: me,
                    name: window.currentUser?.name || me.split('@')[0],
                    avatar: _safeImg(window.currentUser?.avatar, me),
                    followedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                await targetRef.set({
                    email: cleanTarget,
                    followersCount: firebase.firestore.FieldValue.increment(1),
                    subs: firebase.firestore.FieldValue.increment(1)
                }, { merge: true }).catch(() => {});
                await meRef.set({
                    email: me,
                    followingCount: firebase.firestore.FieldValue.increment(1)
                }, { merge: true }).catch(() => {});
                _toast('Following channel!');
            }

            if (window.currentUser && _norm(window.currentUser.email) === me) {
                window.currentUser.followingCount = Math.max(0, Number(window.currentUser.followingCount || 0) + delta);
                _emitFollowerSync(me, Number(window.currentUser.followersCount || 0), window.currentUser.followingCount);
            }
            if (window.currentUser && _norm(window.currentUser.email) === cleanTarget) {
                const nextOwn = Math.max(0, Number(window.currentUser.followersCount || 0) + delta);
                window.currentUser.followersCount = nextOwn;
                window.currentUser.subs = nextOwn;
                _emitFollowerSync(cleanTarget, nextOwn);
            }

            await _syncSocialSets();
            _renderDirectoryCards();
        } catch (e) {
            _toast(wasFollowing ? 'Unfollowed (local sync).' : 'Followed (local sync).');
        } finally {
            _busyFollow.delete(cleanTarget);
            if (btnEl) btnEl.disabled = false;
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

        if (_acceptedSet.has(cleanTarget)) {
            window.zynqraDirOpenMessenger(cleanTarget);
            return;
        }

        _busyReq.add(cleanTarget);
        if (btnEl) btnEl.disabled = true;
        _requestedSet.add(cleanTarget);
        if (btnEl) {
            btnEl.innerHTML = '<i class="fa-solid fa-paper-plane mr-1"></i>Requested';
        }

        try {
            const dbInst = _getDb();
            if (!dbInst) {
                _toast('Message request sent!');
                return;
            }
            const docId = `${me}_${cleanTarget}`;
            const revDocId = `${cleanTarget}_${me}`;
            const reqRef = dbInst.collection('messageRequests').doc(docId);
            const revRef = dbInst.collection('messageRequests').doc(revDocId);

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
                _renderDirectoryCards();
                window.zynqraDirOpenMessenger(cleanTarget);
                return;
            }

            await reqRef.set({
                fromEmail: me,
                toEmail: cleanTarget,
                fromName: window.currentUser?.name || me.split('@')[0],
                status: 'pending',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            _toast('Message request sent!');
        } catch (e) {
            _toast('Message request saved locally.');
        } finally {
            _busyReq.delete(cleanTarget);
            if (btnEl) btnEl.disabled = false;
        }
    };

    window.zynqraDirOpenMessenger = function (targetEmail, name, avatar) {
        const cleanTarget = _norm(targetEmail);
        window.closeCreatorsDirectoryPage();
        if (typeof window.openDirectChatFromProfile === 'function') {
            window.openDirectChatFromProfile(cleanTarget, name || cleanTarget.split('@')[0], avatar || '');
        } else if (typeof window.openMessengerChatWith === 'function') {
            window.openMessengerChatWith(cleanTarget);
        }
        if (typeof switchPage === 'function') {
            switchPage('messenger');
        }
    };

    window.closeCreatorsDirectoryPage = function () {
        const page = document.getElementById('zynqraCreatorsOverlay');
        if (page) page.classList.add('hidden');
    };

    window.openCreatorsDirectoryPage = function () {
        _closeSidebarsAndDrawers();
        _hideDuplicateLegacyCreatorBoxes();
        const page = _ensureDirectoryContainer();
        page.classList.remove('hidden');
        loadCreatorsDirectory(false);
    };

    // Hide overlay when navigating to Home/Shorts/Profile/Messenger/etc.
    document.addEventListener('click', (e) => {
        const navItem = e.target.closest('[onclick*="switchPage"], #bottomNavHome, #bottomNavShorts, #bottomNavProfile, #bottomNavMessenger, [data-page]');
        if (navItem && !navItem.closest('#zynqraCreatorsOverlay')) {
            window.closeCreatorsDirectoryPage();
        }
    }, true);

    // Global Profile Click Interceptor for Videos, Shorts, Header Avatar & Messenger (Read-only for others)
    document.addEventListener('click', (e) => {
        if (e.target.closest('button[data-follow-email], button[data-req-email], button[data-msg-email]')) return;
        const target = e.target.closest('[data-profile-email], [data-author-email], [data-uploader-email]');
        if (!target) return;
        const email = _norm(
            target.getAttribute('data-profile-email') ||
            target.getAttribute('data-author-email') ||
            target.getAttribute('data-uploader-email')
        );
        if (!email || !email.includes('@')) return;
        if (typeof window.openExternalProfileByEmail === 'function') {
            e.preventDefault();
            e.stopPropagation();
            window.closeCreatorsDirectoryPage();
            window.openExternalProfileByEmail(email);
            _applyReadOnlyProfileMode(email);
        }
    }, true);

    // Hook into sidebar / header "Creators & Profile Views" triggers
    document.addEventListener('click', (e) => {
        if (e.target.closest('button[data-follow-email], button[data-req-email], button[data-msg-email]')) return;
        const btn = e.target.closest('a, button, div');
        if (!btn || btn.closest('#zynqraCreatorsOverlay') || btn.closest('#accountSwitcherDropdown')) return;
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

    window.loadCreatorsDirectory = loadCreatorsDirectory;
})();
