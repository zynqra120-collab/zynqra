
// ======================================================
// FREEDOM BATTLE X
// MODULE: 09-monetization-safety.js
// Advanced Monetization & Copyright Protection
// ======================================================

const MonetizationSafety = (() => {

  "use strict";

  // ---------------- CONFIGURATION ----------------

  const CONFIG = {
    enabled: true,
    userAdsEnabled: true,
    autoPublish: false,
    requireAdminApproval: true,
    copyrightProtection: true,
    userReporting: true,
    maxAdsPerUser: 5,
    maxTitleLength: 80,
    maxDescriptionLength: 500,
    minimumAgeForAdvertisers: 18,

    prohibitedCategories: [
      "weapons",
      "drugs",
      "alcohol",
      "tobacco",
      "gambling",
      "adult",
      "fraud",
      "malware",
      "counterfeit",
      "hate",
      "violence",
      "illegal_services"
    ]
  };

  // ---------------- SETTINGS ----------------

  let settings = {
    monetization: true,
    userSubmission: true,
    copyrightCheck: true,
    adsDisplay: true,
    adminApproval: true,
    reporting: true,
    adFrequency: 3,
    maxDailyAds: 10,
    rewardAds: false
  };

  function getSettings() {
    return { ...settings };
  }

  function updateSettings(newSettings) {
    const allowed = [
      "monetization",
      "userSubmission",
      "copyrightCheck",
      "adsDisplay",
      "adminApproval",
      "reporting",
      "adFrequency",
      "maxDailyAds",
      "rewardAds"
    ];

    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(newSettings, key)) {
        settings[key] = newSettings[key];
      }
    }

    return getSettings();
  }

  // ---------------- STORAGE ----------------

  const storage = {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(key)) || [];
      } catch {
        return [];
      }
    },

    set(key, value) {
      localStorage.setItem(key, JSON.stringify(value));
    }
  };

  // ---------------- CONTENT SAFETY ----------------

  function validateAd(ad) {

    if (!ad || typeof ad !== "object") {
      return { valid: false, reason: "Invalid advertisement." };
    }

    if (typeof ad.title !== "string" ||
        ad.title.trim().length < 3 ||
        ad.title.length > CONFIG.maxTitleLength) {
      return { valid: false, reason: "Invalid advertisement title." };
    }

    if (typeof ad.description !== "string" ||
        ad.description.length > CONFIG.maxDescriptionLength) {
      return { valid: false, reason: "Invalid description." };
    }

    if (typeof ad.category !== "string") {
      return { valid: false, reason: "Category required." };
    }

    if (CONFIG.prohibitedCategories.includes(
      ad.category.toLowerCase()
    )) {
      return {
        valid: false,
        reason: "This advertisement category is prohibited."
      };
    }

    if (ad.url) {
      try {
        const url = new URL(ad.url);

        if (url.protocol !== "https:") {
          return {
            valid: false,
            reason: "Only HTTPS links are allowed."
          };
        }
      } catch {
        return { valid: false, reason: "Invalid advertisement URL." };
      }
    }

    return { valid: true, reason: "Pending safety review." };
  }

  // ---------------- USER AD SUBMISSION ----------------

  function submitAd(ad, user) {

    if (!CONFIG.enabled ||
        !settings.monetization ||
        !settings.userSubmission) {
      throw new Error("Advertisement submission is disabled.");
    }

    if (!user || !user.id) {
      throw new Error("User authentication required.");
    }

    if (user.ageVerified !== true ||
        Number(user.age) < CONFIG.minimumAgeForAdvertisers) {
      throw new Error("Advertisers must meet the minimum age requirement.");
    }

    const validation = validateAd(ad);

    if (!validation.valid) {
      throw new Error(validation.reason);
    }

    const ads = storage.get("fbx_user_ads");

    const userAds = ads.filter(
      item => item.userId === user.id
    );

    if (userAds.length >= CONFIG.maxAdsPerUser) {
      throw new Error("Advertisement submission limit reached.");
    }

    const newAd = {
      id: crypto.randomUUID(),
      userId: user.id,
      title: ad.title.trim(),
      description: ad.description.trim(),
      category: ad.category,
      imageUrl: ad.imageUrl || null,
      url: ad.url || null,

      copyrightDeclaration:
        ad.ownsRights === true,

      status: "pending",
      createdAt: new Date().toISOString(),
      reviewedAt: null,
      reviewedBy: null
    };

    if (!newAd.copyrightDeclaration) {
      throw new Error(
        "You must confirm that you own or have permission to use the content."
      );
    }

    ads.push(newAd);
    storage.set("fbx_user_ads", ads);

    return {
      success: true,
      message: "Advertisement submitted for admin review.",
      adId: newAd.id,
      status: "pending"
    };
  }

  // ---------------- ADMIN REVIEW ----------------

  function reviewAd(adId, decision, admin) {

    if (!admin || admin.isAdmin !== true) {
      throw new Error("Admin permission required.");
    }

    if (!["approved", "rejected"].includes(decision)) {
      throw new Error("Invalid review decision.");
    }

    const ads = storage.get("fbx_user_ads");

    const ad = ads.find(item => item.id === adId);

    if (!ad) {
      throw new Error("Advertisement not found.");
    }

    if (ad.status !== "pending") {
      throw new Error("Advertisement already reviewed.");
    }

    ad.status = decision;
    ad.reviewedAt = new Date().toISOString();
    ad.reviewedBy = admin.id;

    storage.set("fbx_user_ads", ads);

    return {
      success: true,
      status: ad.status
    };
  }

  // ---------------- COPYRIGHT REPORT ----------------

  function submitCopyrightReport(report, user) {

    if (!settings.copyrightCheck ||
        !settings.reporting ||
        !user?.id) {
      throw new Error("Copyright reporting unavailable.");
    }

    if (!report?.adId ||
        typeof report.reason !== "string" ||
        report.reason.trim().length < 10) {
      throw new Error("Valid copyright report required.");
    }

    const reports = storage.get("fbx_copyright_reports");

    const newReport = {
      id: crypto.randomUUID(),
      adId: report.adId,
      reporterId: user.id,
      reason: report.reason.trim(),
      evidenceUrl: report.evidenceUrl || null,
      status: "pending",
      createdAt: new Date().toISOString()
    };

    reports.push(newReport);
    storage.set("fbx_copyright_reports", reports);

    return {
      success: true,
      reportId: newReport.id,
      status: "pending"
    };
  }

  // ---------------- ADMIN COPYRIGHT ACTION ----------------

  function resolveCopyrightReport(
    reportId,
    decision,
    admin
  ) {

    if (!admin || admin.isAdmin !== true) {
      throw new Error("Admin permission required.");
    }

    const reports = storage.get("fbx_copyright_reports");

    const report = reports.find(
      item => item.id === reportId
    );

    if (!report || report.status !== "pending") {
      throw new Error("Report not found or already processed.");
    }

    if (!["upheld", "dismissed"].includes(decision)) {
      throw new Error("Invalid decision.");
    }

    report.status = decision;
    report.resolvedAt = new Date().toISOString();

    if (decision === "upheld") {
      const ads = storage.get("fbx_user_ads");

      const ad = ads.find(
        item => item.id === report.adId
      );

      if (ad) {
        ad.status = "removed";
      }

      storage.set("fbx_user_ads", ads);
    }

    storage.set("fbx_copyright_reports", reports);

    return {
      success: true,
      status: decision
    };
  }

  // ---------------- APPROVED ADS ----------------

  function getApprovedAds() {

    if (!CONFIG.enabled ||
        !settings.monetization ||
        !settings.adsDisplay) {
      return [];
    }

    return storage.get("fbx_user_ads").filter(
      ad => ad.status === "approved"
    );
  }

  // ---------------- USER AD HISTORY ----------------

  function getUserAds(userId) {
    if (!userId) return [];

    return storage.get("fbx_user_ads").filter(
      ad => ad.userId === userId
    );
  }

  // ---------------- ADMIN DASHBOARD DATA ----------------

  function getAdminDashboard(admin) {

    if (!admin || admin.isAdmin !== true) {
      throw new Error("Admin access required.");
    }

    const ads = storage.get("fbx_user_ads");
    const reports = storage.get("fbx_copyright_reports");

    return {
      totalAds: ads.length,
      pendingAds: ads.filter(a => a.status === "pending").length,
      approvedAds: ads.filter(a => a.status === "approved").length,
      rejectedAds: ads.filter(a => a.status === "rejected").length,
      removedAds: ads.filter(a => a.status === "removed").length,
      pendingCopyrightReports: reports.filter(
        r => r.status === "pending"
      ).length,
      settings: getSettings()
    };
  }

  // ---------------- PUBLIC API ----------------

  return Object.freeze({
    CONFIG,
    getSettings,
    updateSettings,
    validateAd,
    submitAd,
    reviewAd,
    submitCopyrightReport,
    resolveCopyrightReport,
    getApprovedAds,
    getUserAds,
    getAdminDashboard
  });

})();

export default MonetizationSafety;
