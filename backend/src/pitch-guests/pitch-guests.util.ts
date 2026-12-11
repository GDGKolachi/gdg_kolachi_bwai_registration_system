export interface ParsedGuest {
  team: string | null;
  name: string;
  cnic: string | null;
}

export const MAX_PITCH_GUESTS = 500;

/** Digits only, so "42101-1234567-1", "42101 1234567 1" and "4210112345671" match. */
export function cnicDigits(value: string | null | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * Reads rows pasted from the sheet: tab-separated (copied from Google
 * Sheets) or comma-separated, columns Name, CNIC, Team. A header row and blank
 * rows are skipped. The same person listed under two teams (same CNIC, or the
 * same name when there is no CNIC) becomes one guest with both teams.
 */
export function parseGuestList(text: string): ParsedGuest[] {
  const out: ParsedGuest[] = [];
  const byKey = new Map<string, ParsedGuest>();
  for (const line of text.split(/\r?\n/)) {
    const cells = (
      line.includes('\t') ? line.split('\t') : line.split(',')
    ).map(clean);
    const [name, cnic, team] = cells;
    if (!name) continue;
    if (/^name$/i.test(name) && (!cnic || /^cnic$/i.test(cnic))) continue;
    const digits = cnicDigits(cnic);
    const key = digits ? `c:${digits}` : `n:${name.toLowerCase()}`;
    const existing = byKey.get(key);
    if (existing) {
      if (team && !(existing.team ?? '').split(' / ').includes(team)) {
        existing.team = existing.team ? `${existing.team} / ${team}` : team;
      }
      continue;
    }
    const guest: ParsedGuest = {
      name: name.slice(0, 200),
      cnic: cnic ? cnic.slice(0, 32) : null,
      team: team ? team.slice(0, 200) : null,
    };
    byKey.set(key, guest);
    out.push(guest);
  }
  return out;
}
