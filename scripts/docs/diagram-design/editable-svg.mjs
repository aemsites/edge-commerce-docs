import { SaxesParser } from 'saxes';

// Static SVG language. XML parsing establishes structure; every output name/value is checked
// and re-escaped. No model-authored markup is passed through to the renderer verbatim.
const NS = 'http://www.w3.org/2000/svg';
const esc = s => s.replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;'
})[c]);
const reject = message => {
  throw Error(`Editable SVG: ${message}`);
};
const names = new Set(['g', 'defs', 'marker', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan']);
const numeric = new Set('x y x1 y1 x2 y2 cx cy r rx ry width height dx dy refX refY markerWidth markerHeight stroke-width stroke-dashoffset font-size letter-spacing opacity fill-opacity stroke-opacity'.split(' '));
const positive = new Set('r rx ry width height markerWidth markerHeight stroke-width font-size'.split(' '));
const enums = {
  'text-anchor': ['start', 'middle', 'end'],
  'dominant-baseline': ['auto', 'middle', 'central', 'hanging', 'text-before-edge', 'alphabetic'],
  'font-family': ['system-ui', 'sans-serif', 'serif', 'monospace', 'Georgia', 'Arial', 'Verdana', 'ui-monospace'],
  'font-weight': ['normal', 'bold', '400', '500', '600', '700'],
  'font-style': ['normal', 'italic'],
  'stroke-linecap': ['butt', 'round', 'square'],
  'stroke-linejoin': ['miter', 'round', 'bevel'],
  'fill-rule': ['nonzero', 'evenodd'],
  'markerUnits': ['strokeWidth', 'userSpaceOnUse'],
  'orient': ['auto', 'auto-start-reverse']
};
const palette = {
  '#ffffff': '#141b25',
  '#20242b': '#eef2f8',
  '#536174': '#b2bfd0',
  '#b8c2ce': '#62738a',
  '#1864ab': '#83bfff',
  '#edf5ff': '#21364e'
};
const numberPattern = '[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?';
const numberRE = new RegExp(`^${numberPattern}$`);
function number(value) {
  if (!numberRE.test(value) || !Number.isFinite(+value) || Math.abs(+value) > 16384) reject(`invalid or excessive numeric geometry ${value.slice(0, 40)}`);
  return +value;
}
function numbers(value) {
  const parts = value.trim().split(/[\s,]+/);
  if (!parts.length || parts.length > 20000) reject('numeric list exceeds resource budget');
  return parts.map(number);
}
function pathData(value) {
  if (value.length > 100000) reject('path exceeds resource budget');
  const tokens = value.match(new RegExp(`[a-zA-Z]|${numberPattern}`, 'g')) ?? [];
  if (value.replace(new RegExp(`[a-zA-Z]|${numberPattern}|[\\s,]`, 'g'), '') || !tokens.length || !['M', 'm'].includes(tokens[0])) reject('invalid path data');
  const arity = {
    M: 2,
    L: 2,
    H: 1,
    V: 1,
    C: 6,
    S: 4,
    Q: 4,
    T: 2,
    A: 7,
    Z: 0
  };
  let at = 0;
  while (at < tokens.length) {
    const command = tokens[at++].toUpperCase(),
      count = arity[command];
    if (count === undefined) reject('unsupported path command');
    if (!count) continue;
    let groups = 0;
    while (at < tokens.length && numberRE.test(tokens[at])) {
      if (at + count > tokens.length) reject('incomplete path command');
      const ns = tokens.slice(at, at + count).map(number);
      if (command === 'A' && (ns[0] < 0 || ns[1] < 0 || ![0, 1].includes(ns[3]) || ![0, 1].includes(ns[4]))) reject('invalid arc radii or flags');
      at += count;
      groups++;
    }
    if (!groups) reject('path command requires coordinates');
  }
  return value;
}
function attribute(name, value, refs, ids, theme) {
  if (numeric.has(name)) {
    const n = number(value);
    if (positive.has(name) && n < 0) reject(`${name} cannot be negative`);
    if (name.includes('opacity') && (n < 0 || n > 1)) reject('opacity must be between zero and one');
    return value;
  }
  if (name === 'fill' || name === 'stroke' || name === 'color') {
    if (!/^(?:none|#[a-fA-F0-9]{6})$/.test(value)) reject(`${name} must be none or a six-digit hex color`);
    return theme === 'dark' ? palette[value.toLowerCase()] ?? value : value;
  }
  if (name === 'id') {
    if (!/^[a-zA-Z][\w-]{0,63}$/.test(value) || value.startsWith('dd-') || ids.has(value)) reject('invalid, reserved or duplicate ID');
    ids.set(value, null);
    return value;
  }
  if (name === 'marker-end' || name === 'marker-start' || name === 'marker-mid') {
    const match = /^url\(#([a-zA-Z][\w-]{0,63})\)$/.exec(value);
    if (!match) reject('markers must use a local fragment reference');
    refs.push(match[1]);
    return value;
  }
  if (name === 'points') {
    const ns = numbers(value);
    if (ns.length < 4 || ns.length % 2) reject('points require coordinate pairs');
    return value;
  }
  if (name === 'viewBox') {
    const ns = numbers(value);
    if (ns.length !== 4 || ns[2] <= 0 || ns[3] <= 0) reject('invalid marker viewBox');
    return value;
  }
  if (name === 'stroke-dasharray') {
    if (value === 'none') return value;
    const ns = numbers(value);
    if (ns.some(n => n < 0) || !ns.some(n => n > 0) || ns.length > 64) reject('invalid dash array');
    return value;
  }
  if (name === 'd') return pathData(value);
  if (name === 'transform') {
    const pattern = /(translate|rotate|scale|matrix)\s*\(([^()]*)\)\s*/y;
    let at = 0,
      steps = 0;
    while (at < value.length) {
      pattern.lastIndex = at;
      const m = pattern.exec(value);
      if (!m || ++steps > 256) reject('invalid transform syntax or transform resource budget exceeded');
      const ns = numbers(m[2]),
        lengths = {
          translate: [1, 2],
          rotate: [1, 3],
          scale: [1, 2],
          matrix: [6]
        };
      if (!lengths[m[1]].includes(ns.length) || (m[1] === 'scale' || m[1] === 'matrix') && ns.slice(0, m[1] === 'matrix' ? 4 : 2).some(n => Math.abs(n) > 16)) reject('invalid transform');
      at = pattern.lastIndex;
    }
    if (!at) reject('empty transform');
    return value;
  }
  if (enums[name]?.includes(value)) return value;
  reject(`attribute ${name} is not allowed or has an unsupported value`);
}
export function inspectSVG(body, width, height, theme = 'light') {
  if (typeof body !== 'string' || new TextEncoder().encode(body).length > 262144 || !body.trim()) reject('SVG body must be nonempty and at most 256 KiB');
  const parser = new SaxesParser({
      xmlns: true
    }),
    stack = [],
    output = [],
    refs = [],
    ids = new Map(),
    warnings = [],
    markerCosts = new Map(),
    markerUses = [];
  let elements = 0,
    root = false;
  const warning = m => {
    if (warnings.length < 40 && !warnings.includes(m)) warnings.push(m);
  };
  for (const event of ['doctype', 'processinginstruction', 'xmldecl', 'comment', 'cdata']) parser.on(event, () => reject(`${event} is not allowed`));
  parser.on('error', e => reject(e.message));
  parser.on('opentag', node => {
    if (!root) {
      root = true;
      stack.push({
        name: 'svg',
        attrs: {},
        definition: false
      });
      return;
    }
    if (!names.has(node.name) || node.uri !== NS || node.prefix) reject(`element ${node.name} is not a supported static primitive`);
    if (++elements > 4096 || stack.length > 32) reject('SVG complexity exceeds 4096 elements or 32 levels');
    const parent = stack.at(-1);
    if (parent.name === 'text' && node.name !== 'tspan' || parent.name === 'tspan' && node.name !== 'tspan') reject('text may contain only tspan children');
    if (node.name === 'tspan' && !['text', 'tspan'].includes(parent.name)) reject('tspan requires text parent');
    if (node.name === 'marker' && parent.name !== 'defs') reject('marker requires defs parent');
    const attrs = {};
    for (const a of Object.values(node.attributes)) {
      if (parent.definition && a.name.startsWith('marker-')) reject('marker definitions cannot reference other markers');
      if (a.prefix || a.uri || a.name.includes(':')) reject('namespace attributes are not allowed');
      attrs[a.name] = attribute(a.name, a.value, refs, ids, theme);
    }
    if (attrs.id) ids.set(attrs.id, node.name);
    const definition = parent.definition || node.name === 'defs',
      marker = node.name === 'marker' ? attrs.id : parent.marker,
      markers = {
        ...parent.markers
      };
    for (const key of ['marker-start', 'marker-mid', 'marker-end']) if (attrs[key]) markers[key] = attrs[key];
    if (definition && Object.keys(markers).length) reject('definitions cannot inherit marker references');
    if (marker) markerCosts.set(marker, (markerCosts.get(marker) ?? 0) + 1 + (attrs.d?.match(new RegExp(numberPattern, 'g'))?.length ?? (attrs.points ? numbers(attrs.points).length : 0)));
    if (!definition && ['path', 'line', 'polyline', 'polygon'].includes(node.name)) for (const [key, ref] of Object.entries(markers)) {
      const vertices = attrs.d?.match(new RegExp(numberPattern, 'g'))?.length ?? (attrs.points ? numbers(attrs.points).length : 2);
      markerUses.push({
        id: ref.slice(5, -1),
        count: key === 'marker-mid' ? Math.max(1, vertices) : 1
      });
    }
    if (!definition) {
      const inheritedSize = +(attrs['font-size'] ?? parent.size ?? 16);
      if (['text', 'tspan'].includes(node.name) && inheritedSize < 12) warning(`Text at ${attrs.x ?? 'inherited x'},${attrs.y ?? 'inherited y'} uses ${inheritedSize}px; inspect readability.`);
      if (attrs.transform || parent.transformed) warning('Transformed content needs visual clipping and readability inspection.');
      if (attrs.x !== undefined && (+attrs.x < 0 || +attrs.x > width) || attrs.y !== undefined && (+attrs.y < 0 || +attrs.y > height)) warning(`${node.name} origin is outside the body canvas.`);
      if (node.name === 'rect' && (+attrs.x + +attrs.width > width || +attrs.y + +attrs.height > height)) warning('Rectangle extends beyond the body canvas.');
    }
    stack.push({
      name: node.name,
      attrs,
      definition,
      marker,
      markers,
      size: +(attrs['font-size'] ?? parent.size ?? 16),
      transformed: !!attrs.transform || parent.transformed
    });
    output.push(`<${node.name}${Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>`);
  });
  parser.on('text', value => {
    const current = stack.at(-1);
    if (!current || !['text', 'tspan'].includes(current.name)) {
      if (!value.trim()) return;
      reject('visible text belongs inside text/tspan');
    }
    value = value.replace(/[\t\n\r]/g, ' ');
    if (/[\p{Cc}\p{Cf}]/u.test(value)) reject('control or directional-format text is forbidden');
    output.push(esc(value));
    if (!current.definition && !current.transformed) {
      const x = +(current.attrs.x ?? 0),
        estimate = [...value].length * current.size * .65,
        anchor = current.attrs['text-anchor'] ?? 'start',
        left = x - (anchor === 'middle' ? estimate / 2 : anchor === 'end' ? estimate : 0);
      if (left < 0 || left + estimate > width) warning('Estimated text width may cross the canvas edge; inspect or reposition the text.');
    }
  });
  parser.on('closetag', () => {
    const n = stack.pop();
    if (n.name !== 'svg') output.push(`</${n.name}>`);
  });
  parser.write(`<svg xmlns="${NS}">${body}</svg>`).close();
  for (const ref of refs) if (ids.get(ref) !== 'marker') reject(`marker reference ${ref} does not resolve to a marker`);
  if (markerUses.reduce((sum, use) => sum + use.count * (markerCosts.get(use.id) ?? 1), elements) > 100000) reject('expanded marker rendering exceeds resource budget');
  return {
    body: output.join(''),
    warnings
  };
}
export function validateEditable(value) {
  const required = ['version', 'type', 'style', 'mode', 'title', 'claim', 'alt', 'caption', 'footer', 'width', 'height', 'body'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join() !== [...required, ...['showHeading', 'showFooter'].filter(k => Object.hasOwn(value, k))].sort().join()) reject('unknown or missing spec fields');
  if (value.version !== 4 || value.type !== 'svg' || value.mode !== 'static' || value.style !== 'helix-docs-v1') reject('expected version 4 static svg');
  for (const key of ['showHeading', 'showFooter']) if (Object.hasOwn(value, key) && typeof value[key] !== 'boolean') reject('visibility options must be boolean');
  for (const key of ['title', 'claim', 'alt', 'caption', 'footer']) {
    if (typeof value[key] !== 'string' || value[key].length > 2048 || /[\p{Cc}\p{Cf}]/u.test(value[key]) || ['title', 'alt'].includes(key) && !value[key].trim()) reject(`invalid ${key} text`);
  }
  // Public Markdown fields cannot change the surrounding document structure.
  if (/[\[\]<>\\|]/.test(value.alt) || /[<>`\[\]\\*_#~|]/.test(value.caption) || /^\s*(?:[-+>] |\d+[.)] |[-=]{3,}\s*$)/.test(value.caption) || /GENERATED:/.test(value.caption)) reject('alt/caption must be plain paragraph text without Markdown structure, links or HTML');
  if (![value.width, value.height].every(n => Number.isInteger(n) && n >= 32 && n <= 1600) || value.width * (value.height + 512) > 1800000) reject('canvas exceeds raster resource bounds (32..1600 pixels, 1.8 million padded pixels)');
  inspectSVG(value.body, value.width, value.height);
  return structuredClone(value);
}
function lines(value, width, size) {
  const result = [];
  let line = '';
  for (const word of value.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (next.length * size * .65 > width && line) {
      result.push(line);
      line = word;
    } else line = next;
  }
  if (line) result.push(line);
  return result;
}
export function compileEditable(value, theme = 'light') {
  const s = validateEditable(value),
    p = theme === 'dark' ? {
      paper: '#141b25',
      ink: '#eef2f8',
      muted: '#b2bfd0'
    } : {
      paper: '#ffffff',
      ink: '#20242b',
      muted: '#536174'
    },
    heading = s.showHeading === false ? [] : [...lines(s.title, s.width - 48, 24).map(t => ({
      t,
      size: 24
    })), ...lines(s.claim, s.width - 48, 16).map(t => ({
      t,
      size: 16
    }))],
    footer = s.showFooter === false ? [] : lines(s.footer, s.width - 48, 14),
    top = heading.length ? 24 + heading.reduce((n, l) => n + l.size + 8, 0) : 0,
    bottom = footer.length ? 24 + footer.length * 22 : 0,
    height = s.height + top + bottom;
  if (height > 2000 || s.width * height > 1800000) reject('wrapped heading/footer exceeds raster resource bounds');
  let y = 24;
  const title = heading.map(l => {
    y += l.size;
    const t = `<text x="24" y="${y}" font-size="${l.size}"${l.size === 24 ? ' font-family="Georgia"' : ''}>${esc(l.t)}</text>`;
    y += 8;
    return t;
  }).join('');
  return `<svg xmlns="${NS}" width="${s.width}" height="${height}" viewBox="0 0 ${s.width} ${height}" role="img" aria-labelledby="dd-title dd-desc"><title id="dd-title">${esc(s.title)}</title><desc id="dd-desc">${esc(s.alt)}</desc><rect width="${s.width}" height="${height}" fill="${p.paper}"/><g font-family="system-ui" font-size="16" fill="${p.ink}">${title}<g transform="translate(0,${top})">${inspectSVG(s.body, s.width, s.height, theme).body}</g>${footer.map((t, i) => `<text x="24" y="${top + s.height + 24 + i * 22}" font-size="14" fill="${p.muted}">${esc(t)}</text>`).join('')}</g></svg>\n`;
}
