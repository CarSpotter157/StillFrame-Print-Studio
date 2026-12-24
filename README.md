# Stillframe Print Studio

A responsive photo-to-print web app designed to be hosted separately and embedded in Google Sites. It includes:

- Drag-and-drop photo upload (JPG, PNG, WEBP; 25 MB max).
- Independent crops for each selected size, with horizontal and vertical focal-point controls.
- Print-file export at up to 300 DPI, with a resolution warning for small source images.
- Fine-art print and canvas product flows.
- Live Printify shop, catalog, print-provider, and in-stock variant lookups when connected.
- Server-side Printify image upload and product creation.
- A local product library saved in the browser.
- Shared-password protection for API operations when a Printify token is configured.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm install
cp .env.example .env
```

Open `.env` and set:

```env
PRINTIFY_API_TOKEN=your_printify_personal_access_token
APP_PASSWORD=a-long-unique-password
PORT=3000
```

Then run:

```bash
npm start
```

Open `http://localhost:3000`.

Do not put the Printify token in browser JavaScript, Google Sites, a public Git repository, or a file served by the website. The app reads the token only from the server environment. Set a strong `APP_PASSWORD` before exposing the app publicly. The first time the studio loads, enter that password in the access prompt.

### Printify token permissions

Create a Personal Access Token from the Printify account owner's account. Grant the minimum permissions needed for this app:

- `shops.read`
- `catalog.read`
- `products.write`
- `uploads.write`

The app calls Printify from its Node server because Printify's API does not support browser-side CORS requests and its documentation says API tokens must be stored securely server-side.

### Connect the Etsy shop

Connect the Etsy store inside Printify first. Then return to Stillframe, open **Connections**, and choose the Etsy-connected Printify shop from the shop selector.

**Important API boundary:** This version creates the product inside Printify. It does not claim to make an Etsy listing live. Printify's public API documentation explains that the product publish endpoint locks the product and signals the publish event; the integration still has to create the product on the external sales channel and report success. The Etsy listing step must therefore be completed through the connected Printify sales-channel workflow unless a separate Etsy Open API integration is built and authorized. The product modal repeats this distinction.

## Host it and embed it in Google Sites

Google Sites is the host page, not the Node.js runtime. Deploy this entire folder to a Node-capable host that provides HTTPS and supports environment variables. Configure `PRINTIFY_API_TOKEN` and `APP_PASSWORD` in the host's environment-variable settings. Do not upload `.env` to a public static-file host.

After deployment:

1. Open the Google Site in edit mode.
2. Choose **Insert → Embed → By URL**.
3. Paste the hosted app's HTTPS URL.
4. Resize the embed to the desired width and height, then publish the Google Site.

The server sets a frame policy that permits embedding from Google Sites. A hosting platform may add its own frame restrictions; remove or adjust those platform restrictions if it blocks embedding.

## Notes and current limitations

- The app has no multi-user database or user accounts. Product metadata is stored in the current browser's local storage; the actual products are stored in Printify.
- Printify catalog variants and product availability can change. The server re-checks variant IDs before product creation.
- Printify validates image quality and can reject a low-resolution file. The local quality indicator is advisory; Printify is authoritative.
- The crop controls are shared focal-point controls. Every selected size is rendered to its own aspect ratio, but there is not yet a per-size focal-point override.
- This is a working starter application, not a production-hardened multi-tenant SaaS. Before opening it to the public, add proper user accounts, request-rate limits, persistent job records, monitoring, and a database. Do not share the workspace password publicly.
- Store ownership and service authorization should be handled by the adult who owns and manages the shop.

## Main files

- `server.js` — secure server-side Printify API proxy and product creation.
- `public/index.html` — app interface.
- `public/styles.css` — responsive visual design.
- `public/app.js` — photo handling, crop generation, UI, and API calls.
- `.env.example` — server environment template.
