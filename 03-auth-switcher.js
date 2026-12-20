// =========================================================================
// 03-auth-switcher.js - Google One-Tap, Android Bridge, Account Switcher & Auth
// =========================================================================
function setupAndroidAndGoogleOneTapBridge() {
    window.ZynqraAndroidAuth = {
        signInWithIdToken: async function (idToken, accessToken = null) {
            try {
                if (!idToken) throw new Error('Missing Google ID token from Android');
                const credential = firebase.auth.GoogleAuthProvider.credential(idToken, accessToken);
                const result = await auth.signInWithCredential(credential);
                if (result && result.user) {
                    showToast('Signed in as ' + sanitizeHTML(result.user.displayName || result.user.email) + '!');
                }
                return true;
            } catch (err) {
                showToast('Android Google Sign-In error: ' + sanitizeHTML(err.message), 'error');
                return false;
            }
        },
        triggerNativeGooglePicker: function () {
            if (window.AndroidGoogleBridge && typeof window.AndroidGoogleBridge.requestGoogleSignIn === 'function') {
                window.AndroidGoogleBridge.requestGoogleSignIn();
                return true;
            }
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.googleSignIn) {
                window.webkit.messageHandlers.googleSignIn.postMessage({});
                return true;
            }
            return false;
        }
    };

    if (window.google && window.google.accounts && window.google.accounts.id && !firebase.auth().currentUser) {
        try {
            window.google.accounts.id.initialize({
                client_id: GOOGLE_WEB_CLIENT_ID,
                auto_select: true,
                use_fedcm_for_prompt: true,
                callback: async (response) => {
                    if (response && response.credential) {
                        await window.ZynqraAndroidAuth.signInWithIdToken(response.credential);
                    }
                }
            });
            window.google.accounts.id.prompt();
        } catch (e) {}
    }
}

function setupAccountSwitcherUI() {
    const authContainer = document.getElementById('authContainer');
    if (!authContainer) return;

    let switcherDropdown = document.getElementById('accountSwitcherDropdown');
    if (!switcherDropdown) {
        switcherDropdown = document.createElement('div');
        switcherDropdown.id = 'accountSwitcherDropdown';
        switcherDropdown.className = 'fixed inset-x-3 sm:inset-x-auto sm:right-4 top-14 bg-[#181818] border border-white/15 shadow-2xl hidden z-50 rounded-2xl overflow-hidden max-w-sm mx-auto sm:w-80';
        switcherDropdown.onclick = (e) => e.stopPropagation();
        document.body.appendChild(switcherDropdown);
    }

    const sidebarAccTrigger = document.getElementById('sidebarAccountCard') || document.getElementById('sidebarAccountName')?.closest('div');
    if (sidebarAccTrigger) {
        sidebarAccTrigger.style.cursor = 'pointer';
        sidebarAccTrigger.onclick = (e) => {
            e.stopPropagation();
            toggleAccountSwitcherDropdown(e);
        };
    }
}

function _zynqraSyncAuthGateButtons(activeUser, activeAvatar, activeName) {
    const isSignedIn = Boolean(activeUser && activeUser.email);
    const headerAuthBtn = document.getElementById('authActionBtn');
    if (headerAuthBtn) {
        if (isSignedIn) {
            headerAuthBtn.innerHTML = `<img src="${escapeAttr(activeAvatar)}" alt="Profile" class="w-6 h-6 rounded-full object-cover inline-block mr-1.5 border border-brand-cyan"><span>${sanitizeHTML(String(activeName).split(' ')[0])}</span>`;
            headerAuthBtn.onclick = (e) => toggleAccountSwitcherDropdown(e);
        } else {
            headerAuthBtn.innerHTML = `<i class="fa-brands fa-google text-red-500 mr-1"></i><span>Sign in</span>`;
            headerAuthBtn.onclick = () => triggerGoogleLogin();
        }
    }

    // Hide stray "Sign in to view your Channel" / Messenger sign-in gates once authenticated
    document.querySelectorAll('[data-auth-gate], .auth-signin-gate').forEach(el => {
        el.classList.toggle('hidden', isSignedIn);
    });
}

function updateAccountSwitcherUI() {
    upgradeZynqraHeaderBranding();
    const switcherDropdown = document.getElementById('accountSwitcherDropdown');
    const authContainer = document.getElementById('authContainer');
    const sidebarAvatar = document.getElementById('sidebarAccountAvatar');
    const sidebarName = document.getElementById('sidebarAccountName');
    const sidebarEmail = document.getElementById('sidebarAccountEmail');

    const firebaseUser = firebase.auth?.()?.currentUser || null;
    const effectiveUser = currentUser || (firebaseUser && firebaseUser.email ? {
        uid: firebaseUser.uid,
        name: sanitizeHTML(firebaseUser.displayName || 'Zynqra Creator'),
        email: String(firebaseUser.email).toLowerCase().trim(),
        avatar: safeUrl(firebaseUser.photoURL, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe'),
        channels: []
    } : null);

    let savedAccounts = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');

    if (effectiveUser && effectiveUser.email) {
        currentUser = effectiveUser;
        window.currentUser = effectiveUser;

        const cleanEmail = String(effectiveUser.email).toLowerCase().trim();
        const userChannels = Array.isArray(effectiveUser.channels) && effectiveUser.channels.length > 0
            ? effectiveUser.channels
            : [{
                id: 'primary',
                name: effectiveUser.name,
                handle: `@${cleanEmail.split('@')[0]}`,
                avatar: safeUrl(effectiveUser.avatar, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe'),
                subscribersCount: Number(effectiveUser.followersCount || effectiveUser.subs || 0)
            }];

        const savedChannelId = localStorage.getItem(`zynqra_active_channel_${cleanEmail}`) || 'primary';
        activeChannelContext = userChannels.find(c => c.id === savedChannelId) || userChannels[0];

        const activeDisplayName = isIncognitoMode ? 'Incognito Viewer' : (activeChannelContext?.name || effectiveUser.name);
        const activeDisplayAvatar = isIncognitoMode
            ? 'https://ui-avatars.com/api/?name=Incognito&background=272727&color=ffffff'
            : safeUrl(activeChannelContext?.avatar || effectiveUser.avatar, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe');

        savedAccounts = savedAccounts.filter(acc => acc.email && acc.email !== cleanEmail);
        savedAccounts.unshift({
            name: effectiveUser.name,
            email: cleanEmail,
            avatar: safeUrl(effectiveUser.avatar, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe'),
            channelsCount: userChannels.length
        });
        localStorage.setItem('zynqra_saved_accounts', JSON.stringify(savedAccounts.slice(0, 8)));

        if (sidebarAvatar) sidebarAvatar.src = activeDisplayAvatar;
        if (sidebarName) sidebarName.innerText = activeDisplayName;
        if (sidebarEmail) sidebarEmail.innerText = isIncognitoMode ? 'Incognito mode active' : cleanEmail;

        if (authContainer) {
            authContainer.innerHTML = `
                <div class="flex items-center space-x-2 relative">
                    <div id="userProfileHeader" class="flex items-center space-x-2 cursor-pointer bg-[#222222] hover:bg-[#2c2c2c] border ${isIncognitoMode ? 'border-amber-400' : 'border-brand-cyan/70'} px-2.5 py-1 rounded-full shadow-lg transition" onclick="toggleAccountSwitcherDropdown(event)">
                        <img src="${escapeAttr(activeDisplayAvatar)}" alt="Profile" class="w-7 h-7 rounded-full object-cover border border-brand-cyan">
                        <span class="text-xs font-bold ${isIncognitoMode ? 'text-amber-300' : 'text-white'} hidden sm:inline max-w-[95px] truncate">${sanitizeHTML(String(activeDisplayName).split(' ')[0])}</span>
                        <i class="fa-solid fa-chevron-down text-[10px] text-gray-300"></i>
                    </div>
                </div>
            `;
        }

        _zynqraSyncAuthGateButtons(effectiveUser, activeDisplayAvatar, activeDisplayName);

        if (switcherDropdown) {
            const otherGoogleAccounts = savedAccounts.filter(acc => acc.email !== cleanEmail);
            switcherDropdown.innerHTML = `
                <div class="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#121212]">
                    <div class="flex items-center space-x-2">
                        <span class="text-white font-bold text-sm">Accounts</span>
                        ${isIncognitoMode ? '<span class="bg-amber-500/20 text-amber-300 text-[9px] font-bold px-2 py-0.5 rounded-full">Incognito</span>' : ''}
                    </div>
                    <button type="button" onclick="openCreateBrandChannelModal()" title="Create New Channel" class="w-8 h-8 rounded-full hover:bg-white/10 text-white flex items-center justify-center cursor-pointer transition">
                        <i class="fa-solid fa-plus text-base"></i>
                    </button>
                </div>

                <div class="max-h-[75vh] overflow-y-auto divide-y divide-white/10">
                    <div class="p-3.5 space-y-2.5">
                        <div>
                            <p class="text-white text-xs font-bold">${sanitizeHTML(effectiveUser.name)}</p>
                            <p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(cleanEmail)}</p>
                        </div>
                        <div class="space-y-1.5 pt-1">
                            ${userChannels.map(ch => {
                                const isSelected = !isIncognitoMode && activeChannelContext && activeChannelContext.id === ch.id;
                                const subCount = ch.id === 'primary' ? Number(effectiveUser.followersCount || effectiveUser.subs || 0) : Number(ch.subscribersCount || 0);
                                return `
                                    <div onclick="selectUserBrandChannel('${escapeAttr(ch.id)}')" class="flex items-center justify-between p-2 rounded-xl hover:bg-white/10 cursor-pointer transition ${isSelected ? 'bg-white/10' : ''}">
                                        <div class="flex items-center space-x-3 min-w-0">
                                            <img src="${escapeAttr(safeUrl(ch.avatar, effectiveUser.avatar))}" class="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0">
                                            <div class="min-w-0">
                                                <p class="text-white text-xs font-bold truncate">${sanitizeHTML(ch.name)}</p>
                                                <p class="text-[10px] text-gray-400 truncate">${sanitizeHTML(ch.handle || '')} ${subCount > 0 ? `• ${formatNumber(subCount)} followers` : ''}</p>
                                            </div>
                                        </div>
                                        ${isSelected ? '<i class="fa-solid fa-check text-[#3ea6ff] text-sm shrink-0"></i>' : ''}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>

                    ${otherGoogleAccounts.length > 0 ? `
                        <div class="p-3.5 space-y-2">
                            <p class="text-[11px] font-bold text-gray-300">Other accounts</p>
                            ${otherGoogleAccounts.map(acc => `
                                <div onclick="switchAccountUser('${escapeAttr(acc.email)}')" class="p-2 rounded-xl hover:bg-white/10 cursor-pointer transition space-y-1.5">
                                    <p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(acc.email)}</p>
                                    <div class="flex items-center space-x-3">
                                        <img src="${escapeAttr(safeUrl(acc.avatar, 'https://ui-avatars.com/api/?name=User&background=272727&color=ffffff'))}" class="w-8 h-8 rounded-full object-cover shrink-0">
                                        <div class="min-w-0">
                                            <p class="text-white text-xs font-bold truncate">${sanitizeHTML(acc.name)}</p>
                                            <p class="text-[10px] text-gray-400">Tap to switch Google account</p>
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}

                    <div class="p-2 space-y-0.5 text-xs">
                        <a href="https://myaccount.google.com" target="_blank" rel="noopener noreferrer" class="flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-gray-100 transition">
                            <i class="fa-brands fa-google text-gray-300 w-4 text-center"></i>
                            <span>Manage your Google Account</span>
                        </a>
                        <button type="button" onclick="toggleIncognitoViewerMode()" class="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-gray-100 text-left cursor-pointer transition">
                            <i class="fa-solid fa-user-secret text-gray-300 w-4 text-center"></i>
                            <span>${isIncognitoMode ? 'Turn off Incognito' : 'Turn on Incognito'}</span>
                        </button>
                        <button type="button" onclick="addNewGoogleAccount()" class="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-white/10 text-gray-100 text-left cursor-pointer transition">
                            <i class="fa-solid fa-user-plus text-gray-300 w-4 text-center"></i>
                            <span>Add / Switch Google account</span>
                        </button>
                        <button type="button" onclick="logoutCurrentAccount()" class="w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl hover:bg-red-500/15 text-red-400 text-left cursor-pointer transition">
                            <i class="fa-solid fa-right-from-bracket w-4 text-center"></i>
                            <span>Sign Out</span>
                        </button>
                    </div>
                </div>
            `;
        }
    } else {
        if (sidebarAvatar) sidebarAvatar.src = 'https://ui-avatars.com/api/?name=Guest&background=181818&color=00f2fe';
        if (sidebarName) sidebarName.innerText = 'Guest User';
        if (sidebarEmail) sidebarEmail.innerText = 'Watch freely • 1-Tap Google Sign-In';

        if (authContainer) {
            authContainer.innerHTML = `
                <button id="googleLoginBtn" type="button" class="flex items-center space-x-2 bg-white hover:bg-gray-100 text-dark-950 px-3.5 py-1.5 rounded-full font-bold shadow-lg transition cursor-pointer">
                    <i class="fa-brands fa-google text-red-500"></i> <span class="text-xs">Sign in</span>
                </button>
            `;
        }
        _zynqraSyncAuthGateButtons(null, '', '');
    }
    removeRedLiveButtonFromHeader();
}

window.selectUserBrandChannel = function (channelId) {
    if (!currentUser) return;
    const cleanEmail = String(currentUser.email).toLowerCase().trim();
    isIncognitoMode = false;
    localStorage.setItem('zynqra_incognito_mode', 'false');
    localStorage.setItem(`zynqra_active_channel_${cleanEmail}`, channelId);
    updateAccountSwitcherUI();
    loadUserProfile();
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown) dropdown.classList.add('hidden');
    showToast(`Switched to channel: ${activeChannelContext?.name || currentUser.name}`);
};

window.toggleIncognitoViewerMode = function () {
    isIncognitoMode = !isIncognitoMode;
    localStorage.setItem('zynqra_incognito_mode', String(isIncognitoMode));
    updateAccountSwitcherUI();
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown) dropdown.classList.add('hidden');
    showToast(isIncognitoMode ? 'Incognito mode turned on (Watch history paused).' : 'Incognito mode turned off.');
};

window.openCreateBrandChannelModal = async function () {
    const activeAuthUser = firebase.auth().currentUser || currentUser;
    if (!activeAuthUser) {
        showToast('Please sign in with Google first!', 'error');
        return;
    }
    const channelName = prompt('Enter new Zynqra Channel name:');
    if (!channelName || !channelName.trim()) return;
    const cleanName = sanitizeHTML(channelName.trim());
    if (typeof containsNSFWText === 'function' && containsNSFWText(cleanName)) {
        showToast('Restricted channel name blocked.', 'error');
        return;
    }

    const cleanEmail = String(activeAuthUser.email).toLowerCase().trim();
    const handleSlug = '@' + cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-') + Math.floor(10 + Math.random() * 89);
    const newChannel = {
        id: 'ch_' + Date.now(),
        name: cleanName,
        handle: handleSlug,
        avatar: safeUrl(currentUser?.avatar || activeAuthUser.photoURL, `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=0f172a&color=00f2fe`),
        subscribersCount: 0,
        createdAt: new Date().toISOString()
    };

    const existingChannels = Array.isArray(currentUser?.channels) && currentUser.channels.length > 0
        ? [...currentUser.channels]
        : [{
            id: 'primary',
            name: currentUser?.name || activeAuthUser.displayName || 'Creator',
            handle: `@${cleanEmail.split('@')[0]}`,
            avatar: safeUrl(currentUser?.avatar || activeAuthUser.photoURL, 'https://picsum.photos/seed/user/100/100'),
            subscribersCount: Number(currentUser?.followersCount || 0)
        }];

    existingChannels.push(newChannel);
    await db.collection("users").doc(cleanEmail).set({ channels: existingChannels }, { merge: true });
    if (currentUser) {
        currentUser.channels = existingChannels;
        window.currentUser = currentUser;
    }
    localStorage.setItem(`zynqra_active_channel_${cleanEmail}`, newChannel.id);
    updateAccountSwitcherUI();
    loadUserProfile();
    showToast(`Channel "${cleanName}" created & activated!`);
};

window.toggleAccountSwitcherDropdown = function (e) {
    if (e) e.stopPropagation();
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
};

window.addEventListener('click', () => {
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown && !dropdown.classList.contains('hidden')) {
        dropdown.classList.add('hidden');
    }
});

async function signInWithGoogleAuthentic(customParams = null) {
    if (!customParams && window.ZynqraAndroidAuth && window.ZynqraAndroidAuth.triggerNativeGooglePicker()) {
        return;
    }

    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');

    if (customParams && typeof customParams === 'object') {
        provider.setCustomParameters(customParams);
    }

    try {
        const result = await auth.signInWithPopup(provider);
        if (result && result.user) {
            showToast('Successfully signed in as ' + sanitizeHTML(result.user.displayName || result.user.email) + '!');
        }
        return result;
    } catch (error) {
        const code = error?.code || '';
        if (
            code === 'auth/popup-blocked' ||
            code === 'auth/cancelled-popup-request' ||
            code === 'auth/operation-not-supported-in-this-environment'
        ) {
            showToast('Opening Google Account selector...');
            await auth.signInWithRedirect(provider);
        } else if (code !== 'auth/popup-closed-by-user') {
            showToast('Google Sign-In failed: ' + sanitizeHTML(error.message || 'Please try again'), 'error');
        }
    }
}

window.addNewGoogleAccount = function () {
    signInWithGoogleAuthentic({ prompt: 'select_account' });
};

window.switchAccountUser = function (email) {
    showToast(`Switching to ${email}...`);
    signInWithGoogleAuthentic({ login_hint: email });
};

window.logoutCurrentAccount = function () {
    if (window.ZynqraLiveEngine?.isBroadcasting) {
        window.ZynqraLiveEngine.stopBroadcast();
    }
    auth.signOut().then(() => {
        currentUser = null;
        window.currentUser = null;
        activeChannelContext = null;
        showToast('Signed out successfully!');
        window.location.reload();
    });
};

function setupFirebaseAuthState() {
    auth.getRedirectResult().then((result) => {
        if (result && result.user) {
            showToast('Successfully signed in as ' + sanitizeHTML(result.user.displayName || result.user.email) + '!');
        }
    }).catch((err) => {
        if (err && err.code && err.code !== 'auth/null-user') {
            showToast('Google Login notice: ' + sanitizeHTML(err.message), 'error');
        }
    });

    auth.onAuthStateChanged(async (user) => {
        if (unsubscribeUserBanListener) {
            unsubscribeUserBanListener();
            unsubscribeUserBanListener = null;
        }

        if (user && user.email) {
            const cleanEmail = String(user.email).toLowerCase().trim();
            const userRef = db.collection("users").doc(cleanEmail);
            const doc = await userRef.get();
            const verifiedFollowers = await verifyAndSyncAuthenticFollowers(cleanEmail);

            if (doc.exists) {
                const existingData = doc.data();
                currentUser = {
                    ...existingData,
                    uid: user.uid,
                    name: existingData.name || sanitizeHTML(user.displayName || 'Zynqra Creator'),
                    email: cleanEmail,
                    avatar: safeUrl(existingData.avatar, safeUrl(user.photoURL, 'https://picsum.photos/seed/user/100/100')),
                    banner: safeUrl(existingData.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop'),
                    followersCount: verifiedFollowers,
                    subs: verifiedFollowers
                };
                if (!existingData.name || !existingData.avatar) {
                    await userRef.set({
                        name: currentUser.name,
                        avatar: currentUser.avatar,
                        banner: currentUser.banner
                    }, { merge: true }).catch(() => {});
                }
            } else {
                currentUser = {
                    uid: user.uid,
                    name: sanitizeHTML(user.displayName || 'Zynqra Creator'),
                    email: cleanEmail,
                    avatar: sanitizeHTML(safeUrl(user.photoURL, 'https://picsum.photos/seed/user/100/100')),
                    banner: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop',
                    subs: verifiedFollowers,
                    followersCount: verifiedFollowers,
                    followingCount: 0,
                    watchHours: 0,
                    totalViews: 0,
                    strikes: 0,
                    verified: false,
                    isBanned: false,
                    adminRestricted: false,
                    restrictionReason: '',
                    monetizationOverride: false,
                    bio: 'Welcome to my Zynqra channel!',
                    preferredCategories: [],
                    channels: [{
                        id: 'primary',
                        name: sanitizeHTML(user.displayName || 'Zynqra Creator'),
                        handle: `@${cleanEmail.split('@')[0]}`,
                        avatar: safeUrl(user.photoURL, 'https://picsum.photos/seed/user/100/100'),
                        subscribersCount: verifiedFollowers
                    }]
                };
                await userRef.set(currentUser, { merge: true });
            }
            window.currentUser = currentUser;

            unsubscribeUserBanListener = userRef.onSnapshot((liveSnap) => {
                if (!liveSnap.exists) return;
                const updatedAdminData = liveSnap.data();
                const wasBanned = Boolean(currentUser?.isBanned || currentUser?.adminRestricted);
                currentUser = { ...currentUser, ...updatedAdminData, uid: user.uid, email: cleanEmail };
                window.currentUser = currentUser;
                const isNowBanned = Boolean(updatedAdminData.isBanned || updatedAdminData.adminRestricted);
                if (!wasBanned && isNowBanned) {
                    showToast('⚠️ Your Zynqra account was restricted by Admin.', 'error');
                    if (window.ZynqraLiveEngine?.isBroadcasting) {
                        window.ZynqraLiveEngine.stopBroadcast();
                    }
                }
                updateAccountSwitcherUI();
                const profilePage = document.getElementById('page-profile');
                if (profilePage && !profilePage.classList.contains('hidden')) {
                    renderAdminRestrictionBanner(profilePage, currentUser);
                    if (typeof loadUserProfile === 'function') loadUserProfile();
                }
            }, () => {});

            setupOnlinePresence(user);
            initializeAppUI();
            updateAccountSwitcherUI();
            syncFirestoreMessageRequests(cleanEmail);
            loadMessengerContacts();
            loadNotificationsList();
            updateMessengerRequestBadges();
            updateHeaderFollowerRequestsBadge();
            listenForIncomingCalls();
            loadUserProfile();
            if (!document.getElementById('page-analytics')?.classList.contains('hidden')) {
                loadAnalytics();
            }
        } else {
            currentUser = null;
            window.currentUser = null;
            activeChannelContext = null;
            initializeAppUI();
            updateAccountSwitcherUI();
        }
    });
}

function setupGoogleAuth() {
    document.addEventListener('click', (e) => {
        if (e.target.closest('#googleLoginBtn') || e.target.closest('[data-google-login]')) {
            e.preventDefault();
            triggerGoogleLogin();
        }
    });

    const logoutBtn = document.getElementById('logoutSidebarBtn');
    if (logoutBtn) {
        logoutBtn.onclick = () => {
            if (window.ZynqraLiveEngine?.isBroadcasting) {
                window.ZynqraLiveEngine.stopBroadcast();
            }
            auth.signOut().then(() => {
                currentUser = null;
                window.currentUser = null;
                showToast('Logged out successfully!');
                window.location.reload();
            });
        };
    }
}

function initializeAppUI() {
    upgradeZynqraHeaderBranding();
    removeRedLiveButtonFromHeader();
    updateAccountSwitcherUI();
}

function triggerGoogleLogin() {
    signInWithGoogleAuthentic(null);
}
