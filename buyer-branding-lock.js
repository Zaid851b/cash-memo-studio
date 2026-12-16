/* ==========================================================================
   CASH MEMO STUDIO — BUYER HANDOFF & DEMO RESET HELPER (buyer-branding-lock.js)
   Modular Add-On (File #23)
   ========================================================================== */
(function () {
  'use strict';

  function byId(id) {
    return document.getElementById(id);
  }

  function injectBuyerHandoffResetBtn() {
    var accountCard = byId('setPanel_account');
    if (!accountCard || byId('buyerFreshHandoffBtn')) return;
    var innerCard = accountCard.querySelector('.settings-card');
    if (!innerCard) return;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'buyerFreshHandoffBtn';
    btn.className = 'btn btn-outline';
    btn.style.marginTop = '8px';
    btn.textContent = '✨ Reset Demo Memos (Keep Shop & Drive Setup)';
    btn.addEventListener('click', function () {
      if (!confirm('Kya aap sirf demo/purane memos aur catalog clear karna chahte hain (shop profile & drive setup safe rahega)?')) return;
      try {
        localStorage.removeItem('cashMemoStudio_Archive_v3');
        localStorage.removeItem('cashMemoStudio_DeletedMemos_v3');
        localStorage.removeItem('cashMemoStudio_ItemCatalog_v1');
        localStorage.removeItem('cashMemoStudio_PartyDirectory_v1');
      } catch (e) {}
      alert('✅ Demo memos & catalog clear ho gaye! Shop profile aur Drive setup safe hai.');
      window.location.reload();
    });

    innerCard.appendChild(btn);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', injectBuyerHandoffResetBtn);
  } else {
    injectBuyerHandoffResetBtn();
  }
})();
