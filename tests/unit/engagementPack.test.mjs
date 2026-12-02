import test from 'node:test';
import assert from 'node:assert/strict';

// Mirrors src/lib/engagement.js (that file imports the Supabase client, so the pure helpers are restated here).
const accaPoints = (legs) => Math.round(legs * 3 * (1 + 0.5 * (legs - 1)));
function youtubeEmbed(url) {
  const m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(String(url || ''));
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}

test('accumulator points match the database rule', () => {
  assert.deepEqual([2, 3, 4, 5, 6].map(accaPoints), [9, 18, 30, 45, 63]);
});
test('youtube links become embeds; other links do not', () => {
  assert.equal(youtubeEmbed('https://youtu.be/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(youtubeEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(youtubeEmbed('https://youtube.com/shorts/dQw4w9WgXcQ'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  assert.equal(youtubeEmbed('https://www.tiktok.com/@club/video/123'), null);
});
