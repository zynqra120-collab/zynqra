// =========================================================================
// 05-studio-upload.js - Creator Studio, Cloudinary + Firebase, NSFW & Live
// =========================================================================
const NSFW_BLOCKED_TERMS = [
    'porn', 'xxx', 'sex', 'nude', 'naked', 'nsfw', '18+', 'adult', 'erotic',
    'hentai', 'bdsm', 'fetish', 'onlyfans', 'camgirl', 'webcam', 'escort',
    'prostitute', 'whore', 'slut', 'bitch', 'fuck', 'fucked', 'fucking',
    'cock', 'dick', 'pussy', 'boobs', 'tits', 'asshole', 'anal', 'oral',
    'blowjob', 'handjob', 'masturbate', 'masturbation', 'orgasm', 'cumshot',
    'rape', 'incest', 'gore', 'kill', 'suicide', 'self-harm', 'drug', 'cocaine',
    'heroin', 'meth', 'পর্ন', 'সেক্স', 'নগ্ন', 'অশ্লীল', 'চোদা', 'চুদা', 'বাল', 'খানকি', 'মাগি', 'আত্মহত্যা'
];

function _zynqraGetAuthUser() {
    if (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) {
        return firebase.auth().currentUser;
    }
    return window.currentUser || (typeof currentUser !== 'undefined' ? currentUser : null);
}

function _zynqraGetDb() {
    if (typeof db !== 'undefined' && db) return db;
    return window.db || null;
}

function _zynqraSanitize(str) {
    if (typeof sanitizeHTML === 'function') return sanitizeHTML(str);
    return String(str || '').replace(/[&<>"']/g, (m) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[m]));
}

function _zynqraIsSafeMediaUrl(u) {
    if (typeof window.isSafeMediaUrl === 'function') return window.isSafeMediaUrl(u);
    try {
        const parsed = new URL(String(u || '').trim());
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (_) {
        return false;
    }
}

function _zynqraSafeUrl(u, fallback = '') {
    if (typeof safeUrl === 'function') return safeUrl(u, fallback);
    if (_zynqraIsSafeMediaUrl(u)) return String(u).trim();
    return fallback;
}

function _zynqraGetPublisher(user) {
    if (typeof getActivePublisherIdentity === 'function' && user) {
        return getActivePublisherIdentity(user);
    }
    const email = String(user?.email || '').toLowerCase().trim();
    const name = user?.displayName || (email ? email.split('@')[0] : 'Creator');
    return {
        email,
        name,
        handle: '@' + name.toLowerCase().replace(/[^a-z0-9_]/g, '') || '@creator',
        avatar: user?.photoURL || 'https://picsum.photos/seed/user/100/100',
        channelId: user?.uid || email || 'channel_default'
    };
}

// [CLOUDINARY START] ------------------------------------------------------
const ZYNQRA_ACTIVE_CLOUDINARY = {
    cloudName: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.cloudName) || "hv2n1zrw",
    uploadPreset: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.uploadPreset) || "Zynqra_unsigned",
    folder: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.folder) || "zynqra/media"
};

async function uploadToCloudinaryDirect(file, folder = 'media', onProgress = null) {
    if (!file) throw new Error('No file selected');
    const mime = String(file.type || '').toLowerCase();
    const isMedia = mime.startsWith('video/') || mime.startsWith('image/') || mime.startsWith('audio/');
    const resourceType = (mime.startsWith('video/') || mime.startsWith('audio/')) ? 'video' : 'image';
    if (!isMedia) throw new Error('Unsupported media type');

    const endpoint = `https://api.cloudinary.com/v1_1/${ZYNQRA_ACTIVE_CLOUDINARY.cloudName}/${resourceType}/upload`;

    const tryUpload = (presetName) => new Promise((resolve, reject) => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', presetName);
        formData.append('folder', `zynqra/${folder}`);

        const xhr = new XMLHttpRequest();
        xhr.timeout = 180000;
        xhr.open('POST', endpoint, true);

        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && typeof onProgress === 'function') {
                onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)));
            }
        };

        xhr.onload = () => {
            try {
                const res = JSON.parse(xhr.responseText || '{}');
                if (xhr.status >= 200 && xhr.status < 300 && res.secure_url) {
                    if (typeof onProgress === 'function') onProgress(100);
                    resolve(res.secure_url);
                } else {
                    reject(new Error((res.error && res.error.message) || `Cloudinary error (${xhr.status})`));
                }
            } catch (_) {
                reject(new Error('Invalid Cloudinary response'));
            }
        };

        xhr.onerror = () => reject(new Error('Network error during Cloudinary upload'));
        xhr.ontimeout = () => reject(new Error('Cloudinary upload timed out'));
        xhr.send(formData);
    });

    try {
        return await tryUpload(ZYNQRA_ACTIVE_CLOUDINARY.uploadPreset);
    } catch (err) {
        const fallbackPreset = ZYNQRA_ACTIVE_CLOUDINARY.uploadPreset === 'Zynqra_unsigned'
            ? 'zynqra_unsigned'
            : 'Zynqra_unsigned';
        if (ZYNQRA_ACTIVE_CLOUDINARY.uploadPreset !== fallbackPreset) {
            return await tryUpload(fallbackPreset);
        }
        throw err;
    }
}
// [CLOUDINARY END] --------------------------------------------------------

let _zynqraActiveStudioAudio = null;
let _zynqraCurrentStudioMode = 'video';
let _zynqraStudioMuted = false;
let _zynqraSelectedVideoFile = null;
let _zynqraSelectedPostImageFile = null;

window.ZYNQRA_RECENT_UPLOADS = window.ZYNQRA_RECENT_UPLOADS || { posts: [], videos: [], shorts: [] };

function stopAllStudioAudioPreviews() {
    try {
        if (_zynqraActiveStudioAudio) {
            _zynqraActiveStudioAudio.pause();
            _zynqraActiveStudioAudio.currentTime = 0;
            _zynqraActiveStudioAudio.src = '';
            _zynqraActiveStudioAudio = null;
        }
    } catch (_) {}

    document.querySelectorAll('#page-upload audio, audio[data-zynqra-studio-preview="1"]').forEach((el) => {
        try {
            el.pause();
            el.muted = true;
            el.currentTime = 0;
            el.removeAttribute('src');
            el.load();
        } catch (_) {}
    });

    document.querySelectorAll('#page-upload video').forEach((vid) => {
        if (vid.id === 'agoraLocalPreviewVideo') return;
        try {
            vid.pause();
            vid.muted = true;
            vid.currentTime = 0;
        } catch (_) {}
    });
}
window.stopAllStudioAudioPreviews = stopAllStudioAudioPreviews;

function _zynqraEnsureSoundInputExists() {
    let soundInput = document.getElementById('soundFileInput') || document.getElementById('audioFileInput');
    if (!soundInput) {
        soundInput = document.createElement('input');
        soundInput.type = 'file';
        soundInput.id = 'soundFileInput';
        soundInput.accept = 'audio/*';
        soundInput.className = 'hidden';
        const uploadPage = document.getElementById('page-upload') || document.body;
        uploadPage.appendChild(soundInput);
    }
    return soundInput;
}

function _zynqraEnsureCoverInputExists() {
    let thumbInput = document.getElementById('thumbnailFileInput');
    if (!thumbInput) {
        thumbInput = document.createElement('input');
        thumbInput.type = 'file';
        thumbInput.id = 'thumbnailFileInput';
        thumbInput.accept = 'image/*';
        thumbInput.className = 'hidden';
        const uploadPage = document.getElementById('page-upload') || document.body;
        uploadPage.appendChild(thumbInput);
    }
    return thumbInput;
}

function _zynqraHideCategoryUI() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    const catSelect = document.getElementById('videoCategoryInput');
    if (catSelect) {
        catSelect.value = 'general';
        const row = catSelect.closest('div, label, section');
        if (row && row !== uploadPage) row.classList.add('hidden');
    }
    uploadPage.querySelectorAll('button, div, label').forEach((el) => {
        const t = (el.textContent || '').trim().toLowerCase();
        if (t === 'category' || t.startsWith('category\n')) {
            if (el.children.length <= 2) el.classList.add('hidden');
        }
    });
}

function containsNSFWText(text) {
    if (!text) return false;
    const normalized = String(text).toLowerCase().replace(/[\s._\-*#@!0-9]+/g, ' ');
    const compact = String(text).toLowerCase().replace(/[^a-z\u0980-\u09ff]+/g, '');
    return NSFW_BLOCKED_TERMS.some(term => {
        const cleanTerm = term.toLowerCase();
        const wordRegex = new RegExp(`(^|\\b|[^a-z\\u0980-\u09ff])${cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\b|[^a-z\\u0980-\u09ff]|$)`, 'i');
        return wordRegex.test(normalized) || (cleanTerm.length >= 4 && compact.includes(cleanTerm));
    });
}

function scanImageElementForNSFW(imgOrCanvasEl) {
    try {
        const canvas = document.createElement('canvas');
        const size = 64;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(imgOrCanvasEl, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        let skinPixels = 0;
        const totalPixels = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            if (r > 95 && g > 40 && b > 20 && (Math.max(r, g, b) - Math.min(r, g, b)) > 15 && Math.abs(r - g) > 15 && r > g && r > b) {
                skinPixels++;
            }
        }
        return (skinPixels / totalPixels) > 0.68;
    } catch (_) {
        return false;
    }
}

function scanVideoFileForNSFW(file) {
    return new Promise((resolve) => {
        let settled = false;
        const done = (val) => {
            if (settled) return;
            settled = true;
            clearTimeout(safetyTimer);
            resolve(val);
        };
        const safetyTimer = setTimeout(() => done(false), 4000);
        try {
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            const url = URL.createObjectURL(file);
            video.src = url;
            let flagged = false;
            const sampleTimes = [0.5, 2.0];
            let idx = 0;
            const cleanup = () => {
                try { URL.revokeObjectURL(url); } catch (_) {}
                try { video.remove(); } catch (_) {}
            };
            video.onloadedmetadata = () => {
                const dur = isFinite(video.duration) && video.duration > 1 ? video.duration : 2;
                const seekNext = () => {
                    if (idx >= sampleTimes.length) { cleanup(); done(flagged); return; }
                    idx++;
                    video.currentTime = Math.min(sampleTimes[idx - 1], Math.max(0.1, dur * 0.3 * idx));
                };
                video.onseeked = () => {
                    if (scanImageElementForNSFW(video)) { flagged = true; cleanup(); done(true); return; }
                    seekNext();
                };
                seekNext();
            };
            video.onerror = () => { cleanup(); done(false); };
        } catch (_) { done(false); }
    });
}

async function _zynqraRecordAutoHiddenContent(collectionName, docId, reason, extra = {}) {
    const activeAuthUser = _zynqraGetAuthUser();
    const publisher = _zynqraGetPublisher(activeAuthUser);
    const database = _zynqraGetDb();
    const modPayload = {
        collectionName,
        docId: docId || ('pending_' + Date.now()),
        reason,
        isHidden: true,
        moderationStatus: 'flagged_auto_hidden',
        hiddenBy: 'system_nsfw',
        ownerEmail: publisher.email,
        ownerName: publisher.name,
        ...extra
    };
    try {
        if (docId && database) {
            await database.collection(collectionName).doc(docId).set({
                isHidden: true,
                moderationStatus: 'flagged_auto_hidden',
                moderationReason: reason,
                hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        }
        if (database) {
            await database.collection('moderationQueue').add({ ...modPayload, reviewed: false, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
            await database.collection('adminNotifications').add({
                type: 'nsfw_alert',
                title: 'NSFW / Report Auto-Hidden Content',
                message: `${publisher.name} (${publisher.email}) - ${reason}`,
                collectionName,
                docId: modPayload.docId,
                read: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
    } catch (_) {}
}

function _zynqraRefreshFeedsAfterPublish(type, payload = {}) {
    try {
        const cacheItem = { ...payload, createdAt: new Date() };
        if (type === 'post') {
            window.ZYNQRA_RECENT_UPLOADS.posts.unshift(cacheItem);
            window.ZYNQRA_RECENT_UPLOADS.posts = window.ZYNQRA_RECENT_UPLOADS.posts.slice(0, 20);
        } else if (type === 'short') {
            window.ZYNQRA_RECENT_UPLOADS.shorts.unshift(cacheItem);
            window.ZYNQRA_RECENT_UPLOADS.shorts = window.ZYNQRA_RECENT_UPLOADS.shorts.slice(0, 20);
            window.ZYNQRA_RECENT_UPLOADS.videos.unshift(cacheItem);
            window.ZYNQRA_RECENT_UPLOADS.videos = window.ZYNQRA_RECENT_UPLOADS.videos.slice(0, 20);
        } else {
            window.ZYNQRA_RECENT_UPLOADS.videos.unshift(cacheItem);
            window.ZYNQRA_RECENT_UPLOADS.videos = window.ZYNQRA_RECENT_UPLOADS.videos.slice(0, 20);
        }

        window.dispatchEvent(new CustomEvent('zynqra:content-published', { detail: { type, ...payload } }));
        if (type === 'post') {
            window.dispatchEvent(new CustomEvent('zynqra:post-published', { detail: payload }));
            ['loadCommunityPosts', 'loadPosts', 'renderPostsFeed', 'renderFollowingFeed', 'loadFollowingFeed', 'loadProfilePosts', 'loadUserPosts', 'renderProfile', 'loadProfileData']
                .forEach((fn) => {
                    if (typeof window[fn] === 'function') {
                        try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
                    }
                });
        } else {
            ['loadVideos', 'renderHomeFeed', 'loadShorts', 'renderShortsFeed', 'loadProfileVideos', 'loadProfileShorts', 'renderProfile', 'loadProfileData']
                .forEach((fn) => {
                    if (typeof window[fn] === 'function') {
                        try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
                    }
                });
        }
    } catch (_) {}
}

function _zynqraFindTopActionButton() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return null;
    const btns = Array.from(uploadPage.querySelectorAll('button'));
    return btns.find(b => {
        const txt = (b.textContent || '').trim().toLowerCase();
        return txt.includes('next') || txt.includes('direct post') || txt.includes('publish post') || txt.includes('ডাইরেক্ট পোস্ট');
    });
}

function _zynqraSyncTopActionButton() {
    const btn = _zynqraFindTopActionButton();
    if (!btn) return;
    if (_zynqraCurrentStudioMode === 'post') {
        btn.textContent = 'Direct Post';
        btn.classList.remove('hidden');
        btn.disabled = false;
        btn.style.backgroundColor = '#1877f2';
        btn.style.color = '#ffffff';
    } else if (_zynqraCurrentStudioMode === 'live') {
        btn.classList.add('hidden');
    } else {
        btn.textContent = 'Next';
        btn.classList.remove('hidden');
        btn.disabled = false;
        btn.style.backgroundColor = '#1877f2';
        btn.style.color = '#ffffff';
    }
}

function _zynqraRemoveCourseTabIfPresent() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    uploadPage.querySelectorAll('[data-studio-mode="course"]').forEach(el => el.remove());
}

function _zynqraFindStudioModeBar() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return null;
    for (const el of uploadPage.querySelectorAll('div, nav')) {
        const btns = Array.from(el.children).filter(c => c.tagName === 'BUTTON');
        if (btns.length >= 4) {
            const labels = btns.map(b => (b.textContent || '').trim().toLowerCase());
            if (labels.some(l => l.includes('video')) && labels.some(l => l.includes('short')) && labels.some(l => l.includes('live')) && labels.some(l => l.includes('post'))) {
                return el;
            }
        }
    }
    return null;
}

function _zynqraSetSingleActiveModeButton(mode) {
    _zynqraRemoveCourseTabIfPresent();
    const allModeBtns = new Set(document.querySelectorAll('.studio-mode-btn, [data-studio-mode]'));
    const bar = _zynqraFindStudioModeBar();
    if (bar) bar.querySelectorAll('button').forEach(b => allModeBtns.add(b));

    allModeBtns.forEach(btn => {
        const txt = (btn.textContent || '').trim().toLowerCase();
        if (txt.includes('course') || btn.getAttribute('data-studio-mode') === 'course') { btn.remove(); return; }
        const btnMode = btn.getAttribute('data-studio-mode') || (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
        btn.setAttribute('data-studio-mode', btnMode);
        const isActive = btnMode === mode;
        btn.classList.toggle('active', isActive);
        btn.style.backgroundColor = isActive ? '#ffffff' : 'transparent';
        btn.style.color = isActive ? '#000000' : '#d1d5db';
    });
}

function _zynqraEnsureLiveThumbnailBar() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    const existing = document.getElementById('zynqraQuickLiveThumbBar');
    if (_zynqraCurrentStudioMode !== 'live') {
        if (existing) existing.remove();
        return;
    }
    const host = document.getElementById('studioDynamicModeArea') || uploadPage;
    const titleEl = document.getElementById('liveStreamTitleInput');
    if (!existing) {
        const wrap = document.createElement('div');
        wrap.id = 'zynqraQuickLiveThumbBar';
        wrap.className = 'my-2 p-3 rounded-xl bg-dark-900/90 border border-white/10 space-y-2';
        wrap.innerHTML = `
            <label class="flex items-center gap-2 text-xs text-gray-200 bg-dark-800 border border-white/10 px-3 py-2.5 rounded-lg cursor-pointer">
                <i class="fa-regular fa-image text-brand-cyan"></i>
                <span id="liveThumbnailFileLabel">Add Live Thumbnail</span>
                <input id="liveThumbnailFileInput" type="file" accept="image/*" class="hidden">
            </label>
            <img id="liveThumbnailPreviewImg" class="hidden w-full aspect-video object-cover rounded-lg border border-white/10" alt="">
        `;
        if (titleEl && titleEl.parentElement) titleEl.insertAdjacentElement('afterend', wrap);
        else host.appendChild(wrap);

        const fi = document.getElementById('liveThumbnailFileInput');
        if (fi) {
            fi.onchange = () => {
                const f = fi.files?.[0];
                if (!f) return;
                const lbl = document.getElementById('liveThumbnailFileLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('liveThumbnailPreviewImg');
                if (prev) { prev.src = URL.createObjectURL(f); prev.classList.remove('hidden'); }
            };
        }
    }
}

function _zynqraOpenGalleryForMode(mode) {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage || mode === 'live') return;
    if (mode === 'post') {
        const postInput = document.getElementById('communityPostImageInput') || uploadPage.querySelector('input[type="file"][accept*="image"]');
        if (postInput) { postInput.click(); return; }
    }
    const vidInput = document.getElementById('videoFileInput') || uploadPage.querySelector('input[type="file"][accept*="video"]');
    if (vidInput) vidInput.click();
}

function renderStudioModeUI(mode, opts = {}) {
    stopAllStudioAudioPreviews();
    const safeMode = mode === 'course' ? 'video' : mode;
    _zynqraCurrentStudioMode = safeMode;
    _zynqraSetSingleActiveModeButton(safeMode);
    _zynqraHideCategoryUI();

    const studioContainer = document.getElementById('studioDynamicModeArea');
    if (!studioContainer) return;

    const existingVideoForm = document.getElementById('uploadForm');
    if (existingVideoForm) {
        existingVideoForm.classList.toggle('hidden', safeMode !== 'video' && safeMode !== 'short');
    }

    if (safeMode === 'live') {
        studioContainer.innerHTML = `
            <div class="bg-dark-800/95 border border-brand-purple/40 rounded-2xl p-5 space-y-4 shadow-xl overflow-visible">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-white font-bold text-base flex items-center space-x-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
                        <span>Agora Live Broadcast Studio</span>
                    </h4>
                    <span id="liveBroadcastTimer" class="text-xs font-mono bg-dark-900 px-3 py-1 rounded-full text-brand-cyan border border-brand-cyan/30">00:00:00</span>
                </div>
                <input id="liveStreamTitleInput" type="text" placeholder="Enter your live stream title..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white">
                <div id="agoraCameraFrame" class="relative w-full max-w-2xl mx-auto aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
                    <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
                </div>
                <div id="agoraLivePlaceholder" class="text-center text-gray-400 text-xs py-2">Camera preview starts when you tap Start Live Stream.</div>
                <div class="flex flex-wrap gap-3">
                    <button id="startAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.startBroadcast()" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-pink-600 text-white font-bold text-xs cursor-pointer">Start Live Stream</button>
                    <button id="stopAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.stopBroadcast()" class="hidden px-5 py-2.5 rounded-xl bg-dark-700 text-white font-bold text-xs cursor-pointer">End Stream</button>
                </div>
                <div id="agoraLiveEngagementPanel" class="hidden grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-white/10">
                    <div class="bg-dark-900/90 border border-white/10 rounded-xl p-3.5 space-y-2">
                        <div class="flex items-center justify-between text-xs font-bold text-white"><span>Viewers</span><span id="liveViewerCountBadge">0</span></div>
                        <div id="liveViewersList" class="space-y-1.5 max-h-40 overflow-y-auto text-xs text-gray-300"></div>
                    </div>
                    <div class="lg:col-span-2 bg-dark-900/90 border border-white/10 rounded-xl p-3.5 space-y-2">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-bold text-white">Live Chat</span>
                            <button id="liveSendLikeBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendLike()" class="px-3 py-1 rounded-full bg-pink-600/20 text-pink-300 text-xs font-bold cursor-pointer">♥ <span id="liveLikesCountText">0</span></button>
                        </div>
                        <div id="liveCommentsFeed" class="space-y-1.5 max-h-36 overflow-y-auto text-xs text-gray-200"></div>
                        <div class="flex gap-2">
                            <input id="liveCommentInput" type="text" placeholder="Write a live comment..." class="flex-1 bg-dark-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
                            <button id="liveSendCommentBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendComment()" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-bold text-xs cursor-pointer">Send</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    } else if (safeMode === 'post') {
        const activeAuthUser = _zynqraGetAuthUser();
        const pub = _zynqraGetPublisher(activeAuthUser);
        studioContainer.innerHTML = `
            <div class="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-xl mx-auto">
                <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <img src="${_zynqraSafeUrl(pub.avatar, 'https://picsum.photos/seed/user/100/100')}" class="w-10 h-10 rounded-full object-cover" alt="">
                        <div class="min-w-0">
                            <div class="text-sm font-bold text-slate-900 truncate">${_zynqraSanitize(pub.name)}</div>
                            <select id="communityPostVisibilitySelect" class="mt-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md px-2 py-0.5">
                                <option value="public" selected>Public (Following & Feed)</option>
                                <option value="followers_only">Followers Only</option>
                            </select>
                        </div>
                    </div>
                    <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-4 py-1.5 rounded-lg bg-[#1877f2] text-white font-bold text-xs cursor-pointer">Direct Post</button>
                </div>
                <div class="p-4 space-y-3">
                    <textarea id="communityPostTextInput" rows="3" placeholder="Write a caption..." class="w-full bg-transparent text-[15px] text-slate-900 focus:outline-none resize-none"></textarea>
                    <label class="block cursor-pointer">
                        <div class="w-full aspect-[4/5] max-h-[420px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center overflow-hidden relative">
                            <img id="communityPostPreviewImg" class="hidden w-full h-full object-cover" alt="">
                            <div id="communityPostEmptyState" class="text-center p-4 space-y-1">
                                <i class="fa-regular fa-image text-2xl text-[#1877f2]"></i>
                                <div id="communityPostImageLabel" class="text-xs font-semibold text-slate-700">Select photo to post directly</div>
                            </div>
                        </div>
                        <input id="communityPostImageInput" type="file" accept="image/*" class="hidden">
                    </label>
                </div>
            </div>
        `;
        const imgInput = document.getElementById('communityPostImageInput');
        if (imgInput) {
            imgInput.onchange = () => {
                const f = imgInput.files?.[0];
                if (!f) return;
                _zynqraSelectedPostImageFile = f;
                const lbl = document.getElementById('communityPostImageLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('communityPostPreviewImg');
                const empty = document.getElementById('communityPostEmptyState');
                if (prev) { prev.src = URL.createObjectURL(f); prev.classList.remove('hidden'); }
                if (empty) empty.classList.add('hidden');
            };
        }
    } else {
        studioContainer.innerHTML = '';
    }

    _zynqraEnsureLiveThumbnailBar();
    _zynqraSyncTopActionButton();

    if (opts.openGallery && (safeMode === 'video' || safeMode === 'short' || safeMode === 'post')) {
        setTimeout(() => _zynqraOpenGalleryForMode(safeMode), 80);
    }
}

async function uploadFileToStorage(file, folder = 'videos', onProgress = null) {
    if (!file) throw new Error('No file provided for upload');
    const url = await uploadToCloudinaryDirect(file, folder, onProgress);
    if (!url || !_zynqraIsSafeMediaUrl(url)) throw new Error('Invalid Cloudinary URL');
    return url;
}
window.uploadFileToStorage = uploadFileToStorage;

window.publishCommunityPost = async function () {
    stopAllStudioAudioPreviews();
    const activeAuthUser = _zynqraGetAuthUser();
    const database = _zynqraGetDb();
    if (!activeAuthUser || !database) {
        if (typeof showToast === 'function') showToast('Please sign in first!', 'error');
        return;
    }

    const uploadPage = document.getElementById('page-upload');
    const textEl = document.getElementById('communityPostTextInput') || uploadPage?.querySelector('textarea');
    const imgEl = document.getElementById('communityPostImageInput') || uploadPage?.querySelector('input[type="file"][accept*="image"]');
    const visEl = document.getElementById('communityPostVisibilitySelect');
    const publishBtn = document.getElementById('publishCommunityPostBtn');

    const postText = (textEl?.value || '').trim();
    const imgFile = imgEl?.files?.[0] || _zynqraSelectedPostImageFile || null;
    const visibility = visEl?.value === 'followers_only' ? 'followers_only' : 'public';
    const followersOnly = visibility === 'followers_only';

    if (!postText && !imgFile) {
        if (typeof showToast === 'function') showToast('Please add a caption or select a photo!', 'error');
        return;
    }
    if (publishBtn) publishBtn.disabled = true;

    try {
        let flaggedNSFW = containsNSFWText(postText);
        let imageUrl = '';

        if (imgFile) {
            if (imgFile.size > 10 * 1024 * 1024) {
                if (typeof showToast === 'function') showToast('Image must be under 10MB!', 'error');
                return;
            }
            const tmpUrl = URL.createObjectURL(imgFile);
            await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => { if (scanImageElementForNSFW(img)) flaggedNSFW = true; URL.revokeObjectURL(tmpUrl); resolve(); };
                img.onerror = () => { URL.revokeObjectURL(tmpUrl); resolve(); };
                img.src = tmpUrl;
            });
            if (typeof showToast === 'function') showToast('Uploading photo to Cloudinary...');
            imageUrl = await uploadFileToStorage(imgFile, 'posts');
        }

        const publisher = _zynqraGetPublisher(activeAuthUser);
        const postPayload = {
            content: _zynqraSanitize(postText),
            imageUrl: _zynqraSafeUrl(imageUrl, ''),
            layoutStyle: 'photo_card',
            visibility,
            followersOnly,
            showInFollowing: true,
            authorId: activeAuthUser.uid || '',
            authorEmail: publisher.email,
            authorName: publisher.name,
            authorHandle: publisher.handle,
            authorAvatar: publisher.avatar,
            channelId: publisher.channelId,
            likesCount: 0,
            commentsCount: 0,
            reportCount: 0,
            isHidden: flaggedNSFW,
            moderationStatus: flaggedNSFW ? 'flagged_auto_hidden' : 'clean',
            hiddenBy: flaggedNSFW ? 'system_nsfw' : null,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        };

        const docRef = await database.collection('posts').add(postPayload);
        if (flaggedNSFW) {
            await _zynqraRecordAutoHiddenContent('posts', docRef.id, 'NSFW post text or image');
            if (typeof showToast === 'function') showToast('Post auto-hidden for NSFW review.', 'error');
            return;
        }

        _zynqraSelectedPostImageFile = null;
        if (textEl) textEl.value = '';
        if (imgEl) imgEl.value = '';

        _zynqraRefreshFeedsAfterPublish('post', { id: docRef.id, ...postPayload });
        if (typeof showToast === 'function') showToast('Photo post published to Following!');
        if (typeof switchPage === 'function') switchPage('following');
    } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to publish post: ' + _zynqraSanitize(err.message), 'error');
    } finally {
        if (publishBtn) publishBtn.disabled = false;
    }
};

function setupUploadForm() {
    const uploadForm = document.getElementById('uploadForm');
    if (!uploadForm || uploadForm.dataset.zynqraUploadBound) return;
    uploadForm.dataset.zynqraUploadBound = '1';

    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        stopAllStudioAudioPreviews();

        const activeAuthUser = _zynqraGetAuthUser();
        const database = _zynqraGetDb();
        if (!activeAuthUser || !database) {
            if (typeof showToast === 'function') showToast('Please sign in first!', 'error');
            return;
        }

        const titleInput = document.getElementById('videoTitleInput') || uploadForm.querySelector('input[type="text"], textarea');
        const videoFileInput = document.getElementById('videoFileInput');
        const thumbnailFileInput = _zynqraEnsureCoverInputExists();
        const soundFileInput = _zynqraEnsureSoundInputExists();

        const rawTitle = (titleInput?.value || '').trim();
        const videoFile = videoFileInput?.files?.[0] || _zynqraSelectedVideoFile || null;
        const thumbnailFile = thumbnailFileInput?.files?.[0] || null;
        const soundFile = soundFileInput?.files?.[0] || null;

        if (!rawTitle) { if (typeof showToast === 'function') showToast('Please enter a title!', 'error'); return; }
        if (!videoFile) { if (typeof showToast === 'function') showToast('Please select a video file!', 'error'); return; }
        if (videoFile.size > 500 * 1024 * 1024) { if (typeof showToast === 'function') showToast('Video must be under 500MB!', 'error'); return; }

        const submitBtn = uploadForm.querySelector('button[type="submit"]');
        const progressWrapper = document.getElementById('uploadProgressWrapper');
        const progressBar = document.getElementById('uploadProgressBar');
        const progressText = document.getElementById('uploadProgressText');

        if (submitBtn) submitBtn.disabled = true;
        if (progressWrapper) progressWrapper.classList.remove('hidden');

        try {
            let flaggedNSFW = containsNSFWText(rawTitle);
            let nsfwReason = flaggedNSFW ? 'NSFW title' : '';
            if (await scanVideoFileForNSFW(videoFile)) { flaggedNSFW = true; nsfwReason = nsfwReason || 'NSFW video frame'; }

            const selectedMode = _zynqraCurrentStudioMode || 'video';
            const videoUrl = await uploadFileToStorage(videoFile, 'videos', (pct) => {
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressText) progressText.textContent = `${pct}%`;
            });

            let soundUrl = '';
            if (soundFile) soundUrl = await uploadFileToStorage(soundFile, 'sounds');

            let thumbnailUrl = '';
            if (thumbnailFile) thumbnailUrl = await uploadFileToStorage(thumbnailFile, 'thumbnails');
            else thumbnailUrl = `https://picsum.photos/seed/${Date.now()}/640/360`;

            const publisher = _zynqraGetPublisher(activeAuthUser);
            const isShortFlag = selectedMode === 'short';

            const videoDoc = {
                title: _zynqraSanitize(rawTitle),
                category: 'general',
                videoUrl: _zynqraSafeUrl(videoUrl, ''),
                soundUrl: _zynqraSafeUrl(soundUrl, ''),
                thumbnailUrl: _zynqraSafeUrl(thumbnailUrl, `https://picsum.photos/seed/${Date.now()}/640/360`),
                uploaderEmail: publisher.email,
                uploaderName: publisher.name,
                uploaderHandle: publisher.handle,
                uploaderAvatar: publisher.avatar,
                channelId: publisher.channelId,
                views: 0, likes: 0, dislikes: 0, commentsCount: 0, reportCount: 0,
                isShort: isShortFlag,
                aspectRatio: isShortFlag ? '9:16' : '16:9',
                durationSec: 60,
                isHidden: flaggedNSFW,
                moderationStatus: flaggedNSFW ? 'flagged_auto_hidden' : 'clean',
                hiddenBy: flaggedNSFW ? 'system_nsfw' : null,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            const docRef = await database.collection('videos').add(videoDoc);
            _zynqraSelectedVideoFile = null;
            uploadForm.reset();
            if (progressWrapper) progressWrapper.classList.add('hidden');
            if (progressBar) progressBar.style.width = '0%';
            if (progressText) progressText.textContent = '0%';

            if (flaggedNSFW) {
                await _zynqraRecordAutoHiddenContent('videos', docRef.id, nsfwReason || 'NSFW detected', { title: videoDoc.title, isShort: isShortFlag });
                if (typeof showToast === 'function') showToast('Upload auto-hidden for NSFW review.', 'error');
                return;
            }

            _zynqraRefreshFeedsAfterPublish(isShortFlag ? 'short' : 'video', { id: docRef.id, ...videoDoc });
            if (typeof showToast === 'function') showToast(isShortFlag ? 'Short published!' : 'Video published!');
            if (typeof switchPage === 'function') switchPage(isShortFlag ? 'shorts' : 'home');
        } catch (err) {
            if (progressWrapper) progressWrapper.classList.add('hidden');
            if (typeof showToast === 'function') showToast('Upload failed: ' + _zynqraSanitize(err.message), 'error');
        } finally {
            stopAllStudioAudioPreviews();
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

function setupStudioModeSwitcher() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;

    const bar = _zynqraFindStudioModeBar();
    if (bar) {
        _zynqraRemoveCourseTabIfPresent();
        const visibleCount = Array.from(bar.children).filter(c => c.tagName === 'BUTTON').length || 4;
        bar.style.display = 'grid';
        bar.style.gridTemplateColumns = `repeat(${visibleCount}, minmax(0, 1fr))`;
        bar.style.gap = '6px';
        bar.querySelectorAll('button').forEach(btn => {
            if (btn.dataset.zynqraModeWired) return;
            btn.dataset.zynqraModeWired = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const txt = (btn.textContent || '').trim().toLowerCase();
                const mode = btn.getAttribute('data-studio-mode') || (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
                renderStudioModeUI(mode, { openGallery: true });
            });
        });
    }

    const topBtn = _zynqraFindTopActionButton();
    if (topBtn && !topBtn.dataset.zynqraTopWired) {
        topBtn.dataset.zynqraTopWired = '1';
        topBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (_zynqraCurrentStudioMode === 'post') {
                window.publishCommunityPost();
                return;
            }
            const form = document.getElementById('uploadForm');
            if (form) {
                form.classList.remove('hidden');
                form.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    const vInput = document.getElementById('videoFileInput');
    if (vInput && !vInput.dataset.zynqraSaveFile) {
        vInput.dataset.zynqraSaveFile = '1';
        vInput.addEventListener('change', () => {
            if (vInput.files?.[0]) _zynqraSelectedVideoFile = vInput.files[0];
        });
    }

    _zynqraHideCategoryUI();
    _zynqraSyncTopActionButton();
}

function setupAgoraLiveEngine() {
    let timer = null, seconds = 0, activeDocId = null, unsubV = null, unsubC = null, unsubS = null;
    const cleanup = () => { if (unsubV) unsubV(); if (unsubC) unsubC(); if (unsubS) unsubS(); unsubV = unsubC = unsubS = null; };

    window.ZynqraLiveEngine = {
        isBroadcasting: false,
        startBroadcast: async function () {
            const user = _zynqraGetAuthUser(), database = _zynqraGetDb();
            if (!user || !database) { if (typeof showToast === 'function') showToast('Please sign in first!', 'error'); return; }
            const title = (document.getElementById('liveStreamTitleInput')?.value || `${user.displayName || 'Creator'} Live`).trim();
            const flagged = containsNSFWText(title);
            try {
                document.getElementById('startAgoraLiveBtn')?.classList.add('hidden');
                document.getElementById('stopAgoraLiveBtn')?.classList.remove('hidden');
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }).catch(() => navigator.mediaDevices.getUserMedia({ video: true, audio: false }));
                window.localStream = stream;
                const vid = document.getElementById('agoraLocalPreviewVideo');
                if (vid) { vid.srcObject = stream; vid.play().catch(() => {}); }
                document.getElementById('agoraLivePlaceholder')?.classList.add('hidden');

                let thumbnailUrl = '';
                const thumbFile = document.getElementById('liveThumbnailFileInput')?.files?.[0] || null;
                if (thumbFile) thumbnailUrl = await uploadFileToStorage(thumbFile, 'live_thumbnails');

                const pub = _zynqraGetPublisher(user);
                const docRef = await database.collection('liveStreams').add({
                    title: _zynqraSanitize(title),
                    thumbnailUrl: _zynqraSafeUrl(thumbnailUrl, ''),
                    hostEmail: pub.email, hostName: pub.name, hostAvatar: pub.avatar, channelId: pub.channelId,
                    viewersCount: 1, likesCount: 0, commentsCount: 0, reportCount: 0,
                    isLive: true, isHidden: flagged, moderationStatus: flagged ? 'flagged_auto_hidden' : 'clean',
                    startedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                activeDocId = docRef.id;
                this.isBroadcasting = true;
                if (flagged) await _zynqraRecordAutoHiddenContent('liveStreams', activeDocId, 'NSFW live title');

                document.getElementById('agoraLiveEngagementPanel')?.classList.remove('hidden');
                unsubV = docRef.collection('viewers').onSnapshot((s) => {
                    const el = document.getElementById('liveViewerCountBadge');
                    if (el) el.textContent = String(s.size);
                }, () => {});
                unsubS = docRef.onSnapshot((s) => {
                    const el = document.getElementById('liveLikesCountText');
                    if (el) el.textContent = String((s.data() || {}).likesCount || 0);
                }, () => {});
                unsubC = docRef.collection('comments').orderBy('createdAt', 'desc').limit(50).onSnapshot((s) => {
                    const feed = document.getElementById('liveCommentsFeed');
                    if (!feed) return;
                    const rows = [];
                    s.forEach(d => { const c = d.data() || {}; rows.push(`<div><b>${_zynqraSanitize(c.authorName || 'User')}:</b> ${_zynqraSanitize(c.text || '')}</div>`); });
                    feed.innerHTML = rows.join('');
                }, () => {});

                seconds = 0;
                timer = setInterval(() => {
                    seconds++;
                    const t = document.getElementById('liveBroadcastTimer');
                    if (t) t.textContent = new Date(seconds * 1000).toISOString().substr(11, 8);
                }, 1000);
            } catch (err) {
                document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
                document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
                if (typeof showToast === 'function') showToast('Live failed: ' + _zynqraSanitize(err.message), 'error');
            }
        },
        sendLike: async function () {
            const database = _zynqraGetDb();
            if (!activeDocId || !database) return;
            await database.collection('liveStreams').doc(activeDocId).update({ likesCount: firebase.firestore.FieldValue.increment(1) }).catch(() => {});
        },
        sendComment: async function () {
            const database = _zynqraGetDb();
            if (!activeDocId || !database) return;
            const input = document.getElementById('liveCommentInput');
            const text = (input?.value || '').trim();
            if (!text || containsNSFWText(text)) return;
            const pub = _zynqraGetPublisher(_zynqraGetAuthUser());
            await database.collection('liveStreams').doc(activeDocId).collection('comments').add({ authorName: pub.name, text: _zynqraSanitize(text), createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
            if (input) input.value = '';
        },
        stopBroadcast: async function () {
            cleanup();
            if (timer) { clearInterval(timer); timer = null; }
            if (window.localStream) { window.localStream.getTracks().forEach(t => t.stop()); window.localStream = null; }
            const vid = document.getElementById('agoraLocalPreviewVideo');
            if (vid) vid.srcObject = null;
            document.getElementById('agoraLivePlaceholder')?.classList.remove('hidden');
            const database = _zynqraGetDb();
            if (activeDocId && database) { await database.collection('liveStreams').doc(activeDocId).update({ isLive: false, endedAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {}); activeDocId = null; }
            this.isBroadcasting = false;
            document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
            document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
            document.getElementById('agoraLiveEngagementPanel')?.classList.add('hidden');
        }
    };
}

document.addEventListener('DOMContentLoaded', () => {
    _zynqraSetSingleActiveModeButton('video');
    setupStudioModeSwitcher();
    setupUploadForm();
    setupAgoraLiveEngine();
});

if (typeof window.switchPage === 'function') {
    const _origSwitchPage = window.switchPage;
    window.switchPage = function (pageId) {
        if (pageId !== 'upload') stopAllStudioAudioPreviews();
        const res = _origSwitchPage.apply(this, arguments);
        if (pageId === 'upload') setTimeout(() => setupStudioModeSwitcher(), 60);
        return res;
    };
}
