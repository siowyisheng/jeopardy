// Copies Big Meet 2026's Jeopardy Clues into this site as the Clue Set "Big Meet 2026", with its Jingle and
// Host passcode (which becomes the Clue Set Passcode). Run once after the site is live:
//   node scripts/copy-big-meet-clues.mjs https://your-site.vercel.app
// Safe to re-run: it refuses if a Clue Set with the same id already exists.
const target = process.argv[2]?.replace(/\/$/, '');
const source = process.argv[3] ?? 'https://big-meet-2026.vercel.app';
if (!target) throw new Error('Usage: node scripts/copy-big-meet-clues.mjs <site URL> [Big Meet URL]');
const ID = 'bigmeet26';

const get = async (base, name) => {
  const res = await fetch(`${base}/api/doc?name=${name}`);
  if (!res.ok) throw new Error(`${base}: ${res.status} ${await res.text()}`);
  return res.json();
};
const put = async (name, expectedVersion, doc) => {
  const res = await fetch(`${target}/api/doc`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name, expectedVersion, doc }),
  });
  if (!res.ok) throw new Error(`Saving ${name}: ${res.status} ${await res.text()}`);
};

const { doc: bigMeet } = await get(source, 'jeopardy-clues');
if (!bigMeet) throw new Error('Big Meet has no Clues saved.');

const set = await get(target, `set-${ID}`);
if (set.doc) throw new Error('Big Meet 2026 has already been copied.');
await put(`set-${ID}`, set.version, { rounds: bigMeet.rounds });

const settings = await get(target, 'settings');
const current = settings.doc ?? { passcodeHash: null, jingleUrl: '', clueSets: [] };
await put('settings', settings.version, {
  ...current,
  jingleUrl: current.jingleUrl || bigMeet.jingleUrl,
  clueSets: [...current.clueSets, { id: ID, name: 'Big Meet 2026', passcodeHash: bigMeet.passcodeHash }],
});
console.log('Copied Big Meet 2026: 60 Clues, the Jingle (if none was set) and its passcode.');
