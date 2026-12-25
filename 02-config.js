// =========================================================================
// 02-config.js - Firebase Config, Endpoints, Global State & Common Helpers
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyD-8B1tvHkL0M4qBARqhQW6ajCVPC_UbGQ",
  authDomain: "zynqra-d479d.firebaseapp.com",
  projectId: "zynqra-d479d",
  storageBucket: "zynqra-d479d.firebasestorage.app",
  messagingSenderId: "1049370383166",
  appId: "1:1049370383166:web:929e47c0dd66344ea4926f",
  measurementId: "G-CCGC1T0LG4"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();
const storage = firebase.storage();

try {
    auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
} catch (e) {}

try {
    db.settings({ merge: true });
} catch (e) {}

// Google Client ID
const GOOGLE_WEB_CLIENT_ID = window.ZYNQRA_GOOGLE_CLIENT_ID || "542368091275-apps.googleusercontent.com";

// =========================================================================
// Cloudflare Workers Endpoints (পরে কমেন্ট সরিয়ে এগুলো ব্যবহার করবেন)
// =========================================================================
const AGORA_WORKER_ENDPOINT = "https://zynqra-agora-token.sadhinahmed718.workers.dev";
const ZYNQRA_CLOUD_UPLOAD_WORKER = window.ZYNQRA_R2_PRESIGN_ENDPOINT || "https://zynqra-api.sadhinahmed718.workers.dev";
const AGORA_APP_ID = window.ZYNQRA_AGORA_APP_ID || "";

// =========================================================================
// Cloudinary Config (টেস্টের জন্য কমেন্ট করা - শুধু ভিডিও ও ছবি আপলোডের জন্য)
// =========================================================================
/*
const ZYNQRA_CLOUDINARY = {
    cloudName: window.ZYNQRA_CLOUDINARY_CLOUD_NAME || "hv2n1zrw",
    uploadPreset: window.ZYNQRA_CLOUDINARY_PRESET || "Zynqra_unsigned",
    folder: "zynqra/media"
};
window.ZYNQRA_CLOUDINARY = ZYNQRA_CLOUDINARY;
*/

// Global Application State
let currentUser = null;
let activeChannelContext = null;
let isIncognitoMode = localStorage.getItem('zynqra_incognito_mode') === 'true';
let activeVideo = null;
let activeChatContact = null;
let activeChatGroup = null;
let globalAllVideos = [];
let globalAllPosts = [];
let globalAllUsers = [];
let globalAllLiveStreams = [];
let unsubscribeChat = null;
let unsubscribeTyping = null;
let unsubscribeCall = null;
let unsubscribeUserBanListener = null;
let editingVideoId = null;
let editingNewThumbnailFile = null;
let activeShortForModal = null;
let currentActiveCommentVideoId = null;
let activeReplyingMessage = null;
let lastActionTime = 0;
const ACTION_COOLDOWN = 500;
const viewedVideosSession = new Set();
let activeCategoryFilter = 'all';
let activeNotificationFilter = 'all';
let isCategoryRendering = false;
let pendingCategoryQueue = null;
let scrollRafId = null;
let lastWindowScrollY = 0;
let headerScrollTicking = false;
let currentShareUrl = '';
let currentShareTitle = '';
let isInitialFeedLoaded = false;
let isInitialPostsLoaded = false;

// Shorts Feed State
let isShortsFeedInitialized = false;
let activeShortsPlaylist = null;
let targetStartShortId = null;
let activeShortsObserver = null;

// Monetization Constants
const LONG_VIDEO_RPM_PER_1K = 0.02;
const SHORTS_RPM_PER_1K = 0.01;
const USD_TO_BDT_RATE = 110;
const MONETIZATION_REQUIRED_FOLLOWERS = 500;
const MONETIZATION_REQUIRED_WATCH_HOURS = 3000;
const MONETIZATION_REQUIRED_VIEWS = 5000000;

// WebRTC Variables
let localStream = null;
let peerConnection = null;
let currentCallId = null;
let typingTimeoutTimer = null;
const rtcConfig = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
    ]
};

function checkRateLimit(customCooldown = ACTION_COOLDOWN) {
    const now = Date.now();
    if (now - lastActionTime < customCooldown) return false;
    lastActionTime = now;
    return true;
}

function getActivePublisherIdentity(activeAuthUser) {
    const cleanEmail = String(activeAuthUser?.email || currentUser?.email || '').toLowerCase().trim();
    if (activeChannelContext && activeChannelContext.id) {
        return {
            name: sanitizeHTML(activeChannelContext.name || currentUser?.name || 'Creator'),
            handle: sanitizeHTML(activeChannelContext.handle || `@${cleanEmail.split('@')[0]}`),
            avatar: safeUrl(activeChannelContext.avatar, safeUrl(currentUser?.avatar || activeAuthUser?.photoURL, 'https://picsum.photos/seed/user/100/100')),
            channelId: activeChannelContext.id,
            email: cleanEmail
        };
    }
    return {
        name: sanitizeHTML(currentUser?.name || activeAuthUser?.displayName || 'Zynqra Creator'),
        handle: `@${cleanEmail.split('@')[0]}`,
        avatar: safeUrl(currentUser?.avatar || activeAuthUser?.photoURL, 'https://picsum.photos/seed/user/100/100'),
        channelId: 'primary',
        email: cleanEmail
    };
}

function computeIntegritySignature(payloadStr) {
    let hash = 2166136261;
    const salt = `ZYNQRA_LOCK_V3_${firebaseConfig.projectId}`;
    const combined = `${salt}:${payloadStr}`;
    for (let i = 0; i < combined.length; i++) {
        hash ^= combined.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
}

function formatNumber(num) {
    if (num === undefined || num === null) return '0';
    if (num >= 1000000000) return (num / 1000000000).toFixed(1).replace(/\.0$/, '') + 'B';
    if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
    return num.toString();
}

function formatTextWithLinks(rawText) {
    const escaped = sanitizeHTML(rawText || '');
    return escaped.replace(/(https?:\/\/[^\s<]+)/g, (url) => {
        return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer" class="text-[#3ea6ff] hover:underline break-all" onclick="event.stopPropagation()">${url}</a>`;
    });
}

function showToast(message, type = 'success') {
    let toastContainer = document.getElementById('zynqraToastContainer');
    if (!toastContainer) {
        toastContainer = document.createElement('div');
        toastContainer.id = 'zynqraToastContainer';
        toastContainer.className = 'fixed top-20 right-4 z-50 flex flex-col space-y-2 pointer-events-none';
        document.body.appendChild(toastContainer);
    } else {
        toastContainer.innerHTML = '';
    }
    const toast = document.createElement('div');
    toast.className = `px-4 py-2.5 text-xs font-bold text-white shadow-2xl transition-opacity duration-150 pointer-events-auto flex items-center space-x-2 rounded-lg ${type === 'success' ? 'bg-emerald-600/95 border border-emerald-400/40' : 'bg-red-600/95 border border-red-400/40'}`;
    const icon = document.createElement('i');
    icon.className = `fa-solid ${type === 'success' ? 'fa-circle-check text-white' : 'fa-triangle-exclamation text-white'}`;
    const span = document.createElement('span');
    span.textContent = String(message || '');
    toast.appendChild(icon);
    toast.appendChild(span);
    toastContainer.appendChild(toast);
    setTimeout(() => { toast.classList.remove('opacity-0'); }, 15);
    setTimeout(() => {
        toast.classList.add('opacity-0');
        setTimeout(() => toast.remove(), 200);
    }, 2600);
}
window.showToast = showToast;

// Cloudinary Upload Function (টেস্টের জন্য কমেন্ট করা)
/*
async function uploadToCloudinary(file, onProgress, folderOverride) {
    if (!file) throw new Error('No file selected');
    const cfg = window.ZYNQRA_CLOUDINARY || {
        cloudName: "hv2n1zrw",
        uploadPreset: "Zynqra_unsigned",
        folder: "zynqra/media"
    };
    const isVideo = String(file.type || '').startsWith('video/');
    const resourceType = isVideo ? 'video' : 'image';
    const endpoint = `https://api.cloudinary.com/v1_1/${cfg.cloudName}/${resourceType}/upload`;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', cfg.uploadPreset);
    formData.append('folder', folderOverride || cfg.folder || 'zynqra/media');

    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', endpoint);

        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable && typeof onProgress === 'function') {
                onProgress(Math.round((e.loaded / e.total) * 100));
            }
        };

        xhr.onload = () => {
            try {
                const res = JSON.parse(xhr.responseText || '{}');
                if (xhr.status >= 200 && xhr.status < 300 && res.secure_url) {
                    resolve({
                        url: res.secure_url,
                        publicId: res.public_id,
                        resourceType,
                        durationSec: Math.round(res.duration || 0),
                        width: res.width || 0,
                        height: res.height || 0
                    });
                } else {
                    reject(new Error(res.error?.message || 'Cloudinary upload failed'));
                }
            } catch (err) {
                reject(err);
            }
        };

        xhr.onerror = () => reject(new Error('Network error during Cloudinary upload'));
        xhr.send(formData);
    });
}
window.uploadToCloudinary = uploadToCloudinary;
*/
