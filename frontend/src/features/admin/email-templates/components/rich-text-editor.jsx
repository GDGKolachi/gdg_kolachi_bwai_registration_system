import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorContent, Node, NodeViewWrapper, ReactNodeViewRenderer, mergeAttributes, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { docToMarkup, isAllowedUrl, markupToHtml } from '../rich-copy';

/** Opens the button dialog from inside a node view; set by the editor below. */
const buttonEditors = new WeakMap();

function ButtonView({ node, editor, getPos, selected, deleteNode }) {
  const { label, href, variant } = node.attrs;
  const edit = () => buttonEditors.get(editor)?.({ ...node.attrs, pos: getPos() });
  return (
    <NodeViewWrapper className="my-3 flex justify-center" data-drag-handle="">
      <div
        className={`group relative inline-flex max-w-full items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold ${
          variant === 'outline' ? 'border-2 border-gdg-blue bg-white text-gdg-blue' : 'bg-gdg-blue text-white'
        } ${selected ? 'ring-2 ring-amber-400 ring-offset-2' : ''}`}
        contentEditable={false}
        onDoubleClick={edit}
        title={href}
        data-testid="rte-button-node"
      >
        <span className="truncate">{label || 'Button'}</span>
        <span className="flex gap-1">
          <button type="button" onClick={edit} className="rounded bg-black/10 px-1.5 text-[0.68rem] font-semibold hover:bg-black/20">Edit</button>
          <button type="button" onClick={deleteNode} aria-label="Remove button" className="rounded bg-black/10 px-1.5 text-[0.68rem] font-semibold hover:bg-black/20">✕</button>
        </span>
      </div>
    </NodeViewWrapper>
  );
}

/** A call-to-action button block: label + URL, solid or outline. Stored as [button: Label](url). */
const EmailButton = Node.create({
  name: 'emailButton',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,
  addAttributes() {
    return {
      label: { default: '', parseHTML: (el) => el.getAttribute('data-label') || '' },
      href: { default: '', parseHTML: (el) => el.getAttribute('data-href') || '' },
      variant: { default: 'primary', parseHTML: (el) => el.getAttribute('data-variant') || 'primary' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-email-button]' }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-email-button': '',
        'data-label': node.attrs.label,
        'data-href': node.attrs.href,
        'data-variant': node.attrs.variant,
      }),
      node.attrs.label,
    ];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ButtonView);
  },
});

function Dialog({ title, onClose, onSubmit, children, submitLabel = 'Apply', canSubmit = true, extra }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (canSubmit) onSubmit(); }}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
        className="ui-card w-full max-w-md rounded-b-none p-5 shadow-2xl sm:rounded-2xl"
      >
        <h2 className="mb-4 text-lg font-bold tracking-tight text-slate-900">{title}</h2>
        {children}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="submit" className="ui-btn-primary" disabled={!canSubmit}>{submitLabel}</button>
          <button type="button" className="ui-btn-secondary" onClick={onClose}>Cancel</button>
          {extra}
        </div>
      </form>
    </div>
  );
}

function UrlField({ id, value, onChange, variables }) {
  const valid = !value.trim() || isAllowedUrl(value);
  const urlVars = Object.keys(variables || {}).filter((v) => /url|link/.test(v));
  return (
    <div className="mb-3">
      <label className="ui-label-sentence" htmlFor={id}>Link (URL)</label>
      <input id={id} className={`ui-input ${valid ? '' : '!border-gdg-red'}`} value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://…" autoComplete="off" />
      {!valid && <p className="mt-1 text-xs text-gdg-red">Use an https:// link, mailto:, tel: or a {'{{variable}}'}.</p>}
      {urlVars.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="text-xs text-slate-400">Use a link from this email:</span>
          {urlVars.map((v) => (
            <button key={v} type="button" onClick={() => onChange(`{{${v}}}`)} className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[0.7rem] text-slate-700 hover:bg-gdg-blue/10 hover:text-gdg-blue">
              {`{{${v}}}`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LinkDialog({ initial, variables, onClose, onApply, onRemove }) {
  const [href, setHref] = useState(initial.href);
  const [text, setText] = useState(initial.text);
  return (
    <Dialog
      title={initial.href ? 'Edit link' : 'Add link'}
      onClose={onClose}
      onSubmit={() => onApply({ href: href.trim(), text })}
      canSubmit={isAllowedUrl(href)}
      extra={initial.href ? <button type="button" className="ui-btn-secondary ml-auto !text-gdg-red" onClick={onRemove}>Remove link</button> : null}
    >
      {initial.askText && (
        <div className="mb-3">
          <label className="ui-label-sentence" htmlFor="rte-link-text">Text</label>
          <input id="rte-link-text" className="ui-input" value={text} onChange={(e) => setText(e.target.value)} autoFocus placeholder="Read the agenda" />
        </div>
      )}
      <UrlField id="rte-link-url" value={href} onChange={setHref} variables={variables} />
    </Dialog>
  );
}

function ButtonDialog({ initial, variables, onClose, onApply }) {
  const [label, setLabel] = useState(initial.label);
  const [href, setHref] = useState(initial.href);
  const [variant, setVariant] = useState(initial.variant || 'primary');
  return (
    <Dialog
      title={initial.pos != null ? 'Edit button' : 'Add button'}
      onClose={onClose}
      onSubmit={() => onApply({ label: label.replace(/[[\]]/g, '').trim(), href: href.trim(), variant })}
      canSubmit={!!label.trim() && isAllowedUrl(href)}
      submitLabel={initial.pos != null ? 'Save button' : 'Insert button'}
    >
      <div className="mb-3">
        <label className="ui-label-sentence" htmlFor="rte-btn-label">Button text</label>
        <input id="rte-btn-label" className="ui-input" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus maxLength={60} placeholder="View the agenda" />
      </div>
      <UrlField id="rte-btn-url" value={href} onChange={setHref} variables={variables} />
      <fieldset className="flex gap-4 text-sm text-slate-700">
        <legend className="ui-label-sentence">Style</legend>
        {[['primary', 'Solid'], ['outline', 'Outline']].map(([v, l]) => (
          <label key={v} className="flex items-center gap-1.5">
            <input type="radio" name="rte-btn-variant" value={v} checked={variant === v} onChange={() => setVariant(v)} /> {l}
          </label>
        ))}
      </fieldset>
    </Dialog>
  );
}

function ToolButton({ label, title, active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={label}
      aria-pressed={active ?? undefined}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-sm transition-colors disabled:opacity-40 ${
        active ? 'bg-gdg-blue/10 text-gdg-blue' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="mx-0.5 h-5 w-px bg-slate-200" aria-hidden="true" />;

/**
 * Rich text editor for an email's copy. Works on the markup string the
 * backend renders (see rich-copy.js): `value` is loaded once, `onChange` gets
 * the new markup on every edit. It is uncontrolled: to load other text
 * (discard, reset), remount it with a new `key`. The ref exposes insertText
 * (for {{variables}}) and focus.
 */
const RichTextEditor = forwardRef(function RichTextEditor({ id, value, onChange, onFocus, variables, placeholder }, ref) {
  const [dialog, setDialog] = useState(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; }, [onChange]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          defaultProtocol: 'https',
          isAllowedUri: (url) => isAllowedUrl(url),
          HTMLAttributes: { rel: null, target: null },
        },
      }),
      EmailButton,
    ],
    content: markupToHtml(value),
    editorProps: {
      attributes: {
        id,
        class: 'rte-content min-h-40 px-3 py-2.5 text-sm leading-relaxed text-slate-800 outline-none',
        'aria-multiline': 'true',
        role: 'textbox',
        'data-testid': 'tpl-intro-editor',
        'data-placeholder': placeholder || '',
      },
    },
    onUpdate: ({ editor: ed }) => {
      onChangeRef.current?.(docToMarkup(ed.getJSON()));
    },
    onFocus: () => onFocus?.(),
  });

  useEffect(() => {
    if (!editor) return undefined;
    buttonEditors.set(editor, (attrs) => setDialog({ kind: 'button', initial: attrs }));
    return () => buttonEditors.delete(editor);
  }, [editor]);

  useImperativeHandle(ref, () => ({
    insertText: (text) => editor?.chain().focus().insertContent(text).run(),
    focus: () => editor?.commands.focus(),
  }), [editor]);

  const state = useEditorState({
    editor,
    selector: ({ editor: ed }) => ed && {
      bold: ed.isActive('bold'),
      italic: ed.isActive('italic'),
      link: ed.isActive('link'),
      h2: ed.isActive('heading', { level: 2 }),
      h3: ed.isActive('heading', { level: 3 }),
      ul: ed.isActive('bulletList'),
      ol: ed.isActive('orderedList'),
      quote: ed.isActive('blockquote'),
      button: ed.isActive('emailButton'),
      canUndo: ed.can().undo(),
      canRedo: ed.can().redo(),
      empty: ed.isEmpty,
    },
  });

  if (!editor) return null;
  const chain = () => editor.chain().focus();

  const openLink = () => {
    const { from, to, empty } = editor.state.selection;
    const href = editor.getAttributes('link').href || '';
    if (href) chain().extendMarkRange('link').run();
    setDialog({ kind: 'link', initial: { href, text: '', askText: empty && !href }, from, to });
  };

  const applyLink = ({ href, text }) => {
    if (dialog.initial.askText) {
      const label = text.trim() || href;
      chain().insertContent({ type: 'text', text: label, marks: [{ type: 'link', attrs: { href } }] }).unsetMark('link').run();
    } else {
      chain().extendMarkRange('link').setLink({ href }).run();
    }
    setDialog(null);
  };

  const openButton = () => {
    const sel = editor.state.selection;
    if (sel.node?.type.name === 'emailButton') {
      setDialog({ kind: 'button', initial: { ...sel.node.attrs, pos: sel.from } });
    } else {
      const text = editor.state.doc.textBetween(sel.from, sel.to, ' ').trim();
      setDialog({ kind: 'button', initial: { label: text.slice(0, 60), href: '', variant: 'primary', pos: null } });
    }
  };

  const applyButton = (attrs) => {
    const { pos } = dialog.initial;
    if (pos != null) {
      editor.chain().focus().command(({ tr }) => {
        tr.setNodeMarkup(pos, undefined, attrs);
        return true;
      }).run();
    } else {
      chain().insertContent({ type: 'emailButton', attrs }).run();
    }
    setDialog(null);
  };

  const s = state || {};

  return (
    <div className="rte rounded-xl border border-slate-200 bg-white focus-within:border-gdg-blue focus-within:ring-2 focus-within:ring-gdg-blue/15">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-100 px-1.5 py-1" role="toolbar" aria-label="Formatting">
        <ToolButton label="Heading" title="Heading" active={s.h2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          <span className="font-bold">H2</span>
        </ToolButton>
        <ToolButton label="Small heading" title="Small heading" active={s.h3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
          <span className="text-xs font-bold">H3</span>
        </ToolButton>
        <Sep />
        <ToolButton label="Bold" title="Bold (Ctrl+B)" active={s.bold} onClick={() => chain().toggleBold().run()}>
          <span className="font-black">B</span>
        </ToolButton>
        <ToolButton label="Italic" title="Italic (Ctrl+I)" active={s.italic} onClick={() => chain().toggleItalic().run()}>
          <span className="font-serif italic">I</span>
        </ToolButton>
        <ToolButton label="Link" title="Link" active={s.link} onClick={openLink}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" />
          </svg>
        </ToolButton>
        <Sep />
        <ToolButton label="Bullet list" title="Bullet list" active={s.ul} onClick={() => chain().toggleBulletList().run()}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4" cy="6" r="1" fill="currentColor" /><circle cx="4" cy="12" r="1" fill="currentColor" /><circle cx="4" cy="18" r="1" fill="currentColor" />
          </svg>
        </ToolButton>
        <ToolButton label="Numbered list" title="Numbered list" active={s.ol} onClick={() => chain().toggleOrderedList().run()}>
          <span className="text-xs font-bold">1.</span>
        </ToolButton>
        <ToolButton label="Callout" title="Callout box" active={s.quote} onClick={() => chain().toggleBlockquote().run()}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16" />
          </svg>
        </ToolButton>
        <ToolButton label="Divider" title="Divider" onClick={() => chain().setHorizontalRule().run()}>
          <span className="text-base leading-none">―</span>
        </ToolButton>
        <Sep />
        <ToolButton label="Button" title="Insert a button" active={s.button} onClick={openButton}>
          <span className="rounded-full bg-current/10 px-1.5 text-[0.7rem] font-bold ring-1 ring-current">Button</span>
        </ToolButton>
        <span className="ml-auto flex">
          <ToolButton label="Undo" title="Undo (Ctrl+Z)" disabled={!s.canUndo} onClick={() => chain().undo().run()}>↶</ToolButton>
          <ToolButton label="Redo" title="Redo (Ctrl+Shift+Z)" disabled={!s.canRedo} onClick={() => chain().redo().run()}>↷</ToolButton>
        </span>
      </div>
      <div className="relative">
        {s.empty && placeholder && (
          <p className="pointer-events-none absolute left-3 top-2.5 line-clamp-3 pr-3 text-sm text-slate-400" aria-hidden="true">{placeholder}</p>
        )}
        <EditorContent editor={editor} />
      </div>

      {dialog?.kind === 'link' && (
        <LinkDialog
          initial={dialog.initial}
          variables={variables}
          onClose={() => { setDialog(null); editor.commands.focus(); }}
          onApply={applyLink}
          onRemove={() => { chain().extendMarkRange('link').unsetLink().run(); setDialog(null); }}
        />
      )}
      {dialog?.kind === 'button' && (
        <ButtonDialog
          initial={dialog.initial}
          variables={variables}
          onClose={() => { setDialog(null); editor.commands.focus(); }}
          onApply={applyButton}
        />
      )}
    </div>
  );
});

export default RichTextEditor;
