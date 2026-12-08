# ggi.ge

GGI (Georgian Game Industry) — ქართველი გეიმერებისა და გეიმდეველოპერების პლატფორმა.
გეგმა და პრინციპები: [PLAN.md](PLAN.md).

## როგორ არის აწყობილი

| ნაწილი | სად ცხოვრობს |
|---|---|
| გვერდები და დიზაინი | Astro, `src/` → GitHub Pages |
| თამაშების კატალოგი | `src/content/games/*.md` (ერთი ფაილი = ერთი თამაში) |
| სიახლეები | `src/content/news/*.md` (`draft: true` საიტზე არ ჩანს) |
| ფინანსური ჟურნალი | `src/data/ledger.json` |
| მიზნები | `src/data/goals.json` |
| რეკლამა | `src/data/ads.json` |
| ანგარიშები, რევიუები, ქულები | Supabase, სქემა: `supabase/schema.sql` |
| AI სიახლეები | `scripts/fetch-news.mjs`, წყაროები: `scripts/news-sources.json` |

## ლოკალურად

    npm install
    npm run dev

Supabase-ის გარეშეც მუშაობს: რეგისტრაცია და რევიუები უბრალოდ გამორთულია.

## გაშვებამდე გასაკეთებელი

1. **Supabase.** შექმენი პროექტი, SQL Editor-ში გაუშვი `supabase/schema.sql`.
   Authentication → URL Configuration-ში ჩაწერე საიტის მისამართი, ხოლო Redirect URLs-ში `<საიტი>/**`
   (სტუდიის გამოწერის დადასტურების ბმული სტუდიის გვერდზე ბრუნდება).
   `PUBLIC_SUPABASE_URL` და `PUBLIC_SUPABASE_ANON_KEY` ჩაწერე `.env`-ში (ლოკალურად) და
   GitHub-ის რეპოს Settings → Variables-ში (საიტისთვის).
2. **შესვლა Google/Discord-ით** (არასავალდებულო). ჩართე პროვაიდერი Supabase-ში და დაამატე
   `PUBLIC_AUTH_PROVIDERS=google,discord`. ელფოსტის ბმულით შესვლა თავისით მუშაობს.
3. **ადმინი.** Supabase → Table Editor → `profiles` → შენს სტრიქონზე `is_admin = true`.
4. **AI სიახლეები.** GitHub-ის რეპოს Secrets-ში დაამატე `ANTHROPIC_API_KEY`. გასაღების გარეშე
   სამუშაო უბრალოდ გამოტოვებს გაშვებას. მოდელის შესაცვლელად: Variables → `NEWS_MODEL`.
5. **Flitt.** გადახდის ბმული ჩაწერე `PUBLIC_DONATE_URL`-ში.
6. **კონტაქტი.** `PUBLIC_CONTACT_EMAIL` და `PUBLIC_FB_GROUP_URL`.
7. **სტუდიის სიახლეების მეილები.** გამოწერის ფორმა Supabase-თან ერთად ირთვება. მეილის გასაგზავნად
   (`.github/workflows/notify.yml`, დღეში ერთხელ) GitHub-ის რეპოში დაამატე: Secrets →
   `SUPABASE_SERVICE_ROLE_KEY` (საიდუმლოა, საიტის კოდში არასდროს ჩაწერო) და `RESEND_API_KEY` (resend.com);
   Variables → `SITE_URL` (მაგ. `https://ggi.ge`) და `MAIL_FROM` (მაგ. `GGI <news@ggi.ge>`; დომენი Resend-ში
   დადასტურებული უნდა იყოს). რომელიმეს გარეშე მეილი არ იგზავნება, სამუშაო მხოლოდ მდგომარეობას ინიშნავს.
   საცდელი მეილი: Secrets → `NOTIFY_TEST_TO` (შენი მისამართი), მერე Actions → Subscriber emails →
   Run workflow → მონიშნე test. ერთი ნიმუში მიდის მხოლოდ ამ მისამართზე.
   იგივე სამუშაო დღეში ერთხელ ბაზას მსუბუქ მოთხოვნას უგზავნის (`scripts/ping-db.mjs`), რომ Supabase-ის უფასო
   პროექტი უმოქმედობით არ გაჩერდეს. თუ ბაზა არ უპასუხებს, სამუშაო გაწითლდება და GitHub მოგწერს.
8. **მიზნები.** `src/data/goals.json`-ში ჩაწერე რეალური თანხები და წაშალე `"sample": true`.

## ტესტები

    npm test              # ყველაფერი: ლოგიკა, მონაცემები, ბაზის წესები, აწყობილი საიტი, ბრაუზერი
    npm run test:unit     # სწრაფი ნაწილი (ლოგიკა + მონაცემები + ბაზის წესები)
    npm run test:e2e      # ბრაუზერის ტესტები (პირველად: npx playwright install chromium)

| რა მოწმდება | სად |
|---|---|
| ქულები, დონეები, ფინანსების გამოთვლა, ფილტრები, RSS და ვაკანსიების წამკითხავი | `tests/unit/` |
| რეალური მონაცემები: ჟურნალი, მიზნები, რეკლამა, თამაშები, სტუდიები, სიახლეები, ვაკანსიები | `tests/data/` |
| ბაზის წესები (ვინ რას ხედავს და ცვლის): `supabase/schema.sql` ლოკალურ Postgres-ზე | `tests/db/` |
| აწყობილი საიტი: ბმულები, სურათები, სათაურები, დრაფტები, გასაღებები | `tests/dist/` |
| ბრაუზერი (კომპიუტერი + ტელეფონი): გვერდები, ფილტრები, რევიუ, შესვლა, პროფილი | `tests/e2e/` |

ტესტები ნამდვილ ბაზას, AI-ს და ინტერნეტს არ ეხება. GitHub-ზე ეშვება ყოველ ცვლილებაზე
(`.github/workflows/ci.yml`); `main`-ზე საიტი ქვეყნდება მხოლოდ მაშინ, თუ ყველა ტესტი გაიარა.

## ყოველდღიური საქმე

- **სტუდიის დამატება:** ფაილი `src/content/studios/`-ში (ნიმუში: `anti-gaming-studio.md`).
  `origin`: `georgian` ან `foreign` (უცხოური, საქართველოში გუნდით). `focus` არის თემების სია, რომლითაც იფილტრება.
- **ვაკანსიების წყარო:** `scripts/job-sources.json`

      { "studio": "studio-file-name", "type": "jsonld", "url": "https://studio.example/careers",
        "match": "Tbilisi|Georgia|თბილისი" }

  `type`: `jsonld` (გვერდს აქვს JobPosting მონაცემები), `greenhouse`, `lever`, ან `links` (+ `linkPattern`).
  `match` უცხოური სტუდიისთვის ტოვებს მხოლოდ ადგილობრივ ვაკანსიებს. შესამოწმებლად: `npm run jobs -- --dry`.
  დამატებამდე ნახე სტუდიის `robots.txt` და გამოყენების პირობები; სჯობს სტუდიას ჰკითხო.
- **თამაშის AI-ის ნიშანი:** თამაშის ფაილში `ai: "none"` ან `ai: "used"` (+ `aiNote: "სად"`). დეველოპერის განცხადებით.

- **სიახლის დამტკიცება:** გახსენი დრაფტი `src/content/news/`-ში, წაიკითხე, შეადარე წყაროს,
  შეცვალე `draft: true` → `draft: false`. არ მოგწონს? წაშალე ფაილი.
- **თამაშის დამატება:** დააკოპირე რომელიმე ფაილი `src/content/games/`-ში, სურათი ჩააგდე
  `public/img/games/`-ში.
- **ჟურნალის ჩანაწერი:** დაამატე ობიექტი `src/data/ledger.json`-ში. არსებულ ჩანაწერს ნუ შეცვლი
  და ნუ წაშლი: შეცდომა გაასწორე ახალი ჩანაწერით და `corrects` ველით.

      { "id": "2026-001", "date": "2026-12-20", "type": "income", "amount": 50, "currency": "GEL",
        "party": "ანონიმური", "purpose": "შემოწირულობა", "goal": "site-upkeep", "doc": "/docs/2026-001.pdf" }

  დოკუმენტი ჩააგდე `public/docs/`-ში. ატვირთვამდე დაფარე ანგარიშის და ბარათის ნომრები,
  პირადი ნომრები და სხვა ადამიანების გადარიცხვები.
- **რევიუს დამალვა:** Supabase → `reviews` → `status = hidden`.
- **ქულის ან ბეჯის მიცემა:** Supabase → `point_awards` ან `user_badges`.
  ბეჯების კოდები: `src/lib/levels.js`.
- **რეკლამა:** `src/data/ads.json`

      { "position": "top", "sponsor": "კომპანია", "title": "ტექსტი", "href": "https://...",
        "image": "/img/ads/x.jpg", "from": "2027-01-01", "until": "2027-01-31" }

  `position`: `top`, `side` ან `feed`.

## ლოგო

ვექტორული ფაილები `public/img/brand/`-შია: `ggi-mark.svg` (ნიშანი), `ggi-wordmark.svg` (GGi), `ggi-logo.svg` (ჰორიზონტალური ვერსია). იწარმოება `node scripts/build-logo.mjs`-ით; ფორმის შეცვლა იმავე ფაილში, კოორდინატებით.

## GGC-ის ბაზიდან გადმოტანა

სტუდიები და თამაშები ერთხელ გადმოვიდა myggc.ge-ის საჯარო ბაზიდან: `node scripts/import-ggc.mjs companies.json games.json`. არსებულ ფაილებს არ ცვლის. არ გადმოაქვს იურიდიული სახელი, საიდენტიფიკაციო ნომერი, ელფოსტა და საკონტაქტო პირი. თამაშის ყდა მაღაზიის მისამართიდან იტვირთება (ფაილი ჩვენთან არ ინახება).

## რევიუები და ფასები მაღაზიებიდან

`node scripts/fetch-stats.mjs` კითხულობს Steam-ის (რევიუების რაოდენობა, დადებითების წილი, ფასი, პლატფორმები) , App Store-ისა და Google Play-ს (შეფასება, შემფასებელთა რაოდენობა) საჯარო მონაცემებს და წერს `src/data/game-stats.json`-ს. GitHub-ზე ეშვება დღეში ერთხელ, ვაკანსიებთან ერთად. Google Play-ს API არ აქვს: სკრიპტი აპის საჯარო გვერდის სტრუქტურირებულ მონაცემს კითხულობს. itch.io-დან არაფერი მოდის.
