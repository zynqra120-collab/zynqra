// =========================================================================
// 08-messenger-pro.js - Full-Screen Pro Messenger, Groups, Requests & WebRTC Calls
// =========================================================================

// নেভবার ও হেডার পুরোপুরি লুকিয়ে মেসেঞ্জারকে ফুল-স্ক্রিন করার স্টাইল ইনজেক্টর
function ensureProMessengerFullscreenStyles() {
    if (document.getElementById('zynqraProMessengerFixCSS')) return;
    const style = document.createElement('style');
    style.id = 'zynqraProMessengerFixCSS';
    style.textContent = `
        body.zynqra-messenger-active #topHeaderNavbar,
        body.zynqra-messenger-active header,
        body.zynqra-messenger-active #bottomNavbar,
        body.zynqra-messenger-active nav.fixed.bottom-0,
        body.zynqra-messenger-active .bottom-nav {
            display: none !important;
            visibility: hidden !important;
            opacity: 0 !important;
            pointer-events: none !important;
            height: 0 !important;
            overflow: hidden !important;
        }
        body.zynqra-messenger-active #page-messenger {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100dvh !important;
            max-height: 100dvh !important;
            margin: 0 !important;
            padding: 0 !important;
            z-index: 9990 !important;
            background: #0b0f19 !important;
            display: flex !important;
            flex-direction: column !important;
            overflow: hidden !important;
        }
        @keyframes zynqraTypingPulse {
            0%, 60%, 100% { transform: translateY(0); opacity: 0.45; }
            30% { transform: translateY(-4px); opacity: 1; }
        }
        .zynqra-typing-bubble span {
            display: inline-block;
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #00f2fe;
            margin: 0 2px;
            animation: zynqraTypingPulse 1.2s infinite ease-in-out;
        }
        .zynqra-typing-bubble span:nth-child(2) { animation-delay: 0.2s; }
        .zynqra-typing-bubble span:nth-child(3) { animation-delay: 0.4s; }
    `;
    document.head.appendChild(style);
}

// =========================================================================
// 1. MESSAGE REQUESTS SYNC & BADGES
// =========================================================================
function syncFirestoreMessageRequests(myEmail) {
    if (!myEmail) return;
    db.collection("message_requests")
        .where("receiverEmail", "==", String(myEmail).toLowerCase().trim())
        .onSnapshot(() => updateMessengerRequestBadges(), () => {});
}

function updateMessengerRequestBadges() {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) return;
    db.collection("message_requests")
        .where("receiverEmail", "==", String(activeAuthUser.email).toLowerCase().trim())
        .where("status", "==", "pending")
        .onSnapshot((snap) => {
            const badge = document.getElementById('proMsgReqBadge');
            if (badge) {
                badge.innerText = String(snap.size);
                badge.classList.toggle('hidden', snap.size === 0);
            }
        }, () => {});
}

// =========================================================================
// 2. PRO MESSENGER FULL-SCREEN UI BUILDER
// =========================================================================
function buildProMessengerUI() {
    ensureProMessengerFullscreenStyles();
    const pageMessenger = document.getElementById('page-messenger');
    if (!pageMessenger || pageMessenger.dataset.proBuilt === 'true') return;
    pageMessenger.dataset.proBuilt = 'true';

    pageMessenger.innerHTML = `
        <!-- 1. INBOX VIEW -->
        <div id="messengerInboxView" class="flex flex-col w-full h-full bg-[#0b0f19] text-white overflow-hidden">
            <div class="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#0f172a] shrink-0">
                <div class="flex items-center space-x-3">
                    <button type="button" id="msgBackHomeBtn" class="w-9 h-9 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer transition" title="Back to Home">
                        <i class="fa-solid fa-house text-sm text-brand-cyan"></i>
                    </button>
                    <h1 class="text-lg font-black tracking-tight text-white">Messenger</h1>
                </div>
                <div class="flex items-center space-x-2">
                    <button type="button" id="proCreateGroupBtn" class="px-3 h-9 rounded-full bg-brand-cyan/20 hover:bg-brand-cyan hover:text-dark-950 text-brand-cyan border border-brand-cyan/40 flex items-center space-x-1.5 cursor-pointer transition text-xs font-bold" title="Create Group">
                        <i class="fa-solid fa-user-group text-xs"></i><span>Group</span>
                    </button>
                    <button type="button" id="proMsgSettingsBtn" class="relative w-9 h-9 rounded-full bg-dark-800 hover:bg-brand-cyan hover:text-dark-950 text-white flex items-center justify-center cursor-pointer transition" title="Message Requests & Settings">
                        <i class="fa-solid fa-gear text-sm"></i>
                        <span id="proMsgReqBadge" class="hidden absolute -top-1 -right-1 bg-red-600 text-white text-[9px] font-black px-1.5 py-0.2 rounded-full">0</span>
                    </button>
                </div>
            </div>

            <!-- Search Bar -->
            <div class="px-4 py-2.5 bg-[#0b0f19] border-b border-white/5 shrink-0">
                <div class="flex items-center bg-dark-800 border border-white/10 rounded-full px-3.5 py-2 gap-2">
                    <i class="fa-solid fa-magnifying-glass text-gray-400 text-xs"></i>
                    <input type="text" id="proInboxSearchInput" placeholder="বন্ধু বা গ্রুপ খুঁজুন (Search friends & groups)..." class="bg-transparent text-white text-xs w-full outline-none">
                </div>
            </div>

            <!-- Active Friends Strip -->
            <div id="proActiveFriendsBar" class="flex items-center space-x-3 px-4 py-3 overflow-x-auto border-b border-white/5 shrink-0"></div>

            <!-- Conversations & Groups List -->
            <div id="proMessengerThreadsList" class="flex-1 overflow-y-auto divide-y divide-white/5 pb-6"></div>
        </div>

        <!-- 2. ACTIVE CHAT THREAD VIEW (WITH AUDIO CALL & VIDEO CALL BUTTONS) -->
        <div id="messengerActiveThreadView" class="hidden flex-col w-full h-full bg-[#0b0f19] text-white overflow-hidden">
            <div class="flex items-center justify-between px-3 py-2.5 border-b border-white/10 bg-[#0f172a] shrink-0">
                <div class="flex items-center space-x-2.5 min-w-0">
                    <button type="button" id="proBackToInboxBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer shrink-0">
                        <i class="fa-solid fa-chevron-left text-sm"></i>
                    </button>
                    <img id="proThreadAvatar" src="https://picsum.photos/seed/user/100/100" class="w-9 h-9 rounded-full object-cover border border-brand-cyan shrink-0">
                    <div class="min-w-0">
                        <h3 id="proThreadName" class="text-sm font-bold text-white truncate">User</h3>
                        <p id="proThreadStatus" class="text-[10px] text-emerald-400 font-semibold truncate">Active now</p>
                    </div>
                </div>
                <div class="flex items-center space-x-2 shrink-0">
                    <button type="button" id="proStartAudioCallBtn" class="w-9 h-9 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-white flex items-center justify-center cursor-pointer transition" title="Audio Call">
                        <i class="fa-solid fa-phone text-xs"></i>
                    </button>
                    <button type="button" id="proStartVideoCallBtn" class="w-9 h-9 rounded-full bg-brand-cyan/20 hover:bg-brand-cyan text-brand-cyan hover:text-dark-950 flex items-center justify-center cursor-pointer transition" title="Video Call">
                        <i class="fa-solid fa-video text-xs"></i>
                    </button>
                </div>
            </div>

            <!-- Incoming Request Banner -->
            <div id="proIncomingRequestBanner" class="hidden bg-[#111827] border-b border-white/10 p-3 text-center space-y-2 shrink-0">
                <p class="text-xs text-gray-300">Accept করলে এই ইউজার আপনাকে সরাসরি মেসেজ ও কল করতে পারবেন।</p>
                <div class="grid grid-cols-3 gap-2 max-w-sm mx-auto">
                    <button type="button" id="proReqBlockBtn" class="bg-dark-800 text-red-400 font-bold py-1.5 rounded-xl text-xs cursor-pointer">Block</button>
                    <button type="button" id="proReqDeleteBtn" class="bg-dark-800 text-gray-200 font-bold py-1.5 rounded-xl text-xs cursor-pointer">Delete</button>
                    <button type="button" id="proReqAcceptBtn" class="bg-brand-cyan text-dark-950 font-black py-1.5 rounded-xl text-xs cursor-pointer">Accept</button>
                </div>
            </div>

            <!-- Messages Feed -->
            <div id="proChatMessagesBox" class="flex-1 overflow-y-auto p-3.5 space-y-2"></div>

            <!-- Live Typing Indicator -->
            <div id="proTypingIndicatorBar" class="hidden px-4 py-1.5 flex items-center space-x-2 text-xs text-brand-cyan shrink-0">
                <div class="bg-dark-800 border border-white/10 px-3 py-1.5 rounded-full flex items-center space-x-1.5">
                    <span id="proTypingUserName" class="text-[11px] font-bold text-gray-300">Typing</span>
                    <div class="zynqra-typing-bubble flex items-center"><span></span><span></span><span></span></div>
                </div>
            </div>

            <!-- Quick Greeting Chips -->
            <div class="flex items-center space-x-2 px-3 py-1.5 overflow-x-auto shrink-0 border-t border-white/5">
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">Assalamu Alaikum 🤝</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">Kemon acho?</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-gray-200 text-[11px] px-3 py-1 rounded-full whitespace-nowrap cursor-pointer">Hey 👋</button>
                <button type="button" class="pro-quick-chip bg-dark-800 hover:bg-dark-700 text-red-400 text-xs px-2.5 py-1 rounded-full cursor-pointer">❤️</button>
            </div>

            <!-- Message Input Bar -->
            <form id="proChatSendForm" class="flex items-center space-x-2 px-3 py-2.5 bg-[#0f172a] border-t border-white/10 shrink-0">
                <input type="file" id="proChatMediaFile" accept="image/*,video/*" class="hidden">
                <button type="button" id="proChatAttachMediaBtn" class="w-9 h-9 rounded-full bg-dark-800 hover:bg-dark-700 text-brand-cyan flex items-center justify-center cursor-pointer shrink-0">
                    <i class="fa-solid fa-image text-sm"></i>
                </button>
                <input type="text" id="proChatMessageInput" placeholder="Message লিখুন..." autocomplete="off" class="flex-1 bg-dark-800 border border-white/10 rounded-full px-4 py-2 text-xs text-white outline-none focus:border-brand-cyan">
                <button type="submit" id="proChatSubmitBtn" class="bg-brand-cyan hover:bg-cyan-400 text-dark-950 font-black px-4 py-2 rounded-full text-xs cursor-pointer shrink-0 transition">
                    Sand
                </button>
            </form>
        </div>
    `;

    // Back to Home button: নেভবার ফিরিয়ে এনে হোমে যাবে
    document.getElementById('msgBackHomeBtn').onclick = () => {
        document.body.classList.remove('zynqra-messenger-active');
        switchPage('home');
    };
    document.getElementById('proCreateGroupBtn').onclick = () => openCreateGroupModal();
    document.getElementById('proMsgSettingsBtn').onclick = () => openProMessagingSettings();
    document.getElementById('proInboxSearchInput').addEventListener('input', (e) => renderProMessengerInbox(e.target.value.toLowerCase().trim()));

    // Audio & Video Call Triggers
    document.getElementById('proStartAudioCallBtn').onclick = () => {
        if (!window._proActivePeer) { showToast('গ্রুপে সরাসরি কল করার বদলে যেকোনো বন্ধুর প্রোফাইলে গিয়ে অডিও কল দিন।', 'error'); return; }
        startWebRTCCall(window._proActivePeer, 'audio');
    };
    document.getElementById('proStartVideoCallBtn').onclick = () => {
        if (!window._proActivePeer) { showToast('গ্রুপে সরাসরি কল করার বদলে যেকোনো বন্ধুর প্রোফাইলে গিয়ে ভিডিও কল দিন।', 'error'); return; }
        startWebRTCCall(window._proActivePeer, 'video');
    };

    document.getElementById('proBackToInboxBtn').onclick = () => {
        if (window._proChatUnsub) { window._proChatUnsub(); window._proChatUnsub = null; }
        if (window._proTypingUnsub) { window._proTypingUnsub(); window._proTypingUnsub = null; }
        window._proActivePeer = null;
        window._proActiveGroup = null;
        document.getElementById('messengerActiveThreadView').classList.add('hidden');
        document.getElementById('messengerInboxView').classList.remove('hidden');
        renderProMessengerInbox();
    };

    document.querySelectorAll('.pro-quick-chip').forEach(chip => {
        chip.onclick = () => {
            const inp = document.getElementById('proChatMessageInput');
            if (inp) {
                inp.value = chip.textContent.trim();
                document.getElementById('proChatSendForm').dispatchEvent(new Event('submit', { cancelable: true }));
            }
        };
    });

    let proTypingTimer = null;
    const msgInput = document.getElementById('proChatMessageInput');
    msgInput.addEventListener('input', () => {
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth || (!window._proActivePeer && !window._proActiveGroup)) return;
        const myEmail = String(activeAuth.email).toLowerCase().trim();
        const safeMyKey = myEmail.replace(/[.@]/g, '_');
        const roomId = window._proActiveGroup ? `group_${window._proActiveGroup.id}` : [myEmail, window._proActivePeer.email].sort().join('_');

        db.collection("typing_status").doc(roomId).set({
            [safeMyKey]: true,
            [`name_${safeMyKey}`]: currentUser?.name || 'Someone'
        }, { merge: true }).catch(() => {});
        clearTimeout(proTypingTimer);
        proTypingTimer = setTimeout(() => {
            db.collection("typing_status").doc(roomId).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});
        }, 2000);
    });

    document.getElementById('proChatSendForm').onsubmit = async (e) => {
        e.preventDefault();
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
        const text = sanitizeHTML(msgInput.value.trim());
        if (!text || (typeof containsNSFWText === 'function' && containsNSFWText(text))) return;

        const myEmail = String(activeAuth.email).toLowerCase().trim();
        const safeMyKey = myEmail.replace(/[.@]/g, '_');
        const myName = currentUser?.name || activeAuth.displayName || myEmail.split('@')[0];
        const myAvatar = safeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100');
        msgInput.value = '';

        if (window._proActiveGroup) {
            const grpId = window._proActiveGroup.id;
            db.collection("typing_status").doc(`group_${grpId}`).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});
            await db.collection("group_messages").add({
                groupId: grpId, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                type: 'text', text, timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else if (window._proActivePeer) {
            const peerEmail = window._proActivePeer.email;
            const roomId = [myEmail, peerEmail].sort().join('_');
            db.collection("typing_status").doc(roomId).set({ [safeMyKey]: false }, { merge: true }).catch(() => {});

            await db.collection("messages").add({
                roomId, sender: myEmail, senderName: myName, senderAvatar: myAvatar,
                receiver: peerEmail, type: 'text', text, timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });

            const reqRef = db.collection("message_requests").doc(roomId);
            const reqSnap = await reqRef.get();
            if (!reqSnap.exists) {
                await reqRef.set({
                    users: [myEmail, peerEmail], senderEmail: myEmail, senderName: myName, senderAvatar: myAvatar,
                    receiverEmail: peerEmail, status: 'pending', lastText: text, timestamp: firebase.firestore.FieldValue.serverTimestamp()
                });
            }
        }
    };

    const mediaBtn = document.getElementById('proChatAttachMediaBtn');
    const mediaInp = document.getElementById('proChatMediaFile');
    mediaBtn.onclick = () => mediaInp.click();
    mediaInp.onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const activeAuth = firebase.auth().currentUser || currentUser;
        if (!activeAuth || (!window._proActivePeer && !window._proActiveGroup)) return;

        showToast('Uploading attachment...');
        const url = await uploadMediaToCloudflareR2(file, 'chat_media');
        const myEmail = String(activeAuth.email).toLowerCase().trim();
        const myName = currentUser?.name || activeAuth.displayName || 'User';
        const mediaType = file.type.startsWith('video/') ? 'video' : 'image';

        if (window._proActiveGroup) {
            await db.collection("group_messages").add({
                groupId: window._proActiveGroup.id, sender: myEmail, senderName: myName,
                type: mediaType, mediaUrl: url, text: '', timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else {
            const roomId = [myEmail, window._proActivePeer.email].sort().join('_');
            await db.collection("messages").add({
                roomId, sender: myEmail, senderName: myName, receiver: window._proActivePeer.email,
                type: mediaType, mediaUrl: url, text: '', timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        mediaInp.value = '';
    };
}

// =========================================================================
// 3. GROUP CREATION & MESSAGING SETTINGS MODALS
// =========================================================================
async function openCreateGroupModal() {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const myEmail = String(activeAuthUser.email).toLowerCase().trim();

    let modal = document.getElementById('createGroupModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'createGroupModal';
        modal.className = 'fixed inset-0 bg-black/85 backdrop-blur-sm z-[99992] flex items-center justify-center p-4';
        modal.innerHTML = `
            <div class="bg-[#111827] border border-white/15 rounded-2xl w-full max-w-md p-4 space-y-3 shadow-2xl">
                <div class="flex items-center justify-between border-b border-white/10 pb-2.5">
                    <h3 class="text-white font-bold text-sm"><i class="fa-solid fa-users text-brand-cyan mr-1.5"></i>নতুন গ্রুপ তৈরি করুন (Create Group)</h3>
                    <button type="button" id="closeCreateGroupModal" class="text-gray-400 hover:text-white cursor-pointer"><i class="fa-solid fa-xmark text-base"></i></button>
                </div>
                <input type="text" id="newGroupNameInput" placeholder="গ্রুপের নাম লিখুন (Group Name)..." class="w-full bg-dark-800 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white outline-none focus:border-brand-cyan">
                <p class="text-[11px] font-bold text-gray-300">সদস্য নির্বাচন করুন (Select Members):</p>
                <div id="groupMembersChecklist" class="max-h-60 overflow-y-auto space-y-1.5"></div>
                <button type="button" id="confirmCreateGroupBtn" class="w-full bg-brand-cyan hover:bg-cyan-400 text-dark-950 font-black py-2.5 rounded-xl text-xs cursor-pointer transition">Create Group Now</button>
            </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('#closeCreateGroupModal').onclick = () => modal.classList.add('hidden');
    }

    const users = await getCachedOrFetchAllUsers(true);
    const otherUsers = users.filter(u => u.email !== myEmail);
    const checklist = document.getElementById('groupMembersChecklist');
    if (checklist) {
        checklist.innerHTML = otherUsers.length === 0
            ? `<p class="text-xs text-gray-400 text-center py-4">কোনো বন্ধু পাওয়া যায়নি।</p>`
            : otherUsers.map(u => `
                <label class="flex items-center justify-between bg-dark-800 p-2.5 rounded-xl border border-white/10 cursor-pointer hover:border-brand-cyan">
                    <div class="flex items-center space-x-2.5 min-w-0">
                        <img src="${escapeAttr(safeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-8 h-8 rounded-full object-cover">
                        <span class="text-xs font-bold text-white truncate">${sanitizeHTML(u.name)}</span>
                    </div>
                    <input type="checkbox" value="${escapeAttr(u.email)}" class="group-member-checkbox accent-brand-cyan w-4 h-4">
                </label>
            `).join('');
    }

    modal.classList.remove('hidden');

    document.getElementById('confirmCreateGroupBtn').onclick = async () => {
        const groupName = sanitizeHTML(document.getElementById('newGroupNameInput')?.value.trim() || '');
        if (!groupName) { showToast('গ্রুপের নাম লিখুন।', 'error'); return; }
        const selectedMembers = [myEmail];
        document.querySelectorAll('.group-member-checkbox:checked').forEach(cb => selectedMembers.push(cb.value));
        if (selectedMembers.length < 2) { showToast('কমপক্ষে ১ জন বন্ধু সিলেক্ট করুন।', 'error'); return; }

        try {
            const grpDoc = await db.collection("chat_groups").add({
                name: groupName, members: selectedMembers, createdBy: myEmail,
                avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(groupName)}&background=00f2fe&color=090d16`,
                createdAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            modal.classList.add('hidden');
            showToast(`গ্রুপ "${groupName}" তৈরি হয়েছে!`);
            await renderProMessengerInbox();
            openProGroupThread({ id: grpDoc.id, name: groupName, members: selectedMembers });
        } catch (err) {
            showToast('গ্রুপ তৈরিতে সমস্যা: ' + sanitizeHTML(err.message), 'error');
        }
    };
}
window.openCreateGroupModal = openCreateGroupModal;

async function openProMessagingSettings() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const myEmail = String(activeAuth.email).toLowerCase().trim();

    let modal = document.getElementById('zynqraMessagingSettingsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'zynqraMessagingSettingsModal';
        modal.className = 'fixed inset-0 bg-[#0b0f19] z-[99993] flex flex-col';
        document.body.appendChild(modal);
    }

    modal.classList.remove('hidden');
    modal.innerHTML = `
        <div class="flex items-center space-x-3 px-4 py-3.5 border-b border-white/10 bg-[#0f172a]">
            <button type="button" id="closeProMsgSettingsBtn" class="w-9 h-9 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer">
                <i class="fa-solid fa-chevron-left text-sm"></i>
            </button>
            <h2 class="text-base font-black text-white">Message Requests & Settings</h2>
        </div>
        <div class="flex-1 overflow-y-auto p-4 space-y-4 text-white">
            <div id="settCreateGroupRow" class="bg-dark-900 border border-white/10 rounded-xl p-3.5 flex items-center justify-between cursor-pointer hover:border-brand-cyan">
                <div class="flex items-center space-x-3">
                    <i class="fa-solid fa-users text-brand-cyan text-base"></i>
                    <div><p class="text-sm font-bold">Create New Group</p><p class="text-[11px] text-gray-400">বন্ধুদের নিয়ে নতুন গ্রুপ খুলুন</p></div>
                </div>
                <i class="fa-solid fa-chevron-right text-gray-500 text-xs"></i>
            </div>
            <div class="space-y-2">
                <h3 class="text-xs font-extrabold uppercase text-brand-cyan">Pending Message Requests</h3>
                <div id="settPendingRequestsContainer" class="space-y-2"><p class="text-xs text-gray-400 py-4 text-center">Loading requests...</p></div>
            </div>
        </div>
    `;

    modal.querySelector('#closeProMsgSettingsBtn').onclick = () => modal.classList.add('hidden');
    modal.querySelector('#settCreateGroupRow').onclick = () => { modal.classList.add('hidden'); openCreateGroupModal(); };

    const reqContainer = document.getElementById('settPendingRequestsContainer');
    const reqSnap = await db.collection("message_requests").where("receiverEmail", "==", myEmail).get();
    const pendingList = [];
    reqSnap.forEach(d => { if (d.data().status === 'pending') pendingList.push({ id: d.id, ...d.data() }); });

    if (pendingList.length === 0) {
        reqContainer.innerHTML = `<p class="text-xs text-gray-500 text-center py-6 bg-dark-900 rounded-xl border border-white/5">কোনো পেন্ডিং মেসেজ রিকোয়েস্ট নেই।</p>`;
    } else {
        reqContainer.innerHTML = pendingList.map(r => `
            <div class="bg-dark-900 border border-white/10 p-3 rounded-xl flex items-center justify-between gap-2">
                <div class="flex items-center space-x-2.5 min-w-0">
                    <img src="${escapeAttr(safeUrl(r.senderAvatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-10 h-10 rounded-full object-cover">
                    <div class="min-w-0"><p class="text-xs font-bold text-white truncate">${sanitizeHTML(r.senderName)}</p><p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(r.lastText || 'Sent a request')}</p></div>
                </div>
                <button type="button" class="open-req-btn bg-brand-cyan text-dark-950 font-black px-3 py-1.5 rounded-lg text-[11px] cursor-pointer shrink-0" data-req-email="${escapeAttr(r.senderEmail)}">Open</button>
            </div>
        `).join('');
        reqContainer.querySelectorAll('.open-req-btn').forEach(btn => {
            btn.onclick = () => { modal.classList.add('hidden'); openChatWithUser(btn.getAttribute('data-req-email')); };
        });
    }
}

// =========================================================================
// 4. INBOX, 1-ON-1 CHAT & GROUP CHAT THREADS
// =========================================================================
async function renderProMessengerInbox(searchFilter = '') {
    buildProMessengerUI();
    document.body.classList.add('zynqra-messenger-active');

    const activeAuth = firebase.auth().currentUser || currentUser;
    const threadsList = document.getElementById('proMessengerThreadsList');
    const activeBar = document.getElementById('proActiveFriendsBar');
    if (!threadsList) return;

    if (!activeAuth) {
        threadsList.innerHTML = `
            <div class="p-8 text-center space-y-3">
                <p class="text-sm text-gray-300 font-bold">মেসেঞ্জার ও অডিও/ভিডিও কল ব্যবহার করতে লগইন করুন</p>
                <button type="button" onclick="openEasyAuthModal('login')" class="bg-brand-cyan text-dark-950 font-black px-5 py-2.5 rounded-full text-xs cursor-pointer">Sign In / Create Account</button>
            </div>
        `;
        return;
    }

    const myEmail = String(activeAuth.email).toLowerCase().trim();
    const users = await getCachedOrFetchAllUsers(true);
    const otherUsers = users.filter(u => u.email !== myEmail);

    if (activeBar) {
        activeBar.innerHTML = `
            <div class="flex flex-col items-center space-y-1 shrink-0 cursor-pointer" onclick="openCreateGroupModal()">
                <div class="w-12 h-12 rounded-full bg-brand-cyan/20 border-2 border-dashed border-brand-cyan flex items-center justify-center text-brand-cyan">
                    <i class="fa-solid fa-plus text-base"></i>
                </div>
                <span class="text-[10px] font-bold text-brand-cyan">New Group</span>
            </div>
        ` + otherUsers.slice(0, 15).map(u => {
            const online = isUserOnline(u.lastSeen);
            return `
                <div class="flex flex-col items-center space-y-1 shrink-0 cursor-pointer w-14" data-peer-email="${escapeAttr(u.email)}">
                    <div class="relative">
                        <img src="${escapeAttr(safeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-12 h-12 rounded-full object-cover border border-white/15">
                        ${online ? '<span class="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-[#0b0f19] rounded-full"></span>' : ''}
                    </div>
                    <span class="text-[10px] text-gray-300 truncate w-full text-center">${sanitizeHTML((u.name || '').split(' ')[0])}</span>
                </div>
            `;
        }).join('');

        activeBar.querySelectorAll('[data-peer-email]').forEach(el => {
            el.onclick = () => openChatWithUser(el.getAttribute('data-peer-email'));
        });
    }

    let groupsHtml = '';
    try {
        const grpSnap = await db.collection("chat_groups").where("members", "array-contains", myEmail).get();
        grpSnap.forEach(doc => {
            const g = { id: doc.id, ...doc.data() };
            if (searchFilter && !(g.name || '').toLowerCase().includes(searchFilter)) return;
            groupsHtml += `
                <div class="flex items-center space-x-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition" data-group-id="${escapeAttr(g.id)}">
                    <div class="w-12 h-12 rounded-full bg-brand-cyan/20 border border-brand-cyan flex items-center justify-center text-brand-cyan shrink-0">
                        <i class="fa-solid fa-users text-base"></i>
                    </div>
                    <div class="flex-1 min-w-0">
                        <div class="flex items-center justify-between"><h4 class="text-sm font-bold text-white truncate">${sanitizeHTML(g.name)}</h4><span class="text-[10px] text-brand-cyan font-bold">Group</span></div>
                        <p class="text-xs text-gray-400 truncate">${(g.members || []).length} members • Tap to chat</p>
                    </div>
                </div>
            `;
        });
    } catch (e) {}

    let filteredUsers = otherUsers;
    if (searchFilter) filteredUsers = filteredUsers.filter(u => (u.name || '').toLowerCase().includes(searchFilter) || (u.email || '').toLowerCase().includes(searchFilter));

    const usersHtml = filteredUsers.map(u => {
        const online = isUserOnline(u.lastSeen);
        return `
            <div class="flex items-center space-x-3 px-4 py-3 hover:bg-white/5 cursor-pointer transition" data-thread-email="${escapeAttr(u.email)}">
                <div class="relative shrink-0">
                    <img src="${escapeAttr(safeUrl(u.avatar, 'https://picsum.photos/seed/user/100/100'))}" class="w-12 h-12 rounded-full object-cover border border-white/10">
                    ${online ? '<span class="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-[#0b0f19] rounded-full"></span>' : ''}
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between"><h4 class="text-sm font-bold text-white truncate">${sanitizeHTML(u.name)}</h4><span class="text-[10px] ${online ? 'text-emerald-400' : 'text-gray-500'}">${online ? 'Active' : ''}</span></div>
                    <p class="text-xs text-gray-400 truncate">Tap to send message or call</p>
                </div>
            </div>
        `;
    }).join('');

    threadsList.innerHTML = (groupsHtml + usersHtml) || `<p class="text-center text-gray-500 text-xs py-10">No conversations found.</p>`;

    threadsList.querySelectorAll('[data-thread-email]').forEach(row => {
        row.onclick = () => openChatWithUser(row.getAttribute('data-thread-email'));
    });
    threadsList.querySelectorAll('[data-group-id]').forEach(row => {
        row.onclick = async () => {
            const gid = row.getAttribute('data-group-id');
            const gDoc = await db.collection("chat_groups").doc(gid).get();
            if (gDoc.exists) openProGroupThread({ id: gDoc.id, ...gDoc.data() });
        };
    });
}

window.openChatWithUser = async function (peerEmail) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    const cleanPeer = String(peerEmail).toLowerCase().trim();
    const myEmail = String(activeAuth.email).toLowerCase().trim();
    if (!cleanPeer || cleanPeer === myEmail) return;

    switchPage('messenger');
    buildProMessengerUI();
    document.body.classList.add('zynqra-messenger-active');

    const users = await getCachedOrFetchAllUsers(false);
    let peerObj = users.find(u => u.email === cleanPeer);
    if (!peerObj) {
        const uSnap = await db.collection("users").doc(cleanPeer).get();
        peerObj = uSnap.exists ? { email: cleanPeer, ...uSnap.data() } : { email: cleanPeer, name: cleanPeer.split('@')[0], avatar: 'https://picsum.photos/seed/user/100/100' };
    }

    window._proActiveGroup = null;
    window._proActivePeer = peerObj;

    document.getElementById('messengerInboxView').classList.add('hidden');
    const threadView = document.getElementById('messengerActiveThreadView');
    threadView.classList.remove('hidden');
    threadView.classList.add('flex');

    document.getElementById('proThreadName').innerText = peerObj.name || cleanPeer;
    document.getElementById('proThreadAvatar').src = safeUrl(peerObj.avatar, 'https://picsum.photos/seed/user/100/100');
    document.getElementById('proThreadStatus').innerText = isUserOnline(peerObj.lastSeen) ? 'Active now' : 'Offline';

    const roomId = [myEmail, cleanPeer].sort().join('_');

    // Request banner
    const banner = document.getElementById('proIncomingRequestBanner');
    if (banner) {
        banner.classList.add('hidden');
        try {
            const reqRef = db.collection("message_requests").doc(roomId);
            const reqSnap = await reqRef.get();
            if (reqSnap.exists && reqSnap.data().status === 'pending' && reqSnap.data().receiverEmail === myEmail) {
                banner.classList.remove('hidden');
                document.getElementById('proReqAcceptBtn').onclick = async () => { await reqRef.update({ status: 'accepted' }); banner.classList.add('hidden'); showToast('Message request accepted!'); };
                document.getElementById('proReqDeleteBtn').onclick = async () => { await reqRef.delete(); banner.classList.add('hidden'); document.getElementById('proBackToInboxBtn').click(); };
                document.getElementById('proReqBlockBtn').onclick = async () => { await reqRef.update({ status: 'blocked' }); banner.classList.add('hidden'); document.getElementById('proBackToInboxBtn').click(); showToast('User blocked.'); };
            }
        } catch (e) {}
    }

    if (window._proTypingUnsub) window._proTypingUnsub();
    const safePeerKey = cleanPeer.replace(/[.@]/g, '_');
    window._proTypingUnsub = db.collection("typing_status").doc(roomId).onSnapshot((doc) => {
        const bar = document.getElementById('proTypingIndicatorBar');
        const nameEl = document.getElementById('proTypingUserName');
        if (!bar) return;
        const data = doc.exists ? doc.data() : {};
        if (data[safePeerKey] === true) {
            if (nameEl) nameEl.innerText = peerObj.name || 'Typing';
            bar.classList.remove('hidden');
        } else {
            bar.classList.add('hidden');
        }
    }, () => {});

    if (window._proChatUnsub) window._proChatUnsub();
    const msgBox = document.getElementById('proChatMessagesBox');
    window._proChatUnsub = db.collection("messages").where("roomId", "==", roomId).orderBy("timestamp", "asc").onSnapshot((snap) => {
        if (!msgBox) return;
        msgBox.innerHTML = '';
        if (snap.empty) { msgBox.innerHTML = `<p class="text-center text-gray-500 text-xs py-8">Say Assalamu Alaikum or start chatting!</p>`; return; }
        snap.forEach(doc => {
            const m = doc.data();
            const isMine = String(m.sender).toLowerCase().trim() === myEmail;
            const bubble = document.createElement('div');
            bubble.className = `flex flex-col max-w-[78%] ${isMine ? 'ml-auto items-end' : 'mr-auto items-start'}`;
            let mediaHtml = '';
            if (m.type === 'image' && isSafeMediaUrl(m.mediaUrl)) mediaHtml = `<img src="${escapeAttr(m.mediaUrl)}" class="rounded-xl max-h-60 object-cover mb-1">`;
            else if (m.type === 'video' && isSafeMediaUrl(m.mediaUrl)) mediaHtml = `<video src="${escapeAttr(m.mediaUrl)}" controls class="rounded-xl max-h-60 mb-1"></video>`;
            bubble.innerHTML = `<div class="${isMine ? 'bg-brand-cyan text-dark-950 font-semibold' : 'bg-[#1e293b] text-white'} px-3.5 py-2 rounded-2xl text-xs break-words shadow">${mediaHtml}${m.text ? `<span>${formatTextWithLinks(m.text)}</span>` : ''}</div>`;
            msgBox.appendChild(bubble);
        });
        msgBox.scrollTop = msgBox.scrollHeight;
    }, () => {});
};

function openProGroupThread(groupObj) {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth || !groupObj) return;
    const myEmail = String(activeAuth.email).toLowerCase().trim();

    window._proActivePeer = null;
    window._proActiveGroup = groupObj;

    document.getElementById('messengerInboxView').classList.add('hidden');
    const threadView = document.getElementById('messengerActiveThreadView');
    threadView.classList.remove('hidden');
    threadView.classList.add('flex');

    document.getElementById('proThreadName').innerText = groupObj.name || 'Group Chat';
    document.getElementById('proThreadAvatar').src = safeUrl(groupObj.avatar, 'https://ui-avatars.com/api/?name=Group&background=00f2fe&color=090d16');
    document.getElementById('proThreadStatus').innerText = `${(groupObj.members || []).length} members`;
    document.getElementById('proIncomingRequestBanner')?.classList.add('hidden');

    if (window._proChatUnsub) window._proChatUnsub();
    const msgBox = document.getElementById('proChatMessagesBox');
    window._proChatUnsub = db.collection("group_messages").where("groupId", "==", groupObj.id).orderBy("timestamp", "asc").onSnapshot((snap) => {
        if (!msgBox) return;
        msgBox.innerHTML = '';
        if (snap.empty) { msgBox.innerHTML = `<p class="text-center text-gray-500 text-xs py-8">Group created! Send the first message.</p>`; return; }
        snap.forEach(doc => {
            const m = doc.data();
            const isMine = String(m.sender).toLowerCase().trim() === myEmail;
            const bubble = document.createElement('div');
            bubble.className = `flex flex-col max-w-[78%] ${isMine ? 'ml-auto items-end' : 'mr-auto items-start'}`;
            let mediaHtml = '';
            if (m.type === 'image' && isSafeMediaUrl(m.mediaUrl)) mediaHtml = `<img src="${escapeAttr(m.mediaUrl)}" class="rounded-xl max-h-60 object-cover mb-1">`;
            else if (m.type === 'video' && isSafeMediaUrl(m.mediaUrl)) mediaHtml = `<video src="${escapeAttr(m.mediaUrl)}" controls class="rounded-xl max-h-60 mb-1"></video>`;
            bubble.innerHTML = `
                ${!isMine ? `<span class="text-[9px] text-gray-400 mb-0.5 px-1">${sanitizeHTML(m.senderName || 'Member')}</span>` : ''}
                <div class="${isMine ? 'bg-brand-cyan text-dark-950 font-semibold' : 'bg-[#1e293b] text-white'} px-3.5 py-2 rounded-2xl text-xs break-words shadow">${mediaHtml}${m.text ? `<span>${formatTextWithLinks(m.text)}</span>` : ''}</div>
            `;
            msgBox.appendChild(bubble);
        });
        msgBox.scrollTop = msgBox.scrollHeight;
    }, () => {});
}

// =========================================================================
// 5. FULL WEBRTC AUDIO & VIDEO CALLING ENGINE
// =========================================================================
function ensureCallModalsExist() {
    if (!document.getElementById('zynqraIncomingCallModal')) {
        const incModal = document.createElement('div');
        incModal.id = 'zynqraIncomingCallModal';
        incModal.className = 'hidden fixed inset-0 bg-black/90 backdrop-blur-md z-[99998] flex items-center justify-center p-4';
        incModal.innerHTML = `
            <div class="bg-[#111827] border border-brand-cyan/40 rounded-3xl p-6 w-full max-w-sm text-center space-y-5 shadow-2xl">
                <img id="incomingCallerAvatar" src="https://picsum.photos/seed/user/100/100" class="w-20 h-20 rounded-full object-cover mx-auto border-2 border-brand-cyan animate-pulse">
                <div>
                    <p id="incomingCallTypeBadge" class="text-[11px] font-black uppercase text-brand-cyan tracking-wider">Incoming Call</p>
                    <h3 id="incomingCallerName" class="text-lg font-black text-white mt-1">Caller</h3>
                </div>
                <div class="flex items-center justify-center space-x-6 pt-2">
                    <button type="button" id="rejectIncomingCallBtn" class="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer shadow-lg">
                        <i class="fa-solid fa-phone-slash text-lg"></i>
                    </button>
                    <button type="button" id="acceptIncomingCallBtn" class="w-14 h-14 rounded-full bg-emerald-500 hover:bg-emerald-400 text-dark-950 flex items-center justify-center cursor-pointer shadow-lg animate-bounce">
                        <i class="fa-solid fa-phone text-lg"></i>
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(incModal);
    }

    if (!document.getElementById('zynqraActiveCallScreen')) {
        const callScreen = document.createElement('div');
        callScreen.id = 'zynqraActiveCallScreen';
        callScreen.className = 'hidden fixed inset-0 bg-[#050811] z-[99999] flex flex-col justify-between p-4 text-white';
        callScreen.innerHTML = `
            <div class="flex items-center justify-between z-10 bg-black/40 px-4 py-2.5 rounded-2xl border border-white/10">
                <div>
                    <h3 id="activeCallPeerName" class="text-sm font-black text-white">In Call</h3>
                    <p id="activeCallStatusText" class="text-[11px] text-emerald-400 font-bold">Connecting...</p>
                </div>
                <span class="bg-brand-cyan/20 text-brand-cyan text-[10px] font-black px-2.5 py-1 rounded-full">Encrypted WebRTC</span>
            </div>

            <div class="relative flex-1 my-3 rounded-3xl overflow-hidden bg-dark-900 border border-white/10 flex items-center justify-center">
                <video id="remoteCallVideo" autoplay playsinline class="w-full h-full object-cover"></video>
                <div id="audioCallAvatarPlaceholder" class="hidden flex flex-col items-center space-y-3">
                    <img id="activeCallPeerAvatar" src="https://picsum.photos/seed/user/100/100" class="w-28 h-28 rounded-full object-cover border-4 border-brand-cyan shadow-2xl">
                    <p class="text-xs text-gray-300 font-bold">Voice Call Active</p>
                </div>
                <video id="localCallVideo" autoplay muted playsinline class="w-28 h-40 object-cover rounded-2xl border-2 border-brand-cyan absolute bottom-3 right-3 bg-black shadow-xl"></video>
            </div>

            <div class="flex items-center justify-center space-x-5 pb-3 z-10">
                <button type="button" id="toggleCallMicBtn" class="w-12 h-12 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer border border-white/15">
                    <i class="fa-solid fa-microphone text-base"></i>
                </button>
                <button type="button" id="endActiveCallBtn" class="w-14 h-14 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer shadow-xl">
                    <i class="fa-solid fa-phone-slash text-lg"></i>
                </button>
                <button type="button" id="toggleCallCamBtn" class="w-12 h-12 rounded-full bg-dark-800 hover:bg-dark-700 text-white flex items-center justify-center cursor-pointer border border-white/15">
                    <i class="fa-solid fa-video text-base"></i>
                </button>
            </div>
        `;
        document.body.appendChild(callScreen);
    }
}

function setupWebRTCUIHandlers() {
    ensureCallModalsExist();
    document.getElementById('endActiveCallBtn').onclick = () => endCurrentWebRTCCall();

    document.getElementById('toggleCallMicBtn').onclick = (e) => {
        if (!localStream) return;
        const audioTrack = localStream.getAudioTracks()[0];
        if (audioTrack) {
            audioTrack.enabled = !audioTrack.enabled;
            e.currentTarget.innerHTML = audioTrack.enabled ? '<i class="fa-solid fa-microphone text-base"></i>' : '<i class="fa-solid fa-microphone-slash text-red-400 text-base"></i>';
        }
    };

    document.getElementById('toggleCallCamBtn').onclick = (e) => {
        if (!localStream) return;
        const videoTrack = localStream.getVideoTracks()[0];
        if (videoTrack) {
            videoTrack.enabled = !videoTrack.enabled;
            e.currentTarget.innerHTML = videoTrack.enabled ? '<i class="fa-solid fa-video text-base"></i>' : '<i class="fa-solid fa-video-slash text-red-400 text-base"></i>';
        }
    };
}

async function startWebRTCCall(peerObj, callType = 'video') {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth || !peerObj?.email) { if (typeof openEasyAuthModal === 'function') openEasyAuthModal('login'); return; }
    ensureCallModalsExist();

    const myEmail = String(activeAuth.email).toLowerCase().trim();
    const peerEmail = String(peerObj.email).toLowerCase().trim();

    try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'video' });
    } catch (err) {
        showToast('Microphone/Camera permission denied: ' + sanitizeHTML(err.message), 'error');
        return;
    }

    const callScreen = document.getElementById('zynqraActiveCallScreen');
    callScreen.classList.remove('hidden');
    document.getElementById('activeCallPeerName').innerText = peerObj.name || peerEmail;
    document.getElementById('activeCallPeerAvatar').src = safeUrl(peerObj.avatar, 'https://picsum.photos/seed/user/100/100');
    document.getElementById('activeCallStatusText').innerText = callType === 'video' ? 'Calling (Video)...' : 'Calling (Audio)...';

    const localVid = document.getElementById('localCallVideo');
    const remoteVid = document.getElementById('remoteCallVideo');
    const audioPlaceholder = document.getElementById('audioCallAvatarPlaceholder');

    if (callType === 'video') {
        localVid.classList.remove('hidden'); remoteVid.classList.remove('hidden'); audioPlaceholder.classList.add('hidden');
        localVid.srcObject = localStream;
    } else {
        localVid.classList.add('hidden'); remoteVid.classList.add('hidden'); audioPlaceholder.classList.remove('hidden');
    }

    peerConnection = new RTCPeerConnection(rtcConfig);
    remoteStream = new MediaStream();
    remoteVid.srcObject = remoteStream;

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = (event) => {
        event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
        document.getElementById('activeCallStatusText').innerText = 'Connected';
    };

    const callDocRef = db.collection("calls").doc();
    currentCallId = callDocRef.id;
    const offerCandidates = callDocRef.collection("offerCandidates");
    const answerCandidates = callDocRef.collection("answerCandidates");

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) offerCandidates.add(event.candidate.toJSON());
    };

    const offerDescription = await peerConnection.createOffer();
    await peerConnection.setLocalDescription(offerDescription);

    await callDocRef.set({
        callerEmail: myEmail,
        callerName: currentUser?.name || activeAuth.displayName || myEmail,
        callerAvatar: safeUrl(currentUser?.avatar || activeAuth.photoURL, 'https://picsum.photos/seed/user/100/100'),
        receiverEmail: peerEmail,
        callType,
        status: 'ringing',
        offer: { type: offerDescription.type, sdp: offerDescription.sdp },
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
    });

    unsubscribeActiveCallDoc = callDocRef.onSnapshot(async (snapshot) => {
        const data = snapshot.data();
        if (!data) return;
        if (data.status === 'rejected' || data.status === 'ended') {
            showToast('Call ended.');
            endCurrentWebRTCCall(false);
            return;
        }
        if (!peerConnection.currentRemoteDescription && data.answer) {
            const answerDescription = new RTCSessionDescription(data.answer);
            await peerConnection.setRemoteDescription(answerDescription);
            document.getElementById('activeCallStatusText').innerText = 'Connected';
        }
    });

    answerCandidates.onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added' && peerConnection) {
                peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data())).catch(() => {});
            }
        });
    });
}

function listenForIncomingCalls() {
    const activeAuth = firebase.auth().currentUser || currentUser;
    if (!activeAuth) return;
    ensureCallModalsExist();
    const myEmail = String(activeAuth.email).toLowerCase().trim();

    if (unsubscribeCall) unsubscribeCall();
    unsubscribeCall = db.collection("calls").where("receiverEmail", "==", myEmail).where("status", "==", "ringing").onSnapshot((snap) => {
        const incModal = document.getElementById('zynqraIncomingCallModal');
        if (snap.empty) { incModal?.classList.add('hidden'); return; }

        const callDoc = snap.docs[0];
        const callData = callDoc.data();
        document.getElementById('incomingCallerName').innerText = callData.callerName || callData.callerEmail;
        document.getElementById('incomingCallerAvatar').src = safeUrl(callData.callerAvatar, 'https://picsum.photos/seed/user/100/100');
        document.getElementById('incomingCallTypeBadge').innerText = callData.callType === 'video' ? '📹 Incoming Video Call' : '📞 Incoming Audio Call';
        incModal.classList.remove('hidden');

        document.getElementById('rejectIncomingCallBtn').onclick = async () => {
            await db.collection("calls").doc(callDoc.id).update({ status: 'rejected' });
            incModal.classList.add('hidden');
        };

        document.getElementById('acceptIncomingCallBtn').onclick = async () => {
            incModal.classList.add('hidden');
            await answerIncomingWebRTCCall(callDoc.id, callData);
        };
    }, () => {});
}

async function answerIncomingWebRTCCall(callId, callData) {
    ensureCallModalsExist();
    currentCallId = callId;
    const callType = callData.callType || 'video';

    try {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: callType === 'video' });
    } catch (err) {
        showToast('Microphone/Camera permission denied.', 'error');
        return;
    }

    const callScreen = document.getElementById('zynqraActiveCallScreen');
    callScreen.classList.remove('hidden');
    document.getElementById('activeCallPeerName').innerText = callData.callerName || callData.callerEmail;
    document.getElementById('activeCallPeerAvatar').src = safeUrl(callData.callerAvatar, 'https://picsum.photos/seed/user/100/100');
    document.getElementById('activeCallStatusText').innerText = 'Connected';

    const localVid = document.getElementById('localCallVideo');
    const remoteVid = document.getElementById('remoteCallVideo');
    const audioPlaceholder = document.getElementById('audioCallAvatarPlaceholder');

    if (callType === 'video') {
        localVid.classList.remove('hidden'); remoteVid.classList.remove('hidden'); audioPlaceholder.classList.add('hidden');
        localVid.srcObject = localStream;
    } else {
        localVid.classList.add('hidden'); remoteVid.classList.add('hidden'); audioPlaceholder.classList.remove('hidden');
    }

    peerConnection = new RTCPeerConnection(rtcConfig);
    remoteStream = new MediaStream();
    remoteVid.srcObject = remoteStream;

    localStream.getTracks().forEach(track => peerConnection.addTrack(track, localStream));
    peerConnection.ontrack = (event) => {
        event.streams[0].getTracks().forEach(track => remoteStream.addTrack(track));
    };

    const callDocRef = db.collection("calls").doc(callId);
    const offerCandidates = callDocRef.collection("offerCandidates");
    const answerCandidates = callDocRef.collection("answerCandidates");

    peerConnection.onicecandidate = (event) => {
        if (event.candidate) answerCandidates.add(event.candidate.toJSON());
    };

    await peerConnection.setRemoteDescription(new RTCSessionDescription(callData.offer));
    const answerDescription = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answerDescription);

    await callDocRef.update({
        status: 'connected',
        answer: { type: answerDescription.type, sdp: answerDescription.sdp }
    });

    offerCandidates.onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === 'added' && peerConnection) {
                peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data())).catch(() => {});
            }
        });
    });

    unsubscribeActiveCallDoc = callDocRef.onSnapshot((snap) => {
        if (snap.data()?.status === 'ended') {
            showToast('Call ended.');
            endCurrentWebRTCCall(false);
        }
    });
}

async function endCurrentWebRTCCall(notifyRemote = true) {
    if (notifyRemote && currentCallId) {
        await db.collection("calls").doc(currentCallId).update({ status: 'ended' }).catch(() => {});
    }
    if (unsubscribeActiveCallDoc) { unsubscribeActiveCallDoc(); unsubscribeActiveCallDoc = null; }
    if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    currentCallId = null;
    document.getElementById('zynqraActiveCallScreen')?.classList.add('hidden');
}

// প্রোফাইল থেকে সরাসরি চ্যাটে আসার জন্য ব্রিজ
window.openDirectChatFromProfile = function (email) {
    window.openChatWithUser(email);
};
