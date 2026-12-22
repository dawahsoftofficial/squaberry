// About page team. A bio is optional (shown under the role when set).
// For a photo, add a portrait (about 4:5, e.g. 800x1000) to public/assets/team/ and set `image`
// to its path, e.g. '/assets/team/jane-smith.jpg'. Without an image the card shows a placeholder.

export type TeamMember = {
  name: string;
  role: string;
  bio?: string;
  image?: string;
  /** Placeholder colour (any of the site's pastels). */
  accent: string;
};

export type TeamGroup = { id: string; title: string; intro: string; members: TeamMember[] };

export const teamGroups: TeamGroup[] = [
  {
    id: 'core',
    title: 'Core team',
    intro: 'Sets the direction, shapes each project and stays your main point of contact.',
    members: [
      { name: 'Muhammad Shoaib', role: 'Founder and CEO', accent: '#b3a8ff' },
      { name: 'Nayaf Sheikh', role: 'Business Director', accent: '#ffb38a' },
      { name: 'Ali Akbar', role: 'Business Director', accent: '#9fe6b8' },
    ],
  },
  {
    id: 'development',
    title: 'Development team',
    intro: 'Builds, tests and looks after the websites, apps and systems we deliver.',
    members: [
      { name: 'Hassan Naveed', role: 'Chief Technical Officer', accent: '#8fd3e8' },
      { name: 'Umair Shehbaz', role: 'Senior Developer', accent: '#f5a8d4' },
    ],
  },
];
