// App-owned renderer v1. Layout/story-clock discipline adapted from animdiagram
// a8edca75f041ebb75c74ac9d3b3fbec3b9cd5486 (MIT). No upstream code executed.
import { validateEditable, compileEditable } from './diagram-design/editable-svg.mjs';
import { validate as validateV2, compile as compileV2 } from './diagram-design/index.mjs';
const keys = (v, names, field = 'spec') => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join(',') !== names.sort().join(',')) throw Error(`${field}: unknown or missing fields; expected ${names.join(', ')}.`);
};
const text = (v, max, field, ascii = false, plain = false) => {
  if (typeof v !== 'string' || !v.trim()) throw Error(`${field}: nonempty text required.`);
  if (v.length > max) throw Error(`${field}: max ${max} characters.`);
  if (/[\p{Cc}\p{Cf}]/u.test(v)) throw Error(`${field}: control and bidi/format characters forbidden.`);
  if (ascii && /[^\x20-\x7e]/.test(v)) throw Error(`${field}: renderer labels must be printable ASCII.`);
  if (plain && (!/^[A-Za-z0-9][A-Za-z0-9 .,;:'()/%+-]*$/.test(v) || v.trim() !== v || /^\d+[.)] /.test(v) || /(?:[a-z]+:\/\/|www\.)/i.test(v) || v.includes('GENERATED:'))) throw Error(`${field}: use plain text starting with a letter or digit, without Markdown, HTML or generated markers.`);
  return v;
};
export const diagramPath = p => typeof p === 'string' && (/^docs\/diagrams\/[a-z][a-z0-9-]{0,47}-[a-f0-9]{64}\.(svg|diagram\.json)$/.test(p) || /^docs\/diagrams\/[a-z][a-z0-9-]{0,47}-(light|dark)-[a-f0-9]{64}\.jpg$/.test(p));
export const diagramReferences = content => [...content.matchAll(/!\[([^\]\n]+)\]\(\/(docs\/diagrams\/[a-z][a-z0-9-]{0,47}-[a-f0-9]{64}\.svg)\)/g)].map(m => ({
  alt: m[1],
  path: m[2]
}));
export function validateDiagram(value) {
  if (value?.version === 4) return validateEditable(value);
  if (value?.version === 2) return validateV2(value);
  keys(value, ['version', 'title', 'claim', 'alt', 'caption', 'mode', 'nodes', 'edges', 'events']);
  if (value.version !== 1 || !['static', 'animated'].includes(value.mode)) throw Error('Unsupported diagram renderer or mode.');
  text(value.title, 24, 'title', true);
  text(value.claim, 60, 'claim', true);
  text(value.alt, 400, 'alt', false, true);
  text(value.caption, 200, 'caption', false, true);
  if (!Array.isArray(value.nodes) || value.nodes.length < 2 || value.nodes.length > 9) throw Error('Use two to nine diagram nodes.');
  for (const [i, n] of value.nodes.entries()) {
    keys(n, ['id', 'label'], `nodes[${i}]`);
    if (!/^[a-z][a-z0-9]{0,15}$/.test(n.id)) throw Error(`nodes[${i}].id: use a lowercase letter followed by at most 15 lowercase letters or digits.`);
    text(n.label, 24, `nodes[${i}].label`, true);
  }
  const ids = value.nodes.map(n => n.id);
  if (new Set(ids).size !== ids.length) throw Error('Duplicate node ID.');
  if (!Array.isArray(value.edges) || !value.edges.length || value.edges.length > 12) throw Error('Use one to twelve edges.');
  for (const [i, e] of value.edges.entries()) {
    keys(e, ['from', 'to', 'label'], `edges[${i}]`);
    if (!ids.includes(e.from) || !ids.includes(e.to) || e.from === e.to) throw Error(`edges[${i}].from/to: use distinct existing node IDs.`);
    text(e.label, 22, `edges[${i}].label`, true);
  }
  if (new Set(value.edges.map(e => e.to)).size !== value.edges.length || new Set(value.edges.map(e => e.from)).size !== value.edges.length) throw Error('Renderer v1 supports one incoming and one outgoing edge per node. Split fan-in/fan-out into separate diagrams.');
  if (!Array.isArray(value.events) || value.events.length > 8 || value.mode === 'animated' && !value.events.length) throw Error('Use at most eight story events.');
  for (const [i, e] of value.events.entries()) {
    keys(e, ['edge', 'meaning'], `events[${i}]`);
    if (!Number.isInteger(e.edge) || !value.edges[e.edge]) throw Error(`events[${i}].edge: use a zero-based index of an existing edge.`);
    text(e.meaning, 140, `events[${i}].meaning`);
  }
  return structuredClone(value);
}
const esc = s => s.replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;'
})[c]);
export function compileDiagram(input) {
  if (input?.version === 4) return compileEditable(input);
  if (input?.version === 2) return compileV2(input);
  const s = validateDiagram(input),
    height = 128 + s.nodes.length * 72;
  // Vertical reading order. Separate left channels keep every edge outside nodes.
  const y = id => 120 + s.nodes.findIndex(n => n.id === id) * 72;
  const routes = s.edges.map((e, i) => [[300, y(e.from) + 44], [40 + i * 16, y(e.from) + 44], [40 + i * 16, y(e.to)], [300, y(e.to)]]);
  let css = 'text{font-family:ui-monospace,Menlo,Consolas,monospace;fill:#2d3142} .packet{opacity:0;fill:#15803d}';
  let motion = '';
  if (s.mode === 'animated') s.events.forEach((e, i) => {
    const points = routes[e.edge],
      start = 5 + i * 80 / s.events.length,
      span = 60 / s.events.length;
    css += `@keyframes p${i}{0%,${start}%{opacity:0;transform:translate(${points[0][0]}px,${points[0][1]}px)}`;
    points.forEach((p, j) => {
      css += `${(start + span * j / 3 + 0.1).toFixed(3)}%{opacity:1;transform:translate(${p[0]}px,${p[1]}px)}`;
    });
    css += `${(start + span + 0.5).toFixed(3)}%,100%{opacity:0;transform:translate(${points[3][0]}px,${points[3][1]}px)}}.p${i}{animation:p${i} 8s linear infinite}`;
    motion += `<circle class="packet p${i}" r="4"/>`;
  });
  css += '@media(prefers-reduced-motion:reduce){.packet{animation:none!important;visibility:hidden}}';
  const edges = s.edges.map((e, i) => {
    const p = routes[i];
    return `<path d="M${p[0].join(' ')} H${p[1][0]} V${p[2][1]} H300" stroke="#7c8494" fill="none"/><polygon points="292,${p[3][1] - 4} 300,${p[3][1]} 292,${p[3][1] + 4}" fill="#7c8494"/><text x="304" y="${p[3][1] - 12}" font-size="16">${i + 1}. ${esc(e.label)}</text>`;
  }).join('');
  const nodes = s.nodes.map(n => `<rect x="300" y="${y(n.id)}" width="332" height="44" rx="7" fill="#fff" stroke="#bfc0c0"/><text x="316" y="${y(n.id) + 28}" font-size="20">${esc(n.label)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="${height}" viewBox="0 0 660 ${height}" role="img" aria-label="${esc(s.alt)}"><style>${css}</style><rect width="660" height="${height}" rx="12" fill="#f5f5f5"/><text x="28" y="36" font-size="22" font-weight="700">${esc(s.title)}</text><text x="28" y="64" font-size="16">${esc(s.claim)}</text>${edges}${nodes}${motion}<text x="28" y="${height - 20}" font-size="16">Numbered arrows show direction${s.mode === 'animated' ? '; green shows story order' : ''}.</text></svg>\n`;
  if (new TextEncoder().encode(svg).length > 32768) throw Error('Diagram exceeds 32 KiB.');
  return svg;
}
export function validateDiagramPair(spec, svg) {
  const value = validateDiagram(JSON.parse(spec));
  if (spec !== JSON.stringify(value, null, 2) + '\n') throw Error('Diagram sidecar must use canonical JSON bytes.');
  if (svg !== compileDiagram(value)) throw Error('Diagram SVG differs from canonical renderer output.');
  return value;
}
