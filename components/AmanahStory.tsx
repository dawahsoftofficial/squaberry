// The Amanah AI product page's own sections (in place of the generic feature grid and screenshots).
// Figures and copy come from the Amanah AI client presentation. Keep its rules: never call a donation a
// "gift" (Gift Aid is fine), say "programme" not "appeal", don't name or count the charities using it,
// no AI features are live, and it never submits Gift Aid to HMRC itself.
import Icon from '@/components/Icon';
import SectionIntro from '@/components/SectionIntro';
import { mediaUrl } from '@/lib/media-url';

const base = '/assets/products/amanah-ai';

/** Sidebar "On this page" links, in page order (the setup and FAQ sections come from the product page). */
export const amanahSections = [
  { id: 'inside', label: 'Inside Amanah AI' },
  { id: 'track-record', label: 'Track record' },
  { id: 'website', label: 'Donor website' },
  { id: 'payments', label: 'Payments and integrations' },
  { id: 'donors', label: 'Donors and reports' },
  { id: 'funds', label: 'Funds and Gift Aid' },
  { id: 'security', label: 'Your team and your data' },
  { id: 'switching', label: 'Switching' },
];

type Logo = { name: string; src?: string; height?: number; text?: string; color?: string; wordmark?: boolean };

const logos = {
  stripe: { name: 'Stripe', src: 'stripe-wordmark.svg', height: 30 },
  gocardless: { name: 'GoCardless', text: 'GoCardless', wordmark: true },
  applePay: { name: 'Apple Pay', src: 'apple.svg', height: 26, text: 'Pay', wordmark: true },
  googlePay: { name: 'Google Pay', src: 'googlepay.svg', height: 24 },
  visa: { name: 'Visa', src: 'visa.svg', height: 19 },
  mastercard: { name: 'Mastercard', src: 'mastercard.svg', height: 24, text: 'Mastercard' },
  justGiving: { name: 'JustGiving', src: 'justgiving.svg', height: 24, text: 'JustGiving', color: '#ad29b6' },
  launchGood: { name: 'LaunchGood', src: 'launchgood.svg', height: 16 },
  ticketTailor: { name: 'Ticket Tailor', src: 'tickettailor.svg', height: 24, text: 'Ticket Tailor' },
  givebrite: { name: 'Givebrite', src: 'givebrite.png', height: 21 },
  totalGiving: { name: 'TotalGiving', src: 'totalgiving.png', height: 30, text: 'TotalGiving', color: '#0f8fcf' },
  muslimGiving: { name: 'MuslimGiving', src: 'muslimgiving.png', height: 24 },
  nowDonate: { name: 'NowDonate', src: 'nowdonate.svg', height: 22 },
  barclays: { name: 'Barclays', src: 'barclays.svg', height: 24, text: 'Barclays', color: '#00395d' },
  alRayan: { name: 'Al Rayan Bank', src: 'alrayan.svg', height: 32 },
  virginMoney: { name: 'Virgin Money', src: 'virginmoney.svg', height: 21 },
} satisfies Record<string, Logo>;

const paymentLogos: Logo[] = [logos.stripe, logos.gocardless, logos.applePay, logos.googlePay, logos.visa, logos.mastercard];
const platformLogos: Logo[] = [logos.justGiving, logos.launchGood, logos.ticketTailor, logos.givebrite, logos.totalGiving, logos.muslimGiving, logos.nowDonate];
const bankLogos: Logo[] = [logos.barclays, logos.alRayan, logos.virginMoney];
const allLogos: Logo[] = [...paymentLogos, ...platformLogos, ...bankLogos];

function LogoTile({ logo, decorative = false }: { logo: Logo; decorative?: boolean }) {
  return (
    <span className="am-logo" {...(decorative ? {} : { role: 'img', 'aria-label': logo.name })}>
      {logo.src && <img src={mediaUrl(`${base}/logos/${logo.src}`)} alt="" style={{ height: logo.height }} loading="lazy" decoding="async" />}
      {logo.text && <b className={logo.wordmark ? 'is-wordmark' : undefined} style={logo.color ? { color: logo.color } : undefined} aria-hidden="true">{logo.text}</b>}
    </span>
  );
}

function LogoList({ items, label }: { items: Logo[]; label: string }) {
  return (
    <ul className="am-logos" aria-label={label}>
      {items.map(logo => <li key={logo.name}><LogoTile logo={logo} /></li>)}
    </ul>
  );
}

type Card = { icon: string; title: string; text: string };

function Cards({ items, className = '' }: { items: Card[]; className?: string }) {
  return (
    <ul className={`feature-grid am-cards ${className}`.trim()}>
      {items.map(item => (
        <li className="feature-card reveal" key={item.title}>
          <span className="feature-icon"><Icon name={item.icon} size={36} /></span>
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

const heroStats = [
  { value: '£17.5m+', label: 'in donations handled' },
  { value: '230k+', label: 'donations processed' },
  { value: '44k+', label: 'donors managed in one place' },
  { value: '90+', label: 'countries donations came from' },
];

/** Headline figures and the partner logos, under the hero (in place of a cover image). */
export function AmanahHeroStats() {
  return (
    <div className="container am-hero-extra">
      <dl className="am-stats">
        {heroStats.map(stat => (
          <div className="am-stat reveal" key={stat.label}>
            <dt>{stat.label}</dt>
            <dd>{stat.value}</dd>
          </div>
        ))}
      </dl>
      <div className="am-works reveal">
        <p className="am-works-label">Works with</p>
        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {[0, 1].map(copy => (
              <div className="marquee-group" key={copy}>
                {allLogos.map(logo => <LogoTile logo={logo} decorative key={`${copy}-${logo.name}`} />)}
              </div>
            ))}
          </div>
        </div>
        <p className="visually-hidden">Works with {allLogos.map(logo => logo.name).join(', ')}.</p>
      </div>
    </div>
  );
}

const modules: Card[] = [
  { icon: 'chart', title: 'Dashboard', text: 'What’s happening today, at a glance.' },
  { icon: 'grid', title: 'Analytics and reports', text: 'Filter any period, build your own reports, export to CSV.' },
  { icon: 'members', title: 'Donors', text: 'Profiles, every transaction, exports and donor logins.' },
  { icon: 'payments', title: 'Donations', text: 'Every donation in one list, with filters and exports.' },
  { icon: 'gift-aid', title: 'Gift Aid', text: 'HMRC claim sheets, income received and a full log.' },
  { icon: 'import', title: 'Bulk import', text: 'Bring in all your data. Stripe and GoCardless synced.' },
  { icon: 'calendar', title: 'Programmes and events', text: 'Create a programme or event page in minutes.' },
  { icon: 'content', title: 'Media centre', text: 'Photo and video galleries, articles, reports and PDFs.' },
  { icon: 'mail', title: 'Queries and get involved', text: 'Contact messages, volunteers and job applications.' },
  { icon: 'person', title: 'Staff and roles', text: 'Add your team and choose what each person can do.' },
  { icon: 'support', title: 'Agent portal', text: 'Call centre and fundraisers track their own donations.' },
  { icon: 'build', title: 'Settings and guides', text: 'Homepage, footer and more, with built-in documentation.' },
];

// Donations handled per year (2026 up to the presentation date). Height is the share of the biggest year.
const years = [
  { year: '2018', value: '£18k', full: '£17,980', h: 0.6 },
  { year: '2019', value: '£2.28m', full: '£2,283,580', h: 75.6 },
  { year: '2020', value: '£1.53m', full: '£1,533,922', h: 50.8 },
  { year: '2021', value: '£1.45m', full: '£1,453,853', h: 48.1 },
  { year: '2022', value: '£1.86m', full: '£1,862,204', h: 61.6 },
  { year: '2023', value: '£2.07m', full: '£2,071,342', h: 68.6 },
  { year: '2024', value: '£2.75m', full: '£2,749,764', h: 91 },
  { year: '2025', value: '£2.55m', full: '£2,545,198', h: 84.2 },
  { year: '2026', value: '£3.02m', full: '£3,021,158', h: 100, partial: true },
];

const flags: [string, string][] = [
  ['gb', 'United Kingdom'], ['us', 'United States'], ['ca', 'Canada'], ['fr', 'France'], ['au', 'Australia'],
  ['de', 'Germany'], ['ae', 'United Arab Emirates'], ['sg', 'Singapore'], ['no', 'Norway'], ['dk', 'Denmark'],
  ['ie', 'Ireland'], ['nl', 'Netherlands'], ['qa', 'Qatar'], ['in', 'India'], ['be', 'Belgium'],
  ['fi', 'Finland'], ['at', 'Austria'], ['sa', 'Saudi Arabia'], ['my', 'Malaysia'], ['nz', 'New Zealand'],
  ['za', 'South Africa'], ['pk', 'Pakistan'], ['kw', 'Kuwait'], ['es', 'Spain'], ['it', 'Italy'],
  ['om', 'Oman'], ['bd', 'Bangladesh'], ['ma', 'Morocco'], ['ch', 'Switzerland'], ['hk', 'Hong Kong'],
];

const websiteCards: Card[] = [
  { icon: 'web', title: 'Programmes, events and news', text: 'Your pages and programmes, in your brand, with redirects from your old web addresses.' },
  { icon: 'payments', title: 'One basket, every way to pay', text: 'Donate to several programmes at once by card, Apple Pay, Google Pay or Direct Debit, one-off or monthly.' },
  { icon: 'calculator', title: 'Zakat calculator', text: 'Works out what a donor owes and adds it straight to the basket.' },
];

const websiteControl = [
  ['Programmes and events', 'Add a new programme or event, with dates, amounts and its own page.'],
  ['Hero videos and images', 'Put a video or your latest campaign at the top of your homepage.'],
  ['Media centre', 'Photo and video galleries, news and blog articles.'],
  ['Reports and PDFs', 'Share annual reports, project updates and any PDF.'],
  ['Jobs and volunteering', 'People apply online, and their applications land in your admin.'],
  ['Homepage and footer', 'Change sections, links and wording from settings.'],
];

const alsoRecorded = ['Direct Debit', 'Card', 'Cash', 'Cheque', 'Bank transfer', 'Standing order', 'Card machine'];

const sourceStats = [
  { value: '20', label: 'donation sources' },
  { value: '15', label: 'payment merchants' },
  { value: '8', label: 'payment methods' },
  { value: '1', label: 'list of every donation' },
];

const donorPoints = [
  ['Every donor profile in one place', 'with contact preferences and Direct Debit mandates.'],
  ['Open any donor', 'and see all of their transactions.'],
  ['Export donors', 'with the columns you choose.'],
  ['Donor logins:', 'donors sign in to see their own donations.'],
];
const donationPoints = [
  ['Every donation in one list,', 'from every source.'],
  ['Filters for everything:', 'payment method, one-off, monthly or recurring, and payments due.'],
  ['Add donations by hand', 'for cash, cheques and collections.'],
  ['Export to CSV,', 'or straight to a Gift Aid sheet.'],
];
const reportExamples = ['Payments by programme', 'Zakat received', 'Event income', 'Monthly vs one-off', 'By payment method', 'By country'];

const fundCards: Card[] = [
  { icon: 'funds', title: 'Your fund types', text: 'Set up with the funds your charity uses, and recorded wherever a donation came from.' },
  { icon: 'calculator', title: 'Zakat only where you allow it', text: 'Mark a project Zakat-eligible and donors can choose Zakat there.' },
  { icon: 'chart', title: 'Show trustees where it went', text: 'Income by fund type for any period, in the back office.' },
];
const funds = ['Zakat', 'Sadaqah', 'Sadaqah Jariyah', 'Lillah', 'Fitrana', 'Waqf', 'Qurbani', 'Aqiqah', 'Fidya', 'Kaffarah', 'General fund', 'Admin costs'];

const giftAid = [
  ['Declared once, tracked per donation', 'One declaration covers the basket. Five claim statuses, from unclaimed to received.'],
  ['Claim sheets in HMRC’s columns', 'Pick a period and skip donations already claimed. Files of up to 1,000 rows each.'],
  ['Your team submits', 'You submit through HMRC Charities Online, then record the income received. Every sheet is logged.'],
];

const securityCards: Card[] = [
  { icon: 'import', title: 'Imports with an undo', text: 'CSV or Excel, up to 100,000 rows. Preview first, and discard a whole import if it’s wrong.' },
  { icon: 'evolve', title: 'Stripe and GoCardless sync', text: 'Customers, payments, mandates and subscriptions, synced hourly, daily or weekly, held for approval.' },
  { icon: 'security', title: 'Two-factor for every login', text: 'An authenticator code at every staff sign-in, recovery keys, and a lockout after failed attempts.' },
  { icon: 'person', title: 'Roles for your team', text: 'Admin, management and phone agents. An agent’s menu shows only donors and donations.' },
  { icon: 'content', title: 'History on every record', text: 'Who changed a donor or donation, what changed, and the note they left.' },
  { icon: 'shape', title: 'Private exports', text: 'Choose the columns. Files are built in the background and kept privately for 7 days.' },
];

const teamPoints = [
  ['Agent portal', 'Your call centre and fundraisers sign in to see and track their own donations, and you can oversee their work.'],
  ['Queries in one inbox', 'Contact messages, get involved sign-ups and job applications, from every page of your website.'],
  ['Built-in documentation', 'Step-by-step guides for everything your team needs to learn.'],
];

const switchingCards: Card[] = [
  { icon: 'import', title: 'Your history comes with you', text: 'Donors and past donations come in by spreadsheet, previewed first and checked by your team, with an undo. Stripe and GoCardless history comes straight from your accounts.' },
  { icon: 'payments', title: 'Your regular donors', text: 'If their donations sit in a Stripe or GoCardless account your charity owns, they come across and keep collecting. If a third party holds them, donors set up again. You’ll know which before you sign.' },
  { icon: 'handover', title: 'Nothing switched off on day one', text: 'Your old system keeps taking any donations still routed to it until you’ve checked the two side by side and signed off.' },
  { icon: 'calendar', title: 'Planned around your calendar', text: 'We plan go-live around Ramadan and the Qurbani days, not through them. Your written plan carries the dates.' },
];

function Points({ items, className = '' }: { items: string[][]; className?: string }) {
  return (
    <ul className={`am-points ${className}`.trim()}>
      {items.map(([title, text]) => (
        <li key={title}>
          <span className="product-check" aria-hidden="true"><Icon name="check" size={14} /></span>
          <span><strong>{title}</strong> {text}</span>
        </li>
      ))}
    </ul>
  );
}

/** The article sections between the hero and "Getting started". */
export default function AmanahStory() {
  return (
    <>
      <section id="inside" aria-labelledby="insideTitle">
        <SectionIntro label="Inside Amanah AI" title="Everything your team needs, in one back office." id="insideTitle">
          <p>A donor website in your own style, and one back office for every donation, wherever it comes from. Your own theme, logo and colours, so it looks and feels like your charity.</p>
        </SectionIntro>
        <Cards items={modules} className="am-modules" />
        <ul className="tag-row am-tags reveal" aria-label="Built in">
          <li className="tag">Donors from anywhere in the world</li>
          <li className="tag">Your own Stripe and GoCardless accounts</li>
          <li className="tag">Your own fund types, from Zakat to Qurbani</li>
        </ul>
      </section>

      <section id="track-record" aria-labelledby="trackTitle">
        <SectionIntro label="Already trusted" title="Proven with millions in donations, every year." id="trackTitle">
          <p>Already running donations every day for UK Islamic charities, and built for large organisations: many programmes, many payment sources and a whole team working at once.</p>
        </SectionIntro>
        <div className="panel panel-cream am-panel am-chart-panel reveal">
          <h3 className="am-panel-title">Donations handled per year</h3>
          <ol className="am-chart" aria-label="Donations handled per year">
            {years.map(item => (
              <li
                className={`am-col${item.partial ? ' is-part' : ''}${item.h > 70 ? ' is-high' : ''}`}
                key={item.year}
                style={{ ['--h' as string]: `${item.h}%` }}
              >
                <span className="visually-hidden">{item.year}{item.partial ? ' so far' : ''}: {item.full}</span>
                <span className="am-col-value" aria-hidden="true">{item.value}</span>
                <span className="am-col-bar" aria-hidden="true" />
                <span className="am-col-year" aria-hidden="true">{item.year}{item.partial && <small>so far</small>}</span>
              </li>
            ))}
          </ol>
          <dl className="am-mini-stats">
            <div><dt>handled in a single year</dt><dd>£3.02m</dd></div>
            <div><dt>donations processed in a year</dt><dd>35k+</dd></div>
            <div><dt>handled in total</dt><dd>£17.5m</dd></div>
          </dl>
        </div>
        <div className="am-world reveal">
          <h3 className="am-panel-title">Accepting donations from all over the world.</h3>
          <ul className="am-flags" aria-label="Some of the countries donations come from">
            {flags.map(([code, name]) => (
              <li key={code}><img src={mediaUrl(`${base}/flags/${code}.svg`)} alt={name} title={name} loading="lazy" decoding="async" /></li>
            ))}
          </ul>
          <p className="am-note">And donors from 60+ more countries.</p>
          <dl className="am-mini-stats is-dark">
            <div><dt>countries donations have already come from</dt><dd>90+</dd></div>
            <div><dt>donations processed in a year</dt><dd>35k+</dd></div>
            <div><dt>online, on any phone or computer</dt><dd>24/7</dd></div>
          </dl>
        </div>
      </section>

      <section id="website" aria-labelledby="websiteTitle">
        <SectionIntro label="For your donors" title="A donor website on your own domain." id="websiteTitle">
          <p>Programmes, events, news and checkout in your brand, and full control of every page with no developer needed.</p>
        </SectionIntro>
        <Cards items={websiteCards} className="am-three" />
        <div className="am-callout reveal">
          <span className="am-callout-tag">Live</span>
          <strong>70k+</strong>
          <span>donations taken on the donor website, worth £3.8m+</span>
        </div>
        <div className="am-split reveal">
          <h3 className="am-panel-title">Full control of your website.</h3>
          <Points items={websiteControl} className="is-two" />
        </div>
      </section>

      <section id="payments" aria-labelledby="paymentsTitle">
        <SectionIntro label="Payments and integrations" title="Every donation, wherever it comes from, in one list." id="paymentsTitle">
          <p>The payment methods your donors already use, and payouts from fundraising platforms and banks brought in and matched to the right programme, fund and donor.</p>
        </SectionIntro>
        <div className="panel panel-cream am-panel reveal">
          <h3 className="am-panel-title">Payment methods</h3>
          <LogoList items={paymentLogos} label="Payment methods supported" />
          <p className="am-panel-label">Also recorded</p>
          <ul className="am-chips" aria-label="Also recorded">
            {alsoRecorded.map(item => <li key={item}>{item}</li>)}
          </ul>
        </div>
        <div className="am-connect">
          <div className="panel panel-cream am-panel reveal">
            <h3 className="am-panel-title">Fundraising platforms</h3>
            <p className="am-panel-text">Payouts brought in by import, matched to the right programme and fund.</p>
            <LogoList items={platformLogos} label="Fundraising platforms" />
          </div>
          <div className="panel panel-cream am-panel reveal">
            <h3 className="am-panel-title">Banks</h3>
            <p className="am-panel-text">Bank statement lines imported and matched to the donor.</p>
            <LogoList items={bankLogos} label="Banks" />
            <p className="am-panel-label">And other UK banks</p>
          </div>
        </div>
        <dl className="am-stats is-compact">
          {sourceStats.map(stat => (
            <div className="am-stat reveal" key={stat.label}><dt>{stat.label}</dt><dd>{stat.value}</dd></div>
          ))}
        </dl>
      </section>

      <section id="donors" aria-labelledby="donorsTitle">
        <SectionIntro label="Donors, donations and reports" title="Know where every pound came from." id="donorsTitle">
          <p>Every donor and every donation a click away, with the figures you check every day and any report you need.</p>
        </SectionIntro>
        <div className="am-twin">
          <div className="am-box reveal">
            <h3><Icon name="members" size={30} /> Donors</h3>
            <Points items={donorPoints} />
          </div>
          <div className="am-box reveal">
            <h3><Icon name="payments" size={30} /> Donations</h3>
            <Points items={donationPoints} />
          </div>
        </div>
        <div className="am-box am-reports reveal">
          <h3><Icon name="chart" size={30} /> Reports and analytics</h3>
          <p>The dashboard shows today’s donations, totals and what needs attention. Analytics looks back over any period and compares it with the one before. Build the report you need and export it to CSV, for example:</p>
          <ul className="am-chips is-dark" aria-label="Report examples">
            {reportExamples.map(item => <li key={item}>{item}</li>)}
          </ul>
        </div>
      </section>

      <section id="funds" aria-labelledby="fundsTitle">
        <SectionIntro label="Zakat, Sadaqah and Gift Aid" title="Every fund, on every donation." id="fundsTitle">
          <p>Zakat, Sadaqah and the rest of your funds recorded on every donation, and Gift Aid tracked donation by donation.</p>
        </SectionIntro>
        <Cards items={fundCards} className="am-three" />
        <div className="am-split reveal">
          <h3 className="am-panel-title">Funds we can set up for you</h3>
          <ul className="am-chips is-dark" aria-label="Funds we can set up for you">
            {funds.map(item => <li key={item}>{item}</li>)}
          </ul>
        </div>
        <div className="panel panel-lav am-panel am-giftaid reveal">
          <div className="am-giftaid-head">
            <h3 className="am-big-title">Gift Aid, compliant with HMRC.</h3>
            <p className="am-figure"><strong>£349k+</strong> of Gift Aid tracked, donation by donation</p>
          </div>
          <Points items={giftAid} className="is-three" />
        </div>
      </section>

      <section id="security" aria-labelledby="securityTitle">
        <SectionIntro label="Your team and your data" title="Safe with your donors’ data, every day." id="securityTitle">
          <p>Everyone gets the access they need, and nothing more.</p>
        </SectionIntro>
        <Cards items={securityCards} />
        <div className="am-split reveal">
          <h3 className="am-panel-title">Built for your whole team.</h3>
          <Points items={teamPoints} className="is-three" />
        </div>
        <div className="panel panel-cream am-panel am-money reveal">
          <div>
            <h3 className="am-big-title">Donations go to your accounts, never through ours.</h3>
            <p>Card, Apple Pay and Google Pay settle in your own Stripe account. Direct Debits collect through your own GoCardless account. Both are in your charity’s name and pay out to your bank, so the money and your Direct Debit mandates stay with you.</p>
          </div>
          <LogoList items={[logos.stripe, logos.gocardless, logos.applePay, logos.googlePay]} label="Your own payment accounts" />
        </div>
      </section>

      <section id="switching" aria-labelledby="switchingTitle">
        <SectionIntro label="Switching" title="We move you from your old system to the new one." id="switchingTitle">
          <p>Imports of up to 100,000 rows at a time, previewed first, with an undo afterwards.</p>
        </SectionIntro>
        <Cards items={switchingCards} className="cols-4" />
        <div className="am-soon reveal">
          <span className="am-callout-tag">Coming soon</span>
          <div>
            <h3>AI that helps your team and your donors.</h3>
            <p>An assistant in the back office that finds information for your team, and a donation assistant that helps donors find the cause they care about. Neither is live yet: both will be added to your platform as they launch.</p>
          </div>
        </div>
      </section>
    </>
  );
}
