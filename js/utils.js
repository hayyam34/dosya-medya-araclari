(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const EXTENSION_TYPES = {
    pdf: { description: 'PDF Belgesi', accept: { 'application/pdf': ['.pdf'] } },
    zip: { description: 'ZIP Arşivi', accept: { 'application/zip': ['.zip'] } },
    mp4: { description: 'MP4 Video', accept: { 'video/mp4': ['.mp4'] } },
    mkv: { description: 'MKV Video', accept: { 'video/x-matroska': ['.mkv'] } },
    webm: { description: 'WEBM Video', accept: { 'video/webm': ['.webm'] } },
    gif: { description: 'GIF Görsel', accept: { 'image/gif': ['.gif'] } },
    mp3: { description: 'MP3 Ses', accept: { 'audio/mpeg': ['.mp3'] } },
    wav: { description: 'WAV Ses', accept: { 'audio/wav': ['.wav'] } },
    m4a: { description: 'M4A Ses', accept: { 'audio/mp4': ['.m4a'] } },
    html: { description: 'HTML Belgesi', accept: { 'text/html': ['.html'] } },
    txt: { description: 'Metin Dosyası', accept: { 'text/plain': ['.txt'] } },
    csv: { description: 'CSV Tablo', accept: { 'text/csv': ['.csv'] } },
    json: { description: 'JSON Dosyası', accept: { 'application/json': ['.json'] } },
    xlsx: {
      description: 'Excel Çalışma Kitabı',
      accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] }
    },
    png: { description: 'PNG Görsel', accept: { 'image/png': ['.png'] } },
    jpg: { description: 'JPEG Görsel', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
    jpeg: { description: 'JPEG Görsel', accept: { 'image/jpeg': ['.jpg', '.jpeg'] } },
    webp: { description: 'WEBP Görsel', accept: { 'image/webp': ['.webp'] } },
    bat: { description: 'Windows Toplu İş Betiği', accept: { 'text/plain': ['.bat'] } },
    sh: { description: 'Kabuk Betiği', accept: { 'text/x-shellscript': ['.sh'] } }
  };

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / Math.pow(1024, idx);
    return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
  }

  function getBaseName(filename) {
    if (!filename) return 'dosya';
    const lastDot = filename.lastIndexOf('.');
    return lastDot > 0 ? filename.slice(0, lastDot) : filename;
  }

  function getExtension(filename) {
    if (!filename) return '';
    const lastDot = filename.lastIndexOf('.');
    return lastDot > 0 ? filename.slice(lastDot + 1).toLowerCase() : '';
  }

  function sanitizeFilename(name) {
    const cleaned = String(name || 'dosya')
      .replace(/[\\/:*?"<>|]+/g, '_')
      .trim();
    return cleaned || 'dosya';
  }

  function getPickerTypes(filename, mimeType) {
    const ext = getExtension(filename);
    if (ext && EXTENSION_TYPES[ext]) {
      return [EXTENSION_TYPES[ext]];
    }
    if (mimeType && ext) {
      return [{ description: 'Dosya', accept: { [mimeType.split(';')[0]]: [`.${ext}`] } }];
    }
    return undefined;
  }

  function triggerDownload(data, filename, mimeType) {
    const blob = data instanceof Blob
      ? data
      : new Blob([data], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = sanitizeFilename(filename);
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  async function writeBlobWithPicker(blob, filename, mimeType) {
    const pickerOpts = { suggestedName: filename };
    const types = getPickerTypes(filename, mimeType);
    if (types) pickerOpts.types = types;

    const handle = await global.showSaveFilePicker(pickerOpts);
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return handle.name || filename;
  }

  function openSaveDialogModal({ blob, suggestedName, mimeType, hasPicker }) {
    return new Promise((resolve) => {
      const modal = document.getElementById('save-dialog-modal');
      const titleEl = document.getElementById('save-dialog-title');
      const descEl = document.getElementById('save-dialog-desc');
      const nameInput = document.getElementById('save-dialog-filename-input');
      const metaEl = document.getElementById('save-dialog-meta');
      const noteEl = document.getElementById('save-dialog-note');
      const confirmBtn = document.getElementById('save-dialog-confirm-btn');
      const cancelBtn = document.getElementById('save-dialog-cancel-btn');

      if (!modal || !confirmBtn || !cancelBtn || !nameInput) {
        triggerDownload(blob, suggestedName, mimeType);
        showToast(`${suggestedName} indirildi.`, 'success');
        resolve(true);
        return;
      }

      titleEl.textContent = hasPicker ? 'Kaydedilecek Konumu Seçin' : 'Çıktıyı Kaydet';
      descEl.textContent = hasPicker
        ? 'İşlem tamamlandı. Dosya adını düzenleyip kaydedeceğiniz klasörü seçebilirsiniz.'
        : 'Kaydedilecek dosya adını onaylayın veya düzenleyin.';
      nameInput.value = suggestedName;
      metaEl.textContent = `Boyut: ${formatBytes(blob.size)} • Tür: ${(mimeType || blob.type || 'application/octet-stream').split(';')[0]}`;
      confirmBtn.textContent = hasPicker ? 'Kaydedilecek Konumu Seç...' : 'Dosyayı Kaydet';

      if (hasPicker) {
        noteEl.classList.add('hidden');
        noteEl.textContent = '';
      } else {
        noteEl.textContent = 'Tarayıcınız klasör seçici penceresini desteklemiyor. Tarayıcı ayarlarından "Her dosyayı indirmeden önce nereye kaydedileceğini sor" seçeneğini açarak konum seçebilirsiniz.';
        noteEl.classList.remove('hidden');
      }

      modal.classList.remove('hidden');
      setTimeout(() => {
        nameInput.focus();
        const dotIdx = nameInput.value.lastIndexOf('.');
        if (dotIdx > 0) nameInput.setSelectionRange(0, dotIdx);
      }, 20);

      function cleanup() {
        modal.classList.add('hidden');
        confirmBtn.removeEventListener('click', onConfirm);
        cancelBtn.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onBackdrop);
        document.removeEventListener('keydown', onKeyDown);
      }

      function onCancel() {
        cleanup();
        showToast('Kaydetme işlemi iptal edildi.', 'info');
        resolve(false);
      }

      function onBackdrop(e) {
        if (e.target === modal) onCancel();
      }

      function onKeyDown(e) {
        if (e.key === 'Escape') onCancel();
        if (e.key === 'Enter' && document.activeElement === nameInput) {
          e.preventDefault();
          onConfirm();
        }
      }

      async function onConfirm() {
        const chosenName = sanitizeFilename(nameInput.value || suggestedName);
        if (hasPicker) {
          confirmBtn.disabled = true;
          try {
            const savedAs = await writeBlobWithPicker(blob, chosenName, mimeType);
            cleanup();
            showToast(`${savedAs} seçtiğiniz konuma kaydedildi.`, 'success');
            resolve(true);
          } catch (err) {
            if (err && err.name === 'AbortError') {
              cleanup();
              showToast('Kaydetme işlemi iptal edildi.', 'info');
              resolve(false);
            } else {
              // Fallback to standard download if picker fails unexpectedly
              cleanup();
              triggerDownload(blob, chosenName, mimeType);
              showToast(`${chosenName} tarayıcı indirmesiyle kaydedildi.`, 'success');
              resolve(true);
            }
          } finally {
            confirmBtn.disabled = false;
          }
        } else {
          cleanup();
          triggerDownload(blob, chosenName, mimeType);
          showToast(`${chosenName} kaydedildi.`, 'success');
          resolve(true);
        }
      }

      confirmBtn.addEventListener('click', onConfirm);
      cancelBtn.addEventListener('click', onCancel);
      modal.addEventListener('click', onBackdrop);
      document.addEventListener('keydown', onKeyDown);
    });
  }

  /**
   * Always prompt the user for where/how to save an output file.
   * Uses native File System Access API (showSaveFilePicker) when supported,
   * with a clean modal prompt when user activation expired or API is unavailable.
   * @param {Blob|Uint8Array|ArrayBuffer|string} data
   * @param {string} filename
   * @param {string} [mimeType]
   * @returns {Promise<boolean>}
   */
  async function saveFileWithPrompt(data, filename, mimeType) {
    const cleanName = sanitizeFilename(filename);
    const blob = data instanceof Blob
      ? data
      : new Blob([data], { type: mimeType || 'application/octet-stream' });
    const resolvedMime = mimeType || blob.type || 'application/octet-stream';
    const hasPicker = typeof global.showSaveFilePicker === 'function';

    if (hasPicker) {
      try {
        const savedAs = await writeBlobWithPicker(blob, cleanName, resolvedMime);
        showToast(`${savedAs} seçtiğiniz konuma kaydedildi.`, 'success');
        return true;
      } catch (err) {
        if (err && err.name === 'AbortError') {
          showToast('Kaydetme işlemi iptal edildi.', 'info');
          return false;
        }
        // TypeError happens if browser blocks an extension (e.g. .bat / .sh) in File System Access picker;
        // SecurityError / NotAllowedError happens if transient activation expired after async processing.
        const pickerBlocked = err && err.name === 'TypeError';
        return openSaveDialogModal({
          blob,
          suggestedName: cleanName,
          mimeType: resolvedMime,
          hasPicker: !pickerBlocked
        });
      }
    }

    return openSaveDialogModal({
      blob,
      suggestedName: cleanName,
      mimeType: resolvedMime,
      hasPicker: false
    });
  }

  function showToast(message, type = 'info', duration = 3500) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const palette = {
      info: 'bg-slate-900/95 border-indigo-500/40 text-slate-100',
      success: 'bg-emerald-950/95 border-emerald-500/45 text-emerald-100',
      warning: 'bg-amber-950/95 border-amber-500/45 text-amber-100',
      error: 'bg-rose-950/95 border-rose-500/45 text-rose-100'
    };

    const toast = document.createElement('div');
    toast.className = `toast-item btn-solid pointer-events-auto rounded-xl border px-4 py-3 text-xs sm:text-sm shadow-2xl backdrop-blur-md flex items-center justify-between gap-3 ${palette[type] || palette.info}`;
    toast.setAttribute('role', 'status');

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'text-current opacity-70 hover:opacity-100 text-base leading-none shrink-0';
    closeBtn.setAttribute('aria-label', 'Kapat');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => toast.remove());
    toast.appendChild(closeBtn);

    container.appendChild(toast);

    setTimeout(() => {
      if (toast.isConnected) {
        toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(6px)';
        setTimeout(() => toast.remove(), 220);
      }
    }, duration);
  }

  function bindDropZone(zoneEl, inputEl, onFiles, options = {}) {
    if (!zoneEl || !inputEl || typeof onFiles !== 'function') return;

    let dragDepth = 0;

    zoneEl.addEventListener('click', (e) => {
      if (e.target === inputEl) return;
      inputEl.value = '';
      inputEl.click();
    });

    zoneEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        inputEl.value = '';
        inputEl.click();
      }
    });

    inputEl.addEventListener('change', () => {
      if (inputEl.files && inputEl.files.length > 0) {
        onFiles(options.multiple ? Array.from(inputEl.files) : [inputEl.files[0]]);
      }
    });

    ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((evtName) => {
      zoneEl.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
    });

    zoneEl.addEventListener('dragenter', () => {
      dragDepth += 1;
      zoneEl.classList.add('drag-over');
    });

    zoneEl.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        zoneEl.classList.remove('drag-over');
      }
    });

    zoneEl.addEventListener('drop', (e) => {
      dragDepth = 0;
      zoneEl.classList.remove('drag-over');
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        onFiles(options.multiple ? Array.from(files) : [files[0]]);
      }
    });
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Fallback below
      }
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_) {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  function yieldToMain() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  OmniTools.Utils = {
    formatBytes,
    getBaseName,
    getExtension,
    sanitizeFilename,
    triggerDownload,
    saveFileWithPrompt,
    showToast,
    bindDropZone,
    copyToClipboard,
    yieldToMain,
    escapeHtml
  };
})(window);
