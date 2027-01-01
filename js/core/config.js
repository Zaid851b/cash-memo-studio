/* ==========================================================================
   CASH MEMO STUDIO v37.0 (Foundation) — FRONTEND CONFIGURATION (config.js)
   ==========================================================================
   BEGINNER SETUP STEP:
   Paste your live Cloudflare Worker URL inside the quotes below.
   Example: 'https://cms-pin-lock.your-name.workers.dev'
   (Do NOT add a trailing slash "/" at the end.)

   SECURITY NOTE:
   - It is 100% SAFE to put your Worker URL here on GitHub Pages.
   - NEVER put BREVO_API_KEY or SERVER_PEPPER in this file!
   ========================================================================== */
window.CMS_CONFIG = Object.assign({
  PIN_BACKEND_URL: 'https://cms-pin-lock.zdbastawala.workers.dev',
  LICENSE_BACKEND_URL: 'https://cms-licensing.zdbastawala.workers.dev',
  GOOGLE_CLIENT_ID: '', // Optional override for isolated staging; empty uses production default
  PLAY_PRODUCTS: {
    monthly: 'cms_pro_monthly',
    yearly: 'cms_pro_yearly',
    lifetime: 'cms_pro_lifetime_v2'
  },
  PLAY_BASE_PLANS: {
    monthly: 'monthly-base',
    yearly: 'yearly-base'
  },
  ENTITLEMENT_PUBLIC_JWK: null,
  ENTITLEMENT_PUBLIC_JWKS: {
    ep1: {
      kty: 'EC',
      crv: 'P-256',
      x: 'Xb7g2CSXFf4STshd6GxhbIiRwxjjRB51zeurqf_xy8E',
      y: 'ZB7kksvdofYMiaVG2V8cm9yPMkpvszrycj4b2u43-qw',
      kid: 'ep1',
      key_ops: ['verify'],
      ext: true
    }
  }
}, window.CMS_CONFIG || {});
