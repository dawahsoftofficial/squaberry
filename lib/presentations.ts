// Private presentations shown at /admin/presentations after a password (see lib/auth.ts).
// Each deck is a self-contained HTML file with its assets in presentations/<slug>/ at the project
// root, outside public/, so it is only ever served by app/admin/presentations/[slug] after a login.

export type Presentation = {
  slug: string;
  title: string;
  description: string;
  slides: number;
  updated: string;
};

export const presentations: Presentation[] = [
  {
    slug: 'amanah-ai',
    title: 'Amanah AI presentation',
    description: 'The donation platform for UK Islamic charities: website, back office, payments, Gift Aid and getting started.',
    slides: 22,
    updated: '8 December 2026',
  },
];

export function getPresentation(slug: string): Presentation | undefined {
  return presentations.find(item => item.slug === slug);
}
