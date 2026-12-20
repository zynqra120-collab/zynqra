// =========================================================================
// 10-init-events.js - Share Modal & Application Boot Entry Point
// =========================================================================
function openShareModal(url, title = 'Zynqra') {
    currentShareUrl = url || window.location.href;
    currentShareTitle = title || 'Zynqra';

    let modal = document.getElementById('zynqraShareModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraShareModal';
        modal.className = 'fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4 hidden';
        modal.onclick = (e) => {
            if (e.target === modal) modal.classList.add('hidden');
        };
        modal.innerHTML = `
            <div class="bg-[#181818] border border-white/15 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-2xl">
                <div class="flex items-center justify-between">
                    <h3 class="text-white font-bold text-sm">Share to</h3>
                    <button type="button" onclick="document.getElementById('zynqraShareModal').classList.add('hidden')" class="text-gray-400 hover:text-white cursor-pointer">
                        <i class="fa-solid fa-xmark text-base"></i>
                    </button>
                </div>
                <p id="zynqraShareModalTitle" class="text-gray-300 text-xs line-clamp-1"></p>
                <div class="flex items-center space-x-2 bg-dark-900 border border-white/10 rounded-xl p-2">
                    <input id="zynqraShareLinkInput" type="text" readonly class="flex-1 bg-transparent text-xs text-gray-300 outline-none px-1">
                    <button type="button" onclick="copyZynqraShareLink()" class="px-3 py-1.5 rounded-lg bg-brand-cyan text-dark-950 font-bold text-xs cursor-pointer">Copy</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }

    const titleEl = document.getElementById('zynqraShareModalTitle');
    const inputEl = document.getElementById('zynqraShareLinkInput');
    if (titleEl) titleEl.textContent = currentShareTitle;
    if (inputEl) inputEl.value = currentShareUrl;
    modal.classList.remove('hidden');
}
window.openShareModal = openShareModal;

window.copyZynqraShareLink = function () {
    const inputEl = document.getElementById('zynqraShareLinkInput');
    const val = inputEl ? inputEl.value : currentShareUrl;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(() => showToast('Link copied to clipboard!')).catch(() => {});
    } else if (inputEl) {
        inputEl.select();
        document.execCommand('copy');
        showToast('Link copied to clipboard!');
    }
};

document.addEventListener('DOMContentLoaded', () => {
    applyEdgeToEdgeSteadyLayout();
    upgradeZynqraHeaderBranding();
    removeRedLiveButtonFromHeader();
    setupNavigation();
    setupGoogleAuth();
    setupAndroidAndGoogleOneTapBridge();
    setupAccountSwitcherUI();
    setupFirebaseAuthState();
    setupStudioModeSwitcher();
    renderStudioModeUI('video');
    setupUploadForm();
    setupAgoraLiveEngine();
    setupCategoryFilters();
    setupSearchFilter();
    setupMessengerSendHandler();
    listenToRealtimeVideos();
    listenToRealtimeCommunityPosts();
    setupSmoothScrollListener();
    setupDirectoryDeduplicationObserver();
    enforceSandButtonLabels();
    handlePageHeaderVisibility('home');
});

