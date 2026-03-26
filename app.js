/* =============================================
   DocScan PWA — Application Logic
   Privacy-first, fully client-side
   ============================================= */

'use strict';

// ==========================================
// STATE
// ==========================================
const state = {
  pages: [],           // Array of { id, dataUrl, filter }
  currentEditIndex: -1,
  editOriginalDataUrl: '',
  cameraStream: null,
  facingMode: 'environment',
  tempCapturedPages: [],
  deferredInstallPrompt: null,
};

// ==========================================
// DOM REFS
// ==========================================
const $ = id => document.getElementById(id);

const splash          = $('splash');
const app             = $('app');
const emptyState      = $('empty-state');
const pagesSection    = $('pages-section');
const pagesGrid       = $('pages-grid');
const pageCount       = $('page-count');

const btnCamera       = $('btn-camera');
const btnImport       = $('btn-import');
const btnExport       = $('btn-export-pdf');
const fileInput       = $('file-input');
const btnClearAll     = $('btn-clear-all');
const btnHelp         = $('btn-help');

const cameraModal     = $('camera-modal');
const cameraVideo     = $('camera-video');
const btnCapture      = $('btn-capture');
const btnFlipCamera   = $('btn-flip-camera');
const btnCloseCamera  = $('btn-close-camera');
const btnDoneCamera   = $('btn-done-camera');
const camCountNum     = $('cam-count-num');
const captureFlash    = $('capture-flash');

const editorModal     = $('editor-modal');
const editorCanvas    = $('editor-canvas');
const btnCloseEditor  = $('btn-close-editor');
const btnSaveEdit     = $('btn-save-edit');
const toolBtns        = document.querySelectorAll('.tool-btn');

const helpModal       = $('help-modal');
const btnCloseHelp    = $('btn-close-help');

const toast           = $('toast');
const confirmOverlay  = $('confirm-overlay');
const confirmMessage  = $('confirm-message');
const confirmOk       = $('confirm-ok');
const confirmCancel   = $('confirm-cancel');

// ==========================================
// INIT
// ==========================================
window.addEventListener('DOMContentLoaded', () => {
  // Show splash, then fade out
  setTimeout(() => {
    splash.classList.add('fade-out');
    app.classList.remove('hidden');
    setTimeout(() => { splash.style.display = 'none'; }, 450);
  }, 1600);

  // Register service worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(err => {
      console.warn('SW registration failed:', err);
    });
  }

  // PWA install prompt
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    showInstallBanner();
  });

  // Load saved pages from localStorage
  loadFromStorage();

  // Bind events
  bindEvents();

  // Render initial state
  renderPages();
});

// ==========================================
// EVENT BINDINGS
// ==========================================
function bindEvents() {
  btnCamera.addEventListener('click', openCamera);
  btnImport.addEventListener('click', () => fileInput.click());
  btnExport.addEventListener('click', exportToPDF);
  btnClearAll.addEventListener('click', confirmClearAll);
  btnHelp.addEventListener('click', () => openModal(helpModal));

  fileInput.addEventListener('change', handleFileImport);

  // Camera
  btnCapture.addEventListener('click', capturePhoto);
  btnFlipCamera.addEventListener('click', flipCamera);
  btnCloseCamera.addEventListener('click', closeCamera);
  btnDoneCamera.addEventListener('click', finishCamera);

  // Editor
  btnCloseEditor.addEventListener('click', () => closeModal(editorModal));
  btnSaveEdit.addEventListener('click', saveEdit);
  toolBtns.forEach(btn => {
    btn.addEventListener('click', () => applyFilter(btn.dataset.filter, btn));
  });

  // Help
  btnCloseHelp.addEventListener('click', () => closeModal(helpModal));

  // Confirm dialog
  confirmCancel.addEventListener('click', closeConfirm);

  // Close modals on backdrop (for help)
  helpModal.addEventListener('click', e => {
    if (e.target === helpModal) closeModal(helpModal);
  });

  // Keyboard
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!editorModal.classList.contains('hidden')) closeModal(editorModal);
      else if (!helpModal.classList.contains('hidden')) closeModal(helpModal);
      else if (!cameraModal.classList.contains('hidden')) closeCamera();
    }
  });
}

// ==========================================
// STORAGE
// ==========================================
function saveToStorage() {
  try {
    const data = state.pages.map(p => ({ id: p.id, dataUrl: p.dataUrl, filter: p.filter }));
    localStorage.setItem('docscan_pages', JSON.stringify(data));
  } catch (e) {
    console.warn('Storage save failed (quota exceeded?):', e);
  }
}

function loadFromStorage() {
  try {
    const raw = localStorage.getItem('docscan_pages');
    if (raw) {
      state.pages = JSON.parse(raw);
    }
  } catch (e) {
    console.warn('Storage load failed:', e);
    state.pages = [];
  }
}

// ==========================================
// RENDER
// ==========================================
function renderPages() {
  const hasPages = state.pages.length > 0;
  emptyState.classList.toggle('hidden', hasPages);
  pagesSection.classList.toggle('hidden', !hasPages);
  btnExport.disabled = !hasPages;

  if (!hasPages) return;

  pageCount.textContent = state.pages.length;
  pagesGrid.innerHTML = '';

  state.pages.forEach((page, index) => {
    const card = createPageCard(page, index);
    pagesGrid.appendChild(card);
  });
}

function createPageCard(page, index) {
  const div = document.createElement('div');
  div.className = 'page-card';
  div.dataset.id = page.id;

  div.innerHTML = `
    <img src="${page.dataUrl}" alt="Page ${index + 1}" loading="lazy" />
    <div class="page-card-num">${String(index + 1).padStart(2, '0')}</div>
    <div class="page-card-actions">
      <button class="page-card-btn edit" title="Edit" aria-label="Edit page ${index+1}">
        <svg viewBox="0 0 18 18" fill="none">
          <path d="M2 13L11.5 3.5a2 2 0 012.8 2.8L4.8 16H2v-3z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M10 5l3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
      </button>
      <button class="page-card-btn del" title="Delete" aria-label="Delete page ${index+1}">
        <svg viewBox="0 0 18 18" fill="none">
          <path d="M3 5h12M8 5V3h2v2M7 8v6M11 8v6M4 5l1 10h8l1-10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
  `;

  div.querySelector('.edit').addEventListener('click', e => {
    e.stopPropagation();
    openEditor(index);
  });

  div.querySelector('.del').addEventListener('click', e => {
    e.stopPropagation();
    confirmDeletePage(index);
  });

  div.addEventListener('click', () => openEditor(index));

  return div;
}

// ==========================================
// CAMERA
// ==========================================
async function openCamera() {
  state.tempCapturedPages = [];
  camCountNum.textContent = '0';
  openModal(cameraModal);

  try {
    await startStream();
  } catch (err) {
    closeModal(cameraModal);
    showToast('Camera access denied or unavailable', 'error');
    console.error('Camera error:', err);
  }
}

async function startStream() {
  stopStream();
  const constraints = {
    video: {
      facingMode: state.facingMode,
      width:  { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  };
  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  state.cameraStream = stream;
  cameraVideo.srcObject = stream;
  await cameraVideo.play();
}

function stopStream() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach(t => t.stop());
    state.cameraStream = null;
  }
}

async function flipCamera() {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  try {
    await startStream();
  } catch (e) {
    state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
    showToast('Could not switch camera', 'error');
  }
}

function capturePhoto() {
  if (!state.cameraStream) return;

  const vw = cameraVideo.videoWidth  || cameraVideo.clientWidth;
  const vh = cameraVideo.videoHeight || cameraVideo.clientHeight;

  if (vw === 0 || vh === 0) {
    showToast('Camera not ready yet', 'error');
    return;
  }

  const canvas = document.createElement('canvas');
  canvas.width  = vw;
  canvas.height = vh;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(cameraVideo, 0, 0, vw, vh);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  state.tempCapturedPages.push({ id: generateId(), dataUrl, filter: 'original' });
  camCountNum.textContent = state.tempCapturedPages.length;

  // Flash animation
  captureFlash.classList.remove('hidden');
  captureFlash.classList.add('flash-anim');
  captureFlash.addEventListener('animationend', () => {
    captureFlash.classList.add('hidden');
    captureFlash.classList.remove('flash-anim');
  }, { once: true });

  showToast(`Page ${state.tempCapturedPages.length} captured`, 'success');
}

function finishCamera() {
  if (state.tempCapturedPages.length === 0) {
    closeCamera();
    return;
  }
  state.pages.push(...state.tempCapturedPages);
  state.tempCapturedPages = [];
  saveToStorage();
  renderPages();
  closeCamera();
  showToast(`${state.pages.length} page(s) saved`, 'success');
}

function closeCamera() {
  stopStream();
  closeModal(cameraModal);
  state.tempCapturedPages = [];
}

// ==========================================
// FILE IMPORT
// ==========================================
async function handleFileImport(e) {
  const files = Array.from(e.target.files);
  if (!files.length) return;

  const validFiles = files.filter(f => f.type.startsWith('image/'));
  if (validFiles.length === 0) {
    showToast('No valid image files selected', 'error');
    return;
  }

  showLoading('Importing images...');

  try {
    for (const file of validFiles) {
      const dataUrl = await readFileAsDataURL(file);
      state.pages.push({ id: generateId(), dataUrl, filter: 'original' });
    }
    saveToStorage();
    renderPages();
    showToast(`${validFiles.length} image(s) imported`, 'success');
  } catch (err) {
    showToast('Failed to import some images', 'error');
    console.error(err);
  } finally {
    hideLoading();
    fileInput.value = '';
  }
}

function readFileAsDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ==========================================
// IMAGE EDITOR
// ==========================================
function openEditor(index) {
  state.currentEditIndex = index;
  const page = state.pages[index];
  state.editOriginalDataUrl = page.dataUrl;

  openModal(editorModal);

  // Activate the current filter button
  toolBtns.forEach(btn => {
    btn.classList.toggle('active', btn.dataset.filter === page.filter);
  });

  // Draw on canvas
  drawToCanvas(page.dataUrl, page.filter);
}

function drawToCanvas(dataUrl, filter) {
  const img = new Image();
  img.onload = () => {
    const maxW = window.innerWidth  - 32;
    const maxH = window.innerHeight - 200;
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);

    editorCanvas.width  = Math.floor(img.width  * scale);
    editorCanvas.height = Math.floor(img.height * scale);

    const ctx = editorCanvas.getContext('2d');
    ctx.drawImage(img, 0, 0, editorCanvas.width, editorCanvas.height);

    if (filter && filter !== 'original') {
      applyCanvasFilter(ctx, editorCanvas.width, editorCanvas.height, filter);
    }
  };
  img.src = dataUrl;
}

function applyFilter(filterName, btn) {
  toolBtns.forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  drawToCanvas(state.editOriginalDataUrl, filterName);
}

function applyCanvasFilter(ctx, w, h, filter) {
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;

  switch (filter) {
    case 'grayscale':
      for (let i = 0; i < data.length; i += 4) {
        const gray = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
        data[i] = data[i+1] = data[i+2] = gray;
      }
      break;

    case 'contrast':
      // Grayscale + strong S-curve contrast
      for (let i = 0; i < data.length; i += 4) {
        let gray = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
        // S-curve: enhance midtone contrast
        gray = sCurve(gray / 255) * 255;
        data[i] = data[i+1] = data[i+2] = Math.min(255, Math.max(0, gray));
      }
      break;

    case 'bw':
      // Hard threshold black-and-white (Otsu-like, simple)
      {
        // Compute mean brightness
        let total = 0;
        for (let i = 0; i < data.length; i += 4) {
          total += 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
        }
        const threshold = total / (data.length / 4);
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
          const val = gray >= threshold ? 255 : 0;
          data[i] = data[i+1] = data[i+2] = val;
        }
      }
      break;

    case 'warm':
      // Warm tone: slight red/yellow push
      for (let i = 0; i < data.length; i += 4) {
        data[i]   = Math.min(255, data[i]   * 1.12);  // R
        data[i+1] = Math.min(255, data[i+1] * 1.05);  // G
        data[i+2] = Math.min(255, data[i+2] * 0.88);  // B
      }
      break;
  }

  ctx.putImageData(imageData, 0, 0);
}

function sCurve(t) {
  // Smooth step — enhances contrast around midtones
  const factor = 2.2;
  if (t < 0.5) {
    return 0.5 * Math.pow(2 * t, factor);
  } else {
    return 1 - 0.5 * Math.pow(2 * (1 - t), factor);
  }
}

function saveEdit() {
  const idx = state.currentEditIndex;
  if (idx < 0 || idx >= state.pages.length) return;

  const activeBtn = document.querySelector('.tool-btn.active');
  const filter    = activeBtn ? activeBtn.dataset.filter : 'original';

  // Get the edited canvas data
  const editedDataUrl = editorCanvas.toDataURL('image/jpeg', 0.88);

  // Store the filtered image as new dataUrl, keep filter name for reference
  state.pages[idx] = {
    ...state.pages[idx],
    dataUrl: editedDataUrl,
    filter: filter,
  };

  saveToStorage();
  renderPages();
  closeModal(editorModal);
  showToast('Page updated', 'success');
}

// ==========================================
// PDF EXPORT
// ==========================================
async function exportToPDF() {
  if (state.pages.length === 0) return;

  showLoading(`Building PDF (${state.pages.length} page${state.pages.length > 1 ? 's' : ''})...`);

  try {
    const { jsPDF } = window.jspdf;
    let pdf = null;

    for (let i = 0; i < state.pages.length; i++) {
      const page = state.pages[i];
      const { width, height } = await getImageDimensions(page.dataUrl);

      // Orientation based on image shape
      const orientation = width >= height ? 'landscape' : 'portrait';
      const pdfW = orientation === 'portrait' ? 210 : 297;
      const pdfH = orientation === 'portrait' ? 297 : 210;

      if (i === 0) {
        pdf = new jsPDF({ orientation, unit: 'mm', format: [pdfW, pdfH] });
      } else {
        pdf.addPage([pdfW, pdfH], orientation);
      }

      // Fit image into page with padding
      const margin = 8;
      const maxW = pdfW - margin * 2;
      const maxH = pdfH - margin * 2;
      const scale = Math.min(maxW / width, maxH / height);
      const imgW = width  * scale;
      const imgH = height * scale;
      const x = (pdfW - imgW) / 2;
      const y = (pdfH - imgH) / 2;

      const fmt = page.dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      pdf.addImage(page.dataUrl, fmt, x, y, imgW, imgH, undefined, 'FAST');
    }

    const filename = `DocScan_${formatDate()}.pdf`;
    pdf.save(filename);

    showToast('PDF downloaded!', 'success');
  } catch (err) {
    console.error('PDF export failed:', err);
    showToast('PDF export failed', 'error');
  } finally {
    hideLoading();
  }
}

function getImageDimensions(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.width, height: img.height });
    img.onerror = reject;
    img.src = dataUrl;
  });
}

function formatDate() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}_${String(d.getHours()).padStart(2,'0')}${String(d.getMinutes()).padStart(2,'0')}`;
}

// ==========================================
// DELETE / CLEAR
// ==========================================
function confirmDeletePage(index) {
  showConfirm(`Delete page ${index + 1}?`, () => {
    state.pages.splice(index, 1);
    saveToStorage();
    renderPages();
    showToast('Page deleted');
  });
}

function confirmClearAll() {
  showConfirm(`Delete all ${state.pages.length} pages?`, () => {
    state.pages = [];
    saveToStorage();
    renderPages();
    showToast('All pages cleared');
  });
}

// ==========================================
// MODAL HELPERS
// ==========================================
function openModal(modal) {
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeModal(modal) {
  modal.classList.add('hidden');
  document.body.style.overflow = '';
}

// ==========================================
// TOAST
// ==========================================
let toastTimer = null;

function showToast(message, type = '') {
  toast.textContent = message;
  toast.className = `toast show${type ? ' ' + type : ''}`;

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 2600);
}

// ==========================================
// CONFIRM DIALOG
// ==========================================
let confirmCallback = null;

function showConfirm(message, onOk) {
  confirmMessage.textContent = message;
  confirmCallback = onOk;
  confirmOverlay.classList.remove('hidden');

  confirmOk.onclick = () => {
    closeConfirm();
    if (confirmCallback) confirmCallback();
  };
}

function closeConfirm() {
  confirmOverlay.classList.add('hidden');
  confirmCallback = null;
}

// ==========================================
// LOADING OVERLAY
// ==========================================
let loadingOverlay = null;

function showLoading(message = 'Processing...') {
  if (!loadingOverlay) {
    loadingOverlay = document.createElement('div');
    loadingOverlay.id = 'loading-overlay';
    loadingOverlay.innerHTML = `
      <div class="loading-spinner"></div>
      <span class="loading-text" id="loading-text">${message}</span>
    `;
    document.body.appendChild(loadingOverlay);
  } else {
    loadingOverlay.classList.remove('hidden');
    const lt = document.getElementById('loading-text');
    if (lt) lt.textContent = message;
  }
}

function hideLoading() {
  if (loadingOverlay) loadingOverlay.classList.add('hidden');
}

// ==========================================
// PWA INSTALL BANNER
// ==========================================
function showInstallBanner() {
  if (document.getElementById('install-banner')) return;

  const banner = document.createElement('div');
  banner.id = 'install-banner';
  banner.className = 'install-banner';
  banner.innerHTML = `
    <div class="install-banner-text">
      <strong>Install DocScan</strong>
      <span>Add to home screen for offline use</span>
    </div>
    <button class="install-banner-btn" id="btn-install">Install</button>
    <button class="install-banner-close" id="btn-banner-close" aria-label="Close">
      <svg viewBox="0 0 14 14" fill="none"><path d="M1 1l12 12M13 1L1 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
    </button>
  `;

  document.body.appendChild(banner);

  document.getElementById('btn-install').onclick = async () => {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        showToast('App installed!', 'success');
      }
      state.deferredInstallPrompt = null;
    }
    banner.classList.add('hidden');
  };

  document.getElementById('btn-banner-close').onclick = () => {
    banner.classList.add('hidden');
  };
}

// ==========================================
// UTILITIES
// ==========================================
function generateId() {
  return `page_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}
