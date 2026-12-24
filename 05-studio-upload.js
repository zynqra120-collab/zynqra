// =========================================================================
// 05-studio-upload.js - Creator Studio, Cloudinary/R2 Upload, NSFW & Live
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

const ZYNQRA_ADMIN_ALERT_EMAIL = 'sadhinahmed718@gmail.com';
const ZYNQRA_REPORT_HIDE_THRESHOLD = 10;

let _zynqraActiveStudioAudio = null;

function stopAllStudioAudioPreviews() {
    try {
        if (_zynqraActiveStudioAudio) {
            _zynqraActiveStudioAudio.pause();
            _zynqraActiveStudioAudio.currentTime = 0;
            _zynqraActiveStudioAudio.src = '';
            _zynqraActiveStudioAudio = null;
        }
    } catch (_) {}

    const scope = document.getElementById('page-upload') || document;
    scope.querySelectorAll('audio').forEach((el) => {
        try {
            el.pause();
            el.currentTime = 0;
            el.removeAttribute('src');
            el.load();
        } catch (_) {}
    });

    scope.querySelectorAll('video').forEach((vid) => {
        if (vid.id === 'agoraLocalPreviewVideo') return;
        try {
            vid.pause();
            vid.currentTime = 0;
        } catch (_) {}
    });
}
window.stopAllStudioAudioPreviews = stopAllStudioAudioPreviews;

function _zynqraBindAudioPreviewStoppers() {
    const uploadPage = document.getElementById('page-upload') || document;
    if (uploadPage.dataset.zynqraAudioGuardBound) return;
    uploadPage.dataset.zynqraAudioGuardBound = '1';

    uploadPage.addEventListener('change', (e) => {
        const target = e.target;
        if (!target || target.tagName !== 'INPUT' || target.type !== 'file') return;
        const accept = String(target.getAttribute('accept') || '').toLowerCase();
        const file = target.files?.[0];
        const isAudio = accept.includes('audio') || (file && String(file.type || '').startsWith('audio/'));
        if (!isAudio || !file) return;

        stopAllStudioAudioPreviews();
        const audioEl = new Audio(URL.createObjectURL(file));
        audioEl.dataset.zynqraStudioPreview = '1';
        audioEl.play().catch(() => {});
        _zynqraActiveStudioAudio = audioEl;
    }, true);

    uploadPage.addEventListener('click', (e) => {
        const btn = e.target.closest('button, [data-studio-mode], [data-action="back"]');
        if (!btn) return;
        const txt = (btn.textContent || '').toLowerCase();
        if (btn.hasAttribute('data-studio-mode') || txt.includes('cancel') || txt.includes('back') || txt.includes('clear') || txt.includes('reset')) {
            stopAllStudioAudioPreviews();
        }
    }, true);

    window.addEventListener('beforeunload', stopAllStudioAudioPreviews);
    window.addEventListener('pagehide', stopAllStudioAudioPreviews);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) stopAllStudioAudioPreviews();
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
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];

            const isSkinTone =
                r > 95 && g > 40 && b > 20 &&
                (Math.max(r, g, b) - Math.min(r, g, b)) > 15 &&
                Math.abs(r - g) > 15 &&
                r > g && r > b;

            if (isSkinTone) skinPixels++;
        }

        return (skinPixels / totalPixels) > 0.68;
    } catch (e) {
        return false;
    }
}

function scanVideoFileForNSFW(file) {
    return new Promise((resolve) => {
        try {
            const video = document.createElement('video');
            video.muted = true;
            video.playsInline = true;
            const url = URL.createObjectURL(file);
            video.src = url;

            let flagged = false;
            const sampleTimes = [0.5, 2.0, 5.0];
            let idx = 0;

            const cleanup = () => {
                URL.revokeObjectURL(url);
                video.remove();
            };

            video.onloadedmetadata = () => {
                const dur = isFinite(video.duration) && video.duration > 1 ? video.duration : 3;
                const seekNext = () => {
                    if (idx >= sampleTimes.length) {
                        cleanup();
                        resolve(flagged);
                        return;
                    }
                    const targetTime = Math.min(sampleTimes[idx], Math.max(0.1, dur * 0.25 * (idx + 1)));
                    idx++;
                    video.currentTime = targetTime;
                };
                video.onseeked = () => {
                    if (scanImageElementForNSFW(video)) {
                        flagged = true;
                        cleanup();
                        resolve(true);
                        return;
                    }
                    seekNext();
                };
                seekNext();
            };

            video.onerror = () => {
                cleanup();
                resolve(false);
            };
        } catch (e) {
            resolve(false);
        }
    });
}

function getSafeVideoCategory(rawCat) {
    const allowed = ['gaming', 'tech', 'music', 'education', 'lifestyle'];
    const cleaned = String(rawCat || 'lifestyle').toLowerCase().trim();
    return allowed.includes(cleaned) ? cleaned : 'lifestyle';
}

function _zynqraGenerateCourseToken() {
    const arr = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
    } else {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function _zynqraHasActiveYearlyPremium() {
    if (typeof window.getZynqraPremiumStatus === 'function') {
        return Boolean(window.getZynqraPremiumStatus(window.currentUser).active);
    }
    const u = window.currentUser;
    if (!u || !u.isPremium) return false;
    if (!u.premiumExpiresAt) return true;
    const expMs = u.premiumExpiresAt.toDate
        ? u.premiumExpiresAt.toDate().getTime()
        : new Date(u.premiumExpiresAt).getTime();
    return Number.isFinite(expMs) && expMs > Date.now();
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

// =========================================================================
// AUTO-HIDE, ADMIN ALERT & ANTI-HACK MODERATION BRIDGE
// =========================================================================
async function _zynqraNotifyModerationEdge(payload) {
    const endpoint = window.ZYNQRA_MODERATION_WORKER || window.ZYNQRA_CLOUD_UPLOAD_WORKER;
    if (!endpoint || !String(endpoint).startsWith('https://')) return;
    try {
        await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                action: 'nsfw_auto_hide',
                ...payload,
                timestamp: Date.now()
            })
        });
    } catch (_) {}
}

async function _zynqraRecordAutoHiddenContent(collectionName, docId, reason, extra = {}) {
    const activeAuthUser = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || window.currentUser;
    const publisher = typeof getActivePublisherIdentity === 'function' && activeAuthUser
        ? getActivePublisherIdentity(activeAuthUser)
        : { email: activeAuthUser?.email || '', name: activeAuthUser?.displayName || 'Unknown' };

    const modPayload = {
        collectionName,
        docId: docId || ('pending_' + Date.now()),
        reason,
        isHidden: true,
        moderationStatus: 'flagged_auto_hidden',
        hiddenBy: 'system_nsfw',
        ownerEmail: String(publisher.email || '').toLowerCase().trim(),
        ownerName: publisher.name,
        ...extra
    };

    try {
        if (docId && typeof db !== 'undefined') {
            await db.collection(collectionName).doc(docId).set({
                isHidden: true,
                moderationStatus: 'flagged_auto_hidden',
                moderationReason: reason,
                hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        }
        if (typeof db !== 'undefined') {
            await db.collection('moderationQueue').add({
                ...modPayload,
                reviewed: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });

            await db.collection('adminAlerts').add({
                type: 'nsfw_porn_alert',
                recipientEmail: ZYNQRA_ADMIN_ALERT_EMAIL,
                collectionName,
                docId: modPayload.docId,
                creatorEmail: modPayload.ownerEmail,
                creatorName: modPayload.ownerName,
                reason,
                status: 'open',
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });

            await db.collection('notifications').add({
                recipientEmail: ZYNQRA_ADMIN_ALERT_EMAIL,
                type: 'nsfw_alert',
                title: 'NSFW / Porn Auto-Hidden Alert',
                message: `${modPayload.ownerEmail || 'User'} (${collectionName}): ${reason}`,
                read: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
    } catch (_) {}

    await _zynqraNotifyModerationEdge(modPayload);
}

window.ZynqraModeration = {
    async unhideContent(collectionName, docId, adminNote = '') {
        if (!collectionName || !docId || typeof db === 'undefined') return false;
        const adminUser = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || window.currentUser;
        await db.collection(collectionName).doc(docId).set({
            isHidden: false,
            moderationStatus: 'approved_by_admin',
            adminNote: sanitizeHTML ? sanitizeHTML(adminNote) : adminNote,
            unhiddenBy: adminUser?.email || 'admin',
            unhiddenAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Content unhidden and restored by Admin.', 'success');
        return true;
    },
    async hideContent(collectionName, docId, reason = 'Manual admin hide') {
        if (!collectionName || !docId || typeof db === 'undefined') return false;
        await db.collection(collectionName).doc(docId).set({
            isHidden: true,
            moderationStatus: 'hidden_by_admin',
            moderationReason: reason,
            hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Content hidden by Admin.', 'success');
        return true;
    }
};

// Anti-Hack Unique 10-Report Guard (1 verified user = 1 report per video)
window.zynqraReportVideoSafe = async function (videoId, reason = 'Policy violation') {
    const cleanId = String(videoId || '').trim();
    if (!cleanId || typeof db === 'undefined') return false;
    const authUser = firebase.auth?.().currentUser || window.currentUser;
    const reporterEmail = String(authUser?.email || '').toLowerCase().trim();
    if (!reporterEmail) {
        if (typeof showToast === 'function') showToast('Sign in to submit a report.', 'error');
        return false;
    }

    const reportKey = reporterEmail.replace(/[^a-z0-9_-]/g, '_');
    const videoRef = db.collection('videos').doc(cleanId);
    const reportRef = videoRef.collection('reports').doc(reportKey);
    const cleanReason = (typeof sanitizeHTML === 'function' ? sanitizeHTML(reason) : String(reason)).slice(0, 200);

    let resultState = { alreadyReported: false, count: 0, hidden: false, ownerEmail: '' };

    await db.runTransaction(async (tx) => {
        const [vSnap, rSnap] = await Promise.all([tx.get(videoRef), tx.get(reportRef)]);
        if (!vSnap.exists) return;
        const vData = vSnap.data() || {};
        resultState.ownerEmail = String(vData.uploaderEmail || vData.email || '').toLowerCase().trim();

        if (rSnap.exists) {
            resultState.alreadyReported = true;
            resultState.count = Number(vData.reportsCount || 0);
            resultState.hidden = Boolean(vData.isHidden);
            return;
        }

        const nextCount = Number(vData.reportsCount || 0) + 1;
        const shouldHide = nextCount >= ZYNQRA_REPORT_HIDE_THRESHOLD;

        tx.set(reportRef, {
            reporterEmail,
            reason: cleanReason,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        tx.set(videoRef, {
            reportsCount: nextCount,
            ...(shouldHide ? { isHidden: true, isFlagged: true, status: 'hidden_by_reports', moderationStatus: 'hidden_10_reports' } : {})
        }, { merge: true });

        resultState.count = nextCount;
        resultState.hidden = shouldHide;
    });

    if (resultState.alreadyReported) {
        if (typeof showToast === 'function') showToast('You already reported this video.', 'info');
        return false;
    }

    if (resultState.hidden) {
        await db.collection('adminAlerts').add({
            type: '10_reports_auto_hide',
            recipientEmail: ZYNQRA_ADMIN_ALERT_EMAIL,
            videoId: cleanId,
            creatorEmail: resultState.ownerEmail,
            reportsCount: resultState.count,
            reason: cleanReason,
            status: 'open',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }).catch(() => {});
        if (typeof showToast === 'function') showToast('Video reached 10 unique reports: hidden & Admin alerted.', 'warning');
    } else if (typeof showToast === 'function') {
        showToast(`Report recorded (${resultState.count}/${ZYNQRA_REPORT_HIDE_THRESHOLD}).`, 'success');
    }
    return true;
};

function _zynqraFindStudioModeBar() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return null;
    const candidates = Array.from(uploadPage.querySelectorAll('div, nav'));
    for (const el of candidates) {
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

function _zynqraRemoveCourseTabIfPresent() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    uploadPage.querySelectorAll('[data-studio-mode="course"]').forEach(el => el.remove());
}

function _zynqraSetSingleActiveModeButton(mode) {
    _zynqraRemoveCourseTabIfPresent();
    const allModeBtns = new Set(document.querySelectorAll('.studio-mode-btn, [data-studio-mode]'));
    const bar = _zynqraFindStudioModeBar();
    if (bar) {
        bar.querySelectorAll('button').forEach(b => allModeBtns.add(b));
    }

    allModeBtns.forEach(btn => {
        const txt = (btn.textContent || '').trim().toLowerCase();
        if (txt.includes('course') || btn.getAttribute('data-studio-mode') === 'course') {
            btn.remove();
            return;
        }
        const btnMode = btn.getAttribute('data-studio-mode') ||
            (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
        if (!btn.getAttribute('data-studio-mode')) {
            btn.setAttribute('data-studio-mode', btnMode);
        }

        const isActive = btnMode === mode;
        btn.classList.remove('bg-brand-cyan', 'text-dark-950', 'bg-white', 'text-black', 'bg-dark-800', 'text-gray-300', 'active');
        if (isActive) {
            btn.classList.add('bg-white', 'text-black', 'active');
            btn.style.backgroundColor = '#ffffff';
            btn.style.color = '#000000';
        } else {
            btn.classList.add('bg-transparent', 'text-gray-300');
            btn.style.backgroundColor = 'transparent';
            btn.style.color = '#d1d5db';
        }
    });
}

function _zynqraFindNextButton() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return null;
    const btns = Array.from(uploadPage.querySelectorAll('button'));
    return btns.find(b => (b.textContent || '').toLowerCase().includes('next'));
}

function _zynqraSyncNextButtonState() {
    const nextBtn = _zynqraFindNextButton();
    if (!nextBtn) return;
    const vInput = document.getElementById('videoFileInput');
    const hasFile = Boolean(vInput && vInput.files && vInput.files.length > 0);
    if (hasFile) {
        nextBtn.disabled = false;
        nextBtn.style.backgroundColor = '#00f2fe';
        nextBtn.style.color = '#090d16';
        nextBtn.style.opacity = '1';
    }
}

function _zynqraEnsureCourseTabAndNextHandler() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    _zynqraBindAudioPreviewStoppers();

    const modeBar = _zynqraFindStudioModeBar();
    if (modeBar) {
        _zynqraRemoveCourseTabIfPresent();
        const visibleCount = Array.from(modeBar.children).filter(c => c.tagName === 'BUTTON').length || 4;
        modeBar.style.display = 'grid';
        modeBar.style.gridTemplateColumns = `repeat(${visibleCount}, minmax(0, 1fr))`;
        modeBar.style.gap = '6px';
        modeBar.style.alignItems = 'center';

        modeBar.querySelectorAll('button').forEach(btn => {
            if (btn.dataset.zynqraModeWired) return;
            btn.dataset.zynqraModeWired = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                stopAllStudioAudioPreviews();
                const txt = (btn.textContent || '').trim().toLowerCase();
                const mode = btn.getAttribute('data-studio-mode') ||
                    (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
                renderStudioModeUI(mode);
            });
        });
    }

    const nextBtn = _zynqraFindNextButton();
    if (nextBtn && !nextBtn.dataset.zynqraNextWired) {
        nextBtn.dataset.zynqraNextWired = '1';
        nextBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            stopAllStudioAudioPreviews();
            const form = document.getElementById('uploadForm');
            if (form) {
                form.classList.remove('hidden');
                form.scrollIntoView({ behavior: 'smooth', block: 'start' });
                const titleInput = document.getElementById('videoTitleInput');
                if (titleInput) titleInput.focus();
            }
        });
    }

    const vInput = document.getElementById('videoFileInput');
    if (vInput && !vInput.dataset.zynqraNextSync) {
        vInput.dataset.zynqraNextSync = '1';
        vInput.addEventListener('change', () => {
            _zynqraSyncNextButtonState();
            const form = document.getElementById('uploadForm');
            if (form && vInput.files && vInput.files.length > 0) {
                form.classList.remove('hidden');
            }
        });
    }

    if (!uploadPage.dataset.zynqraCoverWired) {
        uploadPage.dataset.zynqraCoverWired = '1';
        uploadPage.addEventListener('click', (e) => {
            const btn = e.target.closest('button, label');
            if (!btn) return;
            const txt = (btn.textContent || '').toLowerCase();
            if (txt.includes('choose from gallery') || txt.includes('select a video')) {
                const videoEl = document.getElementById('videoFileInput');
                if (videoEl) {
                    e.preventDefault();
                    videoEl.click();
                }
            } else if (txt.includes('cover') && !txt.includes('publish')) {
                const thumbInput = document.getElementById('thumbnailFileInput');
                if (thumbInput) {
                    e.preventDefault();
                    thumbInput.click();
                }
            }
        });
    }

    _zynqraSyncNextButtonState();
}

function renderStudioModeUI(mode) {
    stopAllStudioAudioPreviews();
    const safeMode = mode === 'course' ? 'video' : mode;
    _zynqraEnsureCourseTabAndNextHandler();
    _zynqraSetSingleActiveModeButton(safeMode);

    const studioContainer = document.getElementById('studioDynamicModeArea');
    if (!studioContainer) return;

    const existingVideoForm = document.getElementById('uploadForm');
    if (existingVideoForm) {
        existingVideoForm.classList.toggle('hidden', safeMode !== 'video' && safeMode !== 'short');
        const titleInput = document.getElementById('videoTitleInput');
        const submitBtn = existingVideoForm.querySelector('button[type="submit"]');
        if (safeMode === 'short') {
            if (titleInput) titleInput.placeholder = 'Enter Short title (Vertical 9:16)...';
            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-bolt mr-2"></i> Publish Short';
        } else if (safeMode === 'video') {
            if (titleInput) titleInput.placeholder = 'Enter video title (Landscape 16:9)...';
            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up mr-2"></i> Publish Video';
        }
    }

    if (safeMode === 'live') {
        studioContainer.innerHTML = `
            <div class="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3 shadow-xl">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-white font-bold text-sm flex items-center gap-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
                        <span>Live Broadcast (Auto-Hidden on Start)</span>
                    </h4>
                    <span id="liveBroadcastTimer" class="text-xs font-mono bg-black/60 px-3 py-1 rounded-full text-cyan-300 border border-white/10">00:00:00</span>
                </div>

                <input id="liveStreamTitleInput" type="text" placeholder="Enter live stream title..." class="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400">

                <div class="flex flex-wrap items-center gap-2.5">
                    <label class="flex items-center gap-2 text-xs font-bold text-white bg-white/10 hover:bg-white/15 border border-white/15 px-4 py-2.5 rounded-xl cursor-pointer">
                        <i class="fa-regular fa-image text-cyan-400"></i>
                        <span id="liveThumbnailFileLabel">Add Thumbnail</span>
                        <input id="liveThumbnailFileInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <select id="liveAspectRatioSelect" class="bg-black/50 border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white">
                        <option value="16:9" selected>16:9</option>
                        <option value="9:16">9:16</option>
                    </select>
                </div>

                <img id="liveThumbnailPreviewImg" class="hidden w-full aspect-video object-cover rounded-xl border border-white/10 bg-black" alt="">

                <div id="agoraCameraFrame" class="relative w-full max-w-2xl mx-auto aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
                    <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
                </div>

                <div class="flex flex-wrap gap-2.5">
                    <button id="startAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.startBroadcast()" class="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs cursor-pointer">
                        Start Live Stream
                    </button>
                    <button id="stopAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.stopBroadcast()" class="hidden px-5 py-2.5 rounded-xl bg-white/15 text-white font-bold text-xs cursor-pointer">
                        End Stream
                    </button>
                </div>

                <div id="agoraLiveEngagementPanel" class="hidden grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                    <div class="bg-black/40 border border-white/10 rounded-xl p-3 space-y-2">
                        <div class="flex items-center justify-between text-xs font-bold text-white">
                            <span>Viewers</span>
                            <span id="liveViewerCountBadge" class="font-mono text-cyan-400">0</span>
                        </div>
                        <div id="liveViewersList" class="space-y-1.5 max-h-40 overflow-y-auto text-xs text-gray-300"></div>
                    </div>
                    <div class="lg:col-span-2 bg-black/40 border border-white/10 rounded-xl p-3 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-bold text-white">Live Chat</span>
                            <button id="liveSendLikeBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendLike()" class="px-3 py-1 rounded-full bg-pink-600/20 border border-pink-500/40 text-pink-300 text-xs font-bold cursor-pointer">
                                ♥ <span id="liveLikesCountText">0</span>
                            </button>
                        </div>
                        <div id="liveCommentsFeed" class="space-y-1.5 max-h-36 overflow-y-auto text-xs text-gray-200"></div>
                        <div class="flex gap-2">
                            <input id="liveCommentInput" type="text" placeholder="Write a live comment..." class="flex-1 bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white">
                            <button id="liveSendCommentBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendComment()" class="px-4 py-2 rounded-xl bg-cyan-400 text-black font-bold text-xs cursor-pointer">Send</button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const ratioSelect = document.getElementById('liveAspectRatioSelect');
        const camFrame = document.getElementById('agoraCameraFrame');
        if (ratioSelect && camFrame) {
            ratioSelect.onchange = () => {
                if (ratioSelect.value === '9:16') {
                    camFrame.classList.remove('aspect-video', 'max-w-2xl');
                    camFrame.classList.add('aspect-[9/16]', 'max-w-sm');
                } else {
                    camFrame.classList.remove('aspect-[9/16]', 'max-w-sm');
                    camFrame.classList.add('aspect-video', 'max-w-2xl');
                }
            };
        }

        const liveThumbInput = document.getElementById('liveThumbnailFileInput');
        if (liveThumbInput) {
            liveThumbInput.onchange = () => {
                const f = liveThumbInput.files?.[0];
                if (!f) return;
                const lbl = document.getElementById('liveThumbnailFileLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('liveThumbnailPreviewImg');
                if (prev) {
                    prev.src = URL.createObjectURL(f);
                    prev.classList.remove('hidden');
                }
            };
        }
    } else if (safeMode === 'post') {
        studioContainer.innerHTML = `
            <div class="bg-[#12161f] border border-white/10 rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-white font-bold text-sm">Post</span>
                    <select id="communityPostVisibilitySelect" class="bg-black/60 border border-white/15 rounded-lg px-2.5 py-1 text-xs text-white">
                        <option value="followers_only" selected>Followers Only</option>
                        <option value="public">Public</option>
                    </select>
                </div>
                <textarea id="communityPostTextInput" rows="3" placeholder="Caption..." class="w-full bg-black/50 border border-white/10 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-cyan-400"></textarea>
                <img id="communityPostPreviewImg" class="hidden w-full max-h-96 object-cover rounded-xl border border-white/10" alt="">
                <div class="flex items-center justify-between gap-2">
                    <label class="flex items-center gap-2 text-xs font-bold text-white bg-white/10 border border-white/15 px-3.5 py-2.5 rounded-xl cursor-pointer">
                        <i class="fa-regular fa-image text-cyan-400"></i>
                        <span id="communityPostImageLabel">Photo</span>
                        <input id="communityPostImageInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-5 py-2.5 rounded-xl bg-white text-black font-extrabold text-xs cursor-pointer">
                        Post
                    </button>
                </div>
            </div>
        `;
        const imgInput = document.getElementById('communityPostImageInput');
        if (imgInput) {
            imgInput.onchange = () => {
                const f = imgInput.files?.[0];
                if (!f) return;
                const lbl = document.getElementById('communityPostImageLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('communityPostPreviewImg');
                if (prev) {
                    prev.src = URL.createObjectURL(f);
                    prev.classList.remove('hidden');
                }
            };
        }
    } else {
        studioContainer.innerHTML = '';
    }
}

window.publishPrivateCourseFromStudio = async function () {
    stopAllStudioAudioPreviews();
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in first!', 'error');
        return;
    }
    if (!_zynqraHasActiveYearlyPremium()) {
        showToast('Yearly Premium (500 BDT / $5) required to create courses.', 'error');
        if (typeof window.openZynqraPremiumModal === 'function') window.openZynqraPremiumModal();
        return;
    }

    const title = (document.getElementById('courseTitleInput')?.value || '').trim();
    const price = Number(document.getElementById('coursePriceInput')?.value || 0);
    const description = (document.getElementById('courseDescInput')?.value || '').trim();
    const firstLesson = (document.getElementById('courseFirstLessonInput')?.value || '').trim();
    const bannerFile = document.getElementById('courseBannerFileInput')?.files?.[0] || null;

    if (!title) {
        showToast('Please enter a course title!', 'error');
        return;
    }
    if (containsNSFWText(title) || containsNSFWText(description)) {
        await _zynqraRecordAutoHiddenContent('courses', null, 'NSFW text in course');
        showToast('NSFW / Prohibited text blocked & Admin alerted!', 'error');
        return;
    }

    let bannerUrl = '';
    if (bannerFile) {
        if (bannerFile.size > 10 * 1024 * 1024) {
            showToast('Banner image must be under 10MB!', 'error');
            return;
        }
        showToast('Uploading 16:9 course banner...');
        bannerUrl = await uploadFileToStorage(bannerFile, 'course_banners');
    } else {
        bannerUrl = `https://picsum.photos/seed/course_${Date.now()}/1280/720`;
    }

    const publisher = getActivePublisherIdentity(activeAuthUser);
    const courseId = 'crs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const inviteToken = _zynqraGenerateCourseToken();
    const lessons = firstLesson ? [{ title: firstLesson, urlOrNote: '' }] : [];

    try {
        await db.collection('courses').doc(courseId).set({
            courseId,
            ownerEmail: String(publisher.email || activeAuthUser.email || '').toLowerCase().trim(),
            ownerName: publisher.name,
            channelId: publisher.channelId,
            title: sanitizeHTML(title),
            description: sanitizeHTML(description),
            price: Number.isFinite(price) ? price : 0,
            currency: 'BDT',
            visibility: 'private',
            bannerUrl: safeUrl(bannerUrl, ''),
            inviteToken,
            lessons,
            isHidden: false,
            moderationStatus: 'clean',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        const inviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(courseId)}&token=${encodeURIComponent(inviteToken)}`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(inviteLink).catch(() => {});
        }
        showToast('Private course published! Invite link copied for Messenger.', 'success');
        switchPage('profile');
    } catch (err) {
        showToast('Failed to publish course: ' + sanitizeHTML(err.message), 'error');
    }
};

window.publishCommunityPost = async function () {
    stopAllStudioAudioPreviews();
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in first!', 'error');
        return;
    }
    const textEl = document.getElementById('communityPostTextInput');
    const imgEl = document.getElementById('communityPostImageInput');
    const visEl = document.getElementById('communityPostVisibilitySelect');
    const postText = (textEl?.value || '').trim();
    const imgFile = imgEl?.files?.[0] || null;
    const visibility = visEl?.value === 'public' ? 'public' : 'followers_only';
    const followersOnly = visibility === 'followers_only';

    if (!postText && !imgFile) {
        showToast('Write a caption or select a photo!', 'error');
        return;
    }

    let flaggedNSFW = containsNSFWText(postText);
    let imageUrl = '';

    if (imgFile) {
        if (imgFile.size > 10 * 1024 * 1024) {
            showToast('Image must be under 10MB!', 'error');
            return;
        }
        const tempImg = new Image();
        const tempObjUrl = URL.createObjectURL(imgFile);
        await new Promise((resolve) => {
            tempImg.onload = () => {
                if (scanImageElementForNSFW(tempImg)) flaggedNSFW = true;
                URL.revokeObjectURL(tempObjUrl);
                resolve();
            };
            tempImg.onerror = () => {
                URL.revokeObjectURL(tempObjUrl);
                resolve();
            };
            tempImg.src = tempObjUrl;
        });

        showToast('Uploading post photo...');
        imageUrl = await uploadFileToStorage(imgFile, 'posts');
    }

    const publisher = getActivePublisherIdentity(activeAuthUser);
    const postPayload = {
        content: sanitizeHTML(postText),
        imageUrl: safeUrl(imageUrl, ''),
        layoutStyle: 'photo_card',
        visibility,
        followersOnly,
        authorEmail: publisher.email,
        authorName: publisher.name,
        authorHandle: publisher.handle,
        authorAvatar: publisher.avatar,
        channelId: publisher.channelId,
        likesCount: 0,
        commentsCount: 0,
        isHidden: flaggedNSFW,
        moderationStatus: flaggedNSFW ? 'flagged_auto_hidden' : 'clean',
        hiddenBy: flaggedNSFW ? 'system_nsfw' : null,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    try {
        const docRef = await db.collection('posts').add(postPayload);
        if (flaggedNSFW) {
            await _zynqraRecordAutoHiddenContent('posts', docRef.id, 'NSFW post text or image');
            showToast('Post auto-hidden & Admin alerted.', 'error');
            return;
        }

        if (textEl) textEl.value = '';
        if (imgEl) imgEl.value = '';
        const prev = document.getElementById('communityPostPreviewImg');
        if (prev) {
            prev.src = '';
            prev.classList.add('hidden');
        }
        const lbl = document.getElementById('communityPostImageLabel');
        if (lbl) lbl.textContent = 'Photo';
        showToast(followersOnly ? 'Followers-only post published!' : 'Public post published!');
        switchPage('home');
    } catch (err) {
        showToast('Failed to publish post: ' + sanitizeHTML(err.message), 'error');
    }
};

function setupStudioModeSwitcher() {
    _zynqraEnsureCourseTabAndNextHandler();
    const modeBtns = document.querySelectorAll('.studio-mode-btn, [data-studio-mode]');
    if (modeBtns.length > 0) {
        modeBtns.forEach(btn => {
            if (btn.dataset.zynqraModeWired) return;
            btn.dataset.zynqraModeWired = '1';
            btn.addEventListener('click', () => {
                stopAllStudioAudioPreviews();
                const mode = btn.getAttribute('data-studio-mode') || 'video';
                renderStudioModeUI(mode);
            });
        });
    }
}

async function uploadFileToStorage(file, folder = 'videos', onProgress = null) {
    if (!file) throw new Error('No file provided for upload');

    const contentType = file.type || 'application/octet-stream';
    const isMedia = contentType.startsWith('video/') || contentType.startsWith('image/');

    if (isMedia && typeof window.uploadToCloudinary === 'function' && window.ZYNQRA_CLOUDINARY?.cloudName) {
        try {
            const res = await window.uploadToCloudinary(file, (pct) => {
                if (typeof onProgress === 'function') onProgress(pct);
            }, `zynqra/${folder}`);
            if (res && res.url && _zynqraIsSafeMediaUrl(res.url)) {
                return res.url;
            }
        } catch (cloudErr) {
            console.warn('Cloudinary upload fallback:', cloudErr?.message || cloudErr);
        }
    }

    const safeFileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectKey = `${folder}/${safeFileName}`;

    if (ZYNQRA_CLOUD_UPLOAD_WORKER && ZYNQRA_CLOUD_UPLOAD_WORKER.startsWith('https://')) {
        try {
            if (onProgress) onProgress(5);
            const presignRes = await fetch(ZYNQRA_CLOUD_UPLOAD_WORKER, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: objectKey, contentType, fileName: file.name, folder })
            });

            if (presignRes.ok) {
                const presignData = await presignRes.json();
                const uploadUrl = presignData.uploadUrl || presignData.presignedUrl || presignData.url;
                const publicUrl = presignData.publicUrl || presignData.fileUrl || presignData.cdnUrl;

                if (uploadUrl) {
                    await new Promise((resolve, reject) => {
                        const xhr = new XMLHttpRequest();
                        xhr.open('PUT', uploadUrl, true);
                        xhr.setRequestHeader('Content-Type', contentType);
                        xhr.upload.onprogress = (e) => {
                            if (e.lengthComputable && onProgress) {
                                onProgress(Math.min(98, Math.max(8, Math.round((e.loaded / e.total) * 100))));
                            }
                        };
                        xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? (onProgress && onProgress(100), resolve()) : reject(new Error(`R2 PUT ${xhr.status}`)));
                        xhr.onerror = () => reject(new Error('Network error uploading to R2'));
                        xhr.send(file);
                    });
                    if (publicUrl && _zynqraIsSafeMediaUrl(publicUrl)) return publicUrl;
                    if (presignData.publicBaseUrl) return `${String(presignData.publicBaseUrl).replace(/\/+$/, '')}/${objectKey}`;
                }
            }
        } catch (r2Err) {}
    }

    return new Promise((resolve, reject) => {
        const storageRef = storage.ref(`${folder}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
        const uploadTask = storageRef.put(file);
        uploadTask.on(
            'state_changed',
            (snapshot) => {
                if (onProgress) onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
            },
            reject,
            async () => resolve(await uploadTask.snapshot.ref.getDownloadURL())
        );
    });
}

function setupUploadForm() {
    const uploadForm = document.getElementById('uploadForm');
    if (!uploadForm || uploadForm.dataset.zynqraUploadBound) return;
    uploadForm.dataset.zynqraUploadBound = '1';

    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        stopAllStudioAudioPreviews();
        if (!checkRateLimit(800)) return;

        const activeAuthUser = firebase.auth().currentUser || currentUser;
        if (!activeAuthUser) {
            showToast('Please sign in first to publish!', 'error');
            return;
        }

        const titleInput = document.getElementById('videoTitleInput');
        const categoryInput = document.getElementById('videoCategoryInput');
        const videoFileInput = document.getElementById('videoFileInput');
        const thumbnailFileInput = document.getElementById('thumbnailFileInput');
        const soundFileInput = document.getElementById('soundFileInput') || document.getElementById('audioFileInput');

        const rawTitle = (titleInput?.value || '').trim();
        const rawCategory = categoryInput?.value || 'lifestyle';
        const videoFile = videoFileInput?.files?.[0];
        const thumbnailFile = thumbnailFileInput?.files?.[0];
        const soundFile = soundFileInput?.files?.[0] || null;

        if (!rawTitle) {
            showToast('Please enter a title!', 'error');
            return;
        }
        if (!videoFile) {
            showToast('Please select a video file!', 'error');
            return;
        }
        if (videoFile.size > 500 * 1024 * 1024) {
            showToast('Video file size must be under 500MB!', 'error');
            return;
        }

        showToast('Scanning media safety & uploading...');
        let flaggedNSFW = containsNSFWText(rawTitle);
        let nsfwReason = flaggedNSFW ? 'NSFW title' : '';

        if (await scanVideoFileForNSFW(videoFile)) {
            flaggedNSFW = true;
            nsfwReason = nsfwReason || 'NSFW video frame';
        }

        if (thumbnailFile) {
            if (thumbnailFile.size > 10 * 1024 * 1024) {
                showToast('Thumbnail image must be under 10MB!', 'error');
                return;
            }
            const imgEl = new Image();
            const tmpUrl = URL.createObjectURL(thumbnailFile);
            await new Promise((resolve) => {
                imgEl.onload = () => {
                    if (scanImageElementForNSFW(imgEl)) {
                        flaggedNSFW = true;
                        nsfwReason = nsfwReason || 'NSFW thumbnail';
                    }
                    URL.revokeObjectURL(tmpUrl);
                    resolve();
                };
                imgEl.onerror = () => {
                    URL.revokeObjectURL(tmpUrl);
                    resolve();
                };
                imgEl.src = tmpUrl;
            });
        }

        const submitBtn = uploadForm.querySelector('button[type="submit"]');
        const progressWrapper = document.getElementById('uploadProgressWrapper');
        const progressBar = document.getElementById('uploadProgressBar');
        const progressText = document.getElementById('uploadProgressText');

        if (submitBtn) submitBtn.disabled = true;
        if (progressWrapper) progressWrapper.classList.remove('hidden');

        try {
            const activeModeBtn = document.querySelector('[data-studio-mode].active');
            const selectedMode = activeModeBtn?.getAttribute('data-studio-mode') || 'video';

            const videoUrl = await uploadFileToStorage(videoFile, 'videos', (pct) => {
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressText) progressText.textContent = `${pct}%`;
            });

            const soundUrl = soundFile ? await uploadFileToStorage(soundFile, 'sounds') : '';
            const thumbnailUrl = thumbnailFile
                ? await uploadFileToStorage(thumbnailFile, 'thumbnails')
                : `https://picsum.photos/seed/${Date.now()}/640/360`;

            const publisher = getActivePublisherIdentity(activeAuthUser);
            const cleanTitle = sanitizeHTML(rawTitle);
            const cleanCategory = getSafeVideoCategory(rawCategory);
            const isShortFlag = selectedMode === 'short';

            const docRef = await db.collection('videos').add({
                title: cleanTitle,
                category: cleanCategory,
                videoUrl: safeUrl(videoUrl, ''),
                soundUrl: safeUrl(soundUrl, ''),
                thumbnailUrl: safeUrl(thumbnailUrl, `https://picsum.photos/seed/${Date.now()}/640/360`),
                uploaderEmail: publisher.email,
                uploaderName: publisher.name,
                uploaderHandle: publisher.handle,
                uploaderAvatar: publisher.avatar,
                channelId: publisher.channelId,
                views: 0,
                likes: 0,
                dislikes: 0,
                commentsCount: 0,
                reportsCount: 0,
                isShort: isShortFlag,
                aspectRatio: isShortFlag ? '9:16' : '16:9',
                durationSec: 60,
                isHidden: flaggedNSFW,
                moderationStatus: flaggedNSFW ? 'flagged_auto_hidden' : 'clean',
                hiddenBy: flaggedNSFW ? 'system_nsfw' : null,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });

            stopAllStudioAudioPreviews();
            uploadForm.reset();
            if (progressWrapper) progressWrapper.classList.add('hidden');
            if (progressBar) progressBar.style.width = '0%';
            if (progressText) progressText.textContent = '0%';

            if (flaggedNSFW) {
                await _zynqraRecordAutoHiddenContent('videos', docRef.id, nsfwReason || 'NSFW detected', {
                    title: cleanTitle,
                    isShort: isShortFlag
                });
                showToast('Upload auto-hidden & Admin alerted.', 'error');
                return;
            }

            showToast(isShortFlag ? 'Short published successfully!' : 'Video published successfully!');
            switchPage(isShortFlag ? 'shorts' : 'home');
        } catch (err) {
            showToast('Upload failed: ' + sanitizeHTML(err.message), 'error');
        } finally {
            stopAllStudioAudioPreviews();
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

function setupAgoraLiveEngine() {
    let broadcastTimerInterval = null;
    let broadcastSeconds = 0;
    let activeLiveDocId = null;
    let unsubViewers = null;
    let unsubComments = null;
    let unsubStreamDoc = null;

    const cleanupLiveListeners = () => {
        if (typeof unsubViewers === 'function') { unsubViewers(); unsubViewers = null; }
        if (typeof unsubComments === 'function') { unsubComments(); unsubComments = null; }
        if (typeof unsubStreamDoc === 'function') { unsubStreamDoc(); unsubStreamDoc = null; }
    };

    const engine = {
        isBroadcasting: false,
        startBroadcast: async function () {
            stopAllStudioAudioPreviews();
            const activeAuthUser = firebase.auth().currentUser || currentUser;
            if (!activeAuthUser) {
                showToast('Please sign in first to go live!', 'error');
                return;
            }
            const titleEl = document.getElementById('liveStreamTitleInput');
            const aspectRatio = document.getElementById('liveAspectRatioSelect')?.value || '16:9';
            const liveTitle = (titleEl?.value || `${activeAuthUser.displayName || 'Creator'} Live Stream`).trim();
            const flaggedTitle = containsNSFWText(liveTitle);

            try {
                const isPortrait = aspectRatio === '9:16';
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: {
                        width: { ideal: isPortrait ? 720 : 1280 },
                        height: { ideal: isPortrait ? 1280 : 720 },
                        aspectRatio: isPortrait ? 9 / 16 : 16 / 9
                    },
                    audio: true
                });
                localStream = stream;

                const videoEl = document.getElementById('agoraLocalPreviewVideo');
                if (videoEl) {
                    videoEl.srcObject = stream;
                    videoEl.play().catch(() => {});
                }

                let thumbnailUrl = '';
                const thumbFile = document.getElementById('liveThumbnailFileInput')?.files?.[0] || null;
                if (thumbFile) {
                    thumbnailUrl = await uploadFileToStorage(thumbFile, 'live_thumbnails');
                }

                const publisher = getActivePublisherIdentity(activeAuthUser);
                const liveDocRef = await db.collection('liveStreams').add({
                    title: sanitizeHTML(liveTitle),
                    aspectRatio,
                    thumbnailUrl: safeUrl(thumbnailUrl, ''),
                    hostEmail: publisher.email,
                    hostName: publisher.name,
                    hostAvatar: publisher.avatar,
                    channelId: publisher.channelId,
                    viewersCount: 1,
                    likesCount: 0,
                    commentsCount: 0,
                    isLive: true,
                    // Auto-hide immediately when stream starts (Admin can unhide)
                    isHidden: true,
                    moderationStatus: flaggedTitle ? 'flagged_auto_hidden' : 'live_auto_hidden',
                    hiddenBy: flaggedTitle ? 'system_nsfw' : 'live_start_guard',
                    startedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                activeLiveDocId = liveDocRef.id;
                this.isBroadcasting = true;

                if (flaggedTitle) {
                    await _zynqraRecordAutoHiddenContent('liveStreams', activeLiveDocId, 'NSFW live title');
                }

                const viewerKey = (activeAuthUser.uid || publisher.email || 'host').replace(/[^a-zA-Z0-9_-]/g, '_');
                await liveDocRef.collection('viewers').doc(viewerKey).set({
                    name: publisher.name,
                    avatar: publisher.avatar || '',
                    role: 'host',
                    joinedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {});

                document.getElementById('startAgoraLiveBtn')?.classList.add('hidden');
                document.getElementById('stopAgoraLiveBtn')?.classList.remove('hidden');
                document.getElementById('agoraLiveEngagementPanel')?.classList.remove('hidden');

                unsubViewers = liveDocRef.collection('viewers').onSnapshot((snap) => {
                    const listEl = document.getElementById('liveViewersList');
                    const countEl = document.getElementById('liveViewerCountBadge');
                    if (countEl) countEl.textContent = String(snap.size);
                    if (listEl) {
                        const items = [];
                        snap.forEach(doc => {
                            const v = doc.data() || {};
                            items.push(`<div class="truncate">${sanitizeHTML(v.name || 'Viewer')}</div>`);
                        });
                        listEl.innerHTML = items.join('') || '<div class="text-gray-500">No viewers yet</div>';
                    }
                }, () => {});

                unsubStreamDoc = liveDocRef.onSnapshot((snap) => {
                    const d = snap.data() || {};
                    const likesEl = document.getElementById('liveLikesCountText');
                    if (likesEl) likesEl.textContent = String(d.likesCount || 0);
                }, () => {});

                unsubComments = liveDocRef.collection('comments').orderBy('createdAt', 'desc').limit(50).onSnapshot((snap) => {
                    const feedEl = document.getElementById('liveCommentsFeed');
                    if (!feedEl) return;
                    const rows = [];
                    snap.forEach(doc => {
                        const c = doc.data() || {};
                        rows.push(`<div class="bg-black/50 rounded-lg px-2.5 py-1.5"><span class="font-bold text-cyan-400">${sanitizeHTML(c.authorName || 'User')}:</span> <span>${sanitizeHTML(c.text || '')}</span></div>`);
                    });
                    feedEl.innerHTML = rows.join('') || '<div class="text-gray-500">No live comments yet</div>';
                }, () => {});

                broadcastSeconds = 0;
                const timerEl = document.getElementById('liveBroadcastTimer');
                broadcastTimerInterval = setInterval(() => {
                    broadcastSeconds++;
                    const hrs = String(Math.floor(broadcastSeconds / 3600)).padStart(2, '0');
                    const mins = String(Math.floor((broadcastSeconds % 3600) / 60)).padStart(2, '0');
                    const secs = String(broadcastSeconds % 60).padStart(2, '0');
                    if (timerEl) timerEl.textContent = `${hrs}:${mins}:${secs}`;
                }, 1000);

                showToast('Live started & auto-hidden for review.');
            } catch (err) {
                showToast('Could not access camera/microphone: ' + sanitizeHTML(err.message), 'error');
            }
        },
        sendLike: async function () {
            if (!activeLiveDocId) return;
            await db.collection('liveStreams').doc(activeLiveDocId).update({
                likesCount: firebase.firestore.FieldValue.increment(1)
            }).catch(() => {});
        },
        sendComment: async function () {
            if (!activeLiveDocId) return;
            const input = document.getElementById('liveCommentInput');
            const text = (input?.value || '').trim();
            if (!text) return;
            if (containsNSFWText(text)) {
                showToast('Comment blocked by NSFW filter.', 'error');
                return;
            }
            const activeAuthUser = firebase.auth().currentUser || currentUser;
            const publisher = activeAuthUser ? getActivePublisherIdentity(activeAuthUser) : { name: 'Viewer' };
            await db.collection('liveStreams').doc(activeLiveDocId).collection('comments').add({
                authorName: publisher.name,
                text: sanitizeHTML(text),
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
            if (input) input.value = '';
        },
        stopBroadcast: async function () {
            cleanupLiveListeners();
            if (broadcastTimerInterval) {
                clearInterval(broadcastTimerInterval);
                broadcastTimerInterval = null;
            }
            if (localStream) {
                localStream.getTracks().forEach(track => track.stop());
                localStream = null;
            }
            const videoEl = document.getElementById('agoraLocalPreviewVideo');
            if (videoEl) videoEl.srcObject = null;

            if (activeLiveDocId) {
                await db.collection('liveStreams').doc(activeLiveDocId).update({
                    isLive: false,
                    endedAt: firebase.firestore.FieldValue.serverTimestamp()
                }).catch(() => {});
                activeLiveDocId = null;
            }

            this.isBroadcasting = false;
            document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
            document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
            document.getElementById('agoraLiveEngagementPanel')?.classList.add('hidden');
            showToast('Live stream ended.');
        }
    };

    window.ZynqraLiveEngine = engine;
}

// =========================================================================
// AUTO-INIT & HOOKS (SINGLE ACTIVE TAB + NO COURSE TAB + NEXT BUTTON)
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    _zynqraBindAudioPreviewStoppers();
    _zynqraEnsureCourseTabAndNextHandler();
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
        if (pageId === 'upload') {
            setTimeout(() => {
                _zynqraEnsureCourseTabAndNextHandler();
            }, 60);
        }
        return res;
    };
}
