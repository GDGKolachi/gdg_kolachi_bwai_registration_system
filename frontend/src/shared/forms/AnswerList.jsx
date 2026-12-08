import { answerText } from './form-schema';

/**
 * A stored response read back: each question with the answer given, in the
 * wording the question had when it was answered.
 */
export default function AnswerList({ answers = [], compact = false }) {
  return (
    <dl className={compact ? 'space-y-1.5' : 'space-y-3'}>
      {answers.map((a) => {
        const text = answerText(a);
        const isLink = a.type === 'url' && text;
        return (
          <div key={a.id}>
            <dt className="text-xs font-semibold text-slate-500">{a.label}</dt>
            <dd className={`whitespace-pre-line break-words text-sm ${text ? 'text-slate-900' : 'italic text-slate-400'}`}>
              {isLink ? (
                <a href={text} target="_blank" rel="noopener noreferrer" className="text-gdg-blue hover:underline">{text}</a>
              ) : (
                text || 'No answer'
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
