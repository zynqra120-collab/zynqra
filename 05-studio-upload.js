// =========================================================================
// 05-studio-upload.js - Creator Studio (Cloudinary + Firebase Only)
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
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

function zynqraIsSafeMediaUrl(u) {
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
  if (zynqraIsSafeMediaUrl(u)) return String(u).trim();
  return fallback;
}

function zynqraGetPublisher(user) {
  if (typeof getActivePublisherIdentity === 'function' && user) {
    return getActivePublisherIdentity(user);
  }
  const email = String(user?.email || '').toLowerCase().trim();
  const name = user?.displayName || (email ? email.split('@')[0] : 'Creator');
  return {
    email,
    name,
    handle: '@' + (name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'creator'),
    avatar: user?.photoURL || 'https://picsum.photos/seed/user/100/100',
    channelId: user?.uid || email || 'channel_default'
  };
}

// =========================================================================
// CLOUDINARY UPLOAD (ONLY)
// =========================================================================
const ZYNQRA_ACTIVE_CLOUDINARY = {
  cloudName: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.cloudName) || 'hv2n1zrw',
  uploadPreset: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.uploadPreset) || 'Zynqra_unsigned',
  folder: (window.ZYNQRA_CLOUDINARY && window.ZYNQRA_CLOUDINARY.folder) || 'zynqra/media'
};

async function uploadToCloudinaryDirect(file, folder = 'media', onProgress = null) {
  if (!file) throw new Error('No file selected');
  const mime = String(file.type || '').toLowerCase();
  const isMedia = mime.startsWith('video/') || mime.startsWith('image/') || mime.startsWith('audio/');
  if (!isMedia) throw new Error('Unsupported media type');

  const resourceType = (mime.startsWith('video/') || mime.startsWith('audio/')) ? 'video' : 'image';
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

async function uploadFileToStorage(file, folder = 'videos', onProgress = null) {
  if (!file) throw new Error('No file provided for upload');
  const url = await uploadToCloudinaryDirect(file, folder, onProgress);
  if (!url || !zynqraIsSafeMediaUrl(url)) {
    throw new Error('Cloudinary did not return a valid URL');
  }
  return url;
}
window.uploadFileToStorage = uploadFileToStorage;

// =========================================================================
// AUDIO / PREVIEW HELPERS
// =========================================================================
let _zynqraActiveStudioAudio = null;
let _zynqraCurrentStudioMode = 'video';
let _zynqraStudioMuted = false;
let _zynqraNextStepUnlocked = false;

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
    (document.getElementById('page-upload') || document.body).appendChild(soundInput);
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
    (document.getElementById('page-upload') || document.body).appendChild(thumbInput);
  }
  return thumbInput;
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

// =========================================================================
// NSFW & FIREBASE MODERATION
// =========================================================================
function containsNSFWText(text) {
  if (!text) return false;
  const raw = String(text).toLowerCase();
  const normalized = raw.replace(/[\s._\-*#@!0-9]+/g, ' ');
  const compact = raw.replace(/[^a-z\u0980-\u09ff]+/g, '');

  return NSFW_BLOCKED_TERMS.some((term) => {
    const cleanTerm = term.toLowerCase();
    const escaped = cleanTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const wordRegex = new RegExp(`(^|[^a-z\\u0980-\\u09ff])${escaped}(?=[^a-z\\u0980-\\u09ff]|$)`, 'i');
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
      const isSkin = r > 95 && g > 40 && b > 20 &&
        (Math.max(r, g, b) - Math.min(r, g, b)) > 15 &&
        Math.abs(r - g) > 15 && r > g && r > b;
      if (isSkin) skinPixels++;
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
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => done(false), 5000);

    try {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      const url = URL.createObjectURL(file);
      video.src = url;

      let flagged = false;
      const times = [0.5, 2.0, 5.0];
      let idx = 0;

      const cleanup = () => {
        try { URL.revokeObjectURL(url); } catch (_) {}
        try { video.remove(); } catch (_) {}
      };

      video.onloadedmetadata = () => {
        const dur = isFinite(video.duration) && video.duration > 1 ? video.duration : 3;
        const seekNext = () => {
          if (idx >= times.length) {
            cleanup();
            done(flagged);
            return;
          }
          video.currentTime = Math.min(times[idx], Math.max(0.1, dur * 0.25 * (idx + 1)));
          idx++;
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

async function _zynqraRecordAutoHiddenContent(collectionName, docId, reason, extra = {}) {
  const activeAuthUser = _zynqraGetAuthUser();
  const publisher = zynqraGetPublisher(activeAuthUser);
  const database = _zynqraGetDb();
  if (!database) return;

  const modPayload = {
    collectionName,
    docId: docId || ('pending_' + Date.now()),
    reason,
    isHidden: true,
    moderationStatus: 'flagged_auto_hidden',
    hiddenBy: 'system_nsfw',
    ownerEmail: publisher.email,
    ownerName: publisher.name,
    reviewed: false,
    createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    ...extra
  };

  try {
    if (docId) {
      await database.collection(collectionName).doc(docId).set({
        isHidden: true,
        moderationStatus: 'flagged_auto_hidden',
        moderationReason: reason,
        hiddenAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    }
    await database.collection('moderationQueue').add(modPayload);
    await database.collection('adminNotifications').add({
      type: 'nsfw_alert',
      title: 'NSFW / Report Auto-Hidden Content',
      message: `${publisher.name} (${publisher.email}) - ${reason}`,
      collectionName,
      docId: modPayload.docId,
      read: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
  } catch (_) {}
}

window.reportContentByUser = async function (collectionName, docId, reason = 'User report') {
  const activeAuthUser = _zynqraGetAuthUser();
  const database = _zynqraGetDb();
  if (!activeAuthUser || !collectionName || !docId || !database) return false;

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
    } else if (typeof showToast === 'function') {
      showToast(`Report submitted (${reportCount}/10).`, 'success');
    }
    return true;
  } catch (err) {
    if (typeof showToast === 'function') showToast('Report failed: ' + err.message, 'error');
    return false;
  }
};

// =========================================================================
// STUDIO MODE UI (NO COURSE TAB, NO CATEGORY, DIRECT GALLERY TRIGGER)
// =========================================================================
function _zynqraRemoveCourseAndCategoryUI() {
  const uploadPage = document.getElementById('page-upload');
  if (!uploadPage) return;
  uploadPage.querySelectorAll('[data-studio-mode="course"]').forEach((el) => el.remove());

  const catInput = document.getElementById('videoCategoryInput');
  if (catInput) {
    const wrapper = catInput.closest('div, label');
    if (wrapper && wrapper !== uploadPage) wrapper.remove();
    else catInput.remove();
  }
}

function _zynqraFindStudioModeBar() {
  const uploadPage = document.getElementById('page-upload');
  if (!uploadPage) return null;
  const containers = Array.from(uploadPage.querySelectorAll('div, nav'));
  for (const el of containers) {
    const btns = Array.from(el.children).filter((c) => c.tagName === 'BUTTON');
    if (btns.length >= 3) {
      const labels = btns.map((b) => (b.textContent || '').trim().toLowerCase());
      if (labels.some((l) => l.includes('video')) && labels.some((l) => l.includes('post'))) {
        return el;
      }
    }
  }
  return null;
}

function _zynqraSetActiveModeTab(mode) {
  _zynqraRemoveCourseAndCategoryUI();
  const bar = _zynqraFindStudioModeBar();
  const btns = new Set(document.querySelectorAll('.studio-mode-btn, [data-studio-mode]'));
  if (bar) bar.querySelectorAll('button').forEach((b) => btns.add(b));

  btns.forEach((btn) => {
    const txt = (btn.textContent || '').trim().toLowerCase();
    if (txt.includes('course') || btn.getAttribute('data-studio-mode') === 'course') {
      btn.remove();
      return;
    }
    const btnMode = btn.getAttribute('data-studio-mode') ||
      (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
    btn.setAttribute('data-studio-mode', btnMode);

    const active = btnMode === mode;
    btn.classList.toggle('active', active);
    btn.style.backgroundColor = active ? '#ffffff' : 'transparent';
    btn.style.color = active ? '#000000' : '#d1d5db';
  });
}

function _zynqraFindTopActionButton() {
  const uploadPage = document.getElementById('page-upload');
  if (!uploadPage) return null;
  const btns = Array.from(uploadPage.querySelectorAll('button'));
  return btns.find((b) => {
    const t = (b.textContent || '').toLowerCase();
    return t.includes('next') || t.includes('direct post') || t.includes('publish post') || t.includes('ডাইরেক্ট পোস্ট');
  });
}

function _zynqraSyncActionBarForMode(mode) {
  const actionBtn = _zynqraFindTopActionButton();
  if (!actionBtn) return;

  if (mode === 'post') {
    // Post মোডে কোনো Next/বার নয়—সরাসরি Direct Post
    actionBtn.textContent = 'Direct Post';
    actionBtn.disabled = false;
    actionBtn.style.display = '';
    actionBtn.style.backgroundColor = '#1877f2';
    actionBtn.style.color = '#ffffff';
    return;
  }

  if (mode === 'live') {
    actionBtn.style.display = 'none';
    return;
  }

  // Video / Short -> Next বাটন
  actionBtn.style.display = '';
  actionBtn.textContent = 'Next';
  actionBtn.disabled = false;
  actionBtn.style.backgroundColor = '#00f2fe';
  actionBtn.style.color = '#090d16';
}

function _zynqraOpenGalleryForMode(mode) {
  if (mode === 'video' || mode === 'short') {
    const vInput = document.getElementById('videoFileInput');
    if (vInput) {
      vInput.setAttribute('accept', 'video/*');
      setTimeout(() => {
        try { vInput.click(); } catch (_) {}
      }, 60);
    }
  } else if (mode === 'post') {
    const pInput = document.getElementById('communityPostImageInput');
    if (pInput) {
      pInput.setAttribute('accept', 'image/*');
      setTimeout(() => {
        try { pInput.click(); } catch (_) {}
      }, 60);
    }
  }
}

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
  const titleEl = document.getElementById('liveStreamTitleInput');
  let wrap = existing;

  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'zynqraQuickLiveThumbBar';
    wrap.className = 'mt-3 p-3 rounded-xl bg-dark-900/95 border border-white/10 space-y-2 relative z-10';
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
      host.appendChild(wrap);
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
}

function _zynqraRefreshFeedsAfterPublish(type, payload = {}) {
  try {
    const item = { ...payload, createdAt: new Date() };
    if (type === 'post') {
      window.ZYNQRA_RECENT_UPLOADS.posts.unshift(item);
      window.ZYNQRA_RECENT_UPLOADS.posts = window.ZYNQRA_RECENT_UPLOADS.posts.slice(0, 20);
      window.dispatchEvent(new CustomEvent('zynqra:post-published', { detail: item }));
      ['loadCommunityPosts', 'loadPosts', 'renderPostsFeed', 'renderFollowingFeed', 'loadFollowingFeed', 'loadProfilePosts', 'loadUserPosts', 'renderProfile'].forEach((fn) => {
        if (typeof window[fn] === 'function') {
          try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
        }
      });
    } else {
      const target = type === 'short' ? 'shorts' : 'videos';
      window.ZYNQRA_RECENT_UPLOADS[target].unshift(item);
      window.ZYNQRA_RECENT_UPLOADS.videos.unshift(item);
      ['loadVideos', 'renderHomeFeed', 'loadShorts', 'renderShortsFeed', 'loadProfileVideos', 'loadProfileShorts', 'renderProfile'].forEach((fn) => {
        if (typeof window[fn] === 'function') {
          try { window[fn](true); } catch (_) { try { window[fn](); } catch (__) {} }
        }
      });
    }
    window.dispatchEvent(new CustomEvent('zynqra:content-published', { detail: { type, ...item } }));
  } catch (_) {}
}

function renderStudioModeUI(mode) {
  stopAllStudioAudioPreviews();
  const safeMode = (mode === 'course' || !mode) ? 'video' : mode;
  _zynqraCurrentStudioMode = safeMode;
  _zynqraNextStepUnlocked = false;

  _zynqraSetActiveModeTab(safeMode);
  _zynqraSyncActionBarForMode(safeMode);

  const studioContainer = document.getElementById('studioDynamicModeArea');
  const uploadForm = document.getElementById('uploadForm');

  if (uploadForm) {
    const showVideoForm = (safeMode === 'video' || safeMode === 'short') && _zynqraNextStepUnlocked;
    uploadForm.classList.toggle('hidden', !showVideoForm);
    const titleInput = document.getElementById('videoTitleInput');
    const submitBtn = uploadForm.querySelector('button[type="submit"]');
    if (safeMode === 'short') {
      if (titleInput) titleInput.placeholder = 'Enter Short title (9:16)...';
      if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-bolt mr-2"></i> Publish Short';
    } else if (safeMode === 'video') {
      if (titleInput) titleInput.placeholder = 'Enter video title (16:9)...';
      if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-cloud-arrow-up mr-2"></i> Publish Video';
    }
  }

  if (!studioContainer) return;

  if (safeMode === 'live') {
    studioContainer.innerHTML = `
      <div class="bg-dark-800/95 border border-brand-purple/40 rounded-2xl p-5 space-y-3 shadow-xl overflow-visible">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h4 class="text-white font-bold text-base flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping"></span>
            <span>Live Broadcast Studio</span>
          </h4>
          <div class="flex items-center gap-2">
            <select id="liveAspectRatioSelect" class="bg-dark-900 border border-white/15 rounded-full px-3 py-1 text-xs text-white">
              <option value="16:9" selected>16:9 Landscape</option>
              <option value="9:16">9:16 Portrait</option>
            </select>
            <span id="liveBroadcastTimer" class="text-xs font-mono bg-dark-900 px-3 py-1 rounded-full text-brand-cyan border border-brand-cyan/30">00:00:00</span>
          </div>
        </div>
        <input id="liveStreamTitleInput" type="text" placeholder="Enter your live stream title..." class="w-full bg-dark-900 border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-brand-cyan">
        <div id="agoraCameraFrame" class="relative w-full max-w-2xl mx-auto aspect-video bg-black rounded-xl overflow-hidden border border-white/10">
          <video id="agoraLocalPreviewVideo" autoplay muted playsinline class="w-full h-full object-cover"></video>
        </div>
        <div id="agoraLivePlaceholder" class="text-center text-gray-400 text-xs py-1">Camera preview starts when you tap Go Live.</div>
        <div class="flex flex-wrap gap-3">
          <button id="startAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.startBroadcast()" class="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-600 to-pink-600 text-white font-bold text-xs cursor-pointer">
            <i class="fa-solid fa-tower-broadcast mr-1.5"></i> Start Live Stream
          </button>
          <button id="stopAgoraLiveBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.stopBroadcast()" class="hidden px-5 py-2.5 rounded-xl bg-dark-700 text-white font-bold text-xs cursor-pointer">
            <i class="fa-solid fa-stop mr-1.5 text-red-400"></i> End Stream
          </button>
        </div>
        <div id="agoraLiveEngagementPanel" class="hidden grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-white/10">
          <div class="bg-dark-900/90 border border-white/10 rounded-xl p-3 space-y-2">
            <div class="flex items-center justify-between text-xs font-bold text-white">
              <span>Viewers</span>
              <span id="liveViewerCountBadge" class="font-mono text-brand-cyan">0</span>
            </div>
            <div id="liveViewersList" class="space-y-1.5 max-h-40 overflow-y-auto text-xs text-gray-300"></div>
          </div>
          <div class="lg:col-span-2 bg-dark-900/90 border border-white/10 rounded-xl p-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-white">Live Chat</span>
              <button id="liveSendLikeBtn" type="button" onclick="window.ZynqraLiveEngine && window.ZynqraLiveEngine.sendLike()" class="px-3 py-1 rounded-full bg-pink-600/20 text-pink-300 text-xs font-bold cursor-pointer">
                <i class="fa-solid fa-heart mr-1"></i> <span id="liveLikesCountText">0</span>
              </button>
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
  } else if (safeMode === 'post') {
    const pub = zynqraGetPublisher(_zynqraGetAuthUser());
    studioContainer.innerHTML = `
      <div class="bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-lg overflow-hidden max-w-xl mx-auto">
        <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${_zynqraSafeUrl(pub.avatar, 'https://picsum.photos/seed/user/100/100')}" class="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0" alt="">
            <div class="min-w-0">
              <div class="text-sm font-bold text-slate-900 truncate">${_zynqraSanitize(pub.name)}</div>
              <select id="communityPostVisibilitySelect" class="mt-0.5 text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 rounded-md px-2 py-0.5">
                <option value="public" selected>Public (Following & Feed)</option>
                <option value="followers_only">Followers Only</option>
              </select>
            </div>
          </div>
          <button id="publishCommunityPostBtn" type="button" onclick="publishCommunityPost()" class="px-4 py-1.5 rounded-lg bg-[#1877f2] hover:bg-[#166fe5] text-white font-bold text-xs cursor-pointer shrink-0">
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
                <div id="communityPostImageLabel" class="text-xs font-semibold text-slate-700">Select photo for Direct Post</div>
                <div class="text-[11px] text-slate-400">Publishes directly to Following</div>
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
  _zynqraOpenGalleryForMode(safeMode);
}

// =========================================================================
// DIRECT POST (COMMUNITY / FOLLOWING)
// =========================================================================
window.publishCommunityPost = async function () {
  stopAllStudioAudioPreviews();
  const activeAuthUser = _zynqraGetAuthUser();
  const database = _zynqraGetDb();
  if (!activeAuthUser || !database) {
    if (typeof showToast === 'function') showToast('Please sign in first!', 'error');
    return;
  }

  const textEl = document.getElementById('communityPostTextInput') || document.querySelector('#page-upload textarea');
  const imgEl = document.getElementById('communityPostImageInput') || document.querySelector('#page-upload input[type="file"][accept*="image"]');
  const visEl = document.getElementById('communityPostVisibilitySelect');
  const publishBtn = document.getElementById('publishCommunityPostBtn');

  const postText = (textEl?.value || '').trim();
  const imgFile = imgEl?.files?.[0] || null;
  const visibility = visEl?.value === 'followers_only' ? 'followers_only' : 'public';
  const followersOnly = visibility === 'followers_only';

  if (!postText && !imgFile) {
    if (typeof showToast === 'function') showToast('Please select a photo or write a caption!', 'error');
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
      const tempUrl = URL.createObjectURL(imgFile);
      await new Promise((resolve) => {
        tempImg.onload = () => {
          if (scanImageElementForNSFW(tempImg)) flaggedNSFW = true;
          URL.revokeObjectURL(tempUrl);
          resolve();
        };
        tempImg.onerror = () => {
          URL.revokeObjectURL(tempUrl);
          resolve();
        };
        tempImg.src = tempUrl;
      });
      if (typeof showToast === 'function') showToast('Uploading photo to Cloudinary...');
      imageUrl = await uploadFileToStorage(imgFile, 'posts');
    }

    const publisher = zynqraGetPublisher(activeAuthUser);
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

    if (textEl) textEl.value = '';
    if (imgEl) imgEl.value = '';
    const prev = document.getElementById('communityPostPreviewImg');
    const empty = document.getElementById('communityPostEmptyState');
    if (prev) { prev.src = ''; prev.classList.add('hidden'); }
    if (empty) empty.classList.remove('hidden');

    _zynqraRefreshFeedsAfterPublish('post', { id: docRef.id, ...postPayload });
    if (typeof showToast === 'function') showToast('Direct Post published to Following!');
    if (typeof switchPage === 'function') switchPage('following');
  } catch (err) {
    if (typeof showToast === 'function') showToast('Post failed: ' + _zynqraSanitize(err.message), 'error');
  } finally {
    if (publishBtn) publishBtn.disabled = false;
  }
};

// =========================================================================
// VIDEO / SHORT UPLOAD (CLOUDINARY + FIRESTORE, NO CATEGORY)
// =========================================================================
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
      if (typeof showToast === 'function') showToast('Please sign in first to publish!', 'error');
      return;
    }

    const titleInput = document.getElementById('videoTitleInput');
    const videoFileInput = document.getElementById('videoFileInput');
    const thumbnailFileInput = _zynqraEnsureCoverInputExists();
    const soundFileInput = _zynqraEnsureSoundInputExists();

    const rawTitle = (titleInput?.value || '').trim();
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
      if (typeof showToast === 'function') showToast('Video must be under 500MB!', 'error');
      return;
    }

    const submitBtn = uploadForm.querySelector('button[type="submit"]');
    const progressWrapper = document.getElementById('uploadProgressWrapper');
    const progressBar = document.getElementById('uploadProgressBar');
    const progressText = document.getElementById('uploadProgressText');

    if (submitBtn) submitBtn.disabled = true;
    if (progressWrapper) progressWrapper.classList.remove('hidden');

    try {
      if (typeof showToast === 'function') showToast('Checking safety & uploading to Cloudinary...');

      let flaggedNSFW = containsNSFWText(rawTitle);
      let nsfwReason = flaggedNSFW ? 'NSFW title' : '';

      if (await scanVideoFileForNSFW(videoFile)) {
        flaggedNSFW = true;
        nsfwReason = nsfwReason || 'NSFW video frame';
      }

      if (thumbnailFile) {
        if (thumbnailFile.size > 10 * 1024 * 1024) {
          if (typeof showToast === 'function') showToast('Thumbnail must be under 10MB!', 'error');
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

      const isShortFlag = _zynqraCurrentStudioMode === 'short';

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

      const publisher = zynqraGetPublisher(activeAuthUser);
      const cleanTitle = _zynqraSanitize(rawTitle);

      const videoDoc = {
        title: cleanTitle,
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

      uploadForm.reset();
      _zynqraNextStepUnlocked = false;
      uploadForm.classList.add('hidden');
      if (progressWrapper) progressWrapper.classList.add('hidden');
      if (progressBar) progressBar.style.width = '0%';
      if (progressText) progressText.textContent = '0%';

      if (flaggedNSFW) {
        await _zynqraRecordAutoHiddenContent('videos', docRef.id, nsfwReason || 'NSFW detected', {
          title: cleanTitle,
          isShort: isShortFlag
        });
        if (typeof showToast === 'function') showToast('Upload auto-hidden for NSFW review.', 'error');
        return;
      }

      _zynqraRefreshFeedsAfterPublish(isShortFlag ? 'short' : 'video', { id: docRef.id, ...videoDoc });
      if (typeof showToast === 'function') {
        showToast(isShortFlag ? 'Short published!' : 'Video published!');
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

// =========================================================================
// LIVE ENGINE (FIREBASE FIRESTORE + WEBRTC PREVIEW)
// =========================================================================
function setupAgoraLiveEngine() {
  let broadcastTimerInterval = null;
  let broadcastSeconds = 0;
  let activeLiveDocId = null;
  let unsubViewers = null;
  let unsubComments = null;
  let unsubStreamDoc = null;

  const cleanupListeners = () => {
    if (typeof unsubViewers === 'function') { unsubViewers(); unsubViewers = null; }
    if (typeof unsubComments === 'function') { unsubComments(); unsubComments = null; }
    if (typeof unsubStreamDoc === 'function') { unsubStreamDoc(); unsubStreamDoc = null; }
  };

  window.ZynqraLiveEngine = {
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
        document.getElementById('startAgoraLiveBtn')?.classList.add('hidden');
        document.getElementById('stopAgoraLiveBtn')?.classList.remove('hidden');

        const isPortrait = aspectRatio === '9:16';
        const constraints = {
          video: {
            width: { ideal: isPortrait ? 720 : 1280 },
            height: { ideal: isPortrait ? 1280 : 720 },
            aspectRatio: isPortrait ? 9 / 16 : 16 / 9
          },
          audio: true
        };

        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (_) {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        window.localStream = stream;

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

        const publisher = zynqraGetPublisher(activeAuthUser);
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
            const rows = [];
            snap.forEach((d) => {
              const v = d.data() || {};
              rows.push(`<div class="truncate">${_zynqraSanitize(v.name || 'Viewer')}</div>`);
            });
            listEl.innerHTML = rows.join('') || '<div class="text-gray-500">No viewers yet</div>';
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
          snap.forEach((d) => {
            const c = d.data() || {};
            rows.push(`<div class="bg-dark-800/80 rounded-lg px-2.5 py-1.5"><span class="font-bold text-brand-cyan">${_zynqraSanitize(c.authorName || 'User')}:</span> <span>${_zynqraSanitize(c.text || '')}</span></div>`);
          });
          feedEl.innerHTML = rows.join('') || '<div class="text-gray-500">No live comments yet</div>';
        }, () => {});

        broadcastSeconds = 0;
        const timerEl = document.getElementById('liveBroadcastTimer');
        broadcastTimerInterval = setInterval(() => {
          broadcastSeconds++;
          const h = String(Math.floor(broadcastSeconds / 3600)).padStart(2, '0');
          const m = String(Math.floor((broadcastSeconds % 3600) / 60)).padStart(2, '0');
          const s = String(broadcastSeconds % 60).padStart(2, '0');
          if (timerEl) timerEl.textContent = `${h}:${m}:${s}`;
        }, 1000);

        if (typeof showToast === 'function') showToast('You are now LIVE!');
      } catch (err) {
        document.getElementById('startAgoraLiveBtn')?.classList.remove('hidden');
        document.getElementById('stopAgoraLiveBtn')?.classList.add('hidden');
        if (typeof showToast === 'function') showToast('Live failed: ' + _zynqraSanitize(err.message), 'error');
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
      const publisher = zynqraGetPublisher(_zynqraGetAuthUser());
      await database.collection('liveStreams').doc(activeLiveDocId).collection('comments').add({
        authorName: publisher.name,
        text: _zynqraSanitize(text),
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      }).catch(() => {});
      if (input) input.value = '';
    },

    stopBroadcast: async function () {
      cleanupListeners();
      if (broadcastTimerInterval) {
        clearInterval(broadcastTimerInterval);
        broadcastTimerInterval = null;
      }
      const stream = window.localStream;
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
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
}

// =========================================================================
// WIRING & AUTO-INIT
// =========================================================================
function _zynqraBindStudioEvents() {
  const uploadPage = document.getElementById('page-upload');
  if (!uploadPage || uploadPage.dataset.zynqraStudioBound) return;
  uploadPage.dataset.zynqraStudioBound = '1';

  _zynqraEnsureSoundInputExists();
  _zynqraEnsureCoverInputExists();

  const soundInput = document.getElementById('soundFileInput');
  if (soundInput && !soundInput.dataset.zynqraWired) {
    soundInput.dataset.zynqraWired = '1';
    soundInput.addEventListener('change', () => {
      const f = soundInput.files?.[0];
      if (!f) return;
      stopAllStudioAudioPreviews();
      const audio = new Audio(URL.createObjectURL(f));
      audio.loop = true;
      audio.dataset.zynqraStudioPreview = '1';
      audio.muted = _zynqraStudioMuted;
      _zynqraActiveStudioAudio = audio;
      if (!_zynqraStudioMuted) audio.play().catch(() => {});
    });
  }

  uploadPage.addEventListener('click', (e) => {
    const modeBtn = e.target.closest('[data-studio-mode], .studio-mode-btn');
    if (modeBtn) {
      e.preventDefault();
      e.stopPropagation();
      const txt = (modeBtn.textContent || '').trim().toLowerCase();
      const mode = modeBtn.getAttribute('data-studio-mode') ||
        (txt.includes('short') ? 'short' : txt.includes('live') ? 'live' : txt.includes('post') ? 'post' : 'video');
      renderStudioModeUI(mode);
      return;
    }

    const btn = e.target.closest('button');
    if (!btn) return;
    const txt = (btn.textContent || '').trim().toLowerCase();

    if (txt.includes('add sound')) {
      e.preventDefault();
      soundInput?.click();
      return;
    }
    if (txt.includes('mute') || btn.id === 'studioMuteBtn' || btn.id === 'mutePreviewBtn') {
      e.preventDefault();
      _zynqraStudioMuted = !_zynqraStudioMuted;
      _zynqraSyncPreviewMediaAudio();
      return;
    }
    if (txt.includes('direct post') || txt.includes('publish post') || txt.includes('ডাইরেক্ট পোস্ট')) {
      e.preventDefault();
      window.publishCommunityPost();
      return;
    }
    if (txt.includes('next')) {
      e.preventDefault();
      if (_zynqraCurrentStudioMode === 'post') {
        window.publishCommunityPost();
        return;
      }
      _zynqraNextStepUnlocked = true;
      const form = document.getElementById('uploadForm');
      if (form) {
        form.classList.remove('hidden');
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
        document.getElementById('videoTitleInput')?.focus();
      }
    }
  }, true);

  window.addEventListener('beforeunload', stopAllStudioAudioPreviews);
  window.addEventListener('pagehide', stopAllStudioAudioPreviews);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAllStudioAudioPreviews();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  _zynqraRemoveCourseAndCategoryUI();
  _zynqraBindStudioEvents();
  setupUploadForm();
  setupAgoraLiveEngine();
  _zynqraSetActiveModeTab('video');
  _zynqraSyncActionBarForMode('video');
});

if (typeof window.switchPage === 'function') {
  const _origSwitchPage = window.switchPage;
  window.switchPage = function (pageId) {
    if (pageId !== 'upload') stopAllStudioAudioPreviews();
    const res = _origSwitchPage.apply(this, arguments);
    if (pageId === 'upload') {
      setTimeout(() => {
        _zynqraRemoveCourseAndCategoryUI();
        _zynqraBindStudioEvents();
        _zynqraSyncActionBarForMode(_zynqraCurrentStudioMode);
        _zynqraEnsureLiveThumbnailBar();
      }, 60);
    }
    return res;
  };
}
