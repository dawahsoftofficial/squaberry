// Sample people and made-up tasks for the mock-up. Nothing here comes from the real task boards.
export const PEOPLE = [
  { id: 'shoaib', first: 'Shoaib', accent: '#b3a8ff', look: { skin: 1, top: 0, hat: 'hair' }, treat: 'globe',
    todos: ['Approve the new homepage', 'Call the printer about signs', 'Plan next week with the team', 'Read two proposals'] },
  { id: 'nayaf', first: 'Nayaf', accent: '#ffb38a', look: { skin: 2, top: 3, hat: 'cap' }, treat: 'trophy',
    todos: ['Send the bakery its quote', 'Book a demo for Thursday', 'Follow up three enquiries', 'Tidy the price list'] },
  { id: 'ali', first: 'Ali', accent: '#9fe6b8', look: { skin: 0, top: 4, hat: 'beanie' }, treat: 'football',
    todos: ['Write the launch checklist', 'Choose photos for the case study', 'Check the invoice wording'] },
  { id: 'hassan', first: 'Hassan', accent: '#8fd3e8', look: { skin: 2, top: 1, hat: 'headphones' }, treat: 'servers',
    todos: ['Fix the slow search page', 'Review the login change', 'Update the backup script', 'Test the booking form'] },
  { id: 'umair', first: 'Umair', accent: '#f5a8d4', look: { skin: 3, top: 2, hat: 'hair' }, treat: 'arcade',
    todos: ['Build the gallery page', 'Make the menu work on phones', 'Add the new icons', 'Clear old test data'] },
];

export const SKINS = ['#f0c9a4', '#d9a577', '#b57f53', '#8a5a3a', '#5c3a26'];
export const TOPS = [
  { name: 'Violet', hex: '#7c55f7' }, { name: 'Blue', hex: '#3d72f5' }, { name: 'Pink', hex: '#d4479c' },
  { name: 'Orange', hex: '#f58a3d' }, { name: 'Mint', hex: '#58c49a' }, { name: 'Cream', hex: '#f4efe2' },
];
export const HATS = [
  { id: 'hair', name: 'Hair' }, { id: 'cap', name: 'Cap' }, { id: 'beanie', name: 'Beanie' }, { id: 'headphones', name: 'Headphones' },
];

// How each simulated colleague answers a knock, in order (you take one of the five rooms).
export const MANNERS = ['welcome', 'busy', 'welcome', 'meeting'];

const has = (t, ...w) => w.some((x) => new RegExp(`\\b${x}`, 'i').test(t));
let turn = 0;
/** A canned reply, picked by a few keywords. */
export function replyTo(text, person, open) {
  if (has(text, 'salam', 'salaam', 'assalam')) return 'Wa alaikum assalam!';
  if (has(text, 'hi', 'hello', 'hey')) return 'Hey, good to see you.';
  if (has(text, 'thank', 'shukr', 'jazak')) return 'Any time.';
  if (has(text, 'bye', 'later', 'see you')) return 'See you. Close the door behind you!';
  if (has(text, 'task', 'to-?do', 'work', 'busy', 'today', 'doing')) {
    return open.length ? `Next up for me: ${open[0][0].toLowerCase()}${open[0].slice(1)}.` : 'All done for today!';
  }
  if (has(text, 'help', 'stuck', 'problem')) return 'Show me. We can sort it out now.';
  if (has(text, 'game', 'laser', 'play')) return 'Laser Yard in five minutes?';
  if (has(text, 'lunch', 'coffee', 'tea', 'chai')) return 'Yes please. The coffee bar is by the front door.';
  if (/\?\s*$/.test(text)) return ['Yes, that works for me.', 'Let me check and tell you.', 'I think so. Shall we ask the others?'][turn++ % 3];
  return ['Sounds good.', 'Got it.', 'Nice. Let’s do that.', 'Okay, I’ll pick that up.'][turn++ % 4];
}

// The Games door. `joined` are positions in the list of simulated colleagues. Give a game an `href` to open its own page.
export const GAMES = [
  { id: 'laser', name: 'Laser Yard', line: 'Laser tag, two against two. One minute.', max: 4, joined: [0, 1], c: ['#3d72f5', '#7c55f7'] },
  { id: 'arena', name: 'Office Arena', line: 'Everyone for themselves. Five guns, health and stamina.', max: 5, joined: [2, 3], c: ['#d4479c', '#f58a3d'], href: '', soon: 'Being made as its own mock-up' },
];
