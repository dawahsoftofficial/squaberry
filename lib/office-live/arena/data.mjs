// Office Arena's settings, shared by the live service and the page.

/** Who you can look like: the bodies are public/office-arena/models/person-<id>.glb. */
export const LOOKS = [
  { id: '17', name: 'Track top', color: '#3d72f5' }, { id: '07', name: 'Blazer', color: '#b9bcc4' }, { id: '08', name: 'Blue shirt', color: '#8db4e2' }, { id: '10', name: 'Red jacket', color: '#d3483f' }, { id: '04', name: 'Hoodie', color: '#58c49a' },
];
/** What the bots are called, picked at random for each match. */
export const BOTS = [
  'Goggi Bhai', 'Dhobi Pahlwan', 'Pappu Puncture', 'Guddu Garari', 'Bholu Bijli', 'Chacha Churi', 'Billa Biryani', 'Sheeda Rocket', 'Jeeda Jugaar', 'Kaka Karahi',
  'Mama Makhan', 'Nikka Nihari', 'Tony Tikka', 'Bunty Bun Kebab', 'Phuppo Ka Beta', 'Rana Raita', 'Butt Sahab', 'Chaudhry Chutney', 'Malik Malai', 'Lala Lassi',
  'Ustaad Paana', 'Mistri Mithu', 'Kashi Kulfi', 'Jani Jalebi', 'Gullu Golgappa', 'Pinka Paratha', 'Taya Tandoor', 'Sunny Samosa', 'Pomi Pakora', 'Nanha Naan',
  'Chota Chillar', 'Gamma Doodhwala', 'Achoo Achaar', 'Mota Bhai', 'Sasta Hero', 'Master Darzi', 'Nomi Naai', 'Qasim Qasai', 'Chacha Chowkidar', 'Thanedar Tony',
  'Patwari Pappi', 'Rickshaw Raja', 'Waji Wagon', 'Load Shedding', 'Kami Kabari', 'Cheeku Chaiwala', 'Meeda Mirchi', 'Bao Ji', 'Lambu Ladoo', 'Tillu Toofan',
];
/** How good the bots are: aim error (radians), reaction time (seconds), share of damage they do to people, how far to each side they see (radians), and how far. */
export const LEVELS = [
  { id: 'easy', name: 'Easy', error: 0.09, react: 0.95, hurt: 0.5, view: 0.7, sight: 32 }, { id: 'medium', name: 'Medium', error: 0.048, react: 0.48, hurt: 0.75, view: 0.9, sight: 55 }, { id: 'hard', name: 'Hard', error: 0.026, react: 0.26, hurt: 1, view: 1.05, sight: 90 },
];
export const levelOf = (id) => LEVELS.find((l) => l.id === id) ?? LEVELS[1];

export const MAX = 8;          // people in one match
export const MINUTES = [3, 5, 10, 15]; // how long a round can be; the most kills wins
export const WAIT = 15;        // seconds to join once there are two people, or bots (you can still join later)
export const COUNT = 3;
export const STEP = 1 / 60;    // people move in steps of this length, the same on the page and the service

// One step of someone's buttons on its way to the service: [bits, sideways, ahead, yaw, pitch, act].
const BITS = ['run', 'jump', 'crouch', 'fire', 'aim', 'hold'];
/** `act`: 0 nothing, 1 reload, 2 pick up, 3 and up take out gun number act - 3, 30 open or shut a door. */
export const ACT = { reload: 1, take: 2, gun: 3, door: 30 };
export const packStep = (i) => [BITS.reduce((n, k, b) => n | (i[k] ? 1 << b : 0), 0), i.mx, i.mz, i.yaw, i.pitch, i.act];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** The buttons again, or null if it isn't a proper step. */
export function readStep(s) {
  if (!Array.isArray(s) || s.length !== 6 || !s.every(Number.isFinite)) return null;
  const i = { mx: clamp(s[1], -1, 1), mz: clamp(s[2], -1, 1), yaw: s[3] % (Math.PI * 200), pitch: clamp(s[4], -1.5, 1.5), act: s[5] | 0 };
  BITS.forEach((k, b) => { i[k] = Boolean(s[0] & (1 << b)); }); return i;
}

// Everything about your own player that a step can change. The service sends it so the page can correct itself.
const OWN = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'ground', 'landed', 'air', 'crouch', 'aim', 'stam', 'tired', 'rest', 'cool', 'reload', 'heat', 'want', 'held', 'safe', 'running', 'climb', 'hop', 'boots', 'twice', 'grab', 'burn', 'hp', 'gun'];
const short = (v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v);
export const packOwn = (p) => [...OWN.map((k) => short(p[k])), Object.entries(p.guns).map(([k, g]) => [k, g.mag, Number.isFinite(g.spare) ? g.spare : -1, short(g.wait)])];
export function readOwn(p, a) { OWN.forEach((k, i) => { p[k] = a[i]; }); p.guns = Object.fromEntries(a[OWN.length].map(([k, mag, spare, wait]) => [k, { mag, spare: spare < 0 ? Infinity : spare, wait }])); }
