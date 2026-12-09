import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useEventTheme } from '../../../shared/hooks/useEventTheme';

// "I'm attending" card maker for DevFest 2026. Everything happens in the
// browser: the photo is drawn onto a canvas over the card template and is
// never uploaded. Positions match the Figma frame
// "S3 · I'm attending · with your photo" (1080 x 1080).
const SIZE = 1080;
// Bump `v` whenever the image file changes, so browsers and the CDN fetch the new one.
const TEMPLATE = '/email/devfest-2026/im-attending-card.jpg?v=2';
const PHOTO = { cx: 264, cy: 562, r: 160 };
const TEXT = { x: 472, top: 508, width: 500 };
const HEADING_FONT = "'Pixelify Sans', 'Courier New', monospace";
const BODY_FONT = "'Google Sans Flex', 'Google Sans', Roboto, Arial, sans-serif";
const CAPTION =
  "I'm attending DevFest Karachi 2026 by GDG Kolachi on Saturday, 12 December at NASTP, Karachi. See you there! #DevFest #DevFest2026 #GDGKolachi";

function wrapLines(ctx, text, maxWidth, maxLines) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  kept[maxLines - 1] = `${last}…`;
  return kept;
}

function drawCard(canvas, { template, photo, zoom, name, role }) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, SIZE, SIZE);
  if (template) ctx.drawImage(template, 0, 0, SIZE, SIZE);
  else {
    ctx.fillStyle = '#010409';
    ctx.fillRect(0, 0, SIZE, SIZE);
  }

  // Photo, cropped to the circle and centred ("cover" fit, then zoom).
  ctx.save();
  ctx.beginPath();
  ctx.arc(PHOTO.cx, PHOTO.cy, PHOTO.r, 0, Math.PI * 2);
  ctx.clip();
  if (photo) {
    const scale = (Math.max((PHOTO.r * 2) / photo.width, (PHOTO.r * 2) / photo.height)) * zoom;
    const w = photo.width * scale;
    const h = photo.height * scale;
    ctx.drawImage(photo, PHOTO.cx - w / 2, PHOTO.cy - h / 2, w, h);
  } else {
    ctx.fillStyle = '#1f2328';
    ctx.fillRect(PHOTO.cx - PHOTO.r, PHOTO.cy - PHOTO.r, PHOTO.r * 2, PHOTO.r * 2);
    ctx.fillStyle = '#9aa0a6';
    ctx.font = `700 30px ${BODY_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('YOUR', PHOTO.cx, PHOTO.cy - 18);
    ctx.fillText('PHOTO', PHOTO.cx, PHOTO.cy + 18);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(PHOTO.cx, PHOTO.cy, PHOTO.r + 3, 0, Math.PI * 2);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#fdb402';
  ctx.stroke();

  // Name: shrink until it fits on two lines.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  const shownName = name.trim() || 'Your Name';
  let size = 64;
  let lines = [];
  for (; size >= 36; size -= 4) {
    ctx.font = `700 ${size}px ${HEADING_FONT}`;
    lines = wrapLines(ctx, shownName, TEXT.width, 2);
    if (lines.length <= 2 && lines.every((l) => ctx.measureText(l).width <= TEXT.width)) break;
  }
  let y = TEXT.top;
  for (const line of lines) {
    ctx.fillText(line, TEXT.x, y);
    y += size * 1.15;
  }

  ctx.fillStyle = '#d7dadd';
  ctx.font = `400 30px ${BODY_FONT}`;
  y += 10;
  for (const line of wrapLines(ctx, role.trim() || 'Your role, Company', TEXT.width, 2)) {
    ctx.fillText(line, TEXT.x, y);
    y += 40;
  }
}

export default function ShareCard() {
  useEventTheme('devfest-2026');
  const canvasRef = useRef(null);
  const [template, setTemplate] = useState(null);
  const [photo, setPhoto] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [fontsReady, setFontsReady] = useState(false);

  useEffect(() => {
    const img = new Image();
    img.onload = () => setTemplate(img);
    img.src = TEMPLATE;
    const fonts = document.fonts
      ? Promise.all([document.fonts.load(`700 64px ${HEADING_FONT}`), document.fonts.load(`400 30px ${BODY_FONT}`)])
      : Promise.resolve();
    fonts.catch(() => {}).then(() => setFontsReady(true));
  }, []);

  useEffect(() => {
    if (canvasRef.current) drawCard(canvasRef.current, { template, photo, zoom, name, role });
  }, [template, photo, zoom, name, role, fontsReady]);

  const onPhoto = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file.');
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setPhoto(img);
      setZoom(1);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast.error('That image could not be opened. Try a JPG or PNG.');
    };
    img.src = url;
  }, []);

  const download = () => {
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'im-attending-devfest-karachi-2026.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(CAPTION);
      toast.success('Caption copied');
    } catch {
      toast.error('Could not copy. Select the text and copy it manually.');
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="ui-card">
        <div className="p-6 sm:p-8">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">I&apos;m attending DevFest Karachi 2026</h1>
          <p className="mt-2 text-sm text-slate-600">
            Make your card, download it and post it on LinkedIn. Your photo stays on your device: nothing is uploaded.
          </p>
          <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm text-slate-700">
            <li>Add your photo, name and role. The preview updates as you type.</li>
            <li>Download your card.</li>
            <li>Post it on LinkedIn with the caption below, or in your own words.</li>
            <li>Tag Google Developer Group Kolachi and add #DevFest2026 so we can reshare it.</li>
          </ol>

          <div className="mt-6 grid gap-8 md:grid-cols-2">
            <div>
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="sc-photo">Your photo</label>
                <input id="sc-photo" type="file" accept="image/*" onChange={onPhoto} className="ui-input file:mr-3 file:border-0 file:bg-transparent file:font-semibold file:text-inherit" />
                <div className="mt-1.5 text-xs text-slate-500">A square, front-facing photo works best.</div>
              </div>
              {photo && (
                <div className="mb-5">
                  <label className="ui-label-sentence" htmlFor="sc-zoom">Zoom</label>
                  <input id="sc-zoom" type="range" min="1" max="2.5" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-gdg-blue" />
                </div>
              )}
              <div className="mb-5">
                <label className="ui-label-sentence" htmlFor="sc-name">Name</label>
                <input id="sc-name" type="text" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className="ui-input" autoComplete="name" />
              </div>
              <div className="mb-6">
                <label className="ui-label-sentence" htmlFor="sc-role">Role and company</label>
                <input id="sc-role" type="text" maxLength={80} value={role} onChange={(e) => setRole(e.target.value)} placeholder="Software Engineer, Acme" className="ui-input" autoComplete="organization-title" />
              </div>
              <button type="button" className="ui-btn-primary w-full py-3" onClick={download}>Download my card</button>

              <div className="mt-8">
                <div className="ui-label-sentence">Suggested caption</div>
                <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{CAPTION}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="ui-btn-secondary !px-4 !py-2 text-sm" onClick={copyCaption}>Copy caption</button>
                  <a className="ui-btn-secondary !px-4 !py-2 text-sm no-underline" target="_blank" rel="noreferrer" href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(CAPTION)}`}>
                    Open a LinkedIn post
                  </a>
                </div>
                <div className="mt-2 text-xs text-slate-500">Attach the card you downloaded, and tag Google Developer Group Kolachi so we can reshare it.</div>
              </div>
            </div>

            <div>
              <canvas
                ref={canvasRef}
                width={SIZE}
                height={SIZE}
                role="img"
                aria-label={`Preview of your I'm attending card${name.trim() ? ` for ${name.trim()}` : ''}`}
                className="block h-auto w-full border border-slate-200"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
