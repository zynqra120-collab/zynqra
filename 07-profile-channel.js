// =========================================================================
// 07-profile-channel.js - Channel View, Own/External Profile, Follow, Video Edit & Private Courses
// =========================================================================

function _zynqraNormEmail(email) {
    return String(email || '').toLowerCase().trim();
}

function _zynqraGetProfileAuth() {
    if (typeof auth !== 'undefined' && auth) return auth;
    if (window.auth) return window.auth;
    if (typeof firebase !== 'undefined' && typeof firebase.auth === 'function') return firebase.auth();
    return null;
}

function _zynqraGetProfileDb() {
    if (typeof db !== 'undefined' && db) return db;
    if (window.db) return window.db;
    if (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function') return firebase.firestore();
    return null;
}

function _zynqraResolveEffectiveProfileUser() {
    const authUser = _zynqraGetProfileAuth()?.currentUser;
    if (!authUser || !authUser.email) {
        return null;
    }

    const cleanEmail = _zynqraNormEmail(authUser.email);
    if (currentUser && _zynqraNormEmail(currentUser.email) === cleanEmail) {
        return currentUser;
    }

    let savedAcc = null;
    try {
        const list = JSON.parse(localStorage.getItem('zynqra_saved_accounts') || '[]');
        savedAcc = Array.isArray(list) ? list.find(a => _zynqraNormEmail(a?.email) === cleanEmail) : null;
    } catch (e) {}

    const name = sanitizeHTML(
        localStorage.getItem(`zynqra_name_${cleanEmail}`) ||
        authUser.displayName ||
        savedAcc?.name ||
        cleanEmail.split('@')[0]
    );
    const avatar = safeUrl(
        localStorage.getItem(`zynqra_avatar_${cleanEmail}`) || authUser.photoURL || savedAcc?.avatar,
        `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=0f172a&color=00f2fe`
    );

    const resolved = {
        name,
        email: cleanEmail,
        avatar,
        banner: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop',
        followersCount: 0,
        subs: 0,
        followingCount: 0,
        totalViews: 0,
        bio: 'Welcome to my Zynqra channel!',
        verified: false,
        channels: []
    };
    currentUser = resolved;
    window.currentUser = resolved;
    return resolved;
}

function _zynqraGenToken() {
    const arr = new Uint8Array(12);
    if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(arr);
    } else {
        for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
    }
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
}

function _zynqraIsPremiumActive(userObj) {
    if (!userObj || !userObj.isPremium) return false;
    if (!userObj.premiumExpiresAt) return true;
    const expMs = userObj.premiumExpiresAt.toDate
        ? userObj.premiumExpiresAt.toDate().getTime()
        : new Date(userObj.premiumExpiresAt).getTime();
    return Number.isFinite(expMs) && expMs > Date.now();
}

window.triggerGoogleLogin = window.triggerGoogleLogin || async function () {
    try {
        if (typeof window.openZynqraAuthModal === 'function') {
            window.openZynqraAuthModal('login');
            return;
        }
        if (typeof window.openEasyAuthModal === 'function') {
            window.openEasyAuthModal('login');
            return;
        }
        if (typeof firebase !== 'undefined' && firebase.auth) {
            const provider = new firebase.auth.GoogleAuthProvider();
            await firebase.auth().signInWithPopup(provider);
        }
    } catch (e) {
        if (typeof showToast === 'function') showToast('Sign in failed.', 'error');
    }
};

async function verifyAndSyncAuthenticFollowers(email) {
    const cleanEmail = _zynqraNormEmail(email);
    const dbInst = _zynqraGetProfileDb();
    if (!cleanEmail || !dbInst) return 0;
    try {
        const snap = await dbInst.collection('users').doc(cleanEmail).collection('followers').get();
        const count = snap.size || 0;
        await dbInst.collection('users').doc(cleanEmail).set({
            followersCount: count,
            subs: count
        }, { merge: true }).catch(() => {});
        return count;
    } catch (e) {
        return Number(currentUser?.followersCount || currentUser?.subs || 0);
    }
}

function renderAdminRestrictionBanner(container, userData) {
    if (!container) return;
    const existingBanner = container.querySelector('#adminRestrictionBanner');
    if (existingBanner) existingBanner.remove();

    if (userData && (userData.isBanned || userData.adminRestricted)) {
        const banner = document.createElement('div');
        banner.id = 'adminRestrictionBanner';
        banner.className = 'mx-4 mt-3 p-3.5 rounded-xl bg-red-600/20 border border-red-500/50 text-red-200 text-xs flex items-center space-x-2.5';
        banner.innerHTML = `
            <i class="fa-solid fa-ban text-red-400 text-base shrink-0"></i>
            <div>
                <p class="font-bold text-white">Account Restricted by Admin</p>
                <p class="mt-0.5">${sanitizeHTML(userData.restrictionReason || 'Your account has limited permissions due to a policy violation.')}</p>
            </div>
        `;
        container.prepend(banner);
    }
}

// =========================================================================
// PRIVATE COURSES (16:9 BANNER, CREATE/CUSTOMIZE, INVITE LINK & APPROVAL)
// =========================================================================
function _zynqraEnsureCourseModals() {
    if (!document.getElementById('zynqraCourseCustomizeModal')) {
        const el = document.createElement('div');
        el.id = 'zynqraCourseCustomizeModal';
        el.className = 'hidden fixed inset-0 z-[9998] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
        el.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-lg p-5 space-y-3 text-white my-auto">
                <div class="flex items-center justify-between">
                    <h3 id="courseModalHeading" class="font-bold text-base text-cyan-300">Customize Course</h3>
                    <button type="button" onclick="closeCourseCustomizeModal()" class="text-gray-400 hover:text-white text-lg cursor-pointer">&times;</button>
                </div>
                <input type="hidden" id="editCourseId">
                <div>
                    <label class="text-[11px] text-gray-400">Course Title</label>
                    <input id="editCourseTitle" type="text" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                </div>
                <div class="grid grid-cols-2 gap-2">
                    <div>
                        <label class="text-[11px] text-gray-400">Price (BDT)</label>
                        <input id="editCoursePrice" type="number" min="0" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                    <div>
                        <label class="text-[11px] text-gray-400">16:9 Banner Image URL</label>
                        <input id="editCourseBanner" type="url" placeholder="https://..." class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white">
                    </div>
                </div>
                <div>
                    <label class="text-[11px] text-gray-400">Description</label>
                    <textarea id="editCourseDesc" rows="2" class="w-full mt-1 px-3 py-2 rounded-lg bg-black/60 border border-white/15 text-xs text-white"></textarea>
                </div>
                <div class="border-t border-white/10 pt-2.5 space-y-2">
                    <p class="text-xs font-bold text-white">Lessons</p>
                    <div id="editCourseLessonsList" class="space-y-1.5 max-h-40 overflow-y-auto"></div>
                    <div class="flex gap-2">
                        <input id="newLessonTitle" type="text" placeholder="Lesson title" class="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs">
                        <input id="newLessonUrl" type="text" placeholder="Video/Resource URL or note" class="flex-1 px-2.5 py-1.5 rounded-lg bg-black/60 border border-white/15 text-xs">
                        <button type="button" onclick="addLessonToCourseDraft()" class="px-3 py-1.5 rounded-lg bg-white/15 text-xs font-bold cursor-pointer">+ Add</button>
                    </div>
                </div>
                <div id="courseEnrollRequestsBox" class="border-t border-white/10 pt-2.5 space-y-1.5"></div>
                <div class="flex items-center justify-between pt-2">
                    <button type="button" onclick="copyCourseInviteLinkFromModal()" class="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer">
                        <i class="fa-solid fa-link mr-1"></i> Copy Invite Link
                    </button>
                    <button type="button" onclick="saveCourseCustomization()" class="px-5 py-2 rounded-xl bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">
                        Save Course
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(el);
    }

    if (!document.getElementById('zynqraCourseViewerModal')) {
        const vModal = document.createElement('div');
        vModal.id = 'zynqraCourseViewerModal';
        vModal.className = 'hidden fixed inset-0 z-[9998] bg-black/85 flex items-center justify-center p-4 overflow-y-auto';
        vModal.innerHTML = `
            <div class="bg-[#121622] border border-white/15 rounded-2xl w-full max-w-lg p-5 space-y-3 text-white my-auto">
                <div class="flex items-center justify-between">
                    <h3 id="viewerCourseTitle" class="font-bold text-base text-cyan-300">Course</h3>
                    <button type="button" onclick="document.getElementById('zynqraCourseViewerModal').classList.add('hidden')" class="text-gray-400 hover:text-white text-lg cursor-pointer">&times;</button>
                </div>
                <img id="viewerCourseBanner" class="w-full aspect-video object-cover rounded-xl bg-black hidden">
                <p id="viewerCourseDesc" class="text-xs text-gray-300"></p>
                <div id="viewerCourseLessons" class="space-y-2 max-h-72 overflow-y-auto"></div>
            </div>
        `;
        document.body.appendChild(vModal);
    }
}

let _draftCourseLessons = [];
let _activeCourseInviteLink = '';

window.closeCourseCustomizeModal = function () {
    document.getElementById('zynqraCourseCustomizeModal')?.classList.add('hidden');
};

window.addLessonToCourseDraft = function () {
    const title = (document.getElementById('newLessonTitle')?.value || '').trim();
    const urlOrNote = (document.getElementById('newLessonUrl')?.value || '').trim();
    if (!title) return;
    _draftCourseLessons.push({ title, urlOrNote });
    document.getElementById('newLessonTitle').value = '';
    document.getElementById('newLessonUrl').value = '';
    renderDraftLessonsUI();
};

function renderDraftLessonsUI() {
    const box = document.getElementById('editCourseLessonsList');
    if (!box) return;
    if (_draftCourseLessons.length === 0) {
        box.innerHTML = '<p class="text-[11px] text-gray-500">No lessons added yet.</p>';
        return;
    }
    box.innerHTML = _draftCourseLessons.map((l, idx) => `
        <div class="flex items-center justify-between bg-white/5 px-2.5 py-1.5 rounded-lg text-xs">
            <span class="truncate">${idx + 1}. ${sanitizeHTML(l.title)}</span>
            <button type="button" onclick="removeLessonFromDraft(${idx})" class="text-red-400 text-[11px] ml-2 cursor-pointer">Remove</button>
        </div>
    `).join('');
}

window.removeLessonFromDraft = function (idx) {
    _draftCourseLessons.splice(idx, 1);
    renderDraftLessonsUI();
};

window.copyCourseInviteLinkFromModal = async function () {
    if (!_activeCourseInviteLink) return;
    try {
        await navigator.clipboard.writeText(_activeCourseInviteLink);
        if (typeof showToast === 'function') showToast('Private course link copied! Send it in Messenger.', 'success');
    } catch (e) {
        prompt('Copy course link:', _activeCourseInviteLink);
    }
};

window.openCreatePrivateCourseModal = function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    _zynqraEnsureCourseModals();
    document.getElementById('courseModalHeading').textContent = 'Create Private Course';
    document.getElementById('editCourseId').value = '';
    document.getElementById('editCourseTitle').value = '';
    document.getElementById('editCoursePrice').value = '0';
    document.getElementById('editCourseBanner').value = '';
    document.getElementById('editCourseDesc').value = '';
    _draftCourseLessons = [];
    _activeCourseInviteLink = '';
    renderDraftLessonsUI();
    document.getElementById('courseEnrollRequestsBox').innerHTML = '';
    document.getElementById('zynqraCourseCustomizeModal').classList.remove('hidden');
};

window.openCourseCustomizeModal = async function (courseId) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !dbInst) return;
    const myEmail = _zynqraNormEmail(activeUser.email);
    const snap = await dbInst.collection('courses').doc(courseId).get();
    if (!snap.exists) return;
    const c = snap.data();
    if (_zynqraNormEmail(c.ownerEmail) !== myEmail) {
        if (typeof showToast === 'function') showToast('Only the creator can customize this course.', 'error');
        return;
    }

    _zynqraEnsureCourseModals();
    document.getElementById('courseModalHeading').textContent = 'Customize Course';
    document.getElementById('editCourseId').value = courseId;
    document.getElementById('editCourseTitle').value = c.title || '';
    document.getElementById('editCoursePrice').value = Number(c.price || 0);
    document.getElementById('editCourseBanner').value = c.bannerUrl || '';
    document.getElementById('editCourseDesc').value = c.description || '';
    _draftCourseLessons = Array.isArray(c.lessons) ? [...c.lessons] : [];
    renderDraftLessonsUI();

    const token = c.inviteToken || '';
    _activeCourseInviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(courseId)}&token=${encodeURIComponent(token)}`;

    const reqBox = document.getElementById('courseEnrollRequestsBox');
    reqBox.innerHTML = '<p class="text-[11px] text-gray-400">Loading join requests...</p>';
    try {
        const reqSnap = await dbInst.collection('courseEnrollments').where('courseId', '==', courseId).get();
        if (reqSnap.empty) {
            reqBox.innerHTML = '<p class="text-[11px] text-gray-500">No join requests yet.</p>';
        } else {
            reqBox.innerHTML = '<p class="text-xs font-bold text-cyan-300">Join Requests</p>' + reqSnap.docs.map(d => {
                const r = d.data();
                return `
                    <div class="flex items-center justify-between bg-white/5 px-2.5 py-1.5 rounded-lg text-[11px]">
                        <span class="truncate">${sanitizeHTML(r.buyerEmail)} • <b>${sanitizeHTML(r.status)}</b></span>
                        ${r.status !== 'approved' ? `
                            <button type="button" onclick="approveCourseBuyer('${escapeAttr(d.id)}', '${escapeAttr(courseId)}')" class="px-2 py-0.5 rounded bg-emerald-400 text-black font-bold cursor-pointer">Approve</button>
                        ` : '<span class="text-emerald-400">Approved</span>'}
                    </div>
                `;
            }).join('');
        }
    } catch (e) {
        reqBox.innerHTML = '';
    }

    document.getElementById('zynqraCourseCustomizeModal').classList.remove('hidden');
};

window.saveCourseCustomization = async function () {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !dbInst) return;

    const courseId = (document.getElementById('editCourseId')?.value || '').trim();
    const title = (document.getElementById('editCourseTitle')?.value || '').trim();
    const price = Number(document.getElementById('editCoursePrice')?.value || 0);
    const bannerUrl = safeUrl((document.getElementById('editCourseBanner')?.value || '').trim(), '');
    const description = (document.getElementById('editCourseDesc')?.value || '').trim();

    if (!title) {
        if (typeof showToast === 'function') showToast('Course title required.', 'error');
        return;
    }

    const ownerEmail = _zynqraNormEmail(activeUser.email);
    if (courseId) {
        await dbInst.collection('courses').doc(courseId).set({
            title,
            price,
            bannerUrl,
            description,
            lessons: _draftCourseLessons,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Course updated!', 'success');
    } else {
        const newId = 'course_' + Date.now();
        const inviteToken = _zynqraGenToken();
        await dbInst.collection('courses').doc(newId).set({
            ownerEmail,
            title,
            price,
            bannerUrl,
            description,
            inviteToken,
            lessons: _draftCourseLessons,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        _activeCourseInviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(newId)}&token=${encodeURIComponent(inviteToken)}`;
        if (typeof showToast === 'function') showToast('Private course created!', 'success');
    }

    closeCourseCustomizeModal();
    loadUserProfile();
};

window.approveCourseBuyer = async function (enrollId, courseId) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst) return;
    const snap = await dbInst.collection('courseEnrollments').doc(enrollId).get();
    if (!snap.exists) return;
    const r = snap.data();
    await dbInst.collection('courseEnrollments').doc(enrollId).update({
        status: 'approved',
        approvedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    await dbInst.collection('notifications').add({
        toEmail: _zynqraNormEmail(r.buyerEmail),
        fromEmail: _zynqraNormEmail(currentUser?.email),
        type: 'course_approved',
        courseId,
        title: 'Course Approved!',
        message: `Your payment was approved for "${r.courseTitle || 'Course'}". You can now access it.`,
        read: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});
    if (typeof showToast === 'function') showToast('Buyer approved!', 'success');
    openCourseCustomizeModal(courseId);
};

window.requestJoinPrivateCourse = async function (courseId) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    if (!dbInst) return;
    const buyerEmail = _zynqraNormEmail(activeUser.email);
    const cSnap = await dbInst.collection('courses').doc(courseId).get();
    if (!cSnap.exists) return;
    const c = cSnap.data();
    const ownerEmail = _zynqraNormEmail(c.ownerEmail);

    if (ownerEmail === buyerEmail) {
        openCourseCustomizeModal(courseId);
        return;
    }

    const enrollId = `${courseId}_${buyerEmail}`;
    const eRef = dbInst.collection('courseEnrollments').doc(enrollId);
    const eSnap = await eRef.get();

    if (eSnap.exists && eSnap.data().status === 'approved') {
        openCourseViewerModal(c);
        return;
    }

    await eRef.set({
        courseId,
        ownerEmail,
        buyerEmail,
        courseTitle: c.title || 'Private Course',
        price: Number(c.price || 0),
        status: 'pending',
        requestedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });

    await dbInst.collection('notifications').add({
        toEmail: ownerEmail,
        fromEmail: buyerEmail,
        type: 'course_join_request',
        courseId,
        enrollId,
        title: 'Course Join Request',
        message: `${buyerEmail} requested to join "${c.title || 'Course'}". Approve after receiving payment.`,
        read: false,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
    }).catch(() => {});

    if (typeof showToast === 'function') {
        showToast('Join request sent! Creator will approve after payment.', 'success');
    }
};

function openCourseViewerModal(course) {
    _zynqraEnsureCourseModals();
    document.getElementById('viewerCourseTitle').textContent = course.title || 'Course';
    document.getElementById('viewerCourseDesc').textContent = course.description || '';
    const banner = document.getElementById('viewerCourseBanner');
    const safeB = safeUrl(course.bannerUrl, '');
    if (safeB) {
        banner.src = safeB;
        banner.classList.remove('hidden');
    } else {
        banner.classList.add('hidden');
    }
    const list = document.getElementById('viewerCourseLessons');
    const lessons = Array.isArray(course.lessons) ? course.lessons : [];
    list.innerHTML = lessons.length
        ? lessons.map((l, i) => `
            <div class="p-3 rounded-xl bg-white/5 border border-white/10">
                <p class="text-xs font-bold text-cyan-300">${i + 1}. ${sanitizeHTML(l.title || 'Lesson')}</p>
                <p class="text-xs text-gray-300 mt-1 break-all">${sanitizeHTML(l.urlOrNote || '')}</p>
            </div>
        `).join('')
        : '<p class="text-xs text-gray-400">No lessons added yet.</p>';
    document.getElementById('zynqraCourseViewerModal').classList.remove('hidden');
}

async function renderCoursesTabPanel(panel, cleanEmail, isOwnProfile) {
    const dbInst = _zynqraGetProfileDb();
    panel.innerHTML = '<p class="text-gray-400 text-xs text-center py-6">Loading courses...</p>';
    if (!dbInst) {
        panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">Courses unavailable.</p>';
        return;
    }
    try {
        const snap = await dbInst.collection('courses').where('ownerEmail', '==', cleanEmail).get();
        const createBar = isOwnProfile ? `
            <div class="flex items-center justify-between mb-3">
                <p class="text-xs font-bold text-cyan-300"><i class="fa-solid fa-graduation-cap mr-1"></i> Private Courses</p>
                <button type="button" onclick="openCreatePrivateCourseModal()" class="px-3.5 py-1.5 rounded-full bg-cyan-400 text-black font-extrabold text-xs cursor-pointer">
                    <i class="fa-solid fa-plus mr-1"></i> Create Course
                </button>
            </div>
        ` : '';

        if (snap.empty) {
            panel.innerHTML = `${createBar}<p class="text-gray-500 text-xs text-center py-8">No private courses created yet.</p>`;
            return;
        }
        const myEmail = _zynqraNormEmail(currentUser?.email || _zynqraGetProfileAuth()?.currentUser?.email);
        const cards = await Promise.all(snap.docs.map(async doc => {
            const c = doc.data();
            const cid = doc.id;
            const isOwner = myEmail && myEmail === _zynqraNormEmail(c.ownerEmail);
            let isApprovedBuyer = false;
            if (myEmail && !isOwner) {
                const eSnap = await dbInst.collection('courseEnrollments').doc(`${cid}_${myEmail}`).get().catch(() => null);
                isApprovedBuyer = Boolean(eSnap && eSnap.exists && eSnap.data().status === 'approved');
            }
            const banner = safeUrl(c.bannerUrl, 'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?q=80&w=1000&auto=format&fit=crop');
            const inviteLink = `${window.location.origin}${window.location.pathname}?course=${encodeURIComponent(cid)}&token=${encodeURIComponent(c.inviteToken || '')}`;

            return `
                <div class="bg-[#161616] border border-white/10 rounded-2xl overflow-hidden">
                    <div class="relative aspect-video bg-black">
                        <img src="${escapeAttr(banner)}" class="w-full h-full object-cover">
                        <span class="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/75 text-cyan-300 text-[10px] font-bold">
                            <i class="fa-solid fa-lock mr-1"></i> Private Course • ${Number(c.price || 0)} BDT
                        </span>
                    </div>
                    <div class="p-3.5 space-y-2">
                        <h4 class="text-white font-bold text-sm">${sanitizeHTML(c.title || 'Untitled Course')}</h4>
                        <p class="text-gray-400 text-xs line-clamp-2">${sanitizeHTML(c.description || '')}</p>
                        ${isOwner ? `
                            <div class="flex flex-wrap gap-2 pt-1">
                                <button type="button" onclick="openCourseCustomizeModal('${escapeAttr(cid)}')" class="px-3 py-1.5 rounded-lg bg-cyan-400 text-black font-bold text-[11px] cursor-pointer">
                                    <i class="fa-solid fa-sliders mr-1"></i> Customize / Requests
                                </button>
                                <button type="button" onclick="navigator.clipboard.writeText('${escapeAttr(inviteLink)}').then(()=>showToast('Invite link copied!','success'))" class="px-3 py-1.5 rounded-lg bg-white/10 text-white font-bold text-[11px] cursor-pointer">
                                    Copy Link
                                </button>
                            </div>
                        ` : isApprovedBuyer ? `
                            <button type="button" onclick='openCourseViewerModal(${JSON.stringify(c).replace(/'/g, "&#39;")})' class="px-3 py-1.5 rounded-lg bg-emerald-400 text-black font-bold text-[11px] cursor-pointer">
                                Open Course
                            </button>
                        ` : `
                            <button type="button" onclick="requestJoinPrivateCourse('${escapeAttr(cid)}')" class="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-amber-300 font-bold text-[11px] cursor-pointer">
                                <i class="fa-solid fa-lock mr-1"></i> Locked • Request Join via Link
                            </button>
                        `}
                    </div>
                </div>
            `;
        }));
        panel.innerHTML = `${createBar}<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${cards.join('')}</div>`;
    } catch (e) {
        panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">Courses unavailable.</p>';
    }
}

function renderTabbedChannelContent(containerId, targetEmail, isOwnProfile = false) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const cleanEmail = _zynqraNormEmail(targetEmail);
    const videosList = Array.isArray(globalAllVideos) ? globalAllVideos : [];
    const postsList = Array.isArray(globalAllPosts) ? globalAllPosts : [];
    const userVideos = videosList.filter(v => getVideoUploaderEmail(v) === cleanEmail);
    const longVideos = userVideos.filter(v => !v.isShort);
    const shortVideos = userVideos.filter(v => Boolean(v.isShort));
    const userPosts = postsList.filter(p => _zynqraNormEmail(p.authorEmail) === cleanEmail);

    container.innerHTML = `
        <div class="yt-channel-tabs-bar flex items-center gap-2 px-4 pt-3 pb-2 border-b border-white/10 overflow-x-auto">
            <button type="button" class="yt-channel-tab active px-3.5 py-1.5 rounded-full bg-white text-black text-xs font-bold shrink-0 cursor-pointer" data-ch-tab="videos">Videos (${longVideos.length})</button>
            <button type="button" class="yt-channel-tab px-3.5 py-1.5 rounded-full bg-white/10 text-gray-200 text-xs font-bold shrink-0 cursor-pointer" data-ch-tab="shorts">Shorts (${shortVideos.length})</button>
            <button type="button" class="yt-channel-tab px-3.5 py-1.5 rounded-full bg-white/10 text-gray-200 text-xs font-bold shrink-0 cursor-pointer" data-ch-tab="posts">Posts (${userPosts.length})</button>
            <button type="button" class="yt-channel-tab px-3.5 py-1.5 rounded-full bg-white/10 text-cyan-300 text-xs font-bold shrink-0 cursor-pointer" data-ch-tab="courses"><i class="fa-solid fa-lock mr-1 text-[11px]"></i>Courses</button>
        </div>
        <div id="${escapeAttr(containerId)}_tabPanel" class="p-4"></div>
    `;

    const renderTabPanel = (tabName) => {
        const panel = document.getElementById(`${containerId}_tabPanel`);
        if (!panel) return;

        if (tabName === 'courses') {
            renderCoursesTabPanel(panel, cleanEmail, isOwnProfile);
            return;
        }

        if (tabName === 'videos') {
            if (longVideos.length === 0) {
                panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">No videos uploaded yet.</p>';
                return;
            }
            panel.innerHTML = longVideos.map(v => {
                const vidId = getVideoUniqueId(v);
                return `
                    <div class="yt-video-row flex gap-3 p-2.5 rounded-xl hover:bg-white/5 cursor-pointer" onclick="openPinnedLongVideoPlayer('${escapeAttr(vidId)}')">
                        <img src="${escapeAttr(getVideoThumbUrl(v))}" class="w-36 sm:w-44 aspect-video rounded-lg object-cover bg-black shrink-0 border border-white/10">
                        <div class="min-w-0 flex-1">
                            <h4 class="text-white font-bold text-xs sm:text-sm line-clamp-2">${getVideoDisplayTitle(v)}</h4>
                            <p class="text-gray-400 text-[11px] mt-1">${formatNumber(v.views || 0)} views • ${formatNumber(v.likes || 0)} likes</p>
                            ${isOwnProfile ? `
                                <div class="flex items-center space-x-2 mt-2">
                                    <button type="button" onclick="event.stopPropagation(); openEditVideoModal('${escapeAttr(vidId)}')" class="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold cursor-pointer">
                                        <i class="fa-solid fa-pen mr-1"></i> Edit
                                    </button>
                                    <button type="button" onclick="event.stopPropagation(); deleteChannelVideo('${escapeAttr(vidId)}')" class="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-300 text-[10px] font-bold cursor-pointer">
                                        <i class="fa-solid fa-trash mr-1"></i> Delete
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        } else if (tabName === 'shorts') {
            if (shortVideos.length === 0) {
                panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">No shorts uploaded yet.</p>';
                return;
            }
            panel.innerHTML = `
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                    ${shortVideos.map(v => {
                        const vidId = getVideoUniqueId(v);
                        return `
                            <div onclick="openShortInFullscreenFeed('${escapeAttr(vidId)}')" class="relative aspect-[9/16] rounded-xl overflow-hidden bg-black border border-white/10 cursor-pointer group">
                                <img src="${escapeAttr(getVideoThumbUrl(v))}" class="w-full h-full object-cover group-hover:scale-105 transition">
                                <div class="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 to-transparent">
                                    <p class="text-white text-[11px] font-bold line-clamp-2">${getVideoDisplayTitle(v)}</p>
                                    <p class="text-gray-300 text-[10px]">${formatNumber(v.views || 0)} views</p>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        } else if (tabName === 'posts') {
            if (userPosts.length === 0) {
                panel.innerHTML = '<p class="text-gray-500 text-xs text-center py-8">No community posts yet.</p>';
                return;
            }
            panel.innerHTML = `<div class="space-y-3">` + userPosts.map(p => `
                <div class="bg-[#161616] border border-white/10 rounded-2xl p-4 space-y-2.5">
                    <div class="flex items-center space-x-2.5">
                        <img src="${escapeAttr(safeUrl(p.authorAvatar, 'https://picsum.photos/seed/user/60/60'))}" class="w-8 h-8 rounded-full object-cover">
                        <div>
                            <p class="text-white text-xs font-bold">${sanitizeHTML(p.authorName || 'Creator')}</p>
                            <p class="text-gray-400 text-[10px]">${sanitizeHTML(p.authorHandle || '')}</p>
                        </div>
                    </div>
                    <p class="text-gray-200 text-xs sm:text-sm whitespace-pre-wrap">${formatTextWithLinks(p.content || '')}</p>
                    ${p.imageUrl ? `<img src="${escapeAttr(safeUrl(p.imageUrl, ''))}" class="w-full max-h-96 object-cover rounded-xl border border-white/10">` : ''}
                </div>
            `).join('') + `</div>`;
        }
    };

    container.querySelectorAll('.yt-channel-tab').forEach(tabBtn => {
        tabBtn.onclick = () => {
            container.querySelectorAll('.yt-channel-tab').forEach(b => {
                b.classList.remove('active', 'bg-white', 'text-black');
                b.classList.add('bg-white/10', 'text-gray-200');
            });
            tabBtn.classList.add('active', 'bg-white', 'text-black');
            tabBtn.classList.remove('bg-white/10', 'text-gray-200');
            renderTabPanel(tabBtn.getAttribute('data-ch-tab'));
        };
    });

    renderTabPanel('videos');
}

function loadUserProfile() {
    const profilePage = document.getElementById('page-profile');
    if (!profilePage) return;

    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (!activeUser) {
        profilePage.innerHTML = `
            <div class="flex flex-col items-center justify-center py-20 px-4 text-center space-y-4">
                <i class="fa-solid fa-circle-user text-5xl text-gray-500"></i>
                <h3 class="text-white font-bold text-lg">Sign in to view your Channel</h3>
                <p class="text-gray-400 text-xs max-w-xs">Upload videos, manage your brand channels, chat in Messenger, and track monetization.</p>
                <button type="button" onclick="triggerGoogleLogin()" class="px-6 py-2.5 rounded-full bg-white text-dark-950 font-bold text-xs shadow-lg cursor-pointer">
                    <i class="fa-brands fa-google text-red-500 mr-1.5"></i> Sign in with Google
                </button>
            </div>
        `;
        return;
    }

    const cleanEmail = _zynqraNormEmail(activeUser.email);
    const displayName = activeChannelContext?.name || activeUser.name;
    const displayAvatar = safeUrl(activeChannelContext?.avatar || activeUser.avatar, 'https://picsum.photos/seed/user/120/120');
    const displayBanner = safeUrl(activeUser.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop');
    const followersCount = Number(activeUser.followersCount || activeUser.subs || 0);
    const followingCount = Number(activeUser.followingCount || 0);
    const totalViews = Number(activeUser.totalViews || 0);
    const isPrem = _zynqraIsPremiumActive(activeUser);

    profilePage.innerHTML = `
        <div class="w-full pb-24">
            <div class="relative w-full h-36 sm:h-48 bg-dark-800 overflow-hidden">
                <img src="${escapeAttr(displayBanner)}" class="w-full h-full object-cover">
            </div>
            <div class="px-4 pt-3 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 bg-[#0f0f0f]">
                <div class="flex items-center space-x-3.5">
                    <img src="${escapeAttr(displayAvatar)}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-emerald-400 -mt-8 sm:-mt-10 bg-dark-900 shadow-xl">
                    <div>
                        <h2 class="text-white font-extrabold text-lg sm:text-xl flex items-center gap-1.5">
                            <span>${sanitizeHTML(displayName)}</span>
                            ${activeUser.verified ? '<i class="fa-solid fa-circle-check text-cyan-400 text-sm"></i>' : ''}
                            ${isPrem ? '<span class="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px]">PRO</span>' : ''}
                        </h2>
                        <p class="text-gray-400 text-xs">${sanitizeHTML(activeChannelContext?.handle || '@' + cleanEmail.split('@')[0])}</p>
                        <p class="text-gray-300 text-xs mt-1 max-w-md">${sanitizeHTML(activeUser.bio || 'Welcome to my Zynqra channel!')}</p>
                        <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                            <span class="text-white font-bold">${formatNumber(followersCount)} Followers</span>
                            <span class="text-gray-300 font-bold">${formatNumber(followingCount)} Following</span>
                            <span class="text-cyan-300 font-bold">${formatNumber(totalViews)} Total Views</span>
                        </div>
                    </div>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button type="button" onclick="switchPage('upload')" class="px-4 py-2 rounded-full bg-cyan-400 text-black font-bold text-xs cursor-pointer">
                        <i class="fa-solid fa-plus mr-1"></i> Create
                    </button>
                    <button type="button" onclick="openCreatePrivateCourseModal()" class="px-4 py-2 rounded-full bg-emerald-400/20 border border-emerald-400/50 text-emerald-300 font-bold text-xs cursor-pointer">
                        <i class="fa-solid fa-graduation-cap mr-1"></i> Course
                    </button>
                    <button type="button" onclick="switchPage('analytics')" class="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer">
                        Analytics
                    </button>
                    <button type="button" onclick="switchPage('monetization')" class="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-white font-bold text-xs cursor-pointer">
                        Monetization
                    </button>
                </div>
            </div>
            <div id="ownProfileTabsContainer"></div>
        </div>
    `;

    renderAdminRestrictionBanner(profilePage, activeUser);
    renderTabbedChannelContent('ownProfileTabsContainer', cleanEmail, true);

    const dbInst = _zynqraGetProfileDb();
    if (dbInst) {
        dbInst.collection('users').doc(cleanEmail).get().then(doc => {
            if (!doc.exists) return;
            const latest = doc.data() || {};
            currentUser = { ...activeUser, ...latest, email: cleanEmail };
            window.currentUser = currentUser;
            if (typeof window.syncProfileAvatarEverywhere === 'function') {
                window.syncProfileAvatarEverywhere(currentUser.avatar, currentUser.name);
            }
        }).catch(() => {});
    }
}

async function openExternalProfileByEmail(targetEmail) {
    const cleanEmail = _zynqraNormEmail(targetEmail);
    const dbInst = _zynqraGetProfileDb();
    if (!cleanEmail) return;

    const activeUser = _zynqraResolveEffectiveProfileUser();
    if (activeUser && _zynqraNormEmail(activeUser.email) === cleanEmail) {
        switchPage('profile');
        return;
    }

    switchPage('external-profile');
    const page = document.getElementById('page-external-profile');
    if (!page) return;

    page.innerHTML = '<div class="py-16 text-center text-gray-400 text-xs">Loading channel...</div>';

    try {
        const doc = dbInst ? await dbInst.collection('users').doc(cleanEmail).get() : { exists: false };
        const userData = doc.exists ? doc.data() : { name: cleanEmail.split('@')[0], email: cleanEmail };
        const isFollowing = await checkIfFollowing(cleanEmail);
        const followersCount = Number(userData.followersCount || userData.subs || 0);
        const followingCount = Number(userData.followingCount || 0);
        const totalViews = Number(userData.totalViews || 0);

        page.innerHTML = `
            <div class="w-full pb-24">
                <div class="relative w-full h-36 sm:h-48 bg-dark-800 overflow-hidden">
                    <img src="${escapeAttr(safeUrl(userData.banner, 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop'))}" class="w-full h-full object-cover">
                    <button type="button" onclick="switchPage('home')" class="absolute top-3 left-3 bg-black/70 text-white text-xs font-bold px-3 py-1.5 rounded-full cursor-pointer">
                        <i class="fa-solid fa-arrow-left mr-1"></i> Back
                    </button>
                </div>
                <div class="px-4 pt-3 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 bg-[#0f0f0f]">
                    <div class="flex items-center space-x-3.5">
                        <img src="${escapeAttr(safeUrl(userData.avatar, 'https://ui-avatars.com/api/?name=Creator&background=181818&color=00f2fe'))}" class="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/20 -mt-8 sm:-mt-10 bg-dark-900 shadow-xl">
                        <div>
                            <h2 class="text-white font-extrabold text-lg">${sanitizeHTML(userData.name || cleanEmail.split('@')[0])}</h2>
                            <p class="text-gray-400 text-xs">@${sanitizeHTML(cleanEmail.split('@')[0])}</p>
                            <p class="text-gray-300 text-xs mt-1 max-w-md">${sanitizeHTML(userData.bio || '')}</p>
                            <div class="flex flex-wrap items-center gap-3 mt-1.5 text-[11px]">
                                <span class="text-white font-bold">${formatNumber(followersCount)} Followers</span>
                                <span class="text-gray-300 font-bold">${formatNumber(followingCount)} Following</span>
                                <span class="text-cyan-300 font-bold">${formatNumber(totalViews)} Total Views</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" id="extFollowBtn" onclick="toggleFollowUser('${escapeAttr(cleanEmail)}', this)" class="px-5 py-2 rounded-full ${isFollowing ? 'bg-white/15 text-white' : 'bg-white text-dark-950'} font-bold text-xs cursor-pointer transition">
                            ${isFollowing ? 'Following' : 'Follow'}
                        </button>
                        <button type="button" onclick="openDirectChatFromProfile('${escapeAttr(cleanEmail)}', '${escapeAttr(userData.name || '')}', '${escapeAttr(safeUrl(userData.avatar, ''))}')" class="px-4 py-2 rounded-full bg-emerald-400 text-black font-bold text-xs cursor-pointer">
                            <i class="fa-regular fa-message mr-1"></i> Message
                        </button>
                    </div>
                </div>
                <div id="externalProfileTabsContainer"></div>
            </div>
        `;
        renderTabbedChannelContent('externalProfileTabsContainer', cleanEmail, false);
    } catch (err) {
        page.innerHTML = '<div class="py-16 text-center text-red-400 text-xs">Failed to load channel.</div>';
    }
}
window.openExternalProfileByEmail = openExternalProfileByEmail;

window.sendMessageRequestFromProfile = async function (targetEmail) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        triggerGoogleLogin();
        return;
    }
    if (!dbInst) return;
    const fromEmail = _zynqraNormEmail(activeUser.email);
    const toEmail = _zynqraNormEmail(targetEmail);
    if (!toEmail || fromEmail === toEmail) return;
    try {
        await dbInst.collection('messageRequests').doc(`${fromEmail}_${toEmail}`).set({
            fromEmail,
            toEmail,
            fromName: activeUser.name || fromEmail.split('@')[0],
            status: 'pending',
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (typeof showToast === 'function') showToast('Message request sent!', 'success');
    } catch (e) {
        if (typeof showToast === 'function') showToast('Could not send request.', 'error');
    }
};

async function checkIfFollowing(targetEmail) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser || !targetEmail || !dbInst) return false;
    try {
        const doc = await dbInst.collection('users').doc(targetEmail).collection('followers').doc(_zynqraNormEmail(activeUser.email)).get();
        return doc.exists;
    } catch (e) {
        return false;
    }
}

window.toggleFollowUser = async function (targetEmail, btnEl) {
    const activeUser = _zynqraResolveEffectiveProfileUser();
    const dbInst = _zynqraGetProfileDb();
    if (!activeUser) {
        showToast('Please sign in to follow creators!', 'error');
        return;
    }
    if (!dbInst) return;
    const myEmail = _zynqraNormEmail(activeUser.email);
    const cleanTarget = _zynqraNormEmail(targetEmail);
    if (myEmail === cleanTarget) return;

    const followerRef = dbInst.collection('users').doc(cleanTarget).collection('followers').doc(myEmail);
    const targetUserRef = dbInst.collection('users').doc(cleanTarget);

    try {
        const doc = await followerRef.get();
        if (doc.exists) {
            await followerRef.delete();
            await targetUserRef.set({
                followersCount: firebase.firestore.FieldValue.increment(-1),
                subs: firebase.firestore.FieldValue.increment(-1)
            }, { merge: true });
            if (btnEl) {
                btnEl.textContent = 'Follow';
                btnEl.className = 'px-5 py-2 rounded-full bg-white text-dark-950 font-bold text-xs cursor-pointer transition';
            }
            showToast('Unfollowed channel.');
        } else {
            await followerRef.set({
                email: myEmail,
                name: activeUser.name,
                avatar: safeUrl(activeUser.avatar, ''),
                followedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            await targetUserRef.set({
                followersCount: firebase.firestore.FieldValue.increment(1),
                subs: firebase.firestore.FieldValue.increment(1)
            }, { merge: true });
            if (btnEl) {
                btnEl.textContent = 'Following';
                btnEl.className = 'px-5 py-2 rounded-full bg-white/15 text-white font-bold text-xs cursor-pointer transition';
            }
            showToast('Following channel!');
        }
    } catch (e) {
        showToast('Action failed. Please try again.', 'error');
    }
};

window.deleteChannelVideo = async function (videoId) {
    const dbInst = _zynqraGetProfileDb();
    if (!dbInst || !isSafeFirestoreId(videoId)) return;
    if (!confirm('Are you sure you want to delete this video?')) return;
    try {
        await dbInst.collection('videos').doc(videoId).delete();
        showToast('Video deleted!');
        loadUserProfile();
    } catch (e) {
        showToast('Delete failed: ' + sanitizeHTML(e.message), 'error');
    }
};

window.openEditVideoModal = function (videoId) {
    const dbInst = _zynqraGetProfileDb();
    const videosList = Array.isArray(globalAllVideos) ? globalAllVideos : [];
    const video = videosList.find(v => getVideoUniqueId(v) === String(videoId));
    if (!video || !dbInst) return;
    editingVideoId = videoId;
    const newTitle = prompt('Edit video title:', video.title || '');
    if (newTitle === null) return;
    const cleanTitle = sanitizeHTML(newTitle.trim());
    if (!cleanTitle) return;
    if (typeof containsNSFWText === 'function' && containsNSFWText(cleanTitle)) {
        showToast('Restricted words not allowed in title!', 'error');
        return;
    }
    dbInst.collection('videos').doc(videoId).update({ title: cleanTitle }).then(() => {
        showToast('Video title updated!');
        loadUserProfile();
    }).catch(() => showToast('Update failed.', 'error'));
};

function updateHeaderFollowerRequestsBadge() {}
