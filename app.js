const STATIC_MODE = true; // Free GitHub Pages edition: browser-only, no backend/API calls.
const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const localSizes = {
  poster: [
    { id: 'p-5x7', title: '5 × 7 in', width: 5, height: 7, ratio: 5 / 7, cost: 0 },
    { id: 'p-8x10', title: '8 × 10 in', width: 8, height: 10, ratio: 4 / 5, cost: 0 },
    { id: 'p-11x14', title: '11 × 14 in', width: 11, height: 14, ratio: 11 / 14, cost: 0 },
    { id: 'p-12x18', title: '12 × 18 in', width: 12, height: 18, ratio: 2 / 3, cost: 0 },
    { id: 'p-16x20', title: '16 × 20 in', width: 16, height: 20, ratio: 4 / 5, cost: 0 },
    { id: 'p-18x24', title: '18 × 24 in', width: 18, height: 24, ratio: 3 / 4, cost: 0 },
    { id: 'p-20x30', title: '20 × 30 in', width: 20, height: 30, ratio: 2 / 3, cost: 0 }
  ],
  canvas: [
    { id: 'c-8x10', title: '8 × 10 in', width: 8, height: 10, ratio: 4 / 5, cost: 0 },
    { id: 'c-12x16', title: '12 × 16 in', width: 12, height: 16, ratio: 3 / 4, cost: 0 },
    { id: 'c-16x20', title: '16 × 20 in', width: 16, height: 20, ratio: 4 / 5, cost: 0 },
    { id: 'c-18x24', title: '18 × 24 in', width: 18, height: 24, ratio: 3 / 4, cost: 0 },
    { id: 'c-24x36', title: '24 × 36 in', width: 24, height: 36, ratio: 2 / 3, cost: 0 }
  ]
};

const state = {
  kind: 'poster',
  photo: null,
  photoUrl: null,
  image: null,
  focalX: 0.5,
  focalY: 0.5,
  selected: new Set(['p-8x10', 'p-12x18', 'p-16x20']),
  prices: {},
  printifyConfigured: false,
  shops: [],
  shopId: '',
  blueprints: [],
  providers: [],
  variants: [],
  selectedBlueprint: '',
  selectedProvider: '',
  apiMode: false,
  products: JSON.parse(localStorage.getItem('stillframe-products') || '[]')
};

function showLogin() { $('#login-modal').hidden = false; setTimeout(() => $('#studio-password').focus(), 50); }

function toast(message, type = 'success') {
  const node = document.createElement('div');
  node.className = `toast ${type === 'error' ? 'error' : ''}`;
  node.textContent = message;
  $('#toast-region').append(node);
  setTimeout(() => node.remove(), 4300);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(sessionStorage.getItem('stillframe-app-password') ? { 'x-app-password': sessionStorage.getItem('stillframe-app-password') } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) showLogin();
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.details = data.details;
    throw error;
  }
  return data;
}

function setView(name) {
  $$('.view').forEach(view => view.classList.toggle('active', view.id === `view-${name}`));
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === name));
  const labels = { studio: 'Studio', library: 'My products', connections: 'Connections' };
  $('#topbar-title').textContent = labels[name] || 'Studio';
  if (name === 'library') renderLibrary();
  if (name === 'connections') refreshStatus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

$$('.nav-item').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$$('[data-go-studio]').forEach(button => button.addEventListener('click', () => setView('studio')));

function currentSizeItems() {
  return state.apiMode ? state.variants : localSizes[state.kind];
}

function parseDimensions(item) {
  const title = String(item.title || item.name || '');
  const match = title.match(/(\d+(?:\.\d+)?)\s*(?:in(?:ches?)?|")?\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:in(?:ches?)?|")?/i);
  if (match) {
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width > 0 && height > 0) return { width, height, ratio: width / height };
  }
  const placeholder = Array.isArray(item.placeholders) ? item.placeholders.find(p => Number(p.width) > 0 && Number(p.height) > 0) : null;
  if (placeholder) return { width: null, height: null, ratio: Number(placeholder.width) / Number(placeholder.height) };
  const optVals = (item.options || []).map(v => String(v)).join(' ');
  const optMatch = optVals.match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
  if (optMatch) {
    const width = Number(optMatch[1]); const height = Number(optMatch[2]);
    if (width && height) return { width, height, ratio: width / height };
  }
  return { width: null, height: null, ratio: 4 / 5 };
}

function formatRatio(ratio) {
  if (!Number.isFinite(ratio)) return '—';
  const known = [[2/3,'2:3'],[3/4,'3:4'],[4/5,'4:5'],[5/7,'5:7'],[1,'1:1'],[3/2,'3:2']];
  const closest = known.sort((a,b) => Math.abs(a[0]-ratio)-Math.abs(b[0]-ratio))[0];
  return Math.abs(closest[0] - ratio) < 0.035 ? closest[1] : `${ratio.toFixed(2)}:1`;
}

function renderSizes() {
  const items = currentSizeItems();
  const container = $('#size-list');
  container.innerHTML = '';
  if (!items.length) {
    container.innerHTML = '<div class="catalog-hint">No available variants were returned for this provider.</div>';
    updateActionState();
    return;
  }
  items.forEach(item => {
    const key = String(item.id);
    const dims = parseDimensions(item);
    const defaultPrice = state.apiMode ? Math.max(14.99, Number(item.cost || 0) / 100 * 2.5) : (state.kind === 'canvas' ? 34.99 : 18.99);
    if (state.prices[key] == null) state.prices[key] = defaultPrice.toFixed(2);
    const label = item.title || item.name || key;
    const selected = state.selected.has(key);
    const wrapper = document.createElement('div');
    wrapper.className = `size-option ${selected ? 'selected' : ''}`;
    wrapper.innerHTML = `
      <input type="checkbox" ${selected ? 'checked' : ''} aria-label="Select ${escapeHtml(label)}" />
      <span class="size-label">${escapeHtml(label)}</span>
      <span class="size-ratio">${formatRatio(dims.ratio)}</span>
      <input class="size-price" type="number" min="1" step="0.01" value="${escapeAttribute(state.prices[key])}" aria-label="Selling price for ${escapeAttribute(label)}" />`;
    const checkbox = wrapper.querySelector('input[type="checkbox"]');
    const priceInput = wrapper.querySelector('.size-price');
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selected.add(key); else state.selected.delete(key);
      wrapper.classList.toggle('selected', checkbox.checked);
      updateQuality(); updateActionState();
    });
    priceInput.addEventListener('input', () => {
      state.prices[key] = priceInput.value;
      updateActionState();
    });
    container.append(wrapper);
  });
  $('#size-subtitle').textContent = state.apiMode ? 'Select the exact sizes available from this Printify provider.' : 'Preview and export these sizes now; connect Printify to create live products.';
  $('#select-sizes').textContent = state.selected.size === items.length ? 'Clear all' : 'Select all';
  updateQuality();
  updateActionState();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
}
function escapeAttribute(value) { return escapeHtml(value).replace(/`/g, '&#96;'); }

function setKind(kind) {
  if (state.kind === kind) return;
  state.kind = kind;
  state.selected.clear();
  const defaults = localSizes[kind];
  defaults.slice(0, 3).forEach(item => state.selected.add(item.id));
  state.apiMode = false;
  state.variants = [];
  state.blueprints = [];
  state.providers = [];
  $('#canvas-options').hidden = kind !== 'canvas';
  $$('.product-tab').forEach(button => {
    button.classList.toggle('active', button.dataset.kind === kind);
    button.setAttribute('aria-selected', button.dataset.kind === kind ? 'true' : 'false');
  });
  $('#catalog-selectors').hidden = !state.printifyConfigured;
  renderSizes();
  updatePreview();
  if (state.printifyConfigured) loadCatalog();
}
$$('.product-tab').forEach(button => button.addEventListener('click', () => setKind(button.dataset.kind)));

$('#select-sizes').addEventListener('click', () => {
  const items = currentSizeItems();
  if (state.selected.size === items.length) state.selected.clear();
  else items.forEach(item => state.selected.add(String(item.id)));
  renderSizes();
});

function choosePhoto(file) {
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Please choose a JPG, PNG, or WEBP image.', 'error');
  if (file.size > 25 * 1024 * 1024) return toast('That file is over 25 MB. Choose a smaller export.', 'error');
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      state.photo = file;
      state.photoUrl = reader.result;
      state.image = img;
      $('#upload-empty').hidden = true;
      $('#photo-workspace').hidden = false;
      $('#replace-photo').hidden = false;
      $('#main-photo').src = state.photoUrl;
      $('#photo-name').textContent = file.name;
      $('#photo-dimensions').textContent = `${img.naturalWidth.toLocaleString()} × ${img.naturalHeight.toLocaleString()} px`;
      $('#photo-file-size').textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB · ${file.type.split('/')[1].toUpperCase()}`;
      if (!$('#product-title').value.trim()) {
        const name = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        $('#product-title').value = `${name} — Fine Art Photo Print`.slice(0, 140);
      }
      $('#mini-preview-image').classList.add('has-photo');
      updatePreview(); updateQuality(); updateActionState();
      $('#save-indicator').innerHTML = '<span class="save-dot"></span> Photo ready in this session';
    };
    img.onerror = () => toast('This image could not be opened. Try exporting it as a JPG.', 'error');
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

$('#browse-photo').addEventListener('click', () => $('#photo-input').click());
$('#replace-photo').addEventListener('click', () => $('#photo-input').click());
$('#photo-input').addEventListener('change', event => choosePhoto(event.target.files?.[0]));
$('#upload-card').addEventListener('dragover', event => { event.preventDefault(); $('#upload-card').classList.add('drag-over'); });
$('#upload-card').addEventListener('dragleave', () => $('#upload-card').classList.remove('drag-over'));
$('#upload-card').addEventListener('drop', event => {
  event.preventDefault(); $('#upload-card').classList.remove('drag-over');
  choosePhoto(event.dataTransfer.files?.[0]);
});

$('#focal-x').addEventListener('input', event => {
  state.focalX = Number(event.target.value) / 100;
  $('#focal-x-value').textContent = `${event.target.value}%`;
  updatePreview();
});
$('#focal-y').addEventListener('input', event => {
  state.focalY = Number(event.target.value) / 100;
  $('#focal-y-value').textContent = `${event.target.value}%`;
  updatePreview();
});

function updatePreview() {
  const item = currentSizeItems().find(item => state.selected.has(String(item.id))) || currentSizeItems()[0];
  const ratio = item ? parseDimensions(item).ratio : 4/5;
  const preview = $('#crop-preview-inner');
  preview.style.aspectRatio = String(ratio);
  if (ratio >= 1) { preview.style.width = '100%'; preview.style.height = 'auto'; }
  else { preview.style.height = '100%'; preview.style.width = 'auto'; }
  preview.innerHTML = '';
  if (state.photoUrl) {
    const image = document.createElement('img');
    image.src = state.photoUrl;
    image.alt = 'Crop preview';
    image.style.objectPosition = `${state.focalX * 100}% ${state.focalY * 100}%`;
    preview.append(image);
    $('#mini-preview-image').style.backgroundImage = `linear-gradient(rgba(220,229,220,.28),rgba(220,229,220,.28)),url("${state.photoUrl}")`;
    $('#mini-preview-image').style.backgroundSize = 'cover';
    $('#mini-preview-image').style.backgroundPosition = 'center';
    $('#mini-preview-image').querySelector('.mini-frame').style.backgroundImage = `url("${state.photoUrl}")`;
    $('#mini-preview-image').querySelector('.mini-frame').style.backgroundSize = 'cover';
    $('#mini-preview-image').querySelector('.mini-frame').style.backgroundPosition = `${state.focalX * 100}% ${state.focalY * 100}%`;
    $('#mini-preview-image').querySelector('.mini-frame span').textContent = '';
  } else {
    preview.innerHTML = '<span>YOUR IMAGE</span>';
    $('#mini-preview-image').style.backgroundImage = '';
    $('#mini-preview-image').querySelector('.mini-frame').style.backgroundImage = '';
    $('#mini-preview-image').querySelector('.mini-frame span').textContent = 'STILLFRAME';
  }
}

function updateQuality() {
  if (!state.image) return;
  const items = currentSizeItems().filter(item => state.selected.has(String(item.id)));
  const minDpi = items.length ? Math.min(...items.map(item => {
    const dims = parseDimensions(item);
    if (!dims.width || !dims.height) return Math.min(state.image.naturalWidth / 12, state.image.naturalHeight / 16);
    return Math.min(state.image.naturalWidth / dims.width, state.image.naturalHeight / dims.height);
  })) : Math.min(state.image.naturalWidth / 20, state.image.naturalHeight / 30);
  const pill = $('#quality-pill');
  if (minDpi >= 240) { pill.textContent = 'High resolution'; pill.className = 'quality-pill'; }
  else if (minDpi >= 150) { pill.textContent = 'Good for most sizes'; pill.className = 'quality-pill'; }
  else { pill.textContent = 'Low resolution warning'; pill.className = 'quality-pill warning'; }
}

function updateActionState() {
  const selectedCount = currentSizeItems().filter(item => state.selected.has(String(item.id))).length;
  $('#export-files').disabled = !state.photo || !selectedCount;
  const readyToCreate = !STATIC_MODE && state.photo && state.printifyConfigured && state.apiMode && state.shopId && state.selectedBlueprint && state.selectedProvider && selectedCount > 0;
  $('#create-product').disabled = true;
  if (STATIC_MODE) $('#action-footnote').textContent = state.photo ? 'Your files are ready to export. Upload them to Printify manually to create products.' : 'Upload a photograph to begin. All editing and export tools are free.';
  else if (!state.photo) $('#action-footnote').textContent = 'Upload a photograph to begin. Connect Printify to create live products.';
  else if (!state.printifyConfigured) $('#action-footnote').textContent = 'You can export print-ready files now. Connect Printify from the Connections page to create live products.';
  else if (!state.shopId) $('#action-footnote').textContent = 'Choose a Printify shop in Connections before creating a product.';
  else if (!state.apiMode || !state.selectedProvider) $('#action-footnote').textContent = 'Choose a Printify product and provider to load its live sizes.';
  else if (!selectedCount) $('#action-footnote').textContent = 'Select at least one available size.';
  else $('#action-footnote').textContent = `${selectedCount} size${selectedCount === 1 ? '' : 's'} selected · Create the product in your Printify shop.`;
}

function cropDataUrl(ratio, dims, outputType = 'image/jpeg') {
  if (!state.image) throw new Error('Upload a photograph first.');
  const source = state.image;
  let targetW, targetH;
  if (dims.width && dims.height) {
    targetW = Math.round(dims.width * 300);
    targetH = Math.round(dims.height * 300);
  } else {
    const longEdge = 5400;
    if (ratio >= 1) { targetW = longEdge; targetH = Math.round(longEdge / ratio); }
    else { targetH = longEdge; targetW = Math.round(longEdge * ratio); }
  }
  const scale = Math.min(1, 9000 / Math.max(targetW, targetH), Math.sqrt(42000000 / (targetW * targetH)));
  targetW = Math.max(900, Math.round(targetW * scale));
  targetH = Math.max(900, Math.round(targetH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW; canvas.height = targetH;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, targetW, targetH);
  const sourceRatio = source.naturalWidth / source.naturalHeight;
  let sx = 0, sy = 0, sw = source.naturalWidth, sh = source.naturalHeight;
  if (sourceRatio > ratio) {
    sw = source.naturalHeight * ratio;
    sx = (source.naturalWidth - sw) * state.focalX;
  } else {
    sh = source.naturalWidth / ratio;
    sy = (source.naturalHeight - sh) * state.focalY;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return canvas.toDataURL(outputType, 0.94);
}

function selectedItems() {
  return currentSizeItems().filter(item => state.selected.has(String(item.id)));
}
function filenameBase() {
  return (state.photo?.name || 'photograph').replace(/\.[^.]+$/, '').replace(/[^a-z0-9-_]+/gi, '-').replace(/^-|-$/g, '') || 'photograph';
}
function downloadData(dataUrl, filename) {
  const link = document.createElement('a');
  link.href = dataUrl; link.download = filename; document.body.append(link); link.click(); link.remove();
}

$('#export-files').addEventListener('click', async () => {
  const items = selectedItems();
  if (!items.length || !state.photo) return;
  const button = $('#export-files');
  button.disabled = true; button.textContent = 'Preparing files…';
  try {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const dims = parseDimensions(item);
      const crop = cropDataUrl(dims.ratio, dims);
      const safeSize = String(item.title || item.id).replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '');
      downloadData(crop, `${filenameBase()}-${safeSize}-300dpi.jpg`);
      await new Promise(resolve => setTimeout(resolve, 130));
    }
    toast(`${items.length} fitted print file${items.length === 1 ? '' : 's'} exported.`);
  } catch (error) { toast(error.message, 'error'); }
  finally { button.disabled = false; button.innerHTML = '<span class="download-icon">↓</span> Export print files'; updateActionState(); }
});

async function refreshStatus() {
  if (STATIC_MODE) {
    state.printifyConfigured = false;
    $('#top-status-dot').classList.add('connected');
    $('#top-status-text').textContent = 'Free studio · Local mode';
    $('#side-connection-dot').classList.remove('connected');
    $('#printify-badge').textContent = 'Manual workflow';
    $('#catalog-selectors').hidden = true;
    $('#shop-select').innerHTML = '<option value="">Manual Printify workflow</option>';
    $('#shop-channel-note').textContent = 'Export files here, then upload them to Printify.';
    updateActionState();
    return;
  }
  try {
    const data = await api('/api/status');
    $('#login-modal').hidden = true;
    state.printifyConfigured = Boolean(data.printifyConfigured);
    const connected = state.printifyConfigured && !data.error;
    $('#top-status-dot').classList.toggle('connected', connected);
    $('#top-status-text').textContent = connected ? 'Printify connected' : 'Printify not connected';
    $('#side-connection-dot').classList.toggle('connected', connected);
    $('#printify-badge').textContent = connected ? 'Connected' : 'Not connected';
    $('#printify-badge').classList.toggle('connected', connected);
    $('#catalog-selectors').hidden = !state.printifyConfigured;
    if (data.error) toast(data.error, 'error');
    if (connected) {
      await loadShops(data.shops || []);
      if (state.shopId) loadCatalog();
    } else {
      $('#shop-select').innerHTML = '<option value="">Connect Printify to load your shops</option>';
      $('#shop-channel-note').textContent = data.setup || 'Add a server-side Printify token to load shops.';
    }
    updateActionState();
  } catch (error) { if (!String(error.message).includes('Studio authorization')) toast(error.message, 'error'); }
}

async function loadShops(prefetched = null) {
  try {
    const shops = prefetched || await api('/api/shops');
    state.shops = shops;
    const picker = $('#shop-select');
    picker.innerHTML = '';
    if (!shops.length) {
      picker.innerHTML = '<option value="">No Printify shops found</option>';
      state.shopId = '';
      $('#shop-channel-note').textContent = 'Create a shop in Printify, then refresh.';
      return;
    }
    shops.forEach(shop => {
      const option = document.createElement('option');
      option.value = String(shop.id);
      option.textContent = `${shop.title} · ${shop.sales_channel || 'unconnected'}`;
      picker.append(option);
    });
    const chosen = shops.find(shop => String(shop.id) === state.shopId) || shops.find(shop => String(shop.id) === localStorage.getItem('stillframe-shop-id')) || shops.find(shop => String(shop.id) === String(window.STILLFRAME_DEFAULT_SHOP_ID || '')) || shops[0];
    state.shopId = String(chosen.id);
    picker.value = state.shopId;
    updateShopNote();
    localStorage.setItem('stillframe-shop-id', state.shopId);
    updateActionState();
  } catch (error) { $('#shop-channel-note').textContent = error.message; toast(error.message, 'error'); }
}

function updateShopNote() {
  const shop = state.shops.find(item => String(item.id) === state.shopId);
  if (!shop) return;
  const channel = String(shop.sales_channel || 'disconnected').toLowerCase();
  if (channel === 'etsy') $('#shop-channel-note').textContent = '✓ This shop is connected to Etsy in Printify.';
  else $('#shop-channel-note').textContent = `This shop is connected to “${channel}”. Connect Etsy inside Printify to publish these products to Etsy.`;
}
$('#shop-select').addEventListener('change', () => {
  state.shopId = $('#shop-select').value;
  localStorage.setItem('stillframe-shop-id', state.shopId);
  updateShopNote();
  state.apiMode = false; state.selectedBlueprint = ''; state.selectedProvider = ''; state.variants = [];
  if (state.printifyConfigured) loadCatalog();
  updateActionState();
});
$('#refresh-shops').addEventListener('click', () => refreshStatus());

async function loadCatalog() {
  if (!state.printifyConfigured) return;
  $('#catalog-selectors').hidden = false;
  $('#catalog-hint').textContent = 'Loading available products…';
  try {
    const blueprints = await api(`/api/catalog?kind=${state.kind}`);
    state.blueprints = blueprints;
    const picker = $('#blueprint-select');
    picker.innerHTML = '<option value="">Choose a product</option>';
    blueprints.forEach(blueprint => {
      const option = document.createElement('option');
      option.value = blueprint.id;
      option.textContent = `${blueprint.title}${blueprint.brand ? ` · ${blueprint.brand}` : ''}`;
      picker.append(option);
    });
    $('#catalog-hint').textContent = blueprints.length ? 'Choose a product, then select one of its print providers.' : 'No matching products were found. Try the other product type or check the Printify catalog.';
    state.apiMode = false; state.selectedBlueprint = ''; state.selectedProvider = ''; state.providers = []; state.variants = [];
    $('#provider-select').innerHTML = '<option value="">Choose a provider</option>';
    state.selected.clear();
    renderSizes();
  } catch (error) {
    $('#catalog-hint').textContent = error.message;
    toast(error.message, 'error');
  }
}

$('#blueprint-select').addEventListener('change', async () => {
  const blueprintId = $('#blueprint-select').value;
  state.selectedBlueprint = blueprintId; state.selectedProvider = ''; state.providers = []; state.variants = []; state.apiMode = false; state.selected.clear();
  $('#provider-select').innerHTML = '<option value="">Loading providers…</option>';
  renderSizes();
  if (!blueprintId) return;
  try {
    const providers = await api(`/api/catalog/${encodeURIComponent(blueprintId)}/providers`);
    state.providers = providers;
    const picker = $('#provider-select');
    picker.innerHTML = '<option value="">Choose a provider</option>';
    providers.forEach(provider => {
      const option = document.createElement('option'); option.value = provider.id;
      const timing = provider.production_time?.average ? ` · ~${provider.production_time.average} days` : '';
      option.textContent = `${provider.title}${timing}`; picker.append(option);
    });
    $('#catalog-hint').textContent = providers.length ? 'Choose a provider to load available size variants.' : 'No providers are currently listed for this product.';
  } catch (error) { $('#provider-select').innerHTML = '<option value="">Could not load providers</option>'; toast(error.message, 'error'); }
});

$('#provider-select').addEventListener('change', async () => {
  const providerId = $('#provider-select').value;
  state.selectedProvider = providerId; state.variants = []; state.apiMode = false; state.selected.clear();
  renderSizes();
  if (!providerId || !state.selectedBlueprint) return;
  $('#catalog-hint').textContent = 'Loading live sizes and print costs…';
  try {
    const variants = await api(`/api/catalog/${encodeURIComponent(state.selectedBlueprint)}/providers/${encodeURIComponent(providerId)}/variants`);
    state.variants = variants.filter(variant => variant.is_available !== false);
    state.apiMode = true;
    state.variants.slice(0, Math.min(4, state.variants.length)).forEach(variant => state.selected.add(String(variant.id)));
    $('#catalog-hint').textContent = `${state.variants.length} in-stock size variants loaded. Printify will validate artwork quality when the product is created.`;
    renderSizes(); updatePreview();
  } catch (error) { $('#catalog-hint').textContent = error.message; toast(error.message, 'error'); }
});

function makeThumbnail() {
  if (!state.image) return '';
  const canvas = document.createElement('canvas');
  const ratio = state.image.naturalWidth / state.image.naturalHeight;
  canvas.width = ratio >= 1 ? 320 : Math.round(320 * ratio);
  canvas.height = ratio >= 1 ? Math.round(320 / ratio) : 320;
  const ctx = canvas.getContext('2d');
  const dims = { width: null, height: null, ratio };
  const srcRatio = state.image.naturalWidth / state.image.naturalHeight;
  let sx = 0, sy = 0, sw = state.image.naturalWidth, sh = state.image.naturalHeight;
  if (srcRatio > ratio) { sw = state.image.naturalHeight * ratio; sx = (state.image.naturalWidth-sw)*state.focalX; }
  else { sh = state.image.naturalWidth / ratio; sy = (state.image.naturalHeight-sh)*state.focalY; }
  ctx.drawImage(state.image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', .78);
}

function storeProduct(product) {
  const data = {
    id: product.id || `local-${Date.now()}`,
    title: $('#product-title').value.trim() || state.photo.name,
    kind: state.kind,
    sizes: selectedItems().map(item => item.title || item.id),
    thumbnail: makeThumbnail(),
    createdAt: new Date().toISOString(),
    status: 'Created in Printify',
    printifyUrl: product.id ? `https://printify.com/app/products/${product.id}` : ''
  };
  state.products.unshift(data);
  state.products = state.products.slice(0, 50);
  localStorage.setItem('stillframe-products', JSON.stringify(state.products));
  $('#library-count').textContent = state.products.length;
  return data;
}

$('#create-product').addEventListener('click', async () => {
  if (STATIC_MODE) { toast('This free GitHub Pages edition exports files only. Upload them to Printify manually.', 'error'); return; }
  if (!state.apiMode || !state.photo) return;
  const button = $('#create-product');
  button.disabled = true; button.innerHTML = 'Creating product… <span>⌁</span>';
  try {
    const variants = selectedItems();
    const payloadVariants = [];
    for (const item of variants) {
      const dims = parseDimensions(item);
      const imageData = cropDataUrl(dims.ratio, dims);
      const priceDollars = Number(state.prices[String(item.id)]);
      if (!Number.isFinite(priceDollars) || priceDollars < 1) throw new Error(`Enter a valid selling price for ${item.title}.`);
      payloadVariants.push({
        id: item.id,
        price: Math.round(priceDollars * 100),
        imageData,
        fileName: `${filenameBase()}-${String(item.title).replace(/[^a-z0-9]+/gi, '-')}.jpg`
      });
    }
    const tags = $('#product-tags').value.split(',').map(tag => tag.trim()).filter(Boolean);
    const result = await api('/api/products', {
      method: 'POST',
      body: JSON.stringify({
        shopId: state.shopId,
        blueprintId: Number(state.selectedBlueprint),
        printProviderId: Number(state.selectedProvider),
        title: $('#product-title').value.trim() || `${filenameBase()} — Fine Art Photo Print`,
        description: $('#product-description').value.trim(),
        tags,
        isCanvas: state.kind === 'canvas',
        canvasSides: $('#canvas-sides').value,
        variants: payloadVariants
      })
    });
    storeProduct(result.product || {});
    const product = result.product || {};
    $('#modal-summary').textContent = `“${product.title || $('#product-title').value}” was created successfully in your Printify shop.`;
    $('#result-details').innerHTML = `<strong>Printify product ID:</strong> ${escapeHtml(product.id || 'Created')}<br><strong>Variants:</strong> ${variants.length} size options<br><strong>Shop:</strong> ${escapeHtml(state.shops.find(shop => String(shop.id) === state.shopId)?.title || state.shopId)}<br><strong>Next:</strong> Finish Etsy publishing in Printify if this shop is Etsy-connected.`;
    $('#product-modal').hidden = false;
    toast('Product created in Printify.');
  } catch (error) {
    toast(error.message, 'error');
    console.error(error);
  } finally {
    button.innerHTML = 'Create in Printify <span>↗</span>';
    updateActionState();
  }
});

$('#close-modal').addEventListener('click', () => $('#product-modal').hidden = true);
$('#keep-creating').addEventListener('click', () => $('#product-modal').hidden = true);
$('#view-library-after-create').addEventListener('click', () => { $('#product-modal').hidden = true; setView('library'); });
$('#product-modal').addEventListener('click', event => { if (event.target === $('#product-modal')) $('#product-modal').hidden = true; });

function renderLibrary() {
  $('#library-count').textContent = state.products.length;
  const grid = $('#library-grid');
  if (!state.products.length) {
    grid.innerHTML = '<div class="empty-library"><div class="empty-library-icon">▤</div><h3>Your product library is waiting.</h3><p>Create your first print to see it here.</p><button class="button button-dark" data-go-studio>Start creating <span>↗</span></button></div>';
    grid.querySelector('[data-go-studio]')?.addEventListener('click', () => setView('studio'));
    return;
  }
  grid.innerHTML = '';
  state.products.forEach(product => {
    const card = document.createElement('div'); card.className = 'library-card';
    const thumb = document.createElement('div'); thumb.className = 'library-thumb';
    if (product.thumbnail) { const img = document.createElement('img'); img.src = product.thumbnail; img.alt = ''; thumb.append(img); }
    else thumb.textContent = 'STILLFRAME';
    const details = document.createElement('div');
    const title = document.createElement('strong'); title.textContent = product.title;
    const desc = document.createElement('p'); desc.textContent = `${product.kind === 'canvas' ? 'Canvas' : 'Fine art print'} · ${(product.sizes || []).slice(0, 4).join(', ')}${(product.sizes || []).length > 4 ? '…' : ''}`;
    const meta = document.createElement('span'); meta.className = 'lib-meta'; meta.textContent = `${new Date(product.createdAt).toLocaleDateString()} · ${product.id}`;
    details.append(title, desc, meta);
    const status = document.createElement('span'); status.className = 'lib-status'; status.textContent = 'Created in Printify';
    card.append(thumb, details, status); grid.append(card);
  });
}

$('#product-title').addEventListener('input', updateActionState);
$('#product-description').addEventListener('input', updateActionState);
$('#product-tags').addEventListener('input', updateActionState);


$('#login-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const password = $('#studio-password').value;
  const button = $('#login-submit'); button.disabled = true; button.textContent = 'Checking…';
  try {
    const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Unable to unlock this workspace.');
    sessionStorage.setItem('stillframe-app-password', password);
    $('#login-error').textContent = ''; $('#studio-password').value = ''; $('#login-modal').hidden = true;
    await refreshStatus(); toast('Studio unlocked.');
  } catch (error) { $('#login-error').textContent = error.message; }
  finally { button.disabled = false; button.innerHTML = 'Unlock studio <span>↗</span>'; }
});

// Initialize with a clean local workspace. Printify is queried only through the server.
renderSizes();
$('#library-count').textContent = state.products.length;
refreshStatus();
