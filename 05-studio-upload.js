// =========================================================================
// 05-studio-upload.js - Creator Studio, Cloudinary Upload, NSFW & Live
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

// Safe helpers (prevents ReferenceError without breaking globals)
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

// Guard: prevent accidental Firebase Storage (storage/unknown) calls from other scripts
function _zynqraInstallStorageGuard() {
    try {
        if (typeof storage === 'undefined' || !storage || typeof storage.ref !== 'function') return;
        if (storage._zynqraGuarded) return;
        storage._zynqraGuarded = true;

        const origRef = storage.ref.bind(storage);
        storage.ref = function (path) {
            const refObj = origRef(path);
            if (refObj && typeof refObj.put === 'function' && !refObj._zynqraPutGuarded) {
                refObj._zynqraPutGuarded = true;
                refObj.put = function (file) {
                    const mime = String(file && file.type || '').toLowerCase();
                    const isMedia = mime.startsWith('video/') || mime.startsWith('image/') || mime.startsWith('audio/');
                    if (isMedia && typeof uploadToCloudinaryDirect === 'function') {
                        const folder = String(path || 'media').split('/')[0] || 'media';
                        const uploadPromise = uploadToCloudinaryDirect(file, folder);
                        return {
                            then: (res, rej) => uploadPromise.then((url) => ({
                                ref: { getDownloadURL: async () => url }
                            })).then(res, rej),
                            catch: (rej) => uploadPromise.catch(rej),
                            on: (evt, nextCb, errCb, doneCb) => {
                                uploadPromise.then((url) => {
                                    if (typeof doneCb === 'function') doneCb();
                                    if (typeof nextCb === 'function') {
                                        nextCb({
                                            bytesTransferred: file.size || 1,
                                            totalBytes: file.size || 1,
                                            state: 'success',
                                            ref: { getDownloadURL: async () => url }
                                        });
                                    }
                                }).catch((err) => {
                                    if (typeof errCb === 'function') errCb(err);
                                });
                            }
                        };
                    }
                    return {
                        then: (res) => Promise.resolve(res && res({ ref: { getDownloadURL: async () => '' } })),
                        catch: () => Promise.resolve(),
                        on: () => {}
                    };
                };
            }
            return refObj;
        };
    } catch (_) {}
}

let _zynqraActiveStudioAudio = null;
let _zynqraCurrentStudioMode = 'video';
let _zynqraStudioMuted = false;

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

function _zynqraSyncPreviewMediaAudio() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;

    uploadPage.querySelectorAll('video').forEach((vid) => {
        if (vid.id === 'agoraLocalPreviewVideo') return;
        vid.muted = _zynqraStudioMuted;
        if (!_zynqraStudioMuted && vid.src) {
            vid.volume = 1;
            vid.play().catch(() => {});
        }
    });

    if (_zynqraActiveStudioAudio) {
        _zynqraActiveStudioAudio.muted = _zynqraStudioMuted;
        if (!_zynqraStudioMuted) {
            _zynqraActiveStudioAudio.play().catch(() => {});
        } else {
            _zynqraActiveStudioAudio.pause();
        }
    }
}

function _zynqraBindAudioPreviewStoppers() {
    const uploadPage = document.getElementById('page-upload') || document;
    if (uploadPage.dataset.zynqraAudioGuardBound) return;
    uploadPage.dataset.zynqraAudioGuardBound = '1';

    const soundInput = _zynqraEnsureSoundInputExists();
    if (!soundInput.dataset.zynqraSoundWired) {
        soundInput.dataset.zynqraSoundWired = '1';
        soundInput.addEventListener('change', () => {
            const f = soundInput.files?.[0];
            if (!f) return;
            stopAllStudioAudioPreviews();
            const audioUrl = URL.createObjectURL(f);
            const audioEl = new Audio(audioUrl);
            audioEl.loop = true;
            audioEl.dataset.zynqraStudioPreview = '1';
            audioEl.muted = _zynqraStudioMuted;
            _zynqraActiveStudioAudio = audioEl;
            if (!_zynqraStudioMuted) audioEl.play().catch(() => {});
            if (typeof showToast === 'function') showToast(`Sound attached: ${f.name}`);
        });
    }

    uploadPage.addEventListener('click', (e) => {
        const btn = e.target.closest('button, [data-studio-mode], [data-action="back"]');
        if (!btn) return;
        const txt = (btn.textContent || '').trim().toLowerCase();
        const aria = (btn.getAttribute('aria-label') || '').toLowerCase();

        if (txt.includes('add sound') || aria.includes('add sound')) {
            e.preventDefault();
            e.stopPropagation();
            soundInput.click();
            return;
        }

        if (txt.includes('mute') || aria.includes('mute') || btn.id === 'studioMuteBtn' || btn.id === 'mutePreviewBtn') {
            e.preventDefault();
            e.stopPropagation();
            _zynqraStudioMuted = !_zynqraStudioMuted;
            _zynqraSyncPreviewMediaAudio();
            if (typeof showToast === 'function') {
                showToast(_zynqraStudioMuted ? 'Preview muted' : 'Preview sound ON');
            }
            return;
        }

        if (btn.hasAttribute('data-studio-mode') || txt.includes('cancel') || txt.includes('back') || txt.includes('clear') || txt.includes('reset')) {
            stopAllStudioAudioPreviews();
        }
    }, true);

    uploadPage.addEventListener('change', (e) => {
        const target = e.target;
        if (!target || target.tagName !== 'INPUT' || target.type !== 'file') return;
        if (target.id === 'videoFileInput' && target.files?.[0]) {
            const fileUrl = URL.createObjectURL(target.files[0]);
            uploadPage.querySelectorAll('video').forEach((vid) => {
                if (vid.id === 'agoraLocalPreviewVideo') return;
                vid.src = fileUrl;
                vid.muted = _zynqraStudioMuted;
                vid.volume = 1;
                vid.play().catch(() => {});
            });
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
        const safetyTimer = setTimeout(() => done(false), 6000);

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
                try { video.remove(); } catch (_) {}
            };

            video.onloadedmetadata = () => {
                const dur = isFinite(video.duration) && video.duration > 1 ? video.duration : 3;
                const seekNext = () => {
                    if (idx >= sampleTimes.length) {
                        cleanup();
                        done(flagged);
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
                        done(true);
                        return;
                    }
                    seekNext();
                };
                seekNext();
            };

            video.onerror = () => {
                cleanup();
                done(false);
            };
        } catch (_) {
            done(false);
        }
    });
}

function getSafeVideoCategory(rawCat) {
    const allowed = ['gaming', 'tech', 'music', 'education', 'lifestyle', 'entertainment'];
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
    const u = _zynqraGetAuthUser();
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
// AUTO-HIDE, ADMIN NOTIFICATION & 10-USER REPORT SYSTEM (Anti-Hack Guarded)
// =========================================================================
async function _zynqraNotifyModerationEdge(payload) {
    const endpoint = window.ZYNQRA_MODERATION_WORKER || (typeof ZYNQRA_CLOUD_UPLOAD_WORKER !== 'undefined' ? ZYNQRA_CLOUD_UPLOAD_WORKER : '');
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
            await database.collection('moderationQueue').add({
                ...modPayload,
                reviewed: false,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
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

    await _zynqraNotifyModerationEdge(modPayload);
}

window.reportContentByUser = async function (collectionName, docId, reason = 'User report') {
    const activeAuthUser = _zynqraGetAuthUser();
    const database = _zynqraGetDb();
    if (!activeAuthUser) {
        if (typeof showToast === 'function') showToast('Please sign in to report content.', 'error');
        return false;
    }
    if (!collectionName || !docId || !database) return false;
    if (typeof checkRateLimit === 'function' && !checkRateLimit(1500)) return false;

    const reporterId = String(activeAuthUser.uid || activeAuthUser.email || '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!reporterId) return false;

    try {
        const docRef = database.collection(collectionName).doc(docId);
        const reportRef = docRef.collection('reports').doc(reporterId);

        const existing = await reportRef.get();
        if (existing.exists) {
            if (typeof showToast === 'function') showToast('You have already reported this content.', 'error');
            return false;
        }

        await reportRef.set({
            reporterId,
            reporterEmail: activeAuthUser.email || '',
            reason: _zynqraSanitize(String(reason).slice(0, 200)),
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        const allReports = await docRef.collection('reports').get();
        const reportCount = allReports.size;
        await docRef.set({ reportCount }, { merge: true });

        if (reportCount >= 10) {
            await _zynqraRecordAutoHiddenContent(collectionName, docId, `Auto-hidden: ${reportCount} user reports`, { reportCount });
            if (typeof showToast === 'function') showToast('Content auto-hidden after 10 reports.', 'success');
        } else {
            if (typeof showToast === 'function') showToast(`Report submitted (${reportCount}/10).`, 'success');
        }
        return true;
    } catch (err) {
        if (typeof showToast === 'function') showToast('Report failed: ' + err.message, 'error');
        return false;
    }
};

window.ZynqraModeration = {
    async unhideContent(collectionName, docId, adminNote = '') {
        const database = _zynqraGetDb();
        if (!collectionName || !docId || !database) return false;
        const adminUser = _zynqraGetAuthUser();
        await database.collection(collectionName).doc(docId).set({
            isHidden: false,
            moderationStatus: 'approved_by_admin',
            adminNote: _zynqraSanitize(adminNote),
            unhiddenBy: adminUser?.email || 'admin',
            unhiddenAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Content unhidden and restored by Admin.', 'success');
        return true;
    },
    async hideContent(collectionName, docId, reason = 'Manual admin hide') {
        const database = _zynqraGetDb();
        if (!collectionName || !docId || !database) return false;
        await database.collection(collectionName).doc(docId).set({
            isHidden: true,
            moderationStatus: 'hidden_by_admin',
            moderationReason: reason,
            hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Content hidden by Admin.', 'success');
        return true;
    }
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
    return btns.find(b => {
        const txt = (b.textContent || '').toLowerCase();
        return txt.includes('next') || txt.includes('publish post') || txt.includes('direct post') || txt.includes('ডাইরেক্ট পোস্ট');
    });
}

function _zynqraSyncNextButtonState() {
    const nextBtn = _zynqraFindNextButton();
    if (!nextBtn) return;

    if (_zynqraCurrentStudioMode === 'post') {
        nextBtn.textContent = 'Direct Post';
        nextBtn.classList.remove('hidden');
        nextBtn.disabled = false;
        nextBtn.style.backgroundColor = '#1877f2';
        nextBtn.style.color = '#ffffff';
        nextBtn.style.opacity = '1';
        return;
    }

    if (_zynqraCurrentStudioMode === 'live') {
        nextBtn.classList.add('hidden');
        return;
    }

    nextBtn.textContent = 'Next';
    nextBtn.classList.remove('hidden');
    const vInput = document.getElementById('videoFileInput');
    const hasFile = Boolean(vInput && vInput.files && vInput.files.length > 0);
    if (hasFile) {
        nextBtn.disabled = false;
        nextBtn.style.backgroundColor = '#00f2fe';
        nextBtn.style.color = '#090d16';
        nextBtn.style.opacity = '1';
    }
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

// Live Thumbnail placed cleanly below the title input (never clipped at top)
function _zynqraEnsureLiveThumbnailBar() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;

    const existing = document.getElementById('zynqraQuickLiveThumbBar');
    if (_zynqraCurrentStudioMode !== 'live') {
        if (existing) existing.remove();
        return;
    }

    const strayUrl = document.getElementById('liveThumbnailUrlInput');
    if (strayUrl) strayUrl.remove();

    const host = document.getElementById('studioDynamicModeArea') || uploadPage;
    const liveCard = host.querySelector('.bg-dark-800\\/95') || host;
    const titleEl = document.getElementById('liveStreamTitleInput');

    let wrap = existing;
    if (!wrap) {
        wrap = document.createElement('div');
        wrap.id = 'zynqraQuickLiveThumbBar';
        wrap.className = 'my-2 p-3 rounded-xl bg-dark-900/90 border border-white/10 space-y-2';
        wrap.innerHTML = `
            <label class="flex items-center gap-2 text-xs text-gray-200 bg-dark-800 border border-white/10 px-3 py-2.5 rounded-lg cursor-pointer hover:border-brand-cyan/50 transition">
                <i class="fa-regular fa-image text-brand-cyan"></i>
                <span id="liveThumbnailFileLabel">Add Live Thumbnail</span>
                <input id="liveThumbnailFileInput" type="file" accept="image/*" class="hidden">
            </label>
            <img id="liveThumbnailPreviewImg" class="hidden w-full aspect-video object-cover rounded-lg border border-white/10" alt="">
        `;

        if (titleEl && titleEl.parentElement) {
            titleEl.insertAdjacentElement('afterend', wrap);
        } else {
            liveCard.appendChild(wrap);
        }

        const fi = document.getElementById('liveThumbnailFileInput');
        if (fi) {
            fi.onchange = () => {
                const f = fi.files?.[0];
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
    }
    wrap.classList.remove('hidden');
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
            const postHooks = [
                'loadCommunityPosts', 'loadPosts', 'renderPostsFeed', 'renderFollowingFeed',
                'loadFollowingFeed', 'loadProfilePosts', 'loadUserPosts', 'renderProfile', 'loadProfileData'
            ];
            postHooks.forEach((fn) => {
                if (typeof window[fn] === 'function') {
                    try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
                }
            });
        } else {
            const videoHooks = [
                'loadVideos', 'renderHomeFeed', 'loadShorts', 'renderShortsFeed',
                'loadProfileVideos', 'loadProfileShorts', 'renderProfile', 'loadProfileData'
            ];
            videoHooks.forEach((fn) => {
                if (typeof window[fn] === 'function') {
                    try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
                }
            });
        }
    } catch (_) {}
}

function _zynqraOpenGalleryForMode(mode) {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;

    if (mode === 'live') return;

    if (mode === 'post') {
        const postInput = document.getElementById('communityPostImageInput') ||
            uploadPage.querySelector('input[type="file"][accept*="image"]');
        if (postInput) {
            postInput.click();
            return;
        }
    }

    const vidInput = document.getElementById('videoFileInput') ||
        uploadPage.querySelector('input[type="file"][accept*="video"]');
    if (vidInput) vidInput.click();
}

function _zynqraEnsureCourseTabAndNextHandler() {
    const uploadPage = document.getElementById('page-upload');
    if (!uploadPage) return;
    _zynqraBindAudioPreviewStoppers();
    _zynqraEnsureCoverInputExists();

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
                renderStudioModeUI(mode, { openGallery: true });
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

            if (_zynqraCurrentStudioMode === 'post') {
                if (typeof window.publishCommunityPost === 'function') {
                    window.publishCommunityPost();
                }
                return;
            }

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
            stopAllStudioAudioPreviews();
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
                if (_zynqraCurrentStudioMode === 'post') {
                    const postInput = document.getElementById('communityPostImageInput');
                    if (postInput) {
                        e.preventDefault();
                        postInput.click();
                        return;
                    }
                }
                const videoEl = document.getElementById('videoFileInput');
                if (videoEl) {
                    e.preventDefault();
                    videoEl.click();
                }
            } else if (txt.includes('cover') && !txt.includes('publish')) {
                const thumbInput = _zynqraEnsureCoverInputExists();
                e.preventDefault();
                thumbInput.click();
            }
        });
    }

    _zynqraSyncNextButtonState();
}

function renderStudioModeUI(mode, opts = {}) {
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
            <div class="bg-dark-800/95 border border-brand-purple/40 rounded-2xl p-5 space-y-4 shadow-xl overflow-visible">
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

                <div id="agoraCameraFrame" class="relative w-full max-w-2xl mx-auto aspect-video bg-black rounded-xl overflow-hidden border border-white/10 transition-all duration-300">
                    <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
                </div>

                <div id="agoraLivePlaceholder" class="text-center text-gray-400 text-xs py-2">
                    <i class="fa-solid fa-video mr-1.5 text-brand-cyan"></i>
                    Camera preview starts when you tap Go Live.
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
    } else if (safeMode === 'post') {
        const activeAuthUser = _zynqraGetAuthUser();
        const pub = _zynqraGetPublisher(activeAuthUser);

        studioContainer.innerHTML = `
            <div class="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-xl mx-auto">
                <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <img src="${_zynqraSafeUrl(pub.avatar, 'https://picsum.photos/seed/user/100/100')}" class="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" alt="">
                        <div class="min-w-0">
                            <div class="text-sm font-bold text-slate-900 truncate">${_zynqraSanitize(pub.name)}</div>
                            <select id="communityPostVisibilitySelect" class="mt-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md px-2 py-0.5 focus:outline-none">
                                <option value="public" selected>Public (Following & Feed)</option>
                                <option value="followers_only">Followers Only</option>
                            </select>
                        </div>
                    </div>
                    <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-4 py-1.5 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] text-white font-bold text-xs cursor-pointer transition shrink-0">
                        Direct Post
                    </button>
                </div>

                <div class="p-4 space-y-3">
                    <textarea id="communityPostTextInput" rows="3" placeholder="Write a caption..." class="w-full bg-transparent text-[15px] text-slate-900 placeholder:text-slate-400 focus:outline-none resize-none"></textarea>

                    <label class="block cursor-pointer group">
                        <div id="communityPostDropzone" class="w-full aspect-[4/5] max-h-[420px] rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center overflow-hidden relative group-hover:border-[#1877f2] transition">
                            <img id="communityPostPreviewImg" class="hidden w-full h-full object-cover" alt="">
                            <div id="communityPostEmptyState" class="text-center p-4 space-y-1.5">
                                <i class="fa-regular fa-image text-2xl text-[#1877f2]"></i>
                                <div id="communityPostImageLabel" class="text-xs font-semibold text-slate-700">Select photo to post directly</div>
                                <div class="text-[11px] text-slate-400">Shows in Following feed & Profile</div>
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
    _zynqraEnsureLiveThumbnailBar();
    _zynqraSyncNextButtonState();

    if (opts.openGallery && (safeMode === 'video' || safeMode === 'short' || safeMode === 'post')) {
        setTimeout(() => _zynqraOpenGalleryForMode(safeMode), 80);
    }
}

window.publishPrivateCourseFromStudio = async function () {
    stopAllStudioAudioPreviews();
    const activeAuthUser = _zynqraGetAuthUser();
    const database = _zynqraGetDb();
    if (!activeAuthUser || !database) {
        if (typeof showToast === 'function') showToast('Please sign in first!', 'error');
        return;
    }
    if (!_zynqraHasActiveYearlyPremium()) {
        if (typeof showToast === 'function') showToast('Yearly Premium (500 BDT / $5) required to create courses.', 'error');
        if (typeof window.openZynqraPremiumModal === 'function') window.openZynqraPremiumModal();
        return;
    }

    const title = (document.getElementById('courseTitleInput')?.value || '').trim();
    const price = Number(document.getElementById('coursePriceInput')?.value || 0);
    const description = (document.getElementById('courseDescInput')?.value || '').trim();
    const firstLesson = (document.getElementById('courseFirstLessonInput')?.value || '').trim();
    const bannerFile = document.getElementById('courseBannerFileInput')?.files?.[0] || null;

    if (!title) {
        if (typeof showToast === 'function') showToast('Please enter a course title!', 'error');
        return;
    }
    if (containsNSFWText(title) || containsNSFWText(description)) {
        await _zynqraRecordAutoHiddenContent('courses', null, 'NSFW text in course');
        if (typeof showToast === 'function') showToast('NSFW / Prohibited text blocked & auto-hidden!', 'error');
        return;
    }

    let bannerUrl = '';
    if (bannerFile) {
        if (bannerFile.size > 10 * 1024 * 1024) {
            if (typeof showToast === 'function') showToast('Banner image must be under 10MB!', 'error');
            return;
        }
        if (typeof showToast === 'function') showToast('Uploading 16:9 course banner...');
        bannerUrl = await uploadFileToStorage(bannerFile, 'course_banners');
    } else {
        bannerUrl = `https://picsum.photos/seed/course_${Date.now()}/1280/720`;
    }

    const publisher = _zynqraGetPublisher(activeAuthUser);
    const courseId = 'crs_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const inviteToken = _zynqraGenerateCourseToken();
    const lessons = firstLesson ? [{ title: firstLesson, urlOrNote: '' }] : [];

    try {
        await database.collection('courses').doc(courseId).set({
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
        if (typeof showToast === 'function') showToast('Private course published! Invite link copied for Messenger.', 'success');
        if (typeof switchPage === 'function') switchPage('profile');
    } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to publish course: ' + _zynqraSanitize(err.message), 'error');
    }
};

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
    const imgEl = document.getElementById('communityPostImageInput') ||
        Array.from(uploadPage?.querySelectorAll('input[type="file"]') || []).find(inp => inp.files && inp.files.length > 0) ||
        uploadPage?.querySelector('input[type="file"][accept*="image"]');
    const visEl = document.getElementById('communityPostVisibilitySelect');
    const publishBtn = document.getElementById('publishCommunityPostBtn');

    const postText = (textEl?.value || '').trim();
    const imgFile = imgEl?.files?.[0] || null;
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

            if (typeof showToast === 'function') showToast('Uploading post photo to Cloudinary...');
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
            if (typeof showToast === 'function') showToast('Post auto-hidden for NSFW review. Admin notified.', 'error');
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
        if (lbl) lbl.textContent = 'Select photo to post directly';

        _zynqraRefreshFeedsAfterPublish('post', { id: docRef.id, ...postPayload });
        if (typeof showToast === 'function') {
            showToast(followersOnly ? 'Followers-only photo post published!' : 'Photo post published to Following & Feed!');
        }
        if (typeof switchPage === 'function') switchPage('following');
    } catch (err) {
        if (typeof showToast === 'function') showToast('Failed to publish post: ' + _zynqraSanitize(err.message), 'error');
    } finally {
        if (publishBtn) publishBtn.disabled = false;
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
                renderStudioModeUI(mode, { openGallery: true });
            });
        });
    }
}

async function uploadFileToStorage(file, folder = 'videos', onProgress = null) {
    if (!file) throw new Error('No file provided for upload');

    const contentType = String(file.type || '').toLowerCase();
    const isMedia = contentType.startsWith('video/') || contentType.startsWith('image/') || contentType.startsWith('audio/');

    // [CLOUDINARY UPLOAD HOOK] --------------------------------------------
    if (isMedia && typeof uploadToCloudinaryDirect === 'function') {
        const cloudUrl = await uploadToCloudinaryDirect(file, folder, onProgress);
        if (cloudUrl && _zynqraIsSafeMediaUrl(cloudUrl)) {
            return cloudUrl;
        }
        throw new Error('Cloudinary did not return a valid media URL');
    }
    // ---------------------------------------------------------------------

    const safeFileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectKey = `${folder}/${safeFileName}`;

    if (typeof ZYNQRA_CLOUD_UPLOAD_WORKER !== 'undefined' && ZYNQRA_CLOUD_UPLOAD_WORKER && ZYNQRA_CLOUD_UPLOAD_WORKER.startsWith('https://')) {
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
                    xhr.setRequestHeader('Content-Type', contentType || 'application/octet-stream');
                    xhr.upload.onprogress = (e) => {
                        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
                    };
                    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`R2 PUT ${xhr.status}`)));
                    xhr.onerror = () => reject(new Error('R2 network error'));
                    xhr.send(file);
                });
                if (publicUrl && _zynqraIsSafeMediaUrl(publicUrl)) return publicUrl;
            }
        }
    }

    throw new Error('Media upload failed. Please check Cloudinary Unsigned Preset (Zynqra_unsigned).');
}
window.uploadFileToStorage = uploadFileToStorage;

function setupUploadForm() {
    const uploadForm = document.getElementById('uploadForm');
    if (!uploadForm || uploadForm.dataset.zynqraUploadBound) return;
    uploadForm.dataset.zynqraUploadBound = '1';

    uploadForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        stopAllStudioAudioPreviews();
        if (typeof checkRateLimit === 'function' && !checkRateLimit(800)) return;

        const activeAuthUser = _zynqraGetAuthUser();
        const database = _zynqraGetDb();
        if (!activeAuthUser || !database) {
            if (typeof showToast === 'function') showToast('Please sign in first to publish!', 'error');
            return;
        }

        const titleInput = document.getElementById('videoTitleInput');
        const categoryInput = document.getElementById('videoCategoryInput');
        const videoFileInput = document.getElementById('videoFileInput');
        const thumbnailFileInput = _zynqraEnsureCoverInputExists();
        const soundFileInput = _zynqraEnsureSoundInputExists();

        const rawTitle = (titleInput?.value || '').trim();
        const rawCategory = categoryInput?.value || 'lifestyle';
        const videoFile = videoFileInput?.files?.[0];
        const thumbnailFile = thumbnailFileInput?.files?.[0];
        const soundFile = soundFileInput?.files?.[0] || null;

        if (!rawTitle) {
            if (typeof showToast === 'function') showToast('Please enter a title!', 'error');
            return;
        }
        if (!videoFile) {
            if (typeof showToast === 'function') showToast('Please select a video file!', 'error');
            return;
        }
        if (videoFile.size > 500 * 1024 * 1024) {
            if (typeof showToast === 'function') showToast('Video file size must be under 500MB!', 'error');
            return;
        }

        if (typeof showToast === 'function') showToast('Scanning media safety & uploading to Cloudinary...');
        let flaggedNSFW = containsNSFWText(rawTitle);
        let nsfwReason = flaggedNSFW ? 'NSFW title' : '';

        if (await scanVideoFileForNSFW(videoFile)) {
            flaggedNSFW = true;
            nsfwReason = nsfwReason || 'NSFW video frame';
        }

        if (thumbnailFile) {
            if (thumbnailFile.size > 10 * 1024 * 1024) {
                if (typeof showToast === 'function') showToast('Thumbnail image must be under 10MB!', 'error');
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
            const selectedMode = activeModeBtn?.getAttribute('data-studio-mode') || _zynqraCurrentStudioMode || 'video';

            const videoUrl = await uploadFileToStorage(videoFile, 'videos', (pct) => {
                if (progressBar) progressBar.style.width = `${pct}%`;
                if (progressText) progressText.textContent = `${pct}%`;
            });

            let soundUrl = '';
            if (soundFile) soundUrl = await uploadFileToStorage(soundFile, 'sounds');

            let thumbnailUrl = '';
            if (thumbnailFile) {
                thumbnailUrl = await uploadFileToStorage(thumbnailFile, 'thumbnails');
            } else {
                thumbnailUrl = `https://picsum.photos/seed/${Date.now()}/640/360`;
            }

            const publisher = _zynqraGetPublisher(activeAuthUser);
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
                reportCount: 0,
                isShort: isShortFlag,
                aspectRatio: isShortFlag ? '9:16' : '16:9',
                durationSec: 60,
                isHidden: flaggedNSFW,
                moderationStatus: flaggedNSFW ? 'flagged_auto_hidden' : 'clean',
                hiddenBy: flaggedNSFW ? 'system_nsfw' : null,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            const docRef = await database.collection('videos').add(videoDoc);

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
                if (typeof showToast === 'function') showToast('Upload auto-hidden for NSFW review. Admin notified.', 'error');
                return;
            }

            _zynqraRefreshFeedsAfterPublish(isShortFlag ? 'short' : 'video', { id: docRef.id, ...videoDoc });
            if (typeof showToast === 'function') {
                showToast(isShortFlag ? 'Short published successfully!' : 'Video published successfully!');
            }
            if (typeof switchPage === 'function') {
                switchPage(isShortFlag ? 'shorts' : 'home');
            }
        } catch (err) {
            if (typeof showToast === 'function') showToast('Upload failed: ' + _zynqraSanitize(err.message), 'error');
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
            const activeAuthUser = _zynqraGetAuthUser();
            const database = _zynqraGetDb();
            if (!activeAuthUser || !database) {
                if (typeof showToast === 'function') showToast('Please sign in first to go live!', 'error');
                return;
            }
            const titleEl = document.getElementById('liveStreamTitleInput');
            const aspectRatio = document.getElementById('liveAspectRatioSelect')?.value || '16:9';
            const liveTitle = (titleEl?.value || `${activeAuthUser.displayName || 'Creator'} Live Stream`).trim();
            const flaggedTitle = containsNSFWText(liveTitle);

            try {
                const startBtn = document.getElementById('startAgoraLiveBtn');
                const stopBtn = document.getElementById('stopAgoraLiveBtn');
                if (startBtn) startBtn.classList.add('hidden');
                if (stopBtn) stopBtn.classList.remove('hidden');

                const isPortrait = aspectRatio === '9:16';
                const videoConstraints = {
                    width: { ideal: isPortrait ? 720 : 1280 },
                    height: { ideal: isPortrait ? 1280 : 720 },
                    aspectRatio: isPortrait ? 9 / 16 : 16 / 9
                };

                let stream = null;
                try {
                    stream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: true });
                } catch (_) {
                    try {
                        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
                    } catch (camErr) {
                        throw new Error('Camera/Mic permission denied in browser settings.');
                    }
                }
                window.localStream = stream;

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
                const thumbFile = document.getElementById('liveThumbnailFileInput')?.files?.[0] || null;
                if (thumbFile) {
                    thumbnailUrl = await uploadFileToStorage(thumbFile, 'live_thumbnails');
                }

                const publisher = _zynqraGetPublisher(activeAuthUser);
                const liveDocRef = await database.collection('liveStreams').add({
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
                    reportCount: 0,
                    isLive: true,
                    isHidden: flaggedTitle,
                    moderationStatus: flaggedTitle ? 'flagged_auto_hidden' : 'clean',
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

                if (typeof showToast === 'function') {
                    showToast(flaggedTitle ? 'Live started in auto-hidden moderation mode!' : 'You are now LIVE!');
                }
            } catch (err) {
                document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
                document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
                if (typeof showToast === 'function') showToast('Could not access camera/microphone: ' + _zynqraSanitize(err.message), 'error');
            }
        },
        sendLike: async function () {
            const database = _zynqraGetDb();
            if (!activeLiveDocId || !database) return;
            await database.collection('liveStreams').doc(activeLiveDocId).update({
                likesCount: firebase.firestore.FieldValue.increment(1)
            }).catch(() => {});
        },
        sendComment: async function () {
            const database = _zynqraGetDb();
            if (!activeLiveDocId || !database) return;
            const input = document.getElementById('liveCommentInput');
            const text = (input?.value || '').trim();
            if (!text) return;
            if (containsNSFWText(text)) {
                if (typeof showToast === 'function') showToast('Comment blocked by NSFW filter.', 'error');
                return;
            }
            const activeAuthUser = _zynqraGetAuthUser();
            const publisher = _zynqraGetPublisher(activeAuthUser);
            await database.collection('liveStreams').doc(activeLiveDocId).collection('comments').add({
                authorName: publisher.name,
                text: _zynqraSanitize(text),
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
            const stream = window.localStream || (typeof localStream !== 'undefined' ? localStream : null);
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
                window.localStream = null;
            }
            const videoEl = document.getElementById('agoraLocalPreviewVideo');
            const placeholderEl = document.getElementById('agoraLivePlaceholder');
            if (videoEl) videoEl.srcObject = null;
            if (placeholderEl) placeholderEl.classList.remove('hidden');

            const database = _zynqraGetDb();
            if (activeLiveDocId && database) {
                await database.collection('liveStreams').doc(activeLiveDocId).update({
                    isLive: false,
                    endedAt: firebase.firestore.FieldValue.serverTimestamp()
                }).catch(() => {});
                activeLiveDocId = null;
            }

            this.isBroadcasting = false;
            document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
            document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
            document.getElementById('agoraLiveEngagementPanel')?.classList.add('hidden');
            if (typeof showToast === 'function') showToast('Live stream ended.');
        }
    };

    window.ZynqraLiveEngine = engine;
}

// =========================================================================
// AUTO-INIT & HOOKS (SINGLE ACTIVE TAB + NO COURSE TAB + NEXT/DIRECT POST)
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    _zynqraInstallStorageGuard();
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
                _zynqraInstallStorageGuard();
                _zynqraEnsureCourseTabAndNextHandler();
            }, 60);
        }
        return res;
    };
}
