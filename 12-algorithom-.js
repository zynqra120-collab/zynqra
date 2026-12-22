// =========================================================================
// 12-algorithom-.js - Zynqra Hybrid Feed, Search, Friends & Media Engine
// Compatible with Firebase (compat/modular bridge) + Cloudflare R2/Worker
// =========================================================================
(() => {
    if (window.__ZYNQRA_ALGO_LOADED__) return;
    window.__ZYNQRA_ALGO_LOADED__ = true;

    const ALGO_CONFIG = {
        weights: {
            watchCompletion: 3.2,
            engagement: 2.1,
            freshness: 2.4,
            languageMatch: 3.0,
            countryMatch: 2.2,
            friendBoost: 3.5,
            creatorAffinity: 2.0,
            searchRelevance: 6.5,
            coldStartBonus: 1.1
        },
        halfLifeHours: 48,
        maxSameCreatorInRow: 2,
        explorationRatio: 0.15,
        maxSearchResults: 60,
        cloudflareR2Base: String(window.ZYNQRA_R2_BASE_URL || '').replace(/\/+$/, ''),
        workerMediaEndpoint: String(window.ZYNQRA_MEDIA_API_URL || 'https://zynqra-api.sadhinahmed718.workers.dev')
    };

    const SCRIPT_LANG_MAP = [
        { regex: /[\u0980-\u09FF]/, lang: 'bn', countries: ['BD', 'IN'] },
        { regex: /[\u0900-\u097F]/, lang: 'hi', countries: ['IN', 'NP'] },
        { regex: /[\u0600-\u06FF]/, lang: 'ar', countries: ['SA', 'AE', 'BD'] },
        { regex: /[\u4E00-\u9FFF]/, lang: 'zh', countries: ['CN', 'SG', 'TW'] },
        { regex: /[\u3040-\u30FF]/, lang: 'ja', countries: ['JP'] },
        { regex: /[\uAC00-\uD7AF]/, lang: 'ko', countries: ['KR'] }
    ];

    const ROMAN_HINTS = {
        bn: ['bangla', 'bd', 'dhaka', 'natok', 'waz', 'gaan', 'sadhin', 'sylhet', 'chittagong', 'rajshahi'],
        hi: ['hindi', 'bollywood', 'shayari', 'desh', 'mumbai', 'song'],
        en: ['vlog', 'tutorial', 'gaming', 'tech', 'shorts', 'review', 'news']
    };

    const _sessionShownIds = new Set();
    const _signalCache = {
        loadedFor: '',
        watchedIds: new Set(),
        likedCreators: new Map(),
        hiddenIds: new Set(),
        friendEmails: new Set(),
        followingEmails: new Set()
    };

    function _norm(v) {
        return String(v || '').toLowerCase().trim();
    }

    function _num(v, fallback = 0) {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
    }

    function _safeUrl(url) {
        const raw = String(url || '').trim();
        if (!raw) return '';
        if (/^https?:\/\//i.test(raw)) return raw;
        if (raw.startsWith('/') && ALGO_CONFIG.cloudflareR2Base) {
            return `${ALGO_CONFIG.cloudflareR2Base}${raw}`;
        }
        if (ALGO_CONFIG.cloudflareR2Base && !raw.includes('..')) {
            return `${ALGO_CONFIG.cloudflareR2Base}/${raw.replace(/^\/+/, '')}`;
        }
        return '';
    }

    // ---------------------------------------------------------------------
    // 1. Language & Country Detection (Search Query + User Profile)
    // ---------------------------------------------------------------------
    function detectQueryLanguageAndCountry(query = '', fallbackLang = 'bn', fallbackCountry = 'BD') {
        const q = String(query || '').trim();
        if (!q) {
            return {
                lang: _norm(fallbackLang) || 'bn',
                countries: [_norm(fallbackCountry).toUpperCase() || 'BD'],
                isExplicitSearch: false
            };
        }

        for (const item of SCRIPT_LANG_MAP) {
            if (item.regex.test(q)) {
                return { lang: item.lang, countries: item.countries, isExplicitSearch: true };
            }
        }

        const lower = _norm(q);
        for (const [lang, hints] of Object.entries(ROMAN_HINTS)) {
            if (hints.some(h => lower.includes(h))) {
                const countries = lang === 'bn' ? ['BD', 'IN'] : lang === 'hi' ? ['IN'] : ['US', 'GB', 'BD'];
                return { lang, countries, isExplicitSearch: true };
            }
        }

        return {
            lang: _norm(fallbackLang) || 'en',
            countries: [_norm(fallbackCountry).toUpperCase() || 'BD', 'US'],
            isExplicitSearch: true
        };
    }

    function getUserContext() {
        const u = window.currentUser || {};
        const authEmail = _norm(u.email || window.firebase?.auth?.()?.currentUser?.email);
        const preferredLang = _norm(u.preferredLanguage || u.language || localStorage.getItem('zynqra_lang') || 'bn');
        const country = String(u.country || localStorage.getItem('zynqra_country') || 'BD').toUpperCase();

        try {
            const lsHidden = JSON.parse(localStorage.getItem('zynqra_hidden_items') || '[]');
            lsHidden.forEach(id => _signalCache.hiddenIds.add(String(id)));
        } catch (_) {}

        return { authEmail, preferredLang, country };
    }

    // ---------------------------------------------------------------------
    // 2. Firebase Signals Loader (Friends, Following, Watch History, Likes)
    // ---------------------------------------------------------------------
    async function syncUserSignalsFromFirebase(force = false) {
        const { authEmail } = getUserContext();
        if (!authEmail || typeof window.db === 'undefined') return _signalCache;
        if (!force && _signalCache.loadedFor === authEmail) return _signalCache;

        _signalCache.loadedFor = authEmail;
        try {
            const userDoc = await window.db.collection('users').doc(authEmail).get().catch(() => null);
            if (userDoc && userDoc.exists) {
                const d = userDoc.data() || {};
                (d.friends || []).forEach(e => _signalCache.friendEmails.add(_norm(e)));
                (d.following || []).forEach(e => _signalCache.followingEmails.add(_norm(e)));
                (d.hiddenItems || []).forEach(id => _signalCache.hiddenIds.add(String(id)));
            }

            const historySnap = await window.db
                .collection('users').doc(authEmail).collection('watchHistory')
                .limit(100).get().catch(() => null);
            if (historySnap) {
                historySnap.forEach(doc => {
                    const hd = doc.data() || {};
                    _signalCache.watchedIds.add(doc.id);
                    const creator = _norm(hd.creatorEmail);
                    if (creator) {
                        _signalCache.likedCreators.set(creator, (_signalCache.likedCreators.get(creator) || 0) + _num(hd.completionRatio, 0.5));
                    }
                });
            }
        } catch (_) {}

        return _signalCache;
    }

    // ---------------------------------------------------------------------
    // 3. Telemetry / Watch Event Logger (Anti-Spam + Completion Score)
    // ---------------------------------------------------------------------
    const _lastEventAt = new Map();
    async function recordInteraction(eventType, item = {}, meta = {}) {
        const itemId = String(item.id || item.docId || meta.itemId || '').trim();
        if (!itemId) return;

        const key = `${eventType}:${itemId}`;
        const now = Date.now();
        if (now - (_lastEventAt.get(key) || 0) < 2500) return;
        _lastEventAt.set(key, now);

        const creatorEmail = _norm(item.uploaderEmail || item.authorEmail || item.email);
        const completion = Math.max(0, Math.min(1, _num(meta.completionRatio, eventType === 'complete' ? 1 : 0.25)));

        if (eventType === 'hide' || eventType === 'not_interested') {
            _signalCache.hiddenIds.add(itemId);
            try {
                const arr = Array.from(_signalCache.hiddenIds).slice(-300);
                localStorage.setItem('zynqra_hidden_items', JSON.stringify(arr));
            } catch (_) {}
        }

        if (creatorEmail && ['like', 'share', 'complete', 'watch'].includes(eventType)) {
            const delta = eventType === 'like' ? 1.5 : eventType === 'share' ? 2.5 : completion * 2;
            _signalCache.likedCreators.set(creatorEmail, (_signalCache.likedCreators.get(creatorEmail) || 0) + delta);
        }

        const { authEmail } = getUserContext();
        if (authEmail && typeof window.db !== 'undefined' && ['like', 'share', 'complete', 'hide'].includes(eventType)) {
            window.db.collection('users').doc(authEmail).collection('watchHistory').doc(itemId).set({
                itemId,
                creatorEmail,
                lastEvent: eventType,
                completionRatio: completion,
                updatedAt: window.firebase?.firestore?.FieldValue?.serverTimestamp?.() || new Date()
            }, { merge: true }).catch(() => {});
        }
    }

    // ---------------------------------------------------------------------
    // 4. Item Normalization (Videos, Shorts, Posts, Friends from R2/Firestore)
    // ---------------------------------------------------------------------
    function normalizeMediaItem(raw = {}, kind = 'video') {
        const id = String(raw.id || raw.docId || raw.videoId || raw.postId || '').trim();
        const creatorEmail = _norm(raw.uploaderEmail || raw.authorEmail || raw.email);
        const createdMs = raw.createdAt?.toMillis
            ? raw.createdAt.toMillis()
            : raw.createdAt?.seconds
                ? raw.createdAt.seconds * 1000
                : _num(raw.createdAtMs || Date.parse(raw.createdAt || ''), Date.now());

        const mediaUrl = _safeUrl(raw.videoUrl || raw.r2Url || raw.mediaUrl || raw.url || '');
        const thumbUrl = _safeUrl(raw.thumbnailUrl || raw.thumbUrl || raw.coverUrl || raw.imageUrl || '');

        return {
            ...raw,
            id,
            kind: raw.kind || (raw.isShort ? 'short' : kind),
            creatorEmail,
            title: String(raw.title || raw.caption || raw.text || '').trim(),
            tags: Array.isArray(raw.tags) ? raw.tags.map(_norm) : [],
            language: _norm(raw.language || raw.lang || 'bn'),
            country: String(raw.country || raw.region || 'BD').toUpperCase(),
            mediaUrl,
            thumbUrl,
            createdMs,
            views: _num(raw.views, 0),
            likes: _num(raw.likes, 0),
            comments: _num(raw.commentsCount ?? raw.comments, 0),
            shares: _num(raw.shares, 0),
            reportsCount: _num(raw.reportsCount, 0),
            isFlagged: Boolean(raw.isFlagged || raw.status === 'hidden_by_reports')
        };
    }

    // ---------------------------------------------------------------------
    // 5. Scoring Engine (YouTube Retention + Freshness + Geo/Lang + Friends)
    // ---------------------------------------------------------------------
    function computeSearchScore(item, queryTokens, targetGeo) {
        if (!queryTokens.length) return 0;
        const hay = `${_norm(item.title)} ${_norm(item.description)} ${item.tags.join(' ')} ${_norm(item.authorName || item.uploaderName)}`;
        let hits = 0;
        for (const tok of queryTokens) {
            if (hay.includes(tok)) hits += 1;
        }
        if (hits === 0) return -999; // সার্চ কোয়েরির সাথে মিল না থাকলে বাদ

        let score = (hits / queryTokens.length) * ALGO_CONFIG.weights.searchRelevance;
        if (item.language === targetGeo.lang) score += ALGO_CONFIG.weights.languageMatch * 1.4;
        if (targetGeo.countries.includes(item.country)) score += ALGO_CONFIG.weights.countryMatch * 1.3;
        return score;
    }

    function scoreItem(item, ctx, queryTokens = [], targetGeo = null) {
        if (!item.id || item.isFlagged || _signalCache.hiddenIds.has(item.id)) return -Infinity;

        const w = ALGO_CONFIG.weights;
        const ageHours = Math.max(0, (Date.now() - item.createdMs) / 3600000);
        const freshness = Math.pow(0.5, ageHours / ALGO_CONFIG.halfLifeHours);

        const engagementRaw = Math.log10(1 + item.views) * 0.4 +
            Math.log10(1 + item.likes * 2 + item.comments * 4 + item.shares * 6);
        const engagement = Math.min(10, engagementRaw);

        const isFriend = _signalCache.friendEmails.has(item.creatorEmail);
        const isFollowing = _signalCache.followingEmails.has(item.creatorEmail);
        const friendBoost = isFriend ? w.friendBoost : isFollowing ? w.friendBoost * 0.65 : 0;

        const affinity = Math.min(6, (_signalCache.likedCreators.get(item.creatorEmail) || 0) * 0.5) * (w.creatorAffinity / 3);

        const geo = targetGeo || { lang: ctx.preferredLang, countries: [ctx.country], isExplicitSearch: false };
        const langScore = item.language === geo.lang ? w.languageMatch : 0;
        const countryScore = geo.countries.includes(item.country) ? w.countryMatch : 0;

        const isColdStart = item.views < 250 && ageHours < 72;
        const coldBonus = isColdStart ? w.coldStartBonus : 0;

        const reportPenalty = item.reportsCount > 0 ? Math.min(12, item.reportsCount * 1.5) : 0;
        const seenPenalty = _sessionShownIds.has(item.id) && !geo.isExplicitSearch ? 4.5 : 0;

        const searchScore = queryTokens.length ? computeSearchScore(item, queryTokens, geo) : 0;
        if (searchScore === -999) return -Infinity;

        return (
            freshness * w.freshness +
            engagement * w.engagement +
            friendBoost +
            affinity +
            langScore +
            countryScore +
            coldBonus +
            searchScore -
            reportPenalty -
            seenPenalty
        );
    }

    // ---------------------------------------------------------------------
    // 6. Diversity / Anti-Fatigue Mixer (Same Creator Cap + Exploration)
    // ---------------------------------------------------------------------
    function diversifyFeed(scoredItems, limit = 40) {
        const result = [];
        const deferred = [];
        const creatorStreak = new Map();

        const sorted = [...scoredItems].sort((a, b) => b._score - a._score);

        for (const item of sorted) {
            const cKey = item.creatorEmail || item.id;
            const prev = result.length ? (result[result.length - 1].creatorEmail || result[result.length - 1].id) : '';
            const streak = prev === cKey ? (creatorStreak.get(cKey) || 0) + 1 : 1;

            if (streak > ALGO_CONFIG.maxSameCreatorInRow && sorted.length > limit * 0.5) {
                deferred.push(item);
                continue;
            }
            creatorStreak.set(cKey, streak);
            result.push(item);
            if (result.length >= limit) break;
        }

        for (const item of deferred) {
            if (result.length >= limit) break;
            result.push(item);
        }

        // Cold-start exploration injection (every ~7th slot)
        const explorePool = sorted.filter(x => x.views < 500 && !result.includes(x)).slice(0, Math.ceil(limit * ALGO_CONFIG.explorationRatio));
        let eIdx = 0;
        for (let i = 6; i < result.length && eIdx < explorePool.length; i += 7) {
            result.splice(i, 0, explorePool[eIdx++]);
        }

        const finalList = result.slice(0, limit);
        finalList.forEach(it => _sessionShownIds.add(it.id));
        return finalList;
    }

    // ---------------------------------------------------------------------
    // 7. Public APIs: Videos, Posts, Friends & Search
    // ---------------------------------------------------------------------
    function rankMediaFeed(rawItems = [], options = {}) {
        const ctx = getUserContext();
        const query = String(options.query || '').trim();
        const queryTokens = _norm(query).split(/\s+/).filter(Boolean);
        const targetGeo = detectQueryLanguageAndCountry(query, ctx.preferredLang, ctx.country);
        const kindFilter = options.kind || 'all'; // 'video' | 'short' | 'post' | 'all'

        const normalized = (Array.isArray(rawItems) ? rawItems : [])
            .map(r => normalizeMediaItem(r, kindFilter === 'post' ? 'post' : 'video'))
            .filter(it => kindFilter === 'all' || it.kind === kindFilter);

        const scored = normalized
            .map(it => ({ ...it, _score: scoreItem(it, ctx, queryTokens, targetGeo) }))
            .filter(it => Number.isFinite(it._score));

        return diversifyFeed(scored, options.limit || ALGO_CONFIG.maxSearchResults);
    }

    function rankFriendsList(rawUsers = [], query = '') {
        const ctx = getUserContext();
        const q = _norm(query);
        return (Array.isArray(rawUsers) ? rawUsers : [])
            .map(u => {
                const email = _norm(u.email);
                const name = String(u.displayName || u.name || '').trim();
                const country = String(u.country || 'BD').toUpperCase();
                const lang = _norm(u.language || 'bn');
                let score = 0;
                if (_signalCache.friendEmails.has(email)) score += 10;
                if (_signalCache.followingEmails.has(email)) score += 6;
                if (country === ctx.country) score += 3;
                if (lang === ctx.preferredLang) score += 2;
                if (q) {
                    const match = _norm(name).includes(q) || email.includes(q) || _norm(country).includes(q);
                    if (!match) return null;
                    score += 8;
                }
                return { ...u, _score: score };
            })
            .filter(Boolean)
            .sort((a, b) => b._score - a._score);
    }

    function searchByLanguageAndCountry(query, pools = {}) {
        const videos = rankMediaFeed(pools.videos || [], { query, kind: 'all', limit: 40 });
        const posts = rankMediaFeed(pools.posts || [], { query, kind: 'post', limit: 30 });
        const friends = rankFriendsList(pools.users || [], query);
        return {
            detected: detectQueryLanguageAndCountry(query),
            videos,
            posts,
            friends
        };
    }

    // Non-destructive hook for existing Zynqra renderers
    window.ZynqraAlgorithm = {
        config: ALGO_CONFIG,
        detectQueryLanguageAndCountry,
        syncUserSignalsFromFirebase,
        recordInteraction,
        normalizeMediaItem,
        rankMediaFeed,
        rankFriendsList,
        searchByLanguageAndCountry,
        clearSessionCache: () => _sessionShownIds.clear()
    };
})();

