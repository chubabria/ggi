import { describe, it, expect } from 'vitest';
import { QUESTIONS, fingerprint, reviewProblems } from '../../scripts/lib/review.mjs';

const c = { name: 'Kolkhi Games', fields: { origin: 'georgian' }, evidence: [] };
const ok = (kind = 'studios') => ({ sha: fingerprint(c), verdict: 'ok', answers: Object.fromEntries(Object.keys(QUESTIONS[kind]).map((k) => [k, { ok: true, why: 'ციტატა ამას პირდაპირ ამბობს' }])) });

describe('რევიუს ჭიშკარი', () => {
  it('სრული დადებითი რევიუ ატარებს', () => {
    expect(reviewProblems('studios', c, ok())).toEqual([]);
    expect(reviewProblems('jobs', c, ok('jobs'))).toEqual([]);
    expect(reviewProblems('watch', c, ok('watch'))).toEqual([]);
  });
  it('რევიუს გარეშე არ გადის', () => expect(reviewProblems('studios', c, null).join()).toMatch(/რევიუ ჯერ არ აქვს/));
  it('კანდიდატი, რომელიც რევიუს მერე შეიცვალა, არ გადის', () => {
    expect(reviewProblems('studios', { ...c, fields: { origin: 'georgian', city: 'თბილისი' } }, ok()).join()).toMatch(/რევიუს მერე შეიცვალა/);
  });
  it('ანაბეჭდი ფორმატირებაზე არ არის დამოკიდებული', () => {
    expect(fingerprint(JSON.parse(JSON.stringify(c, null, 4).replace(/\n/g, '\r\n')))).toBe(fingerprint(c));
  });
  it('უარყოფითი ვერდიქტი მიზეზით', () => {
    expect(reviewProblems('studios', c, { ...ok(), verdict: 'no', reason: 'აშშ-ის ჯორჯიაა' }).join()).toMatch(/არ დაადასტურა: აშშ-ის ჯორჯიაა/);
  });
  it('ყველა კითხვას სჭირდება დადებითი პასუხი დასაბუთებით', () => {
    const a = ok(); a.answers.located = { ok: false, why: 'მხოლოდ თამაშის მოქმედების ადგილია' };
    expect(reviewProblems('studios', c, a).join()).toMatch(/„located“ დადებითი პასუხი არ არის/);
    const b = ok(); b.answers.summary = { ok: true, why: '' };
    expect(reviewProblems('studios', c, b).join()).toMatch(/„summary“ დასაბუთება/);
    const d = ok(); delete d.answers.notDuplicate;
    expect(reviewProblems('studios', c, d).join()).toMatch(/„notDuplicate“/);
  });
});
