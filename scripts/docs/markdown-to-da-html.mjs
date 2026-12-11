#!/usr/bin/env node

import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { diagramAssets, publicDiagramURL } from './diagram-assets.mjs';

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const DOCS_DIR = path.join(ROOT, 'docs');
const OUT_DIR = path.join(ROOT, '.da', 'docs');
const MANIFEST_PATH = path.join(ROOT, '.da', 'manifest.json');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const renderer = new marked.Renderer();
const defaultImage = renderer.image;
renderer.image = function image(token) {
  if (token.href.startsWith('/docs/diagrams/')) {
    return defaultImage.call(this, { ...token, href: publicDiagramURL(token.href.slice(1)) });
  }
  return defaultImage.call(this, token);
};

function rawCodeLanguage(lang) {
  return String(lang || 'markup').match(/\S+/)?.[0].toLowerCase() || 'markup';
}

function languageTitle(lang) {
  const normalized = rawCodeLanguage(lang);
  const titles = {
    markup: 'Code',
    bash: 'Bash',
    html: 'HTML',
    javascript: 'JavaScript',
    js: 'JavaScript',
    json: 'JSON',
    markdown: 'Markdown',
    md: 'Markdown',
    shell: 'Shell',
    sh: 'Shell',
    typescript: 'TypeScript',
    ts: 'TypeScript',
    xml: 'XML',
    yaml: 'YAML',
    yml: 'YAML',
  };
  return titles[normalized] || normalized.toUpperCase();
}

function normalizeCodeLanguage(lang) {
  const language = rawCodeLanguage(lang);
  if (['html', 'plain', 'text', 'txt', 'xml'].includes(language)) return 'markup';
  return language;
}

// Plain-text blocks (no language, or `text`/`plain`/`txt`) carry no useful
// language label, so they render without the tab. The `code-plain` class lets
// the `code` block hide the tab row.
const PLAIN_CODE_LANGUAGES = ['markup', 'text', 'plain', 'txt'];

renderer.code = function renderCode({ text, lang, escaped }) {
  const rawLanguage = rawCodeLanguage(lang);
  const language = normalizeCodeLanguage(rawLanguage);
  const code = `${text.replace(/\n$/, '')}\n`;
  const escapedCode = escaped ? code : escapeHtml(code);
  const title = languageTitle(rawLanguage);
  const blockClass = PLAIN_CODE_LANGUAGES.includes(rawLanguage) ? 'code code-plain' : 'code';

  return `<div class="${blockClass}">\n`
    + '  <div>\n'
    + '    <div>\n'
    + '      <ul>\n'
    + `        <li>${escapeHtml(title)} (${escapeHtml(language)})</li>\n`
    + '      </ul>\n'
    + '    </div>\n'
    + '  </div>\n'
    + '  <div>\n'
    + '    <div>\n'
    + `      <pre><code>${escapedCode}</code></pre>\n`
    + '    </div>\n'
    + '  </div>\n'
    + '</div>\n';
};

renderer.table = function renderTable(table) {
  const renderCell = (cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`;
  const renderRow = (cells) => `<tr>${cells.map(renderCell).join('')}</tr>`;
  const innerTable = `<table>\n${renderRow(table.header)}\n${table.rows.map(renderRow).join('\n')}\n</table>`;

  return '<table>\n'
    + '<tr><td>Table</td></tr>\n'
    + `<tr><td>\n${innerTable}\n</td></tr>\n`
    + '</table>\n';
};

marked.setOptions({
  gfm: true,
  mangle: false,
  headerIds: false,
  renderer,
});

function parseValue(value) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
    || (trimmed.startsWith('\'') && trimmed.endsWith('\''))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  return trimmed;
}

function parseFrontmatter(input) {
  if (!input.startsWith('---\n')) return [{}, input];
  const end = input.indexOf('\n---\n', 4);
  if (end === -1) return [{}, input];
  const raw = input.slice(4, end);
  const body = input.slice(end + 5);
  const data = {};
  for (const line of raw.split('\n')) {
    const match = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (match) data[match[1]] = parseValue(match[2]);
  }
  return [data, body];
}

function daPathToSourcePath(daPath) {
  const normalized = daPath.replace(/^\/+/, '').replace(/\/+$/, '');
  // The site root maps to the DA root index document.
  if (!normalized) return 'index.html';
  return `${normalized}.html`;
}

function daPathToPreviewPath(daPath) {
  const normalized = daPath.replace(/^\/+/, '').replace(/\/+$/, '');
  // The root preview/publish path is empty (the admin API addresses it as `/`).
  return normalized;
}

function blockClassName(label) {
  const match = label.match(/^([^()]+?)(?:\(([^)]+)\))?$/);
  const parts = [match?.[1], ...(match?.[2]?.split(',') || [])]
    .filter(Boolean)
    .map((part) => part.trim().toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''))
    .filter(Boolean);
  return parts.join(' ');
}

function splitTableRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|')
    .map((cell) => cell.trim());
}

function isSeparatorRow(line) {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());
}

// A block table is a GFM pipe table whose header row names the block: the first
// cell holds the block name (optionally with a `(variant)` suffix) and every
// other header cell is empty (padding so the row matches the body's column
// count). Genuine data tables have multiple non-empty header cells and fall
// through to the generic `table` block instead.
function isBlockTableHeader(cells) {
  return cells.length >= 1 && cells[0] !== '' && cells.slice(1).every((cell) => !cell);
}

// Replace `:name:` icon tokens with the EDS icon span that scripts.js / nx.js
// decorate into `/img/icons/<name>.svg`. Restricted to tokens starting with a
// letter so it never matches time strings (`12:30`) or URLs (`https://`).
function decorateIconTokens(html) {
  return html.replace(/:([a-z][a-z0-9_-]*):/g, '<span class="icon icon-$1"></span>');
}

function tableToBlockHtml(rows) {
  const className = blockClassName(rows[0][0]);
  const bodyRows = rows.slice(1).map((row) => `  <div>\n${row.map((cell) => `    <div>${decorateIconTokens(marked.parseInline(cell))}</div>`).join('\n')}\n  </div>`);
  return `<div class="${escapeHtml(className)}">\n${bodyRows.join('\n')}\n</div>`;
}

function transformBlockTables(markdown) {
  const lines = markdown.split('\n');
  const out = [];

  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim().startsWith('|') && lines[i + 1] && isSeparatorRow(lines[i + 1])) {
      const rows = [splitTableRow(lines[i])];
      let j = i + 2;
      while (lines[j]?.trim().startsWith('|')) {
        rows.push(splitTableRow(lines[j]));
        j += 1;
      }
      if (isBlockTableHeader(rows[0])) {
        out.push(tableToBlockHtml(rows), '');
        i = j - 1;
      } else {
        out.push(...lines.slice(i, j));
        i = j - 1;
      }
    } else {
      out.push(lines[i]);
    }
  }

  return out.join('\n');
}

function metadataBlock(frontmatter) {
  const rows = [
    ['Title', frontmatter.title],
    ['Description', frontmatter.description],
    ['Tags', frontmatter.tags],
    ['Template', frontmatter.template || 'docs'],
    ['Labs', frontmatter.labs || 'Commerce'],
  ].filter(([, value]) => value);

  const renderedRows = rows.map(([key, value]) => '    <div>\n'
    + `      <div>${escapeHtml(key)}</div>\n`
    + `      <div>${escapeHtml(value)}</div>\n`
    + '    </div>').join('\n');

  return `<div class="metadata">\n${renderedRows}\n  </div>`;
}

export function renderDocument(markdown, frontmatter) {
  const content = marked.parse(transformBlockTables(markdown));
  return '<body>\n'
    + '<header></header>\n'
    + '<main>\n'
    + '<div>\n'
    + `${content.trim()}\n`
    + `${metadataBlock(frontmatter)}\n`
    + '</div>\n'
    + '</main>\n'
    + '<footer></footer>\n'
    + '</body>\n';
}

async function markdownFiles() {
  const entries = await readdir(DOCS_DIR, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => path.join(DOCS_DIR, entry.name))
    .sort();
}

function renderHeaderFragment() {
  return `<body>
  <header></header>
  <main>
    <div>
      <p><a href="/">Edge Commerce</a></p>
    </div>
    <div>
      <ul>
        <li><a href="/api/get-config.html">API reference</a></li>
      </ul>
    </div>
    <div>
      <p><a href="/tools/widgets/theme">Theme</a></p>
      <p><a href="https://github.com/aemsites/edge-commerce-docs">GitHub</a></p>
    </div>
  </main>
  <footer></footer>
</body>
`;
}

async function writeHeaderFragment(manifest) {
  const sourcePath = 'fragments/nav/header.html';
  const outPath = path.join(ROOT, '.da', sourcePath);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, renderHeaderFragment());
  manifest.push({
    html: path.relative(ROOT, outPath),
    daPath: '/fragments/nav/header',
    sourcePath,
    previewPath: 'fragments/nav/header',
  });
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const manifest = [];
  const diagrams = new Map();

  await writeHeaderFragment(manifest);

  for (const file of await markdownFiles()) {
    const source = await readFile(file, 'utf8');
    const [frontmatter, markdown] = parseFrontmatter(source);
    for (const asset of await diagramAssets(markdown, ROOT)) {
      const files = asset.files || [
        { path: asset.path, bytes: asset.svg },
        { path: asset.specPath, bytes: asset.spec },
      ];
      for (const file of files) {
        const target = path.join(ROOT, '.da', file.path);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, file.bytes);
      }
      if (asset.version === 3) {
        diagrams.set(asset.specPath, {
          version: 3, specPath: asset.specPath, spec: `.da/${asset.specPath}`, images: asset.images,
        });
      } else {
        diagrams.set(asset.path, {
          path: asset.path, specPath: asset.specPath, svg: `.da/${asset.path}`, spec: `.da/${asset.specPath}`,
        });
      }
    }
    const stem = path.basename(file, '.md');
    const daPath = frontmatter.daPath || `/${stem === 'index' ? '' : stem}`;
    const sourcePath = daPathToSourcePath(daPath);
    const previewPath = daPathToPreviewPath(daPath);
    const outPath = path.join(ROOT, '.da', sourcePath);

    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, renderDocument(markdown, frontmatter));
    manifest.push({
      markdown: path.relative(ROOT, file),
      html: path.relative(ROOT, outPath),
      daPath,
      sourcePath,
      previewPath,
    });
  }

  const output = { pages: manifest, ...(diagrams.size ? { diagrams: [...diagrams.values()] } : {}) };
  await writeFile(MANIFEST_PATH, `${JSON.stringify(output, null, 2)}\n`);
  process.stdout.write(`Generated ${manifest.length} DA HTML document(s) in .da\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exit(1);
  });
}

export {
  transformBlockTables, blockClassName, isBlockTableHeader, decorateIconTokens, metadataBlock, parseFrontmatter,
};
