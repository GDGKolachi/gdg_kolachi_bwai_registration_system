import { cnicDigits, parseGuestList } from './pitch-guests.util';

describe('parseGuestList', () => {
  it('reads tab-separated rows, skipping the header and blank rows', () => {
    const rows = parseGuestList(
      'Name \tCNIC \tTeam Name\nAyesha\t42101-1111111-1\tAlpha\n\t\t\n Bilal \t\tBeta\n',
    );
    expect(rows).toEqual([
      { name: 'Ayesha', cnic: '42101-1111111-1', team: 'Alpha' },
      { name: 'Bilal', cnic: null, team: 'Beta' },
    ]);
  });

  it('reads comma-separated rows', () => {
    expect(parseGuestList('Ayesha,42101-1111111-1,Alpha')).toEqual([
      { name: 'Ayesha', cnic: '42101-1111111-1', team: 'Alpha' },
    ]);
  });

  it('merges the same CNIC listed under two teams', () => {
    const rows = parseGuestList(
      'Noman\t42101-5555555-5\tTenderIQ\nNoman\t4210155555555\tQuadgentics',
    );
    expect(rows).toEqual([
      {
        name: 'Noman',
        cnic: '42101-5555555-5',
        team: 'TenderIQ / Quadgentics',
      },
    ]);
  });

  it('keeps a person without a team', () => {
    expect(parseGuestList('Hamza\t81202-0000000-1\t')).toEqual([
      { name: 'Hamza', cnic: '81202-0000000-1', team: null },
    ]);
  });
});

describe('cnicDigits', () => {
  it('drops dashes and spaces', () => {
    expect(cnicDigits('42301 1448312 7')).toBe('4230114483127');
    expect(cnicDigits(null)).toBe('');
  });
});
