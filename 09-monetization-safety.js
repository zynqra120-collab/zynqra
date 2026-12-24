
/* =========================================================================
   09-monetization-safety.js
   ZYNQRA CREATOR MONETIZATION + ADMOB + SAFETY
   Platform: Android WebView
   Backend: Firebase Compat + Cloud Functions
   ========================================================================= */

(function () {
  "use strict";

  if (window.ZYNQRA_MONETIZATION_READY) return;
  window.ZYNQRA_MONETIZATION_READY = true;

  // ---------------------------------------------------------
  // CONFIGURATION
  // ---------------------------------------------------------

  const CONFIG = Object.freeze({
    RATE_PER_1000_VIEWS: 1,
    MIN_PAYOUT_BDT: 100,

    ELIGIBILITY: {
      minFollowers: 500,
      minWatchHours: 2000,
      minValidViews: 5000000
    },

    REPORT_REVIEW_THRESHOLD: 10,

    COLLECTIONS: {
      users: "users",
      videos: "videos",
      earnings: "creatorEarnings",
      payouts: "payoutRequests",
      applications: "monetizationApplications",
      ads: "adRequests",
      copyright: "copyrightReports",
      reports: "contentReports"
    },

    // Only presentation preferences belong in localStorage.
    STORAGE: {
      adsEnabled: "zynqra_ads_enabled",
      personalizedAds: "zynqra_personalized_ads"
    }
  });

  const BLOCKED_AD_CATEGORIES = [
    "adult",
    "alcohol",
    "tobacco",
    "nicotine",
    "drugs",
    "gambling",
    "weapons",
    "self_harm",
    "scam",
    "counterfeit",
    "hate",
    "dangerous_activity"
  ];

  let currentTab = "overview";
  let dashboardData = null;
  let pageBusy = false;

  // ---------------------------------------------------------
  // HELPERS
  // ---------------------------------------------------------

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }

  function safeNumber(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function money(value) {
    return "৳" + safeNumber(value).toFixed(2);
  }

  function number(value) {
    return safeNumber(value).toLocaleString("en-US");
  }

  function currentEmail() {
    return String(
      firebase.auth().currentUser?.email || ""
    ).trim().toLowerCase();
  }

  function getFunctions() {
    if (!window.firebase || !firebase.functions) {
      throw new Error("Firebase Functions is not initialized.");
    }
    return firebase.functions();
  }

  async function callFunction(name, data = {}) {
    const user = firebase.auth().currentUser;

    if (!user) throw new Error("Please sign in first.");

    const callable = getFunctions().httpsCallable(name);
    const result = await callable(data);

    return result.data || {};
  }

  function toast(message, type = "info") {
    if (typeof window.showToast === "function") {
      window.showToast(message, type);
    } else {
      alert(message);
    }
  }

  function ensurePage(id) {
    let page = document.getElementById("page-" + id);

    if (!page) {
      page = document.createElement("section");
      page.id = "page-" + id;
      page.className = "page-section hidden min-h-screen";
      (document.querySelector("main") ||
       document.getElementById("appContent") ||
       document.body).appendChild(page);
    }

    return page;
  }

  function setBusy(button, busy, label = "Please wait...") {
    if (!button) return;

    if (busy) {
      button.dataset.oldText = button.textContent;
      button.disabled = true;
      button.textContent = label;
    } else {
      button.disabled = false;
      button.textContent = button.dataset.oldText || "Submit";
    }
  }

  function safeUrl(value) {
    try {
      const url = new URL(String(value || "").trim());
      return ["https:", "http:"].includes(url.protocol)
        ? url.href
        : "";
    } catch (_) {
      return "";
    }
  }

  function signedIn() {
    if (!firebase.auth().currentUser) {
      toast("Please sign in first.", "error");
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------
  // ADMOB NATIVE BRIDGE
  // ---------------------------------------------------------

  /*
   * Android Native SDK must implement these methods.
   * JavaScript does NOT create AdMob ad units itself.
   */

  window.ZynqraAdMob = {
    isAvailable() {
      return Boolean(
        window.AndroidAdMob &&
        typeof window.AndroidAdMob.showInterstitial === "function"
      );
    },

    showInterstitial() {
      if (!this.isEnabled()) return false;

      if (!this.isAvailable()) {
        console.warn("Native AdMob bridge unavailable.");
        return false;
      }

      try {
        window.AndroidAdMob.showInterstitial();
        return true;
      } catch (error) {
        console.error("AdMob error:", error);
        return false;
      }
    },

    isEnabled() {
      return localStorage.getItem(CONFIG.STORAGE.adsEnabled) !== "false";
    },

    setEnabled(enabled) {
      localStorage.setItem(
        CONFIG.STORAGE.adsEnabled,
        enabled ? "true" : "false"
      );
    },

    setPersonalized(enabled) {
      localStorage.setItem(
        CONFIG.STORAGE.personalizedAds,
        enabled ? "true" : "false"
      );
    }
  };

  // Never ask users to click advertisements.
  // Never give cash or creator earnings for ad clicks/views.

  // ---------------------------------------------------------
  // CREATOR DASHBOARD
  // ---------------------------------------------------------

  async function getCreatorDashboard() {
    return await callFunction("getCreatorDashboard");
  }

  async function refreshDashboard() {
    if (!signedIn()) return;

    try {
      dashboardData = await getCreatorDashboard();
      renderMonetizationHub();
    } catch (error) {
      console.error(error);
      toast(error.message || "Dashboard loading failed.", "error");
    }
  }

  function renderOverview(data) {
    const d = data || {};

    const views = safeNumber(d.validViews);
    const estimated = safeNumber(d.estimatedEarningsBdt);
    const approved = safeNumber(d.approvedEarningsBdt);
    const withdrawn = safeNumber(d.withdrawnEarningsBdt);
    const pending = safeNumber(d.pendingEarningsBdt);

    return `
      <div class="grid grid-cols-2 gap-3">

        <div class="rounded-2xl bg-[#141820] border border-white/10 p-4">
          <p class="text-xs text-gray-400">Verified Video Views</p>
          <h3 class="text-2xl font-black text-cyan-400 mt-2">
            ${number(views)}
          </h3>
        </div>

        <div class="rounded-2xl bg-[#141820] border border-white/10 p-4">
          <p class="text-xs text-gray-400">Estimated Earnings</p>
          <h3 class="text-2xl font-black text-emerald-400 mt-2">
            ${money(estimated)}
          </h3>
        </div>

        <div class="rounded-2xl bg-[#141820] border border-white/10 p-4">
          <p class="text-xs text-gray-400">Approved Earnings</p>
          <h3 class="text-xl font-black text-white mt-2">
            ${money(approved)}
          </h3>
        </div>

        <div class="rounded-2xl bg-[#141820] border border-white/10 p-4">
          <p class="text-xs text-gray-400">Withdrawn Earnings</p>
          <h3 class="text-xl font-black text-white mt-2">
            ${money(withdrawn)}
          </h3>
        </div>

      </div>

      <div class="rounded-2xl bg-[#141820] border border-white/10 p-4 mt-3">
        <div class="flex justify-between gap-3">
          <span class="text-gray-300 text-sm">Pending Earnings</span>
          <b class="text-amber-300">${money(pending)}</b>
        </div>
        <p class="text-xs text-gray-500 mt-2">
          Rate: 1,000 verified video views = ৳1.
          Final earnings depend on server verification.
        </p>
      </div>
    `;
  }

  function renderEligibility(data) {
    const d = data || {};
    const e = CONFIG.ELIGIBILITY;

    const rows = [
      ["Followers", d.followers, e.minFollowers],
      ["Watch Hours", d.watchHours, e.minWatchHours],
      ["Valid Views", d.validViews, e.minValidViews]
    ];

    return `
      <div class="rounded-2xl bg-[#141820] border border-white/10 p-4 mt-3">
        <h3 class="font-bold text-white mb-4">Creator Eligibility</h3>

        ${rows.map(([label, current, target]) => {
          const value = safeNumber(current);
          const percent = Math.min(100, Math.round(value / target * 100));

          return `
            <div class="mb-4">
              <div class="flex justify-between text-xs mb-2">
                <span class="text-gray-300">${label}</span>
                <b class="text-cyan-300">
                  ${number(value)} / ${number(target)}
                </b>
              </div>

              <div class="h-2 bg-black/50 rounded-full overflow-hidden">
                <div class="h-full bg-cyan-400 rounded-full"
                  style="width:${percent}%"></div>
              </div>
            </div>
          `;
        }).join("")}

        <p class="text-xs text-gray-400">
          Status:
          <b class="${d.eligible ? "text-emerald-400" : "text-amber-300"}">
            ${d.eligible ? "Eligible" : "Requirements Pending"}
          </b>
        </p>
      </div>
    `;
  }

  function renderMonetizationHub() {
    const page = ensurePage("monetization");
    const d = dashboardData || {};

    page.innerHTML = `
      <div class="max-w-4xl mx-auto p-4 sm:p-6 space-y-4 pb-24">

        <div class="flex justify-between items-center gap-2">
          <div>
            <h2 class="text-xl font-black text-white">
              Creator Monetization
            </h2>
            <p class="text-xs text-gray-400">
              Earnings, eligibility and payout center
            </p>
          </div>

          <button data-action="refresh"
            class="rounded-xl px-3 py-2 bg-cyan-500/20 text-cyan-300 text-xs font-bold">
            Refresh
          </button>
        </div>

        <div class="grid grid-cols-3 gap-2">
          ${[
            ["overview", "Overview"],
            ["payout", "Payout"],
            ["apply", "Apply"]
          ].map(([id, label]) => `
            <button data-tab="${id}"
              class="rounded-xl p-2 text-xs font-bold border
              ${currentTab === id
                ? "bg-cyan-400 text-black border-cyan-400"
                : "bg-[#141820] text-gray-300 border-white/10"}">
              ${label}
            </button>
          `).join("")}
        </div>

        ${currentTab === "overview" ? `
          ${renderOverview(d)}
          ${renderEligibility(d)}
          <div class="rounded-2xl bg-[#141820] border border-white/10 p-4 mt-3">
            <h3 class="text-white font-bold mb-2">Earnings Formula</h3>
            <p class="text-gray-300 text-sm">
              Verified views ÷ 1,000 × ৳1
            </p>
          </div>
        ` : ""}

        ${currentTab === "payout" ? `
          <div class="rounded-2xl bg-[#141820] border border-white/10 p-4 space-y-3">
            <h3 class="text-white font-bold">Request Payout</h3>

            <input id="creatorPayoutAmount"
              type="number" min="${CONFIG.MIN_PAYOUT_BDT}"
              placeholder="Amount in BDT"
              class="w-full rounded-xl bg-black/40 border border-white/10 p-3 text-white">

            <select id="creatorPayoutChannel"
              class="w-full rounded-xl bg-black/40 border border-white/10 p-3 text-white">
              <option value="bkash">bKash</option>
              <option value="nagad">Nagad</option>
              <option value="bank">Bank Transfer</option>
            </select>

            <button data-action="payout"
              class="w-full rounded-xl bg-emerald-400 text-black p-3 font-black">
              Submit Payout Request
            </button>

            <p class="text-xs text-gray-400">
              Requests are subject to server-side eligibility,
              account verification and Admin review.
            </p>
          </div>
        ` : ""}

        ${currentTab === "apply" ? `
          <div class="rounded-2xl bg-[#141820] border border-white/10 p-4 space-y-3">
            <h3 class="text-white font-bold">Monetization Application</h3>

            <p class="text-xs text-gray-400">
              Apply after meeting the platform's eligibility requirements.
              Additional identity or payment verification must be handled
              securely by the backend and, where required, an adult account
              holder or legal guardian.
            </p>

            <label class="flex gap-2 text-xs text-gray-300">
              <input type="checkbox" id="creatorOriginality">
              I confirm that my uploaded content follows copyright rules.
            </label>

            <label class="flex gap-2 text-xs text-gray-300">
              <input type="checkbox" id="creatorPolicy">
              I agree to the platform's Creator Monetization Policy.
            </label>

            <button data-action="apply"
              class="w-full rounded-xl bg-cyan-400 text-black p-3 font-black">
              Submit Application
            </button>
          </div>
        ` : ""}

        <div class="text-center pt-2">
          <button data-action="settings"
            class="text-xs text-cyan-300 font-bold">
            Monetization & Privacy Settings →
          </button>
        </div>

      </div>
    `;
  }

  window.initializeMonetizationHub = refreshDashboard;

  // ---------------------------------------------------------
  // APPLICATION
  // ---------------------------------------------------------

  async function submitApplication(button) {
    if (!signedIn()) return;

    if (!document.getElementById("creatorOriginality")?.checked ||
        !document.getElementById("creatorPolicy")?.checked) {
      return toast("Please accept both declarations.", "error");
    }

    setBusy(button, true);

    try {
      await callFunction("submitMonetizationApplication", {
        originalityConfirmed: true,
        policyAccepted: true
      });

      toast("Application submitted for review.", "success");
      await refreshDashboard();
    } catch (error) {
      toast(error.message || "Application failed.", "error");
    } finally {
      setBusy(button, false);
    }
  }

  // ---------------------------------------------------------
  // PAYOUT REQUEST
  // ---------------------------------------------------------

  async function requestPayout(button) {
    if (!signedIn()) return;

    const amount = Number(
      document.getElementById("creatorPayoutAmount")?.value
    );

    const channel =
      document.getElementById("creatorPayoutChannel")?.value;

    if (!Number.isFinite(amount) ||
        amount < CONFIG.MIN_PAYOUT_BDT) {
      return toast("Minimum payout is ৳100.", "error");
    }

    setBusy(button, true);

    try {
      await callFunction("requestCreatorPayout", {
        amountBdt: amount,
        channel
      });

      toast("Payout request submitted.", "success");
      await refreshDashboard();
    } catch (error) {
      toast(error.message || "Payout request failed.", "error");
    } finally {
      setBusy(button, false);
    }
  }

  // ---------------------------------------------------------
  // ADVERTISER SUBMISSION
  // ---------------------------------------------------------

  function renderAdSubmission() {
    const page = ensurePage("advertiser-hub");

    page.innerHTML = `
      <div class="max-w-3xl mx-auto p-4 space-y-4">
        <h2 class="text-xl font-black text-white">Advertiser Hub</h2>

        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3">

          <input id="advertiserTitle"
            maxlength="100"
            placeholder="Campaign title"
            class="w-full p-3 rounded-xl bg-black/40 text-white">

          <input id="advertiserUrl"
            placeholder="HTTPS destination URL"
            class="w-full p-3 rounded-xl bg-black/40 text-white">

          <select id="advertiserCategory"
            class="w-full p-3 rounded-xl bg-black/40 text-white">
            <option value="education">Education</option>
            <option value="technology">Technology</option>
            <option value="books">Books</option>
            <option value="games">Games</option>
            <option value="sports">Sports</option>
            <option value="food">Food</option>
            <option value="other">Other</option>
          </select>

          <label class="flex gap-2 text-xs text-gray-300">
            <input type="checkbox" id="advertiserRights">
            I own or have permission to use this ad content.
          </label>

          <button data-action="submit-ad"
            class="w-full p-3 rounded-xl bg-cyan-400 text-black font-black">
            Submit Ad for Review
          </button>

          <p class="text-xs text-gray-400">
            All ads remain pending until reviewed and approved.
            Advertiser payments are handled separately by the backend.
          </p>
        </div>
      </div>
    `;
  }

  async function submitAdvertiserAd(button) {
    if (!signedIn()) return;

    const title = document.getElementById("advertiserTitle")?.value.trim();
    const url = safeUrl(document.getElementById("advertiserUrl")?.value);
    const category = document.getElementById("advertiserCategory")?.value;
    const rights = document.getElementById("advertiserRights")?.checked;

    if (!title || !url || !rights) {
      return toast("Complete the form and confirm content rights.", "error");
    }

    if (BLOCKED_AD_CATEGORIES.includes(category)) {
      return toast("This advertising category is not allowed.", "error");
    }

    setBusy(button, true);

    try {
      await callFunction("submitAdvertiserAd", {
        title,
        destinationUrl: url,
        category,
        rightsConfirmed: true
      });

      toast("Ad submitted for Admin review.", "success");
      renderAdSubmission();
    } catch (error) {
      toast(error.message || "Ad submission failed.", "error");
    } finally {
      setBusy(button, false);
    }
  }

  // ---------------------------------------------------------
  // COPYRIGHT REPORT
  // ---------------------------------------------------------

  function renderCopyrightHub() {
    const page = ensurePage("copyright-hub");

    page.innerHTML = `
      <div class="max-w-3xl mx-auto p-4 space-y-4">
        <h2 class="text-xl font-black text-white">Copyright & Safety</h2>

        <div class="bg-[#141820] border border-white/10 rounded-2xl p-4 space-y-3">

          <input id="copyrightVideoId"
            placeholder="Reported Video ID"
            class="w-full p-3 rounded-xl bg-black/40 text-white">

          <input id="copyrightOriginalUrl"
            placeholder="Your original work URL"
            class="w-full p-3 rounded-xl bg-black/40 text-white">

          <input id="copyrightEvidenceUrl"
            placeholder="Evidence URL"
            class="w-full p-3 rounded-xl bg-black/40 text-white">

          <textarea id="copyrightReason"
            maxlength="1000"
            placeholder="Explain why you own the content or have rights..."
            class="w-full p-3 rounded-xl bg-black/40 text-white"></textarea>

          <label class="flex gap-2 text-xs text-gray-300">
            <input type="checkbox" id="copyrightGoodFaith">
            I believe this report is accurate and made in good faith.
          </label>

          <button data-action="copyright"
            class="w-full p-3 rounded-xl bg-red-500 text-white font-black">
            Submit Copyright Report
          </button>
        </div>
      </div>
    `;
  }

  async function submitCopyrightReport(button) {
    if (!signedIn()) return;

    const videoId =
      document.getElementById("copyrightVideoId")?.value.trim();

    const originalUrl =
      safeUrl(document.getElementById("copyrightOriginalUrl")?.value);

    const evidenceUrl =
      safeUrl(document.getElementById("copyrightEvidenceUrl")?.value);

    const reason =
      document.getElementById("copyrightReason")?.value.trim();

    const goodFaith =
      document.getElementById("copyrightGoodFaith")?.checked;

    if (!videoId || !originalUrl || !evidenceUrl ||
        !reason || !goodFaith) {
      return toast("Complete all required copyright fields.", "error");
    }

    setBusy(button, true);

    try {
      await callFunction("submitCopyrightReport", {
        videoId,
        originalUrl,
        evidenceUrl,
        reason,
        goodFaithConfirmed: true
      });

      toast("Copyright report sent for review.", "success");
      renderCopyrightHub();
    } catch (error) {
      toast(error.message || "Report failed.", "error");
    } finally {
      setBusy(button, false);
    }
  }

  // ---------------------------------------------------------
  // CONTENT REPORT
  // ---------------------------------------------------------

  window.reportZynqraVideo = async function (videoId, reason) {
    if (!signedIn()) return;

    if (!videoId) return;

    try {
      await callFunction("reportContent", {
        videoId: String(videoId),
        reason: String(reason || "Policy concern").slice(0, 200)
      });

      toast("Report submitted for review.", "success");
    } catch (error) {
      toast(error.message || "Report failed.", "error");
    }
  };

  // ---------------------------------------------------------
  // SETTINGS
  // ---------------------------------------------------------

  function renderSettingsAndSafetyHub() {
    const page = ensurePage("settings-hub");

    const adsEnabled = ZynqraAdMob.isEnabled();

    const personalized =
      localStorage.getItem(CONFIG.STORAGE.personalizedAds) !== "false";

    page.innerHTML = `
      <div class="max-w-3xl mx-auto p-4 sm:p-6 space-y-4 pb-24">

        <div class="flex justify-between items-center">
          <h2 class="text-xl font-black text-white">
            Settings & Safety
          </h2>

          <button data-action="back"
            class="text-xs bg-white/10 px-3 py-2 rounded-xl text-white">
            Back
          </button>
        </div>

        <div class="bg-[#141820] rounded-2xl border border-white/10 p-4 space-y-4">

          <div class="flex justify-between items-center">
            <div>
              <b class="text-white text-sm">Advertisements</b>
              <p class="text-xs text-gray-400">
                Enable or disable supported app ad placements.
              </p>
            </div>
            <input type="checkbox" id="settingAdsEnabled"
              ${adsEnabled ? "checked" : ""}>
          </div>

          <div class="flex justify-between items-center">
            <div>
              <b class="text-white text-sm">Personalized Ads Preference</b>
              <p class="text-xs text-gray-400">
                Store your preference for supported ad consent controls.
              </p>
            </div>
            <input type="checkbox" id="settingPersonalized"
              ${personalized ? "checked" : ""}>
          </div>

          <button data-action="save-settings"
            class="w-full bg-cyan-400 text-black rounded-xl p-3 font-black">
            Save Settings
          </button>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <button data-action="copyright-page"
            class="bg-[#141820] border border-white/10 rounded-xl p-4 text-white text-sm font-bold">
            Copyright Center
          </button>

          <button data-action="advertiser-page"
            class="bg-[#141820] border border-white/10 rounded-xl p-4 text-white text-sm font-bold">
            Advertiser Hub
          </button>
        </div>

        <p class="text-xs text-gray-500">
          Ad preferences are not a replacement for a legally required
          consent management process.
        </p>
      </div>
    `;
  }

  // ---------------------------------------------------------
  // ANALYTICS
  // ---------------------------------------------------------

  async function loadAnalytics() {
    const page = ensurePage("analytics");

    page.innerHTML = `
      <div class="p-5 text-center text-gray-300">
        Loading Creator Analytics...
      </div>
    `;

    try {
      const d = await callFunction("getCreatorDashboard");

      page.innerHTML = `
        <div class="max-w-4xl mx-auto p-4 space-y-4">
          <h2 class="text-xl font-black text-white">Creator Analytics</h2>

          ${renderOverview(d)}

          <div class="bg-[#141820] border border-white/10 rounded-2xl p-4">
            <p class="text-sm text-gray-300">
              Revenue is calculated using verified video views.
            </p>
            <p class="text-xs text-gray-500 mt-2">
              1,000 valid views = ৳1
            </p>
          </div>
        </div>
      `;
    } catch (error) {
      page.innerHTML = `
        <p class="p-5 text-red-300">
          Analytics unavailable. Please try again.
        </p>
      `;
    }
  }

  // ---------------------------------------------------------
  // GLOBAL NAVIGATION COMPATIBILITY
  // ---------------------------------------------------------

  window.renderSettingsAndSafetyHub = renderSettingsAndSafetyHub;
  window.loadAnalytics = loadAnalytics;
  window.renderZynqraAdvertiserHub = renderAdSubmission;
  window.renderZynqraCopyrightHub = renderCopyrightHub;

  window.goMonetizationStep = function () {
    refreshDashboard();
  };

  // ---------------------------------------------------------
  // BUTTON EVENT HANDLER
  // ---------------------------------------------------------

  document.addEventListener("click", async function (event) {
    const button = event.target.closest("[data-action], [data-tab]");
    if (!button) return;

    const tab = button.dataset.tab;

    if (tab) {
      currentTab = tab;
      renderMonetizationHub();
      return;
    }

    const action = button.dataset.action;

    switch (action) {
      case "refresh":
        await refreshDashboard();
        break;

      case "payout":
        await requestPayout(button);
        break;

      case "apply":
        await submitApplication(button);
        break;

      case "submit-ad":
        await submitAdvertiserAd(button);
        break;

      case "copyright":
        await submitCopyrightReport(button);
        break;

      case "settings":
        if (typeof window.switchPage === "function") {
          window.switchPage("settings-hub");
        } else {
          renderSettingsAndSafetyHub();
        }
        break;

      case "save-settings": {
        const ads = document.getElementById("settingAdsEnabled")?.checked;
        const personalized =
          document.getElementById("settingPersonalized")?.checked;

        ZynqraAdMob.setEnabled(Boolean(ads));
        ZynqraAdMob.setPersonalized(Boolean(personalized));

        toast("Settings saved.", "success");
        renderSettingsAndSafetyHub();
        break;
      }

      case "copyright-page":
        renderCopyrightHub();
        break;

      case "advertiser-page":
        renderAdSubmission();
        break;

      case "back":
        if (typeof window.zynqraGoBack === "function") {
          window.zynqraGoBack("home");
        } else if (typeof window.switchPage === "function") {
          window.switchPage("home");
        }
        break;
    }
  });

  // ---------------------------------------------------------
  // AUTH STATE
  // ---------------------------------------------------------

  firebase.auth().onAuthStateChanged(user => {
    if (user) {
      console.log("Zynqra Monetization: authenticated.");
    } else {
      dashboardData = null;
    }
  });

  console.log("Zynqra Monetization System initialized.");

})();
