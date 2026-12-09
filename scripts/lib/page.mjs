// გვერდის გადმოწერა შემმოწმებელი სკრიპტებისთვის. აბრუნებს { html } ან { error }.
export async function get(url) {
  try {
    const headers = { 'user-agent': 'Mozilla/5.0 (compatible; ggi-studio-check)', accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5', 'accept-language': 'en,ka;q=0.8' };
    // Steam-ის ასაკის კარიბჭე: მის გარეშე გვერდის ნაცვლად დაბადების თარიღის ფორმა მოდის.
    if (/(^|\.)steampowered\.com$/.test(new URL(url).hostname)) headers.cookie = 'birthtime=0; wants_mature_content=1; lastagecheckage=1-0-1990';
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return { html: (await res.text()).slice(0, 5_000_000) };
  } catch (err) { return { error: err.name === 'TimeoutError' ? 'დრო ამოიწურა' : (err.cause?.code ?? err.message) }; }
}
