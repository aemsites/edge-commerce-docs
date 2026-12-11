// Pinned diagram-design adaptation. See LICENSE in this directory.
export const style = Object.freeze({
  name: 'helix-docs-v1',
  paper: '#ffffff',
  ink: '#20242b',
  muted: '#536174',
  rule: '#b8c2ce',
  accent: '#1864ab',
  tint: '#edf5ff'
});
const exact = (v, k) => {
  if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join() !== k.sort().join()) throw Error('Diagram v2: unknown or missing fields: ' + k.join(', '));
};
const txt = (v, n) => {
  if (typeof v !== 'string' || !v.trim() || v !== v.trim() || v.length > n || !/^[A-Za-z0-9][A-Za-z0-9 .,;:'()/?%+\-]*$/.test(v) || /GENERATED:|(?:[a-z]+:\/\/|www\.)/i.test(v)) throw Error('Diagram v2: bounded plain ASCII text required.');
};
const esc = s => s.replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;'
})[c]);
export function validate(value) {
  exact(value, ['version', 'type', 'style', 'title', 'claim', 'alt', 'caption', 'mode', 'nodes', 'edges', 'events', ...['showHeading', 'showFooter', 'rowGap'].filter(k => Object.hasOwn(value ?? {}, k))]);
  for (const k of ['showHeading', 'showFooter']) if (Object.hasOwn(value, k) && typeof value[k] !== 'boolean') throw Error('Diagram visibility flags must be boolean.');
  if (Object.hasOwn(value, 'rowGap') && (!Number.isInteger(value.rowGap) || value.rowGap < 48 || value.rowGap > 256)) throw Error('Diagram rowGap must be an integer from 48 to 256.');
  const s = structuredClone(value);
  if (s.version !== 2 || s.mode !== 'static' || s.style !== style.name || !['architecture', 'flow', 'sequence'].includes(s.type)) throw Error('Diagram v2 requires static architecture, flow or sequence and helix-docs-v1 style.');
  for (const [k, n] of Object.entries({
    title: 32,
    claim: 56,
    alt: 400,
    caption: 200
  })) txt(s[k], n);
  if ([s.alt, s.caption].some(v => /^\d+[.)] /.test(v))) throw Error('Diagram v2 alt/caption must be plain prose, not a numbered list.');
  if (!Array.isArray(s.events) || s.events.length) throw Error('Diagram v2 is static. Use ordered edges for sequence messages.');
  if (!Array.isArray(s.nodes) || s.nodes.length < 2 || s.nodes.length > (s.type === 'sequence' ? 5 : 9)) throw Error('Diagram v2 node budget exceeded.');
  for (const n of s.nodes) {
    exact(n, ['id', 'label', 'kind', 'column', 'row', 'focal']);
    nodeLabel(n.label);
    if (!/^[a-z][a-z0-9]{0,15}$/.test(n.id) || !['component', 'store', 'external', 'step', 'decision', 'terminal', 'actor'].includes(n.kind) || typeof n.focal !== 'boolean' || ![n.column, n.row].every(x => Number.isInteger(x) && x >= 0 && x < (s.type === 'sequence' ? 5 : 3))) throw Error('Diagram v2 invalid node.');
    if (s.type === 'sequence' && (n.row !== 0 || n.kind !== 'actor')) throw Error('Sequence nodes are actors in row zero.');
    if (s.type === 'architecture' && !['component', 'store', 'external'].includes(n.kind) || s.type === 'flow' && !['step', 'decision', 'terminal'].includes(n.kind)) throw Error('Use node shapes appropriate to the selected type.');
  }
  if (flexible(s)) for (const n of s.nodes) dimensions(n, s.type === 'sequence' ? 18 : 16);
  if (!flexible(s)) for (const n of s.nodes) {
    const width = [...n.label].reduce((sum, c) => sum + (/[WMwm]/.test(c) ? 1 : /[A-Z0-9]/.test(c) ? .8 : /[a-z]/.test(c) ? .65 : .5), 0) * (s.type === 'sequence' ? 18 : 16);
    if (width > (n.kind === 'decision' ? 140 : 176)) throw Error('Diagram v2 node label is too wide. Shorten it rather than reducing typography.');
  }
  if (new Set(s.nodes.map(n => n.id)).size !== s.nodes.length || new Set(s.nodes.map(n => `${n.column}:${n.row}`)).size !== s.nodes.length || s.nodes.filter(n => n.focal).length > 2) throw Error('Diagram v2 duplicate node/position or more than two focal nodes.');
  if (!Array.isArray(s.edges) || !s.edges.length || s.edges.length > 12) throw Error('Diagram v2 needs one to twelve edges.');
  for (const e of s.edges) {
    exact(e, ['from', 'to', 'label', 'kind']);
    txt(e.label, 14);
    const a = s.nodes.find(n => n.id === e.from),
      b = s.nodes.find(n => n.id === e.to);
    if (!a || !b || a === b || !['call', 'return', 'async'].includes(e.kind)) throw Error('Diagram v2 invalid edge.');
    if (s.type !== 'sequence' && (s.type === 'architecture' ? b.column !== a.column + 1 : b.row !== a.row + 1)) throw Error('Diagram v2 graph edges must join adjacent forward tiers. Rearrange or split cycles and long jumps.');
  }
  if (s.type !== 'sequence' && new Set(s.edges.map(e => e.from + ':' + e.to)).size !== s.edges.length) throw Error('Duplicate graph edge.');
  for (const n of s.nodes) if (s.type !== 'sequence' && (s.edges.filter(e => e.from === n.id).length > 3 || s.edges.filter(e => e.to === n.id).length > 3)) throw Error('At most three fanned ports per side.');
  return s;
}
const text = (x, y, t, size = 18, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${esc(t)}</text>`;
const rect = (x, y, w, h, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" ${extra}/>`;
const path = (d, extra = '') => `<path d="${d}" fill="none" stroke="${style.muted}" stroke-width="1.5" ${extra}/>`;
const mask = (x, y, t) => rect(x - 6, y - 18, t.length * 9 + 12, 26, `fill="${style.paper}"`) + text(x, y, t, 14, 'font-family="ui-monospace,monospace"');
const rounded = points => {
  let d = `M${points[0].join(' ')}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1],
      b = points[i],
      c = points[i + 1],
      r = Math.min(8, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, Math.hypot(c[0] - b[0], c[1] - b[1]) / 2),
      p = [b[0] - Math.sign(b[0] - a[0]) * r, b[1] - Math.sign(b[1] - a[1]) * r],
      q = [b[0] + Math.sign(c[0] - b[0]) * r, b[1] + Math.sign(c[1] - b[1]) * r];
    d += ` L${p.join(' ')} Q${b.join(' ')} ${q.join(' ')}`;
  }
  return d + ` L${points.at(-1).join(' ')}`;
};
const measure = (s, size) => [...s].reduce((sum, c) => sum + (/[WMwm]/.test(c) ? 1 : /[A-Z0-9]/.test(c) ? .8 : /[a-z]/.test(c) ? .65 : .5), 0) * size;
function nodeLabel(value) {
  if (typeof value !== 'string' || value.length > 160 || value.split('\n').length > 4) throw Error('Node labels allow 160 characters and up to four lines.');
  for (const line of value.split('\n')) {
    if (!line.trim() || line !== line.trim() || !/^[A-Za-z0-9(][A-Za-z0-9 .,;:'()/?%+\-]*$/.test(line) || /GENERATED:|(?:[a-z]+:\/\/|www\.)/i.test(line)) throw Error('Node label requires bounded plain text lines.');
  }
}
const flexible = s => s.rowGap !== undefined || s.nodes.some(n => n.label.length > 20 || n.label.includes('\n') || measure(n.label, s.type === 'sequence' ? 18 : 16) > (n.kind === 'decision' ? 140 : 176));
function dimensions(n, size) {
  const limit = n.kind === 'decision' ? 160 : 240,
    lines = [];
  for (const paragraph of n.label.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/ +/)) {
      if (measure(word, size) > limit) throw Error('Node label has an unbreakable word that is too wide for its box.');
      const next = line ? line + ' ' + word : word;
      if (measure(next, size) > limit) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  if (lines.length > 4) throw Error('Node label exceeds four wrapped lines. Shorten its wording.');
  const width = Math.max(...lines.map(l => measure(l, size))),
    diamond = n.kind === 'decision',
    lineHeight = 24;
  return {
    ...n,
    lines,
    w: Math.ceil(Math.max(128, diamond ? width * 2 + 48 : width + 48) / 8) * 8,
    h: Math.max(diamond ? 96 : 64, lines.length * lineHeight * (diamond ? 2 : 1) + (n.kind === 'store' ? 56 : 32))
  };
}
function graphNodes(s) {
  const nodes = s.nodes.map(n => dimensions(n, 16));
  if (s.type === 'architecture') for (const n of nodes) n.h = Math.max(n.h, Math.max(s.edges.filter(e => e.to === n.id).length, s.edges.filter(e => e.from === n.id).length) * 40 + 32);
  const x = [64],
    y = [144];
  for (let i = 0; i < 2; i++) {
    x.push(x[i] + Math.max(128, ...nodes.filter(n => n.column === i).map(n => n.w)) + 224);
    y.push(y[i] + Math.max(64, ...nodes.filter(n => n.row === i).map(n => n.h)) + (s.rowGap ?? 80));
  }
  return nodes.map(n => ({
    ...n,
    x: x[n.column],
    y: s.type === 'architecture' ? 144 + Array.from({
      length: n.row
    }, (_, r) => Math.max(64, ...nodes.filter(k => k.column === n.column && k.row === r).map(k => k.h)) + (s.rowGap ?? 80)).reduce((a, b) => a + b, 0) : y[n.row]
  }));
}
function nodeBox(n, size) {
  const attrs = `fill="${n.focal ? style.tint : style.paper}" stroke="${n.focal ? style.accent : style.rule}" stroke-width="1.5"`;
  let shape = n.kind === 'decision' ? `<polygon points="${n.x + n.w / 2},${n.y} ${n.x + n.w},${n.y + n.h / 2} ${n.x + n.w / 2},${n.y + n.h} ${n.x},${n.y + n.h / 2}" ${attrs}/>` : rect(n.x, n.y, n.w, n.h, `rx="${n.kind === 'terminal' ? 32 : 6}" ${attrs}${n.kind === 'external' ? ' stroke-dasharray="5,4"' : ''}`);
  if (n.kind === 'store') shape += path(`M${n.x} ${n.y + 16} Q${n.x + n.w / 2} ${n.y + 40} ${n.x + n.w} ${n.y + 16}`);
  const center = n.y + n.h / 2 + (n.kind === 'store' ? 12 : 0);
  return shape + n.lines.map((line, i) => text(n.x + n.w / 2, center - (n.lines.length - 1) * 12 + i * 24 + 6, line, size, 'text-anchor="middle" font-weight="600"')).join('');
}
function flexibleSequence(s) {
  const nodes = [...s.nodes].sort((a, b) => a.column - b.column).map(n => dimensions(n, 18));
  let next = 64;
  for (const n of nodes) {
    n.x = next;
    n.y = 128;
    next += n.w + 128;
  }
  const x = id => {
      const n = nodes.find(n => n.id === id);
      return n.x + n.w / 2;
    },
    bottom = 128 + Math.max(...nodes.map(n => n.h)),
    gap = s.rowGap ?? 72,
    height = bottom + 96 + s.edges.length * gap;
  let body = nodes.map(n => path(`M${x(n.id)} ${bottom + 16} V${height - 64}`, 'stroke-dasharray="3,5"')).join('');
  body += s.edges.map((e, i) => {
    const a = x(e.from),
      b = x(e.to),
      y = bottom + 56 + i * gap,
      left = Math.min(a, b);
    return path(`M${a} ${y} H${b}`, `marker-end="url(#dd-${e.kind === 'async' ? 'open' : 'arrow'})"${e.kind === 'call' ? '' : ' stroke-dasharray="5,4"'}`) + mask(left + 24, y - 12, `${i + 1}. ${e.label}`) + (e.kind === 'call' ? rect(b - 4, y + 2, 8, 24, `fill="${style.tint}" stroke="${style.muted}"`) : '');
  }).join('');
  return {
    body: body + nodes.map(n => nodeBox(n, 18)).join(''),
    width: next - 64,
    height
  };
}
function graph(s) {
  const flex = flexible(s),
    nodes = flex ? graphNodes(s) : s.nodes.map(n => ({
      ...n,
      x: 64 + n.column * 320,
      y: 144 + n.row * 256,
      w: 200,
      h: s.type === 'architecture' ? 128 : 96
    }));
  const port = (n, out, e) => {
    const list = s.edges.filter(k => (out ? k.from : k.to) === n.id),
      k = list.indexOf(e),
      f = (k + 1) / (list.length + 1);
    if (s.type === 'architecture') return [n.x + (out ? n.w : 0), n.y + n.h * f];
    const x = flex ? n.x + n.w * (.2 + .6 * f) : n.x + 32 + 136 * f,
      offset = n.kind === 'decision' ? Math.abs(x - n.x - n.w / 2) * n.h / n.w : 0;
    return [x, n.y + (out ? n.h - offset : offset)];
  };
  const routes = s.edges.map((e, i) => {
    const a = nodes.find(n => n.id === e.from),
      b = nodes.find(n => n.id === e.to),
      p = port(a, true, e),
      q = port(b, false, e);
    if (s.type === 'architecture') {
      const mid = flex ? Math.max(...nodes.filter(n => n.column === a.column).map(n => n.x + n.w)) + 24 + i * 8 : a.x + 224 + i * 4;
      return [p, [mid, p[1]], [mid, q[1]], q];
    }
    const mid = flex ? (a.y + a.h + b.y) / 2 : a.y + 128 + i * 4;
    return [p, [p[0], mid], [q[0], mid], q];
  });
  // Reject crossings/shared strokes rather than conceal ambiguous automatic routing.
  const segments = routes.map(r => r.slice(1).map((b, i) => ({
    a: r[i],
    b
  })));
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) for (const u of segments[i]) for (const v of segments[j]) {
    const ux = [Math.min(u.a[0], u.b[0]), Math.max(u.a[0], u.b[0])],
      uy = [Math.min(u.a[1], u.b[1]), Math.max(u.a[1], u.b[1])],
      vx = [Math.min(v.a[0], v.b[0]), Math.max(v.a[0], v.b[0])],
      vy = [Math.min(v.a[1], v.b[1]), Math.max(v.a[1], v.b[1])];
    if (ux[0] <= vx[1] && vx[0] <= ux[1] && uy[0] <= vy[1] && vy[0] <= uy[1]) throw Error('Diagram v2 routes cross or overlap. Reorder peers or split the diagram.');
  }
  if (flex) for (let i = 0; i < segments.length; i++) for (const n of nodes) {
    if (n.id === s.edges[i].from || n.id === s.edges[i].to) continue;
    for (const {
      a,
      b
    } of segments[i]) if (Math.max(a[0], b[0]) > n.x && Math.min(a[0], b[0]) < n.x + n.w && Math.max(a[1], b[1]) > n.y && Math.min(a[1], b[1]) < n.y + n.h) throw Error('Diagram route crosses a node. Reorder peers.');
  }
  const edges = routes.map((r, i) => path(rounded(r), `marker-end="url(#dd-arrow)"${s.edges[i].kind === 'call' ? '' : ' stroke-dasharray="5,4"'}`)).join('');
  const labelBoxes = routes.map((r, i) => {
    const q = r.at(-1),
      t = s.edges[i].label.toUpperCase(),
      incoming = s.edges.filter(e => e.to === s.edges[i].to).indexOf(s.edges[i]);
    return {
      t,
      x: s.type === 'architecture' ? q[0] - t.length * 9 - 12 : q[0] + 14,
      y: s.type === 'architecture' ? q[1] - 12 : q[1] - 24 - incoming * 32
    };
  });
  const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const masks = labelBoxes.map(l => ({
    x: l.x - 6,
    y: l.y - 18,
    w: l.t.length * 9 + 12,
    h: 26
  }));
  for (let i = 0; i < masks.length; i++) {
    if (nodes.some(n => intersects(masks[i], n)) || masks.some((m, j) => j < i && intersects(m, masks[i]))) throw Error('Diagram v2 label masks overlap nodes or labels. Reorder peers or split.');
    for (let j = 0; j < segments.length; j++) if (i !== j && segments[j].some(p => intersects(masks[i], {
      x: Math.min(p.a[0], p.b[0]) - 1,
      y: Math.min(p.a[1], p.b[1]) - 1,
      w: Math.abs(p.a[0] - p.b[0]) + 2,
      h: Math.abs(p.a[1] - p.b[1]) + 2
    }))) throw Error('Diagram v2 label masks cross another route. Reorder peers or split.');
  }
  const labels = labelBoxes.map(l => mask(l.x, l.y, l.t)).join('');
  const boxes = nodes.map(n => {
    if (flex) return nodeBox(n, 16);
    const fill = n.focal ? style.tint : style.paper,
      stroke = n.focal ? style.accent : style.rule,
      attrs = `fill="${fill}" stroke="${stroke}" stroke-width="1.5"`;
    let shape = n.kind === 'decision' ? `<polygon points="${n.x + 100},${n.y} ${n.x + 200},${n.y + 48} ${n.x + 100},${n.y + 96} ${n.x},${n.y + 48}" ${attrs}/>` : rect(n.x, n.y, n.w, n.h, `rx="${n.kind === 'terminal' ? 32 : 6}" ${attrs}${n.kind === 'external' ? ' stroke-dasharray="5,4"' : ''}`);
    if (n.kind === 'store') shape += path(`M${n.x} ${n.y + 16} Q${n.x + 100} ${n.y + 40} ${n.x + 200} ${n.y + 16}`);
    return shape + text(n.x + 100, n.y + n.h / 2 + 6, n.label, 16, 'text-anchor="middle" font-weight="600"');
  }).join('');
  return {
    body: edges + labels + boxes,
    width: Math.max(...nodes.map(n => n.x + n.w)) + 64,
    height: Math.max(...nodes.map(n => n.y + n.h)) + 96
  };
}
function sequence(s) {
  if (flexible(s)) return flexibleSequence(s);
  const nodes = [...s.nodes].sort((a, b) => a.column - b.column),
    x = id => 128 + nodes.findIndex(n => n.id === id) * 256,
    height = 288 + s.edges.length * 72,
    width = nodes.length * 256;
  let body = nodes.map(n => path(`M${x(n.id)} 208 V${height - 64}`, 'stroke-dasharray="3,5"')).join('');
  body += s.edges.map((e, i) => {
    const a = x(e.from),
      b = x(e.to),
      y = 248 + i * 72,
      left = Math.min(a, b);
    return path(`M${a} ${y} H${b}`, `marker-end="url(#dd-${e.kind === 'async' ? 'open' : 'arrow'})"${e.kind === 'call' ? '' : ' stroke-dasharray="5,4"'}`) + mask(left + 24, y - 12, `${i + 1}. ${e.label}`) + (e.kind === 'call' ? rect(b - 4, y + 2, 8, 24, `fill="${style.tint}" stroke="${style.muted}"`) : '');
  }).join('');
  body += nodes.map(n => rect(x(n.id) - 100, 128, 200, 64, `rx="6" fill="${n.focal ? style.tint : style.paper}" stroke="${n.focal ? style.accent : style.rule}"`) + text(x(n.id), 167, n.label, 18, 'text-anchor="middle" font-weight="600"')).join('');
  return {
    body,
    width,
    height
  };
}
export function compile(input) {
  const s = validate(input),
    layout = s.type === 'sequence' ? sequence(s) : graph(s),
    g = {
      ...layout,
      width: Math.max(960, layout.width),
      height: layout.height - (s.showHeading === false ? 96 : 0) - (s.showFooter === false ? 48 : 0)
    };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${g.width}" height="${g.height}" viewBox="0 0 ${g.width} ${g.height}" role="img" aria-labelledby="dd-title dd-desc"><title id="dd-title">${esc(s.title)}</title><desc id="dd-desc">${esc(s.alt)}</desc><defs><marker id="dd-arrow" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill="${style.muted}"/></marker><marker id="dd-open" markerWidth="8" markerHeight="8" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="none" stroke="${style.muted}"/></marker></defs><style>svg{font-family:system-ui,sans-serif}text{fill:${style.ink}}</style>${rect(0, 0, g.width, g.height, `fill="${style.paper}"`)}${s.showHeading === false ? '' : text(32, 44, s.title, 28, 'font-family="Georgia,serif"') + text(32, 80, s.claim, 16)}${s.showHeading === false ? `<g transform="translate(0,-96)">${g.body}</g>` : g.body}${s.showFooter === false ? '' : text(32, g.height - 24, s.type === 'flow' ? 'Diamond: decision. Rounded: start or end.' : s.type === 'sequence' ? 'Time flows down. Dashed: return or asynchronous message.' : 'Dashed box: external. Curved divider: store.', 14)}</svg>\n`;
  if (new TextEncoder().encode(svg).length > 32768) throw Error('Diagram exceeds 32 KiB.');
  return svg;
}
export const guidance = 'Use diagram-design v2 only for explicitly requested static architecture, flow or sequence previews. First explain the type, fit size, key claim and planned cuts. Delete redundant nodes/edges. At most 9 graph nodes (5 sequence actors), 12 edges, 2 focal nodes. Saved style helix-docs-v1 uses offline system fonts. Architecture tiers run left to right with component/store/external nodes. Flow runs top to bottom with step/decision/terminal shapes and every decision branch labeled. Assign grid column/row 0..2, one node per cell. Graph edges join adjacent forward tiers only. Fanned branches and joins are supported, crossings are rejected: rearrange peers or split, never omit a relationship silently. Sequence actors are in row 0, columns 0..4, and edges are time-ordered messages, kinds call/return/async. No self messages, fragments or cycles in this pilot: disclose cuts or split. Node labels allow up to 160 safe characters and four readable wrapped lines, including explicit newline breaks. Use PIM followed by Product Information Management, or ERP followed by Enterprise Resource Planning. Long labels or optional rowGap enable content-sized boxes. rowGap is an integer 48..256: graph clear row spacing (default 80), sequence message spacing (default 72). Use rowGap 48 to compact a diagram. Preserve full names rather than shrinking fonts or moving them into captions. Unbreakable words or more than four lines need shorter phrasing. Omit rowGap and retain short labels to preserve existing legacy layout. Edge labels <=14. Public claims need verified pinned source evidence. Do not copy private evidence into public labels. Preview never saves a document or requests QA. The operator inserts in Diagram proposals.';
