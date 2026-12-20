// =========================================================================
// 06-feed-player.js - Home Feed, Category Filter, Pinned Player, Shorts & Comments
// =========================================================================
function getVideoUniqueId(v) {
    return v && (v.id || v.docId || v.videoId || v.url || v.videoUrl) ? String(v.id || v.docId || v.videoId || v.url || v.videoUrl) : '';
}

function getVideoDisplayTitle(v) {
    if (!v) return 'Untitled Video';
    return sanitizeHTML(v.title || v.name || v.caption || 'Untitled Video');
}

function getVideoDisplayCategory(v) {
    if (!v || !v.category) return 'lifestyle';
    return String(v.category).toLowerCase().trim();
}

function getVideoUploaderName(v) {
    if (!v) return 'Zynqra Creator';
    return sanitizeHTML(v.uploaderName || v.authorName || v.channelName || v.uploader || 'Zynqra Creator');
}

function getVideoUploaderEmail(v) {
    if (!v) return '';
    return String(v.uploaderEmail || v.authorEmail || v.userEmail || v.email || '').toLowerCase().trim();
}

function getVideoUploaderAvatar(v) {
    const raw = v?.uploaderAvatar || v?.authorAvatar || v?.channelAvatar || '';
    return safeUrl(raw, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe');
}

function getVideoPlayUrl(v) {
    return safeUrl(v?.videoUrl || v?.url || v?.src || '', '');
}

function getVideoThumbUrl(v) {
    return safeUrl(v?.thumbnailUrl || v?.thumbnail || v?.thumb || v?.poster || '', `https://picsum.photos/seed/${encodeURIComponent(getVideoUniqueId(v) || 'zynqra')}/640/360`);
}

function renderVideoCardHTML(video, isCompact = false) {
    const vidId = getVideoUniqueId(video);
    const title = getVideoDisplayTitle(video);
    const uploaderName = getVideoUploaderName(video);
    const uploaderEmail = getVideoUploaderEmail(video);
    const uploaderAvatar = getVideoUploaderAvatar(video);
    const thumbUrl = getVideoThumbUrl(video);
    const views = Number(video.views || 0);
    const isShort = Boolean(video.isShort);

    const clickAction = isShort
        ? `openShortInFullscreenFeed('${escapeAttr(vidId)}')`
        : `openPinnedLongVideoPlayer('${escapeAttr(vidId)}')`;

    return `
        <div class="group bg-[#141414] hover:bg-[#1b1b1b] border border-white/10 rounded-2xl overflow-hidden transition duration-150 flex flex-col cursor-pointer" onclick="${clickAction}">
            <div class="relative aspect-video bg-black overflow-hidden">
                <img src="${escapeAttr(thumbUrl)}" alt="${escapeAttr(title)}" loading="lazy" class="w-full h-full object-cover group-hover:scale-[1.02] transition duration-200">
                ${isShort ? '<span class="absolute top-2 right-2 bg-brand-cyan text-dark-950 text-[10px] font-black px-2 py-0.5 rounded-md uppercase">Short</span>' : ''}
            </div>
            <div class="p-3.5 flex items-start space-x-3 flex-1">
                <img src="${escapeAttr(uploaderAvatar)}" alt="${escapeAttr(uploaderName)}" onclick="event.stopPropagation(); openExternalProfileByEmail('${escapeAttr(uploaderEmail)}')" class="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0 hover:border-brand-cyan transition">
                <div class="min-w-0 flex-1">
                    <h3 class="text-white font-bold text-sm line-clamp-2 leading-snug group-hover:text-brand-cyan transition">${title}</h3>
                    <p onclick="event.stopPropagation(); openExternalProfileByEmail('${escapeAttr(uploaderEmail)}')" class="text-gray-400 text-xs mt-1 hover:text-white truncate">${uploaderName}</p>
                    <p class="text-gray-500 text-[11px] mt-0.5">${formatNumber(views)} views</p>
                </div>
            </div>
        </div>
    `;
}

function renderHomeVideosGrid(videosList) {
    const grid = document.getElementById('videosGrid');
    const emptyState = document.getElementById('emptyFeedState');
    if (!grid) return;

    const list = Array.isArray(videosList) ? videosList : [];
    if (list.length === 0) {
        grid.innerHTML = '';
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');
    grid.innerHTML = list.map(v => renderVideoCardHTML(v, false)).join('');
}

function filterVideosByCategory(categorySlug, clickedBtn = null) {
    const cleanCat = String(categorySlug || 'all').toLowerCase().trim();
    activeCategoryFilter = cleanCat;

    document.querySelectorAll('.category-filter-btn, [data-category]').forEach(btn => {
        const btnCat = String(btn.getAttribute('data-category') || btn.textContent || '').toLowerCase().trim();
        const active = btnCat === cleanCat || (cleanCat === 'all' && (btnCat === 'all' || btnCat === 'home'));
        btn.classList.toggle('zynqra-cat-glow', active);
    });

    if (clickedBtn) {
        clickedBtn.classList.add('zynqra-cat-glow');
    }

    const allLongVideos = globalAllVideos.filter(v => !v.isShort);
    if (cleanCat === 'all' || cleanCat === 'home') {
        renderHomeVideosGrid(allLongVideos);
    } else {
        const filtered = allLongVideos.filter(v => getVideoDisplayCategory(v) === cleanCat);
        renderHomeVideosGrid(filtered);
    }
}
window.filterVideosByCategory = filterVideosByCategory;

function setupCategoryFilters() {
    document.addEventListener('click', (e) => {
        const catBtn = e.target.closest('.category-filter-btn, [data-category]');
        if (!catBtn) return;
        const catVal = catBtn.getAttribute('data-category') || catBtn.textContent.trim().toLowerCase();
        filterVideosByCategory(catVal, catBtn);
    });
}

function setupSearchFilter() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;

    searchInput.addEventListener('input', (e) => {
        const q = String(e.target.value || '').toLowerCase().trim();
        const baseList = globalAllVideos.filter(v => !v.isShort);
        if (!q) {
            filterVideosByCategory(activeCategoryFilter);
            return;
        }
        const matched = baseList.filter(v =>
            getVideoDisplayTitle(v).toLowerCase().includes(q) ||
            getVideoUploaderName(v).toLowerCase().includes(q) ||
            getVideoDisplayCategory(v).toLowerCase().includes(q)
        );
        renderHomeVideosGrid(matched);
    });
}

function listenToRealtimeVideos() {
    db.collection('videos')
        .orderBy('createdAt', 'desc')
        .limit(80)
        .onSnapshot((snapshot) => {
            const fetched = [];
            snapshot.forEach(doc => {
                fetched.push({ id: doc.id, ...doc.data() });
            });
            globalAllVideos = fetched;
            isInitialFeedLoaded = true;

            if (activeCategoryFilter && activeCategoryFilter !== 'all') {
                filterVideosByCategory(activeCategoryFilter);
            } else {
                renderHomeVideosGrid(globalAllVideos.filter(v => !v.isShort));
            }

            if (document.getElementById('page-shorts') && !document.getElementById('page-shorts').classList.contains('hidden')) {
                loadShortsFeed(activeShortsPlaylist, targetStartShortId);
            }
        }, () => {});
}

function listenToRealtimeCommunityPosts() {
    db.collection('posts')
        .orderBy('createdAt', 'desc')
        .limit(30)
        .onSnapshot((snapshot) => {
            const posts = [];
            snapshot.forEach(doc => posts.push({ id: doc.id, ...doc.data() }));
            globalAllPosts = posts;
            isInitialPostsLoaded = true;
        }, () => {});
}

async function openPinnedLongVideoPlayer(videoId) {
    const video = globalAllVideos.find(v => getVideoUniqueId(v) === String(videoId));
    if (!video) {
        showToast('Video not found!', 'error');
        return;
    }

    activeVideo = video;
    const playUrl = getVideoPlayUrl(video);
    if (!playUrl) {
        showToast('Invalid video stream URL.', 'error');
        return;
    }

    switchPage('home');
    const inlineContainer = document.getElementById('inlineWatchContainer');
    const homeDefaultFeedView = document.getElementById('homeDefaultFeedView');
    if (inlineContainer) inlineContainer.classList.remove('hidden');
    if (homeDefaultFeedView) homeDefaultFeedView.classList.add('hidden');

    setPinnedLongPlayerHeaderMode(true);

    let pinnedFrame = document.getElementById('zynqraPinnedPlayerFrame');
    if (!pinnedFrame && inlineContainer) {
        pinnedFrame = document.createElement('div');
        pinnedFrame.id = 'zynqraPinnedPlayerFrame';
        pinnedFrame.innerHTML = `
            <div class="relative aspect-video bg-black w-full">
                <video id="inlineVideoPlayer" controls autoplay playsinline class="w-full h-full object-contain bg-black"></video>
                <button type="button" onclick="closePinnedLongVideoPlayer()" class="absolute top-3 right-3 z-20 bg-black/75 hover:bg-black text-white text-xs font-bold px-3 py-1.5 rounded-full border border-white/15 cursor-pointer">
                    <i class="fa-solid fa-xmark mr-1"></i> Close
                </button>
            </div>
            <div id="inlineVideoMetaBox" class="p-4 bg-[#141414] border-b border-white/10"></div>
            <div id="inlineCommentsBox" class="p-4 bg-[#0f0f0f] space-y-3"></div>
        `;
        inlineContainer.prepend(pinnedFrame);
    }

    const playerEl = document.getElementById('inlineVideoPlayer');
    if (playerEl) {
        playerEl.src = playUrl;
        playerEl.play().catch(() => {});
    }

    const vidUniqueId = getVideoUniqueId(video);
    if (!viewedVideosSession.has(vidUniqueId)) {
        viewedVideosSession.add(vidUniqueId);
        if (isSafeFirestoreId(vidUniqueId)) {
            db.collection('videos').doc(vidUniqueId).update({
                views: firebase.firestore.FieldValue.increment(1)
            }).catch(() => {});
        }
    }

    const metaBox = document.getElementById('inlineVideoMetaBox');
    const uploaderEmail = getVideoUploaderEmail(video);
    const uploaderName = getVideoUploaderName(video);
    const uploaderAvatar = getVideoUploaderAvatar(video);

    if (metaBox) {
        metaBox.innerHTML = `
            <h2 class="text-white font-extrabold text-base sm:text-lg">${getVideoDisplayTitle(video)}</h2>
            <div class="flex items-center justify-between mt-3 gap-3 flex-wrap">
                <div class="flex items-center space-x-3 cursor-pointer" onclick="openExternalProfileByEmail('${escapeAttr(uploaderEmail)}')">
                    <img src="${escapeAttr(uploaderAvatar)}" class="w-10 h-10 rounded-full object-cover border border-white/15">
                    <div>
                        <p class="text-white text-sm font-bold">${uploaderName}</p>
                        <p class="text-gray-400 text-xs">${formatNumber(Number(video.views || 0) + 1)} views</p>
                    </div>
                </div>
                <div class="flex items-center space-x-2">
                    <button type="button" onclick="likeActiveVideo('${escapeAttr(vidUniqueId)}')" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer">
                        <i class="fa-regular fa-thumbs-up mr-1"></i> <span id="activeVideoLikesCount">${formatNumber(video.likes || 0)}</span>
                    </button>
                    <button type="button" onclick="openShareModal('${escapeAttr(window.location.href)}', '${escapeAttr(getVideoDisplayTitle(video))}')" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer">
                        <i class="fa-solid fa-share mr-1"></i> Share
                    </button>
                </div>
            </div>
        `;
    }

    renderVideoCommentsSection('inlineCommentsBox', vidUniqueId);
}
window.openPinnedLongVideoPlayer = openPinnedLongVideoPlayer;

window.closePinnedLongVideoPlayer = function () {
    const playerEl = document.getElementById('inlineVideoPlayer');
    const inlineContainer = document.getElementById('inlineWatchContainer');
    const homeDefaultFeedView = document.getElementById('homeDefaultFeedView');
    if (playerEl) {
        playerEl.pause();
        playerEl.src = '';
    }
    if (inlineContainer) inlineContainer.classList.add('hidden');
    if (homeDefaultFeedView) homeDefaultFeedView.classList.remove('hidden');
    setPinnedLongPlayerHeaderMode(false);
};

window.likeActiveVideo = async function (videoId) {
    if (!isSafeFirestoreId(videoId)) return;
    try {
        await db.collection('videos').doc(videoId).update({
            likes: firebase.firestore.FieldValue.increment(1)
        });
        const el = document.getElementById('activeVideoLikesCount');
        if (el) {
            const current = parseInt(el.textContent.replace(/[^0-9]/g, ''), 10) || 0;
            el.textContent = formatNumber(current + 1);
        }
        showToast('Liked video!');
    } catch (e) {}
};

function renderVideoCommentsSection(containerId, videoId) {
    const box = document.getElementById(containerId);
    if (!box || !isSafeFirestoreId(videoId)) return;

    box.innerHTML = `
        <h4 class="text-white font-bold text-sm">Comments</h4>
        <div class="flex items-center space-x-2">
            <input id="videoCommentInput_${escapeAttr(videoId)}" type="text" placeholder="Add a public comment..." class="flex-1 bg-dark-800 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-brand-cyan">
            <button type="button" onclick="submitVideoComment('${escapeAttr(videoId)}')" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-bold text-xs cursor-pointer">Sand</button>
        </div>
        <div id="videoCommentsList_${escapeAttr(videoId)}" class="space-y-2.5 pt-2"></div>
    `;

    db.collection('videos').doc(videoId).collection('comments')
        .orderBy('createdAt', 'desc')
        .limit(30)
        .onSnapshot((snap) => {
            const listEl = document.getElementById(`videoCommentsList_${videoId}`);
            if (!listEl) return;
            const items = [];
            snap.forEach(doc => {
                const c = doc.data();
                items.push(`
                    <div class="flex items-start space-x-2.5 bg-dark-800/70 p-2.5 rounded-xl border border-white/5">
                        <img src="${escapeAttr(safeUrl(c.authorAvatar, 'https://picsum.photos/seed/user/60/60'))}" class="w-7 h-7 rounded-full object-cover shrink-0">
                        <div class="min-w-0 flex-1">
                            <p class="text-white text-xs font-bold">${sanitizeHTML(c.authorName || 'User')}</p>
                            <p class="text-gray-300 text-xs mt-0.5 break-words">${sanitizeHTML(c.text || '')}</p>
                        </div>
                    </div>
                `);
            });
            listEl.innerHTML = items.length > 0 ? items.join('') : '<p class="text-gray-500 text-xs">No comments yet. Be the first!</p>';
        }, () => {});
}

window.submitVideoComment = async function (videoId) {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in to comment!', 'error');
        return;
    }
    const inputEl = document.getElementById(`videoCommentInput_${videoId}`);
    const text = (inputEl?.value || '').trim();
    if (!text) return;
    if (typeof containsNSFWText === 'function' && containsNSFWText(text)) {
        showToast('Comment blocked due to restricted words.', 'error');
        return;
    }

    const publisher = getActivePublisherIdentity(activeAuthUser);
    try {
        await db.collection('videos').doc(videoId).collection('comments').add({
            text: sanitizeHTML(text),
            authorName: publisher.name,
            authorEmail: publisher.email,
            authorAvatar: publisher.avatar,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        await db.collection('videos').doc(videoId).update({
            commentsCount: firebase.firestore.FieldValue.increment(1)
        }).catch(() => {});
        if (inputEl) inputEl.value = '';
    } catch (err) {
        showToast('Failed to post comment.', 'error');
    }
};

function openShortInFullscreenFeed(shortId) {
    activeShortsPlaylist = null;
    targetStartShortId = shortId;
    switchPage('shorts');
}
window.openShortInFullscreenFeed = openShortInFullscreenFeed;

function loadShortsFeed(customPlaylist = null, startShortId = null) {
    const container = document.getElementById('shortsFeedContainer');
    if (!container) return;

    let shortsList = Array.isArray(customPlaylist) && customPlaylist.length > 0
        ? customPlaylist
        : globalAllVideos.filter(v => Boolean(v.isShort));

    if (shortsList.length === 0) {
        shortsList = globalAllVideos.slice(0, 10);
    }

    if (startShortId) {
        const idx = shortsList.findIndex(v => getVideoUniqueId(v) === String(startShortId));
        if (idx > 0) {
            const chosen = shortsList.splice(idx, 1)[0];
            shortsList.unshift(chosen);
        }
    }

    if (shortsList.length === 0) {
        container.innerHTML = '<div class="h-full flex items-center justify-center text-gray-400 text-sm p-6">No Shorts available right now.</div>';
        return;
    }

    container.innerHTML = shortsList.map(shortItem => {
        const sId = getVideoUniqueId(shortItem);
        const sTitle = getVideoDisplayTitle(shortItem);
        const sUrl = getVideoPlayUrl(shortItem);
        const sUploader = getVideoUploaderName(shortItem);
        const sEmail = getVideoUploaderEmail(shortItem);
        const sAvatar = getVideoUploaderAvatar(shortItem);

        return `
            <div class="shorts-slide relative w-full h-full snap-start flex items-center justify-center bg-black shrink-0" data-short-id="${escapeAttr(sId)}">
                <video src="${escapeAttr(sUrl)}" loop playsinline preload="metadata" class="w-full h-full object-contain"></video>
                <div class="absolute bottom-20 left-4 right-16 z-10 pointer-events-auto">
                    <div class="flex items-center space-x-2.5 mb-2 cursor-pointer" onclick="openExternalProfileByEmail('${escapeAttr(sEmail)}')">
                        <img src="${escapeAttr(sAvatar)}" class="w-9 h-9 rounded-full object-cover border border-white/30">
                        <span class="text-white font-bold text-sm drop-shadow">${sUploader}</span>
                    </div>
                    <p class="text-white text-xs sm:text-sm font-semibold line-clamp-2 drop-shadow">${sTitle}</p>
                </div>
                <div class="absolute bottom-20 right-3 z-10 flex flex-col items-center space-y-4">
                    <button type="button" onclick="likeActiveVideo('${escapeAttr(sId)}')" class="w-11 h-11 rounded-full bg-black/60 text-white flex flex-col items-center justify-center cursor-pointer">
                        <i class="fa-solid fa-heart text-base text-pink-500"></i>
                        <span class="text-[10px] font-bold mt-0.5">${formatNumber(shortItem.likes || 0)}</span>
                    </button>
                    <button type="button" onclick="openShareModal('${escapeAttr(window.location.href)}', '${escapeAttr(sTitle)}')" class="w-11 h-11 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer">
                        <i class="fa-solid fa-share text-base"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    if (activeShortsObserver) {
        activeShortsObserver.disconnect();
    }

    activeShortsObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            const vid = entry.target.querySelector('video');
            if (!vid) return;
            if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
                vid.play().catch(() => {});
            } else {
                vid.pause();
            }
        });
    }, { root: container, threshold: [0.65] });

    container.querySelectorAll('.shorts-slide').forEach(slide => activeShortsObserver.observe(slide));
    const firstVideo = container.querySelector('.shorts-slide video');
    if (firstVideo) firstVideo.play().catch(() => {});
}

