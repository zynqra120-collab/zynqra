// =========================================================================
// 05-studio-upload.js - Creator Studio, R2 Upload, NSFW Scanner & Agora Live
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

function containsNSFWText(text) {
    if (!text) return false;
    const normalized = String(text).toLowerCase().replace(/[\s._\-*#@!0-9]+/g, ' ');
    const compact = String(text).toLowerCase().replace(/[^a-z\u0980-\u09ff]+/g, '');
    return NSFW_BLOCKED_TERMS.some(term => {
        const cleanTerm = term.toLowerCase();
        const wordRegex = new RegExp(`(^|\\b|[^a-z\\u0980-\\u09ff])${cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\b|[^a-z\\u0980-\\u09ff]|$)`, 'i');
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
        let totalPixels = data.length / 4;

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

        const skinRatio = skinPixels / totalPixels;
        return skinRatio > 0.68;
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

function _zynqraSetSingleActiveModeButton(mode) {
    const allModeBtns = new Set(document.querySelectorAll('.studio-mode-btn, [data-studio-mode]'));
    const bar = _zynqraFindStudioModeBar();
    if (bar) {
        bar.querySelectorAll('button').forEach(b => allModeBtns.add(b));
    }

    allModeBtns.forEach(btn => {
        const txt = (btn.textContent || '').trim().toLowerCase();
        const btnMode = btn.getAttribute('data-studio-mode') ||
            (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : txt.includes('course') ? 'course' : 'video');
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

    const modeBar = _zynqraFindStudioModeBar();
    if (modeBar) {
        modeBar.style.display = 'grid';
        modeBar.style.gridTemplateColumns = 'repeat(5, minmax(0, 1fr))';
        modeBar.style.gap = '6px';
        modeBar.style.alignItems = 'center';

        if (!modeBar.querySelector('[data-studio-mode="course"]')) {
            const courseBtn = document.createElement('button');
            courseBtn.type = 'button';
            courseBtn.setAttribute('data-studio-mode', 'course');
            courseBtn.className = 'studio-mode-btn py-2 px-1 rounded-full text-xs font-bold truncate cursor-pointer flex items-center justify-center gap-1';
            courseBtn.innerHTML = '<i class="fa-solid fa-lock text-[10px]"></i><span>Course</span>';
            modeBar.appendChild(courseBtn);
        }

        modeBar.querySelectorAll('button').forEach(btn => {
            if (btn.dataset.zynqraModeWired) return;
            btn.dataset.zynqraModeWired = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const txt = (btn.textContent || '').trim().toLowerCase();
                const mode = btn.getAttribute('data-studio-mode') ||
                    (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : txt.includes('course') ? 'course' : 'video');
                renderStudioModeUI(mode);
            });
        });
    }

    // Wire "Next →" button so Video/Short advances smoothly to metadata/publish step
    const nextBtn = _zynqraFindNextButton();
    if (nextBtn && !nextBtn.dataset.zynqraNextWired) {
        nextBtn.dataset.zynqraNextWired = '1';
        nextBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const form = document.getElementById('uploadForm');
            if (form) {
                form.classList.remove('hidden');
                form.scrollIntoView({ behavior: 'smooth', block: 'start' });
                const titleInput = document.getElementById('videoTitleInput');
                if (titleInput) titleInput.focus();
            }
            const courseForm = document.getElementById('courseStudioForm');
            if (courseForm) {
                courseForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    // Wire Gallery / Cover buttons and video file change listener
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
                const activeCourseBanner = document.getElementById('courseBannerFileInput');
                const thumbInput = document.getElementById('thumbnailFileInput');
                if (document.getElementById('courseStudioForm') && activeCourseBanner) {
                    e.preventDefault();
                    activeCourseBanner.click();
                } else if (thumbInput) {
                    e.preventDefault();
                    thumbInput.click();
                }
            }
        });
    }

    _zynqraSyncNextButtonState();
}

function renderStudioModeUI(mode) {
    _zynqraEnsureCourseTabAndNextHandler();
    _zynqraSetSingleActiveModeButton(mode);

    const studioContainer = document.getElementById('studioDynamicModeArea');
    if (!studioContainer) return;

    const existingVideoForm = document.getElementById('uploadForm');
    if (existingVideoForm) {
        existingVideoForm.classList.toggle('hidden', mode !== 'video' && mode !== 'short');
        const titleInput = document.getElementById('videoTitleInput');
        const submitBtn = existingVideoForm.querySelector('button[type="submit"]');
        if (mode === 'short') {
            if (titleInput && !titleInput.placeholder.includes('Short')) titleInput.placeholder = 'Enter Short title (Vertical 9:16)...';
            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-bolt mr-2"></i> Publish Short';
        } else if (mode === 'video') {
            if (titleInput) titleInput.placeholder = 'Enter video title...';
            if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up mr-2"></i> Publish Video';
        }
    }

    if (mode === 'live') {
        studioContainer.innerHTML = `
            <div class="bg-dark-800/90 border border-brand-purple/40 rounded-2xl p-5 space-y-4">
                <div class="flex items-center justify-between">
                    <h4 class="text-white font-bold text-base flex items-center space-x-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
                        <span>Agora Live Broadcast Studio</span>
                    </h4>
                    <span id="liveBroadcastTimer" class="text-xs font-mono bg-dark-900 px-3 py-1 rounded-full text-brand-cyan border border-brand-cyan/30">00:00:00</span>
                </div>
                <input id="liveStreamTitleInput" type="text" placeholder="Enter your live stream title..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-cyan">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label class="flex items-center space-x-2 text-xs text-gray-300 bg-dark-900 border border-white/10 px-3.5 py-2.5 rounded-xl cursor-pointer hover:border-brand-cyan/50">
                        <i class="fa-regular fa-image text-brand-cyan"></i>
                        <span id="liveThumbnailFileLabel">Live Thumbnail (16:9 Cover)</span>
                        <input id="liveThumbnailFileInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <input id="liveThumbnailUrlInput" type="url" placeholder="Or paste Live Thumbnail URL..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-brand-cyan">
                </div>
                <img id="liveThumbnailPreviewImg" class="hidden w-full aspect-video object-cover rounded-xl border border-white/10 bg-black">
                <div class="relative aspect-video bg-black rounded-xl overflow-hidden border border-white/10 flex items-center justify-center">
                    <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
                    <div id="agoraLivePlaceholder" class="text-center text-gray-400 text-xs">
                        <i class="fa-solid fa-video text-3xl mb-2 text-brand-cyan block"></i>
                        Camera preview will appear when you start live stream
                    </div>
                </div>
                <div class="flex flex-wrap gap-3">
                    <button id="startAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.startBroadcast()" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-pink-600 text-white font-bold text-xs shadow-lg cursor-pointer hover:opacity-95 transition">
                        <i class="fa-solid fa-tower-broadcast mr-1.5"></i> Start Live Stream
                    </button>
                    <button id="stopAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.stopBroadcast()" class="hidden px-5 py-2.5 rounded-xl bg-dark-700 hover:bg-dark-600 text-white font-bold text-xs cursor-pointer transition">
                        <i class="fa-solid fa-stop mr-1.5 text-red-400"></i> End Stream
                    </button>
                </div>
            </div>
        `;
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
    } else if (mode === 'post') {
        studioContainer.innerHTML = `
            <div class="bg-dark-800/90 border border-brand-cyan/30 rounded-2xl p-5 space-y-4">
                <h4 class="text-white font-bold text-base flex items-center space-x-2">
                    <i class="fa-solid fa-feather-pointed text-brand-cyan"></i>
                    <span>Create Community Text / Image Post</span>
                </h4>
                <textarea id="communityPostTextInput" rows="4" placeholder="Share an update, thought, or announcement with your followers..." class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 text-sm text-white focus:outline-none focus:border-brand-cyan"></textarea>
                <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label class="flex items-center space-x-2 text-xs text-gray-300 bg-dark-900 border border-white/10 px-3.5 py-2 rounded-xl cursor-pointer hover:border-brand-cyan/50">
                        <i class="fa-regular fa-image text-brand-cyan"></i>
                        <span id="communityPostImageLabel">Attach Cover / Photo (Max 10MB)</span>
                        <input id="communityPostImageInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-6 py-2.5 rounded-xl bg-gradient-to-r from-brand-cyan to-brand-purple text-dark-950 font-extrabold text-xs shadow-lg cursor-pointer hover:opacity-95 transition">
                        Publish Post
                    </button>
                </div>
            </div>
        `;
        const imgInput = document.getElementById('communityPostImageInput');
        if (imgInput) {
            imgInput.onchange = () => {
                const lbl = document.getElementById('communityPostImageLabel');
                if (lbl && imgInput.files[0]) lbl.textContent = imgInput.files[0].name;
            };
        }
    } else if (mode === 'course') {
        const hasPremium = _zynqraHasActiveYearlyPremium();
        studioContainer.innerHTML = `
            <div id="courseStudioForm" class="bg-dark-800/90 border border-amber-400/40 rounded-2xl p-5 space-y-4">
                <div class="flex items-center justify-between gap-2">
                    <h4 class="text-white font-bold text-base flex items-center space-x-2">
                        <i class="fa-solid fa-lock text-amber-300"></i>
                        <span>Create Private Course (16:9 Banner)</span>
                    </h4>
                    <span class="text-[10px] px-2.5 py-1 rounded-full ${hasPremium ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'} font-bold">
                        ${hasPremium ? 'Premium Active' : '500৳ / $5 Required'}
                    </span>
                </div>
                ${!hasPremium ? `
                    <div class="p-3 rounded-xl bg-amber-400/10 border border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-3">
                        <span>Yearly Premium (500 BDT / $5) is required to publish private courses.</span>
                        <button type="button" onclick="window.openZynqraPremiumModal && window.openZynqraPremiumModal()" class="px-3 py-1.5 rounded-lg bg-amber-400 text-black font-extrabold text-[11px] shrink-0 cursor-pointer">
                            Upgrade
                        </button>
                    </div>
                ` : ''}
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input id="courseTitleInput" type="text" placeholder="Course title..." class="sm:col-span-2 w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-cyan">
                    <input id="coursePriceInput" type="number" min="0" placeholder="Price (BDT)" class="w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-cyan">
                </div>
                <textarea id="courseDescInput" rows="3" placeholder="Course description & what students will learn..." class="w-full bg-dark-900 border border-white/10 rounded-xl p-3.5 text-sm text-white focus:outline-none focus:border-brand-cyan"></textarea>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label class="flex items-center space-x-2 text-xs text-gray-300 bg-dark-900 border border-white/10 px-3.5 py-2.5 rounded-xl cursor-pointer hover:border-brand-cyan/50">
                        <i class="fa-regular fa-image text-amber-300"></i>
                        <span id="courseBannerFileLabel">Upload 16:9 Cover Banner</span>
                        <input id="courseBannerFileInput" type="file" accept="image/*" class="hidden">
                    </label>
                    <input id="courseFirstLessonInput" type="text" placeholder="First lesson title / video link..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-brand-cyan">
                </div>
                <img id="courseBannerPreviewImg" class="hidden w-full aspect-video object-cover rounded-xl border border-white/10 bg-black">
                <div class="flex items-center justify-between gap-3">
                    <span class="text-[11px] text-gray-400">Always published as <strong>Private</strong>. Share invite link in Messenger.</span>
                    <button id="publishPrivateCourseBtn" type="button" onclick="publishPrivateCourseFromStudio()" class="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-cyan-400 text-dark-950 font-extrabold text-xs shadow-lg cursor-pointer hover:opacity-95 transition">
                        Publish Private Course
                    </button>
                </div>
            </div>
        `;
        const cBannerInput = document.getElementById('courseBannerFileInput');
        if (cBannerInput) {
            cBannerInput.onchange = () => {
                const f = cBannerInput.files?.[0];
                if (!f) return;
                const lbl = document.getElementById('courseBannerFileLabel');
                if (lbl) lbl.textContent = f.name;
                const prev = document.getElementById('courseBannerPreviewImg');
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
        showToast('NSFW / Prohibited text blocked!', 'error');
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
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in first!', 'error');
        return;
    }
    const textEl = document.getElementById('communityPostTextInput');
    const imgEl = document.getElementById('communityPostImageInput');
    const postText = (textEl?.value || '').trim();
    let imgFile = imgEl?.files?.[0] || null;

    if (!postText && !imgFile) {
        showToast('Write something or attach an image to publish!', 'error');
        return;
    }
    if (containsNSFWText(postText)) {
        showToast('NSFW / Prohibited text blocked!', 'error');
        return;
    }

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
                    showToast('NSFW image content detected and blocked!', 'error');
                    imgFile = null;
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
        if (!imgFile && !postText) return;
        if (imgFile) {
            showToast('Uploading post photo to Zynqra Cloud...');
            imageUrl = await uploadFileToStorage(imgFile, 'posts');
        }
    }

    const publisher = getActivePublisherIdentity(activeAuthUser);
    const postPayload = {
        content: sanitizeHTML(postText),
        imageUrl: safeUrl(imageUrl, ''),
        authorEmail: publisher.email,
        authorName: publisher.name,
        authorHandle: publisher.handle,
        authorAvatar: publisher.avatar,
        channelId: publisher.channelId,
        likesCount: 0,
        commentsCount: 0,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    try {
        await db.collection('posts').add(postPayload);
        if (textEl) textEl.value = '';
        if (imgEl) imgEl.value = '';
        const lbl = document.getElementById('communityPostImageLabel');
        if (lbl) lbl.textContent = 'Attach Cover / Photo (Max 10MB)';
        showToast('Community post published!');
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
                const mode = btn.getAttribute('data-studio-mode') || 'video';
                renderStudioModeUI(mode);
            });
        });
    }
}

async function uploadFileToStorage(file, folder = 'videos', onProgress = null) {
    if (!file) throw new Error('No file provided for upload');

    const safeFileName = `${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const objectKey = `${folder}/${safeFileName}`;
    const contentType = file.type || 'application/octet-stream';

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

                    if (publicUrl && isSafeMediaUrl(publicUrl)) {
                        return publicUrl;
                    }
                    if (presignData.publicBaseUrl) {
                        return `${String(presignData.publicBaseUrl).replace(/\/+$/, '')}/${objectKey}`;
                    }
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
                const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
                if (onProgress) onProgress(Math.round(progress));
            },
            (error) => {
                reject(error);
            },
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

        const rawTitle = (titleInput?.value || '').trim();
        const rawCategory = categoryInput?.value || 'lifestyle';
        const videoFile = videoFileInput?.files?.[0];
        let thumbnailFile = thumbnailFileInput?.files?.[0];

        if (!rawTitle) {
            showToast('Please enter a title!', 'error');
            return;
        }
        if (!videoFile) {
            showToast('Please select a video file!', 'error');
            return;
        }

        if (containsNSFWText(rawTitle)) {
            showToast('Upload blocked: NSFW / Prohibited words are not allowed in title.', 'error');
            return;
        }

        const maxVideoSize = 500 * 1024 * 1024;
        if (videoFile.size > maxVideoSize) {
            showToast('Video file size must be under 500MB!', 'error');
            return;
        }

        showToast('Scanning media safety & uploading to Zynqra Cloud...');
        const isVideoNSFW = await scanVideoFileForNSFW(videoFile);
        if (isVideoNSFW) {
            showToast('Upload blocked: Explicit / NSFW frames detected in video.', 'error');
            return;
        }

        let thumbnailUrl = '';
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
                        showToast('Upload blocked: NSFW content detected in thumbnail.', 'error');
                        thumbnailFile = null;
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
            if (!thumbnailFile) return;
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

            if (thumbnailFile) {
                thumbnailUrl = await uploadFileToStorage(thumbnailFile, 'thumbnails');
            } else {
                thumbnailUrl = `https://picsum.photos/seed/${Date.now()}/640/360`;
            }

            const publisher = getActivePublisherIdentity(activeAuthUser);
            const cleanTitle = sanitizeHTML(rawTitle);
            const cleanCategory = getSafeVideoCategory(rawCategory);
            const isShortFlag = selectedMode === 'short';

            const videoDoc = {
                title: cleanTitle,
                category: cleanCategory,
                videoUrl: safeUrl(videoUrl, ''),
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
                isShort: isShortFlag,
                durationSec: 60,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            await db.collection('videos').add(videoDoc);

            uploadForm.reset();
            if (progressWrapper) progressWrapper.classList.add('hidden');
            if (progressBar) progressBar.style.width = '0%';
            if (progressText) progressText.textContent = '0%';

            showToast(isShortFlag ? 'Short published successfully!' : 'Video published successfully!');
            if (isShortFlag) {
                switchPage('shorts');
            } else {
                switchPage('home');
            }
        } catch (err) {
            showToast('Upload failed: ' + sanitizeHTML(err.message), 'error');
        } finally {
            if (submitBtn) submitBtn.disabled = false;
        }
    });
}

function setupAgoraLiveEngine() {
    let broadcastTimerInterval = null;
    let broadcastSeconds = 0;
    let activeLiveDocId = null;

    const engine = {
        isBroadcasting: false,
        startBroadcast: async function () {
            const activeAuthUser = firebase.auth().currentUser || currentUser;
            if (!activeAuthUser) {
                showToast('Please sign in first to go live!', 'error');
                return;
            }
            const titleEl = document.getElementById('liveStreamTitleInput');
            const liveTitle = (titleEl?.value || `${activeAuthUser.displayName || 'Creator'} Live Stream`).trim();
            if (containsNSFWText(liveTitle)) {
                showToast('Live stream title contains restricted words!', 'error');
                return;
            }

            try {
                const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
                localStream = stream;
                const videoEl = document.getElementById('agoraLocalPreviewVideo');
                const placeholderEl = document.getElementById('agoraLivePlaceholder');
                if (videoEl) {
                    videoEl.srcObject = stream;
                    videoEl.play().catch(() => {});
                }
                if (placeholderEl) placeholderEl.classList.add('hidden');

                let thumbnailUrl = '';
                const thumbFile = document.getElementById('liveThumbnailFileInput')?.files?.[0] || null;
                const thumbUrlInput = (document.getElementById('liveThumbnailUrlInput')?.value || '').trim();
                if (thumbFile) {
                    thumbnailUrl = await uploadFileToStorage(thumbFile, 'live_thumbnails');
                } else if (thumbUrlInput) {
                    thumbnailUrl = safeUrl(thumbUrlInput, '');
                }

                const publisher = getActivePublisherIdentity(activeAuthUser);
                const liveDocRef = await db.collection('liveStreams').add({
                    title: sanitizeHTML(liveTitle),
                    thumbnailUrl: safeUrl(thumbnailUrl, ''),
                    hostEmail: publisher.email,
                    hostName: publisher.name,
                    hostAvatar: publisher.avatar,
                    channelId: publisher.channelId,
                    viewersCount: 1,
                    isLive: true,
                    startedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                activeLiveDocId = liveDocRef.id;
                this.isBroadcasting = true;

                document.getElementById('startAgoraLiveBtn')?.classList.add('hidden');
                document.getElementById('stopAgoraLiveBtn')?.classList.remove('hidden');

                broadcastSeconds = 0;
                const timerEl = document.getElementById('liveBroadcastTimer');
                broadcastTimerInterval = setInterval(() => {
                    broadcastSeconds++;
                    const hrs = String(Math.floor(broadcastSeconds / 3600)).padStart(2, '0');
                    const mins = String(Math.floor((broadcastSeconds % 3600) / 60)).padStart(2, '0');
                    const secs = String(broadcastSeconds % 60).padStart(2, '0');
                    if (timerEl) timerEl.textContent = `${hrs}:${mins}:${secs}`;
                }, 1000);

                showToast('You are now LIVE!');
            } catch (err) {
                showToast('Could not access camera/microphone: ' + sanitizeHTML(err.message), 'error');
            }
        },
        stopBroadcast: async function () {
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
            showToast('Live stream ended.');
        }
    };

    window.ZynqraLiveEngine = engine;
}

// =========================================================================
// AUTO-INIT & HOOKS (SINGLE ACTIVE TAB + COURSE TAB + NEXT BUTTON)
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
    _zynqraEnsureCourseTabAndNextHandler();
    _zynqraSetSingleActiveModeButton('video');
    setupStudioModeSwitcher();
    setupUploadForm();
    setupAgoraLiveEngine();
});

if (typeof window.switchPage === 'function') {
    const _origSwitchPage = window.switchPage;
    window.switchPage = function (pageId) {
        const res = _origSwitchPage.apply(this, arguments);
        if (pageId === 'upload') {
            setTimeout(() => {
                _zynqraEnsureCourseTabAndNextHandler();
            }, 60);
        }
        return res;
    };
}