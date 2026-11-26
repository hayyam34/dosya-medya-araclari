(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const TCMB_INFLATION_URL =
    'https://herkesicin.tcmb.gov.tr/wps/wcm/connect/ekonomi/hie/icerik/enflasyon+hesaplayici';
  const AUTO_OPEN_KEY = 'yerelstudyo_inflation_autoopen';

  const currencyFormatter = new Intl.NumberFormat('tr-TR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  function formatTL(val) {
    return `${currencyFormatter.format(Number.isFinite(val) ? val : 0)} ₺`;
  }

  let autoOpenChkRef = null;

  function openTcmbUrl() {
    const Utils = OmniTools.Utils;
    const win = global.open(TCMB_INFLATION_URL, '_blank', 'noopener,noreferrer');
    if (!win && Utils) {
      Utils.showToast('Tarayıcı yeni sekmeyi engelledi; sayfadaki "TCMB Enflasyon Hesaplayıcı\'yı Aç" düğmesine tıklayabilirsiniz.', 'warning');
    }
  }

  function onTabClick() {
    if (autoOpenChkRef && autoOpenChkRef.checked) {
      openTcmbUrl();
    }
  }

  function init() {
    const Utils = OmniTools.Utils;

    const openWindowBtn = document.getElementById('inf-open-window-btn');
    const copyLinkBtn = document.getElementById('inf-copy-link-btn');
    const autoOpenChk = document.getElementById('inf-auto-open-chk');

    const amountEl = document.getElementById('inf-amount');
    const rateEl = document.getElementById('inf-rate');
    const yearsEl = document.getElementById('inf-years');
    const futureEl = document.getElementById('inf-future-nominal');
    const powerEl = document.getElementById('inf-purchasing-power');
    const cumulativeEl = document.getElementById('inf-cumulative-rate');

    autoOpenChkRef = autoOpenChk;

    if (autoOpenChk) {
      try {
        const saved = global.localStorage.getItem(AUTO_OPEN_KEY);
        autoOpenChk.checked = saved !== 'false';
      } catch (_) {
        autoOpenChk.checked = true;
      }

      autoOpenChk.addEventListener('change', () => {
        try {
          global.localStorage.setItem(AUTO_OPEN_KEY, String(autoOpenChk.checked));
        } catch (_) {}
      });
    }

    if (openWindowBtn) {
      openWindowBtn.addEventListener('click', () => {
        global.open(
          TCMB_INFLATION_URL,
          'tcmbEnflasyon',
          'noopener,noreferrer,width=1120,height=800'
        );
      });
    }

    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', async () => {
        const ok = await Utils.copyToClipboard(TCMB_INFLATION_URL);
        if (ok) {
          Utils.showToast('TCMB enflasyon hesaplayıcı bağlantısı kopyalandı.', 'success');
        }
      });
    }

    function updateQuickCalc() {
      if (!amountEl || !rateEl || !yearsEl) return;
      const amount = Math.max(0, Number(amountEl.value) || 0);
      const rate = Math.max(0, Number(rateEl.value) || 0) / 100;
      const years = Math.max(0, Number(yearsEl.value) || 0);

      const factor = Math.pow(1 + rate, years);
      const futureVal = amount * factor;
      const purchasingPower = factor > 0 ? amount / factor : amount;
      const cumulativePct = (factor - 1) * 100;

      if (futureEl) futureEl.textContent = formatTL(futureVal);
      if (powerEl) powerEl.textContent = formatTL(purchasingPower);
      if (cumulativeEl) cumulativeEl.textContent = `%${cumulativePct.toFixed(1)}`;
    }

    [amountEl, rateEl, yearsEl].forEach((el) => {
      if (el) el.addEventListener('input', updateQuickCalc);
    });

    updateQuickCalc();
  }

  OmniTools.InflationPage = {
    init,
    onTabClick,
    TCMB_INFLATION_URL
  };
})(window);
