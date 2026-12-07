// Starting point for an event's hiring assessment: the Product Engineering
// Assessment questions. Admins load it into the event form and edit freely;
// nothing here is read at runtime by the public form.
export const EMPTY_ASSESSMENT = {
  enabled: false,
  title: '',
  intro: '',
  partner_name: '',
  consent_text: '',
  questions: [],
};

export const PRODUCT_ENGINEERING_QUESTIONS = [
  {
    id: 'decision',
    type: 'choice',
    label: 'The last thing you built: was there a product decision someone got wrong?',
    options: [
      { label: 'Yes. I pushed back.', points: 1 },
      { label: 'Yes. I noticed but stayed quiet', points: 0 },
      { label: 'No. I did not notice anything like that', points: 0 },
      { label: "No. I don't usually think about the product decisions", points: 0 },
      { label: 'Nothing like that came up', points: 0 },
    ],
  },
  {
    id: 'idea',
    type: 'choice',
    label: 'The last feature you shipped: whose idea was it?',
    options: [
      { label: 'Someone handed me a spec.', points: 0 },
      { label: 'PM/founder decided, I shaped the details.', points: 0 },
      { label: 'I proposed it after spotting a problem.', points: 1 },
      { label: 'I decided and built it end to end.', points: 1 },
    ],
  },
  { id: 'problem', type: 'text', label: 'What problem was it solving?' },
  {
    id: 'worked',
    type: 'choice',
    label: 'After it shipped, how did you know it worked?',
    options: [
      { label: 'I checked the numbers myself.', points: 1 },
      { label: 'Someone told me.', points: 0 },
      { label: 'I talked to users.', points: 1 },
      { label: 'I never found out.', points: 0 },
    ],
  },
  {
    id: 'unused',
    type: 'choice',
    label: 'Something you built barely got used. What happened?',
    options: [
      { label: 'That has never happened.', points: 0 },
      { label: 'I found out why and fixed or killed it.', points: 1 },
      { label: 'It is still there.', points: 0 },
      { label: 'I had moved on.', points: 0 },
    ],
  },
  { id: 'why_unused', type: 'text', label: 'Why did people not use it?' },
  {
    id: 'scope',
    type: 'choice',
    label: 'When did you last cut scope?',
    options: [
      { label: 'Recently, to ship faster.', points: 1 },
      { label: 'I was told to.', points: 0 },
      { label: 'I fought to keep it and it shipped late.', points: 0 },
      { label: 'I rarely need to.', points: 0 },
    ],
  },
];

/** "label | points" per line, the format the options box in the admin form uses. */
export function optionsToText(options) {
  return (options || []).map((o) => `${o.label} | ${o.points ?? 0}`).join('\n');
}

export function textToOptions(text) {
  return String(text || '')
    .split('\n')
    .map((line) => {
      const cut = line.lastIndexOf('|');
      const label = (cut === -1 ? line : line.slice(0, cut)).trim();
      const points = cut === -1 ? 0 : Number(line.slice(cut + 1).trim());
      return { label, points: Number.isFinite(points) ? points : 0 };
    })
    .filter((o) => o.label);
}

// Title-sponsor questions for DevFest 2026, loadable into an event's
// "Extra questions" block. Single choice, shown to every registrant.
export const CROSS_BORDER_PAYMENT_QUESTIONS = [
  {
    id: 'cross_border_payments',
    label: 'Do you currently receive cross-border payments?',
    options: ['Yes', 'No, but I expect to in the future', 'No'],
  },
  {
    id: 'cross_border_channel',
    label: 'How do you mainly receive these cross-border payments?',
    options: [
      'Directly from international clients or businesses',
      'Marketplaces such as Amazon, Etsy, or eBay',
      'Google platforms such as AdSense, AdMob, or Google Play',
      'Creator platforms such as Meta or TikTok',
      'Freelance platforms such as Upwork, Fiverr, or Freelancer.com',
      "I don't receive cross-border payments",
    ],
  },
];
