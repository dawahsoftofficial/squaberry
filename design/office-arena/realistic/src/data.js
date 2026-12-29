// The office team, and the people you can look like. Everyone but you is simulated in this mock-up.
export const LOOKS = [
  { id: '17', name: 'Track top', color: '#3d72f5' }, { id: '07', name: 'Blazer', color: '#b9bcc4' }, { id: '08', name: 'Blue shirt', color: '#8db4e2' }, { id: '10', name: 'Red jacket', color: '#d3483f' }, { id: '04', name: 'Hoodie', color: '#58c49a' },
];
export const PEOPLE = [{ name: 'Shoaib', look: '17' }, { name: 'Nayaf', look: '07' }, { name: 'Ali', look: '08' }, { name: 'Hassan', look: '10' }, { name: 'Umair', look: '04' }];

// How good the simulated players are: aim error (radians), reaction time (seconds), share of damage they do to you.
export const LEVELS = {
  easy: { name: 'Easy', error: 0.075, react: 0.75, hurt: 0.5 },
  normal: { name: 'Normal', error: 0.048, react: 0.48, hurt: 0.75 },
  hard: { name: 'Hard', error: 0.028, react: 0.28, hurt: 1 },
};
export const ROUND = 300;      // a tournament lasts five minutes; the most knock-outs wins
