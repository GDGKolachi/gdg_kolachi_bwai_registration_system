/* eslint-disable @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument -- sample data is untyped */
import { renderEmail } from './render';
import { EMAIL_DEFINITIONS, EMAIL_TYPES, SAMPLE_VARIANTS } from './email-types';
import { fillPlain, mergeCopy, unknownVariables } from './copy';
import { makeKit } from './kit';
import { renderRichCopy } from './rich-copy';
import { themeTokens } from './themes';
import { htmlToText, formatInstant } from './format';
import { normalizeEmailTheme, THEMES } from './themes';

const sample = (type: string, variant?: string) =>
  (EMAIL_DEFINITIONS as Record<string, { sample(v?: string): any }>)[
    type
  ].sample(variant);

describe('every email type, in every theme', () => {
  for (const theme of Object.keys(THEMES)) {
    for (const type of EMAIL_TYPES) {
      for (const variant of SAMPLE_VARIANTS[type] ?? [undefined]) {
        it(`${theme} / ${type}${variant ? ` / ${variant}` : ''} renders a complete email`, () => {
          const r = renderEmail(type, sample(type, variant), { theme });
          expect(r.theme).toBe(theme);
          expect(r.subject).toBeTruthy();
          expect(r.subject).not.toMatch(/\{\{|\n/);
          expect(r.html).toMatch(/^<!doctype html>/);
          expect(r.html).toContain('width="600"');
          expect(r.html).not.toMatch(/\{\{|undefined|NaN|\[object Object\]/);
          expect(r.text.length).toBeGreaterThan(50);
          expect(r.unknownVariables).toEqual([]);
        });
      }
    }
  }
});

describe('DevFest 2026 theme', () => {
  const r = renderEmail('shortlisted', sample('shortlisted', 'in_person'), {
    theme: 'devfest-2026',
  });

  it('uses the design tokens and hosted images with alt text and sizes', () => {
    expect(r.html).toContain('#010409');
    expect(r.html).toContain('#FDB402');
    expect(r.html).toContain("'Pixelify Sans'");
    expect(r.html).toMatch(
      /<img src="https:\/\/register\.gdgkolachi\.com\/email\/devfest-2026\/header\.png" alt="[^"]+" width="600" height="280"/,
    );
    expect(r.html).toContain(
      'lockup.png" alt="DevFest by Google Developer Group Kolachi" width="360"',
    );
    expect(r.html).toContain('#DevFest #DevFest2026 #GDGKolachi');
    expect(r.html).toContain('gdg.community.dev/gdg-kolachi');
  });

  it('has an Outlook (VML) button and keeps the QR ticket', () => {
    expect(r.html).toContain('v:roundrect');
    expect(r.html).toContain('CONFIRM MY SPOT');
    expect(r.html).toContain('cid:qrcode');
    expect(r.attachments.qr).toBeTruthy();
  });

  it('shows the join card instead of a QR for online events', () => {
    const online = renderEmail('shortlisted', sample('shortlisted', 'online'), {
      theme: 'devfest-2026',
    });
    expect(online.html).not.toContain('cid:qrcode');
    expect(online.attachments.qr).toBeUndefined();
    expect(online.html).toContain('/join/');
    expect(online.html).toContain('meet.google.com/abc-defg-hij');
  });

  it('serves images from EMAIL_ASSET_BASE_URL when set', () => {
    process.env.EMAIL_ASSET_BASE_URL = 'https://cdn.example.com/';
    try {
      expect(renderEmail('rejection', sample('rejection')).html).toContain(
        'https://cdn.example.com/email/devfest-2026/wordmark.png',
      );
    } finally {
      delete process.env.EMAIL_ASSET_BASE_URL;
    }
  });
});

describe('admin copy', () => {
  const kit = makeKit(themeTokens('devfest-2026'), 'blue');

  it('fills variables, escapes, keeps bold and line breaks', () => {
    const vars = { name: '<Eve>', event_title: 'DevFest' };
    const rich = (text: string) => renderRichCopy(text, vars, kit);
    expect(rich('Hi {{ name }},\n**{{event_title}}** soon\n\nBye')).toBe(
      kit.p('Hi &lt;Eve&gt;,<br /><strong>DevFest</strong> soon') +
        kit.p('Bye'),
    );
    expect(rich('<script>x</script>')).toBe(
      kit.p('&lt;script&gt;x&lt;/script&gt;'),
    );
    expect(fillPlain('Hi {{name}}\r\n{{nope}}!', vars)).toBe('Hi <Eve> !');
    expect(unknownVariables('{{name}} {{nope}} {{ venue }}', vars)).toEqual([
      'nope',
      'venue',
    ]);
  });

  it('falls back to the default for blank overrides', () => {
    const d = { subject: 'S', heading: 'H', intro: 'I', cta_label: 'C' };
    expect(
      mergeCopy(d, { subject: '  ', heading: 'New', cta_label: null }),
    ).toEqual({ ...d, heading: 'New' });
  });

  it('applies overrides to the rendered email', () => {
    const r = renderEmail('shortlisted', sample('shortlisted'), {
      overrides: {
        subject: 'Seat for {{first_name}} at {{event_title}}',
        cta_label: 'Yes, I will be there',
        intro: 'Hello **{{venue}}**',
      },
    });
    expect(r.subject).toBe('Seat for Ayesha at DevFest Karachi 2026');
    expect(r.html).toContain('YES, I WILL BE THERE');
    expect(r.html).toContain(
      'Hello <strong>Expo Centre Karachi, Hall 3</strong>',
    );
  });

  it('keeps a required CTA even when the label is cleared, and reports unknown variables', () => {
    const r = renderEmail('credits', sample('credits'), {
      overrides: { cta_label: '', heading: 'Hi {{team_name}}' },
    });
    expect(r.html).toContain('CLAIM YOUR CREDITS');
    expect(r.unknownVariables).toEqual(['team_name']);
  });

  it('shows the optional rejection button only when a label is set', () => {
    expect(renderEmail('rejection', sample('rejection')).html).not.toContain(
      'v:roundrect',
    );
    expect(
      renderEmail('rejection', sample('rejection'), {
        overrides: { cta_label: 'See upcoming events' },
      }).html,
    ).toContain('SEE UPCOMING EVENTS');
  });
});

describe('rich admin copy', () => {
  const kit = makeKit(themeTokens('devfest-2026'), 'blue');
  const vars = {
    name: '**<Eve>**',
    join_url: 'https://meet.example.com/a?b=1&c=2',
    bad_url: 'javascript:alert(1)',
  };
  const rich = (text: string) => renderRichCopy(text, vars, kit);

  it('renders headings, lists, callouts, dividers and inline formatting', () => {
    const html = rich(
      [
        '## Before you come',
        '### Small print',
        '- Bring your **CNIC**',
        '- A *charged* laptop',
        '',
        '1. First',
        '2. Second',
        '',
        '> Doors open at 9',
        '---',
        'See [the agenda](https://gdg.example.com/agenda) now.',
      ].join('\n'),
    );
    expect(html).toContain(kit.subheading('Before you come', 2));
    expect(html).toContain(kit.subheading('Small print', 3));
    expect(html).toContain(
      kit.list([
        'Bring your <strong>CNIC</strong>',
        'A <em>charged</em> laptop',
      ]),
    );
    expect(html).toContain(kit.olist(['First', 'Second']));
    expect(html).toContain(
      kit.panel({ tone: 'info', html: 'Doors open at 9' }),
    );
    expect(html).toContain(kit.divider());
    expect(html).toContain(
      kit.p(
        `See ${kit.inlineLink('the agenda', 'https://gdg.example.com/agenda')} now.`,
      ),
    );
  });

  it('renders buttons with variable URLs and drops unsafe ones', () => {
    expect(rich('[button: Join now]({{join_url}})')).toBe(
      kit.button('Join now', 'https://meet.example.com/a?b=1&c=2'),
    );
    expect(rich('[button-outline: Later](https://x.example.com)')).toBe(
      kit.button('Later', 'https://x.example.com', { variant: 'secondary' }),
    );
    expect(rich('[button: Nope]({{bad_url}})')).toBe(kit.p('Nope'));
    expect(rich('[click](javascript:alert(1))')).not.toContain('href');
    expect(rich('[mail](mailto:team@example.com)')).toContain(
      'href="mailto:team@example.com"',
    );
  });

  it('never interprets markup inside variable values, and honours escapes', () => {
    expect(rich('Hi {{name}}')).toBe(kit.p('Hi **&lt;Eve&gt;**'));
    expect(rich('\\## not a heading \\*not italic\\*')).toBe(
      kit.p('## not a heading *not italic*'),
    );
    expect(rich('1\\. not a list')).toBe(kit.p('1. not a list'));
  });

  it('keeps the plain text readable', () => {
    const r = renderEmail('rejection', sample('rejection'), {
      overrides: {
        intro:
          'Hello\n\n- one\n- two\n\n[button: Events](https://e.example.com)',
      },
    });
    expect(r.text).toContain('- one\n- two');
    expect(r.text).toContain('EVENTS (https://e.example.com)');
  });
});

describe('helpers', () => {
  it('turns HTML into readable text without the preheader', () => {
    const text = htmlToText(
      '<!--preheader--><div>hidden</div><!--/preheader--><p>Hi &amp; bye</p><a href="https://x.y/a?b=1&amp;c=2">Go</a>',
    );
    expect(text).toBe('Hi & bye\nGo (https://x.y/a?b=1&c=2)');
  });

  it('formats instants in event time', () => {
    expect(formatInstant(new Date('2026-11-20T13:00:00Z'))).toBe(
      'Fri, 20 Nov 2026, 6:00 PM PKT',
    );
  });

  it('validates the per-event theme', () => {
    expect(normalizeEmailTheme({ email_theme: '' }).email_theme).toBeNull();
    expect(
      normalizeEmailTheme({ email_theme: 'build-with-ai' }).email_theme,
    ).toBe('build-with-ai');
    expect(() => normalizeEmailTheme({ email_theme: 'neon' })).toThrow();
  });
});
