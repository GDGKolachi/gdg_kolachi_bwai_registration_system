import { BadRequestException } from '@nestjs/common';

/**
 * Forms behind a QR action of type `form` (feedback, hackathon or project
 * submissions, ...). The definition lives on the action (`qr_actions.form`)
 * and is versioned with it; each response stores the questions it answered,
 * so it stays readable after the form is edited. Mirrored in the frontend
 * `features/admin/qr-actions/qr-forms.js` (keep in sync).
 */

export const FORM_FIELD_TYPES = [
  'short_text',
  'paragraph',
  'email',
  'url',
  'phone',
  'number',
  'date',
  'time',
  'multiple_choice',
  'checkboxes',
  'dropdown',
  'linear_scale',
  'rating',
  /** A heading with optional text between questions; never answered. */
  'section',
] as const;
export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

const CHOICE_TYPES: FormFieldType[] = [
  'multiple_choice',
  'checkboxes',
  'dropdown',
];

export interface FormField {
  id: string;
  type: FormFieldType;
  label: string;
  description: string | null;
  required: boolean;
  /** Choice questions. */
  options?: string[];
  /** Multiple choice and checkboxes: an "Other" box with free text. */
  allow_other?: boolean;
  /** Number: bounds. Linear scale: from (0 or 1) and to (2..10). Checkboxes: how many may be ticked. */
  min?: number | null;
  max?: number | null;
  /** Linear scale end labels. */
  min_label?: string | null;
  max_label?: string | null;
}

export interface FormDefinition {
  /** Shown above the questions. */
  intro: string | null;
  /** Shown after a submission. */
  confirmation: string | null;
  /** Attendees may change their answers while the action is open. */
  allow_edit: boolean;
  fields: FormField[];
}

/** One answered question, as stored with a response. */
export interface StoredAnswer {
  id: string;
  label: string;
  type: FormFieldType;
  value: string | number | string[] | null;
}

export const FORM_LIMITS = {
  fields: 60,
  options: 50,
  label: 300,
  description: 1000,
  option: 200,
  intro: 3000,
  shortText: 500,
  paragraph: 5000,
} as const;

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function bad(message: string): never {
  throw new BadRequestException(message);
}

function text(
  value: unknown,
  max: number,
  field: string,
  required = false,
): string | null {
  if (value === undefined || value === null) {
    if (required) bad(`${field} is required`);
    return null;
  }
  if (typeof value !== 'string') bad(`${field} must be text`);
  const out = value.trim();
  if (!out) {
    if (required) bad(`${field} is required`);
    return null;
  }
  if (out.length > max) bad(`${field} is longer than ${max} characters`);
  return out;
}

function int(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isInteger(n)) bad(`${field} must be a whole number`);
  return n;
}

/**
 * Validates a form from the admin builder and fills defaults. Throws with a
 * plain message naming the question that is wrong.
 */
export function normalizeForm(input: unknown): FormDefinition {
  if (!input || typeof input !== 'object') bad('The form is missing');
  const raw = input as Record<string, unknown>;
  const list = raw.fields;
  if (!Array.isArray(list)) bad('The form needs a list of questions');
  if (list.length > FORM_LIMITS.fields) {
    bad(`A form can have at most ${FORM_LIMITS.fields} items`);
  }

  const seen = new Set<string>();
  const fields: FormField[] = list.map((f: unknown, i: number) => {
    const at = `Question ${i + 1}`;
    if (!f || typeof f !== 'object') bad(`${at} is not valid`);
    const r = f as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : '';
    if (!ID_RE.test(id)) bad(`${at} needs an id`);
    if (seen.has(id)) bad(`${at} repeats the id of another question`);
    seen.add(id);
    const type = r.type as FormFieldType;
    if (!FORM_FIELD_TYPES.includes(type)) bad(`${at} has an unknown type`);

    const field: FormField = {
      id,
      type,
      label: text(r.label, FORM_LIMITS.label, `${at}: the question`, true)!,
      description: text(
        r.description,
        FORM_LIMITS.description,
        `${at}: the description`,
      ),
      required: type === 'section' ? false : r.required === true,
    };
    const name = `“${field.label}”`;

    if (CHOICE_TYPES.includes(type)) {
      if (!Array.isArray(r.options)) bad(`${name} needs options`);
      const options = [
        ...new Set(
          r.options
            .map((o, j) =>
              text(o, FORM_LIMITS.option, `${name}: option ${j + 1}`),
            )
            .filter((o): o is string => !!o),
        ),
      ];
      if (options.length === 0) bad(`${name} needs at least one option`);
      if (options.length > FORM_LIMITS.options) {
        bad(`${name} can have at most ${FORM_LIMITS.options} options`);
      }
      field.options = options;
      if (type !== 'dropdown') field.allow_other = r.allow_other === true;
    }

    if (type === 'checkboxes') {
      const min = int(r.min, `${name}: the minimum`);
      const max = int(r.max, `${name}: the maximum`);
      if (min !== null && min < 0)
        bad(`${name}: the minimum cannot be negative`);
      if (max !== null && max < 1)
        bad(`${name}: the maximum must be at least 1`);
      if (min !== null && max !== null && min > max) {
        bad(`${name}: the minimum is more than the maximum`);
      }
      field.min = min;
      field.max = max;
    }

    if (type === 'number') {
      const min = int(r.min, `${name}: the minimum`);
      const max = int(r.max, `${name}: the maximum`);
      if (min !== null && max !== null && min > max) {
        bad(`${name}: the minimum is more than the maximum`);
      }
      field.min = min;
      field.max = max;
    }

    if (type === 'linear_scale') {
      const min = int(r.min, `${name}: the scale start`) ?? 1;
      const max = int(r.max, `${name}: the scale end`) ?? 5;
      if (min !== 0 && min !== 1) bad(`${name}: the scale starts at 0 or 1`);
      if (max < 2 || max > 10) bad(`${name}: the scale ends between 2 and 10`);
      field.min = min;
      field.max = max;
      field.min_label = text(r.min_label, 60, `${name}: the start label`);
      field.max_label = text(r.max_label, 60, `${name}: the end label`);
    }

    if (type === 'rating') {
      const max = int(r.max, `${name}: the number of stars`) ?? 5;
      if (max < 3 || max > 10) bad(`${name}: use 3 to 10 stars`);
      field.max = max;
    }
    return field;
  });

  if (!fields.some((f) => f.type !== 'section')) {
    bad('Add at least one question to the form');
  }

  return {
    intro: text(raw.intro, FORM_LIMITS.intro, 'The introduction'),
    confirmation: text(
      raw.confirmation,
      FORM_LIMITS.description,
      'The confirmation message',
    ),
    allow_edit: raw.allow_edit === true,
    fields,
  };
}

const isBlank = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === 'string' && v.trim() === '') ||
  (Array.isArray(v) && v.length === 0);

/**
 * Checks answers (by question id) against the form and returns them in form
 * order with each question's wording, ready to store. "Other" answers are kept
 * as typed. Throws with a message naming the question to fix.
 */
export function checkAnswers(
  form: FormDefinition,
  answers: unknown,
): StoredAnswer[] {
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
    bad('Answers are missing');
  }
  const given = answers as Record<string, unknown>;
  const out: StoredAnswer[] = [];

  for (const f of form.fields) {
    if (f.type === 'section') continue;
    const name = `“${f.label}”`;
    const v = given[f.id];
    if (isBlank(v)) {
      if (f.required) bad(`Please answer ${name}`);
      out.push({ id: f.id, label: f.label, type: f.type, value: null });
      continue;
    }

    let value: StoredAnswer['value'];
    switch (f.type) {
      case 'short_text':
        value = text(v, FORM_LIMITS.shortText, name);
        break;
      case 'paragraph':
        value = text(v, FORM_LIMITS.paragraph, name);
        break;
      case 'email':
        value = text(v, 320, name);
        if (!EMAIL_RE.test(value!)) bad(`${name} needs an email address`);
        break;
      case 'url': {
        value = text(v, 2000, name);
        let ok = false;
        try {
          const u = new URL(value!);
          ok = u.protocol === 'https:' || u.protocol === 'http:';
        } catch {
          ok = false;
        }
        if (!ok) bad(`${name} needs a link starting with https://`);
        break;
      }
      case 'phone':
        value = text(v, 30, name);
        if (!PHONE_RE.test(value!)) bad(`${name} needs a phone number`);
        break;
      case 'number': {
        const n = typeof v === 'number' ? v : Number(String(v).trim());
        if (!Number.isFinite(n)) bad(`${name} needs a number`);
        if (f.min != null && n < f.min)
          bad(`${name} must be at least ${f.min}`);
        if (f.max != null && n > f.max) bad(`${name} must be at most ${f.max}`);
        value = n;
        break;
      }
      case 'date':
        value = text(v, 10, name);
        if (!DATE_RE.test(value!) || Number.isNaN(Date.parse(value!))) {
          bad(`${name} needs a date`);
        }
        break;
      case 'time':
        value = text(v, 5, name);
        if (!TIME_RE.test(value!)) bad(`${name} needs a time`);
        break;
      case 'multiple_choice':
      case 'dropdown': {
        value = text(v, FORM_LIMITS.option, name);
        if (!f.options!.includes(value!) && !(f.allow_other && value)) {
          bad(`Pick one of the options for ${name}`);
        }
        break;
      }
      case 'checkboxes': {
        if (!Array.isArray(v)) bad(`${name} needs a list of choices`);
        const picked = [
          ...new Set(
            v
              .map((x) => text(x, FORM_LIMITS.option, name))
              .filter((x): x is string => !!x),
          ),
        ];
        const others = picked.filter((x) => !f.options!.includes(x));
        if (others.length > (f.allow_other ? 1 : 0)) {
          bad(`Pick from the options for ${name}`);
        }
        if (f.min != null && picked.length < f.min) {
          bad(`Pick at least ${f.min} for ${name}`);
        }
        if (f.max != null && picked.length > f.max) {
          bad(`Pick at most ${f.max} for ${name}`);
        }
        // Options in the form's order, then the "Other" text.
        value = [...f.options!.filter((o) => picked.includes(o)), ...others];
        if (value.length === 0 && f.required) bad(`Please answer ${name}`);
        break;
      }
      case 'linear_scale':
      case 'rating': {
        const n = Number(v);
        const lo = f.type === 'rating' ? 1 : (f.min ?? 1);
        const hi = f.max ?? 5;
        if (!Number.isInteger(n) || n < lo || n > hi) {
          bad(`${name} needs a value from ${lo} to ${hi}`);
        }
        value = n;
        break;
      }
      default:
        value = null;
    }
    out.push({ id: f.id, label: f.label, type: f.type, value });
  }
  return out;
}
