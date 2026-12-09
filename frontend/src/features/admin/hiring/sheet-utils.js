// Pure helpers for the candidates sheet: labels, filtering, sorting and the
// spreadsheet download.

export const DECISIONS = [
  { value: 'none', label: 'To review', className: 'bg-white text-slate-700 ring-slate-300' },
  { value: 'shortlist', label: 'Shortlist', className: 'bg-emerald-50 text-emerald-900 ring-emerald-300' },
  { value: 'maybe', label: 'Maybe', className: 'bg-amber-50 text-amber-900 ring-amber-300' },
  { value: 'pass', label: 'Pass', className: 'bg-slate-100 text-slate-700 ring-slate-300' },
];

export const decisionOf = (value) => DECISIONS.find((d) => d.value === value) ?? DECISIONS[0];

/** A link the attendee typed, made safe to open: anything without http(s) gets https. */
export function profileUrl(value) {
  if (!value) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export function filterCandidates(candidates, { query = '', minScore = 0, decision = 'all', checkedInOnly = false }) {
  const needle = query.trim().toLowerCase();
  return candidates.filter((c) => {
    if (c.score < minScore) return false;
    if (decision !== 'all' && c.decision !== decision) return false;
    if (checkedInOnly && !c.checked_in) return false;
    if (!needle) return true;
    const haystack = [c.name, c.organization, c.note, ...c.answers.map((a) => a.text)];
    return haystack.some((text) => (text || '').toLowerCase().includes(needle));
  });
}

/** 'score' keeps the order the API sent (best first, then earliest); 'name' is A to Z. */
export function sortCandidates(candidates, sort) {
  if (sort !== 'name') return candidates;
  return [...candidates].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
}

export function countDecisions(candidates) {
  const counts = { none: 0, shortlist: 0, maybe: 0, pass: 0 };
  for (const c of candidates) counts[decisionOf(c.decision).value] += 1;
  return counts;
}

/**
 * One CSV cell. Answers are typed by attendees and the file is opened in a
 * spreadsheet, where a cell starting with = + - or @ runs as a formula; a
 * leading apostrophe makes the program treat it as text.
 */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// Tells Excel the file is UTF-8, so names and answers outside ASCII read correctly.
const BOM = '\uFEFF';

/** The rows on screen as a CSV that Excel opens directly (BOM, CRLF). */
export function candidatesCsv(sheet, candidates) {
  const questions = sheet.scoring.questions;
  const header = [
    '#', 'Name', 'Organization', 'My decision', 'Score', 'Out of', 'At event', 'LinkedIn', 'GitHub',
    ...questions.map((q, i) => `Q${i + 1}. ${q.label}`),
    'My note',
  ];
  const rows = candidates.map((c, i) => [
    i + 1, c.name, c.organization, decisionOf(c.decision).label, c.score, c.max_score,
    c.checked_in ? 'Yes' : 'No', profileUrl(c.linkedin), profileUrl(c.github),
    ...questions.map((q) => c.answers.find((a) => a.question_id === q.id)?.text ?? ''),
    c.note,
  ]);
  return `${BOM}${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function csvFileName(eventTitle) {
  const slug = (eventTitle || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `candidates-${slug || 'event'}.csv`;
}

export function downloadText(fileName, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
