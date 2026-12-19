import assert from 'node:assert';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync, mkdtempSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  findLeakedRoutes,
  findPrivateRoutes,
  parsePrivateRoutes,
  privateRoutesRule,
  routePattern,
} from '../../scripts/docs/private-routes.mjs';

const descriptor = (routePath, visibility = 'internal') => `{
  path: '${routePath}',
  tag: 'Indices',
  visibility: '${visibility}',
  summary: 'x',
}`;

const DESCRIPTORS = `
const indexCollection = {
  path: '/{org}/sites/{site}/index',
  tag: 'Indices',
  visibility: 'public',
};

const indexReindex = {
  path: '/{org}/sites/{site}/index/reindex',
  tag: 'Indices',
  visibility: 'internal',
};

const cacheRoute = {
  path: '/{org}/sites/{site}/cache',
  tag: 'Cache',
  visibility: 'internal',
};

export default [
  {
    path: '/{org}/sites/{site}/auth/token',
    tag: 'Auth',
    visibility: "internal",
  },
];
`;

test('parsePrivateRoutes returns internal routes and ignores public routes', () => {
  assert.deepStrictEqual(parsePrivateRoutes(DESCRIPTORS), [
    '/{org}/sites/{site}/index/reindex',
    '/{org}/sites/{site}/cache',
    '/{org}/sites/{site}/auth/token',
  ]);
});

test('parsePrivateRoutes ignores public routes', () => {
  const source = [descriptor('/a', 'public'), descriptor('/b', 'internal')].join('\n');
  assert.deepStrictEqual(parsePrivateRoutes(source), ['/b']);
});

test('parsePrivateRoutes de-duplicates a route marked more than once', () => {
  const source = [descriptor('/a'), descriptor('/a')].join('\n');
  assert.deepStrictEqual(parsePrivateRoutes(source), ['/a']);
});

test('parsePrivateRoutes ignores a marker that is only mentioned in a comment', () => {
  // Regression: a JSDoc line naming the marker must not pair with an earlier route.
  const source = `${descriptor('/public', 'public')}

/**
 * Superuser only: \`visibility: 'internal'\` keeps it out of the public docs.
 */
${descriptor('/secret')}
`;
  assert.deepStrictEqual(parsePrivateRoutes(source), ['/secret']);
});

test('parsePrivateRoutes ignores path values inside example payloads', () => {
  const source = `{
  path: '/public',
  tag: 'Catalog',
  visibility: 'public',
  example: {
    path: '/us/en/products/blender',
  },
}
${descriptor('/secret')}`;
  assert.deepStrictEqual(parsePrivateRoutes(source), ['/secret']);
});

test('parsePrivateRoutes allows comment lines between tag and visibility', () => {
  const source = `{
  path: '/a',
  tag: 'Identity',
  // Internal and operational.
  visibility: 'internal',
}`;
  assert.deepStrictEqual(parsePrivateRoutes(source), ['/a']);
});

test('parsePrivateRoutes throws when an internal marker cannot be paired with a path', () => {
  const source = `{
  tag: 'Indices',
  visibility: 'internal',
  path: '/a',
}`;
  assert.throws(
    () => parsePrivateRoutes(source, 'src/routes/a/openapi.js'),
    /src\/routes\/a\/openapi\.js: 1 .*cannot tell which route is internal/,
  );
});

test('parsePrivateRoutes throws when other fields separate path from visibility', () => {
  const source = `{
  path: '/a',
  description: 'Long description',
  visibility: 'internal',
}`;
  assert.throws(() => parsePrivateRoutes(source), /cannot tell which route is internal/);
});

test('routePattern matches placeholders, literal values, and URLs', () => {
  const re = routePattern('/{org}/sites/{site}/index/reindex');
  assert.ok(re.test('POST /{org}/sites/{site}/index/reindex'));
  assert.ok(re.test('https://api.adobecommerce.live/acme/sites/shop/index/reindex'));
  assert.ok(re.test('"/{org}/sites/{site}/index/reindex.json"'));
});

test('routePattern respects path boundaries', () => {
  const re = routePattern('/{org}/sites/{site}/index/reindex');
  assert.ok(!re.test('/{org}/sites/{site}/index/reindex-all'));
  assert.ok(!re.test('/{org}/sites/{site}/index/reindex/status'));
  assert.ok(!re.test('/{org}/sites/{site}/index'));
});

test('routePattern escapes regex metacharacters in the path', () => {
  const re = routePattern('/v1.0/a+b');
  assert.ok(re.test('/v1.0/a+b'));
  assert.ok(!re.test('/v1x0/aab'));
});

test('findLeakedRoutes reports internal routes newly introduced by the LLM', () => {
  const routes = [{ path: '/{org}/sites/{site}/index/reindex' }];
  const before = 'POST /{org}/sites/{site}/index\n';
  const after = `${before}\nPOST /{org}/sites/{site}/index/reindex\n`;
  assert.deepStrictEqual(
    findLeakedRoutes(before, after, routes),
    ['/{org}/sites/{site}/index/reindex'],
  );
});

test('findLeakedRoutes ignores routes already in the document or absent from the output', () => {
  const routes = [{ path: '/{org}/sites/{site}/index/reindex' }];
  const text = 'POST /{org}/sites/{site}/index/reindex';
  assert.deepStrictEqual(findLeakedRoutes(text, text, routes), []);
  assert.deepStrictEqual(findLeakedRoutes('', 'POST /{org}/sites/{site}/index', routes), []);
  assert.deepStrictEqual(findLeakedRoutes('', text, []), []);
});

test('privateRoutesRule lists internal routes when there are any', () => {
  const rule = privateRoutesRule([
    { path: '/{org}/sites/{site}/index/reindex', file: 'src/routes/indices/openapi.js' },
  ]);
  assert.match(rule, /never document/i);
  assert.match(rule, /visibility: 'internal'/);
  assert.match(rule, /Internal routes at this commit/);
  assert.ok(rule.includes('- /{org}/sites/{site}/index/reindex (src/routes/indices/openapi.js)'));
});

test('privateRoutesRule keeps the rule, without a list, when there are no internal routes', () => {
  const rule = privateRoutesRule([]);
  assert.match(rule, /never document/i);
  assert.doesNotMatch(rule, /Internal routes at this commit/);
});

test('privateRoutesRule excludes internal routes and documents public routes normally', () => {
  const rule = privateRoutesRule([{ path: '/a', file: 'f.js' }]);
  assert.match(rule, /visibility: 'internal'/);
  assert.match(rule, /Routes marked `public` are documented normally/);
  assert.doesNotMatch(rule, /visibility: 'private'/);
});

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim();
}

function makeRepo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'internal-routes-'));
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'test@example.com');
  git(dir, 'config', 'user.name', 'Test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  }
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'init');
  return { dir, ref: git(dir, 'rev-parse', 'HEAD') };
}

test('findPrivateRoutes reads internal routes from the source repo at a commit', () => {
  const { dir, ref } = makeRepo({
    'src/routes/indices/openapi.js': DESCRIPTORS,
    // Outside src/**/openapi.js, so it must not be scanned.
    'tools/openapi.js': descriptor('/ignored'),
  });
  try {
    assert.deepStrictEqual(findPrivateRoutes(dir, ref), [
      { path: '/{org}/sites/{site}/index/reindex', file: 'src/routes/indices/openapi.js' },
      { path: '/{org}/sites/{site}/cache', file: 'src/routes/indices/openapi.js' },
      { path: '/{org}/sites/{site}/auth/token', file: 'src/routes/indices/openapi.js' },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findPrivateRoutes scans descriptor files with alternate openapi suffixes', () => {
  const { dir, ref } = makeRepo({
    'src/routes/orders/journal.openapi.js': descriptor('/orders/journal'),
    'src/routes/orders/payments/reconcile.openapi.js': descriptor('/orders/payments/reconcile'),
    'src/routes/payments/chase-reconcile.openapi.js': descriptor('/payments/reconcile'),
    'src/routes/price-rules/cart-openapi.js': descriptor('/price-rules/cart'),
    'src/routes/price-rules/catalog-openapi.js': descriptor('/price-rules/catalog'),
    'src/routes/indices/openapi.js': descriptor('/indices/reindex'),
  });
  try {
    assert.deepStrictEqual(
      findPrivateRoutes(dir, ref).map(({ path: routePath }) => routePath).sort(),
      [
        '/indices/reindex',
        '/orders/journal',
        '/orders/payments/reconcile',
        '/payments/reconcile',
        '/price-rules/cart',
        '/price-rules/catalog',
      ].sort(),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findPrivateRoutes returns an empty list when nothing is internal', () => {
  const { dir, ref } = makeRepo({
    'src/routes/indices/openapi.js': descriptor('/a', 'public'),
  });
  try {
    assert.deepStrictEqual(findPrivateRoutes(dir, ref), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findPrivateRoutes de-duplicates a route declared in several files', () => {
  const { dir, ref } = makeRepo({
    'src/routes/one/openapi.js': descriptor('/a'),
    'src/routes/two/openapi.js': descriptor('/a'),
  });
  try {
    assert.deepStrictEqual(findPrivateRoutes(dir, ref), [
      { path: '/a', file: 'src/routes/one/openapi.js' },
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findPrivateRoutes fails closed on an internal marker it cannot pair with a path', () => {
  const { dir, ref } = makeRepo({
    'src/routes/a/openapi.js': "{\n  visibility: 'internal',\n  path: '/a',\n}",
  });
  try {
    assert.throws(() => findPrivateRoutes(dir, ref), /src\/routes\/a\/openapi\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findPrivateRoutes surfaces git failures other than "no match"', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'internal-routes-notrepo-'));
  try {
    assert.throws(() => findPrivateRoutes(dir, 'HEAD'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
