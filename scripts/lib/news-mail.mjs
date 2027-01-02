// GGI-ის სიახლეების წერილი ერთ გამომწერს. აქედან აწყობილ ყოველ წერილს აქვს:
//   - List-Unsubscribe და List-Unsubscribe-Post: მეილის პროგრამის „Unsubscribe“ ერთი დაჭერით (supabase/functions/unsubscribe);
//   - გაუქმების ბმული ტექსტში და რატომ მოუვიდა ეს წერილი.
// მიმღებები მხოლოდ public.news_recipients(<თემა>)-იდან მოდის (მიგრაცია 030): იქ გაუქმებული აღარ არის.
// თვითონ დამგზავნი სკრიპტი ჯერ არ არსებობს: პირველ წერილს დავითის დასტური სჭირდება.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXT = {
  ka: { why: 'ეს წერილი მოგივიდა, რადგან ggi.ge-ზე GGI-ის სიახლეები გამოიწერე.', unsub: 'გამოწერის გაუქმება' },
  en: { why: 'You are getting this because you subscribed to GGI news on ggi.ge.', unsub: 'Unsubscribe' },
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const trim = (u) => String(u || '').replace(/\/+$/, '');

// recipient: { email, lang, token }; letter: { ka: { subject, text }, en: { subject, text } }. text: აბზაცები ცარიელი ხაზით.
// აბრუნებს Resend-ის POST /emails-ის მოთხოვნას. ენის ვერსიის ან გასაღების გარეშე წერილი არ აიწყობა.
export function newsMail(recipient, letter, { from, siteUrl, supabaseUrl }) {
  const lang = recipient?.lang === 'ka' ? 'ka' : 'en';
  const l = letter?.[lang];
  if (!UUID.test(recipient?.token || '')) throw new Error('no unsubscribe token');
  if (!l?.subject || !l?.text) throw new Error(`no ${lang} text`);
  if (!from || !siteUrl || !supabaseUrl) throw new Error('not configured');
  const page = `${trim(siteUrl)}${lang === 'ka' ? '' : '/en'}/unsubscribe/?t=${recipient.token}`;
  const oneClick = `${trim(supabaseUrl)}/functions/v1/unsubscribe?t=${recipient.token}&l=${lang}`;
  const T = TEXT[lang];
  const paras = l.text.trim().split(/\n{2,}/);
  return {
    from, to: [recipient.email], subject: l.subject,
    text: `${paras.join('\n\n')}\n\n${T.why}\n${T.unsub}: ${page}\n`,
    html: `<!doctype html><html lang="${lang}"><body style="margin:0;padding:24px;background:#0D0E12;color:#E7E9EE;font-family:Arial,sans-serif;font-size:16px;line-height:1.55"><div style="max-width:600px;margin:0 auto">
${paras.map((p) => `<p style="margin:0 0 16px">${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
<p style="margin:28px 0 0;color:#9AA0AC;font-size:13px">${esc(T.why)} <a href="${esc(page)}" style="color:#9AA0AC">${esc(T.unsub)}</a></p>
</div></body></html>`,
    headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
