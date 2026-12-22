// =========================================================================
// 07-profile-channel.js - Channel View, Own/External Profile, Follow, Video Edit & Private Courses
// =========================================================================

function _zynqraNormEmail(email) {
    return String(email || '').toLowerCase().trim();
}

function _zynqraGetProfileAuth() {
    if (typeof auth !== 'undefined' && auth) return auth;
    if (window.auth) return window.auth;
    if (typeof firebase !== 'undefined' && typeof firebase.auth === 'function') return firebase.auth();
    return null;
}

function _zynqraGetProfileDb() {
    if (typeof db !== 'undefined' && db) return db;
    if (window.db) return window.db;
    if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') return firebase.firestore();
    return null;
}

function _zynqraIsElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.height > 40;
}

function _zynqraNavigateSection(sectionName) {
    const key = String(sectionName || '').toLowerCase().trim();

    if (typeof switchPage === 'function') {
        try {
            switchPage(key);
        } catch (e) {}
    }

    const pageIdMap = {
        messenger: ['page-messenger', 'messengerPage', 'section-messenger', 'page-messages'],
        analytics: ['page-analytics', 'analyticsPage', 'section-analytics', 'page-creator-analytics'],
        monetization: ['page-monetization', 'monetizationPage', 'section-monetization', 'page-creator-monetization'],
        profile: ['page-profile', 'profilePage', 'section-profile'],
        home: ['page-home', 'homePage', 'section-home']
    };

    const candidates = pageIdMap[key] || [];
    let targetEl = null;
    for (const id of candidates) {
        const el = document.getElementById(id);
        if (el) {
            targetEl = el;
            break;
        }
    }

    if (targetEl) {
        document.querySelectorAll('[id^="page-"]').forEach(p => {
            if (p !== targetEl) p.classList.add('hidden');
        });
        targetEl.classList.remove('hidden');
        targetEl.style.display = '';
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        if (key === 'analytics' && typeof window.loadAnalyticsPage === 'function') window.loadAnalyticsPage();
        if (key === 'monetization' && typeof window.loadMonetizationPage === 'function') window.loadMonetizationPage();
        if (key === 'messenger' && typeof window.loadMessengerPage === 'function') window.loadMessengerPage();
        if (_zynqraIsElementVisible(targetEl)) return;
    }

    if (key === 'analytics' || key === 'monetization') {
        _zynqraOpenCreatorToolModal(key);
    }
}

function _zynqraOpenCreatorToolModal(mode) {
    let modal = document.getElementById('zynqraCreatorToolModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraCreatorToolModal';
        modal.className = 'fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-md p-5 space-y-3 text-white">
                <div class="flex items-center justify-between">
                    <h3 id="creatorToolTitle" class="font-extrabold text-base text-cyan-300">Creator Studio</h3>
                    <button type="button" data-close-modal="zynqraCreatorToolModal" class="text-gray-400 hover:text-white text-xl cursor-pointer">&times;</button>
                </div>
                <div id="creatorToolBody" class="space-y-2 text-xs text-gray-300"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const activeUser = _zynqraResolveEffectiveProfileUser();
    const cleanEmail = _zynqraNormEmail(activeUser?.email || '');
    const vids = Array.isArray(globalAllVideos) ? globalAllVideos.filter(v => getVideoUploaderEmail(v) === cleanEmail) : [];
    const totalViews = vids.reduce((sum, v) => sum + Number(v.views || 0), 0);
    const totalLikes = vids.reduce((sum, v) => sum + Number(v.likes || 0), 0);
    const followers = Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) || activeUser?.followersCount || 0);

    const titleEl = document.getElementById('creatorToolTitle');
    const bodyEl = document.getElementById('creatorToolBody');

    if (mode === 'analytics') {
        titleEl.textContent = 'Channel Analytics';
        bodyEl.innerHTML = `
            <div class="grid grid-cols-2 gap-2.5">
                <div class="p-3 rounded-xl bg-white/5 border border-white/10"><p class="text-gray-400">Videos</p><p class="text-base font-extrabold text-white mt-0.5">${vids.length}</p></div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10"><p class="text-gray-400">Followers</p><p class="text-base font-extrabold text-cyan-300 mt-0.5">${formatNumber(followers)}</p></div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10"><p class="text-gray-400">Total Views</p><p class="text-base font-extrabold text-emerald-300 mt-0.5">${formatNumber(totalViews)}</p></div>
                <div class="p-3 rounded-xl bg-white/5 border border-white/10"><p class="text-gray-400">Total Likes</p><p class="text-base font-extrabold text-amber-300 mt-0.5">${formatNumber(totalLikes)}</p></div>
            </div>
        `;
    } else {
        titleEl.textContent = 'Monetization Overview';
        bodyEl.innerHTML = `
            <div class="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                <p class="font-bold text-white">Creator Earnings & Private Courses</p>
                <p>Account: <span class="text-cyan-300">${sanitizeHTML(cleanEmail || 'Signed in')}</span></p>
                <p>Eligible Views: <span class="text-emerald-300 font-bold">${formatNumber(totalViews)}</span></p>
                <p class="text-[11px] text-gray-400">Tip: Create multiple private courses from the Course button and share unique invite links in Messenger.</p>
            </div>
        `;
    }

    modal.classList.remove('hidden');
}

async function _zynqraOpenMessengerRequestsModal() {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }

    let modal = document.getElementById('zynqraMsgRequestsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraMsgRequestsModal';
        modal.className = 'fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-md p-5 space-y-3 text-white">
                <div class="flex items-center justify-between">
                    <h3 class="font-extrabold text-base text-emerald-300"><i class="fa-solid fa-comment-dots mr-1.5"></i>Messenger Requests & Settings</h3>
                    <button type="button" data-close-modal="zynqraMsgRequestsModal" class="text-gray-400 hover:text-white text-xl cursor-pointer">&times;</button>
                </div>
                <div id="msgRequestsList" class="space-y-2 max-h-80 overflow-y-auto text-xs"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const listEl = document.getElementById('msgRequestsList');
    listEl.innerHTML = '<p class="text-gray-400 text-center py-4">Loading message requests...</p>';
    modal.classList.remove('hidden');

    if (!dbInst) {
        listEl.innerHTML = '<p class="text-gray-500 text-center py-4">Database unavailable.</p>';
        return;
    }

    try {
        const myEmail = _zynqraNormEmail(activeUser.email);
        const snap = await dbInst.collection('messageRequests').where('toEmail', '==', myEmail).get();
        if (snap.empty) {
            listEl.innerHTML = '<p class="text-gray-500 text-center py-6">No message requests yet. Incoming requests will appear here for confirmation.</p>';
            return;
        }
        listEl.innerHTML = snap.docs.map(d => {
            const r = d.data() || {};
            const isAccepted = r.status === 'accepted';
            return `
                <div class="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <p class="font-bold text-white truncate">${sanitizeHTML(r.fromName || r.fromEmail || 'User')}</p>
                        <p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(r.fromEmail || '')}</p>
                    </div>
                    ${isAccepted
                        ? `<button type="button" data-open-chat-email="${escapeAttr(r.fromEmail || '')}" class="px-3 py-1.5 rounded-lg bg-emerald-400 text-black text-[11px] font-extrabold cursor-pointer shrink-0">Messenger</button>`
                        : `<button type="button" data-accept-msg-req="${escapeAttr(d.id)}" data-req-from="${escapeAttr(r.fromEmail || '')}" class="px-3 py-1.5 rounded-lg bg-cyan-400 text-black text-[11px] font-extrabold cursor-pointer shrink-0">Confirm</button>`
                    }
                </div>
            `;
        }).join('');
    } catch (e) {
        listEl.innerHTML = '<p class="text-red-400 text-center py-4">Could not load message requests.</p>';
    }
}

window.acceptMessageRequest = async function (reqId, fromEmail) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst || !reqId) return;
    try {
        await dbInst.collection('messageRequests').doc(reqId).set({
            status: 'accepted',
            acceptedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Confirmed! Messenger is now unlocked.', 'success');
        _zynqraOpenMessengerRequestsModal();
    } catch (e) {
        if (typeof showToast === 'function') showToast('Failed to confirm request.', 'error');
    }
};

function _zynqraOpenApprovedMessenger(targetEmail, name, avatar) {
    const cleanTarget = _zynqraNormEmail(targetEmail);
    if (!cleanTarget) return;
    if (typeof window.__zynqraRawOpenDirectChat === 'function') {
        window.__zynqraRawOpenDirectChat(cleanTarget, name || cleanTarget.split('@')[0], avatar || '');
        return;
    }
    _zynqraNavigateSection('messenger');
}

// Guard direct chat opener so unconfirmed requests never bypass into Messenger
if (typeof window.openDirectChatFromProfile === 'function' && !window.__zynqraRawOpenDirectChat) {
    window.__zynqraRawOpenDirectChat = window.openDirectChatFromProfile;
    window.openDirectChatFromProfile = async function (targetEmail, name, avatar) {
        const activeUser = _zynqraResolveEffectiveProfileUser();
        const myEmail = _zynqraNormEmail(activeUser?.email);
        const cleanTarget = _zynqraNormEmail(targetEmail);
        if (!myEmail || !cleanTarget) return;
        if (myEmail === cleanTarget) {
            _zynqraOpenApprovedMessenger(cleanTarget, name, avatar);
            return;
        }
        const status = await _zynqraGetRequestStatus(myEmail, cleanTarget);
        if (status === 'accepted') {
            _zynqraOpenApprovedMessenger(cleanTarget, name, avatar);
        } else if (status === 'pending') {
            if (typeof showToast === 'function') showToast('Request pending confirmation in Messenger settings.', 'error');
        } else {
            sendMessageRequestFromProfile(cleanTarget);
        }
    };
}

function _zynqraResolveEffectiveProfileUser() {
    const authUser = _zynqraGetProfileAuth()?.currentUser;
    if (!authUser || !authUser.email) {
        return null;
    }

    const cleanEmail = _zynqraNormEmail(authUser.email);
    if (typeof currentUser !== 'undefined' && currentUser && _zynqraNormEmail(currentUser.email) === cleanEmail) {
        return currentUser;
    }

    let savedAcc = null;
    try {
        const list = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
        savedAcc = Array.isArray(list) ? list.find(a => _zynqraNormEmail(a?.email) === cleanEmail) : null;
    } catch (e) {}

    const name = sanitizeHTML(
        localStorage.getItem(`zynqra_name_${cleanEmail}`) ||
        authUser.displayName ||
        savedAcc?.name ||
        cleanEmail.split('@')[0]
    );
    const avatar = safeUrl(
        localStorage.getItem(`zynqra_avatar_${cleanEmail}`) || authUser.photoURL || savedAcc?.avatar,
        `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=00f2fe`
    );
    const banner = safeUrl(
        localStorage.getItem(`zynqra_banner_${cleanEmail}`),
        'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop'
    );
    const bio = localStorage.getItem(`zynqra_bio_${cleanEmail}`) || 'Welcome to my Zynqra channel!';
    const cachedFollowers = Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) || 0);
    const cachedFollowing = Number(localStorage.getItem(`zynqra_following_${cleanEmail}`) || 0);

    const resolved = {
        name,
        email: cleanEmail,
        avatar,
        banner,
        followersCount: cachedFollowers,
        subs: cachedFollowers,
        followingCount: cachedFollowing,
        totalViews: 0,
        bio,
        verified: false,
        channels: []
    };
    currentUser = resolved;
    window.currentUser = resolved;
    return resolved;
}

function _zynqraGenToken() {
    const arr = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
    } else {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function _zynqraIsPremiumActive(userObj) {
    if (!userObj || !userObj.isPremium) return false;
    if (!userObj.premiumExpiresAt) return true;
    const expMs = userObj.premiumExpiresAt.toDate
        ? userObj.premiumExpiresAt.toDate().getTime()
        : new Date(userObj.premiumExpiresAt).getTime();
    return Number.isFinite(expMs) && expMs > Date.now();
}

function _zynqraEmitFollowerEvent(email, followersCount, followingCount) {
    const clean = _zynqraNormEmail(email);
    if (!clean) return;
    const fCount = Math.max(0, Number(followersCount || 0));
    try {
        localStorage.setItem(`zynqra_followers_${clean}`, String(fCount));
        if (typeof followingCount === 'number') {
            localStorage.setItem(`zynqra_following_${clean}`, String(Math.max(0, followingCount)));
        }
        window.dispatchEvent(new CustomEvent('zynqra:follower-count-updated', {
            detail: {
                email: clean,
                followersCount: fCount,
                followingCount: typeof followingCount === 'number' ? Math.max(0, followingCount) : undefined
            }
        }));
    } catch (e) {}
}

async function _zynqraUploadMediaIfPossible(file, folder = 'channels') {
    if (!file) return '';
    try {
        if (typeof window.uploadFileToR2 === 'function') {
            const uploaded = await window.uploadFileToR2(file, folder);
            if (uploaded) return uploaded;
        }
    } catch (e) {}
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
    });
}

window.triggerGoogleLogin = window.triggerGoogleLogin || async function () {
    try {
        if (typeof window.openZynqraAuthModal === 'function') {
            window.openZynqraAuthModal('login');
            return;
        }
        if (typeof window.openEasyAuthModal === 'function') {
            window.openEasyAuthModal('login');
            return;
        }
        if (typeof firebase !== 'undefined' && firebase.auth) {
            const provider = new firebase.auth.GoogleAuthProvider();
            await firebase.auth().signInWithPopup(provider);
        }
    } catch (e) {
        if (typeof showToast === 'function') showToast('Sign in failed.', 'error');
    }
};

async function verifyAndSyncAuthenticFollowers(email) {
    const cleanEmail = _zynqraNormEmail(email);
    const dbInst = _zynqraGetProfileDb();
    if (!cleanEmail || !dbInst) return Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) || 0);
    try {
        const snap = await dbInst.collection('users').doc(cleanEmail).collection('followers').get();
        const count = snap.size || 0;
        await dbInst.collection('users').doc(cleanEmail).set({
            followersCount: count,
            subs: count
        }, { merge: true }).catch(() => {});
        _zynqraEmitFollowerEvent(cleanEmail, count);
        return count;
    } catch (e) {
        return Number(currentUser?.followersCount || currentUser?.subs || 0);
    }
}

function renderAdminRestrictionBanner(container, userData) {
    if (!container) return;
    const existingBanner = container.querySelector('#adminRestrictionBanner');
    if (existingBanner) existingBanner.remove();

    if (userData && (userData.isBanned || userData.adminRestricted)) {
        const banner = document.createElement('div');
        banner.id = 'adminRestrictionBanner';
        banner.className = 'mx-4 mt-3 p-3.5 rounded-xl bg-red-600/20 border border-red-500/50 text-red-200 text-xs flex items-center space-x-2.5';
        banner.innerHTML = `
            <i class="fa-solid fa-ban text-red-400 text-base shrink-0"></i>
            <div>
                <p class="font-bold text-white">Account Restricted by Admin</p>
                <p class="mt-0.5">${sanitizeHTML(userData.restrictionReason || 'Your account has limited permissions due to a policy violation.')}</p>
            </div>
        `;
        container.prepend(banner);
    }
}

// =========================================================================
// EDIT CHANNEL PROFILE (DIRECT AVATAR & FACEBOOK-STYLE BANNER UPLOAD, NO URL)
// =========================================================================
let _pendingAvatarUploadData = '';
let _pendingBannerUploadData = '';

function _zynqraEnsureEditProfileModal() {
    if (document.getElementById('zynqraEditChannelModal')) return;
    const modal = document.createElement('div');
    modal.id = 'zynqraEditChannelModal';
    modal.className = 'hidden fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
    modal.innerHTML = `
        <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-md p-5 space-y-4 text-white my-auto shadow-2xl">
            <div class="flex items-center justify-between">
                <h3 class="font-extrabold text-base text-cyan-300">Edit Channel Profile</h3>
                <button type="button" data-close-modal="zynqraEditChannelModal" class="text-gray-400 hover:text-white text-xl cursor-pointer">&times;</button>
            </div>

            <div class="flex items-center gap-3 p-3 rounded-xl bg-white/5 border border-white/10">
                <img id="editChannelAvatarPreview" src="" class="w-14 h-14 rounded-full object-cover border border-cyan-400/50 bg-black shrink-0">
                <div class="flex-1 min-w-0">
                    <p class="text-xs font-bold text-white">Profile Picture</p>
                    <label class="mt-1.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-400 text-black text-[11px] font-extrabold cursor-pointer hover:bg-cyan-300 transition">
                        <i class="fa-solid fa-camera"></i> Change Avatar
                        <input id="editChannelAvatarFile" type="file" accept="image/*" class="hidden">
                    </label>
                </div>
            </div>

            <div>
                <div class="flex items-center justify-between mb-1.5">
                    <label class="text-xs font-bold text-white">Cover Banner (Facebook Size)</label>
                    <label class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-cyan-300 cursor-pointer transition">
                        <i class="fa-solid fa-upload"></i> Upload Banner
                        <input id="editChannelBannerFile" type="file" accept="image/*" class="hidden">
                    </label>
                </div>
                <label class="block relative w-full h-32 rounded-xl overflow-hidden border border-white/15 bg-black/60 cursor-pointer group">
                    <img id="editChannelBannerPreview" src="" class="w-full h-full object-cover">
                    <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                        <span class="px-3 py-1.5 rounded-full bg-black/80 text-white text-[11px] font-bold border border-white/20">
                            <i class="fa-solid fa-image mr-1 text-cyan-300"></i> Tap to Change Cover
                        </span>
                    </div>
                    <input type="file" accept="image/*" class="hidden" onchange="document.getElementById('editChannelBannerFile').files = this.files; document.getElementById('editChannelBannerFile').dispatchEvent(new Event('change'));">
                </label>
            </div>

            <div>
                <label class="text-[11px] text-gray-400">Channel Name</label>
                <input id="editChannelNameInput" type="text" maxlength="80" class="w-full mt-1 px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400">
            </div>
            <div>
                <label class="text-[11px] text-gray-400">Bio</label>
                <textarea id="editChannelBioInput" rows="3" maxlength="240" class="w-full mt-1 px-3 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white focus:outline-none focus:border-cyan-400"></textarea>
            </div>

            <div class="flex items-center justify-end gap-2 pt-2">
                <button type="button" data-close-modal="zynqraEditChannelModal" class="px-4 py-2 rounded-xl bg-white/10 text-xs font-bold cursor-pointer">Cancel</button>
                <button type="button" id="saveChannelProfileBtn" data-profile-action="save-edit" class="px-5 py-2 rounded-xl bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">Save Changes</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const avatarFileInp = document.getElementById('editChannelAvatarFile');
    if (avatarFileInp) {
        avatarFileInp.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (typeof showToast === 'function') showToast('Uploading avatar...', 'success');
            const uploadedUrl = await _zynqraUploadMediaIfPossible(file, 'avatars');
            if (!uploadedUrl) return;
            _pendingAvatarUploadData = uploadedUrl;
            const prev = document.getElementById('editChannelAvatarPreview');
            if (prev) prev.src = uploadedUrl;
        });
    }

    const bannerFileInp = document.getElementById('editChannelBannerFile');
    if (bannerFileInp) {
        bannerFileInp.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (typeof showToast === 'function') showToast('Uploading banner...', 'success');
            const uploadedUrl = await _zynqraUploadMediaIfPossible(file, 'banners');
            if (!uploadedUrl) return;
            _pendingBannerUploadData = uploadedUrl;
            const prev = document.getElementById('editChannelBannerPreview');
            if (prev) prev.src = uploadedUrl;
        });
    }
}

window.openEditChannelModal = function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    _zynqraEnsureEditProfileModal();
    _pendingAvatarUploadData = '';
    _pendingBannerUploadData = '';
    document.getElementById('editChannelNameInput').value = activeUser.name || '';
    document.getElementById('editChannelBioInput').value = activeUser.bio || '';
    const avPrev = document.getElementById('editChannelAvatarPreview');
    if (avPrev) avPrev.src = activeUser.avatar || '';
    const banPrev = document.getElementById('editChannelBannerPreview');
    if (banPrev) {
        banPrev.src = activeUser.banner || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop';
    }
    document.getElementById('zynqraEditChannelModal').classList.remove('hidden');
};

window.closeEditChannelModal = function () {
    document.getElementById('zynqraEditChannelModal')?.classList.add('hidden');
};

window.saveEditedChannelProfile = async function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) return;
    const cleanEmail = _zynqraNormEmail(activeUser.email);
    const name = sanitizeHTML((document.getElementById('editChannelNameInput')?.value || '').trim()) || cleanEmail.split('@')[0];
    const bio = sanitizeHTML((document.getElementById('editChannelBioInput')?.value || '').trim());
    const rawBanner = (_pendingBannerUploadData || activeUser.banner || '').trim();
    const banner = rawBanner.startsWith('data:image/')
        ? rawBanner
        : safeUrl(rawBanner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop');

    const rawAvatar = (_pendingAvatarUploadData || activeUser.avatar || '').trim();
    const avatar = rawAvatar.startsWith('data:image/')
        ? rawAvatar
        : safeUrl(rawAvatar, `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=00f2fe`);

    localStorage.setItem(`zynqra_name_${cleanEmail}`, name);
    localStorage.setItem(`zynqra_bio_${cleanEmail}`, bio);
    localStorage.setItem(`zynqra_banner_${cleanEmail}`, banner);
    localStorage.setItem(`zynqra_avatar_${cleanEmail}`, avatar);

    currentUser = { ...activeUser, name, bio, banner, avatar };
    window.currentUser = currentUser;

    const dbInst = _zynqraGetProfileDb();
    if (dbInst) {
        const firestoreBanner = banner.startsWith('data:image/') ? '' : banner;
        const firestoreAvatar = avatar.startsWith('data:image/') ? '' : avatar;
        await dbInst.collection('users').doc(cleanEmail).set({
            name,
            bio,
            ...(firestoreBanner ? { banner: firestoreBanner } : {}),
            ...(firestoreAvatar ? { avatar: firestoreAvatar } : {}),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(() => {});
    }

    if (typeof window.syncProfileAvatarEverywhere === 'function') {
        window.syncProfileAvatarEverywhere(avatar, name);
    }
    if (typeof showToast === 'function') showToast('Channel profile updated!', 'success');
    closeEditChannelModal();
    loadUserProfile();
};

// =========================================================================
// COURSE NOTIFICATIONS & APPROVAL DRAWER
// =========================================================================
window.openCourseRequestsNotificationsModal = async function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }

    let modal = document.getElementById('zynqraCourseNotifModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraCourseNotifModal';
        modal.className = 'fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-md p-5 space-y-3 text-white">
                <div class="flex items-center justify-between">
                    <h3 class="font-extrabold text-base text-amber-300"><i class="fa-solid fa-bell mr-1.5"></i>Course Join Notifications</h3>
                    <button type="button" data-close-modal="zynqraCourseNotifModal" class="text-gray-400 hover:text-white text-xl cursor-pointer">&times;</button>
                </div>
                <div id="courseNotifList" class="space-y-2 max-h-80 overflow-y-auto text-xs"></div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const listEl = document.getElementById('courseNotifList');
    listEl.innerHTML = '<p class="text-gray-400 text-center py-4">Loading requests...</p>';
    modal.classList.remove('hidden');

    if (!dbInst) {
        listEl.innerHTML = '<p class="text-gray-500 text-center py-4">Database unavailable.</p>';
        return;
    }

    try {
        const myEmail = _zynqraNormEmail(activeUser.email);
        const snap = await dbInst.collection('courseEnrollments').where('ownerEmail', '==', myEmail).get();
        if (snap.empty) {
            listEl.innerHTML = '<p class="text-gray-500 text-center py-6">No course join requests yet.</p>';
            return;
        }
        listEl.innerHTML = snap.docs.map(d => {
            const r = d.data() || {};
            const isApproved = r.status === 'approved';
            return `
                <div class="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <p class="font-bold text-white truncate">${sanitizeHTML(r.courseTitle || 'Private Course')}</p>
                        <p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(r.buyerEmail || '')} • ${Number(r.price || 0)} BDT</p>
                    </div>
                    ${isApproved
                        ? '<span class="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">Approved</span>'
                        : `<button type="button" data-approve-enroll="${escapeAttr(d.id)}" data-approve-course="${escapeAttr(r.courseId || '')}" class="px-3 py-1.5 rounded-lg bg-emerald-400 text-black text-[11px] font-extrabold cursor-pointer shrink-0">Approve</button>`
                    }
                </div>
            `;
        }).join('');
    } catch (e) {
        listEl.innerHTML = '<p class="text-red-400 text-center py-4">Could not load requests.</p>';
    }
};

// =========================================================================
// PRIVATE COURSES (DIRECT 16:9 BANNER UPLOAD, LIVE SYSTEM, DAILY SERIAL VIDEOS, MULTIPLE COURSES)
// =========================================================================
let _draftCourseLessons = [];
let _activeCourseInviteLink = '';
let _pendingCourseBannerData = '';
let _pendingLessonBannerData = '';

function _zynqraEnsureCourseModals() {
    if (!document.getElementById('zynqraCourseCustomizeModal')) {
        const el = document.createElement('div');
        el.id = 'zynqraCourseCustomizeModal';
        el.className = 'hidden fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
        el.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-lg p-5 space-y-3 text-white my-auto shadow-2xl">
                <div class="flex items-center justify-between">
                    <h3 id="courseModalHeading" class="font-bold text-base text-cyan-300">Create Private Course</h3>
                    <button type="button" data-close-modal="zynqraCourseCustomizeModal" class="text-gray-400 hover:text-white text-lg cursor-pointer">&times;</button>
                </div>
                <input type="hidden" id="editCourseId">
                <div>
                    <label class="text-[11px] text-gray-400">Course Title</label>
                    <input id="editCourseTitle" type="text" placeholder="e.g. HSC Physics Crash Course" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white focus:border-cyan-400 focus:outline-none">
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                        <label class="text-[11px] text-gray-400">Price (BDT)</label>
                        <input id="editCoursePrice" type="number" min="0" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div>
                        <label class="text-[11px] text-gray-400 block">Course Banner (16:9 Upload)</label>
                        <label class="mt-1 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 border border-cyan-400/40 text-cyan-300 text-xs font-bold cursor-pointer transition">
                            <i class="fa-solid fa-image"></i> Upload Banner
                            <input id="editCourseBannerFile" type="file" accept="image/*" class="hidden">
                        </label>
                    </div>
                </div>
                <img id="editCourseBannerPreview" src="" class="w-full aspect-video object-cover rounded-xl border border-white/10 hidden bg-black">
                <div>
                    <label class="text-[11px] text-gray-400">Description</label>
                    <textarea id="editCourseDesc" rows="2" placeholder="Describe what students will learn..." class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white"></textarea>
                </div>

                <!-- Live & Daily Serial Lessons Section -->
                <div class="border-t border-white/10 pt-3 space-y-2.5">
                    <div class="flex items-center justify-between">
                        <p class="text-xs font-bold text-white"><i class="fa-solid fa-list-ol text-cyan-300 mr-1"></i> Serial Lessons & Live Classes</p>
                        <label class="px-2.5 py-1 rounded-lg bg-cyan-400/20 text-cyan-300 text-[11px] font-bold cursor-pointer hover:bg-cyan-400/30">
                            <i class="fa-solid fa-upload mr-1"></i> Upload Video
                            <input id="courseVideoFileInput" type="file" accept="video/*" class="hidden">
                        </label>
                    </div>

                    <div id="editCourseLessonsList" class="space-y-2 max-h-44 overflow-y-auto pr-1"></div>

                    <div class="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2">
                        <p class="text-[11px] font-bold text-cyan-300">Add New Class / Live Stream</p>
                        <div class="grid grid-cols-3 gap-2">
                            <input id="newLessonSerial" type="number" min="1" placeholder="Serial (1)" class="px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                            <select id="newLessonType" class="px-2 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                                <option value="video">Video</option>
                                <option value="live">🔴 Live Class</option>
                            </select>
                            <label class="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold text-gray-200 cursor-pointer truncate">
                                <i class="fa-solid fa-image"></i> Cover
                                <input id="newLessonBannerFile" type="file" accept="image/*" class="hidden">
                            </label>
                        </div>
                        <input id="newLessonTitle" type="text" placeholder="Class title (e.g. Day 1: Chapter 1)" class="w-full px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                        <div class="flex gap-2">
                            <input id="newLessonUrl" type="text" placeholder="Video/Live stream URL or class note" class="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                            <button type="button" data-profile-action="add-lesson" class="px-3.5 py-1.5 rounded-lg bg-cyan-400 text-black text-xs font-extrabold cursor-pointer shrink-0">+ Add</button>
                        </div>
                        <img id="newLessonBannerPreview" src="" class="h-16 aspect-video object-cover rounded-lg border border-white/10 hidden">
                    </div>
                </div>

                <div id="courseEnrollRequestsBox" class="border-t border-white/10 pt-2.5 space-y-1.5"></div>
                <div class="flex flex-wrap items-center justify-between gap-2 pt-2">
                    <div class="flex gap-2">
                        <button type="button" data-profile-action="copy-course-link" class="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer">
                            <i class="fa-solid fa-link mr-1"></i> Copy Link
                        </button>
                        <button type="button" data-profile-action="share-course-messenger" class="px-3 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-xs font-bold cursor-pointer">
                            <i class="fa-solid fa-paper-plane mr-1"></i> Messenger
                        </button>
                    </div>
                    <button type="button" data-profile-action="save-course" class="px-5 py-2 rounded-xl bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">
                        Save Course
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(el);

        // Course Banner direct upload
        document.getElementById('editCourseBannerFile')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (typeof showToast === 'function') showToast('Uploading course banner...', 'success');
            const url = await _zynqraUploadMediaIfPossible(file, 'courses/banners');
            if (url) {
                _pendingCourseBannerData = url;
                const prev = document.getElementById('editCourseBannerPreview');
                if (prev) {
                    prev.src = url;
                    prev.classList.remove('hidden');
                }
                if (typeof showToast === 'function') showToast('Banner uploaded!', 'success');
            }
        });

        // Individual Lesson Banner direct upload
        document.getElementById('newLessonBannerFile')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const url = await _zynqraUploadMediaIfPossible(file, 'courses/lessons');
            if (url) {
                _pendingLessonBannerData = url;
                const prev = document.getElementById('newLessonBannerPreview');
                if (prev) {
                    prev.src = url;
                    prev.classList.remove('hidden');
                }
                if (typeof showToast === 'function') showToast('Lesson banner ready!', 'success');
            }
        });

        // Direct Video File Upload into Lessons
        document.getElementById('courseVideoFileInput')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (typeof showToast === 'function') showToast('Uploading course video...', 'success');
            const url = await _zynqraUploadMediaIfPossible(file, 'courses/videos');
            if (url) {
                const serialVal = Number(document.getElementById('newLessonSerial')?.value || (_draftCourseLessons.length + 1));
                const title = (document.getElementById('newLessonTitle')?.value || '').trim() || file.name.replace(/\.[^/.]+$/, '');
                const type = document.getElementById('newLessonType')?.value || 'video';
                _draftCourseLessons.push({
                    serial: serialVal,
                    title,
                    urlOrNote: url,
                    bannerUrl: _pendingLessonBannerData || '',
                    type,
                    createdAt: Date.now()
                });
                _pendingLessonBannerData = '';
                const prev = document.getElementById('newLessonBannerPreview');
                if (prev) prev.classList.add('hidden');
                document.getElementById('newLessonTitle').value = '';
                document.getElementById('newLessonUrl').value = '';
                renderDraftLessonsUI();
                if (typeof showToast === 'function') showToast('Video added in serial!', 'success');
            }
        });
    }

    if (!document.getElementById('zynqraCourseViewerModal')) {
        const vModal = document.createElement('div');
        vModal.id = 'zynqraCourseViewerModal';
        vModal.className = 'hidden fixed inset-0 z-[10020] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
        vModal.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-lg p-5 space-y-3 text-white my-auto shadow-2xl">
                <div class="flex items-center justify-between">
                    <h3 id="viewerCourseTitle" class="font-bold text-base text-cyan-300">Course</h3>
                    <button type="button" data-close-modal="zynqraCourseViewerModal" class="text-gray-400 hover:text-white text-lg cursor-pointer">&times;</button>
                </div>
                <img id="viewerCourseBanner" class="w-full aspect-video object-cover rounded-xl bg-black hidden border border-white/10">
                <p id="viewerCourseDesc" class="text-xs text-gray-300"></p>
                <div class="border-t border-white/10 pt-2">
                    <p class="text-xs font-bold text-white mb-2"><i class="fa-solid fa-play-circle text-cyan-300 mr-1"></i> Course Classes (Serial Order)</p>
                    <div id="viewerCourseLessons" class="space-y-2.5 max-h-80 overflow-y-auto pr-1"></div>
                </div>
            </div>
        `;
        document.body.appendChild(vModal);
    }
}

window.closeCourseCustomizeModal = function () {
    document.getElementById('zynqraCourseCustomizeModal')?.classList.add('hidden');
};

window.addLessonToCourseDraft = function () {
    const title = (document.getElementById('newLessonTitle')?.value || '').trim();
    const urlOrNote = (document.getElementById('newLessonUrl')?.value || '').trim();
    const type = document.getElementById('newLessonType')?.value || 'video';
    const serial = Number(document.getElementById('newLessonSerial')?.value || (_draftCourseLessons.length + 1));
    if (!title) {
        if (typeof showToast === 'function') showToast('Enter a class title.', 'error');
        return;
    }
    _draftCourseLessons.push({
        serial,
        title,
        urlOrNote,
        bannerUrl: _pendingLessonBannerData || '',
        type,
        createdAt: Date.now()
    });
    _pendingLessonBannerData = '';
    const prev = document.getElementById('newLessonBannerPreview');
    if (prev) prev.classList.add('hidden');
    document.getElementById('newLessonTitle').value = '';
    document.getElementById('newLessonUrl').value = '';
    document.getElementById('newLessonSerial').value = String(_draftCourseLessons.length + 1);
    renderDraftLessonsUI();
};

function renderDraftLessonsUI() {
    const box = document.getElementById('editCourseLessonsList');
    if (!box) return;
    if (_draftCourseLessons.length === 0) {
        box.innerHTML = '<p class="text-[11px] text-gray-500">No classes or live sessions added yet.</p>';
        return;
    }
    const sorted = [..._draftCourseLessons].sort((a, b) => Number(a.serial || 999) - Number(b.serial || 999));
    _draftCourseLessons = sorted;
    box.innerHTML = _draftCourseLessons.map((l, idx) => `
        <div class="flex items-center justify-between gap-2 bg-white/5 p-2 rounded-xl text-xs border border-white/10">
            <div class="flex items-center gap-2 min-w-0">
                ${l.bannerUrl ? `<img src="${escapeAttr(l.bannerUrl)}" class="w-12 h-8 object-cover rounded shrink-0 bg-black">` : ''}
                <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                        <span class="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300 text-[10px] font-bold">#${Number(l.serial || idx + 1)}</span>
                        ${l.type === 'live' ? '<span class="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-extrabold animate-pulse">LIVE</span>' : ''}
                        <span class="truncate font-bold text-white">${sanitizeHTML(l.title)}</span>
                    </div>
                </div>
            </div>
            <button type="button" data-remove-lesson="${idx}" class="text-red-400 hover:text-red-300 text-[11px] font-bold px-2 cursor-pointer shrink-0">Remove</button>
        </div>
    `).join('');
}

window.removeLessonFromDraft = function (idx) {
    _draftCourseLessons.splice(idx, 1);
    renderDraftLessonsUI();
};

window.copyCourseInviteLinkFromModal = async function () {
    if (!_activeCourseInviteLink) {
        if (typeof showToast === 'function') showToast('Save the course first to get its unique link.', 'error');
        return;
    }
    try {
        await navigator.clipboard.writeText(_activeCourseInviteLink);
        if (typeof showToast === 'function') showToast('Private course link copied! Send it in Messenger.', 'success');
    } catch (e) {
        prompt('Copy course link:', _activeCourseInviteLink);
    }
};

window.shareCourseLinkToMessenger = async function () {
    if (!_activeCourseInviteLink) {
        if (typeof showToast === 'function') showToast('Save the course first to get its unique link.', 'error');
        return;
    }
    try {
        await navigator.clipboard.writeText(_activeCourseInviteLink);
    } catch (e) {}
    closeCourseCustomizeModal();
    _zynqraNavigateSection('messenger');
    if (typeof showToast === 'function') showToast('Unique course link copied! Paste it in Messenger.', 'success');
};

window.openCreatePrivateCourseModal = function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    _zynqraEnsureCourseModals();
    _pendingCourseBannerData = '';
    _pendingLessonBannerData = '';
    document.getElementById('courseModalHeading').textContent = 'Create Private Course';
    document.getElementById('editCourseId').value = '';
    document.getElementById('editCourseTitle').value = '';
    document.getElementById('editCoursePrice').value = '0';
    document.getElementById('editCourseDesc').value = '';
    const banPrev = document.getElementById('editCourseBannerPreview');
    if (banPrev) {
        banPrev.src = '';
        banPrev.classList.add('hidden');
    }
    const lesPrev = document.getElementById('newLessonBannerPreview');
    if (lesPrev) lesPrev.classList.add('hidden');
    const serInp = document.getElementById('newLessonSerial');
    if (serInp) serInp.value = '1';
    _draftCourseLessons = [];
    _activeCourseInviteLink = '';
    renderDraftLessonsUI();
    document.getElementById('courseEnrollRequestsBox').innerHTML = '';
    document.getElementById('zynqraCourseCustomizeModal').classList.remove('hidden');
};

window.openCourseCustomizeModal = async function (courseId) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !dbInst) return;
    const myEmail = _zynqraNormEmail(activeUser.email);
    const snap = await dbInst.collection('courses').doc(courseId).get();
    if (!snap.exists) return;
    const c = snap.data();
    if (_zynqraNormEmail(c.ownerEmail) !== myEmail) {
        if (typeof showToast === 'function') showToast('Only the creator can customize this course.', 'error');
        return;
    }

    _zynqraEnsureCourseModals();
    _pendingCourseBannerData = c.bannerUrl || '';
    _pendingLessonBannerData = '';
    document.getElementById('courseModalHeading').textContent = 'Manage Course & Live Classes';
    document.getElementById('editCourseId').value = courseId;
    document.getElementById('editCourseTitle').value = c.title || '';
    document.getElementById('editCoursePrice').value = Number(c.price || 0);
    document.getElementById('editCourseDesc').value = c.description || '';
    const banPrev = document.getElementById('editCourseBannerPreview');
    if (banPrev) {
        if (c.bannerUrl) {
            banPrev.src = c.bannerUrl;
            banPrev.classList.remove('hidden');
        } else {
            banPrev.src = '';
            banPrev.classList.add('hidden');
        }
    }
    _draftCourseLessons = Array.isArray(c.lessons) ? [...c.lessons] : [];
    const serInp = document.getElementById('newLessonSerial');
    if (serInp) serInp.value = String(_draftCourseLessons.length + 1);
    renderDraftLessonsUI();

    const token = c.inviteToken || '';
    _activeCourseInviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(courseId)}&token=${encodeURIComponent(token)}`;

    const reqBox = document.getElementById('courseEnrollRequestsBox');
    reqBox.innerHTML = '<p class="text-[11px] text-gray-400">Loading join requests...</p>';
    try {
        const reqSnap = await dbInst.collection('courseEnrollments').where('courseId', '==', courseId).get();
        if (reqSnap.empty) {
            reqBox.innerHTML = '<p class="text-[11px] text-gray-500">No join requests yet.</p>';
        } else {
            reqBox.innerHTML = '<p class="text-xs font-bold text-cyan-300">Join Requests</p>' + reqSnap.docs.map(d => {
                const r = d.data();
                return `
                    <div class="flex items-center justify-between bg-white/5 px-2.5 py-1.5 rounded-lg text-[11px]">
                        <span class="truncate">${sanitizeHTML(r.buyerEmail)} • <b>${sanitizeHTML(r.status)}</b></span>
                        ${r.status !== 'approved' ? `
                            <button type="button" data-approve-enroll="${escapeAttr(d.id)}" data-approve-course="${escapeAttr(courseId)}" class="px-2 py-0.5 rounded bg-emerald-400 text-black font-bold cursor-pointer">Approve</button>
                        ` : '<span class="text-emerald-400">Approved</span>'}
                    </div>
                `;
            }).join('');
        }
    } catch (e) {
        reqBox.innerHTML = '';
    }

    document.getElementById('zynqraCourseCustomizeModal').classList.remove('hidden');
};

window.saveCourseCustomization = async function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !dbInst) return;

    const courseId = (document.getElementById('editCourseId')?.value || '').trim();
    const title = (document.getElementById('editCourseTitle')?.value || '').trim();
    const price = Number(document.getElementById('editCoursePrice')?.value || 0);
    const rawBanner = (_pendingCourseBannerData || '').trim();
    const bannerUrl = rawBanner.startsWith('data:image/') ? rawBanner : safeUrl(rawBanner, '');
    const description = (document.getElementById('editCourseDesc')?.value || '').trim();

    if (!title) {
        if (typeof showToast === 'function') showToast('Course title required.', 'error');
        return;
    }

    const sortedLessons = [..._draftCourseLessons].sort((a, b) => Number(a.serial || 999) - Number(b.serial || 999));
    const ownerEmail = _zynqraNormEmail(activeUser.email);

    if (courseId) {
        await dbInst.collection('courses').doc(courseId).set({
            title,
            price,
            bannerUrl,
            description,
            lessons: sortedLessons,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Course updated!', 'success');
    } else {
        const newId = 'course_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        const inviteToken = _zynqraGenToken();
        await dbInst.collection('courses').doc(newId).set({
            ownerEmail,
            title,
            price,
            bannerUrl,
            description,
            inviteToken,
            lessons: sortedLessons,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        _activeCourseInviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(newId)}&token=${encodeURIComponent(inviteToken)}`;
        if (typeof showToast === 'function') showToast('New private course created with unique link!', 'success');
    }

    closeCourseCustomizeModal();
    loadUserProfile();
};

window.approveCourseBuyer = async function (enrollId, courseId) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst) return;
    const snap = await dbInst.collection('courseEnrollments').doc(enrollId).get();
    if (!snap.exists) return;
    const r = snap.data();
    await dbInst.collection('courseEnrollments').doc(enrollId).update({
        status: 'approved',
        approvedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    await dbInst.collection('notifications').add({
        toEmail: _zynqraNormEmail(r.buyerEmail),
        fromEmail: _zynqraNormEmail(currentUser?.email),
        type: 'course_approved',
        courseId,
        title: 'Course Approved!',
        message: `Your payment was approved for "${r.courseTitle || 'Course'}". You can now access it.`,
        read: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});
    if (typeof showToast === 'function') showToast('Buyer approved!', 'success');
    if (document.getElementById('zynqraCourseNotifModal') && !document.getElementById('zynqraCourseNotifModal').classList.contains('hidden')) {
        openCourseRequestsNotificationsModal();
    } else if (courseId) {
        openCourseCustomizeModal(courseId);
    }
};

window.requestJoinPrivateCourse = async function (courseId) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    if (!dbInst) return;
    const buyerEmail = _zynqraNormEmail(activeUser.email);
    const cSnap = await dbInst.collection('courses').doc(courseId).get();
    if (!cSnap.exists) return;
    const c = cSnap.data();
    const ownerEmail = _zynqraNormEmail(c.ownerEmail);

    if (ownerEmail === buyerEmail) {
        openCourseCustomizeModal(courseId);
        return;
    }

    const enrollId = `${courseId}_${buyerEmail}`;
    const eRef = dbInst.collection('courseEnrollments').doc(enrollId);
    const eSnap = await eRef.get();

    if (eSnap.exists && eSnap.data().status === 'approved') {
        openCourseViewerModal(c);
        return;
    }

    await eRef.set({
        courseId,
        ownerEmail,
        buyerEmail,
        courseTitle: c.title || 'Private Course',
        price: Number(c.price || 0),
        status: 'pending',
        requestedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    await dbInst.collection('notifications').add({
        toEmail: ownerEmail,
        fromEmail: buyerEmail,
        type: 'course_join_request',
        courseId,
        enrollId,
        title: 'Course Join Request',
        message: `${buyerEmail} requested to join "${c.title || 'Course'}". Approve after receiving payment.`,
        read: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});

    if (typeof showToast === 'function') {
        showToast('Join request sent! Creator will approve after payment.', 'success');
    }
};

function openCourseViewerModal(course) {
    _zynqraEnsureCourseModals();
    document.getElementById('viewerCourseTitle').textContent = course.title || 'Course';
    document.getElementById('viewerCourseDesc').textContent = course.description || '';
    const banner = document.getElementById('viewerCourseBanner');
    const safeB = (course.bannerUrl || '').startsWith('data:image/') ? course.bannerUrl : safeUrl(course.bannerUrl, '');
    if (safeB) {
        banner.src = safeB;
        banner.classList.remove('hidden');
    } else {
        banner.classList.add('hidden');
    }
    const list = document.getElementById('viewerCourseLessons');
    const lessons = Array.isArray(course.lessons)
        ? [...course.lessons].sort((a, b) => Number(a.serial || 999) - Number(b.serial || 999))
        : [];
    list.innerHTML = lessons.length
        ? lessons.map((l, i) => `
            <div class="p-3 rounded-xl bg-white/5 border border-white/10 space-y-2">
                <div class="flex items-center justify-between gap-2">
                    <p class="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                        <span class="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-200 text-[10px]">#${Number(l.serial || i + 1)}</span>
                        ${sanitizeHTML(l.title || 'Lesson')}
                    </p>
                    ${l.type === 'live' ? '<span class="px-2 py-0.5 rounded bg-red-600 text-white text-[9px] font-extrabold animate-pulse">LIVE CLASS</span>' : ''}
                </div>
                ${l.bannerUrl ? `<img src="${escapeAttr(l.bannerUrl)}" class="w-full aspect-video object-cover rounded-lg border border-white/10 bg-black">` : ''}
                ${/^https?:\/\//i.test(l.urlOrNote || '') && /\.(mp4|webm|ogg)(\?|$)/i.test(l.urlOrNote || '')
                    ? `<video src="${escapeAttr(l.urlOrNote)}" controls class="w-full rounded-lg bg-black max-h-48"></video>`
                    : (/^https?:\/\//i.test(l.urlOrNote || '')
                        ? `<a href="${escapeAttr(l.urlOrNote)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg ${l.type === 'live' ? 'bg-red-500 text-white' : 'bg-cyan-400 text-black'} text-[11px] font-extrabold">${l.type === 'live' ? 'Join Live Stream' : 'Open Class Link'} <i class="fa-solid fa-arrow-up-right-from-square"></i></a>`
                        : `<p class="text-xs text-gray-300 break-all">${sanitizeHTML(l.urlOrNote || '')}</p>`)
                }
            </div>
        `).join('')
        : '<p class="text-xs text-gray-400">No classes uploaded yet.</p>';
    document.getElementById('zynqraCourseViewerModal').classList.remove('hidden');
}

async function renderCoursesTabPanel(panel, cleanEmail, isOwnProfile) {
    const dbInst = _zynqraGetProfileDb();
    panel.innerHTML = '<p class="text-gray-400 text-xs text-center py-6">Loading courses...</p>';
    if (!dbInst) {
        panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">Courses unavailable.</p>';
        return;
    }
    try {
        const snap = await dbInst.collection('courses').where('ownerEmail', '==', cleanEmail).get();
        const createBar = isOwnProfile ? `
            <div class="flex items-center justify-between mb-3">
                <p class="text-xs font-bold text-cyan-300"><i class="fa-solid fa-graduation-cap mr-1"></i> Private Courses (${snap.size})</p>
                <button type="button" data-profile-action="create-course" class="px-3.5 py-1.5 rounded-full bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">
                    <i class="fa-solid fa-plus mr-1"></i> New Course
                </button>
            </div>
        ` : '';

        if (snap.empty) {
            panel.innerHTML = `${createBar}<p class="text-gray-500 text-xs text-center py-8">No private courses created yet.</p>`;
            return;
        }
        const myEmail = _zynqraNormEmail(currentUser?.email || _zynqraGetProfileAuth()?.currentUser?.email);
        const cards = await Promise.all(snap.docs.map(async doc => {
            const c = doc.data();
            const cid = doc.id;
            const isOwner = myEmail && myEmail === _zynqraNormEmail(c.ownerEmail);
            let isApprovedBuyer = false;
            if (myEmail && !isOwner) {
                const eSnap = await dbInst.collection('courseEnrollments').doc(`${cid}_${myEmail}`).get().catch(() => null);
                isApprovedBuyer = Boolean(eSnap && eSnap.exists && eSnap.data().status === 'approved');
            }
            const banner = (c.bannerUrl || '').startsWith('data:image/')
                ? c.bannerUrl
                : safeUrl(c.bannerUrl, 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=1000&auto=format&fit=crop');
            const inviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(cid)}&token=${encodeURIComponent(c.inviteToken || '')}`;
            const liveCount = Array.isArray(c.lessons) ? c.lessons.filter(l => l.type === 'live').length : 0;

            return `
                <div class="bg-[#161616] border border-white/10 rounded-2xl overflow-hidden shadow-lg">
                    <div class="relative aspect-video bg-black">
                        <img src="${escapeAttr(banner)}" class="w-full h-full object-cover">
                        <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/80 text-cyan-300 text-[10px] font-bold">
                            <i class="fa-solid fa-lock mr-1"></i> ${Number(c.price || 0)} BDT
                        </span>
                        ${liveCount > 0 ? `<span class="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-extrabold animate-pulse">LIVE</span>` : ''}
                    </div>
                    <div class="p-3.5 space-y-2">
                        <h4 class="text-white font-bold text-sm">${sanitizeHTML(c.title || 'Untitled Course')}</h4>
                        <p class="text-gray-400 text-xs line-clamp-2">${sanitizeHTML(c.description || '')}</p>
                        ${isOwner ? `
                            <div class="flex flex-wrap gap-2 pt-1">
                                <button type="button" data-customize-course="${escapeAttr(cid)}" class="px-3 py-1.5 rounded-lg bg-cyan-400 text-black font-bold text-[11px] cursor-pointer">
                                    <i class="fa-solid fa-sliders mr-1"></i> Manage / Live
                                </button>
                                <button type="button" data-copy-invite="${escapeAttr(inviteLink)}" class="px-3 py-1.5 rounded-lg bg-white/10 text-white font-bold text-[11px] cursor-pointer">
                                    Copy Link
                                </button>
                            </div>
                        ` : isApprovedBuyer ? `
                            <button type="button" data-open-course-viewer="${escapeAttr(cid)}" class="px-3 py-1.5 rounded-lg bg-emerald-400 text-black font-bold text-[11px] cursor-pointer">
                                Open Course
                            </button>
                        ` : `
                            <button type="button" data-join-course="${escapeAttr(cid)}" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 font-bold text-[11px] cursor-pointer">
                                <i class="fa-solid fa-lock mr-1"></i> Locked • Request Join
                            </button>
                        `}
                    </div>
                </div>
            `;
        }));
        panel.innerHTML = `${createBar}<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${cards.join('')}</div>`;
    } catch (e) {
        panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">Courses unavailable.</p>';
    }
}

function renderTabbedChannelContent(containerId, targetEmail, isOwnProfile = false) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const cleanEmail = _zynqraNormEmail(targetEmail);
    const videosList = Array.isArray(globalAllVideos) ? globalAllVideos : [];
    const postsList = Array.isArray(globalAllPosts) ? globalAllPosts : [];
    const userVideos = videosList.filter(v => getVideoUploaderEmail(v) === cleanEmail);
    const longVideos = userVideos.filter(v => !v.isShort && !v.isLive);
    const shortVideos = userVideos.filter(v => Boolean(v.isShort));
    const liveVideos = userVideos.filter(v => Boolean(v.isLive));
    const userPosts = postsList.filter(p => _zynqraNormEmail(p.authorEmail) === cleanEmail);

    const activeTabClass = 'px-3 py-1.5 rounded-full bg-cyan-400 text-[#050b14] text-[11px] font-extrabold shrink-0 cursor-pointer transition whitespace-nowrap leading-tight shadow';
    const idleTabClass = 'px-3 py-1.5 rounded-full bg-[#1a2234] text-gray-200 hover:bg-white/15 text-[11px] font-bold shrink-0 cursor-pointer transition whitespace-nowrap leading-tight';

    container.innerHTML = `
        <div class="yt-channel-tabs-bar flex items-center gap-2 px-3 pt-2.5 pb-2.5 border-b border-white/10 overflow-x-auto bg-[#0b0f17]">
            <button type="button" class="yt-channel-tab ${activeTabClass}" data-ch-tab="videos">Videos (${longVideos.length})</button>
            <button type="button" class="yt-channel-tab ${idleTabClass}" data-ch-tab="shorts">Shorts (${shortVideos.length})</button>
            <button type="button" class="yt-channel-tab ${idleTabClass}" data-ch-tab="live">Live (${liveVideos.length})</button>
            <button type="button" class="yt-channel-tab ${idleTabClass}" data-ch-tab="posts">Posts (${userPosts.length})</button>
            <button type="button" class="yt-channel-tab ${idleTabClass}" data-ch-tab="courses"><i class="fa-solid fa-lock mr-1 text-[10px] text-cyan-300"></i>Courses</button>
        </div>
        <div id="${escapeAttr(containerId)}_tabPanel" class="p-4"></div>
    `;

    const renderTabPanel = (tabName) => {
        const panel = document.getElementById(`${containerId}_tabPanel`);
        if (!panel) return;

        if (tabName === 'courses') {
            renderCoursesTabPanel(panel, cleanEmail, isOwnProfile);
            return;
        }

        if (tabName === 'videos' || tabName === 'live') {
            const list = tabName === 'live' ? liveVideos : longVideos;
            if (list.length === 0) {
                panel.innerHTML = `<p class="text-gray-500 text-xs text-center py-8">${tabName === 'live' ? 'No live streams yet.' : 'No videos uploaded yet.'}</p>`;
                return;
            }
            panel.innerHTML = list.map(v => {
                const vidId = getVideoUniqueId(v);
                return `
                    <div class="yt-video-row flex gap-3 p-2.5 rounded-xl hover:bg-white/5 cursor-pointer" onclick="openPinnedLongVideoPlayer('${escapeAttr(vidId)}')">
                        <img src="${escapeAttr(getVideoThumbUrl(v))}" class="w-36 sm:w-44 aspect-video rounded-lg object-cover bg-black shrink-0 border border-white/10">
                        <div class="min-w-0 flex-1">
                            <h4 class="text-white font-bold text-xs sm:text-sm line-clamp-2">${getVideoDisplayTitle(v)}</h4>
                            <p class="text-gray-400 text-[11px] mt-1">${formatNumber(v.views || 0)} views • ${formatNumber(v.likes || 0)} likes</p>
                            ${isOwnProfile ? `
                                <div class="flex items-center space-x-2 mt-2">
                                    <button type="button" onclick="event.stopPropagation(); openEditVideoModal('${escapeAttr(vidId)}')" class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold cursor-pointer">
                                        <i class="fa-solid fa-pen mr-1"></i> Edit
                                    </button>
                                    <button type="button" onclick="event.stopPropagation(); deleteChannelVideo('${escapeAttr(vidId)}')" class="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-[10px] font-bold cursor-pointer">
                                        <i class="fa-solid fa-trash mr-1"></i> Delete
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        } else if (tabName === 'shorts') {
            if (shortVideos.length === 0) {
                panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">No shorts uploaded yet.</p>';
                return;
            }
            panel.innerHTML = `
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    ${shortVideos.map(v => {
                        const vidId = getVideoUniqueId(v);
                        return `
                            <div onclick="openShortInFullscreenFeed('${escapeAttr(vidId)}')" class="relative aspect-[9/16] rounded-xl overflow-hidden bg-black border border-white/10 cursor-pointer group">
                                <img src="${escapeAttr(getVideoThumbUrl(v))}" class="w-full h-full object-cover group-hover:scale-105 transition">
                                <div class="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 to-transparent">
                                    <p class="text-white text-[11px] font-bold line-clamp-2">${getVideoDisplayTitle(v)}</p>
                                    <p class="text-gray-300 text-[10px]">${formatNumber(v.views || 0)} views</p>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        } else if (tabName === 'posts') {
            if (userPosts.length === 0) {
                panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">No community posts yet.</p>';
                return;
            }
            panel.innerHTML = `<div class="space-y-3">` + userPosts.map(p => `
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-2.5">
                    <div class="flex items-center space-x-2.5">
                        <img src="${escapeAttr(safeUrl(p.authorAvatar, 'https://picsum.photos/seed/user/60/60'))}" class="w-8 h-8 rounded-full object-cover">
                        <div>
                            <p class="text-white text-xs font-bold">${sanitizeHTML(p.authorName || 'Creator')}</p>
                            <p class="text-gray-400 text-[10px]">${sanitizeHTML(p.authorHandle || '')}</p>
                        </div>
                    </div>
                    <p class="text-gray-200 text-xs sm:text-sm whitespace-pre-wrap">${formatTextWithLinks(p.content || '')}</p>
                    ${p.imageUrl ? `<img src="${escapeAttr(safeUrl(p.imageUrl, ''))}" class="w-full max-h-96 object-cover rounded-xl border border-white/10">` : ''}
                </div>
            `).join('') + `</div>`;
        }
    };

    container.querySelectorAll('.yt-channel-tab').forEach(tabBtn => {
        tabBtn.onclick = () => {
            container.querySelectorAll('.yt-channel-tab').forEach(b => {
                b.className = `yt-channel-tab ${idleTabClass}`;
            });
            tabBtn.className = `yt-channel-tab ${activeTabClass}`;
            renderTabPanel(tabBtn.getAttribute('data-ch-tab'));
        };
    });

    renderTabPanel('videos');
}

function loadUserProfile() {
    const profilePage = document.getElementById('page-profile');
    if (!profilePage) return;

    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) {
        profilePage.innerHTML = `
            <div class="flex flex-col items-center justify-center py-20 px-4 text-center space-y-4">
                <i class="fa-solid fa-circle-user text-5xl text-gray-500"></i>
                <h3 class="text-white font-bold text-lg">Sign in to view your Channel</h3>
                <p class="text-gray-400 text-xs max-w-xs">Upload videos, manage your brand channels, chat in Messenger, and track monetization.</p>
                <button type="button" data-profile-action="login" class="px-6 py-2.5 rounded-full bg-white text-dark-950 font-bold text-xs shadow-lg cursor-pointer">
                    <i class="fa-brands fa-google text-red-500 mr-1.5"></i> Sign in with Google
                </button>
            </div>
        `;
        return;
    }

    const cleanEmail = _zynqraNormEmail(activeUser.email);
    const displayName = (typeof activeChannelContext !== 'undefined' && activeChannelContext?.name) || activeUser.name;
    const displayAvatar = safeUrl((typeof activeChannelContext !== 'undefined' && activeChannelContext?.avatar) || activeUser.avatar, 'https://picsum.photos/seed/user/120/120');
    const displayBanner = safeUrl(activeUser.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop');
    const followersCount = Number(localStorage.getItem(`zynqra_followers_${cleanEmail}`) ?? activeUser.followersCount ?? activeUser.subs ?? 0);
    const followingCount = Number(localStorage.getItem(`zynqra_following_${cleanEmail}`) ?? activeUser.followingCount ?? 0);
    const totalViews = Number(activeUser.totalViews || 0);
    const isPrem = _zynqraIsPremiumActive(activeUser);

    profilePage.innerHTML = `
        <div class="w-full pb-24">
            <div class="relative w-full h-36 sm:h-48 bg-dark-800 overflow-hidden">
                <img src="${escapeAttr(displayBanner)}" class="w-full h-full object-cover">
                <button type="button" data-profile-action="edit-profile" class="relative z-10 absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-black/80 hover:bg-black text-white text-xs font-bold border border-white/20 cursor-pointer">
                    <i class="fa-solid fa-camera mr-1 text-cyan-300"></i> Edit Cover
                </button>
            </div>
            <div class="px-4 pt-3 pb-4 flex flex-col gap-3 border-b border-white/10 bg-[#0f0f0f]">
                <div class="flex items-start space-x-3.5">
                    <button type="button" data-profile-action="edit-profile" class="relative z-10 -mt-8 sm:-mt-10 shrink-0 cursor-pointer group">
                        <img src="${escapeAttr(displayAvatar)}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-emerald-400 bg-dark-900 shadow-xl">
                        <span class="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-cyan-400 text-black flex items-center justify-center text-[10px] shadow">
                            <i class="fa-solid fa-camera"></i>
                        </span>
                    </button>
                    <div class="min-w-0 flex-1">
                        <h2 class="text-white font-extrabold text-lg sm:text-xl flex items-center gap-1.5 flex-wrap">
                            <span class="truncate">${sanitizeHTML(displayName)}</span>
                            ${activeUser.verified ? '<i class="fa-solid fa-circle-check text-cyan-400 text-sm"></i>' : ''}
                            ${isPrem ? '<span class="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px]">PRO</span>' : ''}
                        </h2>
                        <p class="text-gray-400 text-xs truncate">${sanitizeHTML((typeof activeChannelContext !== 'undefined' && activeChannelContext?.handle) || '@' + cleanEmail.split('@')[0])}</p>
                        <p class="text-gray-300 text-xs mt-1">${sanitizeHTML(activeUser.bio || 'Welcome to my Zynqra channel!')}</p>
                        <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                            <span class="text-white font-bold" data-followers-email="${escapeAttr(cleanEmail)}">${formatNumber(followersCount)} Followers</span>
                            <span class="text-gray-300 font-bold" data-following-email="${escapeAttr(cleanEmail)}">${formatNumber(followingCount)} Following</span>
                            <span class="text-cyan-300 font-bold">${formatNumber(totalViews)} Total Views</span>
                        </div>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <button type="button" data-profile-action="edit-profile" class="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/20 text-white font-bold text-[11px] cursor-pointer truncate">
                        <i class="fa-solid fa-pen mr-1"></i>Edit Profile
                    </button>
                    <button type="button" data-profile-action="create-course" class="px-2.5 py-2 rounded-xl bg-cyan-400 text-black font-extrabold text-[11px] cursor-pointer truncate">
                        <i class="fa-solid fa-graduation-cap mr-1"></i>Course
                    </button>
                    <button type="button" data-profile-action="messenger" class="px-2.5 py-2 rounded-xl bg-emerald-400 text-black font-extrabold text-[11px] cursor-pointer truncate">
                        <i class="fa-solid fa-comment-dots mr-1"></i>Messenger
                    </button>
                    <button type="button" data-profile-action="notifications" class="px-2.5 py-2 rounded-xl bg-amber-400/20 border border-amber-400/40 text-amber-300 font-bold text-[11px] cursor-pointer truncate">
                        <i class="fa-solid fa-bell mr-1"></i>Notifications
                    </button>
                    <button type="button" data-profile-action="analytics" class="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-[11px] cursor-pointer truncate">
                        Analytics
                    </button>
                    <button type="button" data-profile-action="monetization" class="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-[11px] cursor-pointer truncate">
                        Monetization
                    </button>
                </div>
            </div>
            <div id="ownProfileTabsContainer"></div>
        </div>
    `;

    renderAdminRestrictionBanner(profilePage, activeUser);
    renderTabbedChannelContent('ownProfileTabsContainer', cleanEmail, true);

    const dbInst = _zynqraGetProfileDb();
    if (dbInst) {
        verifyAndSyncAuthenticFollowers(cleanEmail);
        dbInst.collection('users').doc(cleanEmail).get().then(doc => {
            if (!doc.exists) return;
            const latest = doc.data() || {};
            currentUser = { ...activeUser, ...latest, email: cleanEmail };
            window.currentUser = currentUser;
            if (typeof window.syncProfileAvatarEverywhere === 'function') {
                window.syncProfileAvatarEverywhere(currentUser.avatar, currentUser.name);
            }
        }).catch(() => {});
    }
}

async function _zynqraGetRequestStatus(fromEmail, toEmail) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst || !fromEmail || !toEmail) return 'none';
    try {
        const [fwd, rev] = await Promise.all([
            dbInst.collection('messageRequests').doc(`${fromEmail}_${toEmail}`).get().catch(() => null),
            dbInst.collection('messageRequests').doc(`${toEmail}_${fromEmail}`).get().catch(() => null)
        ]);
        if ((fwd && fwd.exists && fwd.data()?.status === 'accepted') || (rev && rev.exists && rev.data()?.status === 'accepted')) {
            return 'accepted';
        }
        if (fwd && fwd.exists && fwd.data()?.status === 'pending') {
            return 'pending';
        }
    } catch (e) {}
    return 'none';
}

async function openExternalProfileByEmail(targetEmail) {
    const cleanEmail = _zynqraNormEmail(targetEmail);
    const dbInst = _zynqraGetProfileDb();
    if (!cleanEmail) return;

    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (activeUser && _zynqraNormEmail(activeUser.email) === cleanEmail) {
        _zynqraNavigateSection('profile');
        return;
    }

    _zynqraNavigateSection('external-profile');
    const page = document.getElementById('page-external-profile');
    if (!page) return;

    page.innerHTML = '<div class="py-16 text-center text-gray-400 text-xs">Loading channel...</div>';

    try {
        const doc = dbInst ? await dbInst.collection('users').doc(cleanEmail).get() : { exists: false };
        const userData = doc.exists ? doc.data() : { name: cleanEmail.split('@')[0], email: cleanEmail };
        const isFollowing = await checkIfFollowing(cleanEmail);
        const reqStatus = activeUser ? await _zynqraGetRequestStatus(_zynqraNormEmail(activeUser.email), cleanEmail) : 'none';
        const followersCount = Number(userData.followersCount ?? userData.subs ?? localStorage.getItem(`zynqra_followers_${cleanEmail}`) ?? 0);
        const followingCount = Number(userData.followingCount || 0);
        const totalViews = Number(userData.totalViews || 0);
        const safeAvatar = safeUrl(userData.avatar, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe');
        const safeName = sanitizeHTML(userData.name || cleanEmail.split('@')[0]);

        const msgActionHtml = reqStatus === 'accepted'
            ? `<button type="button" data-open-chat-email="${escapeAttr(cleanEmail)}" data-chat-name="${escapeAttr(userData.name || '')}" data-chat-avatar="${escapeAttr(safeAvatar)}" class="px-4 py-2 rounded-full bg-emerald-400 text-black font-extrabold text-xs cursor-pointer">
                   <i class="fa-solid fa-comment-dots mr-1"></i> Messenger
               </button>`
            : `<button type="button" id="extReqBtn" onclick="sendMessageRequestFromProfile('${escapeAttr(cleanEmail)}', this)" class="px-4 py-2 rounded-full ${reqStatus === 'pending' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40' : 'bg-cyan-400 text-black'} font-bold text-xs cursor-pointer">
                   <i class="fa-solid fa-paper-plane mr-1"></i> ${reqStatus === 'pending' ? 'Requested' : 'Request'}
               </button>`;

        page.innerHTML = `
            <div class="w-full pb-24">
                <div class="relative w-full h-36 sm:h-48 bg-dark-800 overflow-hidden">
                    <img src="${escapeAttr(safeUrl(userData.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop'))}" class="w-full h-full object-cover">
                    <button type="button" data-profile-action="home" class="absolute top-3 left-3 bg-black/70 text-white text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer">
                        <i class="fa-solid fa-arrow-left mr-1"></i> Back
                    </button>
                </div>
                <div class="px-4 pt-3 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 bg-[#0f0f0f]">
                    <div class="flex items-center space-x-3.5">
                        <img src="${escapeAttr(safeAvatar)}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/20 -mt-8 sm:-mt-10 bg-dark-900 shadow-xl">
                        <div>
                            <h2 class="text-white font-extrabold text-lg">${safeName}</h2>
                            <p class="text-gray-400 text-xs">@${sanitizeHTML(cleanEmail.split('@')[0])}</p>
                            <p class="text-gray-300 text-xs mt-1 max-w-md">${sanitizeHTML(userData.bio || '')}</p>
                            <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                                <span class="text-white font-bold" data-followers-email="${escapeAttr(cleanEmail)}">${formatNumber(followersCount)} Followers</span>
                                <span class="text-gray-300 font-bold">${formatNumber(followingCount)} Following</span>
                                <span class="text-cyan-300 font-bold">${formatNumber(totalViews)} Total Views</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" id="extFollowBtn" onclick="toggleFollowUser('${escapeAttr(cleanEmail)}', this)" class="px-5 py-2 rounded-full ${isFollowing ? 'bg-white/15 text-white' : 'bg-white text-dark-950'} font-bold text-xs cursor-pointer transition">
                            ${isFollowing ? 'Following' : 'Follow'}
                        </button>
                        ${msgActionHtml}
                    </div>
                </div>
                <div id="externalProfileTabsContainer"></div>
            </div>
        `;
        renderTabbedChannelContent('externalProfileTabsContainer', cleanEmail, false);
    } catch (err) {
        page.innerHTML = '<div class="py-16 text-center text-red-400 text-xs">Failed to load channel.</div>';
    }
}
window.openExternalProfileByEmail = openExternalProfileByEmail;

window.sendMessageRequestFromProfile = async function (targetEmail, btnEl) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    if (!dbInst) return;
    const fromEmail = _zynqraNormEmail(activeUser.email);
    const toEmail = _zynqraNormEmail(targetEmail);
    if (!toEmail || fromEmail === toEmail) return;
    try {
        const docId = `${fromEmail}_${toEmail}`;
        const existing = await dbInst.collection('messageRequests').doc(docId).get().catch(() => null);
        if (existing && existing.exists && existing.data()?.status === 'accepted') {
            _zynqraOpenApprovedMessenger(toEmail, toEmail.split('@')[0], '');
            return;
        }
        await dbInst.collection('messageRequests').doc(docId).set({
            fromEmail,
            toEmail,
            fromName: activeUser.name || fromEmail.split('@')[0],
            status: 'pending',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (btnEl) {
            btnEl.innerHTML = '<i class="fa-solid fa-paper-plane mr-1"></i> Requested';
            btnEl.className = 'px-4 py-2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold text-xs cursor-pointer';
        }
        if (typeof showToast === 'function') showToast('Request sent! Wait for confirmation in Messenger settings.', 'success');
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not send request.', 'error');
    }
};

async function checkIfFollowing(targetEmail) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !targetEmail || !dbInst) return false;
    try {
        const doc = await dbInst.collection('users').doc(targetEmail).collection('followers').doc(_zynqraNormEmail(activeUser.email)).get();
        return doc.exists;
    } catch (e) {
        return false;
    }
}

window.toggleFollowUser = async function (targetEmail, btnEl) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        showToast('Please sign in to follow creators!', 'error');
        return;
    }
    if (!dbInst) return;
    const myEmail = _zynqraNormEmail(activeUser.email);
    const cleanTarget = _zynqraNormEmail(targetEmail);
    if (myEmail === cleanTarget) return;

    const followerRef = dbInst.collection('users').doc(cleanTarget).collection('followers').doc(myEmail);
    const targetUserRef = dbInst.collection('users').doc(cleanTarget);

    try {
        const doc = await followerRef.get();
        const prevCount = Number(localStorage.getItem(`zynqra_followers_${cleanTarget}`) || 0);
        if (doc.exists) {
            await followerRef.delete();
            await targetUserRef.set({
                followersCount: firebase.firestore.FieldValue.increment(-1),
                subs: firebase.firestore.FieldValue.increment(-1)
            }, { merge: true });
            const nextCount = Math.max(0, prevCount - 1);
            _zynqraEmitFollowerEvent(cleanTarget, nextCount);
            if (btnEl) {
                btnEl.textContent = 'Follow';
                btnEl.className = 'px-5 py-2 rounded-full bg-white text-dark-950 font-bold text-xs cursor-pointer transition';
            }
            showToast('Unfollowed channel.');
        } else {
            await followerRef.set({
                email: myEmail,
                name: activeUser.name,
                avatar: safeUrl(activeUser.avatar, ''),
                followedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            await targetUserRef.set({
                followersCount: firebase.firestore.FieldValue.increment(1),
                subs: firebase.firestore.FieldValue.increment(1)
            }, { merge: true });
            const nextCount = prevCount + 1;
            _zynqraEmitFollowerEvent(cleanTarget, nextCount);
            if (btnEl) {
                btnEl.textContent = 'Following';
                btnEl.className = 'px-5 py-2 rounded-full bg-white/15 text-white font-bold text-xs cursor-pointer transition';
            }
            showToast('Following channel!');
        }
    } catch (e) {
        showToast('Action failed. Please try again.', 'error');
    }
};

window.deleteChannelVideo = async function (videoId) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst || !isSafeFirestoreId(videoId)) return;
    if (!confirm('Are you sure you want to delete this video?')) return;
    try {
        await dbInst.collection('videos').doc(videoId).delete();
        showToast('Video deleted!');
        loadUserProfile();
    } catch (e) {
        showToast('Delete failed: ' + sanitizeHTML(e.message), 'error');
    }
};

window.openEditVideoModal = function (videoId) {
    const dbInst = _zynqraGetProfileDb();
    const videosList = Array.isArray(globalAllVideos) ? globalAllVideos : [];
    const video = videosList.find(v => getVideoUniqueId(v) === String(videoId));
    if (!video || !dbInst) return;
    editingVideoId = videoId;
    const newTitle = prompt('Edit video title:', video.title || '');
    if (newTitle === null) return;
    const cleanTitle = sanitizeHTML(newTitle.trim());
    if (!cleanTitle) return;
    if (typeof containsNSFWText === 'function' && containsNSFWText(cleanTitle)) {
        showToast('Restricted words not allowed in title!', 'error');
        return;
    }
    dbInst.collection('videos').doc(videoId).update({ title: cleanTitle }).then(() => {
        showToast('Video title updated!');
        loadUserProfile();
    }).catch(() => showToast('Update failed.', 'error'));
};

function updateHeaderFollowerRequestsBadge() {}

function _zynqraHandleProfileDelegate(e) {
    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    const closeBtn = target.closest('[data-close-modal]');
    if (closeBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        document.getElementById(closeBtn.getAttribute('data-close-modal'))?.classList.add('hidden');
        return;
    }

    const remBtn = target.closest('[data-remove-lesson]');
    if (remBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        removeLessonFromDraft(Number(remBtn.getAttribute('data-remove-lesson')));
        return;
    }

    const approveBtn = target.closest('[data-approve-enroll]');
    if (approveBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        approveCourseBuyer(approveBtn.getAttribute('data-approve-enroll'), approveBtn.getAttribute('data-approve-course') || '');
        return;
    }

    const acceptReqBtn = target.closest('[data-accept-msg-req]');
    if (acceptReqBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        acceptMessageRequest(acceptReqBtn.getAttribute('data-accept-msg-req'), acceptReqBtn.getAttribute('data-req-from') || '');
        return;
    }

    const openChatBtn = target.closest('[data-open-chat-email]');
    if (openChatBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const email = _zynqraNormEmail(openChatBtn.getAttribute('data-open-chat-email'));
        const chatName = openChatBtn.getAttribute('data-chat-name') || email.split('@')[0];
        const chatAvatar = openChatBtn.getAttribute('data-chat-avatar') || '';
        const activeUser = _zynqraResolveEffectiveProfileUser();
        const myEmail = _zynqraNormEmail(activeUser?.email);
        _zynqraGetRequestStatus(myEmail, email).then(status => {
            if (status === 'accepted' || myEmail === email) {
                document.getElementById('zynqraMsgRequestsModal')?.classList.add('hidden');
                _zynqraOpenApprovedMessenger(email, chatName, chatAvatar);
            } else if (typeof showToast === 'function') {
                showToast('Confirm request in Messenger settings first.', 'error');
            }
        });
        return;
    }

    const custBtn = target.closest('[data-customize-course]');
    if (custBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openCourseCustomizeModal(custBtn.getAttribute('data-customize-course'));
        return;
    }

    const copyBtn = target.closest('[data-copy-invite]');
    if (copyBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const link = copyBtn.getAttribute('data-copy-invite') || '';
        navigator.clipboard?.writeText(link).then(() => {
            if (typeof showToast === 'function') showToast('Invite link copied!', 'success');
        });
        return;
    }

    const joinBtn = target.closest('[data-join-course]');
    if (joinBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        requestJoinPrivateCourse(joinBtn.getAttribute('data-join-course'));
        return;
    }

    const openCourseBtn = target.closest('[data-open-course-viewer]');
    if (openCourseBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const cid = openCourseBtn.getAttribute('data-open-course-viewer');
        const dbInst = _zynqraGetProfileDb();
        if (dbInst && cid) {
            dbInst.collection('courses').doc(cid).get().then(d => {
                if (d.exists) openCourseViewerModal(d.data());
            });
        }
        return;
    }

    const actionEl = target.closest('[data-profile-action]');
    if (!actionEl) return;

    const action = actionEl.getAttribute('data-profile-action');
    e.preventDefault();
    e.stopImmediatePropagation();

    switch (action) {
        case 'login':
            triggerGoogleLogin();
            break;
        case 'edit-profile':
            openEditChannelModal();
            break;
        case 'save-edit':
            saveEditedChannelProfile();
            break;
        case 'create-course':
            openCreatePrivateCourseModal();
            break;
        case 'add-lesson':
            addLessonToCourseDraft();
            break;
        case 'copy-course-link':
            copyCourseInviteLinkFromModal();
            break;
        case 'share-course-messenger':
            shareCourseLinkToMessenger();
            break;
        case 'save-course':
            saveCourseCustomization();
            break;
        case 'messenger':
            _zynqraNavigateSection('messenger');
            break;
        case 'notifications':
            openCourseRequestsNotificationsModal();
            break;
        case 'analytics':
            _zynqraNavigateSection('analytics');
            break;
        case 'monetization':
            _zynqraNavigateSection('monetization');
            break;
        case 'home':
            _zynqraNavigateSection('home');
            break;
    }
}

if (!window.__zynqraProfileDelegateBound) {
    window.__zynqraProfileDelegateBound = true;
    document.addEventListener('click', _zynqraHandleProfileDelegate, true);
}
