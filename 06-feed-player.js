// =========================================================================
// 06-feed-player.js - Home Feed, Category Filter, Pinned Player, Shorts & Comments
// =========================================================================
window.globalAllVideos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos : [];
window.globalAllPosts = Array.isArray(window.globalAllPosts) ? window.globalAllPosts : [];
window.globalLiveStreams = Array.isArray(window.globalLiveStreams) ? window.globalLiveStreams : [];
window.activeCategoryFilter = window.activeCategoryFilter || 'all';
window.viewedVideosSession = window.viewedVideosSession || new Set();
window.activeShortsPlaylist = window.activeShortsPlaylist || null;
window.targetStartShortId = window.targetStartShortId || null;
window.activeShortsObserver = window.activeShortsObserver || null;

let _zynqraLiveUnsub = null;
let _zynqraVideosUnsub = null;
let _zynqraPostsUnsub = null;

function _zynqraSafeSanitize(v) {
    if (typeof sanitizeHTML === 'function') return sanitizeHTML(v);
    return String(v || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function _zynqraSafeAttr(v) {
    if (typeof escapeAttr === 'function') return escapeAttr(v);
    return _zynqraSafeSanitize(v).replace(/`/g, '&#96;');
}

function _zynqraSafeUrl(u, fallback = '') {
    if (typeof safeUrl === 'function') return safeUrl(u, fallback);
    try {
        const parsed = new URL(String(u || '').trim());
        return (parsed.protocol === 'https:' || parsed.protocol === 'http:') ? parsed.href : fallback;
    } catch (_) {
        return fallback;
    }
}

function _zynqraFormatNum(n) {
    if (typeof formatNumber === 'function') return formatNumber(n);
    const num = Number(n || 0);
    if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return String(num);
}

function _zynqraIsVisibleContent(item) {
    if (!item) return false;
    if (item.isHidden === true || item.moderationStatus === 'flagged_auto_hidden' || item.moderationStatus === 'hidden_by_admin') {
        return false;
    }
    return true;
}

function _zynqraMergeRecentUploads(type, docsList) {
    const recent = window.ZYNQRA_RECENT_UPLOADS?.[type] || [];
    const map = new Map();
    docsList.forEach(item => {
        const id = String(item.id || item.docId || item.videoUrl || item.imageUrl || Math.random());
        map.set(id, item);
    });
    recent.forEach(item => {
        const id = String(item.id || item.docId || item.videoUrl || item.imageUrl || '');
        if (id && !map.has(id)) {
            map.set(id, item);
        }
    });
    return Array.from(map.values()).filter(_zynqraIsVisibleContent);
}

function getVideoUniqueId(v) {
    return v && (v.id || v.docId || v.videoId || v.url || v.videoUrl) ? String(v.id || v.docId || v.videoId || v.url || v.videoUrl) : '';
}

function getVideoDisplayTitle(v) {
    if (!v) return 'Untitled Video';
    return _zynqraSafeSanitize(v.title || v.name || v.caption || 'Untitled Video');
}

function getVideoDisplayCategory(v) {
    if (!v || !v.category) return 'lifestyle';
    return String(v.category).toLowerCase().trim();
}

function getVideoUploaderName(v) {
    if (!v) return 'Zynqra Creator';
    return _zynqraSafeSanitize(v.uploaderName || v.authorName || v.channelName || v.uploader || 'Zynqra Creator');
}

function getVideoUploaderEmail(v) {
    if (!v) return '';
    return String(v.uploaderEmail || v.authorEmail || v.userEmail || v.email || '').toLowerCase().trim();
}

function getVideoUploaderAvatar(v) {
    const raw = v?.uploaderAvatar || v?.authorAvatar || v?.channelAvatar || '';
    return _zynqraSafeUrl(raw, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe');
}

function getVideoPlayUrl(v) {
    return _zynqraSafeUrl(v?.videoUrl || v?.url || v?.src || '', '');
}

function getVideoThumbUrl(v) {
    return _zynqraSafeUrl(
        v?.thumbnailUrl || v?.thumbnail || v?.thumb || v?.poster || '',
        `https://picsum.photos/seed/${encodeURIComponent(getVideoUniqueId(v) || 'zynqra')}/640/360`
    );
}

// YouTube-style Long Video Card
function renderVideoCardHTML(video, isCompact = false) {
    const vidId = getVideoUniqueId(video);
    const title = getVideoDisplayTitle(video);
    const uploaderName = getVideoUploaderName(video);
    const uploaderEmail = getVideoUploaderEmail(video);
    const uploaderAvatar = getVideoUploaderAvatar(video);
    const thumbUrl = getVideoThumbUrl(video);
    const views = Number(video.views || 0);
    const category = _zynqraSafeSanitize(getVideoDisplayCategory(video));
    const isShort = Boolean(video.isShort);

    const clickAction = isShort
        ? `openShortInFullscreenFeed('${_zynqraSafeAttr(vidId)}')`
        : `openPinnedLongVideoPlayer('${_zynqraSafeAttr(vidId)}')`;

    return `
        <article class="group bg-[#12141a] hover:bg-[#181c24] border border-white/10 rounded-2xl overflow-hidden transition duration-150 flex flex-col cursor-pointer shadow-lg" onclick="${clickAction}">
            <div class="relative ${isShort ? 'aspect-[9/16] max-h-80' : 'aspect-video'} bg-black overflow-hidden">
                <img src="${_zynqraSafeAttr(thumbUrl)}" alt="${_zynqraSafeAttr(title)}" loading="lazy" class="w-full h-full object-cover group-hover:scale-[1.03] transition duration-200">
                <span class="absolute bottom-2 right-2 bg-black/80 text-white text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wide">${isShort ? 'TikTok Short' : category}</span>
                ${isShort ? '<span class="absolute top-2 left-2 bg-brand-cyan text-dark-950 text-[10px] font-black px-2 py-0.5 rounded-md uppercase">Short</span>' : ''}
            </div>
            <div class="p-3.5 flex items-start space-x-3 flex-1">
                <img src="${_zynqraSafeAttr(uploaderAvatar)}" alt="${_zynqraSafeAttr(uploaderName)}" onclick="event.stopPropagation(); openExternalProfileByEmail('${_zynqraSafeAttr(uploaderEmail)}')" class="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0 hover:border-brand-cyan transition">
                <div class="min-w-0 flex-1">
                    <h3 class="text-white font-bold text-sm line-clamp-2 leading-snug group-hover:text-brand-cyan transition">${title}</h3>
                    <p onclick="event.stopPropagation(); openExternalProfileByEmail('${_zynqraSafeAttr(uploaderEmail)}')" class="text-gray-400 text-xs mt-1 hover:text-white truncate">${uploaderName}</p>
                    <p class="text-gray-500 text-[11px] mt-0.5">${_zynqraFormatNum(views)} views</p>
                </div>
            </div>
        </article>
    `;
}

// TikTok-style Shorts Shelf Card
function renderShortShelfCardHTML(shortItem) {
    const sId = getVideoUniqueId(shortItem);
    const title = getVideoDisplayTitle(shortItem);
    const thumb = getVideoThumbUrl(shortItem);
    const creator = getVideoUploaderName(shortItem);
    const likes = Number(shortItem.likes || 0);

    return `
        <div class="w-40 sm:w-44 shrink-0 group cursor-pointer rounded-2xl overflow-hidden bg-[#141720] border border-white/10 hover:border-brand-cyan/60 transition" onclick="openShortInFullscreenFeed('${_zynqraSafeAttr(sId)}')">
            <div class="relative aspect-[9/16] bg-black overflow-hidden">
                <img src="${_zynqraSafeAttr(thumb)}" alt="${_zynqraSafeAttr(title)}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition duration-200">
                <div class="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent"></div>
                <span class="absolute top-2 left-2 bg-pink-600/90 text-white text-[10px] font-black px-2 py-0.5 rounded-full">SHORT</span>
                <div class="absolute bottom-2.5 left-2.5 right-2.5">
                    <p class="text-white text-xs font-bold line-clamp-2 leading-tight">${title}</p>
                    <p class="text-gray-300 text-[10px] mt-1 truncate">${creator} • ${_zynqraFormatNum(likes)} ♥</p>
                </div>
            </div>
        </div>
    `;
}

// Live Stream Card
function renderLiveStreamCardHTML(stream) {
    const streamId = _zynqraSafeAttr(stream.id || '');
    const title = _zynqraSafeSanitize(stream.title || 'Live Broadcast');
    const hostName = _zynqraSafeSanitize(stream.hostName || 'Creator');
    const hostAvatar = _zynqraSafeUrl(stream.hostAvatar || '', 'https://ui-avatars.com/api/?name=Live&background=ef4444&color=fff');
    const thumb = _zynqraSafeUrl(stream.thumbnailUrl || '', `https://picsum.photos/seed/live_${encodeURIComponent(streamId || '1')}/640/360`);
    const viewers = Number(stream.viewersCount || 1);

    return `
        <article class="bg-[#14141a] border border-red-500/30 rounded-2xl overflow-hidden shadow-lg">
            <div class="relative aspect-video bg-black overflow-hidden">
                <img src="${_zynqraSafeAttr(thumb)}" alt="${_zynqraSafeAttr(title)}" class="w-full h-full object-cover">
                <span class="absolute top-2.5 left-2.5 bg-red-600 text-white text-[10px] font-black px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
                    <span class="w-1.5 h-1.5 rounded-full bg-white animate-ping"></span> LIVE
                </span>
                <span class="absolute bottom-2.5 right-2.5 bg-black/75 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">${_zynqraFormatNum(viewers)} watching</span>
            </div>
            <div class="p-3.5 flex items-center gap-3">
                <img src="${_zynqraSafeAttr(hostAvatar)}" class="w-9 h-9 rounded-full object-cover border border-red-500/40 shrink-0" alt="">
                <div class="min-w-0 flex-1">
                    <h4 class="text-white text-sm font-bold truncate">${title}</h4>
                    <p class="text-gray-400 text-xs truncate">${hostName}</p>
                </div>
            </div>
        </article>
    `;
}

// Facebook-style Community Post Card
function renderCommunityPostCardHTML(post) {
    const postId = _zynqraSafeAttr(post.id || '');
    const authorName = _zynqraSafeSanitize(post.authorName || 'Zynqra User');
    const authorEmail = _zynqraSafeAttr(post.authorEmail || '');
    const authorAvatar = _zynqraSafeUrl(post.authorAvatar || '', 'https://ui-avatars.com/api/?name=User&background=1877f2&color=fff');
    const content = _zynqraSafeSanitize(post.content || '');
    const imageUrl = _zynqraSafeUrl(post.imageUrl || '', '');
    const likes = Number(post.likesCount || 0);
    const comments = Number(post.commentsCount || 0);
    const visLabel = post.followersOnly || post.visibility === 'followers_only' ? 'Followers Only' : 'Public';

    return `
        <article class="bg-[#13161e] border border-white/10 rounded-2xl overflow-hidden shadow-lg max-w-2xl w-full mx-auto">
            <div class="p-3.5 flex items-center justify-between gap-2">
                <div class="flex items-center gap-2.5 min-w-0 cursor-pointer" onclick="openExternalProfileByEmail('${authorEmail}')">
                    <img src="${_zynqraSafeAttr(authorAvatar)}" class="w-10 h-10 rounded-full object-cover border border-white/15 shrink-0" alt="">
                    <div class="min-w-0">
                        <p class="text-white text-sm font-bold truncate">${authorName}</p>
                        <p class="text-gray-400 text-[11px]">${visLabel}</p>
                    </div>
                </div>
                <button type="button" onclick="window.reportContentByUser && window.reportContentByUser('posts', '${postId}', 'Post report')" class="text-xs text-gray-400 hover:text-red-400 px-2 py-1 rounded-lg cursor-pointer">
                    <i class="fa-regular fa-flag"></i>
                </button>
            </div>
            ${content ? `<div class="px-4 pb-3 text-sm text-gray-100 whitespace-pre-line leading-relaxed">${content}</div>` : ''}
            ${imageUrl ? `<div class="bg-black border-y border-white/5"><img src="${_zynqraSafeAttr(imageUrl)}" loading="lazy" class="w-full max-h-[520px] object-cover" alt=""></div>` : ''}
            <div class="px-4 py-2.5 flex items-center justify-between text-xs text-gray-400 border-t border-white/5">
                <button type="button" onclick="likeCommunityPost('${postId}')" class="flex items-center gap-1.5 hover:text-brand-cyan font-semibold cursor-pointer">
                    <i class="fa-regular fa-thumbs-up"></i> <span id="postLikes_${postId}">${_zynqraFormatNum(likes)}</span> Like
                </button>
                <span>${_zynqraFormatNum(comments)} Comments</span>
                <button type="button" onclick="openShareModal('${_zynqraSafeAttr(window.location.href)}', '${authorName}')" class="flex items-center gap-1.5 hover:text-white font-semibold cursor-pointer">
                    <i class="fa-solid fa-share"></i> Share
                </button>
            </div>
        </article>
    `;
}

window.likeCommunityPost = async function (postId) {
    if (!postId || typeof db === 'undefined') return;
    try {
        await db.collection('posts').doc(postId).update({
            likesCount: firebase.firestore.FieldValue.increment(1)
        });
        const el = document.getElementById(`postLikes_${postId}`);
        if (el) {
            const cur = parseInt(el.textContent.replace(/[^0-9]/g, ''), 10) || 0;
            el.textContent = _zynqraFormatNum(cur + 1);
        }
    } catch (_) {}
};

function _zynqraEnsureHomeSections() {
    const grid = document.getElementById('videosGrid');
    if (!grid || !grid.parentElement) return null;

    let wrapper = document.getElementById('zynqraRichHomeFeedSections');
    if (!wrapper) {
        wrapper = document.createElement('div');
        wrapper.id = 'zynqraRichHomeFeedSections';
        wrapper.className = 'space-y-6 mb-6';
        wrapper.innerHTML = `
            <section id="zynqraHomeLiveSection" class="hidden space-y-3">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-extrabold text-sm sm:text-base flex items-center gap-2">
                        <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span> Live Now
                    </h3>
                </div>
                <div id="zynqraHomeLiveGrid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"></div>
            </section>

            <section id="zynqraHomeShortsSection" class="hidden space-y-3">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-extrabold text-sm sm:text-base flex items-center gap-2">
                        <i class="fa-solid fa-bolt text-pink-500"></i> Shorts
                    </h3>
                    <button type="button" onclick="switchPage('shorts')" class="text-xs font-bold text-brand-cyan hover:underline cursor-pointer">View all</button>
                </div>
                <div id="zynqraHomeShortsShelf" class="flex gap-3 overflow-x-auto pb-2"></div>
            </section>

            <section id="zynqraHomePostsSection" class="hidden space-y-4">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-extrabold text-sm sm:text-base flex items-center gap-2">
                        <i class="fa-regular fa-images text-[#1877f2]"></i> Community Posts
                    </h3>
                </div>
                <div id="zynqraHomePostsFeed" class="space-y-4"></div>
            </section>
        `;
        grid.parentElement.insertBefore(wrapper, grid);
    }
    return wrapper;
}

function renderHomeVideosGrid(videosList) {
    const grid = document.getElementById('videosGrid');
    const emptyState = document.getElementById('emptyFeedState');
    if (!grid) return;

    _zynqraEnsureHomeSections();

    const liveSec = document.getElementById('zynqraHomeLiveSection');
    const liveGrid = document.getElementById('zynqraHomeLiveGrid');
    const shortsSec = document.getElementById('zynqraHomeShortsSection');
    const shortsShelf = document.getElementById('zynqraHomeShortsShelf');
    const postsSec = document.getElementById('zynqraHomePostsSection');
    const postsFeed = document.getElementById('zynqraHomePostsFeed');

    const filterMode = String(window.activeCategoryFilter || 'all').toLowerCase().trim();
    const allVideos = Array.isArray(window.globalAllVideos) ? window.globalAllVideos.filter(_zynqraIsVisibleContent) : [];
    const allShorts = allVideos.filter(v => Boolean(v.isShort));
    const allLongVideos = Array.isArray(videosList) ? videosList.filter(_zynqraIsVisibleContent) : allVideos.filter(v => !v.isShort);
    const allPosts = Array.isArray(window.globalAllPosts) ? window.globalAllPosts.filter(_zynqraIsVisibleContent) : [];
    const activeLives = Array.isArray(window.globalLiveStreams) ? window.globalLiveStreams.filter(s => s.isLive !== false && _zynqraIsVisibleContent(s)) : [];

    // Live Section
    if (liveSec && liveGrid) {
        if ((filterMode === 'all' || filterMode === 'home' || filterMode === 'live') && activeLives.length > 0) {
            liveSec.classList.remove('hidden');
            liveGrid.innerHTML = activeLives.map(renderLiveStreamCardHTML).join('');
        } else {
            liveSec.classList.add('hidden');
            liveGrid.innerHTML = '';
        }
    }

    // Shorts Shelf
    if (shortsSec && shortsShelf) {
        if ((filterMode === 'all' || filterMode === 'home' || filterMode === 'shorts') && allShorts.length > 0) {
            shortsSec.classList.remove('hidden');
            shortsShelf.innerHTML = allShorts.slice(0, 12).map(renderShortShelfCardHTML).join('');
        } else {
            shortsSec.classList.add('hidden');
            shortsShelf.innerHTML = '';
        }
    }

    // Posts Section (Facebook-style / Following)
    if (postsSec && postsFeed) {
        if (filterMode === 'posts' || filterMode === 'following') {
            postsSec.classList.remove('hidden');
            postsFeed.innerHTML = allPosts.length > 0
                ? allPosts.map(renderCommunityPostCardHTML).join('')
                : '<div class="text-center text-gray-400 text-sm py-8">No posts available yet.</div>';
        } else if (filterMode === 'all' || filterMode === 'home') {
            if (allPosts.length > 0) {
                postsSec.classList.remove('hidden');
                postsFeed.innerHTML = allPosts.slice(0, 6).map(renderCommunityPostCardHTML).join('');
            } else {
                postsSec.classList.add('hidden');
            }
        } else {
            postsSec.classList.add('hidden');
        }
    }

    // Main Videos Grid
    if (filterMode === 'posts' || filterMode === 'following' || filterMode === 'live') {
        grid.innerHTML = '';
        if (emptyState) emptyState.classList.add('hidden');
        return;
    }

    const listToRender = filterMode === 'shorts' ? allShorts : allLongVideos;

    if (listToRender.length === 0 && (filterMode !== 'all' || (allShorts.length === 0 && allPosts.length === 0 && activeLives.length === 0))) {
        grid.innerHTML = '';
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }

    if (emptyState) emptyState.classList.add('hidden');
    grid.innerHTML = listToRender.map(v => renderVideoCardHTML(v, false)).join('');
}

function filterVideosByCategory(categorySlug, clickedBtn = null) {
    const cleanCat = String(categorySlug || 'all').toLowerCase().trim();
    window.activeCategoryFilter = cleanCat;

    document.querySelectorAll('.category-filter-btn, [data-category]').forEach(btn => {
        const btnCat = String(btn.getAttribute('data-category') || btn.textContent || '').toLowerCase().trim();
        const active = btnCat === cleanCat || (cleanCat === 'all' && (btnCat === 'all' || btnCat === 'home'));
        btn.classList.toggle('zynqra-cat-glow', active);
    });

    if (clickedBtn) {
        clickedBtn.classList.add('zynqra-cat-glow');
    }

    const allLongVideos = (window.globalAllVideos || []).filter(v => !v.isShort && _zynqraIsVisibleContent(v));
    if (cleanCat === 'all' || cleanCat === 'home' || cleanCat === 'shorts' || cleanCat === 'posts' || cleanCat === 'following' || cleanCat === 'live') {
        renderHomeVideosGrid(allLongVideos);
    } else {
        const filtered = allLongVideos.filter(v => getVideoDisplayCategory(v) === cleanCat);
        renderHomeVideosGrid(filtered);
    }
}
window.filterVideosByCategory = filterVideosByCategory;

function setupCategoryFilters() {
    if (document.body.dataset.zynqraCatBound) return;
    document.body.dataset.zynqraCatBound = '1';
    document.addEventListener('click', (e) => {
        const catBtn = e.target.closest('.category-filter-btn, [data-category]');
        if (!catBtn) return;
        const catVal = catBtn.getAttribute('data-category') || catBtn.textContent.trim().toLowerCase();
        filterVideosByCategory(catVal, catBtn);
    });
}

function setupSearchFilter() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput || searchInput.dataset.zynqraSearchBound) return;
    searchInput.dataset.zynqraSearchBound = '1';

    searchInput.addEventListener('input', (e) => {
        const q = String(e.target.value || '').toLowerCase().trim();
        const baseList = (window.globalAllVideos || []).filter(v => !v.isShort && _zynqraIsVisibleContent(v));
        if (!q) {
            filterVideosByCategory(window.activeCategoryFilter);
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
    if (typeof db === 'undefined') return;
    if (typeof _zynqraVideosUnsub === 'function') _zynqraVideosUnsub();

    _zynqraVideosUnsub = db.collection('videos')
        .orderBy('createdAt', 'desc')
        .limit(80)
        .onSnapshot((snapshot) => {
            const fetched = [];
            snapshot.forEach(doc => fetched.push({ id: doc.id, ...doc.data() }));
            window.globalAllVideos = _zynqraMergeRecentUploads('videos', fetched);
            window.isInitialFeedLoaded = true;

            filterVideosByCategory(window.activeCategoryFilter || 'all');

            const shortsPage = document.getElementById('page-shorts');
            if (shortsPage && !shortsPage.classList.contains('hidden')) {
                loadShortsFeed(window.activeShortsPlaylist, window.targetStartShortId);
            }
        }, () => {
            window.globalAllVideos = _zynqraMergeRecentUploads('videos', window.globalAllVideos || []);
            filterVideosByCategory(window.activeCategoryFilter || 'all');
        });
}

function listenToRealtimeCommunityPosts() {
    if (typeof db === 'undefined') return;
    if (typeof _zynqraPostsUnsub === 'function') _zynqraPostsUnsub();

    _zynqraPostsUnsub = db.collection('posts')
        .orderBy('createdAt', 'desc')
        .limit(40)
        .onSnapshot((snapshot) => {
            const posts = [];
            snapshot.forEach(doc => posts.push({ id: doc.id, ...doc.data() }));
            window.globalAllPosts = _zynqraMergeRecentUploads('posts', posts);
            window.isInitialPostsLoaded = true;
            renderHomeVideosGrid((window.globalAllVideos || []).filter(v => !v.isShort));
        }, () => {
            window.globalAllPosts = _zynqraMergeRecentUploads('posts', window.globalAllPosts || []);
            renderHomeVideosGrid((window.globalAllVideos || []).filter(v => !v.isShort));
        });
}

function listenToRealtimeLiveStreams() {
    if (typeof db === 'undefined') return;
    if (typeof _zynqraLiveUnsub === 'function') _zynqraLiveUnsub();

    _zynqraLiveUnsub = db.collection('liveStreams')
        .where('isLive', '==', true)
        .limit(20)
        .onSnapshot((snapshot) => {
            const streams = [];
            snapshot.forEach(doc => streams.push({ id: doc.id, ...doc.data() }));
            window.globalLiveStreams = streams.filter(_zynqraIsVisibleContent);
            renderHomeVideosGrid((window.globalAllVideos || []).filter(v => !v.isShort));
        }, () => {});
}

// Expose refresh hooks for 05-studio-upload.js
window.loadVideos = function () {
    listenToRealtimeVideos();
    listenToRealtimeLiveStreams();
    filterVideosByCategory(window.activeCategoryFilter || 'all');
};
window.renderHomeFeed = function () {
    renderHomeVideosGrid((window.globalAllVideos || []).filter(v => !v.isShort));
};
window.loadPosts = function () {
    listenToRealtimeCommunityPosts();
};
window.loadFollowingFeed = function () {
    window.activeCategoryFilter = 'following';
    renderHomeVideosGrid((window.globalAllVideos || []).filter(v => !v.isShort));
};
window.renderFollowingFeed = window.loadFollowingFeed;

async function openPinnedLongVideoPlayer(videoId) {
    const video = (window.globalAllVideos || []).find(v => getVideoUniqueId(v) === String(videoId));
    if (!video) {
        if (typeof showToast === 'function') showToast('Video not found!', 'error');
        return;
    }

    window.activeVideo = video;
    const playUrl = getVideoPlayUrl(video);
    if (!playUrl) {
        if (typeof showToast === 'function') showToast('Invalid video stream URL.', 'error');
        return;
    }

    if (typeof switchPage === 'function') switchPage('home');
    const inlineContainer = document.getElementById('inlineWatchContainer');
    const homeDefaultFeedView = document.getElementById('homeDefaultFeedView');
    if (inlineContainer) inlineContainer.classList.remove('hidden');
    if (homeDefaultFeedView) homeDefaultFeedView.classList.add('hidden');

    if (typeof setPinnedLongPlayerHeaderMode === 'function') setPinnedLongPlayerHeaderMode(true);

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
    if (!window.viewedVideosSession.has(vidUniqueId)) {
        window.viewedVideosSession.add(vidUniqueId);
        if (typeof isSafeFirestoreId === 'function' && isSafeFirestoreId(vidUniqueId) && typeof db !== 'undefined') {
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
                <div class="flex items-center space-x-3 cursor-pointer" onclick="openExternalProfileByEmail('${_zynqraSafeAttr(uploaderEmail)}')">
                    <img src="${_zynqraSafeAttr(uploaderAvatar)}" class="w-10 h-10 rounded-full object-cover border border-white/15">
                    <div>
                        <p class="text-white text-sm font-bold">${uploaderName}</p>
                        <p class="text-gray-400 text-xs">${_zynqraFormatNum(Number(video.views || 0) + 1)} views</p>
                    </div>
                </div>
                <div class="flex items-center space-x-2">
                    <button type="button" onclick="likeActiveVideo('${_zynqraSafeAttr(vidUniqueId)}')" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer">
                        <i class="fa-regular fa-thumbs-up mr-1"></i> <span id="activeVideoLikesCount">${_zynqraFormatNum(video.likes || 0)}</span>
                    </button>
                    <button type="button" onclick="openShareModal('${_zynqraSafeAttr(window.location.href)}', '${_zynqraSafeAttr(getVideoDisplayTitle(video))}')" class="px-3.5 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-bold cursor-pointer">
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
    if (typeof setPinnedLongPlayerHeaderMode === 'function') setPinnedLongPlayerHeaderMode(false);
};

window.likeActiveVideo = async function (videoId) {
    if (typeof isSafeFirestoreId === 'function' && !isSafeFirestoreId(videoId)) return;
    if (typeof db === 'undefined') return;
    try {
        await db.collection('videos').doc(videoId).update({
            likes: firebase.firestore.FieldValue.increment(1)
        });
        const el = document.getElementById('activeVideoLikesCount');
        if (el) {
            const current = parseInt(el.textContent.replace(/[^0-9]/g, ''), 10) || 0;
            el.textContent = _zynqraFormatNum(current + 1);
        }
        if (typeof showToast === 'function') showToast('Liked video!');
    } catch (e) {}
};

function renderVideoCommentsSection(containerId, videoId) {
    const box = document.getElementById(containerId);
    if (!box || typeof db === 'undefined') return;

    box.innerHTML = `
        <h4 class="text-white font-bold text-sm">Comments</h4>
        <div class="flex items-center space-x-2">
            <input id="videoCommentInput_${_zynqraSafeAttr(videoId)}" type="text" placeholder="Add a public comment..." class="flex-1 bg-dark-800 border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-brand-cyan">
            <button type="button" onclick="submitVideoComment('${_zynqraSafeAttr(videoId)}')" class="px-4 py-2 rounded-xl bg-brand-cyan text-dark-950 font-bold text-xs cursor-pointer">Send</button>
        </div>
        <div id="videoCommentsList_${_zynqraSafeAttr(videoId)}" class="space-y-2.5 pt-2"></div>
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
                        <img src="${_zynqraSafeAttr(_zynqraSafeUrl(c.authorAvatar, 'https://picsum.photos/seed/user/60/60'))}" class="w-7 h-7 rounded-full object-cover shrink-0">
                        <div class="min-w-0 flex-1">
                            <p class="text-white text-xs font-bold">${_zynqraSafeSanitize(c.authorName || 'User')}</p>
                            <p class="text-gray-300 text-xs mt-0.5 break-words">${_zynqraSafeSanitize(c.text || '')}</p>
                        </div>
                    </div>
                `);
            });
            listEl.innerHTML = items.length > 0 ? items.join('') : '<p class="text-gray-500 text-xs">No comments yet. Be the first!</p>';
        }, () => {});
}

window.submitVideoComment = async function (videoId) {
    const activeAuthUser = (typeof firebase !== 'undefined' && firebase.auth && firebase.auth().currentUser) || window.currentUser;
    if (!activeAuthUser) {
        if (typeof showToast === 'function') showToast('Please sign in to comment!', 'error');
        return;
    }
    const inputEl = document.getElementById(`videoCommentInput_${videoId}`);
    const text = (inputEl?.value || '').trim();
    if (!text) return;
    if (typeof containsNSFWText === 'function' && containsNSFWText(text)) {
        if (typeof showToast === 'function') showToast('Comment blocked due to restricted words.', 'error');
        return;
    }

    const publisher = typeof getActivePublisherIdentity === 'function'
        ? getActivePublisherIdentity(activeAuthUser)
        : { name: activeAuthUser.displayName || 'User', email: activeAuthUser.email || '', avatar: '' };

    try {
        await db.collection('videos').doc(videoId).collection('comments').add({
            text: _zynqraSafeSanitize(text),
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
        if (typeof showToast === 'function') showToast('Failed to post comment.', 'error');
    }
};

function openShortInFullscreenFeed(shortId) {
    window.activeShortsPlaylist = null;
    window.targetStartShortId = shortId;
    if (typeof switchPage === 'function') switchPage('shorts');
}
window.openShortInFullscreenFeed = openShortInFullscreenFeed;

function loadShortsFeed(customPlaylist = null, startShortId = null) {
    const container = document.getElementById('shortsFeedContainer');
    if (!container) return;

    const allVideos = (window.globalAllVideos || []).filter(_zynqraIsVisibleContent);
    let shortsList = Array.isArray(customPlaylist) && customPlaylist.length > 0
        ? customPlaylist
        : allVideos.filter(v => Boolean(v.isShort));

    if (shortsList.length === 0) {
        shortsList = allVideos.slice(0, 10);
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
            <div class="shorts-slide relative w-full h-full snap-start flex items-center justify-center bg-black shrink-0" data-short-id="${_zynqraSafeAttr(sId)}">
                <video src="${_zynqraSafeAttr(sUrl)}" loop playsinline preload="metadata" class="w-full h-full object-contain"></video>
                <div class="absolute bottom-20 left-4 right-16 z-10 pointer-events-auto">
                    <div class="flex items-center space-x-2.5 mb-2 cursor-pointer" onclick="openExternalProfileByEmail('${_zynqraSafeAttr(sEmail)}')">
                        <img src="${_zynqraSafeAttr(sAvatar)}" class="w-9 h-9 rounded-full object-cover border border-white/30">
                        <span class="text-white font-bold text-sm drop-shadow">${sUploader}</span>
                    </div>
                    <p class="text-white text-xs sm:text-sm font-semibold line-clamp-2 drop-shadow">${sTitle}</p>
                </div>
                <div class="absolute bottom-20 right-3 z-10 flex flex-col items-center space-y-4">
                    <button type="button" onclick="likeActiveVideo('${_zynqraSafeAttr(sId)}')" class="w-11 h-11 rounded-full bg-black/60 text-white flex flex-col items-center justify-center cursor-pointer">
                        <i class="fa-solid fa-heart text-base text-pink-500"></i>
                        <span class="text-[10px] font-bold mt-0.5">${_zynqraFormatNum(shortItem.likes || 0)}</span>
                    </button>
                    <button type="button" onclick="openShareModal('${_zynqraSafeAttr(window.location.href)}', '${_zynqraSafeAttr(sTitle)}')" class="w-11 h-11 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer">
                        <i class="fa-solid fa-share text-base"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    if (window.activeShortsObserver) {
        window.activeShortsObserver.disconnect();
    }

    window.activeShortsObserver = new IntersectionObserver((entries) => {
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

    container.querySelectorAll('.shorts-slide').forEach(slide => window.activeShortsObserver.observe(slide));
    const firstVideo = container.querySelector('.shorts-slide video');
    if (firstVideo) firstVideo.play().catch(() => {});
}
window.loadShortsFeed = loadShortsFeed;

document.addEventListener('DOMContentLoaded', () => {
    setupCategoryFilters();
    setupSearchFilter();
    listenToRealtimeVideos();
    listenToRealtimeCommunityPosts();
    listenToRealtimeLiveStreams();
});

window.addEventListener('zynqra:content-published', () => {
    window.globalAllVideos = _zynqraMergeRecentUploads('videos', window.globalAllVideos || []);
    window.globalAllPosts = _zynqraMergeRecentUploads('posts', window.globalAllPosts || []);
    filterVideosByCategory(window.activeCategoryFilter || 'all');
});
