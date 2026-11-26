(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  function init() {
    const Utils = OmniTools.Utils;

    const dropzone = document.getElementById('pdf-dropzone');
    const fileInput = document.getElementById('pdf-file-input');
    const fileInfo = document.getElementById('pdf-file-info');
    const fileNameEl = document.getElementById('pdf-file-name');
    const filePagesEl = document.getElementById('pdf-file-pages');
    const fileSizeEl = document.getElementById('pdf-file-size');
    const changeBtn = document.getElementById('pdf-change-btn');

    const controls = document.getElementById('pdf-controls');
    const modeRadios = document.querySelectorAll('input[name="pdf-split-mode"]');
    const sizeBox = document.getElementById('pdf-mode-size-box');
    const countBox = document.getElementById('pdf-mode-count-box');
    const maxMbInput = document.getElementById('pdf-max-mb');
    const partCountInput = document.getElementById('pdf-part-count');
    const countHint = document.getElementById('pdf-count-hint');
    const splitBtn = document.getElementById('pdf-split-btn');

    const progressBox = document.getElementById('pdf-progress-box');
    const progressLabel = document.getElementById('pdf-progress-label');
    const progressPercent = document.getElementById('pdf-progress-percent');
    const progressBar = document.getElementById('pdf-progress-bar');

    const errorBox = document.getElementById('pdf-error-box');
    const errorText = document.getElementById('pdf-error-text');

    const resultsBox = document.getElementById('pdf-results-box');
    const resultsSummary = document.getElementById('pdf-results-summary');
    const downloadZipBtn = document.getElementById('pdf-download-zip-btn');
    const partsList = document.getElementById('pdf-parts-list');

    if (!dropzone || !fileInput) return;

    const state = {
      file: null,
      baseName: 'dokuman',
      srcDoc: null,
      totalPages: 0,
      lastZipBlob: null,
      lastZipFilename: 'bolunmus.zip',
      isBusy: false
    };

    function setProgress(percent, label) {
      const pct = Math.max(0, Math.min(100, Math.round(percent)));
      progressBox.classList.remove('hidden');
      progressLabel.textContent = label || 'İşleniyor...';
      progressPercent.textContent = `${pct}%`;
      progressBar.style.width = `${pct}%`;
    }

    function hideProgress() {
      progressBox.classList.add('hidden');
    }

    function showError(msg) {
      errorText.textContent = msg;
      errorBox.classList.remove('hidden');
    }

    function hideError() {
      errorBox.classList.add('hidden');
      errorText.textContent = '';
    }

    function clearResults() {
      resultsBox.classList.add('hidden');
      partsList.innerHTML = '';
      state.lastZipBlob = null;
    }

    function getActiveMode() {
      const checked = document.querySelector('input[name="pdf-split-mode"]:checked');
      return checked ? checked.value : 'size';
    }

    function syncModeUI() {
      const mode = getActiveMode();
      if (mode === 'size') {
        sizeBox.classList.remove('hidden');
        countBox.classList.add('hidden');
      } else {
        sizeBox.classList.add('hidden');
        countBox.classList.remove('hidden');
      }
    }

    async function handleFileSelection(files) {
      if (state.isBusy) return;
      const file = files && files[0];
      if (!file) return;

      const ext = Utils.getExtension(file.name);
      if (ext !== 'pdf' && file.type !== 'application/pdf') {
        Utils.showToast('Lütfen geçerli bir PDF dosyası seçin.', 'error');
        return;
      }

      if (!global.PDFLib) {
        showError('pdf-lib kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edip sayfayı yenileyin.');
        return;
      }

      hideError();
      clearResults();
      setProgress(10, 'PDF analiz ediliyor...');

      try {
        const buffer = await file.arrayBuffer();
        const doc = await global.PDFLib.PDFDocument.load(buffer, { ignoreEncryption: true });
        const totalPages = doc.getPageCount();

        if (totalPages < 1) {
          throw new Error('PDF dosyasında okunabilir sayfa bulunamadı.');
        }

        state.file = file;
        state.baseName = Utils.sanitizeFilename(Utils.getBaseName(file.name));
        state.srcDoc = doc;
        state.totalPages = totalPages;

        fileNameEl.textContent = file.name;
        filePagesEl.textContent = `${totalPages} sayfa`;
        fileSizeEl.textContent = `${Utils.formatBytes(file.size)} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;

        partCountInput.max = String(Math.max(2, totalPages));
        if (Number(partCountInput.value) > totalPages) {
          partCountInput.value = String(Math.max(2, totalPages));
        }
        countHint.textContent = `Maksimum ${totalPages} parçaya bölünebilir (her parça en az 1 sayfa içerir).`;

        dropzone.classList.add('hidden');
        fileInfo.classList.remove('hidden');
        controls.classList.remove('hidden');
        hideProgress();

        Utils.showToast(`PDF yüklendi: ${totalPages} sayfa`, 'success');
      } catch (err) {
        hideProgress();
        showError(`PDF okunamadı: ${err && err.message ? err.message : 'Dosya bozuk veya şifre korumalı olabilir.'}`);
        Utils.showToast('PDF yüklenirken hata oluştu.', 'error');
      }
    }

    /**
     * Split source PDF sequentially without exceeding target byte threshold.
     */
    async function splitBySize(targetMB) {
      const { PDFDocument } = global.PDFLib;
      const maxBytes = Math.floor(targetMB * 1024 * 1024);
      const total = state.totalPages;
      const parts = [];

      let currentDoc = await PDFDocument.create();
      let currentIndices = [];
      let lastValidBytes = null;

      for (let i = 0; i < total; i += 1) {
        setProgress(5 + (i / total) * 75, `Sayfa ${i + 1} / ${total} boyutu hesaplanıyor...`);
        await Utils.yieldToMain();

        const [copiedPage] = await currentDoc.copyPages(state.srcDoc, [i]);
        currentDoc.addPage(copiedPage);

        const candidateBytes = await currentDoc.save({ useObjectStreams: true });

        if (candidateBytes.byteLength <= maxBytes) {
          currentIndices.push(i);
          lastValidBytes = candidateBytes;
        } else if (currentIndices.length === 0) {
          // Single page alone exceeds target size
          parts.push({
            bytes: candidateBytes,
            startPage: i + 1,
            endPage: i + 1,
            oversized: true
          });
          currentDoc = await PDFDocument.create();
          currentIndices = [];
          lastValidBytes = null;
        } else {
          // Finalize previous valid chunk and start a new one with page i
          parts.push({
            bytes: lastValidBytes,
            startPage: currentIndices[0] + 1,
            endPage: currentIndices[currentIndices.length - 1] + 1,
            oversized: false
          });

          const freshDoc = await PDFDocument.create();
          const [singleCopied] = await freshDoc.copyPages(state.srcDoc, [i]);
          freshDoc.addPage(singleCopied);
          const singleBytes = await freshDoc.save({ useObjectStreams: true });

          if (singleBytes.byteLength > maxBytes) {
            parts.push({
              bytes: singleBytes,
              startPage: i + 1,
              endPage: i + 1,
              oversized: true
            });
            currentDoc = await PDFDocument.create();
            currentIndices = [];
            lastValidBytes = null;
          } else {
            currentDoc = freshDoc;
            currentIndices = [i];
            lastValidBytes = singleBytes;
          }
        }
      }

      if (currentIndices.length > 0 && lastValidBytes) {
        parts.push({
          bytes: lastValidBytes,
          startPage: currentIndices[0] + 1,
          endPage: currentIndices[currentIndices.length - 1] + 1,
          oversized: false
        });
      }

      return parts;
    }

    /**
     * Split source PDF into N balanced parts by page count.
     */
    async function splitByCount(partCount) {
      const { PDFDocument } = global.PDFLib;
      const total = state.totalPages;
      const baseCount = Math.floor(total / partCount);
      const remainder = total % partCount;
      const parts = [];

      let cursor = 0;
      for (let p = 0; p < partCount; p += 1) {
        const sizeForPart = baseCount + (p < remainder ? 1 : 0);
        if (sizeForPart <= 0) continue;

        const indices = [];
        for (let k = 0; k < sizeForPart; k += 1) {
          indices.push(cursor + k);
        }

        setProgress(5 + (p / partCount) * 75, `Parça ${p + 1} / ${partCount} oluşturuluyor...`);
        await Utils.yieldToMain();

        const partDoc = await PDFDocument.create();
        const copiedPages = await partDoc.copyPages(state.srcDoc, indices);
        copiedPages.forEach((page) => partDoc.addPage(page));
        const bytes = await partDoc.save({ useObjectStreams: true });

        parts.push({
          bytes,
          startPage: indices[0] + 1,
          endPage: indices[indices.length - 1] + 1,
          oversized: false
        });

        cursor += sizeForPart;
      }

      return parts;
    }

    function renderResults(namedParts, zipSize) {
      partsList.innerHTML = '';
      const oversizedCount = namedParts.filter((p) => p.oversized).length;

      resultsSummary.textContent =
        `${namedParts.length} PDF parçası oluşturuldu • ZIP arşivi boyutu: ${Utils.formatBytes(zipSize)}` +
        (oversizedCount > 0 ? ` • (${oversizedCount} tek sayfa hedef MB sınırını aştı)` : '');

      namedParts.forEach((part) => {
        const row = document.createElement('div');
        row.className = 'px-4 py-3 flex items-center justify-between gap-3 text-xs';

        const left = document.createElement('div');
        left.className = 'min-w-0';

        const title = document.createElement('p');
        title.className = 'font-mono text-slate-200 truncate';
        title.textContent = part.filename;

        const meta = document.createElement('p');
        meta.className = 'text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap';
        meta.textContent = `Sayfa ${part.startPage}${part.endPage > part.startPage ? `–${part.endPage}` : ''} • ${Utils.formatBytes(part.bytes.byteLength)}`;

        if (part.oversized) {
          const warn = document.createElement('span');
          warn.className = 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-medium';
          warn.textContent = 'Tek sayfa sınırı aştı';
          meta.appendChild(warn);
        }

        left.appendChild(title);
        left.appendChild(meta);

        const dlBtn = document.createElement('button');
        dlBtn.type = 'button';
        dlBtn.className = 'px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-slate-200 font-medium shrink-0 transition-colors';
        dlBtn.textContent = 'Kaydet';
        dlBtn.addEventListener('click', () => {
          Utils.saveFileWithPrompt(part.bytes, part.filename, 'application/pdf');
        });

        row.appendChild(left);
        row.appendChild(dlBtn);
        partsList.appendChild(row);
      });

      resultsBox.classList.remove('hidden');
    }

    async function runSplit() {
      if (state.isBusy || !state.srcDoc) return;
      if (!global.JSZip) {
        showError('JSZip kütüphanesi yüklenemedi. Sayfayı yenileyin.');
        return;
      }

      hideError();
      clearResults();

      const mode = getActiveMode();
      let rawParts = [];

      if (mode === 'size') {
        const mb = parseFloat(maxMbInput.value);
        if (!Number.isFinite(mb) || mb <= 0) {
          showError('Lütfen 0\'dan büyük geçerli bir MB değeri girin (ör. 10).');
          return;
        }
        state.isBusy = true;
        splitBtn.disabled = true;
        try {
          rawParts = await splitBySize(mb);
        } catch (err) {
          showError(`Bölme hatası: ${err && err.message ? err.message : 'Bilinmeyen hata'}`);
          state.isBusy = false;
          splitBtn.disabled = false;
          hideProgress();
          return;
        }
      } else {
        const partCount = parseInt(partCountInput.value, 10);
        if (state.totalPages < 2) {
          showError('Bu PDF yalnızca 1 sayfa içeriyor; parça sayısına göre bölünemez.');
          return;
        }
        if (!Number.isInteger(partCount) || partCount < 2 || partCount > state.totalPages) {
          showError(`Lütfen 2 ile ${state.totalPages} arasında geçerli bir parça sayısı girin.`);
          return;
        }
        state.isBusy = true;
        splitBtn.disabled = true;
        try {
          rawParts = await splitByCount(partCount);
        } catch (err) {
          showError(`Bölme hatası: ${err && err.message ? err.message : 'Bilinmeyen hata'}`);
          state.isBusy = false;
          splitBtn.disabled = false;
          hideProgress();
          return;
        }
      }

      try {
        setProgress(82, 'ZIP arşivi paketleniyor...');
        const zip = new global.JSZip();
        const namedParts = rawParts.map((part, idx) => {
          const num = String(idx + 1).padStart(2, '0');
          const range = part.startPage === part.endPage ? `s${part.startPage}` : `s${part.startPage}-${part.endPage}`;
          const filename = `${state.baseName}_parca_${num}_${range}.pdf`;
          zip.file(filename, part.bytes);
          return { ...part, filename };
        });

        const zipBlob = await zip.generateAsync(
          { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } },
          (meta) => {
            setProgress(82 + (meta.percent / 100) * 18, 'ZIP arşivi sıkıştırılıyor...');
          }
        );

        const zipFilename = `${state.baseName}_bolunmus.zip`;
        state.lastZipBlob = zipBlob;
        state.lastZipFilename = zipFilename;

        setProgress(100, 'Tamamlandı!');
        renderResults(namedParts, zipBlob.size);
        Utils.showToast(`${namedParts.length} parça ZIP olarak hazırlandı.`, 'success');
        await Utils.saveFileWithPrompt(zipBlob, zipFilename, 'application/zip');
      } catch (err) {
        showError(`ZIP oluşturma hatası: ${err && err.message ? err.message : 'Bilinmeyen hata'}`);
      } finally {
        state.isBusy = false;
        splitBtn.disabled = false;
      }
    }

    // Event Bindings
    Utils.bindDropZone(dropzone, fileInput, handleFileSelection, { multiple: false });

    changeBtn.addEventListener('click', () => {
      if (state.isBusy) return;
      state.file = null;
      state.srcDoc = null;
      state.totalPages = 0;
      fileInfo.classList.add('hidden');
      controls.classList.add('hidden');
      dropzone.classList.remove('hidden');
      hideProgress();
      hideError();
      clearResults();
    });

    modeRadios.forEach((radio) => {
      radio.addEventListener('change', syncModeUI);
    });

    document.querySelectorAll('.pdf-mb-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        maxMbInput.value = btn.dataset.mb;
      });
    });

    document.querySelectorAll('.pdf-count-preset').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = parseInt(btn.dataset.count, 10);
        const clamped = state.totalPages > 0 ? Math.min(target, Math.max(2, state.totalPages)) : target;
        partCountInput.value = String(clamped);
      });
    });

    splitBtn.addEventListener('click', runSplit);

    downloadZipBtn.addEventListener('click', () => {
      if (state.lastZipBlob) {
        Utils.saveFileWithPrompt(state.lastZipBlob, state.lastZipFilename, 'application/zip');
      }
    });

    syncModeUI();
  }

  OmniTools.PdfSplitter = { init };
})(window);
