(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const DIR_STORAGE_KEY = 'yerelstudyo_ytdlp_dir';

  const OPTIONS = {
    video: {
      formats: [
        { value: 'mp4', label: 'MP4 (Evrensel Video)' },
        { value: 'mkv', label: 'MKV (Matroska)' },
        { value: 'webm', label: 'WEBM (Açık Format)' }
      ],
      qualities: [
        { value: 'best', label: 'En İyi Kalite (Maksimum Çözünürlük)' },
        { value: '1080', label: '1080p Full HD' },
        { value: '720', label: '720p HD' },
        { value: '480', label: '480p SD' }
      ]
    },
    audio: {
      formats: [
        { value: 'mp3', label: 'MP3 (Evrensel Ses)' },
        { value: 'm4a', label: 'M4A (AAC Ses)' },
        { value: 'wav', label: 'WAV (Kayıpsız PCM)' },
        { value: 'flac', label: 'FLAC (Kayıpsız Arşiv)' }
      ],
      qualities: [
        { value: '0', label: 'En İyi Kalite (0 - VBR)' },
        { value: '2', label: 'Yüksek Kalite (2)' },
        { value: '5', label: 'Orta Boyut / Kalite (5)' }
      ]
    }
  };

  function detectDefaultOs() {
    const ua = (global.navigator && global.navigator.userAgent) || '';
    if (/Macintosh|Mac OS X/i.test(ua)) return 'macos';
    if (/Linux/i.test(ua) && !/Android/i.test(ua)) return 'linux';
    return 'win-ps';
  }

  function quoteDoubleToken(token) {
    return `"${String(token).replace(/"/g, '\\"')}"`;
  }

  function quotePsSingleToken(token) {
    return `'${String(token).replace(/'/g, "''")}'`;
  }

  function formatArgsStandard(tokens) {
    return tokens.map((t) => (/[\s\[\]<>&|;$"]/.test(t) ? quoteDoubleToken(t) : t)).join(' ');
  }

  function formatArgsPsSingle(tokens) {
    return tokens.map((t) => (/[\s\[\]<>&|;$'"=]/.test(t) ? quotePsSingleToken(t) : t)).join(' ');
  }

  /**
   * Build interactive or fixed-path yt-dlp command for the selected OS/mode.
   */
  function buildYtDlpCommand({ mediaType, format, quality, noPlaylist, subs, dirMode, osChoice, saveDir, url }) {
    const cleanUrl = (url || '').trim().replace(/"/g, '') || 'URL';
    const coreArgs = [];

    if (mediaType === 'video') {
      const ext = format || 'mp4';
      const q = quality || 'best';
      const formatFilter =
        q === 'best'
          ? 'bestvideo+bestaudio/best'
          : `bestvideo[height<=${q}]+bestaudio/best[height<=${q}]`;
      coreArgs.push('-f', formatFilter, '--merge-output-format', ext);
    } else {
      const ext = format || 'mp3';
      const q = quality || '0';
      coreArgs.push('-x', '--audio-format', ext, '--audio-quality', q);
    }

    if (noPlaylist) {
      coreArgs.push('--no-playlist');
    }
    if (subs) {
      coreArgs.push('--write-subs', '--sub-lang', 'tr,en');
    }

    if (dirMode === 'cwd') {
      return `yt-dlp ${formatArgsStandard(coreArgs)} ${quoteDoubleToken(cleanUrl)}`;
    }

    if (dirMode === 'custom') {
      const cleanDir = (saveDir || '').trim().replace(/"/g, '');
      const dirPart = cleanDir ? ` -P ${quoteDoubleToken(cleanDir)}` : '';
      return `yt-dlp${dirPart} ${formatArgsStandard(coreArgs)} ${quoteDoubleToken(cleanUrl)}`;
    }

    // dirMode === 'ask'
    if (osChoice === 'win-cmd') {
      const psInner = `Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='Kaydedilecek klasoru secin'; if($d.ShowDialog() -eq 'OK'){ yt-dlp -P $d.SelectedPath ${formatArgsPsSingle(coreArgs)} ${quotePsSingleToken(cleanUrl)} }`;
      return `powershell -NoProfile -STA -Command "${psInner}"`;
    }

    if (osChoice === 'macos') {
      return `DIR=$(osascript -e 'POSIX path of (choose folder with prompt "Kaydedilecek klasoru secin")') && yt-dlp -P "$DIR" ${formatArgsStandard(coreArgs)} ${quoteDoubleToken(cleanUrl)}`;
    }

    if (osChoice === 'linux') {
      return `DIR=$(zenity --file-selection --directory --title="Kaydedilecek klasoru secin" 2>/dev/null || (read -rp "Kaydedilecek klasor yolu: " p && echo "$p")) && [ -n "$DIR" ] && yt-dlp -P "$DIR" ${formatArgsStandard(coreArgs)} ${quoteDoubleToken(cleanUrl)}`;
    }

    // Default: win-ps (PowerShell)
    return `Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description="Kaydedilecek klasoru secin"; if($d.ShowDialog() -eq "OK"){ yt-dlp -P $d.SelectedPath ${formatArgsStandard(coreArgs)} ${quoteDoubleToken(cleanUrl)} }`;
  }

  function init() {
    const Utils = OmniTools.Utils;

    const urlInput = document.getElementById('ytdlp-url');
    const pasteBtn = document.getElementById('ytdlp-paste-btn');
    const clearBtn = document.getElementById('ytdlp-clear-btn');
    const typeBtns = document.querySelectorAll('.ytdlp-type-btn');
    const formatSelect = document.getElementById('ytdlp-format-select');
    const qualitySelect = document.getElementById('ytdlp-quality-select');
    const noPlaylistChk = document.getElementById('ytdlp-opt-no-playlist');
    const subsChk = document.getElementById('ytdlp-opt-subs');

    const dirModeBtns = document.querySelectorAll('.ytdlp-dir-mode-btn');
    const askOptionsBox = document.getElementById('ytdlp-ask-options');
    const osSelect = document.getElementById('ytdlp-os-select');
    const customDirBox = document.getElementById('ytdlp-custom-dir-box');
    const saveDirInput = document.getElementById('ytdlp-save-dir');
    const dirPresets = document.querySelectorAll('.ytdlp-dir-preset');

    const commandOutput = document.getElementById('ytdlp-command-output');
    const copyBtn = document.getElementById('ytdlp-copy-btn');
    const saveScriptBtn = document.getElementById('ytdlp-save-script-btn');
    const installCopyBtns = document.querySelectorAll('.ytdlp-install-copy');

    if (!urlInput || !formatSelect || !qualitySelect || !commandOutput) return;

    const state = {
      mediaType: 'video', // 'video' | 'audio'
      dirMode: 'ask' // 'ask' | 'custom' | 'cwd'
    };

    if (osSelect) {
      osSelect.value = detectDefaultOs();
    }

    if (saveDirInput) {
      try {
        const savedDir = global.localStorage.getItem(DIR_STORAGE_KEY);
        if (savedDir) saveDirInput.value = savedDir;
      } catch (_) {}
    }

    function populateDropdowns() {
      const cfg = OPTIONS[state.mediaType];

      formatSelect.innerHTML = '';
      cfg.formats.forEach((opt) => {
        const el = document.createElement('option');
        el.value = opt.value;
        el.textContent = opt.label;
        formatSelect.appendChild(el);
      });

      qualitySelect.innerHTML = '';
      cfg.qualities.forEach((opt) => {
        const el = document.createElement('option');
        el.value = opt.value;
        el.textContent = opt.label;
        qualitySelect.appendChild(el);
      });

      syncAudioLosslessState();
    }

    function syncAudioLosslessState() {
      if (state.mediaType === 'audio') {
        const isLossless = formatSelect.value === 'wav' || formatSelect.value === 'flac';
        qualitySelect.disabled = isLossless;
        if (isLossless) {
          qualitySelect.value = '0';
        }
      } else {
        qualitySelect.disabled = false;
      }
    }

    function syncDirModeUI() {
      if (askOptionsBox) {
        askOptionsBox.classList.toggle('hidden', state.dirMode !== 'ask');
      }
      if (customDirBox) {
        customDirBox.classList.toggle('hidden', state.dirMode !== 'custom');
      }
    }

    function getCurrentParams(overrideMode, overrideOs) {
      return {
        mediaType: state.mediaType,
        format: formatSelect.value,
        quality: qualitySelect.value,
        noPlaylist: Boolean(noPlaylistChk && noPlaylistChk.checked),
        subs: Boolean(subsChk && subsChk.checked),
        dirMode: overrideMode || state.dirMode,
        osChoice: overrideOs || (osSelect ? osSelect.value : 'win-ps'),
        saveDir: saveDirInput ? saveDirInput.value : '',
        url: urlInput.value
      };
    }

    function updateCommand() {
      syncAudioLosslessState();
      commandOutput.textContent = buildYtDlpCommand(getCurrentParams());
    }

    typeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mediaType = btn.dataset.ytdlpType === 'audio' ? 'audio' : 'video';
        typeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        populateDropdowns();
        updateCommand();
      });
    });

    dirModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.ytdlpDirMode;
        state.dirMode = ['ask', 'custom', 'cwd'].includes(mode) ? mode : 'ask';
        dirModeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        syncDirModeUI();
        updateCommand();
      });
    });

    dirPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!saveDirInput) return;
        saveDirInput.value = btn.dataset.dir || '';
        try {
          global.localStorage.setItem(DIR_STORAGE_KEY, saveDirInput.value);
        } catch (_) {}
        updateCommand();
      });
    });

    if (saveDirInput) {
      saveDirInput.addEventListener('input', () => {
        try {
          global.localStorage.setItem(DIR_STORAGE_KEY, saveDirInput.value);
        } catch (_) {}
        updateCommand();
      });
    }

    if (osSelect) osSelect.addEventListener('change', updateCommand);
    urlInput.addEventListener('input', updateCommand);
    formatSelect.addEventListener('change', updateCommand);
    qualitySelect.addEventListener('change', updateCommand);
    if (noPlaylistChk) noPlaylistChk.addEventListener('change', updateCommand);
    if (subsChk) subsChk.addEventListener('change', updateCommand);

    pasteBtn.addEventListener('click', async () => {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        Utils.showToast('Tarayıcı pano okuma izni vermiyor; Ctrl+V ile yapıştırabilirsiniz.', 'warning');
        urlInput.focus();
        return;
      }
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          urlInput.value = text.trim();
          updateCommand();
          Utils.showToast('Bağlantı yapıştırıldı.', 'success');
        }
      } catch (_) {
        Utils.showToast('Pano izni reddedildi; bağlantıyı Ctrl+V ile yapıştırın.', 'warning');
        urlInput.focus();
      }
    });

    clearBtn.addEventListener('click', () => {
      urlInput.value = '';
      updateCommand();
      urlInput.focus();
    });

    copyBtn.addEventListener('click', async () => {
      const cmd = commandOutput.textContent || '';
      const ok = await Utils.copyToClipboard(cmd);
      if (ok) {
        const prev = copyBtn.textContent;
        copyBtn.textContent = 'Kopyalandı ✓';
        Utils.showToast('Terminal komutu panoya kopyalandı.', 'success');
        setTimeout(() => {
          copyBtn.textContent = prev;
        }, 1800);
      } else {
        Utils.showToast('Kopyalama başarısız oldu, komutu manuel seçip kopyalayın.', 'error');
      }
    });

    if (saveScriptBtn) {
      saveScriptBtn.addEventListener('click', async () => {
        const rawUrl = (urlInput.value || '').trim();
        if (!rawUrl) {
          Utils.showToast('Betik kaydetmeden önce lütfen bir video linki (URL) girin.', 'warning');
          urlInput.focus();
          return;
        }

        const osChoice = osSelect ? osSelect.value : 'win-ps';
        const isWindows = osChoice === 'win-ps' || osChoice === 'win-cmd';

        if (isWindows) {
          const cmdLine = buildYtDlpCommand(
            getCurrentParams(state.dirMode, state.dirMode === 'ask' ? 'win-cmd' : osChoice)
          ).replace(/%/g, '%%');
          const batContent = [
            '@echo off',
            'chcp 65001 >nul',
            cmdLine,
            'echo.',
            'pause',
            ''
          ].join('\r\n');
          await Utils.saveFileWithPrompt(batContent, 'video-indir.bat', 'text/plain;charset=utf-8');
        } else {
          const shLine = buildYtDlpCommand(getCurrentParams(state.dirMode, osChoice));
          const shContent = [
            '#!/usr/bin/env bash',
            'set -e',
            shLine,
            ''
          ].join('\n');
          await Utils.saveFileWithPrompt(shContent, 'video-indir.sh', 'text/x-shellscript;charset=utf-8');
        }
      });
    }

    installCopyBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const cmd = btn.dataset.copyCmd || '';
        const ok = await Utils.copyToClipboard(cmd);
        if (ok) {
          const prev = btn.textContent;
          btn.textContent = 'Kopyalandı ✓';
          Utils.showToast('Kurulum komutu kopyalandı.', 'success');
          setTimeout(() => {
            btn.textContent = prev;
          }, 1600);
        }
      });
    });

    populateDropdowns();
    syncDirModeUI();
    updateCommand();
  }

  OmniTools.YtDlpBuilder = {
    init,
    buildYtDlpCommand
  };
})(window);
