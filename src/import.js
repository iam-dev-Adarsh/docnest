'use strict';
/**
 * File import: .txt / .md / .docx -> rich-text HTML fragment.
 *
 * Scope decision (documented in README): these three formats cover the
 * assignment's example workflow. .docx support extracts paragraphs, headings,
 * bold/italic/underline and simple lists — deliberately not a full Word
 * renderer (see ARCHITECTURE.md "scope cuts").
 */
const AdmZip = require('adm-zip');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Tiny Markdown -> HTML (headings, lists, bold/italic/code/links, paragraphs). */
function markdownToHtml(md) {
  const lines = String(md).split(/\r?\n/);
  const out = [];
  let listType = null; // 'ul' | 'ol'
  let paragraph = [];

  const inline = (s) => {
    let t = escapeHtml(s);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    t = t.replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
    return t;
  };

  const closeList = () => {
    if (listType) { out.push(`</${listType}>`); listType = null; }
  };
  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${inline(paragraph.join(' '))}</p>`);
      paragraph = [];
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const ulItem = /^[-*]\s+(.*)$/.exec(line);
    const olItem = /^\d+[.)]\s+(.*)$/.exec(line);
    if (heading) {
      flushParagraph(); closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (ulItem) {
      flushParagraph();
      if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
      out.push(`<li>${inline(ulItem[1])}</li>`);
    } else if (olItem) {
      flushParagraph();
      if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
      out.push(`<li>${inline(olItem[1])}</li>`);
    } else if (line.trim() === '') {
      flushParagraph(); closeList();
    } else {
      paragraph.push(line.trim());
    }
  }
  flushParagraph(); closeList();
  return out.join('');
}

function textToHtml(txt) {
  const paragraphs = String(txt).split(/\r?\n\s*\r?\n|\r?\n/);
  return paragraphs
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('');
}

/** Extract simple rich text from a .docx (Word XML) buffer. */
function docxToHtml(buffer) {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('word/document.xml');
  if (!entry) throw new Error('not a valid .docx file (missing word/document.xml)');
  const xml = entry.getData().toString('utf8');

  const out = [];
  const paraRe = /<w:p[ >][\s\S]*?<\/w:p>/g;
  const paragraphs = xml.match(paraRe) || [];
  for (const p of paragraphs) {
    const styleM = /<w:pStyle\s+w:val="([^"]+)"/.exec(p);
    const style = styleM ? styleM[1] : '';
    const isListItem = /<w:numPr>/.test(p) || /^List/i.test(style);
    const headingLevel = /^Heading(\d)/i.exec(style);

    let runs = '';
    const runRe = /<w:r[ >][\s\S]*?<\/w:r>/g;
    const runsArr = p.match(runRe) || [];
    for (const r of runsArr) {
      const text = (r.match(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g) || [])
        .map((t) => t.replace(/<w:t[^>]*>/, '').replace('</w:t>', ''))
        .join('');
      if (!text) continue;
      let frag = escapeHtml(text);
      const rPr = /<w:rPr>[\s\S]*?<\/w:rPr>/.exec(r);
      if (rPr) {
        if (/<w:b[ /]/.test(rPr[0]) && !/<w:b[^>]*w:val="0"/.test(rPr[0])) frag = `<b>${frag}</b>`;
        if (/<w:i[ /]/.test(rPr[0]) && !/<w:i[^>]*w:val="0"/.test(rPr[0])) frag = `<i>${frag}</i>`;
        if (/<w:u[ /]/.test(rPr[0]) && !/<w:u[^>]*w:val="(0|none)"/.test(rPr[0])) frag = `<u>${frag}</u>`;
      }
      runs += frag;
    }
    if (!runs.trim()) continue;

    if (headingLevel) {
      const lvl = Math.min(3, Number(headingLevel[1]));
      out.push(`<h${lvl}>${runs}</h${lvl}>`);
    } else if (isListItem) {
      out.push(`<ul><li>${runs}</li></ul>`); // merged by caller's sanitizer output; fine for import
    } else {
      out.push(`<p>${runs}</p>`);
    }
  }
  // Merge adjacent <ul> blocks into one list.
  return out.join('').replace(/<\/ul><ul>/g, '');
}

/**
 * Convert an uploaded file to HTML + a suggested document title.
 * @param {{originalname: string, mimetype?: string, buffer: Buffer}} file
 */
function importFile(file) {
  const name = String(file.originalname || 'imported');
  const title = name.replace(/\.[^.]+$/, '') || 'Imported document';
  const ext = (name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';

  let content;
  if (ext === 'md' || ext === 'markdown') {
    content = markdownToHtml(file.buffer.toString('utf8'));
  } else if (ext === 'txt' || ext === 'text' || file.mimetype === 'text/plain') {
    content = textToHtml(file.buffer.toString('utf8'));
  } else if (ext === 'docx') {
    content = docxToHtml(file.buffer);
  } else {
    const err = new Error('Unsupported file type. Please upload .txt, .md, or .docx.');
    err.status = 415;
    throw err;
  }
  return { title, content };
}

module.exports = { importFile, markdownToHtml, textToHtml, docxToHtml };
