'use strict';
/**
 * Minimal allowlist HTML sanitizer for rich-text content.
 *
 * Why hand-rolled: the editor stores HTML produced by contenteditable, so the
 * server must never persist arbitrary markup (stored-XSS). A tokenizer-based
 * allowlist keeps the trusted surface tiny: a fixed tag set, no attributes
 * except href on <a> restricted to http(s)/mailto.
 */
const ALLOWED_TAGS = new Set([
  'p', 'br', 'b', 'strong', 'i', 'em', 'u', 's',
  'h1', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'code', 'pre', 'a', 'div', 'span',
]);
const VOID_TAGS = new Set(['br']);
const ALLOWED_ATTRS = { a: new Set(['href']) };

function escapeText(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function safeHref(v) {
  const value = String(v || '').trim();
  if (/^(https?:|mailto:)/i.test(value)) return value.replace(/"/g, '&quot;');
  return null;
}

/**
 * Sanitize an HTML fragment. Unknown tags are dropped (their text is kept),
 * disallowed attributes are stripped, and unbalanced tags are auto-closed.
 */
function sanitizeHtml(input) {
  const src = String(input || '');
  let out = '';
  const open = [];
  const re = /<\/?([a-zA-Z0-9-]+)((?:\s+[^<>]*?)?)\/?>/g;
  let last = 0;
  let m;
  while ((m = re.exec(src)) !== null) {
    out += escapeText(src.slice(last, m.index));
    last = re.lastIndex;
    const tag = m[1].toLowerCase();
    const isClose = m[0][1] === '/';
    if (!ALLOWED_TAGS.has(tag)) continue;
    if (isClose) {
      const idx = open.lastIndexOf(tag);
      if (idx === -1) continue; // stray close tag
      while (open.length > idx) out += `</${open.pop()}>`;
      continue;
    }
    let attrs = '';
    const attrRe = /([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let am;
    while ((am = attrRe.exec(m[2] || '')) !== null) {
      const name = am[1].toLowerCase();
      const val = am[3] ?? am[4] ?? am[5] ?? '';
      if (!ALLOWED_ATTRS[tag] || !ALLOWED_ATTRS[tag].has(name)) continue;
      if (name === 'href') {
        const href = safeHref(val);
        if (!href) continue;
        attrs += ` href="${href}"`;
      }
    }
    if (VOID_TAGS.has(tag)) {
      out += `<${tag}>`;
    } else {
      out += `<${tag}${attrs}>`;
      open.push(tag);
    }
  }
  out += escapeText(src.slice(last));
  while (open.length) out += `</${open.pop()}>`;
  return out;
}

module.exports = { sanitizeHtml };
