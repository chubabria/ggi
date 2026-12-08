// ვიდეოების სია აწყობისას (მხოლოდ სერვერზე: ფაილს კითხულობს). VIDEOS_FILE-ით ტესტი სხვა ფაილს აწვდის.
import fs from 'node:fs';
import { allStudios } from './content.js';
import { mergeVideos } from './video.js';

export async function allVideos() {
  const file = process.env.VIDEOS_FILE || 'src/data/videos.json';
  const extra = JSON.parse(fs.readFileSync(file, 'utf8'));
  const studios = (await allStudios()).map((s) => ({ slug: s.id, name: s.data.name, videos: s.data.videos }));
  return mergeVideos(extra, studios);
}
