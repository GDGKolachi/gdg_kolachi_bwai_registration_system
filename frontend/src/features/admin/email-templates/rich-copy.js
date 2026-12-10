/**
 * The email copy markup, as the backend reads it
 * (backend/src/email/templates/rich-copy.ts, keep in sync), and its
 * conversion to and from the rich text editor.
 *
 *   ## Heading   ### Smaller heading   - bullet   1. numbered   > callout   ---
 *   [button: Label](url)   [button-outline: Label](url)
 *   **bold**   *italic*   [link](url)   {{variable}}   \* \[ \] \# \- \> \. \\
 */

const ESCAPABLE = /\\([\\*[\]#>\-.+_`!])/g;
const BUTTON_LINE = /^\[button(-outline)?:\s*([^\]]+?)\s*\]\(\s*([^)\s]+)\s*\)$/i;
const HEADING_LINE = /^(#{1,3})\s+(.+)$/;
const BULLET_LINE = /^[-+]\s+(.*)$/;
const NUMBER_LINE = /^\d{1,3}[.)]\s+(.*)$/;
const QUOTE_LINE = /^>\s?(.*)$/;
const DIVIDER_LINE = /^(-{3,}|\*{3,}|_{3,})$/;
const LINK = /\[([^\]\n]+)\]\(\s*([^)\s]+)\s*\)/g;
const ESC_OPEN = '';
const ESC_CLOSE = '';

/** URLs a link or button may use: http(s), mailto:, tel: or a {{variable}}. */
export function isAllowedUrl(url) {
  const u = String(url ?? '').trim();
  return /^(https?:\/\/\S+|mailto:\S+@\S+|tel:\+?[\d\s()-]{3,}|\{\{\s*[a-z_]+\s*\}\}\S*)$/i.test(u);
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const protect = (text) => text.replace(ESCAPABLE, (_m, ch) => `${ESC_OPEN}${ch.charCodeAt(0)}${ESC_CLOSE}`);
const restore = (text) =>
  text.replace(new RegExp(`${ESC_OPEN}(\\d+)${ESC_CLOSE}`, 'g'), (_m, code) => escapeHtml(String.fromCharCode(Number(code))));

function emphasis(escaped) {
  return escaped
    .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![*\w])/g, '$1<em>$2</em>');
}

function inlineHtml(text) {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    out += emphasis(escapeHtml(text.slice(last, m.index)));
    const label = emphasis(escapeHtml(m[1]));
    const url = restore(m[2]);
    out += isAllowedUrl(url) ? `<a href="${escapeHtml(url)}">${label}</a>` : label;
    last = m.index + m[0].length;
  }
  out += emphasis(escapeHtml(text.slice(last)));
  return restore(out);
}

const plainText = (text) => restore(escapeHtml(text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*\s][^*]*?)\*/g, '$1')));

/** Markup to the HTML the editor loads. */
export function markupToHtml(source) {
  const out = [];
  let open = null;
  const close = () => {
    if (!open) return;
    if (open.kind === 'p') out.push(`<p>${open.lines.map(inlineHtml).join('<br>')}</p>`);
    if (open.kind === 'quote') out.push(`<blockquote><p>${open.lines.map(inlineHtml).join('<br>')}</p></blockquote>`);
    if (open.kind === 'ul' || open.kind === 'ol') {
      out.push(`<${open.kind}>${open.items.map((i) => `<li><p>${inlineHtml(i)}</p></li>`).join('')}</${open.kind}>`);
    }
    open = null;
  };

  for (const raw of String(source ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const line = protect(raw.trim());
    if (!line) { close(); continue; }
    let m;
    if (DIVIDER_LINE.test(line)) {
      close();
      out.push('<hr>');
    } else if ((m = HEADING_LINE.exec(line))) {
      close();
      const level = m[1].length === 3 ? 3 : 2;
      out.push(`<h${level}>${plainText(m[2])}</h${level}>`);
    } else if ((m = BUTTON_LINE.exec(line))) {
      close();
      out.push(
        `<div data-email-button="" data-label="${plainText(m[2])}" data-href="${escapeHtml(restore(m[3]))}" data-variant="${m[1] ? 'outline' : 'primary'}"></div>`,
      );
    } else if ((m = BULLET_LINE.exec(line)) || (m = NUMBER_LINE.exec(line))) {
      const kind = BULLET_LINE.test(line) ? 'ul' : 'ol';
      if (open?.kind !== kind) { close(); open = { kind, items: [] }; }
      open.items.push(m[1]);
    } else if ((m = QUOTE_LINE.exec(line))) {
      if (open?.kind !== 'quote') { close(); open = { kind: 'quote', lines: [] }; }
      open.lines.push(m[1]);
    } else {
      if (open?.kind !== 'p') { close(); open = { kind: 'p', lines: [] }; }
      open.lines.push(line);
    }
  }
  close();
  return out.join('') || '<p></p>';
}

// ------------------------------------------------------------ editor -> markup

/** Backslash before characters that would otherwise read as markup. */
const escapeText = (s) => s.replace(/([\\*[\]])/g, '\\$1');

/** A line that would read as a block (heading, list, callout, divider) is escaped. */
function escapeLineStart(line) {
  if (/^(#{1,3}|[-+>])(\s|$)/.test(line)) return `\\${line}`;
  if (/^\d{1,3}[.)]\s/.test(line)) return line.replace(/^(\d{1,3})([.)])/, (_m, d, p) => `${d}${p === '.' ? '\\.' : p}`);
  if (/^(-{3,}|_{3,})$/.test(line)) return `\\${line}`;
  return line;
}

const MARK_ORDER = ['link', 'bold', 'italic'];
const sameMark = (a, b) => a.type === b.type && (a.type !== 'link' || a.attrs?.href === b.attrs?.href);

/** Inline nodes (text with marks, hard breaks) to markup lines. */
function inlineMarkup(nodes = []) {
  // Split whitespace at the edges of bold/italic runs out of the marks, so
  // "**word **" never happens; links keep their spaces.
  const segs = [];
  for (const n of nodes) {
    if (n.type === 'hardBreak') { segs.push({ br: true }); continue; }
    if (n.type !== 'text') continue;
    const marks = (n.marks || []).filter((mk) => MARK_ORDER.includes(mk.type))
      .sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));
    const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(n.text);
    const wsMarks = marks.filter((mk) => mk.type === 'link');
    if (lead) segs.push({ text: lead, marks: wsMarks });
    if (core) segs.push({ text: core, marks });
    if (trail) segs.push({ text: trail, marks: wsMarks });
  }

  let out = '';
  const stack = [];
  const closeMark = (mk) => {
    if (mk.type === 'bold') out += '**';
    else if (mk.type === 'italic') out += '*';
    else out += `](${mk.attrs.href})`;
  };
  const openMark = (mk) => {
    if (mk.type === 'bold') out += '**';
    else if (mk.type === 'italic') out += '*';
    else out += '[';
  };
  for (const seg of segs) {
    const want = seg.br ? [] : seg.marks;
    // Keep the longest prefix of the open stack that the new segment also has.
    let keep = 0;
    while (keep < stack.length && keep < want.length && sameMark(stack[keep], want[keep])) keep++;
    while (stack.length > keep) closeMark(stack.pop());
    for (const mk of want.slice(keep)) { openMark(mk); stack.push(mk); }
    out += seg.br ? '\n' : escapeText(seg.text);
  }
  while (stack.length) closeMark(stack.pop());
  return out
    .split('\n')
    .map((l) => escapeLineStart(l.trim()))
    .filter((l, i, all) => l || (i > 0 && i < all.length - 1));
}

/** List items as one line each; a nested list (which email copy does not have) is flattened. */
function listItems(list) {
  const items = [];
  for (const item of list.content || []) {
    const text = [];
    const nested = [];
    for (const child of item.content || []) {
      if (child.type === 'paragraph') text.push(inlineMarkup(child.content).join(' '));
      else if (child.type === 'bulletList' || child.type === 'orderedList') nested.push(...listItems(child));
    }
    const line = text.join(' ').trim();
    if (line) items.push(line);
    items.push(...nested);
  }
  return items;
}

/** The editor's document (editor.getJSON()) to markup. */
export function docToMarkup(doc) {
  const blocks = [];
  for (const node of doc?.content || []) {
    switch (node.type) {
      case 'paragraph': {
        const lines = inlineMarkup(node.content);
        if (lines.some((l) => l)) blocks.push(lines.join('\n'));
        break;
      }
      case 'heading': {
        const text = inlineMarkup(node.content).join(' ').replace(/^\\/, '').trim();
        if (text) blocks.push(`${node.attrs?.level === 3 ? '###' : '##'} ${text}`);
        break;
      }
      case 'bulletList':
      case 'orderedList': {
        const items = listItems(node);
        if (items.length) {
          blocks.push(items.map((t, i) => (node.type === 'bulletList' ? `- ${t}` : `${i + 1}. ${t}`)).join('\n'));
        }
        break;
      }
      case 'blockquote': {
        const lines = [];
        (node.content || []).forEach((child, i) => {
          if (i > 0) lines.push('');
          if (child.type === 'paragraph') lines.push(...inlineMarkup(child.content));
        });
        while (lines.length && !lines[lines.length - 1]) lines.pop();
        if (lines.length) blocks.push(lines.map((l) => (l ? `> ${l}` : '>')).join('\n'));
        break;
      }
      case 'horizontalRule':
        blocks.push('---');
        break;
      case 'emailButton': {
        const label = String(node.attrs?.label ?? '').replace(/[[\]]/g, '').trim();
        const href = String(node.attrs?.href ?? '').trim();
        if (label && href) blocks.push(`[button${node.attrs?.variant === 'outline' ? '-outline' : ''}: ${label}](${href})`);
        break;
      }
      default:
        break;
    }
  }
  return blocks.join('\n\n');
}
