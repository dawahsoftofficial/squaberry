// The recorded lines of everyone in the bazaar, all in Punjabi (sound/desi/<name>.mp3). A `cast` (maps/bazaar.mjs) is
// one voice with one accent, so a person always sounds the same, whatever happens to them; two people may share a cast.
//   near: said as you walk up        talk: when you press E       bump: walked into
//   film: E, while they watch the TV (Sultan Rahi films)      smash: somebody has shot that TV      gone: E, once it is broken
//   hurt: shot at                    out: their last words        run: running away (the beggar, on both legs)
// Accents: Lahori for most, Pashto for the tea stall and the naan wala, Sindhi for the maid and the scrap man, and the
// beggar's own whine.
/** Lines recorded again. The new clip needs a name of its own, because browsers keep the old one for 30 days. */
const AGAIN = { 'v-sabzi-talk2': 'v-sabzi-talk4' };
const names = (cast, kind, n) => Array.from({ length: n }, (_, i) => `v-${cast}-${kind}${i + 1}`).map((name) => AGAIN[name] ?? name);
const COUNTS = { near: 4, talk: 3, bump: 1, hurt: 2, out: 2 };
const CASTS = {
  dadi: { near: 5, talk: 4 }, beggar: { near: 4, talk: 2, hurt: 1, out: 1, run: 1 },
  chai: {}, naan: {}, kaamwali: {}, raddi: {}, garam: {}, sabzi: {}, halwai: {}, paan: {}, raksha: {}, abba: {}, ammi: {}, dukan: {}, mistri: {}, chacha: { film: 6, smash: 4, gone: 3 }, mamu: { film: 5, smash: 4, gone: 3 },
};
const lines = Object.fromEntries(Object.entries(CASTS).map(([cast, own]) => [cast, Object.fromEntries(Object.entries({ ...COUNTS, ...own }).map(([kind, n]) => [kind, names(cast, kind, n)]))]));
export const linesOf = (cast) => lines[cast] ?? {};
