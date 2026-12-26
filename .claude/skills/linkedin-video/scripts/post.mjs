// Reads a post's video.md: the exact on-screen text of its six scenes, and what each scene shows.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PART = /"([^"]+)"(?: \(([^)]*)\))?/g;

function readText(line) {
  const text = { label: '', headline: [], sub: [] };
  for (const [, words, note = ''] of line.matchAll(PART)) {
    if (note.includes('label')) text.label = words;
    else if (note.includes('headline'))
      text.headline.push({ words, gradient: note.includes('gradient') });
    else text.sub.push(words);
  }
  return text;
}

export function readPost(folder) {
  const file = join(folder, 'video.md');
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  const scenes = [];
  for (const [i, line] of lines.entries()) {
    const picture = /^Scene \d+ \([^)]*\): (.+)$/.exec(line);
    if (!picture) continue;
    if (!lines[i + 1]?.startsWith('Text (')) throw new Error(`${file}:${i + 2} has no Text line`);
    scenes.push({
      picture: picture[1],
      ...readText(lines[i + 1].slice(lines[i + 1].indexOf(':'))),
    });
  }
  if (scenes.length !== 6) throw new Error(`${file} has ${scenes.length} scenes, a film needs 6`);
  const empty = scenes.findIndex((scene) => scene.headline.length === 0);
  if (empty >= 0) throw new Error(`${file}: scene ${empty + 1} has no headline`);
  return scenes;
}
