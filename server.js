import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const PORT = Number(process.env.PORT || 3000);
const PRINTIFY_BASE = 'https://api.printify.com/v1';

app.disable('x-powered-by');
app.use(express.json({ limit: '55mb' }));
app.use((req, res, next) => {
  // Google Sites needs to be able to embed this app in an iframe.
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://sites.google.com https://*.google.com https://*.googleusercontent.com");
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

app.post('/api/auth', (req, res) => {
  const expected = process.env.APP_PASSWORD;
  if (!process.env.PRINTIFY_API_TOKEN) return res.json({ ok: true, authRequired: false });
  if (!expected) return res.status(503).json({ error: 'Set APP_PASSWORD on the server before enabling a public Printify connection.' });
  const supplied = String(req.body?.password || '');
  const expectedHash = createHash('sha256').update(expected).digest();
  const suppliedHash = createHash('sha256').update(supplied).digest();
  if (!timingSafeEqual(expectedHash, suppliedHash)) return res.status(401).json({ error: 'That studio password is not correct.' });
  res.json({ ok: true, authRequired: true });
});

app.use('/api', (req, res, next) => {
  if (req.path === '/auth' || !process.env.PRINTIFY_API_TOKEN) return next();
  const expected = process.env.APP_PASSWORD;
  if (!expected) return res.status(503).json({ error: 'Set APP_PASSWORD on the server before enabling a public Printify connection.' });
  const supplied = String(req.get('x-app-password') || '');
  const expectedHash = createHash('sha256').update(expected).digest();
  const suppliedHash = createHash('sha256').update(supplied).digest();
  if (!timingSafeEqual(expectedHash, suppliedHash)) return res.status(401).json({ error: 'Studio authorization required.' });
  next();
});

function requirePrintify(res) {
  if (!process.env.PRINTIFY_API_TOKEN) {
    res.status(503).json({
      error: 'Printify is not connected yet.',
      setup: 'Add PRINTIFY_API_TOKEN to the server environment, restart the app, then refresh this page.'
    });
    return false;
  }
  return true;
}

async function printifyRequest(endpoint, options = {}) {
  const response = await fetch(`${PRINTIFY_BASE}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.PRINTIFY_API_TOKEN}`,
      'User-Agent': 'StillframePrintStudio/1.0 (Node.js)',
      'Content-Type': 'application/json;charset=utf-8',
      ...(options.headers || {})
    }
  });
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : null; }
  catch { data = { message: raw }; }
  if (!response.ok) {
    const message = data?.message || data?.errors?.reason || `Printify returned HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status;
    error.details = data;
    throw error;
  }
  return data;
}

app.get('/api/status', async (_req, res) => {
  const configured = Boolean(process.env.PRINTIFY_API_TOKEN);
  if (!configured) return res.json({ printifyConfigured: false, shopIdConfigured: Boolean(process.env.PRINTIFY_SHOP_ID) });
  try {
    const shops = await printifyRequest('/shops.json');
    res.json({
      printifyConfigured: true,
      shopIdConfigured: Boolean(process.env.PRINTIFY_SHOP_ID),
      shops: Array.isArray(shops) ? shops.map(({ id, title, sales_channel }) => ({ id, title, sales_channel })) : []
    });
  } catch (error) {
    res.status(error.status || 502).json({ printifyConfigured: true, error: error.message, details: error.details });
  }
});

app.get('/api/shops', async (_req, res) => {
  if (!requirePrintify(res)) return;
  try {
    const shops = await printifyRequest('/shops.json');
    res.json(Array.isArray(shops) ? shops : []);
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, details: error.details });
  }
});

app.get('/api/catalog', async (req, res) => {
  if (!requirePrintify(res)) return;
  const kind = String(req.query.kind || 'poster').toLowerCase();
  const terms = kind === 'canvas' ? ['canvas'] : ['poster', 'print', 'fine art'];
  try {
    const blueprints = await printifyRequest('/catalog/blueprints.json');
    const matches = (Array.isArray(blueprints) ? blueprints : []).filter(item => {
      const name = String(item.title || '').toLowerCase();
      return terms.some(term => name.includes(term));
    }).slice(0, 80);
    res.json(matches);
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, details: error.details });
  }
});

app.get('/api/catalog/:blueprintId/providers', async (req, res) => {
  if (!requirePrintify(res)) return;
  try {
    const providers = await printifyRequest(`/catalog/blueprints/${encodeURIComponent(req.params.blueprintId)}/print_providers.json`);
    res.json(Array.isArray(providers) ? providers : []);
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, details: error.details });
  }
});

app.get('/api/catalog/:blueprintId/providers/:providerId/variants', async (req, res) => {
  if (!requirePrintify(res)) return;
  try {
    const variants = await printifyRequest(`/catalog/blueprints/${encodeURIComponent(req.params.blueprintId)}/print_providers/${encodeURIComponent(req.params.providerId)}/variants.json`);
    res.json(Array.isArray(variants) ? variants : []);
  } catch (error) {
    res.status(error.status || 502).json({ error: error.message, details: error.details });
  }
});

function cleanBase64(dataUrl) {
  if (typeof dataUrl !== 'string') throw new Error('An image file is missing.');
  const match = dataUrl.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw new Error('The generated print image must be PNG, JPG, or WebP.');
  return { mime: `image/${match[1].toLowerCase().replace('jpg', 'jpeg')}`, contents: match[2] };
}

app.post('/api/products', async (req, res) => {
  if (!requirePrintify(res)) return;
  const body = req.body || {};
  const shopId = String(body.shopId || process.env.PRINTIFY_SHOP_ID || '');
  const blueprintId = Number(body.blueprintId);
  const printProviderId = Number(body.printProviderId);
  const requestedVariants = Array.isArray(body.variants) ? body.variants : [];
  if (!shopId || !Number.isFinite(blueprintId) || !Number.isFinite(printProviderId) || requestedVariants.length === 0) {
    return res.status(400).json({ error: 'Choose a Printify shop, product, print provider, and at least one size.' });
  }

  try {
    // Re-fetch catalog variants server-side so the client cannot invent variant IDs or print-area positions.
    const liveVariants = await printifyRequest(`/catalog/blueprints/${blueprintId}/print_providers/${printProviderId}/variants.json`);
    const liveMap = new Map((Array.isArray(liveVariants) ? liveVariants : []).map(v => [String(v.id), v]));
    const selected = requestedVariants.map(item => {
      const live = liveMap.get(String(item.id));
      if (!live || live.is_available === false) throw new Error(`A selected size is no longer available (variant ${item.id}). Refresh the catalog and try again.`);
      const price = Math.round(Number(item.price));
      if (!Number.isFinite(price) || price < 100) throw new Error(`Enter a valid selling price for ${live.title || item.id}.`);
      return { input: item, live, price };
    });

    // Build one uploaded artwork file for each distinct crop image. The browser has already fitted
    // each image to the actual variant's printable-area ratio before sending it here.
    const uploadCache = new Map();
    for (const entry of selected) {
      const image = cleanBase64(entry.input.imageData);
      const cacheKey = entry.input.imageData;
      if (!uploadCache.has(cacheKey)) {
        const uploaded = await printifyRequest('/uploads/images.json', {
          method: 'POST',
          body: JSON.stringify({
            file_name: String(entry.input.fileName || `stillframe-${entry.live.id}.jpg`).replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 120),
            contents: image.contents
          })
        });
        uploadCache.set(cacheKey, uploaded);
      }
      entry.uploaded = uploadCache.get(cacheKey);
    }

    const areaGroups = new Map();
    for (const entry of selected) {
      const firstPlaceholder = Array.isArray(entry.live.placeholders) && entry.live.placeholders.length
        ? entry.live.placeholders
        : [{ position: 'front' }];
      const placeholderKey = firstPlaceholder.map(p => p.position).sort().join('|');
      const groupKey = `${entry.uploaded.id}::${placeholderKey}`;
      if (!areaGroups.has(groupKey)) {
        areaGroups.set(groupKey, {
          variant_ids: [],
          placeholders: firstPlaceholder.map(p => ({
            position: p.position,
            images: [{ id: entry.uploaded.id, x: 0.5, y: 0.5, scale: 1, angle: 0 }]
          }))
        });
      }
      areaGroups.get(groupKey).variant_ids.push(entry.live.id);
    }

    const isCanvas = Boolean(body.isCanvas);
    const createPayload = {
      title: String(body.title || 'Fine Art Photograph').trim().slice(0, 140),
      description: String(body.description || '').trim().slice(0, 5000),
      tags: (Array.isArray(body.tags) ? body.tags : []).map(t => String(t).trim().slice(0, 20)).filter(Boolean).slice(0, 13),
      blueprint_id: blueprintId,
      print_provider_id: printProviderId,
      variants: selected.map((entry, index) => ({
        id: entry.live.id,
        price: entry.price,
        is_enabled: true,
        is_default: index === 0
      })),
      print_areas: [...areaGroups.values()].map(area => ({
        ...area,
        ...(isCanvas ? { print_details: { print_on_side: body.canvasSides === 'mirror' ? 'mirror' : 'regular' } } : {})
      })),
      visible: true
    };

    const created = await printifyRequest(`/shops/${encodeURIComponent(shopId)}/products.json`, {
      method: 'POST',
      body: JSON.stringify(createPayload)
    });
    res.status(201).json({
      success: true,
      product: created,
      note: 'The product was created in Printify. Etsy publishing is a separate step; see the setup guide for the current API limitation.'
    });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message, details: error.details });
  }
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, () => {
  console.log(`Stillframe Print Studio running at http://localhost:${PORT}`);
});
