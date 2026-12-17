# GGI glossary (ka ↔ en)

Terms used in `src/i18n/en.js`. Keep them the same everywhere, so a gamer sees one word for one idea.
A new language gets its own column here and its own dictionary file (`src/i18n/<code>.js`) with the same keys.

## Style

- British English (`en-GB`): catalogue, organise, favourite. Dates: `10 December 2026` (`formatDate`), numbers: `1,234`.
- Short, plain, gamer-natural. Sentence case in buttons and headings ("Join GGI", "All news").
- Full sentences in the dictionary. Never build a sentence from pieces in code (Georgian case endings and
  English word order do not survive that). Variables are `{name}`, plurals are `{ one, other }` objects.
- Names stay as they are: GGI, studio names, game titles, people.
- "Georgian games", "Georgian developers": the adjective is *Georgian*, the country is *Georgia*.

## Terms

| ქართული | English | Note |
|---|---|---|
| ქულა / ქულები | point / points | "12 points", "1 point" |
| ბეჯი | badge | |
| ჯილდო | reward | |
| გუნდი | team | the GGI team (admin link "Team") |
| სტუდია | studio | plural "studios" |
| სოლო დეველოპერი | solo developer | |
| დეველოპერი | developer | |
| კაბინეტი | dashboard | a member's or studio's own area |
| პროფილი | profile | |
| რევიუ / შეფასება | review | Steam "reviews" |
| რეიტინგი | rating | "Steam: 92% positive" |
| ვაკანსია | job / open job | nav: "Jobs" |
| გამომცემელი | publisher | |
| სიახლე / ამბავი | news / news story | count: "1 news story", "5 news stories" |
| პოსტი | post | kinds: devlog, question, showcase… |
| დევლოგი | devlog | |
| ივენთი / ღონისძიება | event | |
| კალენდარი | calendar | |
| ტესტირება | playtest | "Playtest open" |
| დემო | demo | |
| გამოსული | released | game status |
| შემუშავების პროცესში | in development | game status |
| პროტოტიპი | prototype | game status |
| უფასო | free | |
| კატალოგი | catalogue | |
| ჟანრი | genre | labels in `src/lib/genres.js` (`GENRE_EN`) |
| მხარდაჭერა | support | the support page and bar |
| შემოწირვა / შემოწირე | donate | button "Donate" |
| მიზანი | goal | donation goal; title in `goals.json` `titleEn` |
| ყოველთვიური | monthly / per month | |
| ფინანსები | finances | |
| შეტყობინება | notification | the bell |
| შესვლა | sign in | not "log in" |
| AI გადმოცემა | AI rewrite | news rewritten by AI from a source |
| რეკლამა | ad | label "Ad · {sponsor}" |
| შემოუერთდი | join | "Join GGI" |
| ქართული | Georgian | language name in the switcher stays „ქართული“ (endonym) |
| თემა (სტუდიის) | focus | studio focus: development, porting, outsourcing, co-development, art, audio… (`studio.focus.*`) |
| უცხოური, საქართველოში | foreign, based in Georgia | studio origin |
| სათავო ოფისი | head office | foreign studio's home country |
| ანგარიში (ტესტის) | report | playtest report; badge "Tester" |
| „მაქვს ეს თამაში“ | I own this game | ownership claim with proof |
| გაყიდვების შეფასება | sales estimate | rough, from Steam reviews |
| გამოწერა | subscribe / subscription | studio news by email; "Unsubscribe" |
| ინტერვიუ და სტუმრობა | interview / guest appearance | studio videos |
| ვიდეო რევიუ | video review | by other creators on YouTube |
| ნანახია | seen (job) / watched (video) | job "Seen: 9 December 2026" |
| გამოსვლა (თამაშის) | release | news tab "Releases", "New on Steam" |
| პირატობა | piracy | news tab |
<!-- phase 2B: pages -->
| ჯემი | game jam | event kind |
| მითაფი / შეხვედრა | meetup | event kind |
| ტურნირი | tournament | event kind |
| კონფერენცია | conference | event kind |
| ორგანიზატორი | organiser | British spelling |
| ფინანსური ანგარიში (ივენთის) | financial report | "Open report", "Report promised", "Report overdue"; not "account" |
| ჟურნალი (ფინანსები) | ledger | "public ledger"; the team's moderation log stays "log" |
| ნაშთი | balance | |
| შემოვიდა / დაიხარჯა | came in / spent | report and finance totals |
| დოკუმენტი (ჩეკი, ინვოისი, ამონაწერი) | document (receipt, invoice, statement) | |
| ბილეთი | ticket | "Buy tickets ↗" |
| კომენტარი | comment | "Questions and comments" on events |
| ლიდერბორდი | leaderboard | |
| დონე | level | Newcomer, Player, Reviewer, Expert, Veteran, Master, Legend (`level.1`–`level.7`) |
| pitch | pitch | publishers: "Open to pitches", "Send a pitch" |
| დაპაუზება | pause | publisher: "Paused until {date}" |
| გამოწერა / გამოწერის გაუქმება | subscribe / unsubscribe | publisher email |
| სასარგებლოა / მომწონს | Helpful / Like | button labels |
| გათამაშება | giveaway | rewards |

<!-- phase 3A -->
| შესვლა / რეგისტრაცია | sign in / join | "Sign in or join"; never "log in" or "register" |
| შესვლის ბმული | sign-in link | the email link (no password) |
| ელფოსტა | email | |
| სახელი (ჩვენებისთვის) / მომხმარებლის სახელი | display name / username | profile form |
| მოწვევა / მოსაწვევი ბმული | invite / invite link | "Invite a friend" |
| ბეჯი | badge | First review, Tester, Contributor, Guide, Supporter, Founding member (`badge.<id>.name`) |
| ქულა / ამ თვეში | point / this month | "points this month" |
| ვინც მოასწრებს | first come, first served | reward kind |
| მარაგი | stock | rewards: "Left", "{left} of {total} left" |
| შეტყობინება | notification | bell and /notifications/ |
| კაბინეტი (დეველოპერის, გამომცემლის) | dashboard | "Developer dashboard", "Publisher dashboard" |
| ტესტი / სატესტო ვერსია / ანგარიში (ტესტის) | playtest / test build / report | "Playtest a game"; Steam Playtest keeps Steam's name |
| დემო | demo | |
| ლენტა (პოსტების) | feed | "Posts" in headings, "feed" in running text |
| კატეგორია (პოსტის) | category | Discussion, Question, Devlog, Looking for a team |
| შესწორება / შესწორებულია | edit / Edited | posts and comments |
| დამალვა (გუნდის მიერ) | hide / hidden by the team | not "delete" |

## Not translated yet (phases 1–2A)

User posts and names are content, not UI. They stay in the original language and are marked `data-content`
(Georgian text also `lang="ka"`). Games have `summaryEn`.

Studios (phase 4A) have `summaryEn` and `sourceEn` in their file and, if the Georgian file has body text, an English
body in `src/content/en/studios/<id>.md`.

News (phase 4B) is translated: `titleEn` / `summaryEn` in the post's frontmatter, the English text in
`src/content/en/news/<same id>.md` (collection `newsEn`, see `src/content.config.ts`). World, release and piracy stories
(AI rewrites of English sources) get a short English article of 2–3 paragraphs plus the link to the source; GGI's own
Georgian stories are translated in full. A post without English still builds and shows the Georgian original with
`lang="ka"`, but `tests/data` fails for it. The news bots (`scripts/fetch-news.mjs`, `news-candidates.mjs`,
`watch-catalog.mjs`) write both languages.
Names inside attributes (`alt`, `title`, `<title>`) cannot carry a language mark; `tests/dist/i18n.test.js` allows the
names and untranslated news titles from `src/content/` there, and nothing else.

<!-- phase 3B -->
## Forms and dashboards (phase 3B)

| ka | en | note |
|---|---|---|
| დეველოპერის კაბინეტი | developer dashboard | `/dev/`; never "cabinet" |
| გამომცემლის კაბინეტი | publisher dashboard | `/publishers/cabinet/`; the old KA / EN toggle is gone, language comes from the URL |
| სტუდიის დადასტურება | verify your studio | the request itself is a "request" (in review / approved / rejected / revoked) |
| ბარათი (თამაშის) | card | "game card", "Edit card", "My cards" |
| ყდა | cover | cover image |
| ეტაპი (თამაშის) | stage | released / in development / prototype (`game.status.*`) |
| გენერაციული AI | generative AI | "Not declared" when the developer does not say |
| ტესტი (სატესტო ვერსია) | playtest (test build) | "Open a playtest", "Playtest open", "Closed playtest" |
| მოთამაშის ანგარიში | report | "Reports (3)", "Marked useful by the team" |
| გამომცემელს ვეძებ | Find a publisher | pitch form `/dev/pitch/` |
| პასუხები | Replies | `/dev/replies/` |
| სტადია (pitch) | stage | Prototype, Vertical slice, Demo… (`src/lib/publishers.js`) |
| განიხილება GGI-ში | in review at GGI | pitch status; "Sent back with a note", "Being sent", "Paused", "Withdrawn" |
| ამოღება | withdraw | pitch: "Withdraw pitch"; card submission: "Withdraw" |
| შეჩერება / გაგრძელება | pause / resume | pitch |
| სტრიქონი (ანგარიშის) | line | report line: "Void line", "Voided: …" |
| გაუქმება (სტრიქონის) | void | published report lines are voided with a reason, never deleted |
| მონახაზი | draft | report before publishing |
| შენიშვნა (გუნდის) | note | "The team sent the pitch back with a note" |
| რამდენიმე საათში | within a few hours | site rebuild after approval (`dcard.soon`); never promise "an hour" |

Error messages from the database are matched by their English code (`forbidden`, `slug taken`…) in `src/lib/*.js` and
shown from the dictionary (`dcard.db.*`, `dash.db.*`, `ev.err.*`, `ERRORS` in `src/lib/publishers.js`), so both
languages get their own text.
