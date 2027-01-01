#!/usr/bin/env node

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { preflightDiagrams } from './diagram-assets.mjs';

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const MANIFEST_PATH = path.join(ROOT, '.da', 'manifest.json');

// Load a local .env (and .env.local) if present so local pushes can pick up
// HLX_ADMIN_API_KEY without exporting it in the shell. Both files are
// gitignored; existing shell env vars take precedence. Keep the key in
// .env.local: the AEM CLI refuses to start when .env has an HLX_ variable.
function loadLocalEnv() {
  for (const envFile of ['.env', '.env.local']) {
    try {
      process.loadEnvFile(path.join(ROOT, envFile));
    } catch {
      /* no env file — fine */
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) loadLocalEnv();
const ORG = process.env.DA_ORG || 'aemsites';
const SITE = process.env.DA_SITE || process.env.DA_REPO || 'edge-commerce-docs';
// Helix 6 unified admin API. Content (source bus), preview, and publish all go
// through this host, authenticated with a Helix admin API key.
const API_HOST = process.env.HELIX_API_HOST || 'https://api.aem.live';

const args = new Set(process.argv.slice(2));
const SHOULD_PUBLISH = args.has('--publish');
const SKIP_PREVIEW = args.has('--no-preview');
const DRY_RUN = args.has('--dry-run');

function resolveToken() {
  const key = process.env.HLX_ADMIN_API_KEY;
  if (!key) {
    throw new Error('Set HLX_ADMIN_API_KEY (a Helix admin API key with the publish role). '
      + 'Add it to a local .env.local or your CI secrets.');
  }
  return key;
}

function mimeForPath(p) {
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.svg')) return 'image/svg+xml';
  if (p.endsWith('.jpg')) return 'image/jpeg';
  return 'text/html';
}

async function request(url, options) {
  if (DRY_RUN) {
    process.stdout.write(`[dry-run] ${options.method} ${url}\n`);
    return;
  }

  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`${options.method} ${url} -> ${response.status} ${body}`);
  }
}

async function uploadPage(page, token) {
  const headers = { 'x-auth-token': token };
  const html = await readFile(path.join(ROOT, page.html));

  // Source bus: raw-body PUT to /{org}/sites/{site}/source/{path}.
  await request(`${API_HOST}/${ORG}/sites/${SITE}/source/${page.sourcePath}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': mimeForPath(page.sourcePath) },
    body: html,
  });

  if (!SKIP_PREVIEW) {
    await request(`${API_HOST}/${ORG}/sites/${SITE}/preview/${page.previewPath}`, {
      method: 'POST',
      headers,
    });
  }

  if (SHOULD_PUBLISH) {
    await request(`${API_HOST}/${ORG}/sites/${SITE}/live/${page.previewPath}`, {
      method: 'POST',
      headers,
    });
  }

  process.stdout.write(`Pushed ${page.html} -> /${page.sourcePath}\n`);
}

export async function uploadDiagrams(assets, token, send = request, { preview = true, publish = true } = {}) {
  const headers = { 'x-auth-token': token };
  for (const asset of assets) {
    const base = `${API_HOST}/${ORG}/sites/${SITE}`;
    await send(`${base}/source/${asset.path}`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': mimeForPath(asset.path) },
      body: asset.bytes,
    });
    if (preview) await send(`${base}/preview/${asset.path}`, { method: 'POST', headers });
    if (publish) await send(`${base}/live/${asset.path}`, { method: 'POST', headers });
  }
}
async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8'));
  const assets = await preflightDiagrams(manifest, ROOT, SHOULD_PUBLISH, !SKIP_PREVIEW);
  if (assets.length && (ORG !== 'aemsites' || SITE !== 'edge-commerce-docs')) {
    throw Error('Diagram delivery URLs are scoped to the canonical site.');
  }
  const token = DRY_RUN ? 'dry-run-token' : resolveToken();
  await uploadDiagrams(assets, token, request, { preview: !SKIP_PREVIEW, publish: SHOULD_PUBLISH });
  for (const page of manifest.pages) await uploadPage(page, token);
  process.stdout.write(`Processed ${manifest.pages.length} document(s) via ${API_HOST}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((error) => {
  process.stderr.write(`${error.stack || error.message}\n`);
  process.exit(1);
});
