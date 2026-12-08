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
2. **შესვლა Google/Discord-ით** (არასავალდებულო). ელფოსტის ბმულით შესვლა თავისით მუშაობს. Google-ისთვის:
   Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web application), Authorized redirect URI:
   `<PUBLIC_SUPABASE_URL>/auth/v1/callback`. Client ID და Client Secret ჩაწერე Supabase-ში
   (Authentication → Sign In / Providers → Google) და GitHub-ის Variables-ში დაამატე `PUBLIC_AUTH_PROVIDERS=google`.
   **ქეფჩა** (Cloudflare Turnstile, იცავს მეილის გამგზავნ ფორმებს): Cloudflare → Turnstile → Add widget
   (დომენები: საიტის დომენი და `localhost`). ჯერ Site Key ჩაწერე GitHub-ის Variables-ში `PUBLIC_TURNSTILE_SITE_KEY`
   და დაელოდე საიტის ატვირთვას; მხოლოდ ამის შემდეგ ჩაწერე Secret Key Supabase-ში
   (Authentication → Attack Protection → Enable Captcha protection → Turnstile). უკუღმა თუ იზამ, შესვლა გაითიშება,
   სანამ საიტი განახლდება. Secret Key კოდში ან GitHub-ის Variables-ში არასდროს ჩაწერო.
3. **როლები.** SQL Editor-ში გაუშვი `supabase/migrations/`-ის ფაილები რიგით. პირველ სუპერ ადმინს ნიშნავ იქვე:
   `update public.profiles set role = 'super_admin' where username = '<შენი username>';`
   დანარჩენი (მოდერატორი, ადმინი) ინიშნება საიტიდან: `/admin/`. იქვეა რევიუების დამალვა, ქულები, ბეჯები და ჟურნალი.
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
- **ვიდეოს დამატება:** `src/data/videos.json`-ში დაამატე `{ "url": "<YouTube-ის ბმული>", "title": "…", "channel": "…",
  "date": "2026-12-01", "kind": "podcast" }` (`kind`: podcast, interview, review, devlog, trailer, talk; სურვილისამებრ `studio`, `game`, `guest`).
  პირველი ვიდეოს დამატებისას მენიუში თავისით ჩნდება „ვიდეოები“. ნაყურები ვიდეო წევრს ქულას აძლევს.
- **„მაქვს ეს თამაში“:** წევრის განაცხადს ამტკიცებ ან უარყოფ საიტზე `/admin/`-ში (მოდერატორი და ზემოთ).
- **რევიუს დამალვა:** საიტზე `/admin/` → რევიუები → მიზეზი → „დამალვა“ (მოდერატორი და ზემოთ).
- **ქულის ან ბეჯის მიცემა:** საიტზე `/admin/` → მომხმარებლები (ადმინი და ზემოთ). ყველაფერი ჟურნალში იწერება.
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

`node scripts/fetch-stats.mjs` კითხულობს Steam-ის (რევიუების რაოდენობა, დადებითების წილი, Steam-ზე მყიდველების რევიუები `bought`, ფასი და სრული ფასი `basePrice`, პლატფორმები), App Store-ისა და Google Play-ს (შეფასება, შემფასებელთა რაოდენობა) საჯარო მონაცემებს და წერს `src/data/game-stats.json`-ს. GitHub-ზე ეშვება დღეში ერთხელ, ვაკანსიებთან ერთად. Google Play-ს API არ აქვს: სკრიპტი აპის საჯარო გვერდის სტრუქტურირებულ მონაცემს კითხულობს. itch.io-დან არაფერი მოდის.

## გაყიდვების შეფასება

Steam-ის ფასიანი თამაშის გვერდზე ჩანს გაყიდული ასლებისა და შემოსავლის უხეში დიაპაზონი. ლოგიკა და ყველა დაშვება `src/lib/revenue.js`-შია (`MODEL`): რევიუები × 20–50, სრული ფასის 50–80%, მერე გადასახადები და Steam-ის წილი. ეყრდნობა `game-stats.json`-ის `bought` და `basePrice` ველებს, ამიტომ ყოველდღე ახლდება. 10-ზე ნაკლებ რევიუზე, უფასო, გამოუსვლელ და მობილურ თამაშზე არ ჩანს. კონკრეტულ თამაშზე გამოსართავად მის ფაილში ჩაწერე `hideRevenue: true`. მეთოდი მკითხველისთვის ახსნილია `/how-we-work/#revenue`-ზე.

## ლიდერბორდი

`/leaderboard/` აჩვენებს ყველაზე მეტი ქულის მქონე წევრებს: ცალკე მიმდინარე თვის (თბილისის დროით) და ცალკე ყველა დროის. სიას ითვლის ბაზა (`supabase/migrations/004_leaderboard.sql`): `leaderboard(period, lim)` საჯაროა და აბრუნებს მხოლოდ ადგილს, სახელს და ქულას; `my_place(period)` შესულ წევრს ეუბნება თავის ადგილს სიის მიღმაც. ქულების ფორმულა იგივეა, რაც `profile_stats` ხედში; ამას ტესტი ამოწმებს (`tests/db/leaderboard.test.js`). მიგრაცია ნამდვილ ბაზაზე ერთხელ ეშვება, როგორც დანარჩენები.

## მოწვევები

ყველა წევრს აქვს საკუთარი მოსაწვევი ბმული (`…/?ref=<კოდი>`), რომელიც თავის პროფილზე ჩანს. ბმულით მოსული სტუმრის ბრაუზერი კოდს იმახსოვრებს (`src/lib/invite.js`, მაქსიმუმ 30 დღე, პირველი მომწვევი რჩება), შესვლის შემდეგ კი საიტი ბაზას ეუბნება, ვისი ბმულით მოვიდა (`accept_invite`). წესებს ბაზა წყვეტს (`supabase/migrations/005_invites.sql`): მოწვევა ითვლება მხოლოდ 7 დღეზე ახალ ანგარიშზე, ერთ წევრს ერთი მომწვევი ჰყავს, საკუთარი ბმული და ურთიერთმოწვევა არ ითვლება. მომწვევს +10 ქულა ერიცხება მხოლოდ მაშინ, როცა მოწვეული ჩაერთვება: გამოაქვეყნებს რევიუს ან დაუდასტურდება თამაშის ფლობა; თუ რევიუ დაიმალა, ქულაც უქმდება. მომწვევი ხედავს მხოლოდ რაოდენობას (`my_invites`), არა იმას, ვინ მოვიდა. ტესტები: `tests/db/invites.test.js`, `tests/unit/invite.test.js`, `tests/e2e/invites.spec.js`.
