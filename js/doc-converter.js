(function (global) {
  'use strict';

  const OmniTools = (global.OmniTools = global.OmniTools || {});

  const SAMPLE_MARKDOWN = `# YerelStüdyo — Türkçe Doküman Testi

Bu belge **Markdown (.md)** dosyasından tarayıcı içinde *doğrudan* dönüştürülmüştür.

## Türkçe Karakter Desteği
Küçük harfler: ç, ğ, ı, ö, ş, ü  
Büyük harfler: Ç, Ğ, İ, Ö, Ş, Ü

> Şişelenmiş vişne suyu, ılık süt ve üzüm kabuğu ile hazırlanmış örnek metin.

## Özellik Özeti Tablosu

| Modül | Kullanılan Teknoloji | İşlem Yeri |
| :--- | :--- | :--- |
| PDF Bölücü | pdf-lib + JSZip | Tarayıcı Belleği |
| Video & Ses | FFmpeg.wasm | WebAssembly |
| Dokümanlar | Mammoth, Marked, SheetJS, jsPDF | %100 İstemci |

### Kod Örneği
\`\`\`bash
yt-dlp -x --audio-format mp3 --audio-quality 0 "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
\`\`\`
`;

  function stripScripts(html) {
    return String(html || '').replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  }

  function buildStandaloneHtml(bodyHtml, title) {
    const Utils = OmniTools.Utils;
    return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${Utils.escapeHtml(title || 'Doküman')}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Arial, sans-serif;
      max-width: 820px;
      margin: 40px auto;
      padding: 0 24px;
      color: #0f172a;
      line-height: 1.65;
      background: #ffffff;
    }
    h1, h2, h3 { color: #0f172a; margin-top: 1.5em; margin-bottom: 0.5em; }
    table { width: 100%; border-collapse: collapse; margin: 1.2em 0; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 12px; text-align: left; }
    th { background: #f1f5f9; }
    blockquote { border-left: 4px solid #6366f1; margin: 1em 0; padding: 8px 16px; background: #f8fafc; color: #334155; }
    pre { background: #0f172a; color: #e2e8f0; padding: 14px; border-radius: 8px; overflow-x: auto; }
    code { font-family: Consolas, Monaco, monospace; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; }
    pre code { background: transparent; padding: 0; }
    img { max-width: 100%; height: auto; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
  }

  async function waitForImages(container) {
    const imgs = Array.from(container.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          new Promise((resolve) => {
            if (img.complete) return resolve();
            img.onload = resolve;
            img.onerror = resolve;
          })
      )
    );
  }

  /**
   * Render HTML content via html2canvas (for full UTF-8 / Turkish support) and paginate cleanly into A4 PDF.
   */
  async function htmlToMultiPagePdf(bodyHtml, filename, triggerBtn) {
    const Utils = OmniTools.Utils;
    if (!global.html2canvas || !global.jspdf || !global.jspdf.jsPDF) {
      Utils.showToast('PDF oluşturma kütüphaneleri yüklenemedi.', 'error');
      return;
    }

    const originalText = triggerBtn ? triggerBtn.textContent : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = 'PDF Oluşturuluyor...';
    }

    const surface = document.createElement('div');
    surface.className = 'pdf-print-surface';
    surface.style.cssText = [
      'position: fixed',
      'left: -99999px',
      'top: 0',
      'width: 794px',
      'padding: 36px',
      'background: #ffffff',
      'color: #0f172a',
      'box-sizing: border-box',
      'font-family: Inter, Arial, sans-serif'
    ].join(';');
    surface.innerHTML = stripScripts(bodyHtml) || '<p>(Boş içerik)</p>';
    document.body.appendChild(surface);

    try {
      await waitForImages(surface);
      await Utils.yieldToMain();

      const canvas = await global.html2canvas(surface, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        windowWidth: 794
      });

      const { jsPDF } = global.jspdf;
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
      const pageW = pdf.internal.pageSize.getWidth(); // 210
      const pageH = pdf.internal.pageSize.getHeight(); // 297
      const margin = 10;
      const usableW = pageW - margin * 2; // 190
      const usableH = pageH - margin * 2; // 277

      const sliceHeightPx = Math.max(1, Math.floor(canvas.width * (usableH / usableW)));
      let yOffset = 0;
      let pageIndex = 0;

      while (yOffset < canvas.height) {
        const currentSliceH = Math.min(sliceHeightPx, canvas.height - yOffset);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = currentSliceH;

        const ctx = sliceCanvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
        ctx.drawImage(
          canvas,
          0,
          yOffset,
          canvas.width,
          currentSliceH,
          0,
          0,
          canvas.width,
          currentSliceH
        );

        const imgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
        const imgHeightMm = (currentSliceH / canvas.width) * usableW;

        if (pageIndex > 0) {
          pdf.addPage();
        }
        pdf.addImage(imgData, 'JPEG', margin, margin, usableW, imgHeightMm);

        yOffset += currentSliceH;
        pageIndex += 1;
      }

      const finalName = Utils.sanitizeFilename(filename).replace(/\.pdf$/i, '') + '.pdf';
      const pdfBlob = pdf.output('blob');
      await Utils.saveFileWithPrompt(pdfBlob, finalName, 'application/pdf');
    } catch (err) {
      Utils.showToast(`PDF oluşturulamadı: ${err && err.message ? err.message : 'Hata'}`, 'error');
    } finally {
      surface.remove();
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.textContent = originalText;
      }
    }
  }

  /* =========================================================== */
  /* SUB-MODULE A: WORD (.docx) -> HTML / METIN / PDF            */
  /* =========================================================== */
  function initWordModule() {
    const Utils = OmniTools.Utils;
    const dropzone = document.getElementById('docx-dropzone');
    const fileInput = document.getElementById('docx-file-input');
    const workspace = document.getElementById('docx-workspace');
    const fileNameEl = document.getElementById('docx-file-name');
    const fileSizeEl = document.getElementById('docx-file-size');
    const previewBox = document.getElementById('docx-preview-box');
    const warningsBox = document.getElementById('docx-warnings');
    const toggleBtns = document.querySelectorAll('.docx-preview-toggle');
    const exportHtmlBtn = document.getElementById('docx-export-html');
    const exportTxtBtn = document.getElementById('docx-export-txt');
    const exportPdfBtn = document.getElementById('docx-export-pdf');
    const clearBtn = document.getElementById('docx-clear-btn');

    if (!dropzone || !fileInput) return;

    const state = {
      baseName: 'belge',
      html: '',
      text: '',
      previewMode: 'html'
    };

    function renderPreview() {
      if (state.previewMode === 'html') {
        previewBox.className = 'rounded-xl bg-white text-slate-900 p-6 max-h-96 overflow-y-auto custom-scroll doc-render-preview';
        previewBox.innerHTML = state.html || '<p class="text-slate-500">İçerik bulunamadı.</p>';
      } else {
        previewBox.className = 'rounded-xl bg-[#0b0f19] border border-white/10 text-slate-200 p-5 max-h-96 overflow-y-auto custom-scroll font-mono text-xs whitespace-pre-wrap';
        previewBox.textContent = state.text || '(Boş metin)';
      }
    }

    async function handleDocxFile(files) {
      const file = files && files[0];
      if (!file) return;
      if (Utils.getExtension(file.name) !== 'docx') {
        Utils.showToast('Lütfen .docx uzantılı bir Word dosyası seçin.', 'error');
        return;
      }
      if (!global.mammoth) {
        Utils.showToast('Mammoth.js kütüphanesi yüklenemedi.', 'error');
        return;
      }

      try {
        const arrayBuffer = await file.arrayBuffer();
        const [htmlResult, textResult] = await Promise.all([
          global.mammoth.convertToHtml({ arrayBuffer }),
          global.mammoth.extractRawText({ arrayBuffer })
        ]);

        state.baseName = Utils.sanitizeFilename(Utils.getBaseName(file.name));
        state.html = stripScripts(htmlResult.value || '');
        state.text = textResult.value || '';

        fileNameEl.textContent = file.name;
        fileSizeEl.textContent = Utils.formatBytes(file.size);

        const warnings = (htmlResult.messages || []).filter((m) => m.type === 'warning');
        if (warnings.length > 0) {
          warningsBox.textContent = `Not: ${warnings.length} biçimlendirme uyarısı algılandı, içerik başarıyla çıkarıldı.`;
          warningsBox.classList.remove('hidden');
        } else {
          warningsBox.classList.add('hidden');
        }

        dropzone.classList.add('hidden');
        workspace.classList.remove('hidden');
        renderPreview();
        Utils.showToast('Word belgesi başarıyla okundu.', 'success');
      } catch (err) {
        Utils.showToast(`Word dosyası okunamadı: ${err && err.message ? err.message : 'Geçersiz .docx'}`, 'error');
      }
    }

    Utils.bindDropZone(dropzone, fileInput, handleDocxFile, { multiple: false });

    toggleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.previewMode = btn.dataset.docxPreview === 'text' ? 'text' : 'html';
        toggleBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderPreview();
      });
    });

    exportHtmlBtn.addEventListener('click', () => {
      const fullHtml = buildStandaloneHtml(state.html, state.baseName);
      Utils.saveFileWithPrompt(fullHtml, `${state.baseName}.html`, 'text/html;charset=utf-8');
    });

    exportTxtBtn.addEventListener('click', () => {
      Utils.saveFileWithPrompt(state.text, `${state.baseName}.txt`, 'text/plain;charset=utf-8');
    });

    exportPdfBtn.addEventListener('click', () => {
      htmlToMultiPagePdf(state.html, `${state.baseName}.pdf`, exportPdfBtn);
    });

    clearBtn.addEventListener('click', () => {
      state.html = '';
      state.text = '';
      workspace.classList.add('hidden');
      dropzone.classList.remove('hidden');
      warningsBox.classList.add('hidden');
    });
  }

  /* =========================================================== */
  /* SUB-MODULE B: MARKDOWN (.md) -> HTML / PDF                  */
  /* =========================================================== */
  function initMarkdownModule() {
    const Utils = OmniTools.Utils;
    const dropzone = document.getElementById('md-dropzone');
    const fileInput = document.getElementById('md-file-input');
    const editor = document.getElementById('md-editor');
    const preview = document.getElementById('md-preview');
    const sampleBtn = document.getElementById('md-load-sample-btn');
    const clearBtn = document.getElementById('md-clear-btn');
    const filenameInput = document.getElementById('md-filename-input');
    const exportHtmlBtn = document.getElementById('md-export-html');
    const exportPdfBtn = document.getElementById('md-export-pdf');

    if (!editor || !preview) return;

    function getRenderedHtml() {
      const raw = editor.value || '';
      if (!global.marked) {
        return `<pre>${Utils.escapeHtml(raw)}</pre>`;
      }
      const parsed = global.marked.parse(raw, { gfm: true, breaks: true });
      return stripScripts(parsed);
    }

    function updatePreview() {
      const html = getRenderedHtml();
      preview.innerHTML = html || '<p class="text-slate-400">Canlı önizleme burada görünecek...</p>';
    }

    async function handleMarkdownFile(files) {
      const file = files && files[0];
      if (!file) return;
      try {
        const text = await file.text();
        editor.value = text;
        filenameInput.value = Utils.sanitizeFilename(Utils.getBaseName(file.name)) || 'dokuman';
        updatePreview();
        Utils.showToast(`${file.name} yüklendi.`, 'success');
      } catch (err) {
        Utils.showToast('Markdown dosyası okunamadı.', 'error');
      }
    }

    Utils.bindDropZone(dropzone, fileInput, handleMarkdownFile, { multiple: false });
    editor.addEventListener('input', updatePreview);

    sampleBtn.addEventListener('click', () => {
      editor.value = SAMPLE_MARKDOWN;
      filenameInput.value = 'ornek-dokuman';
      updatePreview();
    });

    clearBtn.addEventListener('click', () => {
      editor.value = '';
      updatePreview();
    });

    exportHtmlBtn.addEventListener('click', () => {
      if (!editor.value.trim()) {
        Utils.showToast('Lütfen önce Markdown içeriği girin.', 'warning');
        return;
      }
      const base = Utils.sanitizeFilename(filenameInput.value || 'dokuman');
      const fullHtml = buildStandaloneHtml(getRenderedHtml(), base);
      Utils.saveFileWithPrompt(fullHtml, `${base}.html`, 'text/html;charset=utf-8');
    });

    exportPdfBtn.addEventListener('click', () => {
      if (!editor.value.trim()) {
        Utils.showToast('Lütfen önce Markdown içeriği girin.', 'warning');
        return;
      }
      const base = Utils.sanitizeFilename(filenameInput.value || 'dokuman');
      htmlToMultiPagePdf(getRenderedHtml(), `${base}.pdf`, exportPdfBtn);
    });

    updatePreview();
  }

  /* =========================================================== */
  /* SUB-MODULE C: EXCEL (.xlsx) <-> CSV / JSON                  */
  /* =========================================================== */
  function initExcelModule() {
    const Utils = OmniTools.Utils;
    const dropzone = document.getElementById('excel-dropzone');
    const fileInput = document.getElementById('excel-file-input');
    const workspace = document.getElementById('excel-workspace');
    const typeBadge = document.getElementById('excel-file-type-badge');
    const fileNameEl = document.getElementById('excel-file-name');
    const statsEl = document.getElementById('excel-stats');
    const sheetWrap = document.getElementById('excel-sheet-wrap');
    const sheetSelect = document.getElementById('excel-sheet-select');
    const previewWrap = document.getElementById('excel-preview-table-wrap');
    const exportCsvBtn = document.getElementById('excel-export-csv');
    const exportJsonBtn = document.getElementById('excel-export-json');
    const exportXlsxBtn = document.getElementById('excel-export-xlsx');
    const clearBtn = document.getElementById('excel-clear-btn');

    if (!dropzone || !fileInput) return;

    const state = {
      workbook: null,
      baseName: 'tablo',
      sourceExt: 'xlsx'
    };

    function getActiveSheet() {
      if (!state.workbook) return null;
      const name = sheetSelect.value || state.workbook.SheetNames[0];
      return state.workbook.Sheets[name] || null;
    }

    function renderPreviewTable() {
      const sheet = getActiveSheet();
      if (!sheet || !global.XLSX) return;

      const rows = global.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      const totalRows = rows.length;
      const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
      statsEl.textContent = `${totalRows} satır • ${maxCols} sütun`;

      if (totalRows === 0) {
        previewWrap.innerHTML = '<p class="p-4 text-xs text-slate-400">Bu sayfa boş görünüyor.</p>';
        return;
      }

      const previewLimit = Math.min(totalRows, 25);
      const table = document.createElement('table');
      table.className = 'w-full text-left border-collapse text-xs';

      const thead = document.createElement('thead');
      thead.className = 'bg-slate-900 text-slate-200 sticky top-0';
      const headRow = document.createElement('tr');
      const headerCells = rows[0] || [];
      for (let c = 0; c < maxCols; c += 1) {
        const th = document.createElement('th');
        th.className = 'px-3 py-2 border-b border-white/10 font-semibold whitespace-nowrap';
        th.textContent = headerCells[c] !== undefined && headerCells[c] !== '' ? String(headerCells[c]) : `Sütun ${c + 1}`;
        headRow.appendChild(th);
      }
      thead.appendChild(headRow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      tbody.className = 'divide-y divide-white/5 text-slate-300';
      for (let r = 1; r < previewLimit; r += 1) {
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-white/[0.02]';
        const rowData = rows[r] || [];
        for (let c = 0; c < maxCols; c += 1) {
          const td = document.createElement('td');
          td.className = 'px-3 py-2 whitespace-nowrap max-w-xs truncate';
          td.textContent = rowData[c] !== undefined ? String(rowData[c]) : '';
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      table.appendChild(tbody);

      previewWrap.innerHTML = '';
      previewWrap.appendChild(table);

      if (totalRows > previewLimit) {
        const note = document.createElement('p');
        note.className = 'px-3 py-2 text-[11px] text-slate-500 border-t border-white/5';
        note.textContent = `Önizlemede ilk ${previewLimit} satır gösteriliyor (toplam ${totalRows} satır). İndirmede tüm veriler korunur.`;
        previewWrap.appendChild(note);
      }
    }

    async function handleSpreadsheetFile(files) {
      const file = files && files[0];
      if (!file) return;
      if (!global.XLSX) {
        Utils.showToast('SheetJS (xlsx) kütüphanesi yüklenemedi.', 'error');
        return;
      }

      const ext = Utils.getExtension(file.name);
      if (!['xlsx', 'xls', 'csv'].includes(ext)) {
        Utils.showToast('Lütfen .xlsx, .xls veya .csv dosyası seçin.', 'error');
        return;
      }

      try {
        const buffer = await file.arrayBuffer();
        let wb;
        if (ext === 'csv') {
          let text = new TextDecoder('utf-8').decode(buffer);
          if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
          wb = global.XLSX.read(text, { type: 'string' });
        } else {
          wb = global.XLSX.read(buffer, { type: 'array' });
        }

        if (!wb.SheetNames || wb.SheetNames.length === 0) {
          throw new Error('Dosyada çalışma sayfası bulunamadı.');
        }

        state.workbook = wb;
        state.baseName = Utils.sanitizeFilename(Utils.getBaseName(file.name));
        state.sourceExt = ext;

        typeBadge.textContent = ext.toUpperCase();
        fileNameEl.textContent = file.name;

        sheetSelect.innerHTML = '';
        wb.SheetNames.forEach((name) => {
          const opt = document.createElement('option');
          opt.value = name;
          opt.textContent = name;
          sheetSelect.appendChild(opt);
        });
        sheetWrap.classList.toggle('hidden', wb.SheetNames.length <= 1);

        // Highlight target formats based on source type
        if (ext === 'csv') {
          exportCsvBtn.classList.add('hidden');
          exportXlsxBtn.classList.remove('hidden');
        } else {
          exportCsvBtn.classList.remove('hidden');
          exportXlsxBtn.classList.add('hidden');
        }

        dropzone.classList.add('hidden');
        workspace.classList.remove('hidden');
        renderPreviewTable();
        Utils.showToast(`${file.name} başarıyla içe aktarıldı.`, 'success');
      } catch (err) {
        Utils.showToast(`Tablo okunamadı: ${err && err.message ? err.message : 'Geçersiz dosya'}`, 'error');
      }
    }

    Utils.bindDropZone(dropzone, fileInput, handleSpreadsheetFile, { multiple: false });
    sheetSelect.addEventListener('change', renderPreviewTable);

    exportCsvBtn.addEventListener('click', () => {
      const sheet = getActiveSheet();
      if (!sheet) return;
      const csv = '\uFEFF' + global.XLSX.utils.sheet_to_csv(sheet);
      const outName = `${state.baseName}.csv`;
      Utils.saveFileWithPrompt(csv, outName, 'text/csv;charset=utf-8');
    });

    exportJsonBtn.addEventListener('click', () => {
      const sheet = getActiveSheet();
      if (!sheet) return;
      const rows = global.XLSX.utils.sheet_to_json(sheet, { defval: '' });
      const json = JSON.stringify(rows, null, 2);
      const outName = `${state.baseName}.json`;
      Utils.saveFileWithPrompt(json, outName, 'application/json;charset=utf-8');
    });

    exportXlsxBtn.addEventListener('click', () => {
      if (!state.workbook) return;
      const outArray = global.XLSX.write(state.workbook, { bookType: 'xlsx', type: 'array' });
      const outName = `${state.baseName}.xlsx`;
      Utils.saveFileWithPrompt(
        outArray,
        outName,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
    });

    clearBtn.addEventListener('click', () => {
      state.workbook = null;
      previewWrap.innerHTML = '';
      workspace.classList.add('hidden');
      dropzone.classList.remove('hidden');
    });
  }

  /* =========================================================== */
  /* SUB-MODULE D: IMAGES (JPG / PNG) -> PDF                     */
  /* =========================================================== */
  function initImagesModule() {
    const Utils = OmniTools.Utils;
    const dropzone = document.getElementById('img-dropzone');
    const fileInput = document.getElementById('img-file-input');
    const workspace = document.getElementById('img-workspace');
    const countBadge = document.getElementById('img-count-badge');
    const addMoreBtn = document.getElementById('img-add-more-btn');
    const clearBtn = document.getElementById('img-clear-btn');
    const listEl = document.getElementById('img-list');
    const layoutSelect = document.getElementById('img-layout-select');
    const marginSelect = document.getElementById('img-margin-select');
    const filenameInput = document.getElementById('img-pdf-filename');
    const exportBtn = document.getElementById('img-export-pdf-btn');

    if (!dropzone || !fileInput) return;

    const items = []; // { id, file, name, size, width, height, url, isPng }
    let nextId = 1;

    function loadImageMeta(file) {
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          resolve({
            id: nextId++,
            file,
            name: file.name,
            size: file.size,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            url,
            isPng: Utils.getExtension(file.name) === 'png' || file.type === 'image/png'
          });
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error(`${file.name} yüklenemedi.`));
        };
        img.src = url;
      });
    }

    function renderList() {
      listEl.innerHTML = '';
      countBadge.textContent = `${items.length} Görsel`;

      if (items.length === 0) {
        workspace.classList.add('hidden');
        dropzone.classList.remove('hidden');
        return;
      }

      dropzone.classList.add('hidden');
      workspace.classList.remove('hidden');

      items.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = 'rounded-xl bg-slate-900/80 border border-white/10 p-3 flex items-center gap-3';

        const thumb = document.createElement('img');
        thumb.src = item.url;
        thumb.alt = item.name;
        thumb.className = 'w-14 h-14 rounded-lg object-cover bg-slate-800 shrink-0';

        const info = document.createElement('div');
        info.className = 'min-w-0 flex-1';

        const title = document.createElement('p');
        title.className = 'text-xs font-medium text-white truncate';
        title.textContent = `${idx + 1}. ${item.name}`;

        const meta = document.createElement('p');
        meta.className = 'text-[11px] text-slate-400 mt-0.5';
        meta.textContent = `${item.width}×${item.height} px • ${Utils.formatBytes(item.size)}`;

        info.appendChild(title);
        info.appendChild(meta);

        const actions = document.createElement('div');
        actions.className = 'flex items-center gap-1 shrink-0';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.title = 'Yukarı Taşı';
        upBtn.disabled = idx === 0;
        upBtn.className = 'px-2 py-1 rounded bg-white/5 hover:bg-white/15 disabled:opacity-30 text-xs text-slate-200';
        upBtn.textContent = '↑';
        upBtn.addEventListener('click', () => {
          if (idx === 0) return;
          const tmp = items[idx - 1];
          items[idx - 1] = items[idx];
          items[idx] = tmp;
          renderList();
        });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.title = 'Aşağı Taşı';
        downBtn.disabled = idx === items.length - 1;
        downBtn.className = 'px-2 py-1 rounded bg-white/5 hover:bg-white/15 disabled:opacity-30 text-xs text-slate-200';
        downBtn.textContent = '↓';
        downBtn.addEventListener('click', () => {
          if (idx === items.length - 1) return;
          const tmp = items[idx + 1];
          items[idx + 1] = items[idx];
          items[idx] = tmp;
          renderList();
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.title = 'Kaldır';
        delBtn.className = 'px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-xs text-rose-300';
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', () => {
          const removed = items.splice(idx, 1)[0];
          if (removed) URL.revokeObjectURL(removed.url);
          renderList();
        });

        actions.appendChild(upBtn);
        actions.appendChild(downBtn);
        actions.appendChild(delBtn);

        card.appendChild(thumb);
        card.appendChild(info);
        card.appendChild(actions);
        listEl.appendChild(card);
      });
    }

    async function handleImageFiles(files) {
      const list = Array.from(files || []);
      const valid = list.filter((f) => {
        const ext = Utils.getExtension(f.name);
        return ['jpg', 'jpeg', 'png'].includes(ext) || ['image/jpeg', 'image/png'].includes(f.type);
      });

      if (valid.length === 0) {
        Utils.showToast('Lütfen JPG veya PNG formatında görseller seçin.', 'error');
        return;
      }

      let added = 0;
      for (const file of valid) {
        try {
          const meta = await loadImageMeta(file);
          items.push(meta);
          added += 1;
        } catch (err) {
          Utils.showToast(err.message, 'warning');
        }
      }

      if (added > 0) {
        renderList();
        Utils.showToast(`${added} görsel eklendi.`, 'success');
      }
    }

    function normalizeImageToDataUrl(item) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = item.width;
          canvas.height = item.height;
          const ctx = canvas.getContext('2d');
          if (!item.isPng) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
          }
          ctx.drawImage(img, 0, 0);
          const format = item.isPng ? 'PNG' : 'JPEG';
          const dataUrl = item.isPng
            ? canvas.toDataURL('image/png')
            : canvas.toDataURL('image/jpeg', 0.92);
          resolve({ dataUrl, format });
        };
        img.onerror = () => reject(new Error(`${item.name} işlenemedi.`));
        img.src = item.url;
      });
    }

    async function buildPdfFromImages() {
      if (items.length === 0) return;
      if (!global.jspdf || !global.jspdf.jsPDF) {
        Utils.showToast('jsPDF kütüphanesi yüklenemedi.', 'error');
        return;
      }

      exportBtn.disabled = true;
      const originalLabel = exportBtn.textContent;
      exportBtn.textContent = 'PDF Birleştiriliyor...';

      try {
        const { jsPDF } = global.jspdf;
        const layout = layoutSelect.value; // a4-portrait | a4-landscape | original
        const margin = parseFloat(marginSelect.value) || 0;
        const pxToMm = 25.4 / 96;

        let pdf = null;

        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          const { dataUrl, format } = await normalizeImageToDataUrl(item);

          let pageOrientation = 'p';
          let pageFormat = 'a4';

          if (layout === 'a4-landscape') {
            pageOrientation = 'l';
          } else if (layout === 'original') {
            const wMm = Math.max(20, item.width * pxToMm + margin * 2);
            const hMm = Math.max(20, item.height * pxToMm + margin * 2);
            pageOrientation = wMm > hMm ? 'l' : 'p';
            pageFormat = [wMm, hMm];
          }

          if (i === 0) {
            pdf = new jsPDF({ orientation: pageOrientation, unit: 'mm', format: pageFormat });
          } else {
            pdf.addPage(pageFormat, pageOrientation);
          }

          const pageW = pdf.internal.pageSize.getWidth();
          const pageH = pdf.internal.pageSize.getHeight();
          const availW = Math.max(10, pageW - margin * 2);
          const availH = Math.max(10, pageH - margin * 2);

          const scale = Math.min(availW / item.width, availH / item.height);
          const drawW = item.width * scale;
          const drawH = item.height * scale;
          const x = (pageW - drawW) / 2;
          const y = (pageH - drawH) / 2;

          pdf.addImage(dataUrl, format, x, y, drawW, drawH);
          await Utils.yieldToMain();
        }

        const outName = Utils.sanitizeFilename(filenameInput.value || 'gorseller').replace(/\.pdf$/i, '') + '.pdf';
        const pdfBlob = pdf.output('blob');
        await Utils.saveFileWithPrompt(pdfBlob, outName, 'application/pdf');
      } catch (err) {
        Utils.showToast(`PDF oluşturma hatası: ${err && err.message ? err.message : 'Hata'}`, 'error');
      } finally {
        exportBtn.disabled = false;
        exportBtn.textContent = originalLabel;
      }
    }

    Utils.bindDropZone(dropzone, fileInput, handleImageFiles, { multiple: true });

    addMoreBtn.addEventListener('click', () => {
      fileInput.value = '';
      fileInput.click();
    });

    clearBtn.addEventListener('click', () => {
      while (items.length > 0) {
        const removed = items.pop();
        if (removed) URL.revokeObjectURL(removed.url);
      }
      renderList();
    });

    exportBtn.addEventListener('click', buildPdfFromImages);
  }

  function initSubTabs() {
    const btns = document.querySelectorAll('.doc-subtab');
    const panels = {
      word: document.getElementById('doc-panel-word'),
      markdown: document.getElementById('doc-panel-markdown'),
      excel: document.getElementById('doc-panel-excel'),
      images: document.getElementById('doc-panel-images')
    };

    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.docTab;
        btns.forEach((b) => b.classList.toggle('active', b === btn));
        Object.keys(panels).forEach((pKey) => {
          if (panels[pKey]) {
            panels[pKey].classList.toggle('hidden', pKey !== key);
          }
        });
      });
    });
  }

  function init() {
    initSubTabs();
    initWordModule();
    initMarkdownModule();
    initExcelModule();
    initImagesModule();
  }

  OmniTools.DocConverter = { init };
})(window);
