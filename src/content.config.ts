import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const news = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/news' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    summary: z.string().optional(),
    tags: z.array(z.string()).default([]),
    // თემა, სიახლეების გვერდის ჩანართი: georgia = ქართული თამაშები და ggi; world = მსოფლიო ამბები;
    // release = თამაშების გამოსვლები; piracy = პირატობა და დაცვის გატეხვა (მხოლოდ ამბავი, ჩამოსატვირთი ბმულების გარეშე).
    topic: z.enum(['georgia', 'world', 'release', 'piracy']).default('georgia'),
    // AI-ით გადმოცემული მასალა: წყარო სავალდებულოა და გვერდზე ჩანს.
    ai: z.boolean().default(false),
    sourceName: z.string().optional(),
    sourceUrl: z.string().url().startsWith('https://').optional(),
    // სურათი ბარათისთვის: სტატიის გასაზიარებელი სურათი ან Steam-ის ყდა, წყაროს სერვერიდან (მხოლოდ https).
    image: z.string().url().startsWith('https://').optional(),
    // თამაში, რომელზეც ამბავია, და მისი გვერდი Steam-ზე (კოდი ამატებს ზუსტი დამთხვევით).
    gameName: z.string().max(120).optional(),
    gameUrl: z.string().url().startsWith('https://store.steampowered.com/app/').optional(),
    // draft: true საიტზე არ ჩანს (ჯერ არ არის გამოსაქვეყნებლად მზად).
    draft: z.boolean().default(false),
    // ინგლისური ვერსია (/en/news/…): სათაური და შეჯამება აქვე, ტექსტი სარკისებრ ფაილში (newsEn, ქვემოთ).
    titleEn: z.string().optional(),
    summaryEn: z.string().optional(),
  }),
});

// სიახლის ინგლისური ტექსტი. ერთი წესი ყველა თარგმნილი შიგთავსისთვის:
//   - მოკლე ველები (სათაური, შეჯამება) იმავე ფაილის frontmatter-შია სუფიქსით: titleEn, summaryEn (localized() კითხულობს);
//   - ტექსტი (Markdown) სარკისებრ ფაილშია src/content/en/<კოლექცია>/<იგივე id>.md, frontmatter-ის გარეშე.
// ამ ფაილებს ცალკე კოლექცია კითხულობს: news-ის glob (base: src/content/news) მათ ვერ ხედავს, ამიტომ სიახლეების სია,
// ციფრები, sitemap და /news/slides.json ორჯერ არ ითვლის. ინგლისურ გვერდზე ფაილი თუ აკლია, ჩანს ქართული ტექსტი
// lang="ka"-თი (გვერდი არ ტყდება); tests/data ასეთ ამბავს მაინც შეცდომად თვლის.
const newsEn = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/en/news' }),
  schema: z.object({}).strict(),
});

const games = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/games' }),
  schema: z.object({
    name: z.string(),
    developer: z.string(),
    developerUrl: z.string().url().optional(),
    genre: z.string(),
    platforms: z.array(z.string()).default([]),
    status: z.enum(['released', 'in-development', 'prototype']),
    storeName: z.string(),
    storeUrl: z.string().url().regex(/^https?:\/\//),
    image: z.string(),
    summary: z.string(),
    summaryEn: z.string().optional(),
    free: z.boolean().default(false),
    // ფასი ჯერ უცნობია (მაგ. გამოუსვლელი თამაში): ფასის ფილტრში არ ხვდება.
    priceUnknown: z.boolean().default(false),
    // საიდან არის ჩანაწერი, თუ თვითონ დეველოპერს არ მოუწოდებია.
    source: z.string().optional(),
    // AI-ის ნიშანი: 'none' = გენერაციული AI არ გამოუყენებიათ, 'used' = გამოიყენეს (aiNote-ში: სად). ცარიელი = არ ვიცით.
    ai: z.enum(['none', 'used']).optional(),
    aiNote: z.string().optional(),
    // სტუდიის ფაილის სახელი src/content/studios/-დან (გაფართოების გარეშე).
    studio: z.string().optional(),
    // true = გაყიდვების შეფასება ამ თამაშის გვერდზე არ ჩანს (მაგ. დეველოპერმა გვთხოვა).
    hideRevenue: z.boolean().default(false),
    // სრული თამაში არ არის: დემო, პროლოგი ან playtest (src/lib/game-rules.js → EDITIONS). ბარათზე ნიშნად ჩანს.
    edition: z.enum(['demo', 'prologue', 'playtest']).optional(),
    added: z.coerce.date(),
  }),
});

const studios = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/studios' }),
  schema: z.object({
    name: z.string(),
    // georgian = ქართული სტუდია; foreign = უცხოური სტუდია, რომელსაც საქართველოში ოფისი ან გუნდი ჰყავს.
    origin: z.enum(['georgian', 'foreign']),
    // company = კომპანია, team = გუნდი, solo = სოლო დეველოპერი.
    kind: z.enum(['company', 'team', 'solo']).optional(),
    city: z.string().optional(),
    hqCountry: z.string().optional(),
    founded: z.number().int().optional(),
    size: z.enum(['1-5', '6-20', '21-50', '51-200', '200+']).optional(),
    // თემები / მიმართულებები: რას აკეთებს სტუდია (მაგ. "PC თამაშები", "მობილური", "აუთსორსი", "არტი").
    focus: z.array(z.string()).default([]),
    platforms: z.array(z.string()).default([]),
    website: z.string().url().regex(/^https?:\/\//).optional(),
    careersUrl: z.string().url().optional(),
    // სხვა ბმულები: სახელი → მისამართი (Steam, itch.io, Instagram…).
    links: z.record(z.string(), z.string().url()).optional(),
    logo: z.string().optional(),
    // YouTube ვიდეოები: ინტერვიუ/სტუმრობა (interview) ან სხვა ავტორის რევიუ სტუდიის თამაშზე (review).
    videos: z.array(z.object({
      kind: z.enum(['interview', 'review']),
      title: z.string(),
      url: z.string().url(),
      channel: z.string(),
      date: z.coerce.date().optional(),
      guest: z.string().optional(),
      game: z.string().optional(),
    })).default([]),
    summary: z.string(),
    summaryEn: z.string().optional(),
    // საიდან არის ინფორმაცია (სტუდიის საიტი, თვითონ სტუდიამ მოგვაწოდა…). გვერდზე ჩანს.
    source: z.string(),
    sourceEn: z.string().optional(),
    added: z.coerce.date(),
  }),
});

// სტუდიის ინგლისური ვერსია (ეტაპი 4A). ერთი წესი ყველა სტუდიისთვის:
// - summaryEn და sourceEn: იმავე ფაილის frontmatter-ში, summary-სა და source-ის გვერდით;
// - ტექსტი (markdown, ---ის ქვემოთ), თუ ქართულ ფაილს აქვს: სარკისებურ ფაილში src/content/en/studios/<იგივე id>.md,
//   frontmatter-ის გარეშე. ცალკე კოლექცია არ არის (ცარიელ საქაღალდეზე glob გაფრთხილებას წერს): სტუდიის გვერდი
//   ფაილს import.meta.glob-ით კითხულობს (src/views/Studio.astro); studios-ის glob ამ საქაღალდეს ვერ ხედავს.
// სქემაში ველები არასავალდებულოა (აკლია = ინგლისურ გვერდზე ქართული ორიგინალი lang="ka"-თი), მაგრამ
// tests/data/data.test.js ყველას ითხოვს: ახალი სტუდია ინგლისური ველების გარეშე ტესტს ვერ გაივლის.
export const collections = { news, newsEn, games, studios };
