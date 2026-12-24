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

let _zynqraActiveStudioAudio = null;
let _zynqraCurrentStudioMode = 'video';
let _zynqraPublishingGuard = false;
const _zynqraAudioContexts = new Set();

(function _zynqraTrackAudioContexts() {
    if (window._zynqraAudioCtxHooked) return;
    window._zynqraAudioCtxHooked = true;
    const OrigCtx = window.AudioContext || window.webkitAudioContext;
    if (!OrigCtx) return;
    const WrappedCtx = function (...args) {
        const ctx = new OrigCtx(...args);
        _zynqraAudioContexts.add(ctx);
        return ctx;
    };
    WrappedCtx.prototype = OrigCtx.prototype;
    try {
        window.AudioContext = WrappedCtx;
        if (window.webkitAudioContext) window.webkitAudioContext = WrappedCtx;
    } catch (_) {}
})();

function stopAllStudioAudioPreviews() {
    try {
        if (_zynqraActiveStudioAudio) {
            _zynqraActiveStudioAudio.pause();
            _zynqraActiveStudioAudio.currentTime = 0;
            try { URL.revokeObjectURL(_zynqraActiveStudioAudio.src); } catch (_) {}
            _zynqraActiveStudioAudio.removeAttribute('src');
            _zynqraActiveStudioAudio = null;
        }
    } catch (_) {}

    document.querySelectorAll('audio').forEach((el) => {
        try {
            el.pause();
            el.currentTime = 0;
            el.muted = true;
            el.removeAttribute('src');
            el.load();
        } catch (_) {}
    });

    document.querySelectorAll('video').forEach((vid) => {
        if (vid.id === 'agoraLocalPreviewVideo') return;
        try {
            vid.pause();
            vid.muted = true;
            vid.currentTime = 0;
        } catch (_) {}
    });

    _zynqraAudioContexts.forEach((ctx) => {
        try {
            if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
                ctx.suspend().catch(() => {});
            }
        } catch (_) {}
    });
}
window.stopAllStudioAudioPreviews = stopAllStudioAudioPreviews;

function _zynqraBindAudioPreviewStoppers() {
    const scope = document.getElementById('page-upload') || document;
    if (scope.dataset.zynqraAudioGuardBound) return;
    scope.dataset.zynqraAudioGuardBound = '1';

    scope.addEventListener('change', (e) => {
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

    document.addEventListener('click', (e) => {
        const btn = e.target.closest('button, a, [data-studio-mode], [data-action="back"]');
        if (!btn) return;
        const txt = (btn.textContent || '').toLowerCase();
        if (
            btn.hasAttribute('data-studio-mode') ||
            txt.includes('cancel') ||
            txt.includes('back') ||
            txt.includes('clear') ||
            txt.includes('reset') ||
            txt.includes('change media')
        ) {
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
                try { URL.revokeObjectURL(url); } catch (_) {}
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

function _zynqraSafeUrl(u, fallback = '') {
    if (typeof window.safeUrl === 'function') return window.safeUrl(u, fallback);
    return _zynqraIsSafeMediaUrl(u) ? String(u).trim() : fallback;
}

function _zynqraSanitize(str) {
    if (typeof window.sanitizeHTML === 'function') return window.sanitizeHTML(str ?? '');
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// =========================================================================
// AUTO-HIDE & ADMIN MODERATION BRIDGE (Firebase + Cloudflare Worker Hook)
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
                severity: 'high',
                title: 'NSFW / Porn Content Auto-Hidden',
                message: `${modPayload.ownerEmail || 'User'} tried to publish ${collectionName}: ${reason}`,
                collectionName,
                docId: modPayload.docId,
                ownerEmail: modPayload.ownerEmail,
                status: 'open',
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
            isFlagged: false,
            moderationStatus: 'approved_by_admin',
            adminNote: _zynqraSanitize(adminNote),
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
            isFlagged: true,
            moderationStatus: 'hidden_by_admin',
            moderationReason: reason,
            hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Content hidden by Admin.', 'success');
        return true;
    },
    async reportContent(videoId, reason = 'Policy violation') {
        if (typeof window.reportZynqraVideo === 'function') {
            return window.reportZynqraVideo(videoId, reason);
        }
        return false;
    }
};

// Anti-tamper 10-report auto-hide (idempotent per reporter + video)
if (typeof window.reportZynqraVideo !== 'function') {
    window.reportZynqraVideo = async function (videoId, reason = 'Policy violation') {
        const cleanId = String(videoId || '').trim();
        if (!cleanId || typeof db === 'undefined') return false;
        const authEmail = String(
            window.currentUser?.email || firebase.auth?.()?.currentUser?.email || ''
        ).toLowerCase().trim();
        if (!authEmail) {
            if (typeof showToast === 'function') showToast('Please sign in to report.', 'error');
            return false;
        }

        const cleanReason = _zynqraSanitize(reason || 'Policy violation').slice(0, 200);
        const videoRef = db.collection('videos').doc(cleanId);
        const reportDocId = authEmail.replace(/[^a-z0-9._-]/g, '_');
        const reportRef = videoRef.collection('reports').doc(reportDocId);

        let newCount = 0;
        let shouldHide = false;
        let ownerEmail = '';
        let alreadyReported = false;

        await db.runTransaction(async (tx) => {
            const existingReport = await tx.get(reportRef);
            const snap = await tx.get(videoRef);
            const data = snap.exists ? (snap.data() || {}) : {};
            ownerEmail = String(data.uploaderEmail || data.email || '').toLowerCase().trim();
            const prevCount = Number(data.reportsCount || 0);

            if (existingReport.exists) {
                alreadyReported = true;
                newCount = prevCount;
                return;
            }

            newCount = prevCount + 1;
            shouldHide = newCount >= 10;

            tx.set(reportRef, {
                reporterEmail: authEmail,
                reason: cleanReason,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            tx.set(videoRef, {
                reportsCount: newCount,
                ...(shouldHide ? { isFlagged: true, isHidden: true, status: 'hidden_by_reports', moderationStatus: 'hidden_by_reports' } : {})
            }, { merge: true });
        });

        if (alreadyReported) {
            if (typeof showToast === 'function') showToast('You already reported this video.', 'info');
            return true;
        }

        if (shouldHide) {
            await db.collection('adminAlerts').add({
                type: '10_reports_review',
                videoId: cleanId,
                creatorEmail: ownerEmail,
                reportsCount: newCount,
                reason: cleanReason,
                status: 'open',
                read: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
            if (typeof showToast === 'function') showToast('Video reached 10 reports: auto-hidden & sent to Admin.', 'warning');
        } else if (typeof showToast === 'function') {
            showToast(`Report submitted (${newCount}/10).`, 'success');
        }
        return true;
    };
}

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

function _zynqraSyncDirectPostButtons() {
    const isPostMode = _zynqraCurrentStudioMode === 'post';
    const uploadPage = document.getElementById('page-upload') || document;
    const candidates = Array.from(uploadPage.querySelectorAll('button'));

    candidates.forEach((btn) => {
        if (btn.id === 'publishCommunityPostBtn') return;
        const txt = (btn.textContent || '').trim().toLowerCase();
        const isNextBtn = txt.includes('next') || btn.dataset.zynqraDirectPost === '1';
        if (!isNextBtn) return;

        if (isPostMode) {
            btn.dataset.zynqraDirectPost = '1';
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.style.backgroundColor = '#1877f2';
            btn.style.color = '#ffffff';
            btn.innerHTML = 'Post';
        } else if (btn.dataset.zynqraDirectPost === '1') {
            btn.innerHTML = 'Next →';
            btn.style.backgroundColor = '';
            btn.style.color = '';
        }
    });
}

function _zynqraSyncNextButtonState() {
    _zynqraSyncDirectPostButtons();
    if (_zynqraCurrentStudioMode === 'post') return;
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    const nextBtn = Array.from(uploadPage.querySelectorAll('button')).find(b => (b.textContent || '').toLowerCase().includes('next'));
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

    if (!uploadPage.dataset.zynqraDirectWired) {
        uploadPage.dataset.zynqraDirectWired = '1';
        uploadPage.addEventListener('click', (e) => {
            const btn = e.target.closest('button, label');
            if (!btn) return;
            const txt = (btn.textContent || '').trim().toLowerCase();

            if (btn.dataset.zynqraDirectPost === '1' || (_zynqraCurrentStudioMode === 'post' && txt.includes('next'))) {
                e.preventDefault();
                e.stopPropagation();
                stopAllStudioAudioPreviews();
                window.publishCommunityPost();
                return;
            }

            if (txt.includes('choose from gallery') || txt.includes('select a video')) {
                const targetInput = _zynqraCurrentStudioMode === 'post'
                    ? (document.getElementById('communityPostImageInput') || document.getElementById('videoFileInput'))
                    : document.getElementById('videoFileInput');
                if (targetInput) {
                    e.preventDefault();
                    targetInput.click();
                }
                return;
            }

            if (txt.includes('cover') && !txt.includes('publish')) {
                const thumbInput = _zynqraCurrentStudioMode === 'live'
                    ? (document.getElementById('liveThumbnailFileInput') || document.getElementById('thumbnailFileInput'))
                    : document.getElementById('thumbnailFileInput');
                if (thumbInput) {
                    e.preventDefault();
                    thumbInput.click();
                }
                return;
            }

            if (txt.includes('next') && _zynqraCurrentStudioMode !== 'post') {
                e.preventDefault();
                e.stopPropagation();
                stopAllStudioAudioPreviews();
                const form = document.getElementById('uploadForm');
                if (form) {
                    form.classList.remove('hidden');
                    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    document.getElementById('videoTitleInput')?.focus();
                }
            }
        }, true);
    }

    const vInput = document.getElementById('videoFileInput');
    if (vInput && !vInput.dataset.zynqraNextSync) {
        vInput.dataset.zynqraNextSync = '1';
        vInput.addEventListener('change', () => {
            stopAllStudioAudioPreviews();
            _zynqraSyncNextButtonState();
            const form = document.getElementById('uploadForm');
            if (form && vInput.files && vInput.files.length > 0 && _zynqraCurrentStudioMode !== 'post') {
                form.classList.remove('hidden');
            }
        });
    }

    _zynqraSyncNextButtonState();
}

function renderStudioModeUI(mode) {
    stopAllStudioAudioPreviews();
    const safeMode = mode === 'course' ? 'video' : mode;
    _zynqraCurrentStudioMode = safeMode;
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
            <div class="bg-dark-800/95 border border-brand-purple/40 rounded-2xl p-5 space-y-4 shadow-xl">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="text-white font-bold text-base flex items-center space-x-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
                        <span>Agora Live Broadcast Studio</span>
                    </h4>
                    <div class="flex items-center gap-2">
                        <select id="liveAspectRatioSelect" class="bg-dark-900 border border-white/15 rounded-full px-3 py-1 text-xs text-white focus:outline-none focus:border-brand-cyan">
                            <option value="16:9" selected>16:9 Landscape</option>
                            <option value="9:16">9:16 Portrait</option>
                        </select>
                        <span id="liveBroadcastTimer" class="text-xs font-mono bg-dark-900 px-3 py-1 rounded-full text-brand-cyan border border-brand-cyan/30">00:00:00</span>
                    </div>
                </div>

                <input id="liveStreamTitleInput" type="text" placeholder="Enter your live stream title..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-cyan">

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label class="flex items-center space-x-2 text-xs text-gray-300 bg-dark-900 border border-white/10 px-3.5 py-2.5 rounded-xl cursor-pointer hover:border-brand-cyan/50">
                        <i class="fa-regular fa-image text-brand-cyan"></i>
                        <span id="liveThumbnailFileLabel">Live Thumbnail Cover</span>
                        <input id="liveThumbnailFileInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <input id="liveThumbnailUrlInput" type="url" placeholder="Or paste Live Thumbnail URL..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-brand-cyan">
                </div>

                <img id="liveThumbnailPreviewImg" class="hidden w-full aspect-video object-cover rounded-xl border border-white/10 bg-black">

                <div id="agoraCameraFrame" class="relative w-full max-w-2xl mx-auto aspect-video bg-black rounded-xl overflow-hidden border border-white/10 transition-all duration-300">
                    <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
                </div>

                <div id="agoraLivePlaceholder" class="text-center text-gray-400 text-xs py-2">
                    <i class="fa-solid fa-video mr-1.5 text-brand-cyan"></i>
                    Stream starts hidden (Admin review required to unhide).
                </div>

                <div class="flex flex-wrap gap-3">
                    <button id="startAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.startBroadcast()" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-pink-600 text-white font-bold text-xs shadow-lg cursor-pointer hover:opacity-95 transition">
                        <i class="fa-solid fa-tower-broadcast mr-1.5"></i> Start Live Stream
                    </button>
                    <button id="stopAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.stopBroadcast()" class="hidden px-5 py-2.5 rounded-xl bg-dark-700 hover:bg-dark-600 text-white font-bold text-xs cursor-pointer transition">
                        <i class="fa-solid fa-stop mr-1.5 text-red-400"></i> End Stream
                    </button>
                </div>

                <div id="agoraLiveEngagementPanel" class="hidden grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-white/10">
                    <div class="bg-dark-900/90 border border-white/10 rounded-xl p-3.5 space-y-2.5">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-bold text-white flex items-center gap-1.5">
                                <i class="fa-solid fa-users text-brand-cyan"></i> Viewers
                            </span>
                            <span id="liveViewerCountBadge" class="text-xs font-mono text-brand-cyan">0</span>
                        </div>
                        <div id="liveViewersList" class="space-y-2 max-h-48 overflow-y-auto text-xs text-gray-300"></div>
                    </div>

                    <div class="lg:col-span-2 bg-dark-900/90 border border-white/10 rounded-xl p-3.5 space-y-3">
                        <div class="flex items-center justify-between">
                            <span class="text-xs font-bold text-white">Live Chat & Reactions</span>
                            <button id="liveSendLikeBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendLike()" class="px-3 py-1 rounded-full bg-pink-600/20 border border-pink-500/40 text-pink-300 text-xs font-bold cursor-pointer hover:bg-pink-600/30">
                                <i class="fa-solid fa-heart mr-1"></i> <span id="liveLikesCountText">0</span>
                            </button>
                        </div>
                        <div id="liveCommentsFeed" class="space-y-2 max-h-40 overflow-y-auto text-xs text-gray-200"></div>
                        <div class="flex gap-2">
                            <input id="liveCommentInput" type="text" placeholder="Write a live comment..." class="flex-1 bg-dark-800 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-brand-cyan">
                            <button id="liveSendCommentBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendComment()" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-bold text-xs cursor-pointer">
                                Send
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const ratioSelect = document.getElementById('liveAspectRatioSelect');
        const camFrame = document.getElementById('agoraCameraFrame');
        const applyRatio = () => {
            if (!camFrame || !ratioSelect) return;
            if (ratioSelect.value === '9:16') {
                camFrame.classList.remove('aspect-video', 'max-w-2xl');
                camFrame.classList.add('aspect-[9/16]', 'max-w-sm');
            } else {
                camFrame.classList.remove('aspect-[9/16]', 'max-w-sm');
                camFrame.classList.add('aspect-video', 'max-w-2xl');
            }
        };
        if (ratioSelect) ratioSelect.onchange = applyRatio;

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
        const activeAuthUser = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || currentUser;
        const pub = activeAuthUser ? getActivePublisherIdentity(activeAuthUser) : { name: 'Sadhin Islam Ayaan', avatar: 'https://picsum.photos/seed/user/100/100' };

        studioContainer.innerHTML = `
            <div class="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-xl mx-auto">
                <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <img src="${_zynqraSafeUrl(pub.avatar, 'https://picsum.photos/seed/user/100/100')}" class="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" alt="">
                        <div class="min-w-0">
                            <div class="text-sm font-bold text-slate-900 truncate">${pub.name}</div>
                            <select id="communityPostVisibilitySelect" class="mt-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md px-2 py-0.5 focus:outline-none">
                                <option value="followers_only" selected>Followers Only</option>
                                <option value="public">Public</option>
                            </select>
                        </div>
                    </div>
                    <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-4 py-1.5 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] text-white font-bold text-xs cursor-pointer transition shrink-0">
                        Post
                    </button>
                </div>

                <div class="p-4 space-y-3">
                    <textarea id="communityPostTextInput" rows="3" placeholder="Caption লিখুন..." class="w-full bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"></textarea>

                    <label class="block cursor-pointer group">
                        <div id="communityPostDropzone" class="w-full aspect-[4/5] max-h-[420px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center overflow-hidden relative group-hover:border-[#1877f2] transition">
                            <img id="communityPostPreviewImg" class="hidden w-full h-full object-cover" alt="">
                            <div id="communityPostEmptyState" class="text-center p-4 space-y-1.5">
                                <i class="fa-regular fa-image text-2xl text-[#1877f2]"></i>
                                <div id="communityPostImageLabel" class="text-xs font-semibold text-slate-700">ফটো সিলেক্ট করুন (ছবির মতো পোস্ট)</div>
                                <div class="text-[11px] text-slate-400">শুধু যারা ফলো করবে তারা দেখতে পারবে</div>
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
                const lbl = document.getElementById('communityPostImageLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('communityPostPreviewImg');
                const empty = document.getElementById('communityPostEmptyState');
                if (prev) {
                    prev.src = URL.createObjectURL(f);
                    prev.classList.remove('hidden');
                }
                if (empty) empty.classList.add('hidden');
            };
        }
    } else {
        studioContainer.innerHTML = '';
    }

    _zynqraSyncDirectPostButtons();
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
        showToast('NSFW / Prohibited text blocked & auto-hidden!', 'error');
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
            title: _zynqraSanitize(title),
            description: _zynqraSanitize(description),
            price: Number.isFinite(price) ? price : 0,
            currency: 'BDT',
            visibility: 'private',
            bannerUrl: _zynqraSafeUrl(bannerUrl, ''),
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
        showToast('Failed to publish course: ' + _zynqraSanitize(err.message), 'error');
    }
};

window.publishCommunityPost = async function () {
    stopAllStudioAudioPreviews();
    if (_zynqraPublishingGuard) return;
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in first!', 'error');
        return;
    }

    const textEl = document.getElementById('communityPostTextInput') || document.getElementById('postCaptionInput');
    const imgEl = document.getElementById('communityPostImageInput') || document.getElementById('videoFileInput');
    const visEl = document.getElementById('communityPostVisibilitySelect');
    const postText = (textEl?.value || '').trim();
    const imgFile = imgEl?.files?.[0] || null;
    const visibility = visEl?.value === 'public' ? 'public' : 'followers_only';
    const followersOnly = visibility === 'followers_only';

    if (!postText && !imgFile) {
        showToast('Caption লিখুন অথবা ফটো সিলেক্ট করুন!', 'error');
        return;
    }

    _zynqraPublishingGuard = true;
    try {
        let flaggedNSFW = containsNSFWText(postText);
        let nsfwReason = flaggedNSFW ? 'NSFW post text' : '';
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
                    if (scanImageElementForNSFW(tempImg)) {
                        flaggedNSFW = true;
                        nsfwReason = nsfwReason || 'NSFW post image';
                    }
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
            content: _zynqraSanitize(postText),
            imageUrl: _zynqraSafeUrl(imageUrl, ''),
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

        const docRef = await db.collection('posts').add(postPayload);
        if (flaggedNSFW) {
            await _zynqraRecordAutoHiddenContent('posts', docRef.id, nsfwReason || 'NSFW post');
            showToast('Post auto-hidden & Admin notified.', 'error');
            return;
        }

        if (textEl) textEl.value = '';
        if (imgEl) imgEl.value = '';
        const prev = document.getElementById('communityPostPreviewImg');
        const empty = document.getElementById('communityPostEmptyState');
        if (prev) {
            prev.src = '';
            prev.classList.add('hidden');
        }
        if (empty) empty.classList.remove('hidden');
        const lbl = document.getElementById('communityPostImageLabel');
        if (lbl) lbl.textContent = 'ফটো সিলেক্ট করুন (ছবির মতো পোস্ট)';
        showToast(followersOnly ? 'Followers-only photo post published!' : 'Public photo post published!');
        switchPage('home');
    } catch (err) {
        showToast('Failed to publish post: ' + _zynqraSanitize(err.message), 'error');
    } finally {
        _zynqraPublishingGuard = false;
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

    // 1. Primary: Cloudinary (unsigned Zynqra_unsigned)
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

    // 2. Secondary: Cloudflare R2 Presigned Worker
    const safeFileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectKey = `${folder}/${safeFileName}`;

    if (ZYNQRA_CLOUD_UPLOAD_WORKER && ZYNQRA_CLOUD_UPLOAD_WORKER.startsWith('https://')) {
        try {
            if (onProgress) onProgress(5);
            const presignRes = await fetch(ZYNQRA_CLOUD_UPLOAD_WORKER, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    key: objectKey,
                    contentType: contentType,
                    fileName: file.name,
                    folder: folder
                })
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
                                const pct = Math.min(98, Math.max(8, Math.round((e.loaded / e.total) * 100)));
                                onProgress(pct);
                            }
                        };

                        xhr.onload = () => {
                            if (xhr.status >= 200 && xhr.status < 300) {
                                if (onProgress) onProgress(100);
                                resolve();
                            } else {
                                reject(new Error(`Cloudflare R2 PUT failed with status ${xhr.status}`));
                            }
                        };

                        xhr.onerror = () => reject(new Error('Network error uploading to Cloudflare R2'));
                        xhr.send(file);
                    });

                    if (publicUrl && _zynqraIsSafeMediaUrl(publicUrl)) {
                        return publicUrl;
                    }
                    if (presignData.publicBaseUrl) {
                        return `${String(presignData.publicBaseUrl).replace(/\/+$/, '')}/${objectKey}`;
                    }
                }
            }
        } catch (r2Err) {}
    }

    // 3. Last fallback: Firebase Storage
    return new Promise((resolve, reject) => {
        const storageRef = storage.ref(`${folder}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`);
        const uploadTask = storageRef.put(file);

        uploadTask.on(
            'state_changed',
            (snapshot) => {
                const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                if (onProgress) onProgress(Math.round(progress));
            },
            (error) => reject(error),
            async () => {
                try {
                    const downloadURL = await uploadTask.snapshot.ref.getDownloadURL();
                    resolve(downloadURL);
                } catch (err) {
                    reject(err);
                }
            }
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
        if (_zynqraPublishingGuard || !checkRateLimit(800)) return;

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

        _zynqraPublishingGuard = true;
        const submitBtn = uploadForm.querySelector('button[type="submit"]');
        const progressWrapper = document.getElementById('uploadProgressWrapper');
        const progressBar = document.getElementById('uploadProgressBar');
        const progressText = document.getElementById('uploadProgressText');

        if (submitBtn) submitBtn.disabled = true;
        if (progressWrapper) progressWrapper.classList.remove('hidden');

        try {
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

            const activeModeBtn = document.querySelector('[data-studio-mode].active');
            const selectedMode = activeModeBtn?.getAttribute('data-studio-mode') || _zynqraCurrentStudioMode || 'video';

            const videoUrl = await uploadFileToStorage(videoFile, 'videos', (pct) => {
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressText) progressText.textContent = `${pct}%`;
            });

            let soundUrl = '';
            if (soundFile) {
                soundUrl = await uploadFileToStorage(soundFile, 'sounds');
            }

            let thumbnailUrl = '';
            if (thumbnailFile) {
                thumbnailUrl = await uploadFileToStorage(thumbnailFile, 'thumbnails');
            } else {
                thumbnailUrl = `https://picsum.photos/seed/${Date.now()}/640/360`;
            }

            const publisher = getActivePublisherIdentity(activeAuthUser);
            const cleanTitle = _zynqraSanitize(rawTitle);
            const cleanCategory = getSafeVideoCategory(rawCategory);
            const isShortFlag = selectedMode === 'short';

            const videoDoc = {
                title: cleanTitle,
                category: cleanCategory,
                videoUrl: _zynqraSafeUrl(videoUrl, ''),
                soundUrl: _zynqraSafeUrl(soundUrl, ''),
                thumbnailUrl: _zynqraSafeUrl(thumbnailUrl, `https://picsum.photos/seed/${Date.now()}/640/360`),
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
            };

            const docRef = await db.collection('videos').add(videoDoc);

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
                showToast('Upload auto-hidden & Admin notified.', 'error');
                return;
            }

            showToast(isShortFlag ? 'Short published successfully!' : 'Video published successfully!');
            switchPage(isShortFlag ? 'shorts' : 'home');
        } catch (err) {
            showToast('Upload failed: ' + _zynqraSanitize(err.message), 'error');
        } finally {
            stopAllStudioAudioPreviews();
            _zynqraPublishingGuard = false;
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

                const camFrame = document.getElementById('agoraCameraFrame');
                if (camFrame) {
                    if (isPortrait) {
                        camFrame.classList.remove('aspect-video', 'max-w-2xl');
                        camFrame.classList.add('aspect-[9/16]', 'max-w-sm');
                    } else {
                        camFrame.classList.remove('aspect-[9/16]', 'max-w-sm');
                        camFrame.classList.add('aspect-video', 'max-w-2xl');
                    }
                }

                const videoEl = document.getElementById('agoraLocalPreviewVideo');
                const placeholderEl = document.getElementById('agoraLivePlaceholder');
                if (videoEl) {
                    videoEl.srcObject = stream;
                    videoEl.play().catch(() => {});
                }
                if (placeholderEl) placeholderEl.classList.add('hidden');

                let thumbnailUrl = '';
                const thumbFile = document.getElementById('liveThumbnailFileInput')?.files?.[0] || document.getElementById('thumbnailFileInput')?.files?.[0] || null;
                const thumbUrlInput = (document.getElementById('liveThumbnailUrlInput')?.value || '').trim();
                if (thumbFile) {
                    thumbnailUrl = await uploadFileToStorage(thumbFile, 'live_thumbnails');
                } else if (thumbUrlInput) {
                    thumbnailUrl = _zynqraSafeUrl(thumbUrlInput, '');
                }

                const publisher = getActivePublisherIdentity(activeAuthUser);
                const liveDocRef = await db.collection('liveStreams').add({
                    title: _zynqraSanitize(liveTitle),
                    aspectRatio,
                    thumbnailUrl: _zynqraSafeUrl(thumbnailUrl, ''),
                    hostEmail: publisher.email,
                    hostName: publisher.name,
                    hostAvatar: publisher.avatar,
                    channelId: publisher.channelId,
                    viewersCount: 1,
                    likesCount: 0,
                    commentsCount: 0,
                    isLive: true,
                    isHidden: true,
                    moderationStatus: flaggedTitle ? 'flagged_auto_hidden' : 'live_hidden_auto',
                    hiddenBy: flaggedTitle ? 'system_nsfw' : 'auto_live_guard',
                    startedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                activeLiveDocId = liveDocRef.id;
                this.isBroadcasting = true;

                const viewerKey = (activeAuthUser.uid || publisher.email || 'host').replace(/[^a-zA-Z0-9_-]/g, '_');
                await liveDocRef.collection('viewers').doc(viewerKey).set({
                    name: publisher.name,
                    avatar: publisher.avatar || '',
                    role: 'host',
                    joinedAt: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true }).catch(() => {});

                if (flaggedTitle) {
                    await _zynqraRecordAutoHiddenContent('liveStreams', activeLiveDocId, 'NSFW live title');
                }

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
                            const avatarHtml = v.avatar
                                ? `<img src="${_zynqraSafeUrl(v.avatar, '')}" class="w-6 h-6 rounded-full object-cover">`
                                : `<div class="w-6 h-6 rounded-full bg-brand-cyan/20 text-brand-cyan flex items-center justify-center text-[10px] font-bold">${(v.name || 'U')[0]}</div>`;
                            items.push(`<div class="flex items-center gap-2">${avatarHtml}<span class="truncate">${_zynqraSanitize(v.name || 'Viewer')}</span></div>`);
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
                        rows.push(`<div class="bg-dark-800/80 rounded-lg px-2.5 py-1.5"><span class="font-bold text-brand-cyan">${_zynqraSanitize(c.authorName || 'User')}:</span> <span>${_zynqraSanitize(c.text || '')}</span></div>`);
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

                showToast('Live started in auto-hidden mode. Admin can unhide.', 'warning');
            } catch (err) {
                showToast('Could not access camera/microphone: ' + _zynqraSanitize(err.message), 'error');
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
                text: _zynqraSanitize(text),
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            }).catch(() => {});
            if (input) input.value = '';
        },
        stopBroadcast: async function () {
            cleanupLiveListeners();
            stopAllStudioAudioPreviews();
            if (broadcastTimerInterval) {
                clearInterval(broadcastTimerInterval);
                broadcastTimerInterval = null;
            }
            if (localStream) {
                localStream.getTracks().forEach(track => track.stop());
                localStream = null;
            }
            const videoEl = document.getElementById('agoraLocalPreviewVideo');
            const placeholderEl = document.getElementById('agoraLivePlaceholder');
            if (videoEl) videoEl.srcObject = null;
            if (placeholderEl) placeholderEl.classList.remove('hidden');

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
// AUTO-INIT & HOOKS (SINGLE ACTIVE TAB + NO COURSE TAB + DIRECT POST)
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
                _zynqraSyncDirectPostButtons();
            }, 60);
        }
        return res;
    };
}
