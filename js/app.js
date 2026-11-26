(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});
  const VALID_TABS = ['pdf', 'video', 'docs', 'ytdlp', 'bgremove', 'imageresize', 'finance', 'inflation'];
  const ALLOWED_THEMES = ['dark', 'light', 'red', 'blue', 'yellow', 'green'];
  const THEME_STORAGE_KEY = 'yerelstudyo_theme';

  function initThemeSwitcher() {
    const themeBtns = document.querySelectorAll('.theme-btn[data-theme-choice]');

    function applyTheme(themeId, persist) {
      const target = ALLOWED_THEMES.includes(themeId) ? themeId : 'dark';
      document.documentElement.dataset.theme = target;

      themeBtns.forEach((btn) => {
        const isActive = btn.dataset.themeChoice === target;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });

      if (persist) {
        try {
          global.localStorage.setItem(THEME_STORAGE_KEY, target);
        } catch (_) {}
      }
    }

    themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.themeChoice, true);
      });
    });

    const initialTheme = document.documentElement.dataset.theme || 'dark';
    applyTheme(initialTheme, false);
  }

  function initApp() {
    initThemeSwitcher();

    const tabBtns = document.querySelectorAll('.app-tab[data-tab]');
    const panels = {
      pdf: document.getElementById('panel-pdf'),
      video: document.getElementById('panel-video'),
      docs: document.getElementById('panel-docs'),
      ytdlp: document.getElementById('panel-ytdlp'),
      bgremove: document.getElementById('panel-bgremove'),
      imageresize: document.getElementById('panel-imageresize'),
      finance: document.getElementById('panel-finance'),
      inflation: document.getElementById('panel-inflation')
    };

    if (OmniTools.PdfSplitter) OmniTools.PdfSplitter.init();
    if (OmniTools.VideoConverter) OmniTools.VideoConverter.init();
    if (OmniTools.DocConverter) OmniTools.DocConverter.init();
    if (OmniTools.YtDlpBuilder) OmniTools.YtDlpBuilder.init();
    if (OmniTools.BgRemover) OmniTools.BgRemover.init();
    if (OmniTools.ImageResizer) OmniTools.ImageResizer.init();
    if (OmniTools.FinanceCalc) OmniTools.FinanceCalc.init();
    if (OmniTools.InflationPage) OmniTools.InflationPage.init();

    function activateTab(tabId, updateHash, isUserClick) {
      const target = VALID_TABS.includes(tabId) ? tabId : 'pdf';

      tabBtns.forEach((btn) => {
        const isActive = btn.dataset.tab === target;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      });

      VALID_TABS.forEach((id) => {
        if (panels[id]) {
          panels[id].classList.toggle('hidden', id !== target);
        }
      });

      if (updateHash && global.history && global.history.replaceState) {
        global.history.replaceState(null, '', `#${target}`);
      }

      if (target === 'video' && OmniTools.VideoConverter) {
        OmniTools.VideoConverter.ensureLoaded().catch(() => {
          // UI inside video-converter already surfaces retry controls & error message
        });
      }

      if (target === 'inflation' && isUserClick && OmniTools.InflationPage) {
        OmniTools.InflationPage.onTabClick();
      }
    }

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activateTab(btn.dataset.tab, true, true);
      });
    });

    global.addEventListener('hashchange', () => {
      const hashTab = (global.location.hash || '').replace(/^#/, '');
      if (VALID_TABS.includes(hashTab)) {
        activateTab(hashTab, false, false);
      }
    });

    const initialHash = (global.location.hash || '').replace(/^#/, '');
    activateTab(VALID_TABS.includes(initialHash) ? initialHash : 'pdf', false, false);
  }

  document.addEventListener('DOMContentLoaded', initApp);
})(window);
