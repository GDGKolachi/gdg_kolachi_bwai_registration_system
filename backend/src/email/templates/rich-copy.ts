import { escapeHtml } from './format';
import type { Kit } from './kit';

/**
 * Admin-written email copy ("intro") to email-safe HTML.
 *
 * The copy is stored as plain text with a small markup, written by the rich
 * text editor in the admin panel (and readable by hand):
 *
 *   Blocks (one per line, a blank line ends a paragraph)
 *     ## Heading            ### Smaller heading
 *     - bullet item         1. numbered item
 *     > callout line        ---  (divider)
 *     [button: Label](url)  [button-outline: Label](url)
 *   Inline
 *     **bold**  *italic*  [link text](url)  {{variable}}
 *     \* \[ \] \# \- \> \. \\  keep the character as written
 *
 * Plain text with **bold** and blank-line paragraphs (the older format)
 * renders exactly as before. Every character of the copy and every variable
 * value is escaped; links and buttons only accept http(s), mailto: and tel:
 * URLs (after variables are filled in), anything else renders as plain text.
 * Markup inside a variable value is never interpreted.
 */

const VAR = /\{\{\s*([a-z_]+)\s*\}\}/gi;
/** Private-use markers: a variable or an escaped character survives the markup pass untouched. */
const VAR_OPEN = '';
const VAR_CLOSE = '';
const ESC_OPEN = '';
const ESC_CLOSE = '';
const ESCAPABLE = /\\([\\*[\]#>\-.+_`!])/g;

const BUTTON_LINE =
  /^\[button(-outline)?:\s*([^\]]+?)\s*\]\(\s*([^)\s]+)\s*\)$/i;
const HEADING_LINE = /^(#{1,3})\s+(.+)$/;
const BULLET_LINE = /^[-+]\s+(.*)$/;
const NUMBER_LINE = /^\d{1,3}[.)]\s+(.*)$/;
const QUOTE_LINE = /^>\s?(.*)$/;
const DIVIDER_LINE = /^(-{3,}|\*{3,}|_{3,})$/;
const LINK = /\[([^\]\n]+)\]\(\s*([^)\s]+)\s*\)/g;

type Vars = Record<string, string>;

/** Hides escapes and variables behind markers so markup cannot reach them. */
function protect(text: string): string {
  return text
    .replace(
      ESCAPABLE,
      (_m, ch: string) => `${ESC_OPEN}${ch.charCodeAt(0)}${ESC_CLOSE}`,
    )
    .replace(
      VAR,
      (_m, name: string) => `${VAR_OPEN}${name.toLowerCase()}${VAR_CLOSE}`,
    );
}

const MARKER = new RegExp(
  `${VAR_OPEN}([a-z_]+)${VAR_CLOSE}|${ESC_OPEN}(\\d+)${ESC_CLOSE}`,
  'g',
);

/** Puts escaped characters and variable values back, escaped for HTML or not. */
function restore(text: string, vars: Vars, html: boolean): string {
  return text.replace(
    MARKER,
    (_m, name: string | undefined, code: string | undefined) => {
      const value =
        name !== undefined
          ? (vars[name] ?? '')
          : String.fromCharCode(Number(code));
      return html ? escapeHtml(value) : value;
    },
  );
}

/** A link target, or null when it is not a URL an email may point to. */
export function safeUrl(raw: string, vars: Vars): string | null {
  const url = restore(raw, vars, false).trim();
  if (/^https?:\/\/[^\s<>"]+$/i.test(url)) return url;
  if (/^mailto:[^\s<>"]+@[^\s<>"]+$/i.test(url)) return url;
  if (/^tel:\+?[\d\s()-]{3,}$/i.test(url)) return url;
  return null;
}

/** Bold and italic on already-escaped, protected text. */
function emphasis(escaped: string): string {
  return escaped
    .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, '<strong>$1</strong>')
    .replace(
      /(^|[^*\w])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![*\w])/g,
      '$1<em>$2</em>',
    );
}

/** One line (or several joined by <br />) of inline markup. `text` is protected. */
function inline(text: string, vars: Vars, kit: Kit): string {
  let out = '';
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    out += emphasis(escapeHtml(text.slice(last, m.index)));
    const label = emphasis(escapeHtml(m[1]));
    const url = safeUrl(m[2], vars);
    out += url ? kit.inlineLink(label, url) : label;
    last = m.index + m[0].length;
  }
  out += emphasis(escapeHtml(text.slice(last)));
  return restore(out, vars, true);
}

/** Plain text for places that escape on their own (headings, button labels). */
function plain(text: string, vars: Vars): string {
  return restore(
    text.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*\s][^*]*?)\*/g, '$1'),
    vars,
    false,
  ).trim();
}

type Block =
  | { kind: 'p'; lines: string[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'ul' | 'ol'; items: string[] }
  | { kind: 'h'; level: 2 | 3; text: string }
  | { kind: 'button'; label: string; url: string; outline: boolean }
  | { kind: 'hr' };

export function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  let open = null as Block | null;
  const close = () => {
    if (open) blocks.push(open);
    open = null;
  };

  for (const rawLine of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = protect(rawLine.trim());
    if (!line) {
      close();
      continue;
    }
    let m: RegExpMatchArray | null;
    if (DIVIDER_LINE.test(line)) {
      close();
      blocks.push({ kind: 'hr' });
    } else if ((m = HEADING_LINE.exec(line))) {
      close();
      blocks.push({ kind: 'h', level: m[1].length === 3 ? 3 : 2, text: m[2] });
    } else if ((m = BUTTON_LINE.exec(line))) {
      close();
      blocks.push({ kind: 'button', label: m[2], url: m[3], outline: !!m[1] });
    } else if ((m = BULLET_LINE.exec(line)) || (m = NUMBER_LINE.exec(line))) {
      const kind = BULLET_LINE.test(line) ? 'ul' : 'ol';
      if (open?.kind !== kind) {
        close();
        open = { kind, items: [] };
      }
      (open as { items: string[] }).items.push(m[1]);
    } else if ((m = QUOTE_LINE.exec(line))) {
      if (open?.kind !== 'quote') {
        close();
        open = { kind: 'quote', lines: [] };
      }
      (open as { lines: string[] }).lines.push(m[1]);
    } else {
      if (open?.kind !== 'p') {
        close();
        open = { kind: 'p', lines: [] };
      }
      (open as { lines: string[] }).lines.push(line);
    }
  }
  close();
  return blocks;
}

/** The admin copy as email HTML built from the theme's kit. */
export function renderRichCopy(source: string, vars: Vars, kit: Kit): string {
  return parseBlocks(source.trim())
    .map((b) => {
      switch (b.kind) {
        case 'p':
          return kit.p(b.lines.map((l) => inline(l, vars, kit)).join('<br />'));
        case 'quote': {
          const lines = b.lines.map((l) => inline(l, vars, kit));
          return lines.some((l) => l.trim())
            ? kit.panel({ tone: 'info', html: lines.join('<br />') })
            : '';
        }
        case 'ul':
          return kit.block(kit.list(b.items.map((i) => inline(i, vars, kit))));
        case 'ol':
          return kit.block(kit.olist(b.items.map((i) => inline(i, vars, kit))));
        case 'h':
          return kit.subheading(plain(b.text, vars), b.level);
        case 'hr':
          return kit.divider();
        case 'button': {
          const label = plain(b.label, vars);
          const url = safeUrl(b.url, vars);
          if (!label) return '';
          if (!url) return kit.p(escapeHtml(label));
          return kit.button(label, url, {
            variant: b.outline ? 'secondary' : 'primary',
          });
        }
      }
    })
    .join('');
}
