// The office team, and the avatar choices. Everyone but you is simulated in this mock-up.
export const PEOPLE = [
  { name: 'Shoaib', look: { skin: 1, top: 0, hat: 'hair' } },
  { name: 'Nayaf', look: { skin: 2, top: 3, hat: 'cap' } },
  { name: 'Ali', look: { skin: 0, top: 4, hat: 'beanie' } },
  { name: 'Hassan', look: { skin: 2, top: 1, hat: 'headphones' } },
  { name: 'Umair', look: { skin: 3, top: 2, hat: 'hair' } },
];
export const SKINS = ['#f0c9a4', '#d9a577', '#b57f53', '#8a5a3a', '#5c3a26'];
export const TOPS = [
  { name: 'Violet', hex: '#7c55f7' }, { name: 'Blue', hex: '#3d72f5' }, { name: 'Pink', hex: '#d4479c' },
  { name: 'Orange', hex: '#f58a3d' }, { name: 'Mint', hex: '#58c49a' }, { name: 'Cream', hex: '#f4efe2' },
];
export const HATS = [{ id: 'hair', name: 'Hair' }, { id: 'cap', name: 'Cap' }, { id: 'beanie', name: 'Beanie' }, { id: 'headphones', name: 'Headphones' }];

// How good the simulated players are: aim error (radians), reaction time (seconds), share of damage they do to you.
export const LEVELS = {
  easy: { name: 'Easy', error: 0.075, react: 0.75, hurt: 0.5 },
  normal: { name: 'Normal', error: 0.048, react: 0.48, hurt: 0.75 },
  hard: { name: 'Hard', error: 0.028, react: 0.28, hurt: 1 },
};
export const ROUND = 300;      // a tournament lasts five minutes; the most knock-outs wins
