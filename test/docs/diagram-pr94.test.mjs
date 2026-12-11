import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { diagramAssets, preflightDiagrams } from '../../scripts/docs/diagram-assets.mjs';
import { renderDocument, parseFrontmatter } from '../../scripts/docs/markdown-to-da-html.mjs';
import { uploadDiagrams } from '../../scripts/docs/push-da.mjs';
const root = path.resolve(new URL('../..', import.meta.url).pathname);
test('actual ingestion JPEG pair survives conversion and publisher preflight byte-for-byte', async () => {
  const [frontmatter, markdown] = parseFrontmatter(await readFile(path.join(root, 'docs/data-ingestion.md'), 'utf8'));
  const bundles = await diagramAssets(markdown, root);
  assert.equal(bundles.length, 1);
  const [bundle] = bundles;
  assert.equal(bundle.version, 3);
  const html = renderDocument(markdown, frontmatter);
  assert.match(html, /class="diagram"/);
  assert.doesNotMatch(html, /\.diagram\.json|repositoryId|lastReviewedCommit|editorial/);
  const fixture = await mkdtemp(path.join(tmpdir(), 'pr94-diagram-'));
  try {
    await mkdir(path.join(fixture, '.da/docs/diagrams'), {
      recursive: true
    });
    for (const file of bundle.files) await writeFile(path.join(fixture, '.da', file.path), file.bytes);
    await writeFile(path.join(fixture, '.da/data-ingestion.html'), html);
    const manifest = {
      pages: [{
        html: '.da/data-ingestion.html',
        sourcePath: 'data-ingestion.html',
        previewPath: 'data-ingestion'
      }],
      diagrams: [{
        version: 3,
        specPath: bundle.specPath,
        spec: `.da/${bundle.specPath}`,
        images: bundle.images
      }]
    };
    const assets = await preflightDiagrams(manifest, fixture, true);
    assert.equal(assets.length, 2);
    const calls = [];
    await uploadDiagrams(assets, 'fixture-only', async (url, options) => calls.push({
      url,
      ...options
    }));
    assert.equal(calls.length, 6);
    for (const [index, theme] of ['light', 'dark'].entries()) {
      const call = calls[index * 3];
      assert.ok(call.url.endsWith(bundle.images[theme].path));
      assert.equal(call.headers['Content-Type'], 'image/jpeg');
      assert.deepEqual(call.body, await readFile(path.join(root, bundle.images[theme].path)));
    }
    assert.ok(calls.every(call => !call.url.includes('.json')));
    for (const privatePath of [bundle.specPath, 'docs/diagrams/private-evidence.json']) {
      await assert.rejects(() => diagramAssets(`${markdown}\n[Internal](/${privatePath})`, root), /public content/);
      await writeFile(path.join(fixture, '.da/data-ingestion.html'), `${html}<a href="/${privatePath}">Internal</a>`);
      await assert.rejects(() => preflightDiagrams(manifest, fixture, true), /public content/);
    }
  } finally {
    await rm(fixture, {
      recursive: true,
      force: true
    });
  }
});
test('sidecars and validation scripts are excluded from code delivery', async () => {
  const ignore = await readFile(path.join(root, '.hlxignore'), 'utf8');
  assert.ok(ignore.split('\n').includes('docs/diagrams/*.json'));
  assert.ok(ignore.split('\n').includes('scripts/docs/*'));
});
