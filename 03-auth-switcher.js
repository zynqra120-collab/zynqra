// =========================================================================
// 03-auth-switcher.js - Google One-Tap, Android Bridge, Account Switcher & Auth
// =========================================================================
function _zynqraGetAuth() {
    if (typeof auth !== 'undefined' && auth) return auth;
    if (window.auth) return window.auth;
    if (typeof firebase !== 'undefined' && typeof firebase.auth === 'function') return firebase.auth();
    return null;
}

function _zynqraGetDb() {
    if (typeof db !== 'undefined' && db) return db;
    if (window.db) return window.db;
    if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') return firebase.firestore();
    return null;
}

function _zynqraSanitizeProfilePayload(rawObj) {
    const blocked = new Set([
        'isBanned',
        'adminRestricted',
        'verified',
        'strikes',
        'monetizationOverride',
        'role',
        'isAdmin'
    ]);
    const clean = {};
    Object.keys(rawObj || {}).forEach((k) => {
        if (!blocked.has(k)) clean[k] = rawObj[k];
    });
    return clean;
}

function _zynqraSyncCurrentUserRef(userObj) {
    currentUser = userObj;
    window.currentUser = userObj;
}

function _zynqraVerifySessionIntegrity(firebaseUser) {
    if (!firebaseUser || !firebaseUser.email) return false;
    return typeof firebaseUser.getIdToken === 'function';
}

function _zynqraGetActiveAvatarAndName() {
    const authInst = _zynqraGetAuth();
    const liveAuthUser = authInst?.currentUser || null;
    if (!liveAuthUser) return null;

    const cleanEmail = String(liveAuthUser.email || currentUser?.email || '').toLowerCase().trim();
    if (!cleanEmail) return null;

    let savedAccounts = [];
    try {
        savedAccounts = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
    } catch (e) {
        savedAccounts = [];
    }
    const cachedAcc = Array.isArray(savedAccounts)
        ? savedAccounts.find(acc => acc && String(acc.email || '').toLowerCase().trim() === cleanEmail)
        : null;

    const fallbackName = sanitizeHTML(
        currentUser?.name ||
        liveAuthUser.displayName ||
        cachedAcc?.name ||
        cleanEmail.split('@')[0] ||
        'Creator'
    );

    const savedAvatar = localStorage.getItem(`zynqra_avatar_${cleanEmail}`);
    const fallbackAvatar = safeUrl(
        currentUser?.avatar || savedAvatar || liveAuthUser.photoURL || cachedAcc?.avatar,
        `https://ui-avatars.com/api/?name=${encodeURIComponent(fallbackName)}&background=0f172a&color=00f2fe`
    );

    const activeUser = currentUser || {
        name: fallbackName,
        email: cleanEmail,
        avatar: fallbackAvatar,
        followersCount: 0,
        subs: 0,
        channels: []
    };

    const userChannels = Array.isArray(activeUser.channels) && activeUser.channels.length > 0
        ? activeUser.channels
        : [{
            id: 'primary',
            name: activeUser.name || fallbackName,
            handle: `@${cleanEmail.split('@')[0]}`,
            avatar: safeUrl(activeUser.avatar, fallbackAvatar),
            subscribersCount: Number(activeUser.followersCount || activeUser.subs || 0)
        }];

    const savedChannelId = localStorage.getItem(`zynqra_active_channel_${cleanEmail}`) || 'primary';
    activeChannelContext = userChannels.find(c => c.id === savedChannelId) || userChannels[0];

    const name = isIncognitoMode ? 'Incognito Viewer' : (activeChannelContext?.name || activeUser.name || fallbackName);
    const avatar = isIncognitoMode
        ? 'https://ui-avatars.com/api/?name=Incognito&background=272727&color=ffffff'
        : safeUrl(activeChannelContext?.avatar || activeUser.avatar, fallbackAvatar);

    return { cleanEmail, userChannels, name, avatar, activeUser };
}

function _zynqraForceSyncSidebarAndHeader(activeDisplayName, activeDisplayAvatar, cleanEmail) {
    const safeAv = safeUrl(
        activeDisplayAvatar,
        `https://ui-avatars.com/api/?name=${encodeURIComponent(activeDisplayName || 'Creator')}&background=0f172a&color=00f2fe`
    );

    const sidebarAvatar = document.getElementById('sidebarAccountAvatar');
    const sidebarName = document.getElementById('sidebarAccountName');
    const sidebarEmail = document.getElementById('sidebarAccountEmail');

    if (sidebarAvatar) {
        if (sidebarAvatar.tagName === 'IMG') {
            sidebarAvatar.src = safeAv;
        } else {
            const img = document.createElement('img');
            img.id = 'sidebarAccountAvatar';
            img.src = safeAv;
            img.alt = 'Profile';
            img.className = sidebarAvatar.className || 'w-10 h-10 rounded-full object-cover border border-emerald-400';
            sidebarAvatar.replaceWith(img);
        }
    }
    if (sidebarName) sidebarName.innerText = activeDisplayName;
    if (sidebarEmail) sidebarEmail.innerText = isIncognitoMode ? 'Incognito mode active' : cleanEmail;

    const authContainer = document.getElementById('authContainer');
    const shortName = sanitizeHTML(String(activeDisplayName || 'Creator').split(' ')[0]);

    if (authContainer) {
        authContainer.querySelectorAll('#googleLoginBtn, [data-google-login]').forEach((el) => el.remove());
        authContainer.innerHTML = `
            <div class="flex items-center space-x-2 relative">
                <div id="userProfileHeader" class="flex items-center space-x-2 cursor-pointer bg-[#141b24] hover:bg-[#1d2734] border ${isIncognitoMode ? 'border-amber-400' : 'border-emerald-400/80'} px-2.5 py-1 rounded-full shadow-lg transition" onclick="toggleAccountSwitcherDropdown(event)">
                    <div class="relative shrink-0">
                        <img src="${escapeAttr(safeAv)}" alt="Profile" class="w-7 h-7 rounded-full object-cover border border-emerald-400">
                        <span class="w-2.5 h-2.5 rounded-full ${isIncognitoMode ? 'bg-amber-400' : 'bg-emerald-400'} border border-[#141b24] absolute -bottom-0.5 -right-0.5"></span>
                    </div>
                    <span class="text-xs font-bold ${isIncognitoMode ? 'text-amber-300' : 'text-white'} hidden sm:inline max-w-[95px] truncate">${shortName}</span>
                    <i class="fa-solid fa-chevron-down text-[10px] text-gray-300"></i>
                </div>
            </div>
        `;
    }
}

window.syncProfileAvatarEverywhere = function (newAvatarUrl, newName = null) {
    const authInst = _zynqraGetAuth();
    const liveAuthUser = authInst?.currentUser;
    if (!liveAuthUser) return;

    const cleanEmail = String(liveAuthUser.email || currentUser?.email || '').toLowerCase().trim();
    if (!cleanEmail) return;

    const safeAv = safeUrl(newAvatarUrl, currentUser?.avatar || liveAuthUser.photoURL);
    const baseUser = currentUser || {
        name: sanitizeHTML(newName || liveAuthUser.displayName || cleanEmail.split('@')[0]),
        email: cleanEmail,
        avatar: safeAv,
        channels: []
    };

    baseUser.avatar = safeAv;
    if (newName && String(newName).trim()) {
        baseUser.name = sanitizeHTML(String(newName).trim());
    }
    if (Array.isArray(baseUser.channels) && baseUser.channels.length > 0) {
        const activeId = activeChannelContext?.id || 'primary';
        baseUser.channels = baseUser.channels.map(ch =>
            ch.id === activeId
                ? { ...ch, avatar: safeAv, ...(newName ? { name: sanitizeHTML(String(newName).trim()) } : {}) }
                : ch
        );
    }
    _zynqraSyncCurrentUserRef(baseUser);
    localStorage.setItem(`zynqra_avatar_${cleanEmail}`, safeAv);
    if (baseUser.name) {
        localStorage.setItem(`zynqra_name_${cleanEmail}`, baseUser.name);
    }

    try {
        const savedAccounts = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
        const updated = savedAccounts.map(acc =>
            acc && String(acc.email || '').toLowerCase().trim() === cleanEmail
                ? { ...acc, avatar: safeAv, ...(baseUser.name ? { name: baseUser.name } : {}) }
                : acc
        );
        localStorage.setItem('zynqra_saved_accounts', JSON.stringify(updated.slice(0, 8)));
    } catch (e) {}

    updateAccountSwitcherUI();
};

function _zynqraEnsureAuthModal() {
    let modal = document.getElementById('zynqraAuthModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'zynqraAuthModal';
    modal.className = 'fixed inset-0 z-[9999] hidden items-center justify-center bg-black/80 backdrop-blur-sm p-4';
    modal.style.display = 'none';
    modal.onclick = (e) => {
        if (e.target === modal) window.closeZynqraAuthModal();
    };

    modal.innerHTML = `
        <div class="w-full max-w-sm bg-[#0b1220] border border-white/15 rounded-3xl p-6 shadow-2xl space-y-5 relative text-white" onclick="event.stopPropagation()">
            <button id="zynqraAuthCloseBtn" type="button" aria-label="Close" class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-gray-200 flex items-center justify-center absolute top-4 right-4 cursor-pointer">
                <i class="fa-solid fa-xmark"></i>
            </button>

            <div class="text-center space-y-1 pt-1">
                <h3 class="text-2xl font-black tracking-[0.2em] text-cyan-300">ZYNQRA</h3>
                <p id="zynqraAuthSubtitle" class="text-xs text-gray-300">Sign in to your Zynqra account</p>
            </div>

            <button id="zynqraGoogleBtn" type="button" onclick="window.zynqraAuthModalGoogle()" class="w-full py-3 px-4 rounded-2xl bg-white hover:bg-gray-100 text-gray-950 font-extrabold text-sm flex items-center justify-center gap-2.5 shadow-lg cursor-pointer transition">
                <i class="fa-brands fa-google text-red-500 text-base"></i>
                <span>Continue with Google</span>
            </button>

            <div class="flex items-center gap-3 text-[11px] text-gray-400 uppercase tracking-wider">
                <span class="h-px bg-white/10 flex-1"></span>
                <span>OR WITH EMAIL</span>
                <span class="h-px bg-white/10 flex-1"></span>
            </div>

            <div class="grid grid-cols-2 gap-2 bg-black/50 p-1 rounded-2xl border border-white/10">
                <button id="zynqraAuthTabLogin" type="button" onclick="window.setZynqraAuthMode('login')" class="py-2 rounded-xl text-xs font-extrabold bg-cyan-400 text-gray-950 cursor-pointer">
                    Login
                </button>
                <button id="zynqraAuthTabSignup" type="button" onclick="window.setZynqraAuthMode('signup')" class="py-2 rounded-xl text-xs font-extrabold bg-transparent text-gray-300 cursor-pointer">
                    Create Account
                </button>
            </div>

            <form id="zynqraEmailAuthForm" onsubmit="window.submitZynqraEmailAuth(event)" class="space-y-3">
                <input id="zynqraAuthNameInput" type="text" maxlength="80" placeholder="Full Name" class="hidden w-full bg-[#111827] border border-white/15 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" />
                <input id="zynqraAuthEmailInput" type="email" required autocomplete="email" placeholder="Email Address" class="w-full bg-[#111827] border border-white/15 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" />
                <input id="zynqraAuthPasswordInput" type="password" required minlength="8" autocomplete="current-password" placeholder="Password (min 8 characters)" class="w-full bg-[#111827] border border-white/15 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-400" />

                <div class="flex justify-end">
                    <button type="button" onclick="window.zynqraResetPassword()" class="text-xs text-cyan-400 hover:underline cursor-pointer">
                        Forgot password?
                    </button>
                </div>

                <button id="zynqraAuthSubmitBtn" type="submit" class="w-full py-3 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-gray-950 font-black text-sm shadow-lg cursor-pointer transition">
                    Login Now
                </button>
            </form>
        </div>
    `;

    document.body.appendChild(modal);

    const closeBtn = modal.querySelector('#zynqraAuthCloseBtn');
    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.closeZynqraAuthModal();
        });
    }

    const googleBtn = modal.querySelector('#zynqraGoogleBtn');
    if (googleBtn) {
        googleBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.zynqraAuthModalGoogle();
        });
    }

    const loginTab = modal.querySelector('#zynqraAuthTabLogin');
    const signupTab = modal.querySelector('#zynqraAuthTabSignup');
    if (loginTab) loginTab.addEventListener('click', () => window.setZynqraAuthMode('login'));
    if (signupTab) signupTab.addEventListener('click', () => window.setZynqraAuthMode('signup'));

    return modal;
}

window._zynqraAuthMode = 'login';

window.openZynqraAuthModal = function (mode = 'login') {
    const modal = _zynqraEnsureAuthModal();
    window.setZynqraAuthMode(mode);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    modal.style.setProperty('display', 'flex', 'important');
    modal.style.pointerEvents = 'auto';
};

window.closeZynqraAuthModal = function () {
    const modal = document.getElementById('zynqraAuthModal');
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        modal.style.setProperty('display', 'none', 'important');
        modal.style.pointerEvents = 'none';
    }
};

window.setZynqraAuthMode = function (mode) {
    window._zynqraAuthMode = mode === 'signup' ? 'signup' : 'login';
    const isSignup = window._zynqraAuthMode === 'signup';

    const loginTab = document.getElementById('zynqraAuthTabLogin');
    const signupTab = document.getElementById('zynqraAuthTabSignup');
    const nameInput = document.getElementById('zynqraAuthNameInput');
    const passInput = document.getElementById('zynqraAuthPasswordInput');
    const submitBtn = document.getElementById('zynqraAuthSubmitBtn');
    const subtitle = document.getElementById('zynqraAuthSubtitle');

    if (loginTab && signupTab) {
        loginTab.className = `py-2 rounded-xl text-xs font-extrabold cursor-pointer ${!isSignup ? 'bg-cyan-400 text-gray-950' : 'bg-transparent text-gray-300'}`;
        signupTab.className = `py-2 rounded-xl text-xs font-extrabold cursor-pointer ${isSignup ? 'bg-cyan-400 text-gray-950' : 'bg-transparent text-gray-300'}`;
    }
    if (nameInput) {
        nameInput.classList.toggle('hidden', !isSignup);
        nameInput.required = isSignup;
        if (!isSignup) nameInput.value = '';
    }
    if (passInput) passInput.setAttribute('autocomplete', isSignup ? 'new-password' : 'current-password');
    if (submitBtn) submitBtn.textContent = isSignup ? 'Create Account' : 'Login Now';
    if (subtitle) subtitle.textContent = isSignup ? 'Create your global Zynqra account' : 'Sign in to your Zynqra account';
};

window.zynqraAuthModalGoogle = async function () {
    const result = await signInWithGoogleAuthentic({ prompt: 'select_account' });
    if (result && result.user) {
        window.closeZynqraAuthModal();
    }
};

window.submitZynqraEmailAuth = async function (e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (typeof checkRateLimit === 'function' && !checkRateLimit(1200)) return;

    const authInst = _zynqraGetAuth();
    const dbInst = _zynqraGetDb();
    if (!authInst) {
        showToast('Authentication service unavailable. Please refresh.', 'error');
        return;
    }

    const email = String(document.getElementById('zynqraAuthEmailInput')?.value || '').trim().toLowerCase();
    const password = String(document.getElementById('zynqraAuthPasswordInput')?.value || '');
    const fullName = String(document.getElementById('zynqraAuthNameInput')?.value || '').trim();

    if (!email || !email.includes('@') || password.length < 8) {
        showToast('Enter a valid email and a password with at least 8 characters.', 'error');
        return;
    }

    const submitBtn = document.getElementById('zynqraAuthSubmitBtn');
    if (submitBtn) submitBtn.disabled = true;

    try {
        if (window._zynqraAuthMode === 'signup') {
            if (!fullName) {
                showToast('Please enter your Full Name.', 'error');
                return;
            }
            const cred = await authInst.createUserWithEmailAndPassword(email, password);
            const cleanName = sanitizeHTML(fullName.slice(0, 80));
            if (cred?.user) {
                await cred.user.updateProfile({ displayName: cleanName }).catch(() => {});
                await cred.user.sendEmailVerification().catch(() => {});
                const avatarDefault = `https://ui-avatars.com/api/?name=${encodeURIComponent(cleanName)}&background=0f172a&color=00f2fe`;
                _zynqraSyncCurrentUserRef({
                    name: cleanName,
                    email,
                    avatar: avatarDefault,
                    followersCount: 0,
                    subs: 0,
                    channels: [{
                        id: 'primary',
                        name: cleanName,
                        handle: `@${email.split('@')[0]}`,
                        avatar: avatarDefault,
                        subscribersCount: 0
                    }]
                });
                localStorage.setItem(`zynqra_avatar_${email}`, avatarDefault);
                _zynqraForceSyncSidebarAndHeader(cleanName, avatarDefault, email);
                if (dbInst) {
                    const payload = _zynqraSanitizeProfilePayload({
                        name: cleanName,
                        email,
                        avatar: avatarDefault,
                        bio: 'Welcome to my Zynqra channel!',
                        channels: [{
                            id: 'primary',
                            name: cleanName,
                            handle: `@${email.split('@')[0]}`,
                            avatar: avatarDefault,
                            subscribersCount: 0
                        }],
                        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                    });
                    await dbInst.collection('users').doc(email).set(payload, { merge: true }).catch(() => {});
                }
            }
            showToast('Account created! You are now signed in.');
        } else {
            await authInst.signInWithEmailAndPassword(email, password);
            showToast('Signed in successfully!');
        }
        window.closeZynqraAuthModal();
        updateAccountSwitcherUI();
    } catch (err) {
        const code = err?.code || '';
        const friendly = code === 'auth/email-already-in-use'
            ? 'This email is already registered. Switch to Login.'
            : (err?.message || 'Please try again');
        showToast('Authentication failed: ' + sanitizeHTML(friendly), 'error');
    } finally {
        if (submitBtn) submitBtn.disabled = false;
    }
};

window.zynqraResetPassword = async function () {
    const authInst = _zynqraGetAuth();
    if (!authInst) return;
    const email = String(document.getElementById('zynqraAuthEmailInput')?.value || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
        showToast('Enter your email address first.', 'error');
        return;
    }
    try {
        await authInst.sendPasswordResetEmail(email);
        showToast('Password reset link sent to your email.');
    } catch (err) {
        showToast('Reset failed: ' + sanitizeHTML(err.message || 'Please try again'), 'error');
    }
};

function _zynqraHideOrReplaceEverySignInGate(avatarUrl, displayName) {
    const safeAv = safeUrl(avatarUrl, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe');
    const shortName = sanitizeHTML(String(displayName || 'Creator').split(' ')[0]);

    document.querySelectorAll('#googleLoginBtn, [data-google-login], #authActionBtn').forEach((btn) => {
        if (btn.closest('#authContainer')) return;
        const wrap = document.createElement('button');
        wrap.type = 'button';
        wrap.onclick = (e) => toggleAccountSwitcherDropdown(e);
        wrap.className = 'flex items-center space-x-1.5 bg-[#141b24] hover:bg-[#1d2734] border border-emerald-400/70 px-2.5 py-1 rounded-full shadow-lg transition cursor-pointer';
        wrap.innerHTML = `
            <img src="${escapeAttr(safeAv)}" alt="Profile" class="w-6 h-6 rounded-full object-cover border border-emerald-400">
            <span class="text-xs font-bold text-white hidden sm:inline max-w-[90px] truncate">${shortName}</span>
            <i class="fa-solid fa-chevron-down text-[10px] text-gray-300"></i>
        `;
        btn.replaceWith(wrap);
    });

    document.querySelectorAll('button').forEach((btn) => {
        const t = (btn.textContent || '').trim().toLowerCase();
        if (t.includes('sign in with google') || t.includes('sign in / create account') || t.includes('লগইন করুন')) {
            const card = btn.closest('div.rounded-2xl, div.rounded-3xl, div.p-6, div.p-8, section');
            if (card && !card.id?.includes('AuthModal')) {
                card.style.display = 'none';
            }
        }
    });
}

function _zynqraStartAuthGateObserver() {
    if (window._zynqraAuthGateObserver || !document.body) return;
    const observer = new MutationObserver(() => {
        const info = _zynqraGetActiveAvatarAndName();
        if (info) {
            _zynqraHideOrReplaceEverySignInGate(info.avatar, info.name);
        }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    window._zynqraAuthGateObserver = observer;
}

function setupAndroidAndGoogleOneTapBridge() {
    const authInst = _zynqraGetAuth();
    window.ZynqraAndroidAuth = {
        signInWithIdToken: async function (idToken, accessToken = null) {
            try {
                if (!idToken) throw new Error('Missing Google ID token from Android');
                if (!authInst) throw new Error('Auth service unavailable');
                const credential = firebase.auth.GoogleAuthProvider.credential(idToken, accessToken);
                const result = await authInst.signInWithCredential(credential);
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

    if (window.google && window.google.accounts && window.google.accounts.id && !authInst?.currentUser) {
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

function updateAccountSwitcherUI() {
    upgradeZynqraHeaderBranding();
    setupAccountSwitcherUI();
    _zynqraStartAuthGateObserver();

    const switcherDropdown = document.getElementById('accountSwitcherDropdown');
    const authContainer = document.getElementById('authContainer');
    const sidebarAvatar = document.getElementById('sidebarAccountAvatar');
    const sidebarName = document.getElementById('sidebarAccountName');
    const sidebarEmail = document.getElementById('sidebarAccountEmail');

    let savedAccounts = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
    const activeInfo = _zynqraGetActiveAvatarAndName();

    if (activeInfo) {
        const { cleanEmail, userChannels, name: activeDisplayName, avatar: activeDisplayAvatar, activeUser } = activeInfo;

        savedAccounts = savedAccounts.filter(acc => acc && acc.email && acc.email !== cleanEmail);
        savedAccounts.unshift({
            name: activeUser.name || activeDisplayName,
            email: cleanEmail,
            avatar: safeUrl(activeUser.avatar, activeDisplayAvatar),
            channelsCount: userChannels.length
        });
        localStorage.setItem('zynqra_saved_accounts', JSON.stringify(savedAccounts.slice(0, 8)));

        _zynqraForceSyncSidebarAndHeader(activeDisplayName, activeDisplayAvatar, cleanEmail);
        _zynqraHideOrReplaceEverySignInGate(activeDisplayAvatar, activeDisplayName);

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
                            <p class="text-white text-xs font-bold">${sanitizeHTML(activeUser.name || activeDisplayName)}</p>
                            <p class="text-[11px] text-gray-400 truncate">${sanitizeHTML(cleanEmail)}</p>
                        </div>
                        <div class="space-y-1.5 pt-1">
                            ${userChannels.map(ch => {
                                const isSelected = !isIncognitoMode && activeChannelContext && activeChannelContext.id === ch.id;
                                const subCount = ch.id === 'primary' ? Number(activeUser.followersCount || activeUser.subs || 0) : Number(ch.subscribersCount || 0);
                                return `
                                    <div onclick="selectUserBrandChannel('${escapeAttr(ch.id)}')" class="flex items-center justify-between p-2 rounded-xl hover:bg-white/10 cursor-pointer transition ${isSelected ? 'bg-white/10' : ''}">
                                        <div class="flex items-center space-x-3 min-w-0">
                                            <img src="${escapeAttr(safeUrl(ch.avatar, activeDisplayAvatar))}" class="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0">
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
        if (sidebarAvatar && sidebarAvatar.tagName === 'IMG') {
            sidebarAvatar.src = 'https://ui-avatars.com/api/?name=Guest&background=181818&color=00f2fe';
        }
        if (sidebarName) sidebarName.innerText = 'Guest User';
        if (sidebarEmail) sidebarEmail.innerText = 'Watch freely • Google Sign-In';

        if (authContainer) {
            authContainer.innerHTML = `
                <button id="googleLoginBtn" type="button" onclick="window.openZynqraAuthModal('login')" class="flex items-center space-x-2 bg-white hover:bg-gray-100 text-dark-950 px-3.5 py-1.5 rounded-full font-bold shadow-lg transition cursor-pointer">
                    <i class="fa-brands fa-google text-red-500"></i> <span class="text-xs">Sign in</span>
                </button>
            `;
        }
    }
    removeRedLiveButtonFromHeader();
}

window.addEventListener('storage', (e) => {
    if (!e.key) return;
    if (e.key.startsWith('zynqra_avatar_') || e.key.startsWith('zynqra_name_') || e.key.startsWith('zynqra_active_channel_')) {
        updateAccountSwitcherUI();
    }
});

window.selectUserBrandChannel = function (channelId) {
    const authInst = _zynqraGetAuth();
    if (!currentUser || !authInst?.currentUser) return;
    const cleanEmail = String(authInst.currentUser.email || currentUser.email).toLowerCase().trim();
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
    const authInst = _zynqraGetAuth();
    const dbInst = _zynqraGetDb();
    const activeAuthUser = authInst?.currentUser;
    if (!activeAuthUser || !currentUser) {
        window.openZynqraAuthModal('signup');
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
    if (dbInst) {
        await dbInst.collection("users").doc(cleanEmail).set({ channels: existingChannels }, { merge: true });
    }
    currentUser.channels = existingChannels;
    _zynqraSyncCurrentUserRef(currentUser);
    localStorage.setItem(`zynqra_active_channel_${cleanEmail}`, newChannel.id);
    updateAccountSwitcherUI();
    loadUserProfile();
    showToast(`Channel "${cleanName}" created & activated!`);
};

window.toggleAccountSwitcherDropdown = function (e) {
    if (e) e.stopPropagation();
    const authInst = _zynqraGetAuth();
    if (!authInst?.currentUser) {
        window.openZynqraAuthModal('login');
        return;
    }
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown) dropdown.classList.toggle('hidden');
};

window.addEventListener('click', () => {
    const dropdown = document.getElementById('accountSwitcherDropdown');
    if (dropdown && !dropdown.classList.contains('hidden')) {
        dropdown.classList.add('hidden');
    }
});

window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') window.closeZynqraAuthModal();
});

async function signInWithGoogleAuthentic(customParams = null) {
    if (typeof checkRateLimit === 'function' && !checkRateLimit(1000)) return;
    if (!customParams && window.ZynqraAndroidAuth && window.ZynqraAndroidAuth.triggerNativeGooglePicker()) {
        return;
    }

    const authInst = _zynqraGetAuth();
    if (!authInst) {
        showToast('Google Sign-In unavailable. Please refresh.', 'error');
        return;
    }

    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');

    const params = { prompt: 'select_account', ...(customParams && typeof customParams === 'object' ? customParams : {}) };
    provider.setCustomParameters(params);

    try {
        const result = await authInst.signInWithPopup(provider);
        if (result && result.user) {
            showToast('Successfully signed in as ' + sanitizeHTML(result.user.displayName || result.user.email) + '!');
        }
        return result;
    } catch (error) {
        const code = error?.code || '';
        if (
            code === 'auth/popup-blocked' ||
            code === 'auth/cancelled-popup-request' ||
            code === 'auth/operation-not-supported-in-this-environment' ||
            code === 'auth/web-storage-unsupported' ||
            code === 'auth/network-request-failed'
        ) {
            showToast('Opening Google Account selector...');
            await authInst.signInWithRedirect(provider);
        } else if (code !== 'auth/popup-closed-by-user') {
            showToast('Google Sign-In failed: ' + sanitizeHTML(error.message || 'Please try again'), 'error');
        }
    }
}

window.addNewGoogleAccount = function () {
    signInWithGoogleAuthentic({ prompt: 'select_account' });
};

window.switchAccountUser = function (email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) return;
    showToast(`Switching to ${cleanEmail}...`);
    signInWithGoogleAuthentic({ login_hint: cleanEmail, prompt: 'select_account' });
};

window.logoutCurrentAccount = function () {
    const authInst = _zynqraGetAuth();
    if (window.ZynqraLiveEngine?.isBroadcasting) {
        window.ZynqraLiveEngine.stopBroadcast();
    }
    if (!authInst) return;
    authInst.signOut().then(() => {
        _zynqraSyncCurrentUserRef(null);
        activeChannelContext = null;
        showToast('Signed out successfully!');
        window.location.reload();
    });
};

function setupFirebaseAuthState() {
    const authInst = _zynqraGetAuth();
    const dbInst = _zynqraGetDb();
    if (!authInst) return;

    authInst.getRedirectResult().then((result) => {
        if (result && result.user) {
            showToast('Successfully signed in as ' + sanitizeHTML(result.user.displayName || result.user.email) + '!');
        }
    }).catch((err) => {
        if (err && err.code && err.code !== 'auth/null-user') {
            showToast('Google Login notice: ' + sanitizeHTML(err.message), 'error');
        }
    });

    authInst.onAuthStateChanged(async (user) => {
        if (unsubscribeUserBanListener) {
            unsubscribeUserBanListener();
            unsubscribeUserBanListener = null;
        }

        if (user && _zynqraVerifySessionIntegrity(user)) {
            const cleanEmail = String(user.email).toLowerCase().trim();
            const instantName = sanitizeHTML(user.displayName || localStorage.getItem(`zynqra_name_${cleanEmail}`) || cleanEmail.split('@')[0]);
            const instantAvatar = safeUrl(
                localStorage.getItem(`zynqra_avatar_${cleanEmail}`) || user.photoURL,
                `https://ui-avatars.com/api/?name=${encodeURIComponent(instantName)}&background=0f172a&color=00f2fe`
            );
            _zynqraForceSyncSidebarAndHeader(instantName, instantAvatar, cleanEmail);

            const userRef = dbInst ? dbInst.collection("users").doc(cleanEmail) : null;
            const doc = userRef ? await userRef.get() : { exists: false };
            const verifiedFollowers = typeof verifyAndSyncAuthenticFollowers === 'function'
                ? await verifyAndSyncAuthenticFollowers(cleanEmail)
                : 0;

            if (doc.exists) {
                const existingData = doc.data() || {};
                const syncedUser = {
                    ...existingData,
                    name: existingData.name || sanitizeHTML(user.displayName || 'Zynqra Creator'),
                    email: cleanEmail,
                    avatar: safeUrl(existingData.avatar, safeUrl(user.photoURL, 'https://picsum.photos/seed/user/100/100')),
                    banner: safeUrl(existingData.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop'),
                    followersCount: verifiedFollowers,
                    subs: verifiedFollowers
                };
                _zynqraSyncCurrentUserRef(syncedUser);
                localStorage.setItem(`zynqra_avatar_${cleanEmail}`, syncedUser.avatar);
                localStorage.setItem(`zynqra_name_${cleanEmail}`, syncedUser.name);
                if (userRef && (!existingData.name || !existingData.avatar)) {
                    await userRef.set({
                        name: currentUser.name,
                        avatar: currentUser.avatar,
                        banner: currentUser.banner
                    }, { merge: true }).catch(() => {});
                }
            } else {
                const newUser = {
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
                _zynqraSyncCurrentUserRef(newUser);
                localStorage.setItem(`zynqra_avatar_${cleanEmail}`, newUser.avatar);
                localStorage.setItem(`zynqra_name_${cleanEmail}`, newUser.name);
                if (userRef) {
                    await userRef.set(_zynqraSanitizeProfilePayload(newUser), { merge: true }).catch(() => {});
                }
            }

            if (userRef) {
                unsubscribeUserBanListener = userRef.onSnapshot((liveSnap) => {
                    if (!liveSnap.exists) return;
                    const updatedAdminData = liveSnap.data() || {};
                    const wasBanned = Boolean(currentUser?.isBanned || currentUser?.adminRestricted);
                    _zynqraSyncCurrentUserRef({ ...currentUser, ...updatedAdminData });
                    const isNowBanned = Boolean(updatedAdminData.isBanned || updatedAdminData.adminRestricted);
                    if (!wasBanned && isNowBanned) {
                        showToast('Your Zynqra account was restricted by Admin.', 'error');
                        if (window.ZynqraLiveEngine?.isBroadcasting) {
                            window.ZynqraLiveEngine.stopBroadcast();
                        }
                    }
                    updateAccountSwitcherUI();
                    const profilePage = document.getElementById('page-profile');
                    if (profilePage && !profilePage.classList.contains('hidden')) {
                        renderAdminRestrictionBanner(profilePage, currentUser);
                    }
                }, () => {});
            }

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
            _zynqraSyncCurrentUserRef(null);
            activeChannelContext = null;
            initializeAppUI();
            updateAccountSwitcherUI();
        }
    });
}

function setupGoogleAuth() {
    const authInst = _zynqraGetAuth();
    document.addEventListener('click', (e) => {
        if (e.target.closest('#googleLoginBtn') || e.target.closest('[data-google-login]')) {
            e.preventDefault();
            triggerGoogleLogin();
        }
    });

    const logoutBtn = document.getElementById('logoutSidebarBtn');
    if (logoutBtn && authInst) {
        logoutBtn.onclick = () => {
            if (window.ZynqraLiveEngine?.isBroadcasting) {
                window.ZynqraLiveEngine.stopBroadcast();
            }
            authInst.signOut().then(() => {
                _zynqraSyncCurrentUserRef(null);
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
    window.openZynqraAuthModal('login');
}
