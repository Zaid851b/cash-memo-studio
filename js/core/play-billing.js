/* ==========================================================================
   CASH MEMO STUDIO — GOOGLE PLAY BILLING (DIGITAL GOODS API) CLIENT
   ========================================================================== */
(function () {
  'use strict';
  var CMS = window.CMS;
  var PLAY_METHOD = 'https://play.google.com/billing';

  function getBackendUrl() {
    var cfg = (window.CMS_CONFIG && window.CMS_CONFIG.LICENSE_BACKEND_URL) || '';
    var u = String(cfg).trim().replace(/\/+$/, '');
    return (u && u.indexOf('https://') === 0 && u.indexOf('REPLACE_WITH') === -1) ? u : '';
  }

  function getProductId(planType) {
    var map = (window.CMS_CONFIG && window.CMS_CONFIG.PLAY_PRODUCTS) || {};
    var id = String(map[planType] || '').trim();
    return id || '';
  }

  function getBasePlanId(planType) {
    var map = (window.CMS_CONFIG && window.CMS_CONFIG.PLAY_BASE_PLANS) || {};
    var id = String(map[planType] || '').trim();
    return id || '';
  }

  function isPlayBillingSupported() {
    return typeof window.getDigitalGoodsService === 'function' && typeof window.PaymentRequest === 'function';
  }

  function postJson(path, payload) {
    var backend = getBackendUrl();
    if (!backend) {
      return Promise.resolve({ ok: false, reason: 'server_unconfigured', message: 'Billing verification server is not configured.' });
    }
    if (typeof fetch !== 'function') {
      return Promise.resolve({ ok: false, reason: 'network_unavailable', message: 'Network unavailable.' });
    }
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) {} }, 12000) : null;
    return fetch(backend + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data && data.ok) return { ok: true, data: data };
        var reason = (data && data.reason) || ('http_' + res.status);
        var msgMap = {
          play_billing_unconfigured: 'Play Billing server verification is not configured yet.',
          unknown_product: 'Unrecognized Play product ID.',
          invalid_token: 'Invalid or expired Play purchase token.',
          token_already_bound: 'This purchase is already bound to another account. Use Restore Purchases if reinstalling.',
          rate_limited: 'Too many verification attempts. Please wait a minute and try again.'
        };
        return { ok: false, reason: reason, message: msgMap[reason] || (data && data.error) || ('Verification failed (' + reason + ').') };
      });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return { ok: false, reason: 'network_unavailable', message: 'Unable to reach verification server. Connect online and try again.' };
    });
  }

  function verifyPurchaseWithBackend(buyerId, productId, purchaseToken, basePlanId) {
    var payload = {
      buyerId: buyerId,
      productId: productId,
      purchaseToken: purchaseToken
    };
    if (basePlanId) payload.basePlanId = basePlanId;
    return postJson('/api/v1/play/verify', payload);
  }

  function normalizePlayClientError(err, fallbackReason, fallbackMsg) {
    var raw = String((err && (err.message || err.reason || err.name)) || '').trim();
    if (raw.toLowerCase().indexOf('clientappunavailable') !== -1) {
      return {
        ok: false,
        reason: 'client_app_unavailable',
        message: 'Google Play Billing abhi temporarily unavailable hai (Play Store sync ho raha ho sakta hai). App band karke dobara kholen, ya Retry / Restore Purchases try karein.'
      };
    }
    if (err && err.reason) return { ok: false, reason: err.reason, message: err.message };
    if (err && err.name === 'AbortError') return { ok: false, reason: 'cancelled', message: 'Purchase was cancelled.' };
    return { ok: false, reason: fallbackReason, message: raw || fallbackMsg };
  }

  function purchasePlan(planType, buyerId) {
    if (planType !== 'monthly' && planType !== 'yearly' && planType !== 'lifetime') {
      return Promise.resolve({
        ok: false,
        reason: 'plan_unavailable',
        message: 'Selected Pro plan is not available for purchase.'
      });
    }
    var productId = getProductId(planType);
    var basePlanId = getBasePlanId(planType);
    if (!productId) {
      return Promise.resolve({
        ok: false,
        reason: 'products_unconfigured',
        message: 'Google Play product ID for "' + planType + '" is not configured yet.'
      });
    }
    if (!isPlayBillingSupported()) {
      return Promise.resolve({
        ok: false,
        reason: 'play_unavailable',
        message: 'Google Play Billing is only available inside the Android app installed from Google Play.'
      });
    }

    var paymentResponseRef = null;
    return window.getDigitalGoodsService(PLAY_METHOD).then(function (service) {
      if (!service) throw { reason: 'play_unavailable', message: 'Google Play Billing service is unavailable on this device.' };
      return service.getDetails([productId]);
    }).then(function (details) {
      if (!details || !details.length) {
        throw { reason: 'product_not_found', message: 'Product "' + productId + '" was not found in Google Play.' };
      }
      var methodData = { sku: productId };
      if (basePlanId) methodData.basePlanId = basePlanId;
      var req = new window.PaymentRequest(
        [{ supportedMethods: PLAY_METHOD, data: methodData }],
        { total: { label: details[0].title || 'Cash Memo Studio Pro', amount: details[0].price || { currency: 'INR', value: '0' } } }
      );
      return req.show();
    }).then(function (paymentResponse) {
      paymentResponseRef = paymentResponse;
      var token = paymentResponse && paymentResponse.details && paymentResponse.details.purchaseToken;
      if (!token) {
        throw { reason: 'missing_token', message: 'Google Play did not return a purchase token.' };
      }
      return verifyPurchaseWithBackend(buyerId, productId, token, basePlanId);
    }).then(function (verifyRes) {
      if (paymentResponseRef && typeof paymentResponseRef.complete === 'function') {
        try { paymentResponseRef.complete(verifyRes.ok ? 'success' : 'fail'); } catch (e) {}
      }
      return verifyRes;
    }).catch(function (err) {
      if (paymentResponseRef && typeof paymentResponseRef.complete === 'function') {
        try { paymentResponseRef.complete('fail'); } catch (e) {}
      }
      return normalizePlayClientError(err, 'purchase_failed', 'Google Play purchase could not be completed.');
    });
  }

  function fetchStatus(buyerId) {
    return postJson('/api/v1/play/status', { buyerId: buyerId }).then(function (res) {
      if (!res.ok) return res;
      return {
        ok: true,
        data: {
          entitled: Boolean(res.data && res.data.entitled),
          activeEntitlement: (res.data && res.data.activeEntitlement) || null
        }
      };
    });
  }

  function restorePurchases(buyerId) {
    if (!isPlayBillingSupported()) {
      return fetchStatus(buyerId);
    }
    return window.getDigitalGoodsService(PLAY_METHOD).then(function (service) {
      if (!service) throw { reason: 'play_unavailable', message: 'Google Play Billing service is unavailable.' };
      return service.listPurchases();
    }).then(function (purchases) {
      var list = (Array.isArray(purchases) ? purchases : []).map(function (p) {
        return { productId: p.itemId || p.productId || '', purchaseToken: p.purchaseToken || '' };
      }).filter(function (p) { return p.productId && p.purchaseToken; });
      return postJson('/api/v1/play/restore', { buyerId: buyerId, purchases: list, authoritative: true });
    }).catch(function (err) {
      return normalizePlayClientError(err, 'restore_failed', 'Could not restore Google Play purchases.');
    });
  }

  function fetchAccountDeviceId(email) {
    var em = String(email || '').trim().toLowerCase();
    if (!em) return Promise.resolve({ ok: false, reason: 'invalid_email' });
    return postJson('/api/v1/account/device-id', { email: em });
  }

  CMS.playBilling = {
    isSupported: isPlayBillingSupported,
    getProductId: getProductId,
    getBasePlanId: getBasePlanId,
    verifyPurchaseWithBackend: verifyPurchaseWithBackend,
    purchasePlan: purchasePlan,
    fetchStatus: fetchStatus,
    restorePurchases: restorePurchases,
    fetchAccountDeviceId: fetchAccountDeviceId
  };
})();
