(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const TRANSFORMERS_CDNS = [
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/dist/transformers.min.js',
    'https://unpkg.com/@huggingface/transformers@3.4.0/dist/transformers.min.js'
  ];

  let tfModulePromise = null;
  const loadedEngines = {}; // keyed by modelId

  function loadTransformersModule() {
    if (tfModulePromise) return tfModulePromise;

    tfModulePromise = (async () => {
      let lastErr = null;
      for (const url of TRANSFORMERS_CDNS) {
        try {
          const mod = await import(url);
          if (mod && mod.env) {
            mod.env.allowLocalModels = false;
          }
          return mod;
        } catch (err) {
          lastErr = err;
        }
      }
      tfModulePromise = null;
      throw lastErr || new Error('Transformers.js modülü yüklenemedi.');
    })();

    return tfModulePromise;
  }

  function init() {
    const Utils = OmniTools.Utils;

    const modelSelect = document.getElementById('bg-model-select');
    const statusBadge = document.getElementById('bg-status-badge');
    const statusText = document.getElementById('bg-status-text');
    const dropzone = document.getElementById('bg-dropzone');
    const fileInput = document.getElementById('bg-file-input');
    const workspace = document.getElementById('bg-workspace');
    const fileNameEl = document.getElementById('bg-file-name');
    const fileDimsEl = document.getElementById('bg-file-dims');
    const runBtn = document.getElementById('bg-run-btn');
    const changeBtn = document.getElementById('bg-change-btn');

    const progressBox = document.getElementById('bg-progress-box');
    const progressLabel = document.getElementById('bg-progress-label');
    const progressPercent = document.getElementById('bg-progress-percent');
    const progressBar = document.getElementById('bg-progress-bar');

    const errorBox = document.getElementById('bg-error-box');
    const errorText = document.getElementById('bg-error-text');

    const origPreview = document.getElementById('bg-orig-preview');
    const resultCanvas = document.getElementById('bg-result-canvas');
    const resultPlaceholder = document.getElementById('bg-result-placeholder');
    const exportControls = document.getElementById('bg-export-controls');
    const fillBtns = document.querySelectorAll('.bg-fill-btn');
    const customColorInput = document.getElementById('bg-custom-color');
    const exportFormatSelect = document.getElementById('bg-export-format');
    const saveBtn = document.getElementById('bg-save-btn');

    if (!dropzone || !fileInput) return;

    const state = {
      file: null,
      imageUrl: null,
      baseName: 'gorsel',
      width: 0,
      height: 0,
      cutoutCanvas: null, // transparent RGBA canvas produced by AI
      fillMode: 'transparent', // 'transparent' | '#ffffff' | '#000000' | 'custom'
      isBusy: false
    };

    function setBadge(kind, msg) {
      const palette = {
        idle: 'bg-slate-700/60 text-slate-300',
        loading: 'bg-amber-500/20 text-amber-300',
        ready: 'bg-emerald-500/20 text-emerald-300',
        error: 'bg-rose-500/20 text-rose-300'
      };
      const label = {
        idle: 'Hazır',
        loading: 'İşleniyor...',
        ready: 'Model Hazır',
        error: 'Hata'
      };
      statusBadge.className = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${palette[kind] || palette.idle}`;
      statusBadge.innerHTML = `<span class="w-2 h-2 rounded-full bg-current"></span><span>${label[kind] || 'Hazır'}</span>`;
      if (msg) statusText.textContent = msg;
    }

    function setProgress(pct, label) {
      const clamped = Math.max(0, Math.min(100, Math.round(pct)));
      progressBox.classList.remove('hidden');
      progressLabel.textContent = label || 'İşleniyor...';
      progressPercent.textContent = `${clamped}%`;
      progressBar.style.width = `${clamped}%`;
    }

    function hideError() {
      errorBox.classList.add('hidden');
      errorText.textContent = '';
    }

    function showError(msg) {
      errorText.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    function revokeImageUrl() {
      if (state.imageUrl) {
        URL.revokeObjectURL(state.imageUrl);
        state.imageUrl = null;
      }
    }

    function getActiveFillColor() {
      if (state.fillMode === 'transparent') return null;
      if (state.fillMode === 'custom') return customColorInput.value || '#6366f1';
      return state.fillMode;
    }

    function renderResultCanvas() {
      if (!state.cutoutCanvas) return;

      const w = state.cutoutCanvas.width;
      const h = state.cutoutCanvas.height;
      resultCanvas.width = w;
      resultCanvas.height = h;
      const ctx = resultCanvas.getContext('2d');
      ctx.clearRect(0, 0, w, h);

      const fill = getActiveFillColor();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, w, h);
      } else if (exportFormatSelect.value === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }

      ctx.drawImage(state.cutoutCanvas, 0, 0);
      resultCanvas.classList.remove('hidden');
      resultPlaceholder.classList.add('hidden');
      exportControls.classList.remove('hidden');
    }

    async function getEngine(modelId) {
      if (loadedEngines[modelId]) {
        return loadedEngines[modelId];
      }

      setBadge('loading', `${modelId} yapay zeka modeli yükleniyor...`);
      setProgress(5, 'AI kütüphanesi (Transformers.js) yükleniyor...');

      const mod = await loadTransformersModule();
      const fileProgressMap = {};

      function onProgress(info) {
        if (!info) return;
        if (info.status === 'progress' && info.file) {
          const pct = info.total ? (info.loaded / info.total) * 100 : (info.progress || 0);
          fileProgressMap[info.file] = pct;
          const vals = Object.values(fileProgressMap);
          const avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
          setProgress(10 + avg * 0.7, `Model indiriliyor (${info.file.split('/').pop()})...`);
        } else if (info.status === 'ready') {
          setProgress(82, 'Model başlatıldı, görsel işleniyor...');
        }
      }

      if (modelId === 'Xenova/modnet') {
        const segmenter = await mod.pipeline('background-removal', 'Xenova/modnet', {
          dtype: 'q8',
          progress_callback: onProgress
        });
        loadedEngines[modelId] = { kind: 'pipeline', segmenter, mod };
      } else {
        const model = await mod.AutoModel.from_pretrained('briaai/RMBG-1.4', {
          config: { model_type: 'custom' },
          dtype: 'q8',
          progress_callback: onProgress
        });
        const processor = await mod.AutoProcessor.from_pretrained('briaai/RMBG-1.4', {
          config: {
            do_normalize: true,
            do_pad: false,
            do_rescale: true,
            do_resize: true,
            image_mean: [0.5, 0.5, 0.5],
            feature_extractor_type: 'ImageFeatureExtractor',
            image_std: [1, 1, 1],
            resample: 2,
            rescale_factor: 0.00392156862745098,
            size: { width: 1024, height: 1024 }
          }
        });
        loadedEngines[modelId] = { kind: 'rmbg', model, processor, mod };
      }

      setBadge('ready', `${modelId} tarayıcı önbelleğine alındı ve kullanıma hazır.`);
      return loadedEngines[modelId];
    }

    async function handleFileSelection(files) {
      if (state.isBusy) return;
      const file = files && files[0];
      if (!file) return;

      const ext = Utils.getExtension(file.name);
      if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext) && !file.type.startsWith('image/')) {
        Utils.showToast('Lütfen JPG, PNG veya WEBP formatında bir fotoğraf seçin.', 'error');
        return;
      }

      hideError();
      revokeImageUrl();
      state.cutoutCanvas = null;
      resultCanvas.classList.add('hidden');
      resultPlaceholder.classList.remove('hidden');
      exportControls.classList.add('hidden');
      progressBox.classList.add('hidden');

      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        state.file = file;
        state.imageUrl = url;
        state.baseName = Utils.sanitizeFilename(Utils.getBaseName(file.name));
        state.width = img.naturalWidth || img.width;
        state.height = img.naturalHeight || img.height;

        origPreview.src = url;
        fileNameEl.textContent = file.name;
        fileDimsEl.textContent = `${state.width} × ${state.height} px • ${Utils.formatBytes(file.size)}`;

        dropzone.classList.add('hidden');
        workspace.classList.remove('hidden');
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        Utils.showToast('Fotoğraf okunamadı.', 'error');
      };
      img.src = url;
    }

    async function runRemoval() {
      if (state.isBusy || !state.imageUrl) return;

      hideError();
      state.isBusy = true;
      runBtn.disabled = true;

      const modelId = modelSelect.value || 'Xenova/modnet';

      try {
        const engine = await getEngine(modelId);
        setProgress(86, 'Arka plan ayrıştırılıyor...');
        await Utils.yieldToMain();

        let cutoutCanvas;
        if (engine.kind === 'pipeline') {
          const out = await engine.segmenter(state.imageUrl);
          const rgbaImg = Array.isArray(out) ? out[0] : out;
          cutoutCanvas = rgbaImg.toCanvas();
        } else {
          const { model, processor, mod } = engine;
          const rawImg = await mod.RawImage.fromURL(state.imageUrl);
          const rgbImg = rawImg.channels === 3 ? rawImg : rawImg.rgb();
          const { pixel_values } = await processor(rgbImg);
          const { output } = await model({ input: pixel_values });
          const mask = await mod.RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(rgbImg.width, rgbImg.height);
          const rgbaImg = rgbImg.clone();
          rgbaImg.putAlpha(mask);
          cutoutCanvas = rgbaImg.toCanvas();
        }

        state.cutoutCanvas = cutoutCanvas;
        setProgress(100, 'Arka plan başarıyla kaldırıldı!');
        renderResultCanvas();
        Utils.showToast('Arka plan kaldırıldı. Kaydetmek için "Sonucu Kaydet..." düğmesini kullanabilirsiniz.', 'success');
      } catch (err) {
        const msg = err && err.message ? err.message : 'Model çalıştırılamadı.';
        setBadge('error', 'Arka plan kaldırma işlemi başarısız oldu.');
        showError(`İşlem hatası: ${msg}`);
        Utils.showToast('Arka plan kaldırma başarısız oldu.', 'error');
      } finally {
        state.isBusy = false;
        runBtn.disabled = false;
      }
    }

    Utils.bindDropZone(dropzone, fileInput, handleFileSelection, { multiple: false });

    runBtn.addEventListener('click', runRemoval);

    changeBtn.addEventListener('click', () => {
      if (state.isBusy) return;
      revokeImageUrl();
      state.file = null;
      state.cutoutCanvas = null;
      workspace.classList.add('hidden');
      dropzone.classList.remove('hidden');
      progressBox.classList.add('hidden');
      hideError();
    });

    fillBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.fillMode = btn.dataset.bgFill || 'transparent';
        fillBtns.forEach((b) => b.classList.toggle('active', b === btn));
        if (state.fillMode === 'transparent' && exportFormatSelect.value === 'jpeg') {
          exportFormatSelect.value = 'png';
        }
        renderResultCanvas();
      });
    });

    customColorInput.addEventListener('input', () => {
      state.fillMode = 'custom';
      fillBtns.forEach((b) => b.classList.toggle('active', b.dataset.bgFill === 'custom'));
      renderResultCanvas();
    });

    exportFormatSelect.addEventListener('change', renderResultCanvas);

    saveBtn.addEventListener('click', () => {
      if (!state.cutoutCanvas) return;
      renderResultCanvas();
      const fmt = exportFormatSelect.value === 'jpeg' ? 'jpeg' : 'png';
      const mime = fmt === 'jpeg' ? 'image/jpeg' : 'image/png';
      const ext = fmt === 'jpeg' ? 'jpg' : 'png';
      const outName = `${state.baseName}_arkaplansiz.${ext}`;

      resultCanvas.toBlob(
        async (blob) => {
          if (!blob) {
            Utils.showToast('Görsel çıktısı oluşturulamadı.', 'error');
            return;
          }
          await Utils.saveFileWithPrompt(blob, outName, mime);
        },
        mime,
        0.94
      );
    });
  }

  OmniTools.BgRemover = { init };
})(window);
