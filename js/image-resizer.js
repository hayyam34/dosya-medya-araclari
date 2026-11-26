(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  function init() {
    const Utils = OmniTools.Utils;

    const dropzone = document.getElementById('rs-dropzone');
    const fileInput = document.getElementById('rs-file-input');
    const workspace = document.getElementById('rs-workspace');
    const countBadge = document.getElementById('rs-count-badge');
    const addMoreBtn = document.getElementById('rs-add-more-btn');
    const clearBtn = document.getElementById('rs-clear-btn');
    const thumbsList = document.getElementById('rs-thumbs-list');

    const modeBtns = document.querySelectorAll('.rs-mode-btn');
    const pixelsBox = document.getElementById('rs-pixels-box');
    const percentBox = document.getElementById('rs-percent-box');
    const presetBox = document.getElementById('rs-preset-box');

    const widthInput = document.getElementById('rs-width');
    const heightInput = document.getElementById('rs-height');
    const lockRatioChk = document.getElementById('rs-lock-ratio');

    const percentRange = document.getElementById('rs-percent-range');
    const percentValue = document.getElementById('rs-percent-value');
    const percentPresets = document.querySelectorAll('.rs-percent-preset');

    const presetSelect = document.getElementById('rs-preset-select');
    const fitSelect = document.getElementById('rs-fit-select');

    const rotLeftBtn = document.getElementById('rs-rot-left');
    const rotRightBtn = document.getElementById('rs-rot-right');
    const flipHBtn = document.getElementById('rs-flip-h');
    const flipVBtn = document.getElementById('rs-flip-v');
    const resetTransformBtn = document.getElementById('rs-reset-transform');
    const transformBadge = document.getElementById('rs-transform-badge');

    const formatSelect = document.getElementById('rs-format-select');
    const qualityWrap = document.getElementById('rs-quality-wrap');
    const qualityRange = document.getElementById('rs-quality-range');
    const qualityVal = document.getElementById('rs-quality-val');

    const origDimsEl = document.getElementById('rs-orig-dims');
    const origSizeEl = document.getElementById('rs-orig-size');
    const newDimsEl = document.getElementById('rs-new-dims');
    const newSizeEl = document.getElementById('rs-new-size');
    const previewCanvas = document.getElementById('rs-preview-canvas');

    const saveCurrentBtn = document.getElementById('rs-save-current-btn');
    const saveZipBtn = document.getElementById('rs-save-zip-btn');

    if (!dropzone || !fileInput) return;

    const state = {
      items: [], // { id, file, name, size, width, height, url, img }
      activeIndex: 0,
      nextId: 1,
      mode: 'pixels', // 'pixels' | 'percent' | 'preset'
      rotation: 0, // 0 | 90 | 180 | 270
      flipH: false,
      flipV: false,
      estimateTimer: null
    };

    function getActiveItem() {
      return state.items[state.activeIndex] || null;
    }

    function getOrientedDims(item) {
      const swap = state.rotation % 180 !== 0;
      return {
        w: swap ? item.height : item.width,
        h: swap ? item.width : item.height
      };
    }

    function getTargetDims(item, isBatchItem) {
      const oriented = getOrientedDims(item);

      if (state.mode === 'percent') {
        const scale = (parseInt(percentRange.value, 10) || 100) / 100;
        return {
          w: Math.max(1, Math.round(oriented.w * scale)),
          h: Math.max(1, Math.round(oriented.h * scale)),
          fit: 'stretch'
        };
      }

      if (state.mode === 'preset') {
        const [pw, ph] = (presetSelect.value || '1080x1080').split('x').map((n) => parseInt(n, 10));
        return {
          w: Math.max(1, pw || 1080),
          h: Math.max(1, ph || 1080),
          fit: fitSelect.value || 'cover'
        };
      }

      // Pixels mode
      const reqW = Math.max(1, parseInt(widthInput.value, 10) || oriented.w);
      const reqH = Math.max(1, parseInt(heightInput.value, 10) || oriented.h);
      if (isBatchItem && lockRatioChk.checked) {
        return {
          w: reqW,
          h: Math.max(1, Math.round(reqW * (oriented.h / oriented.w))),
          fit: 'stretch'
        };
      }
      return { w: reqW, h: reqH, fit: 'stretch' };
    }

    function drawTransformedToOffscreen(item) {
      const oriented = getOrientedDims(item);
      const c = document.createElement('canvas');
      c.width = oriented.w;
      c.height = oriented.h;
      const ctx = c.getContext('2d');
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((state.rotation * Math.PI) / 180);
      ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);
      ctx.drawImage(item.img, -item.width / 2, -item.height / 2);
      ctx.restore();
      return c;
    }

    function renderItemToCanvas(item, targetCanvas, isBatchItem) {
      const { w: outW, h: outH, fit } = getTargetDims(item, isBatchItem);
      const mime = formatSelect.value || 'image/jpeg';
      const orientedCanvas = drawTransformedToOffscreen(item);

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, outW, outH);
      } else {
        ctx.clearRect(0, 0, outW, outH);
      }

      if (fit === 'contain') {
        const scale = Math.min(outW / orientedCanvas.width, outH / orientedCanvas.height);
        const dw = orientedCanvas.width * scale;
        const dh = orientedCanvas.height * scale;
        ctx.drawImage(orientedCanvas, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
      } else if (fit === 'cover') {
        const scale = Math.max(outW / orientedCanvas.width, outH / orientedCanvas.height);
        const dw = orientedCanvas.width * scale;
        const dh = orientedCanvas.height * scale;
        ctx.drawImage(orientedCanvas, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
      } else {
        ctx.drawImage(orientedCanvas, 0, 0, outW, outH);
      }

      return { outW, outH };
    }

    function canvasToBlobAsync(canvas, mime, quality) {
      return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), mime, quality);
      });
    }

    function updateTransformBadge() {
      const parts = [`${state.rotation}°`];
      if (state.flipH) parts.push('Yatay');
      if (state.flipV) parts.push('Dikey');
      transformBadge.textContent = parts.join(' • ');
    }

    function updatePreview() {
      const item = getActiveItem();
      if (!item) return;

      const oriented = getOrientedDims(item);
      origDimsEl.textContent = `${oriented.w} × ${oriented.h} px`;
      origSizeEl.textContent = Utils.formatBytes(item.size);

      const { outW, outH } = renderItemToCanvas(item, previewCanvas, false);
      newDimsEl.textContent = `${outW} × ${outH} px`;

      updateTransformBadge();

      if (state.estimateTimer) clearTimeout(state.estimateTimer);
      newSizeEl.textContent = 'Hesaplanıyor...';
      const activeId = item.id;
      const mime = formatSelect.value || 'image/jpeg';
      const quality = (parseInt(qualityRange.value, 10) || 90) / 100;

      state.estimateTimer = setTimeout(async () => {
        const current = getActiveItem();
        if (!current || current.id !== activeId) return;
        const blob = await canvasToBlobAsync(previewCanvas, mime, quality);
        if (!blob) return;
        const diffPct = current.size > 0 ? Math.round(((blob.size - current.size) / current.size) * 100) : 0;
        const diffText = diffPct === 0 ? '' : diffPct < 0 ? ` (${diffPct}%)` : ` (+${diffPct}%)`;
        newSizeEl.textContent = `${Utils.formatBytes(blob.size)}${diffText}`;
      }, 120);
    }

    function syncInputsFromActive() {
      const item = getActiveItem();
      if (!item) return;
      const oriented = getOrientedDims(item);
      widthInput.value = String(oriented.w);
      heightInput.value = String(oriented.h);
    }

    function renderThumbStrip() {
      thumbsList.innerHTML = '';
      countBadge.textContent = `${state.items.length} Fotoğraf`;
      saveZipBtn.classList.toggle('hidden', state.items.length < 2);

      if (state.items.length === 0) {
        workspace.classList.add('hidden');
        dropzone.classList.remove('hidden');
        return;
      }

      dropzone.classList.add('hidden');
      workspace.classList.remove('hidden');

      state.items.forEach((item, idx) => {
        const isActive = idx === state.activeIndex;
        const card = document.createElement('div');
        card.className = `relative rounded-xl border p-2 flex items-center gap-2.5 shrink-0 cursor-pointer transition-all min-w-[190px] max-w-[230px] ${
          isActive
            ? 'border-sky-500 bg-sky-500/15'
            : 'border-white/10 bg-slate-900/70 hover:border-white/25'
        }`;

        const thumb = document.createElement('img');
        thumb.src = item.url;
        thumb.alt = item.name;
        thumb.className = 'w-11 h-11 rounded-lg object-cover bg-slate-800 shrink-0';

        const meta = document.createElement('div');
        meta.className = 'min-w-0 flex-1';
        const title = document.createElement('p');
        title.className = 'text-xs font-medium text-white truncate';
        title.textContent = item.name;
        const dims = document.createElement('p');
        dims.className = 'text-[11px] text-slate-400';
        dims.textContent = `${item.width}×${item.height}`;
        meta.appendChild(title);
        meta.appendChild(dims);

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.title = 'Kaldır';
        removeBtn.className = 'px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/40 text-xs text-rose-300 shrink-0';
        removeBtn.textContent = '×';
        removeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const removed = state.items.splice(idx, 1)[0];
          if (removed) URL.revokeObjectURL(removed.url);
          if (state.activeIndex >= state.items.length) {
            state.activeIndex = Math.max(0, state.items.length - 1);
          }
          renderThumbStrip();
          if (state.items.length > 0) {
            syncInputsFromActive();
            updatePreview();
          }
        });

        card.addEventListener('click', () => {
          state.activeIndex = idx;
          renderThumbStrip();
          syncInputsFromActive();
          updatePreview();
        });

        card.appendChild(thumb);
        card.appendChild(meta);
        card.appendChild(removeBtn);
        thumbsList.appendChild(card);
      });
    }

    function loadImageItem(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          resolve({
            id: state.nextId++,
            file,
            name: file.name,
            size: file.size,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            url,
            img
          });
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error(`${file.name} okunamadı.`));
        };
        img.src = url;
      });
    }

    async function handleFiles(files) {
      const list = Array.from(files || []);
      const valid = list.filter((f) => {
        const ext = Utils.getExtension(f.name);
        return ['jpg', 'jpeg', 'png', 'webp'].includes(ext) || f.type.startsWith('image/');
      });

      if (valid.length === 0) {
        Utils.showToast('Lütfen JPG, PNG veya WEBP formatında fotoğraf seçin.', 'error');
        return;
      }

      const hadNone = state.items.length === 0;
      let added = 0;
      for (const f of valid) {
        try {
          const item = await loadImageItem(f);
          state.items.push(item);
          added += 1;
        } catch (err) {
          Utils.showToast(err.message, 'warning');
        }
      }

      if (added > 0) {
        renderThumbStrip();
        if (hadNone) {
          state.activeIndex = 0;
          syncInputsFromActive();
        }
        updatePreview();
        Utils.showToast(`${added} fotoğraf eklendi.`, 'success');
      }
    }

    function syncModeUI() {
      pixelsBox.classList.toggle('hidden', state.mode !== 'pixels');
      percentBox.classList.toggle('hidden', state.mode !== 'percent');
      presetBox.classList.toggle('hidden', state.mode !== 'preset');
      updatePreview();
    }

    function syncFormatUI() {
      const isPng = formatSelect.value === 'image/png';
      qualityWrap.classList.toggle('hidden', isPng);
      updatePreview();
    }

    function getExtensionForMime(mime) {
      if (mime === 'image/png') return 'png';
      if (mime === 'image/webp') return 'webp';
      return 'jpg';
    }

    // Event bindings
    Utils.bindDropZone(dropzone, fileInput, handleFiles, { multiple: true });

    addMoreBtn.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });

    clearBtn.addEventListener('click', () => {
      while (state.items.length > 0) {
        const item = state.items.pop();
        if (item) URL.revokeObjectURL(item.url);
      }
      state.activeIndex = 0;
      state.rotation = 0;
      state.flipH = false;
      state.flipV = false;
      renderThumbStrip();
    });

    modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.rsMode || 'pixels';
        modeBtns.forEach((b) => b.classList.toggle('active', b === btn));
        syncModeUI();
      });
    });

    widthInput.addEventListener('input', () => {
      const item = getActiveItem();
      if (item && lockRatioChk.checked) {
        const oriented = getOrientedDims(item);
        const w = parseInt(widthInput.value, 10);
        if (Number.isFinite(w) && w > 0) {
          heightInput.value = String(Math.max(1, Math.round(w * (oriented.h / oriented.w))));
        }
      }
      updatePreview();
    });

    heightInput.addEventListener('input', () => {
      const item = getActiveItem();
      if (item && lockRatioChk.checked) {
        const oriented = getOrientedDims(item);
        const h = parseInt(heightInput.value, 10);
        if (Number.isFinite(h) && h > 0) {
          widthInput.value = String(Math.max(1, Math.round(h * (oriented.w / oriented.h))));
        }
      }
      updatePreview();
    });

    lockRatioChk.addEventListener('change', () => {
      const item = getActiveItem();
      if (item && lockRatioChk.checked) {
        const oriented = getOrientedDims(item);
        const w = parseInt(widthInput.value, 10) || oriented.w;
        heightInput.value = String(Math.max(1, Math.round(w * (oriented.h / oriented.w))));
      }
      updatePreview();
    });

    percentRange.addEventListener('input', () => {
      percentValue.textContent = `${percentRange.value}%`;
      updatePreview();
    });

    percentPresets.forEach((btn) => {
      btn.addEventListener('click', () => {
        percentRange.value = btn.dataset.pct;
        percentValue.textContent = `${btn.dataset.pct}%`;
        updatePreview();
      });
    });

    presetSelect.addEventListener('change', updatePreview);
    fitSelect.addEventListener('change', updatePreview);

    rotLeftBtn.addEventListener('click', () => {
      state.rotation = (state.rotation + 270) % 360;
      syncInputsFromActive();
      updatePreview();
    });

    rotRightBtn.addEventListener('click', () => {
      state.rotation = (state.rotation + 90) % 360;
      syncInputsFromActive();
      updatePreview();
    });

    flipHBtn.addEventListener('click', () => {
      state.flipH = !state.flipH;
      updatePreview();
    });

    flipVBtn.addEventListener('click', () => {
      state.flipV = !state.flipV;
      updatePreview();
    });

    resetTransformBtn.addEventListener('click', () => {
      state.rotation = 0;
      state.flipH = false;
      state.flipV = false;
      syncInputsFromActive();
      updatePreview();
    });

    formatSelect.addEventListener('change', syncFormatUI);

    qualityRange.addEventListener('input', () => {
      qualityVal.textContent = `${qualityRange.value}%`;
      updatePreview();
    });

    saveCurrentBtn.addEventListener('click', async () => {
      const item = getActiveItem();
      if (!item) return;

      const mime = formatSelect.value || 'image/jpeg';
      const quality = (parseInt(qualityRange.value, 10) || 90) / 100;
      const ext = getExtensionForMime(mime);
      const offscreen = document.createElement('canvas');
      const { outW, outH } = renderItemToCanvas(item, offscreen, false);
      const blob = await canvasToBlobAsync(offscreen, mime, quality);
      if (!blob) {
        Utils.showToast('Fotoğraf oluşturulamadı.', 'error');
        return;
      }
      const base = Utils.sanitizeFilename(Utils.getBaseName(item.name));
      await Utils.saveFileWithPrompt(blob, `${base}_${outW}x${outH}.${ext}`, mime);
    });

    saveZipBtn.addEventListener('click', async () => {
      if (state.items.length === 0) return;
      if (!global.JSZip) {
        Utils.showToast('JSZip kütüphanesi yüklenemedi.', 'error');
        return;
      }

      saveZipBtn.disabled = true;
      const origLabel = saveZipBtn.textContent;
      saveZipBtn.textContent = 'ZIP Hazırlanıyor...';

      try {
        const zip = new global.JSZip();
        const mime = formatSelect.value || 'image/jpeg';
        const quality = (parseInt(qualityRange.value, 10) || 90) / 100;
        const ext = getExtensionForMime(mime);
        const offscreen = document.createElement('canvas');

        for (let i = 0; i < state.items.length; i += 1) {
          const item = state.items[i];
          const { outW, outH } = renderItemToCanvas(item, offscreen, state.items.length > 1);
          const blob = await canvasToBlobAsync(offscreen, mime, quality);
          if (blob) {
            const base = Utils.sanitizeFilename(Utils.getBaseName(item.name));
            const num = String(i + 1).padStart(2, '0');
            zip.file(`${num}_${base}_${outW}x${outH}.${ext}`, blob);
          }
          await Utils.yieldToMain();
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        await Utils.saveFileWithPrompt(zipBlob, 'boyutlandirilmis_fotograflar.zip', 'application/zip');
      } catch (err) {
        Utils.showToast(`Toplu kaydetme hatası: ${err && err.message ? err.message : 'Hata'}`, 'error');
      } finally {
        saveZipBtn.disabled = false;
        saveZipBtn.textContent = origLabel;
      }
    });

    syncFormatUI();
  }

  OmniTools.ImageResizer = { init };
})(window);
