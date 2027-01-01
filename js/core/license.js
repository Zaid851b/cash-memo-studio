/* ==========================================================================
   CASH MEMO STUDIO — FREE QUOTA (50 BILLS) & GOOGLE PLAY ENTITLEMENT ENGINE
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var $ = CMS.$;
  var FREE_BILL_LIMIT = 50;
  var ENTITLED_STATUSES = { active: true, grace: true, cancelled: true };
  var LEGACY_CODE_RE = /^PRO-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  var SERVER_CODE_RE = /^CMSL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var BUYER_ID_RE = /^CMS-[A-Z0-9]{6}$/;
  var _lastReverifyAtMs = 0;
  var _verifiedProof = { proof: '', sub: '', lid: '', src: '', plan: '', exp: 0, valid: false };

  function normalizeCode(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function b64UrlToBytes(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function getEntitlementPublicJwk(kid) {
    var jwks = window.CMS_CONFIG && window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWKS;
    if (jwks && typeof jwks === 'object' && kid && jwks[kid]) {
      var k = jwks[kid];
      return (k && typeof k === 'object' && k.kty === 'EC' && k.crv === 'P-256' && k.x && k.y) ? k : null;
    }
    var jwk = window.CMS_CONFIG && window.CMS_CONFIG.ENTITLEMENT_PUBLIC_JWK;
    if (!jwk || typeof jwk !== 'object' || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) return null;
    if (kid && jwk.kid && jwk.kid !== kid) return null;
    return jwk;
  }

  function clearVerifiedProof() {
    _verifiedProof = { proof: '', sub: '', lid: '', src: '', plan: '', exp: 0, valid: false };
  }

  function verifySignedProof(proofStr, buyerId) {
    var proof = String(proofStr || '').trim();
    var profile = (CMS.state && CMS.state.profile) || {};
    var expectedBid = normalizeBuyerId(buyerId || profile.buyerDeviceId || '');
    var expectedLid = String(profile.licenseId || '').trim().toLowerCase();
    var subtle = window.crypto && window.crypto.subtle;
    if (!proof || !expectedBid || !subtle || typeof subtle.importKey !== 'function') {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    var parts = proof.split('.');
    if (parts.length !== 3 || parts[0] !== 'CMSP1') {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    var payload;
    try {
      var jsonStr = new TextDecoder().decode(b64UrlToBytes(parts[1]));
      payload = JSON.parse(jsonStr);
    } catch (e) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    var lid = String((payload && payload.lid) || '').toLowerCase();
    var src = String((payload && payload.src) || '');
    var plan = String((payload && payload.plan) || '');
    var kid = String((payload && payload.kid) || '');
    var validSrc = src === 'cmsl' || src === 'legacy_migrated' || src === 'play';
    var validPlan = plan === 'lifetime' || plan === 'monthly' || plan === 'yearly';
    if (
      !payload || payload.v !== 1 ||
      normalizeBuyerId(payload.sub) !== expectedBid ||
      !UUID_RE.test(lid) ||
      (expectedLid && lid !== expectedLid) ||
      !validSrc || !validPlan ||
      typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat <= 0 ||
      typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp < 0
    ) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    // exp === 0 is accepted ONLY for explicitly authorized lifetime plans
    if (plan === 'lifetime' && payload.exp !== 0) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    if (plan !== 'lifetime' && (payload.exp === 0 || payload.exp <= Date.now())) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    var jwk = getEntitlementPublicJwk(kid);
    if (!jwk) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    var msgBytes = new TextEncoder().encode(parts[0] + '.' + parts[1]);
    var sigBytes;
    try {
      sigBytes = b64UrlToBytes(parts[2]);
    } catch (e) {
      clearVerifiedProof();
      return Promise.resolve(false);
    }
    return subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function (pubKey) {
      return subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pubKey, sigBytes, msgBytes);
    }).then(function (ok) {
      if (!ok) {
        clearVerifiedProof();
        return false;
      }
      _verifiedProof = {
        proof: proof,
        sub: expectedBid,
        lid: lid,
        src: src,
        plan: plan,
        exp: payload.exp,
        valid: true
      };
      refreshUI();
      return true;
    }).catch(function () {
      clearVerifiedProof();
      return false;
    });
  }

  function hasServerCmslCandidate(p) {
    if (!p || p.licenseActivated !== true || p.licenseType !== 'server' || p.licenseStatus !== 'active') return false;
    return Boolean(SERVER_CODE_RE.test(normalizeCode(p.activatedCode)) && BUYER_ID_RE.test(normalizeBuyerId(p.buyerDeviceId)));
  }

  function isLegacyMigrationPending(p) {
    return Boolean(p && p.licenseActivated === true && p.licenseType === 'legacy' && p.licenseStatus !== 'revoked' && LEGACY_CODE_RE.test(normalizeCode(p.activatedCode)));
  }

  function normalizeBuyerId(code) {
    return String(code || '').trim().toUpperCase().replace(/\s+/g, '');
  }

  function generateBuyerId() {
    var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', out = 'CMS-';
    for (var i = 0; i < 6; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }

  function getOrCreateBuyerId() {
    var p = CMS.state.profile;
    if (p.buyerDeviceId && /^CMS-[A-Z0-9]{6}$/.test(p.buyerDeviceId)) return p.buyerDeviceId;
    var out = generateBuyerId();
    p.buyerDeviceId = out;
    CMS.saveProfile();
    return out;
  }

  function wipeEntitlementsForAccountSwitch() {
    var p = CMS.state.profile;
    _entitlementSeq += 1;
    p.playEntitlement = null;
    p.playRevokedAt = new Date().toISOString();
    p.licenseActivated = false;
    p.activatedCode = '';
    p.licenseType = '';
    p.licenseStatus = '';
    p.licenseVerifiedAt = '';
    p.licenseId = '';
    p.licenseCodeMasked = '';
    p.entitlementProof = '';
    p.buyerDeviceId = '';
    clearVerifiedProof();
    if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
    if ($('licenseErrorActions')) $('licenseErrorActions').hidden = true;
    CMS.saveProfile();
    refreshUI();
  }

  function syncDeviceIdForEmail(email, opts) {
    opts = opts || {};
    var em = String(email || '').trim().toLowerCase();
    if (!em || !CMS.playBilling || typeof CMS.playBilling.fetchAccountDeviceId !== 'function') {
      return Promise.resolve({ ok: false, reason: 'unavailable' });
    }
    var seq = ++_entitlementSeq;
    return CMS.playBilling.fetchAccountDeviceId(em).then(function (res) {
      if (seq !== _entitlementSeq) return { ok: false, reason: 'stale' };
      var lockedId = res && res.ok && res.data && res.data.deviceId ? normalizeBuyerId(res.data.deviceId) : '';
      if (!res || !res.ok || !BUYER_ID_RE.test(lockedId)) {
        return { ok: false, reason: (res && res.reason) || 'device_id_fetch_failed' };
      }
      var p = CMS.state.profile;
      p.buyerDeviceId = lockedId;
      CMS.saveProfile();
      refreshUI();
      if (opts.checkEntitlement !== false && typeof CMS.playBilling.restorePurchases === 'function') {
        return CMS.playBilling.restorePurchases(lockedId).then(function (rRes) {
          if (seq !== _entitlementSeq) return { ok: true, deviceId: lockedId, stale: true };
          if (rRes && rRes.ok && rRes.data) {
            var ent = rRes.data.activeEntitlement || null;
            applyPlayEntitlement(ent, { allowOverrideRevoke: Boolean(ent && ent.entitled) });
          }
          return { ok: true, deviceId: lockedId, existing: Boolean(res.data.existing), entitlementChecked: true };
        }).catch(function () {
          return { ok: true, deviceId: lockedId, existing: Boolean(res.data.existing), entitlementChecked: false };
        });
      }
      return { ok: true, deviceId: lockedId, existing: Boolean(res.data.existing) };
    });
  }

  function countExistingBillsInState() {
    var memos = (CMS.state && CMS.state.memos) || {};
    var count = 0;
    Object.keys(memos).forEach(function (k) {
      var m = memos[k];
      if (!m || !m.memoNo) return;
      var dt = CMS.getDocType ? CMS.getDocType(m) : (m.docType || 'cash_memo');
      if (dt !== 'quotation') count += 1;
    });
    return count;
  }

  function getUsageSummary() {
    var p = (CMS.state && CMS.state.profile) || {};
    var keys = Array.isArray(p.freeUsageKeys) ? p.freeUsageKeys : [];
    var storedCount = Math.max(0, Number(p.freeUsageCount || 0) || 0);
    var stateCount = countExistingBillsInState();
    var used = Math.max(storedCount, keys.length, stateCount);
    return {
      used: used,
      limit: FREE_BILL_LIMIT,
      remaining: Math.max(0, FREE_BILL_LIMIT - used),
      limitReached: used >= FREE_BILL_LIMIT
    };
  }

  function evaluate() {
    var p = (CMS.state && CMS.state.profile) || {};
    var ent = p.playEntitlement && typeof p.playEntitlement === 'object' ? p.playEntitlement : null;
    var usage = getUsageSummary();
    var nowMs = Date.now();
    if (nowMs > Number(p.maxSeenClockMs || 0)) {
      p.maxSeenClockMs = nowMs;
    }
    var effectiveNow = Math.max(nowMs, Number(p.maxSeenClockMs || 0));

    if (ent && ent.planType === 'lifetime' && ent.productId !== 'cms_pro_lifetime_v2') {
      p.playEntitlement = null;
      ent = null;
    }

    if (p.licenseStatus === 'revoked' || (ent && ent.status === 'revoked')) {
      return {
        status: 'revoked',
        entitled: false,
        planType: (ent && ent.planType) || '',
        expiresAtMs: Number((ent && ent.expiresAtMs) || 0),
        freeUsed: usage.used,
        freeLimit: FREE_BILL_LIMIT,
        freeRemaining: usage.remaining,
        limitReached: usage.limitReached
      };
    }

    if (ent && (ent.planType === 'monthly' || ent.planType === 'yearly' || (ent.planType === 'lifetime' && ent.productId === 'cms_pro_lifetime_v2')) && ENTITLED_STATUSES[ent.status]) {
      var exp = Number(ent.expiresAtMs || 0);
      var isExpired = ent.purchaseType === 'subscription' && exp > 0 && exp <= effectiveNow;
      if (!isExpired) {
        return {
          status: 'pro',
          entitled: true,
          source: 'play',
          planType: ent.planType,
          playStatus: ent.status,
          autoRenewing: Boolean(ent.autoRenewing),
          expiresAtMs: exp,
          freeUsed: usage.used,
          freeLimit: FREE_BILL_LIMIT,
          freeRemaining: usage.remaining,
          limitReached: false
        };
      }
      return {
        status: 'expired',
        entitled: false,
        planType: ent.planType || '',
        expiresAtMs: exp,
        freeUsed: usage.used,
        freeLimit: FREE_BILL_LIMIT,
        freeRemaining: usage.remaining,
        limitReached: usage.limitReached
      };
    }

    return {
      status: 'free',
      entitled: false,
      planType: 'free',
      expiresAtMs: 0,
      freeUsed: usage.used,
      freeLimit: FREE_BILL_LIMIT,
      freeRemaining: usage.remaining,
      limitReached: usage.limitReached
    };
  }

  function isPro() {
    return evaluate().entitled;
  }

  function canCreateBill(docMode) {
    if (docMode === 'quotation') return { allowed: true, reason: 'quotation_unlimited' };
    var info = evaluate();
    if (info.entitled) return { allowed: true, reason: 'pro' };
    if (info.freeUsed >= FREE_BILL_LIMIT) {
      return { allowed: false, reason: 'free_limit_reached', used: info.freeUsed, limit: FREE_BILL_LIMIT };
    }
    return { allowed: true, reason: 'free_quota', used: info.freeUsed, limit: FREE_BILL_LIMIT };
  }

  function recordBillCreated(docMode, memoNo) {
    if (docMode === 'quotation' || !memoNo) return getUsageSummary();
    var p = CMS.state.profile;
    var firmId = (CMS.state && CMS.state.activeFirmId) || 'default';
    var key = firmId + '::' + String(memoNo).trim();
    if (!Array.isArray(p.freeUsageKeys)) p.freeUsageKeys = [];
    if (p.freeUsageKeys.indexOf(key) === -1) {
      p.freeUsageKeys.push(key);
      if (p.freeUsageKeys.length > 200) p.freeUsageKeys = p.freeUsageKeys.slice(-200);
      p.freeUsageCount = Math.max(Number(p.freeUsageCount || 0) || 0, p.freeUsageKeys.length, countExistingBillsInState());
      CMS.saveProfile();
    }
    refreshUI();
    return getUsageSummary();
  }

  function clearStaleNonCmslProof(p) {
    if (!p) return;
    if (p.entitlementProof) p.entitlementProof = '';
    p.licenseActivated = false;
    p.activatedCode = '';
    p.licenseType = '';
    p.licenseId = '';
    p.licenseCodeMasked = '';
    clearVerifiedProof();
  }

  function applyPlayEntitlement(ent, opts) {
    opts = opts || {};
    var p = CMS.state.profile;
    var isAllowedPlan = Boolean(ent && typeof ent === 'object' && (ent.planType === 'monthly' || ent.planType === 'yearly' || (ent.planType === 'lifetime' && ent.productId === 'cms_pro_lifetime_v2')));
    var isEntitled = Boolean(isAllowedPlan && (ent.entitled || ENTITLED_STATUSES[ent.status]) && ent.status !== 'revoked');
    if (!ent || typeof ent !== 'object' || !isEntitled) {
      _entitlementSeq += 1;
      p.playRevokedAt = new Date().toISOString();
      p.playEntitlement = null;
      clearStaleNonCmslProof(p);
    } else {
      var revokedTs = Date.parse(p.playRevokedAt || '') || 0;
      var entTs = Date.parse(ent.lastVerifiedAt || '') || 0;
      if (!opts.allowOverrideRevoke && revokedTs && (!entTs || entTs <= revokedTs)) {
        return;
      }
      _entitlementSeq += 1;
      if (opts.allowOverrideRevoke) p.playRevokedAt = '';
      p.playEntitlement = {
        entitlementId: ent.entitlementId || '',
        planType: ent.planType || '',
        purchaseType: ent.purchaseType || '',
        productId: ent.productId || '',
        status: ent.status || '',
        entitled: true,
        acknowledged: Boolean(ent.acknowledged),
        autoRenewing: Boolean(ent.autoRenewing),
        expiresAtMs: Number(ent.expiresAtMs || 0),
        lastVerifiedAt: ent.lastVerifiedAt || new Date().toISOString()
      };
      if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
      if ($('licenseErrorActions')) $('licenseErrorActions').hidden = true;
    }
    CMS.saveProfile();
    refreshUI();
  }

  var PLAY_PACKAGE_ID = 'io.github.zaid851b.cashmemostudio';
  var _pendingPlayManageSync = false;
  var _pendingManagePlan = '';
  var _lastAttemptedPlan = '';
  var _entitlementSeq = 0;

  function formatPlanName(planType) {
    if (planType === 'lifetime') return 'Pro Lifetime';
    if (planType === 'yearly') return 'Pro Yearly';
    if (planType === 'monthly') return 'Pro Monthly';
    return 'Pro';
  }

  function getPlaySubscriptionsUrl(planType) {
    var products = (window.CMS_CONFIG && window.CMS_CONFIG.PLAY_PRODUCTS) || {};
    var sku = String(products[planType] || '').trim();
    var url = 'https://play.google.com/store/account/subscriptions?package=' + encodeURIComponent(PLAY_PACKAGE_ID);
    if (sku) url += '&sku=' + encodeURIComponent(sku);
    return url;
  }

  function renderPlansModal(info) {
    var isCancelled = Boolean(info && info.playStatus === 'cancelled');
    var activePlan = info.entitled ? (info.planType || '') : '';
    var isPlaySub = activePlan === 'monthly' || activePlan === 'yearly';
    var isLifetime = activePlan === 'lifetime';
    var isTwaPlay = Boolean(CMS.playBilling && typeof CMS.playBilling.isSupported === 'function' && CMS.playBilling.isSupported());
    var defaultLabels = {
      monthly: 'Subscribe ₹99/mo',
      yearly: 'Subscribe ₹999/yr',
      lifetime: 'Buy Lifetime ₹1,599'
    };

    if ($('freePlanBadge')) {
      $('freePlanBadge').textContent = info.entitled ? 'Base Plan' : 'Current Plan';
      $('freePlanBadge').className = info.entitled ? 'badge' : 'badge badge-paid';
    }

    if ($('browserPlayUnlockBanner')) {
      $('browserPlayUnlockBanner').hidden = isTwaPlay || Boolean(info.entitled);
    }
    if ($('browserSignInGmailBtn')) {
      var hasEmail = Boolean(CMS.state && CMS.state.driveMeta && CMS.state.driveMeta.connectedEmail);
      $('browserSignInGmailBtn').hidden = isTwaPlay || Boolean(info.entitled) || hasEmail;
    }
    if ($('restorePlayPurchasesBtn')) {
      $('restorePlayPurchasesBtn').textContent = isTwaPlay ? 'Restore Purchases' : 'Check Pro Status';
    }

    ['monthly', 'yearly', 'lifetime'].forEach(function (plan) {
      var card = $('planCard_' + plan);
      var badge = $('planBadge_' + plan);
      var meta = $('planMeta_' + plan);
      var buyBtn = $('buyPro_' + plan);
      var manageBtn = $('managePro_' + plan);
      var isThisActive = activePlan === plan;

      if (card) {
        card.style.border = isThisActive ? '1.5px solid var(--accent, #2563eb)' : '';
      }
      if (badge) {
        badge.hidden = !isThisActive;
        if (isThisActive) {
          badge.textContent = isCancelled ? 'Cancelled (Active)' : 'Active • Current Plan';
        }
      }
      if (meta) {
        meta.hidden = !isThisActive;
        if (isThisActive) {
          if (plan === 'lifetime') {
            meta.textContent = 'Active forever • Unlimited billing unlocked';
          } else if (info.expiresAtMs) {
            var prefix = (info.autoRenewing && !isCancelled) ? 'Renews ' : 'Access until ';
            meta.textContent = prefix + new Date(info.expiresAtMs).toLocaleDateString();
          } else {
            meta.textContent = isCancelled ? 'Auto-renewal cancelled' : 'Subscription active';
          }
        } else {
          meta.textContent = '';
        }
      }
      if (buyBtn) {
        if (!isTwaPlay) {
          buyBtn.hidden = true;
          buyBtn.disabled = true;
        } else if (isThisActive) {
          buyBtn.hidden = true;
          buyBtn.disabled = true;
        } else if (isLifetime && plan !== 'lifetime') {
          buyBtn.hidden = false;
          buyBtn.disabled = true;
          buyBtn.textContent = 'Covered by Lifetime';
        } else {
          buyBtn.hidden = false;
          buyBtn.disabled = false;
          buyBtn.textContent = defaultLabels[plan];
        }
      }
      if (manageBtn) {
        manageBtn.hidden = !(isThisActive && (plan === 'monthly' || plan === 'yearly'));
        if (!manageBtn.hidden) {
          manageBtn.textContent = isCancelled ? 'Manage in Play' : 'Manage / Cancel in Play';
        }
      }
    });

    if ($('playCancelSheet') && !isPlaySub) {
      $('playCancelSheet').hidden = true;
    }
  }

  function refreshUI() {
    var info = evaluate();
    var pill = $('sidebarLicenseBtn');
    var lbl = $('sidebarLicenseLabel');
    var setBadge = $('settingsLicenseBadge');
    var setText = $('settingsLicenseText');
    var setBtn = $('settingsOpenLicenseBtn');

    if (pill && lbl) {
      pill.classList.remove('is-trial', 'is-active');
      if (info.entitled) {
        pill.classList.add('is-active');
        lbl.textContent = formatPlanName(info.planType) + ' Active';
      } else if (info.status === 'revoked') {
        lbl.textContent = 'Purchase Revoked';
      } else if (info.legacyMigrationPending) {
        lbl.textContent = 'Migration Needed';
      } else if (info.limitReached) {
        lbl.textContent = 'Free ' + info.freeUsed + '/' + FREE_BILL_LIMIT + ' • Upgrade';
      } else {
        pill.classList.add('is-trial');
        lbl.textContent = 'Free: ' + info.freeUsed + '/' + FREE_BILL_LIMIT + ' Bills';
      }
    }

    if (setBadge && setText) {
      if (info.entitled) {
        setBadge.className = 'badge badge-paid';
        setBadge.textContent = formatPlanName(info.planType);
        setText.textContent = info.planType === 'lifetime'
          ? 'Unlimited Cash Memos, GST Invoices & Quotations (Lifetime)'
          : (info.playStatus === 'cancelled'
              ? 'Cancelled • Access until ' + (info.expiresAtMs ? new Date(info.expiresAtMs).toLocaleDateString() : 'period end')
              : 'Unlimited Billing Active' + (info.expiresAtMs ? ' • Renews ' + new Date(info.expiresAtMs).toLocaleDateString() : ''));
        if (setBtn) { setBtn.hidden = false; setBtn.textContent = 'Manage Plan'; }
      } else if (info.status === 'revoked') {
        setBadge.className = 'badge badge-unpaid';
        setBadge.textContent = 'Revoked';
        setText.textContent = 'Purchase refunded/revoked. Free quota: ' + info.freeUsed + '/' + FREE_BILL_LIMIT + ' bills used.';
        if (setBtn) { setBtn.hidden = false; setBtn.textContent = 'Upgrade to Pro'; }
      } else if (info.status === 'expired') {
        setBadge.className = 'badge badge-unpaid';
        setBadge.textContent = 'Expired';
        setText.textContent = 'Subscription expired. Free quota: ' + info.freeUsed + '/' + FREE_BILL_LIMIT + ' bills used.';
        if (setBtn) { setBtn.hidden = false; setBtn.textContent = 'Renew Pro'; }
      } else if (info.legacyMigrationPending) {
        lbl.textContent = 'Migration Needed';
      } else if (info.limitReached) {
        setBadge.className = 'badge badge-unpaid';
        setBadge.textContent = info.freeUsed + '/' + FREE_BILL_LIMIT + ' Limit';
        setText.textContent = '50/50 Free Cash Memos & GST Invoices used (Quotations unlimited).';
        if (setBtn) { setBtn.hidden = false; setBtn.textContent = 'Upgrade to Pro'; }
      } else {
        setBadge.className = 'badge badge-warning';
        setBadge.textContent = info.freeUsed + '/' + FREE_BILL_LIMIT + ' Used';
        setText.textContent = 'Free Plan (' + info.freeRemaining + ' Cash Memos/GST Invoices left • Quotations unlimited)';
        if (setBtn) { setBtn.hidden = false; setBtn.textContent = 'Upgrade to Pro'; }
      }
    }

    if ($('upgradeAccountId')) $('upgradeAccountId').textContent = getOrCreateBuyerId();
    if ($('settingsBuyerIdText')) $('settingsBuyerIdText').textContent = getOrCreateBuyerId();
    if ($('upgradeUsageText')) {
      $('upgradeUsageText').textContent = info.entitled
        ? (formatPlanName(info.planType) + ' is active — unlimited Cash Memos, GST Invoices & Quotations.')
        : ('Free usage: ' + info.freeUsed + ' / ' + FREE_BILL_LIMIT + ' combined Cash Memos & GST Invoices used. Quotations are unlimited.');
    }
    renderPlansModal(info);
  }

  function closePlayCancelSheet() {
    var sheet = $('playCancelSheet');
    if (sheet) sheet.hidden = true;
  }

  function openPlayCancelSheet(planType) {
    var sheet = $('playCancelSheet');
    if (!sheet) return;
    _pendingManagePlan = planType || '';
    var info = evaluate();
    if ($('playCancelSheetTitle')) {
      $('playCancelSheetTitle').textContent = 'Manage or Cancel ' + formatPlanName(_pendingManagePlan || info.planType);
    }
    if ($('playCancelSheetBody')) {
      var dateNote = info.expiresAtMs ? (' (current period ends ' + new Date(info.expiresAtMs).toLocaleDateString() + ')') : '';
      $('playCancelSheetBody').textContent =
        'Cancelling stops auto-renewal at the end of your current billing period' + dateNote +
        '. You keep full Pro access until your period ends. Subscriptions are managed and cancelled directly in Google Play Subscriptions.';
    }
    var card = $('playCancelSheetCard');
    if (card && card.style) {
      card.style.opacity = '0';
      card.style.transform = 'translateY(8px) scale(0.97)';
    }
    sheet.hidden = false;
    var animateIn = function () {
      if (card && card.style) {
        card.style.opacity = '1';
        card.style.transform = 'translateY(0) scale(1)';
      }
    };
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(animateIn);
    } else {
      setTimeout(animateIn, 0);
    }
  }

  function syncAfterPlayManage() {
    if (!_pendingPlayManageSync) return;
    _pendingPlayManageSync = false;
    var seq = _entitlementSeq;
    var p = reverifyPlayEntitlement();
    if (CMS.playBilling && typeof CMS.playBilling.restorePurchases === 'function') {
      Promise.resolve(p).then(function () {
        if (seq !== _entitlementSeq) return;
        return CMS.playBilling.restorePurchases(getOrCreateBuyerId()).then(function (res) {
          if (seq !== _entitlementSeq) return;
          if (res && res.ok && res.data) {
            var ent = res.data.activeEntitlement || null;
            applyPlayEntitlement(ent, { allowOverrideRevoke: Boolean(ent && ent.entitled) });
          } else if (res && res.ok && res.entitlement) {
            applyPlayEntitlement(res.entitlement, { allowOverrideRevoke: Boolean(res.entitlement.entitled) });
          }
        }).catch(function () {});
      });
    }
  }

  function openLicenseModal(allowDismiss) {
    refreshUI();
    if ($('closeLicenseModalBtn')) $('closeLicenseModalBtn').hidden = allowDismiss === false;
    if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
    if ($('licenseErrorActions')) $('licenseErrorActions').hidden = true;
    var wasHidden = Boolean($('licenseModal') && $('licenseModal').hidden);
    if ($('licenseModal')) $('licenseModal').hidden = false;
    if (allowDismiss !== false && wasHidden && CMS.pushModalHistory) CMS.pushModalHistory('licenseModal');
  }

  function handlePurchase(planType, btnEl) {
    if (!CMS.playBilling) return;
    _lastAttemptedPlan = planType || '';
    if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
    if ($('licenseErrorActions')) $('licenseErrorActions').hidden = true;
    if (btnEl) btnEl.disabled = true;
    return CMS.playBilling.purchasePlan(planType, getOrCreateBuyerId()).then(function (res) {
      if (btnEl) btnEl.disabled = false;
      if (!res.ok) {
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = res.message || 'Purchase failed.';
        if ($('licenseErrorActions')) $('licenseErrorActions').hidden = res.reason !== 'client_app_unavailable';
        return;
      }
      applyPlayEntitlement(res.data, { allowOverrideRevoke: true });
      if ($('licenseModal')) $('licenseModal').hidden = true;
      CMS.showToast(formatPlanName(res.data.planType) + ' activated!');
      if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
    });
  }

  function handleRestore(btnEl) {
    if (!CMS.playBilling) return;
    _entitlementSeq += 1;
    var p = (CMS.state && CMS.state.profile) || {};
    var wasPlayEntitled = Boolean(p.playEntitlement && p.playEntitlement.entitled);
    if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = '';
    if ($('licenseErrorActions')) $('licenseErrorActions').hidden = true;
    if (btnEl) btnEl.disabled = true;
    return CMS.playBilling.restorePurchases(getOrCreateBuyerId()).then(function (res) {
      if (btnEl) btnEl.disabled = false;
      if (!res.ok) {
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = res.message || 'Restore failed.';
        if ($('licenseErrorActions')) $('licenseErrorActions').hidden = res.reason !== 'client_app_unavailable';
        return;
      }
      var ent = res.data && res.data.activeEntitlement;
      applyPlayEntitlement(
        ent && ent.entitled ? ent : (ent && ent.status === 'revoked' ? ent : null),
        { allowOverrideRevoke: Boolean(ent && ent.entitled) }
      );
      if (ent && ent.entitled) {
        if ($('licenseModal')) $('licenseModal').hidden = true;
        CMS.showToast(formatPlanName(ent.planType) + ' restored!');
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      } else if ((ent && ent.status === 'revoked') || wasPlayEntitled) {
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = 'Subscription / purchase revoked — reverted to Free plan.';
        if (CMS.drive && CMS.drive.pushIfConnected) CMS.drive.pushIfConnected();
      } else if (ent) {
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = 'No active Pro subscription found.';
      } else {
        if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = 'No previous Google Play purchases found for this account.';
      }
    });
  }

  function reverifyGrandfatheredCmsl(force) {
    var p = (CMS.state && CMS.state.profile) || {};
    if (!hasServerCmslCandidate(p)) return Promise.resolve({ skipped: true });
    var cfg = (window.CMS_CONFIG && window.CMS_CONFIG.LICENSE_BACKEND_URL) || '';
    var backend = String(cfg).trim().replace(/\/+$/, '');
    if (!backend || backend.indexOf('https://') !== 0 || typeof fetch !== 'function') {
      return Promise.resolve({ skipped: true });
    }
    var nowMs = Date.now();
    if (!force && _lastReverifyAtMs && (nowMs - _lastReverifyAtMs) < 60000) {
      return Promise.resolve({ skipped: true, throttled: true });
    }
    _lastReverifyAtMs = nowMs;
    return fetch(backend + '/api/v1/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        licenseCode: normalizeCode(p.activatedCode),
        buyerId: normalizeBuyerId(p.buyerDeviceId)
      })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data && data.valid === true && data.status === 'active') {
          p.licenseVerifiedAt = new Date().toISOString();
          if (typeof data.entitlementProof === 'string' && data.entitlementProof) {
            p.entitlementProof = data.entitlementProof;
          }
          CMS.saveProfile();
          return verifySignedProof(p.entitlementProof, p.buyerDeviceId).then(function () {
            refreshUI();
            return { ok: true, data: data };
          });
        }
        var reason = (data && data.reason) || ('http_' + res.status);
        if (reason === 'revoked' || reason === 'buyer_mismatch' || reason === 'invalid_signature' || reason === 'key_retired' || reason === 'not_found') {
          p.licenseActivated = false;
          p.activatedCode = '';
          p.entitlementProof = '';
          p.licenseStatus = reason === 'revoked' ? 'revoked' : 'unverified';
          clearVerifiedProof();
          CMS.saveProfile();
          refreshUI();
        }
        return { ok: false, reason: reason };
      });
    }).catch(function () {
      return { ok: false, reason: 'network_unavailable' };
    });
  }

  function reverifyPlayEntitlement(force) {
    var p = (CMS.state && CMS.state.profile) || {};
    if (hasServerCmslCandidate(p) && (!p.playEntitlement || !p.playEntitlement.entitled)) {
      return reverifyGrandfatheredCmsl(force);
    }
    if (!p.playEntitlement || !CMS.playBilling) return Promise.resolve({ skipped: true });
    var nowMs = Date.now();
    if (!force && _lastReverifyAtMs && (nowMs - _lastReverifyAtMs) < 60000) {
      return Promise.resolve({ skipped: true, throttled: true });
    }
    _lastReverifyAtMs = nowMs;
    var seq = _entitlementSeq;
    return CMS.playBilling.restorePurchases(getOrCreateBuyerId()).then(function (res) {
      if (seq !== _entitlementSeq) return { skipped: true, stale: true };
      if (res && res.ok && res.data) {
        var ent = res.data.activeEntitlement;
        applyPlayEntitlement(ent && ent.entitled ? ent : (ent && ent.status === 'revoked' ? ent : null));
      }
      return res;
    });
  }

  function init() {
    getOrCreateBuyerId();
    var p = CMS.state && CMS.state.profile;
    var stripped = false;
    if (p) {
      if (p.playEntitlement && p.playEntitlement.planType === 'lifetime' && p.playEntitlement.productId !== 'cms_pro_lifetime_v2') {
        p.playEntitlement = null;
        p.playRevokedAt = new Date().toISOString();
        stripped = true;
      }
      if (p.licenseActivated || p.activatedCode || p.entitlementProof) {
        clearStaleNonCmslProof(p);
        stripped = true;
      }
      if (stripped) CMS.saveProfile();
    }
    refreshUI();

    if ($('sidebarLicenseBtn')) {
      $('sidebarLicenseBtn').addEventListener('click', function () {
        openLicenseModal(true);
      });
    }
    if ($('settingsOpenLicenseBtn')) {
      $('settingsOpenLicenseBtn').addEventListener('click', function () {
        openLicenseModal(true);
      });
    }
    if ($('closeLicenseModalBtn')) {
      $('closeLicenseModalBtn').addEventListener('click', function () {
        if ($('playCancelSheet')) $('playCancelSheet').hidden = true;
        var wasOpen = Boolean($('licenseModal') && !$('licenseModal').hidden);
        $('licenseModal').hidden = true;
        if (wasOpen && CMS.consumeModalHistory) CMS.consumeModalHistory('licenseModal');
      });
    }

    ['monthly', 'yearly', 'lifetime'].forEach(function (plan) {
      var btn = $('buyPro_' + plan);
      if (btn) btn.addEventListener('click', function () { handlePurchase(plan, btn); });
      var manageBtn = $('managePro_' + plan);
      if (manageBtn) manageBtn.addEventListener('click', function () { openPlayCancelSheet(plan); });
    });
    if ($('confirmManagePlayBtn')) {
      $('confirmManagePlayBtn').addEventListener('click', function () {
        var url = getPlaySubscriptionsUrl(_pendingManagePlan || evaluate().planType);
        _pendingPlayManageSync = true;
        if ($('playCancelSheet')) $('playCancelSheet').hidden = true;
        var opened = (typeof window.open === 'function') ? window.open(url, '_blank', 'noopener,noreferrer') : null;
        if (!opened && window.location) {
          try { window.location.assign ? window.location.assign(url) : (window.location.href = url); } catch (e) {}
        }
      });
    }
    if ($('dismissManagePlayBtn')) {
      $('dismissManagePlayBtn').addEventListener('click', closePlayCancelSheet);
    }
    if ($('closePlayCancelSheetBtn')) {
      $('closePlayCancelSheetBtn').addEventListener('click', closePlayCancelSheet);
    }
    if ($('playCancelSheet')) {
      $('playCancelSheet').addEventListener('click', function (e) {
        if (e && e.target === $('playCancelSheet')) closePlayCancelSheet();
      });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('keydown', function (e) {
        if (e && e.key === 'Escape' && $('playCancelSheet') && !$('playCancelSheet').hidden) {
          closePlayCancelSheet();
        }
      });
    }
    if ($('restorePlayPurchasesBtn')) {
      $('restorePlayPurchasesBtn').addEventListener('click', function () { handleRestore($('restorePlayPurchasesBtn')); });
    }
    if ($('browserCheckProStatusBtn')) {
      $('browserCheckProStatusBtn').addEventListener('click', function () { handleRestore($('browserCheckProStatusBtn')); });
    }
    if ($('browserSignInGmailBtn')) {
      $('browserSignInGmailBtn').addEventListener('click', function () {
        if (CMS.drive && typeof CMS.drive.connectAndSync === 'function') {
          CMS.drive.connectAndSync(true).then(function () {
            refreshUI();
          }).catch(function (err) {
            if ($('licenseErrorMsg')) $('licenseErrorMsg').textContent = (err && err.message) || 'Google sign-in cancelled.';
          });
        }
      });
    }
    if ($('retryPlayBillingBtn')) {
      $('retryPlayBillingBtn').addEventListener('click', function () {
        if (_lastAttemptedPlan) {
          handlePurchase(_lastAttemptedPlan, $('buyPro_' + _lastAttemptedPlan));
        } else {
          handleRestore($('restorePlayPurchasesBtn'));
        }
      });
    }
    if ($('retryRestorePlayBtn')) {
      $('retryRestorePlayBtn').addEventListener('click', function () { handleRestore($('retryRestorePlayBtn')); });
    }

    function completeSetup(connectCloud) {
      var curProfile = (CMS.state && CMS.state.profile) || {};
      var hasExistingProfile = Boolean(
        curProfile.setupDone &&
        curProfile.shopName &&
        curProfile.shopName !== 'YOUR SHOP NAME' &&
        curProfile.shopName !== 'My Business'
      );
      if (hasExistingProfile && !(CMS.accountRestore && CMS.accountRestore.allowOnboardingOverwrite)) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        if (CMS.applyProfileToUI) CMS.applyProfileToUI();
        refreshUI();
        CMS.showToast('Existing business profile preserved.');
        return;
      }
      var shop = ($('wizShopName').value || '').trim();
      if (!shop) {
        $('wizErrorMsg').textContent = 'Please enter your Shop / Business Name.';
        return;
      }
      var prevShop = String(curProfile.shopName || '').trim();
      var isPlaceholder = !prevShop || prevShop === 'YOUR SHOP NAME' || prevShop === 'My Business';
      if (isPlaceholder || !curProfile.setupDone) {
        CMS.state.profile.shopName = shop;
      }
      var wizSub = ($('wizShopSub').value || '').trim();
      if (wizSub || !curProfile.shopSub) CMS.state.profile.shopSub = wizSub;
      var wizUpi = ($('wizUpiId').value || '').trim();
      if (wizUpi || !curProfile.upiId) CMS.state.profile.upiId = wizUpi;
      if (!curProfile.signSub || isPlaceholder) CMS.state.profile.signSub = 'For, ' + (CMS.state.profile.shopName || shop);
      CMS.state.profile.setupDone = true;
      CMS.state.profile.updatedAt = new Date().toISOString();
      CMS.saveProfile();
      if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
      if (CMS.applyProfileToUI) CMS.applyProfileToUI();
      if (CMS.editor) CMS.editor.renderPreview(false);
      refreshUI();
      CMS.showToast('Workspace ready!');
      if (connectCloud && CMS.drive && CMS.drive.connectAndSync) {
        CMS.drive.connectAndSync(false).catch(function () {});
      }
    }

    if ($('wizFinishBtn')) $('wizFinishBtn').addEventListener('click', function () { completeSetup(false); });
    if ($('wizSkipOfflineBtn')) $('wizSkipOfflineBtn').addEventListener('click', function () { completeSetup(false); });
    if ($('wizConnectDriveBtn')) {
      $('wizConnectDriveBtn').addEventListener('click', function () {
        if (CMS.drive && CMS.drive.connectAndSync) {
          CMS.drive.connectAndSync(true).then(function () {
            $('wizConnectDriveBtn').textContent = '✓ Google Drive Connected';
          }).catch(function (err) {
            CMS.showToast(err.message || 'Drive connection cancelled', 'error');
          });
        }
      });
    }

    function evaluateSetupGate() {
      var p = (CMS.state && CMS.state.profile) || {};
      var hasShop = Boolean(p.shopName && p.shopName !== 'YOUR SHOP NAME' && p.shopName !== 'My Business');
      var hasCloudBinding = Boolean(CMS.state && CMS.state.driveMeta && (CMS.state.driveMeta.spreadsheetId || CMS.state.driveMeta.connectedEmail || CMS.state.driveMeta.permanentlyBound));
      if (p.setupDone || hasShop) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        refreshUI();
        return;
      }
      if (hasCloudBinding && CMS.accountRestore && CMS.accountRestore.isRestoring && CMS.accountRestore.isRestoring()) {
        if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
        return;
      }
      if ($('setupWizardModal')) $('setupWizardModal').hidden = false;
    }

    CMS.licenseEvaluateSetupGate = evaluateSetupGate;
    if (!CMS.state.profile.setupDone) {
      if ($('setupWizardModal')) $('setupWizardModal').hidden = true;
      setTimeout(evaluateSetupGate, 1800);
    }

    if (window.addEventListener) {
      window.addEventListener('online', function () { reverifyPlayEntitlement(); });
      window.addEventListener('pageshow', function () { syncAfterPlayManage(); });
    }
    if (typeof document !== 'undefined' && document.addEventListener) {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') syncAfterPlayManage();
      });
    }
    setTimeout(function () { reverifyPlayEntitlement(); }, 1500);
  }

  CMS.license = {
    FREE_BILL_LIMIT: FREE_BILL_LIMIT,
    init: init,
    evaluate: evaluate,
    isPro: isPro,
    getUsageSummary: getUsageSummary,
    canCreateBill: canCreateBill,
    recordBillCreated: recordBillCreated,
    applyPlayEntitlement: applyPlayEntitlement,
    reverifyPlayEntitlement: reverifyPlayEntitlement,
    reverifyGrandfatheredCmsl: reverifyGrandfatheredCmsl,
    verifySignedProof: verifySignedProof,
    getOrCreateBuyerId: getOrCreateBuyerId,
    wipeEntitlementsForAccountSwitch: wipeEntitlementsForAccountSwitch,
    syncDeviceIdForEmail: syncDeviceIdForEmail,
    refreshUI: refreshUI,
    renderPlansModal: renderPlansModal,
    getPlaySubscriptionsUrl: getPlaySubscriptionsUrl,
    openLicenseModal: openLicenseModal,
    normalizeBuyerId: normalizeBuyerId
  };
})();
