/*
 * Internal-route handling for the LLM doc sync.
 *
 * Source repos mark routes that must never appear in public documentation with
 * `visibility: 'internal'` in their route descriptors (for example
 * `src/routes/indices/openapi.js` in helix-commerce-api). The sync only sees a
 * raw git diff, so these helpers (1) discover internal routes at the synced
 * commit, (2) turn them into an explicit prompt rule, and (3) detect when an
 * LLM rewrite nevertheless introduced one, so the rewrite can be discarded.
 *
 * `public` routes may appear in both the API reference and narrative docs.
 * `internal` routes are excluded from both.
 */

import { execFileSync } from 'node:child_process';

/** Descriptor files scanned for the marker, as a git pathspec. */
const DESCRIPTOR_PATHSPEC = ':(glob)src/**/*openapi.js';

// A marker is a `visibility: 'internal'` line of its own, so mentions of it inside
// comments (` * ... visibility: 'internal' ...`) are ignored.
const MARKER_RE = /^[ \t]*visibility:[ \t]*['"]internal['"]/gm;
// POSIX form of MARKER_RE for `git grep -E`, which does not portably support `\s`.
const GIT_MARKER_PATTERN = '^[[:space:]]*visibility:[[:space:]]*[\'"]internal[\'"]';
// The descriptor head: `path:`, then only `tag:` or comment lines, then the marker.
// Anchoring on the head keeps `path:` values inside example payloads from being
// mistaken for the route.
const DESCRIPTOR_RE = /^[ \t]*path:[ \t]*['"`](\/[^'"`\n]*)['"`],?[ \t]*\n(?:[ \t]*(?:tag:[^\n]*|\/\/[^\n]*)\n)*[ \t]*visibility:[ \t]*['"]internal['"]/gm;

/**
 * Extract the routes marked `visibility: 'internal'` from one descriptor file.
 * Descriptors must keep `path`, then `tag`, then `visibility` together, as in
 * the source repo's AGENTS.md. A marker that cannot be paired with a path throws,
 * because silently skipping it would let an internal route be documented.
 *
 * @param {string} source - descriptor file contents
 * @param {string} [file] - file name, used in the error message
 * @returns {string[]} route paths, de-duplicated, in file order
 */
export function parsePrivateRoutes(source, file = 'descriptor file') {
  const found = [];
  for (const m of source.matchAll(DESCRIPTOR_RE)) {
    if (!found.includes(m[1])) found.push(m[1]);
  }
  const markers = [...source.matchAll(MARKER_RE)].length;
  const paired = [...source.matchAll(DESCRIPTOR_RE)].length;
  if (markers !== paired) {
    throw new Error(`${file}: ${markers - paired} \`visibility: 'internal'\` marker(s) are not directly preceded by a \`path:\` line (path, then tag, then visibility); cannot tell which route is internal`);
  }
  return found;
}

/**
 * List the internal routes declared in a source repo at a given commit.
 *
 * @param {string} repoPath - full clone of the source repo
 * @param {string} ref - commit SHA to inspect
 * @returns {{ path: string, file: string }[]}
 */
export function findPrivateRoutes(repoPath, ref) {
  const run = (args) => execFileSync('git', args, {
    cwd: repoPath,
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024,
  });

  let matches;
  try {
    matches = run(['grep', '-l', '-E', GIT_MARKER_PATTERN, ref, '--', DESCRIPTOR_PATHSPEC]);
  } catch (e) {
    // git grep exits 1 when nothing matches, which is the normal "no internal routes" case.
    if (e.status === 1) return [];
    throw e;
  }

  const routes = [];
  for (const line of matches.split('\n').filter(Boolean)) {
    const file = line.slice(ref.length + 1); // output is `<ref>:<path>`
    for (const path of parsePrivateRoutes(run(['show', `${ref}:${file}`]), file)) {
      if (!routes.some((r) => r.path === path)) routes.push({ path, file });
    }
  }
  return routes;
}

/**
 * Build a regex matching a route path as it would appear in documentation:
 * `{param}` segments match any placeholder or literal value, and the match must
 * end at a path boundary so `/a/b` does not match `/a/b-c` or `/a/b/c`.
 *
 * @param {string} routePath - e.g. `/{org}/sites/{site}/index/reindex`
 * @returns {RegExp}
 */
export function routePattern(routePath) {
  const source = routePath
    .split(/(\{[^}]+\})/)
    .map((part) => (/^\{[^}]+\}$/.test(part)
      ? '[^/\\s"\'`?#)]+'
      : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`${source}(?![\\w/-])`);
}

/**
 * Internal routes that appear in `after` but not in `before`.
 *
 * @param {string} before - text before the LLM edit (use '' for new text)
 * @param {string} after - text produced by the LLM
 * @param {{ path: string }[]} routes - internal routes
 * @returns {string[]} leaked route paths
 */
export function findLeakedRoutes(before, after, routes) {
  return routes
    .map((r) => r.path)
    .filter((p) => {
      const re = routePattern(p);
      return re.test(after) && !re.test(before);
    });
}

/**
 * Prompt rule telling the LLM never to document routes marked internal.
 *
 * @param {{ path: string, file: string }[]} routes - internal routes at this commit
 * @returns {string}
 */
export function privateRoutesRule(routes) {
  const lines = [
    '## Internal APIs: never document',
    '',
    "This documentation is public. Do NOT document, mention, or link to any endpoint, field, or behavior of a route whose descriptor is marked `visibility: 'internal'`, even when the diff adds or changes it. That includes the handler, helper, and test code behind such a route. Routes marked `public` are documented normally.",
    'If a change only affects internal routes, make no content change.',
  ];
  if (routes.length) {
    lines.push(
      '',
      'Internal routes at this commit (never document these):',
      ...routes.map((r) => `- ${r.path} (${r.file})`),
    );
  }
  return lines.join('\n');
}
