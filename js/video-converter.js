(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const CDN_BASES = [
    'https://cdn.jsdelivr.net/npm',
    'https://unpkg.com'
  ];

  const FORMAT_CONFIG = {
    convert: [
      {
        id: 'mp4',
        label: 'MP4 (H.264)',
        desc: 'Evrensel uyumluluk',
        ext: 'mp4',
        mime: 'video/mp4',
        hint: 'H.264 + AAC kodekleri ile tüm cihazlarda ve tarayıcılarda oynatılabilir MP4 üretir.',
        buildArgs: (inName, outName) => [
          '-i', inName,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '26',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-movflags', '+faststart',
          outName
        ]
      },
      {
        id: 'mkv',
        label: 'MKV (H.264)',
        desc: 'Matroska kapsayıcı',
        ext: 'mkv',
        mime: 'video/x-matroska',
        hint: 'H.264 video ve 192 kbps AAC ses akışlarını yüksek uyumlu Matroska (MKV) kapsayıcısına dönüştürür.',
        buildArgs: (inName, outName) => [
          '-i', inName,
          '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v', 'libx264',
          '-preset', 'ultrafast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac',
          '-b:a', '192k',
          outName
        ]
      },
      {
        id: 'webm',
        label: 'WEBM (VP8)',
        desc: 'Web odaklı açık format',
        ext: 'webm',
        mime: 'video/webm',
        hint: 'VP8 + Vorbis kullanarak web için optimize edilmiş WEBM dosyası oluşturur.',
        buildArgs: (inName, outName) => [
          '-i', inName,
          '-c:v', 'libvpx',
          '-b:v', '1M',
          '-deadline', 'realtime',
          '-cpu-used', '5',
          '-c:a', 'libvorbis',
          outName
        ]
      },
      {
        id: 'gif',
        label: 'GIF (Animasyon)',
        desc: 'Sessiz döngüsel görsel',
        ext: 'gif',
        mime: 'image/gif',
        hint: '12 FPS ve 480px genişlikte yüksek kaliteli renk paletli animasyonlu GIF oluşturur.',
        buildArgs: (inName, outName) => [
          '-i', inName,
          '-vf', 'fps=12,scale=480:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
          '-loop', '0',
          outName
        ]
      }
    ],
    audio: [
      {
        id: 'mp3',
        label: 'MP3 Ses',
        desc: 'Yüksek kalite (~192 kbps)',
        ext: 'mp3',
        mime: 'audio/mpeg',
        hint: 'Videodaki ses kanalını LAME MP3 kodlayıcısı ile yüksek kaliteli MP3 dosyasına ayırır.',
        buildArgs: (inName, outName) => ['-i', inName, '-vn', '-c:a', 'libmp3lame', '-q:a', '2', outName]
      },
      {
        id: 'wav',
        label: 'WAV Ses',
        desc: 'Kayıpsız PCM',
        ext: 'wav',
        mime: 'audio/wav',
        hint: 'Sıkıştırmasız, düzenleme programlarına hazır 16-bit PCM WAV ses dosyası çıkarır.',
        buildArgs: (inName, outName) => ['-i', inName, '-vn', '-c:a', 'pcm_s16le', outName]
      },
      {
        id: 'm4a',
        label: 'M4A (AAC)',
        desc: 'Modern mobil format',
        ext: 'm4a',
        mime: 'audio/mp4',
        hint: 'Apple ve modern mobil cihazlarla tam uyumlu 192 kbps AAC ses dosyası üretir.',
        buildArgs: (inName, outName) => ['-i', inName, '-vn', '-c:a', 'aac', '-b:a', '192k', outName]
      }
    ]
  };

  let initialized = false;
  let loadPromise = null;
  let ffmpegInstance = null;

  const state = {
    engineStatus: 'idle', // idle | loading | ready | error
    selectedFile: null,
    mode: 'convert',
    formatId: 'mp4',
    isBusy: false,
    logs: [],
    resultBlob: null,
    resultFilename: '',
    resultMime: '',
    resultPreviewUrl: null
  };

  let els = {};

  function appendLog(line) {
    if (!line) return;
    state.logs.push(line);
    if (state.logs.length > 150) {
      state.logs = state.logs.slice(-150);
    }
    if (els.logOutput) {
      els.logOutput.textContent = state.logs.join('\n');
      els.logOutput.scrollTop = els.logOutput.scrollHeight;
    }
  }

  function setEngineBadge(status, statusText) {
    state.engineStatus = status;
    const badge = els.engineBadge;
    const textEl = els.engineStatusText;
    const dot = els.tabDot;

    if (badge) {
      const styles = {
        idle: 'bg-slate-700/60 text-slate-300',
        loading: 'bg-amber-500/20 text-amber-300',
        ready: 'bg-emerald-500/20 text-emerald-300',
        error: 'bg-rose-500/20 text-rose-300'
      };
      const labels = {
        idle: 'Motor Bekleniyor',
        loading: 'Motor Yükleniyor...',
        ready: 'Motor Hazır',
        error: 'Yükleme Hatası'
      };
      badge.className = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${styles[status] || styles.idle}`;
      badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-current"></span><span>${labels[status] || labels.idle}</span>`;
    }

    if (dot) {
      const dotColors = {
        idle: 'bg-slate-500',
        loading: 'bg-amber-400 animate-pulse',
        ready: 'bg-emerald-400',
        error: 'bg-rose-400'
      };
      dot.className = `w-2 h-2 rounded-full shrink-0 ${dotColors[status] || dotColors.idle}`;
    }

    if (textEl && statusText) {
      textEl.textContent = statusText;
    }
  }

  function loadScriptOnce(url) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[data-ffmpeg-src="${url}"]`);
      if (existing && global.FFmpegWASM) {
        resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = url;
      script.async = true;
      script.dataset.ffmpegSrc = url;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        reject(new Error(`Script yüklenemedi: ${url}`));
      };
      document.head.appendChild(script);
    });
  }

  async function fetchToBlobURL(url, mimeType, onChunk) {
    const resp = await fetch(url);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} (${url})`);
    }

    if (!resp.body || typeof resp.body.getReader !== 'function') {
      const blob = await resp.blob();
      if (onChunk) onChunk(blob.size, blob.size);
      return URL.createObjectURL(new Blob([blob], { type: mimeType }));
    }

    const totalHeader = parseInt(resp.headers.get('Content-Length') || '0', 10);
    const reader = resp.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (onChunk) onChunk(received, totalHeader);
    }

    const blob = new Blob(chunks, { type: mimeType });
    return URL.createObjectURL(blob);
  }

  async function loadWithCdnBase(base) {
    const Utils = OmniTools.Utils;

    if (!global.FFmpegWASM) {
      if (els.engineProgressText) {
        els.engineProgressText.textContent = 'FFmpeg arayüz betiği indiriliyor...';
      }
      await loadScriptOnce(`${base}/@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg.js`);
    }

    if (!global.FFmpegWASM || !global.FFmpegWASM.FFmpeg) {
      throw new Error('FFmpegWASM global nesnesi bulunamadı.');
    }

    const workerUrl = `${base}/@ffmpeg/ffmpeg@0.12.10/dist/umd/814.ffmpeg.js`;
    const coreUrl = `${base}/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.js`;
    const wasmUrl = `${base}/@ffmpeg/core@0.12.10/dist/esm/ffmpeg-core.wasm`;

    if (els.engineProgressBar) els.engineProgressBar.style.width = '5%';
    if (els.engineProgressText) els.engineProgressText.textContent = 'Worker ve çekirdek dosyaları hazırlanıyor...';

    const classWorkerURL = await fetchToBlobURL(workerUrl, 'text/javascript');
    if (els.engineProgressBar) els.engineProgressBar.style.width = '10%';

    const coreURL = await fetchToBlobURL(coreUrl, 'text/javascript');
    if (els.engineProgressBar) els.engineProgressBar.style.width = '15%';

    const wasmURL = await fetchToBlobURL(wasmUrl, 'application/wasm', (received, total) => {
      const pct = total > 0
        ? Math.min(96, 15 + Math.round((received / total) * 80))
        : Math.min(92, 15 + Math.round((received / (32 * 1024 * 1024)) * 75));
      if (els.engineProgressBar) els.engineProgressBar.style.width = `${pct}%`;
      if (els.engineProgressText) {
        const totalLabel = total > 0 ? ` / ${Utils.formatBytes(total)}` : '';
        els.engineProgressText.textContent = `WebAssembly çekirdeği indiriliyor: ${Utils.formatBytes(received)}${totalLabel}`;
      }
    });

    if (els.engineProgressBar) els.engineProgressBar.style.width = '98%';
    if (els.engineProgressText) els.engineProgressText.textContent = 'WebAssembly motoru başlatılıyor...';

    const instance = new global.FFmpegWASM.FFmpeg();
    instance.on('log', ({ message }) => {
      appendLog(message);
    });
    instance.on('progress', ({ progress }) => {
      if (!state.isBusy) return;
      const pct = Math.max(0, Math.min(100, Math.round((progress || 0) * 100)));
      if (els.progressBar) els.progressBar.style.width = `${pct}%`;
      if (els.progressPercent) els.progressPercent.textContent = `${pct}%`;
    });

    await instance.load({
      classWorkerURL,
      coreURL,
      wasmURL
    });

    return instance;
  }

  /**
   * Lazy-load FFmpeg.wasm single-threaded core only when the Video tab is opened.
   * Safe to call multiple times; returns the active promise or resolves immediately if ready.
   * @returns {Promise<object>}
   */
  function ensureLoaded() {
    if (ffmpegInstance && state.engineStatus === 'ready') {
      return Promise.resolve(ffmpegInstance);
    }
    if (loadPromise) {
      return loadPromise;
    }

    init();

    if (global.location.protocol === 'file:' && els.fileProtoBanner) {
      els.fileProtoBanner.classList.remove('hidden');
    }

    if (els.retryBtn) els.retryBtn.classList.add('hidden');
    if (els.engineProgressWrap) els.engineProgressWrap.classList.remove('hidden');
    setEngineBadge('loading', 'FFmpeg.wasm motoru indiriliyor (ilk açılışta ~31 MB)...');

    loadPromise = (async () => {
      let lastError = null;
      for (const base of CDN_BASES) {
        try {
          const instance = await loadWithCdnBase(base);
          ffmpegInstance = instance;
          if (els.engineProgressBar) els.engineProgressBar.style.width = '100%';
          if (els.engineProgressWrap) els.engineProgressWrap.classList.add('hidden');
          setEngineBadge('ready', 'Tek iş parçacıklı FFmpeg.wasm motoru kullanıma hazır (SharedArrayBuffer gerekmez).');
          return instance;
        } catch (err) {
          lastError = err;
          appendLog(`[CDN Hatası - ${base}]: ${err && err.message ? err.message : String(err)}`);
        }
      }

      loadPromise = null;
      const msg = lastError && lastError.message ? lastError.message : 'Motor yüklenemedi.';
      setEngineBadge('error', `FFmpeg yüklenemedi: ${msg}`);
      if (els.retryBtn) els.retryBtn.classList.remove('hidden');
      throw lastError || new Error(msg);
    })();

    return loadPromise;
  }

  function getSelectedFormatConfig() {
    const list = FORMAT_CONFIG[state.mode] || FORMAT_CONFIG.convert;
    return list.find((item) => item.id === state.formatId) || list[0];
  }

  function renderFormatOptions() {
    const list = FORMAT_CONFIG[state.mode] || FORMAT_CONFIG.convert;
    if (!list.some((item) => item.id === state.formatId)) {
      state.formatId = list[0].id;
    }

    els.formatOptions.className = state.mode === 'convert'
      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'
      : 'grid grid-cols-1 sm:grid-cols-3 gap-3';

    els.formatOptions.innerHTML = '';
    list.forEach((item) => {
      const isSelected = item.id === state.formatId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `rounded-xl border p-3.5 text-left transition-all ${
        isSelected
          ? 'border-indigo-500 bg-indigo-500/15 shadow-sm'
          : 'border-white/10 bg-slate-900/60 hover:border-white/25'
      }`;
      btn.innerHTML = `
        <span class="block text-sm font-semibold text-white">${item.label}</span>
        <span class="block text-xs text-slate-400 mt-0.5">${item.desc}</span>
      `;
      btn.addEventListener('click', () => {
        if (state.isBusy) return;
        state.formatId = item.id;
        renderFormatOptions();
      });
      els.formatOptions.appendChild(btn);
    });

    const active = getSelectedFormatConfig();
    if (els.formatHint && active) {
      els.formatHint.textContent = active.hint;
    }
  }

  function clearResult() {
    if (state.resultPreviewUrl) {
      URL.revokeObjectURL(state.resultPreviewUrl);
      state.resultPreviewUrl = null;
    }
    state.resultBlob = null;
    state.resultFilename = '';
    state.resultMime = '';
    if (els.resultBox) els.resultBox.classList.add('hidden');
    if (els.resultNote) {
      els.resultNote.classList.add('hidden');
      els.resultNote.textContent = '';
    }
    if (els.resultPreview) els.resultPreview.innerHTML = '';
  }

  function showError(msg) {
    if (els.errorText) els.errorText.textContent = msg;
    if (els.errorBox) els.errorBox.classList.remove('hidden');
  }

  function hideError() {
    if (els.errorBox) els.errorBox.classList.add('hidden');
    if (els.errorText) els.errorText.textContent = '';
  }

  function handleVideoFile(files) {
    const Utils = OmniTools.Utils;
    if (state.isBusy) return;
    const file = files && files[0];
    if (!file) return;

    const ext = Utils.getExtension(file.name);
    const allowedExts = ['mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'flv', 'wmv', 'ts', '3gp', 'ogv'];
    if (!file.type.startsWith('video/') && !allowedExts.includes(ext)) {
      Utils.showToast('Lütfen geçerli bir video dosyası seçin.', 'error');
      return;
    }

    hideError();
    clearResult();
    state.selectedFile = file;

    els.fileName.textContent = file.name;
    els.fileSize.textContent = Utils.formatBytes(file.size);
    if (file.size > 250 * 1024 * 1024) {
      els.ramWarning.classList.remove('hidden');
    } else {
      els.ramWarning.classList.add('hidden');
    }

    els.dropzone.classList.add('hidden');
    els.fileInfo.classList.remove('hidden');
    els.controls.classList.remove('hidden');
  }

  async function runConversion() {
    const Utils = OmniTools.Utils;
    if (state.isBusy || !state.selectedFile) return;

    hideError();
    clearResult();

    let ff;
    try {
      els.convertBtn.disabled = true;
      ff = await ensureLoaded();
    } catch (err) {
      els.convertBtn.disabled = false;
      showError(`FFmpeg motoru hazır değil: ${err && err.message ? err.message : 'Yükleme başarısız.'}`);
      return;
    }

    const file = state.selectedFile;
    const fmt = getSelectedFormatConfig();
    const inExt = Utils.getExtension(file.name) || 'mp4';
    const safeBase = Utils.sanitizeFilename(Utils.getBaseName(file.name));
    const inName = `input_${Date.now()}.${inExt}`;
    const outName = `output_${Date.now()}.${fmt.ext}`;
    const downloadName = `${safeBase}.${fmt.ext}`;

    state.isBusy = true;
    state.logs = [];
    if (els.logOutput) els.logOutput.textContent = 'İşlem başlatılıyor...';
    els.progressBox.classList.remove('hidden');
    els.progressBar.style.width = '0%';
    els.progressPercent.textContent = '0%';
    els.progressLabel.textContent = `${fmt.label} formatına dönüştürülüyor...`;

    try {
      const inputBuffer = new Uint8Array(await file.arrayBuffer());
      await ff.writeFile(inName, inputBuffer);

      const args = fmt.buildArgs(inName, outName);
      appendLog(`$ ffmpeg ${args.join(' ')}`);

      const exitCode = await ff.exec(args);
      if (exitCode !== 0) {
        const tail = state.logs.slice(-8).join(' ');
        if (/does not contain any stream/i.test(tail) || /Output file does not contain/i.test(tail)) {
          throw new Error('Bu video dosyasında çıkarılabilir bir ses kanalı bulunamadı.');
        }
        throw new Error(`FFmpeg işlemi hata kodu (${exitCode}) ile sonlandı. Ayrıntılar için işlem günlüğünü inceleyin.`);
      }

      const outData = await ff.readFile(outName);
      const outBlob = new Blob([outData], { type: fmt.mime });

      els.progressBar.style.width = '100%';
      els.progressPercent.textContent = '100%';
      els.progressLabel.textContent = 'Dönüştürme tamamlandı!';

      state.resultBlob = outBlob;
      state.resultFilename = downloadName;
      state.resultMime = fmt.mime;
      state.resultPreviewUrl = URL.createObjectURL(outBlob);

      els.resultMeta.textContent = `${downloadName} • ${Utils.formatBytes(outBlob.size)}`;
      els.resultPreview.innerHTML = '';

      if (els.resultNote) {
        if (fmt.id === 'mkv') {
          els.resultNote.textContent = 'Not: Tarayıcıların çoğu MKV oynatmayı yerleşik olarak desteklemez. Dosyayı kaydedip VLC vb. bir oynatıcı ile açabilirsiniz.';
          els.resultNote.classList.remove('hidden');
        } else {
          els.resultNote.classList.add('hidden');
          els.resultNote.textContent = '';
        }
      }

      if (fmt.mime.startsWith('video/')) {
        const videoEl = document.createElement('video');
        videoEl.controls = true;
        videoEl.className = 'max-h-72 rounded-lg w-full';
        videoEl.src = state.resultPreviewUrl;
        els.resultPreview.appendChild(videoEl);
      } else if (fmt.mime.startsWith('audio/')) {
        const audioEl = document.createElement('audio');
        audioEl.controls = true;
        audioEl.className = 'w-full';
        audioEl.src = state.resultPreviewUrl;
        els.resultPreview.appendChild(audioEl);
      } else if (fmt.mime === 'image/gif') {
        const imgEl = document.createElement('img');
        imgEl.alt = downloadName;
        imgEl.className = 'max-h-72 rounded-lg';
        imgEl.src = state.resultPreviewUrl;
        els.resultPreview.appendChild(imgEl);
      }

      els.resultBox.classList.remove('hidden');
      Utils.showToast(`${downloadName} dönüştürüldü.`, 'success');
      await Utils.saveFileWithPrompt(outBlob, downloadName, fmt.mime);
    } catch (err) {
      const msg = err && err.message ? err.message : 'Dönüştürme sırasında beklenmeyen bir hata oluştu.';
      showError(msg);
      Utils.showToast('Video dönüştürme başarısız oldu.', 'error');
    } finally {
      try { await ff.deleteFile(inName); } catch (_) {}
      try { await ff.deleteFile(outName); } catch (_) {}
      state.isBusy = false;
      els.convertBtn.disabled = false;
    }
  }

  function init() {
    if (initialized) return;
    initialized = true;

    const Utils = OmniTools.Utils;

    els = {
      tabDot: document.getElementById('video-tab-dot'),
      fileProtoBanner: document.getElementById('video-file-protocol-banner'),
      engineBadge: document.getElementById('video-engine-badge'),
      engineStatusText: document.getElementById('video-engine-status-text'),
      engineProgressWrap: document.getElementById('video-engine-progress-wrap'),
      engineProgressBar: document.getElementById('video-engine-progress-bar'),
      engineProgressText: document.getElementById('video-engine-progress-text'),
      retryBtn: document.getElementById('video-engine-retry-btn'),

      dropzone: document.getElementById('video-dropzone'),
      fileInput: document.getElementById('video-file-input'),
      fileInfo: document.getElementById('video-file-info'),
      fileName: document.getElementById('video-file-name'),
      fileSize: document.getElementById('video-file-size'),
      ramWarning: document.getElementById('video-ram-warning'),
      changeBtn: document.getElementById('video-change-btn'),

      controls: document.getElementById('video-controls'),
      modeButtons: document.querySelectorAll('.video-mode-btn'),
      formatOptions: document.getElementById('video-format-options'),
      formatHint: document.getElementById('video-format-hint'),
      convertBtn: document.getElementById('video-convert-btn'),

      progressBox: document.getElementById('video-progress-box'),
      progressLabel: document.getElementById('video-progress-label'),
      progressPercent: document.getElementById('video-progress-percent'),
      progressBar: document.getElementById('video-progress-bar'),

      errorBox: document.getElementById('video-error-box'),
      errorText: document.getElementById('video-error-text'),

      resultBox: document.getElementById('video-result-box'),
      resultMeta: document.getElementById('video-result-meta'),
      resultNote: document.getElementById('video-result-note'),
      resultPreview: document.getElementById('video-result-preview'),
      resultDownloadBtn: document.getElementById('video-result-download-btn'),
      logOutput: document.getElementById('video-log-output')
    };

    if (!els.dropzone || !els.fileInput) return;

    Utils.bindDropZone(els.dropzone, els.fileInput, handleVideoFile, { multiple: false });

    els.changeBtn.addEventListener('click', () => {
      if (state.isBusy) return;
      state.selectedFile = null;
      els.fileInfo.classList.add('hidden');
      els.controls.classList.add('hidden');
      els.progressBox.classList.add('hidden');
      els.dropzone.classList.remove('hidden');
      hideError();
      clearResult();
    });

    els.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.isBusy) return;
        state.mode = btn.dataset.videoMode === 'audio' ? 'audio' : 'convert';
        els.modeButtons.forEach((b) => b.classList.toggle('active', b === btn));
        renderFormatOptions();
      });
    });

    els.retryBtn.addEventListener('click', () => {
      loadPromise = null;
      ensureLoaded().catch(() => {});
    });

    els.convertBtn.addEventListener('click', runConversion);

    els.resultDownloadBtn.addEventListener('click', () => {
      if (state.resultBlob) {
        Utils.saveFileWithPrompt(state.resultBlob, state.resultFilename, state.resultMime);
      }
    });

    renderFormatOptions();
  }

  OmniTools.VideoConverter = {
    init,
    ensureLoaded
  };
})(window);
