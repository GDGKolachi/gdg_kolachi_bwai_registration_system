// Forms behind QR actions of type "form". Mirrors
// backend/src/qr-actions/qr-forms.ts (field types and limits): keep in sync.

export const FIELD_TYPES = [
  { value: 'short_text', label: 'Short answer', group: 'Text' },
  { value: 'paragraph', label: 'Paragraph', group: 'Text' },
  { value: 'email', label: 'Email', group: 'Text' },
  { value: 'url', label: 'Link (URL)', group: 'Text' },
  { value: 'phone', label: 'Phone number', group: 'Text' },
  { value: 'number', label: 'Number', group: 'Text' },
  { value: 'multiple_choice', label: 'Multiple choice', group: 'Choice' },
  { value: 'checkboxes', label: 'Checkboxes', group: 'Choice' },
  { value: 'dropdown', label: 'Dropdown', group: 'Choice' },
  { value: 'linear_scale', label: 'Linear scale', group: 'Scale' },
  { value: 'rating', label: 'Star rating', group: 'Scale' },
  { value: 'date', label: 'Date', group: 'Date and time' },
  { value: 'time', label: 'Time', group: 'Date and time' },
  { value: 'section', label: 'Section heading', group: 'Layout' },
];

export const CHOICE_TYPES = ['multiple_choice', 'checkboxes', 'dropdown'];

export const LIMITS = {
  fields: 60,
  options: 50,
  label: 300,
  description: 1000,
  option: 200,
  intro: 3000,
  shortText: 500,
  paragraph: 5000,
};

export const fieldTypeLabel = (type) => FIELD_TYPES.find((t) => t.value === type)?.label ?? type;

const newId = () => `q_${Math.random().toString(36).slice(2, 10)}`;

/** A new question of a type, with sensible defaults. */
export function newField(type = 'short_text') {
  const f = { id: newId(), type, label: '', description: '', required: false };
  if (CHOICE_TYPES.includes(type)) {
    f.options = ['Option 1'];
    if (type !== 'dropdown') f.allow_other = false;
  }
  if (type === 'linear_scale') Object.assign(f, { min: 1, max: 5, min_label: '', max_label: '' });
  if (type === 'rating') f.max = 5;
  return f;
}

/** Changing a question's type keeps its wording and whatever settings still apply. */
export function changeFieldType(field, type) {
  const base = newField(type);
  return {
    ...base,
    id: field.id,
    label: field.label,
    description: field.description,
    required: type === 'section' ? false : field.required,
    ...(CHOICE_TYPES.includes(type) && field.options?.length ? { options: field.options } : {}),
  };
}

export const duplicateField = (field) => ({ ...structuredClone(field), id: newId() });

export function emptyForm() {
  return {
    intro: '',
    confirmation: '',
    allow_edit: false,
    fields: [{ ...newField('short_text'), label: 'Your question', required: true }],
  };
}

/** Starting points for common forms; organizers edit from there. */
export const FORM_TEMPLATES = [
  {
    key: 'feedback',
    label: 'Event feedback',
    form: () => ({
      intro: 'Thanks for coming! Two minutes of feedback helps us make the next event better.',
      confirmation: 'Thank you for your feedback!',
      allow_edit: false,
      fields: [
        { ...newField('rating'), label: 'How would you rate the event overall?', required: true },
        { ...newField('linear_scale'), label: 'How likely are you to recommend our events to a friend?', min: 0, max: 10, min_label: 'Not likely', max_label: 'Very likely', required: true },
        { ...newField('checkboxes'), label: 'What did you enjoy most?', options: ['Talks', 'Workshops', 'Networking', 'Booths', 'Food'], allow_other: true },
        { ...newField('paragraph'), label: 'What should we improve?' },
      ],
    }),
  },
  {
    key: 'hackathon',
    label: 'Hackathon submission',
    form: () => ({
      intro: 'Submit your team’s project before the deadline. You can update it until the form closes.',
      confirmation: 'Your submission is in. Good luck!',
      allow_edit: true,
      fields: [
        { ...newField('short_text'), label: 'Project name', required: true },
        { ...newField('paragraph'), label: 'What does it do?', description: 'The problem, who it is for and how it works.', required: true },
        { ...newField('url'), label: 'Code repository', description: 'GitHub or similar, public until judging ends.', required: true },
        { ...newField('url'), label: 'Demo video or live link' },
        { ...newField('checkboxes'), label: 'Google technologies used', options: ['Gemini', 'Firebase', 'Google Cloud', 'Flutter', 'Android', 'Maps Platform'], allow_other: true },
        { ...newField('short_text'), label: 'Team members', description: 'Names of everyone on the team.' },
      ],
    }),
  },
  {
    key: 'vibe',
    label: 'Vibe-coding project',
    form: () => ({
      intro: 'Show us what you built today.',
      confirmation: 'Project submitted. Nice work!',
      allow_edit: true,
      fields: [
        { ...newField('short_text'), label: 'Project name', required: true },
        { ...newField('url'), label: 'Live link or repository', required: true },
        { ...newField('dropdown'), label: 'Main tool you used', options: ['Gemini in AI Studio', 'Firebase Studio', 'Gemini CLI', 'Jules', 'Other'], required: true },
        { ...newField('paragraph'), label: 'Describe it in a few lines' },
        { ...newField('linear_scale'), label: 'How much of the code did AI write?', min: 1, max: 5, min_label: 'A little', max_label: 'Almost all' },
      ],
    }),
  },
];

/** What a stored answer reads as, for tables, CSV and profiles. */
export function answerText(answer) {
  const v = answer?.value;
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.join(', ');
  if (answer.type === 'rating') return `${v} ★`;
  return String(v);
}

/** Client-side check mirroring the server, so mistakes show before sending. */
export function answerProblem(field, value) {
  const blank = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
  if (field.type === 'section') return null;
  if (blank) return field.required ? 'This question is required' : null;
  switch (field.type) {
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? null : 'Enter an email address';
    case 'url':
      try {
        const u = new URL(value);
        return u.protocol === 'https:' || u.protocol === 'http:' ? null : 'Start the link with https://';
      } catch {
        return 'Start the link with https://';
      }
    case 'phone':
      return /^\+?[0-9 ()-]{7,20}$/.test(value) ? null : 'Enter a phone number';
    case 'number': {
      const n = Number(value);
      if (!Number.isFinite(n)) return 'Enter a number';
      if (field.min != null && n < field.min) return `At least ${field.min}`;
      if (field.max != null && n > field.max) return `At most ${field.max}`;
      return null;
    }
    case 'checkboxes':
      if (field.min != null && value.length < field.min) return `Pick at least ${field.min}`;
      if (field.max != null && value.length > field.max) return `Pick at most ${field.max}`;
      return null;
    default:
      return null;
  }
}

/** Stored answers (list) back to the { id: value } shape the form edits. */
export const answersToValues = (answers = []) => Object.fromEntries(answers.map((a) => [a.id, a.value]));
