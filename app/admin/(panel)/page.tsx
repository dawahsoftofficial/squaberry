import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon, { type AdminIconName } from './AdminIcon';
import { formatDate } from './format';
import SignOff from './tasks/SignOff';
import { initials } from './onboarding-ui';
import { AddSite, CopyLink } from './TrackingTools';
import VisitsChart from './VisitsChart';
import { removeSiteAction } from '../dashboard-actions';
import { moneyList } from './clients/apps/account-ui';
import { actorName, requireAdmin } from '@/lib/auth';
import { listApps } from '@/lib/app-registry';
import { countEnquiries, listEnquiries, listTeamUsers } from '@/lib/data';
import { countClients, countOpenRequests, countQueries, listClientsForProduct, listQueries, stageLabel, stages } from '@/lib/onboarding';
import { productName } from '@/lib/products';
import { appSummaries } from '@/lib/product-accounts';
import { listSignoffs, signoffFacts } from '@/lib/signoff';
import { listOpenTasks, listTaskProjects } from '@/lib/tasks';
import { londonDay, visitReport, type SiteVisits } from '@/lib/visits';

export const metadata: Metadata = { title: 'Dashboard' };

const ranges = [7, 30, 90] as const;
const SITE = 'https://squaberry.co.uk';
const DAY = 86400000;

/** Each part loads on its own, so one that fails says so and the rest of the page still shows. */
async function part<T>(name: string, load: Promise<T>): Promise<T | null> {
  try {
    return await load;
  } catch (error) {
    console.error(`Dashboard: ${name} could not be loaded:`, error instanceof Error ? error.message : error);
    return null;
  }
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const shortDay = (value: Date | string) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
const Unavailable = () => <p className="ds-quiet" role="alert">This couldn’t be loaded. Refresh to try again.</p>;

function Card({ title, icon, href, link, className = '', children }: { title: string; icon: AdminIconName; href?: string; link?: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`ds-card ${className}`}>
      <header className="ds-card-head">
        <h2><AdminIcon name={icon} /> {title}</h2>
        {href && <Link href={href}>{link ?? 'See all'} <AdminIcon name="right" /></Link>}
      </header>
      {children}
    </section>
  );
}

function Tile({ label, value, detail, icon, tint, href, alert = false }: { label: string; value: number | null; detail: string; icon: AdminIconName; tint: string; href: string; alert?: boolean }) {
  return (
    <Link href={href} className="ds-tile" style={{ '--tint': tint } as React.CSSProperties}>
      <span className="ds-tile-icon"><AdminIcon name={icon} /></span>
      <span className="ds-tile-label">{label}</span>
      <strong>{value === null ? '–' : value.toLocaleString('en-GB')}</strong>
      <small className={alert ? 'is-alert' : undefined}>{value === null ? 'Couldn’t be loaded' : detail}</small>
    </Link>
  );
}

function SiteStatus({ site }: { site: SiteVisits }) {
  if (site.tagged) return <span className="ds-status is-good"><AdminIcon name="check" /> Tracking</span>;
  if (site.lastAt) return <span className="ds-status is-warn" title="Visitors arrive from this site, but its link doesn’t have the ?ref= code, so some aren’t counted."><AdminIcon name="alert" /> Link needs its code</span>;
  return <span className="ds-status">No visits yet</span>;
}

type Props = { searchParams: Promise<{ days?: string }> };

export default async function DashboardPage({ searchParams }: Props) {
  const access = await requireAdmin('dashboard');
  const { days } = await searchParams;
  const length = ranges.find(range => String(range) === days) ?? 30;
  const now = new Date();
  const today = londonDay(now);

  const [name, visits, enquiryCounts, newest, queryCounts, queries, clientCounts, clients, requests, projects, open, team, day, reports, apps, connected] = await Promise.all([
    actorName(access),
    part('visitors', visitReport(length)),
    part('enquiry counts', countEnquiries()),
    part('enquiries', listEnquiries('inbox')),
    part('query counts', countQueries(null)),
    part('queries', listQueries('all', null)),
    part('client counts', countClients()),
    part('clients', listClientsForProduct(null, 'active')),
    part('client requests', countOpenRequests()),
    part('projects', listTaskProjects()),
    part('open tasks', listOpenTasks(1000)),
    part('team', listTeamUsers()),
    part('finished tasks', signoffFacts('Admin', 'team')),
    part('sign-off reports', listSignoffs(null, 5)),
    part('product customers', appSummaries()),
    listApps(),
  ]);

  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(now));
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const openQueries = queryCounts && queryCounts.all - queryCounts.completed - queryCounts.cancelled;
  const overdue = open?.filter(task => task.due_date && task.due_date < today) ?? [];
  const dueToday = open?.filter(task => task.due_date === today) ?? [];
  const pressing = [...overdue, ...dueToday];
  const boards = projects?.filter(project => project.total_tasks > 0).sort((a, b) => b.open_tasks - a.open_tasks).slice(0, 6) ?? [];
  const projectNames = new Map(projects?.map(project => [project.id, project.name]));

  // One row a person: anyone with a Tasks login, and anyone tasks are assigned to (the Admin login too).
  const people = team && open && day ? [...new Set([
    ...team.filter(user => user.active && user.role !== 'presentations').map(user => user.name),
    ...open.flatMap(task => task.assignee ?? []),
  ])].map(person => {
    const theirs = open.filter(task => task.assignee === person);
    return {
      person,
      open: theirs.length,
      overdue: theirs.filter(task => task.due_date && task.due_date < today).length,
      done: day.done.filter(task => task.assignee === person).length,
      signedOff: Boolean(reports?.some(report => report.day === today && report.author === person && report.scope === 'mine')),
    };
  }).sort((a, b) => b.open - a.open) : null;

  // The next two weeks: meetings booked with queries, and client payments (late ones stay until paid).
  const coming = queries && clients ? [
    ...queries.filter(query => query.meeting_at && query.stage !== 'cancelled' && new Date(query.meeting_at).getTime() > now.getTime() - 3600000)
      .map(query => ({ key: `m${query.id}`, at: new Date(query.meeting_at!), title: query.company || query.name, detail: `Meeting · ${productName(query.product)}`, when: formatDate(query.meeting_at!), late: false, href: `/admin/queries/${query.id}` })),
    ...clients.filter(client => client.next_payment_at)
      .map(client => { const at = new Date(client.next_payment_at!); return { key: `p${client.id}`, at, title: client.organisation, detail: `Payment · ${productName(client.product_slug)}`, when: shortDay(at), late: londonDay(at) < today, href: `/admin/clients/${client.client_id}` }; }),
  ].filter(item => item.at.getTime() < now.getTime() + 14 * DAY).sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, 5) : null;

  const pipeline = queryCounts ? stages.filter(stage => stage !== 'cancelled').map(stage => ({ stage, count: queryCounts[stage] })) : [];
  const mostInStage = Math.max(1, ...pipeline.map(item => item.count));
  const mostVisits = Math.max(1, ...(visits?.sites.map(site => site.visits) ?? []));
  const change = visits ? visits.total - visits.previous : 0;

  return (
    <div className="ds">
      <div className="admin-head ds-head">
        <div>
          <p className="mono">{now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' })}</p>
          <h1>{greeting}{name === 'Admin' ? '' : `, ${name.split(' ')[0]}`}</h1>
        </div>
        <SignOff leads team={access.kind === 'admin'} />
      </div>

      <div className="ds-tiles">
        <Tile label="Visitors from client sites" value={visits?.total ?? null} detail={`Last ${length} days`} icon="globe" tint="#b3a8ff" href="#visitors" />
        <Tile label="New enquiries" value={enquiryCounts?.new ?? null} detail={`${enquiryCounts?.all ?? 0} in total`} icon="inbox" tint="#ff8fc8" href="/admin/enquiries?status=new" />
        <Tile label="Open queries" value={openQueries} detail={queryCounts?.unread ? `${queryCounts.unread} unread` : 'All read'} icon="queries" tint="#86b4ff" href="/admin/queries" alert={Boolean(queryCounts?.unread)} />
        <Tile label="Active clients" value={clientCounts?.active ?? null} detail={requests ? plural(requests, 'open request') : 'No open requests'} icon="clients" tint="#8fe3b5" href="/admin/clients" alert={Boolean(requests)} />
        <Tile label="Open tasks" value={open?.length ?? null} detail={overdue.length ? `${overdue.length} overdue` : 'None overdue'} icon="tasks" tint="#ffb38a" href="/admin/tasks" alert={overdue.length > 0} />
      </div>

      <div className="ds-grid">
        <section className="ds-card ds-w8" id="visitors">
          <header className="ds-card-head">
            <h2><AdminIcon name="globe" /> Visitors from client websites</h2>
            <nav className="ds-range" aria-label="Period">
              {ranges.map(range => <Link key={range} href={range === 30 ? '/admin' : `/admin?days=${range}`} scroll={false} aria-current={range === length ? 'page' : undefined}>{range} days</Link>)}
            </nav>
          </header>
          {visits ? (
            <>
              <p className="ds-figure">
                <strong>{visits.total.toLocaleString('en-GB')}</strong>
                <span>{plural(visits.total, 'visitor').replace(/^\d+ /, '')}{visits.previous > 0 || visits.total > 0 ? `, ${change === 0 ? 'the same as' : `${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than`} the ${length} days before` : ` in the last ${length} days`}</span>
              </p>
              <VisitsChart days={visits.days} />
            </>
          ) : <Unavailable />}
        </section>

        <Card title="Due now" icon="calendar" href="/admin/tasks" link="Tasks" className="ds-w4">
          {!open ? <Unavailable /> : pressing.length ? (
            <ul className="ds-list">
              {pressing.slice(0, 6).map(task => (
                <li key={task.id}>
                  <Link href={`/admin/tasks?project=${task.project_id}&task=${task.id}`}>
                    <span><b>{task.title}</b><small>{projectNames.get(task.project_id)} · {task.assignee ?? 'Nobody'}</small></span>
                    <em className={task.due_date! < today ? 'is-late' : 'is-today'}>{task.due_date! < today ? 'Overdue' : 'Today'}</em>
                  </Link>
                </li>
              ))}
              {pressing.length > 6 && <li className="ds-more">and {pressing.length - 6} more</li>}
            </ul>
          ) : <p className="ds-quiet">Nothing is due today or overdue.</p>}
        </Card>

        <Card title="Website tracking" icon="external" className="ds-w8 ds-tracking">
          {visits ? (
            <>
              <p className="ds-quiet">Use each site’s own link on our logo in its footer. The code after <code>?ref=</code> tells us which site a visitor came from.</p>
              <ul className="ds-sites" tabIndex={0} aria-label={`${visits.sites.length} websites`}>
                {visits.sites.map(site => (
                  <li key={site.code}>
                    <span className="ds-site-name"><b>{site.name}</b><small><a href={site.url} target="_blank" rel="noopener noreferrer">{site.host}</a></small></span>
                    <span className="ds-site-bar"><i aria-hidden="true"><b style={{ width: `${(site.visits / mostVisits) * 100}%` }} /></i><strong>{site.visits}<span className="visually-hidden"> visitors in {length} days</span></strong></span>
                    <span className="ds-site-status"><SiteStatus site={site} />{site.lastAt && <small>Last visit {shortDay(site.lastAt)}</small>}</span>
                    <span className="ds-site-tools">
                      <CopyLink url={`${SITE}/?ref=${site.code}`} name={site.name} />
                      {site.addedId && <form action={removeSiteAction}><input type="hidden" name="id" value={site.addedId} /><button type="submit" className="tk-icon-button" aria-label={`Take ${site.name} off the list`} title="Take off the list"><AdminIcon name="close" /></button></form>}
                    </span>
                  </li>
                ))}
              </ul>
              <AddSite />
            </>
          ) : <Unavailable />}
        </Card>

        <div className="ds-w4 ds-stack">
          <Card title="Other websites" icon="external">
            {!visits ? <Unavailable /> : visits.others.length ? (
              <ul className="ds-rows">{visits.others.map(site => <li key={site.host}><span>{site.host}</span><b>{site.visits}</b></li>)}</ul>
            ) : <p className="ds-quiet">Visitors from search engines, social media and anywhere else will be listed here.</p>}
          </Card>
          <Card title="Coming up" icon="calendar">
            {!coming ? <Unavailable /> : coming.length ? (
              <ul className="ds-list">
                {coming.map(item => <li key={item.key}><Link href={item.href}><span><b>{item.title}</b><small>{item.detail}</small></span><em className={item.late ? 'is-late' : undefined}>{item.late ? `Late, ${item.when}` : item.when}</em></Link></li>)}
              </ul>
            ) : <p className="ds-quiet">No meetings or client payments in the next two weeks.</p>}
          </Card>
          <Card title="Sign-off reports" icon="signoff" href="/admin/tasks/reports">
            {!reports ? <Unavailable /> : reports.length ? (
              <ul className="ds-list ds-reports">
                {reports.slice(0, 3).map(report => (
                  <li key={report.id}><Link href={`/admin/tasks/reports#report-${report.id}`}><span><b>{report.scope === 'team' ? 'Whole team' : report.author}</b><small>{report.summary}</small></span><em>{report.day === today ? 'Today' : shortDay(`${report.day}T12:00:00Z`)}</em></Link></li>
                ))}
              </ul>
            ) : <p className="ds-quiet">Reports appear here once someone presses Sign off at the end of the day.</p>}
          </Card>
        </div>

        <Card title="Projects" icon="tasks" href="/admin/tasks" link="Tasks" className="ds-w6">
          {!projects ? <Unavailable /> : boards.length ? (
            <ul className="ds-projects">
              {boards.map(project => {
                const done = project.total_tasks - project.open_tasks;
                return (
                  <li key={project.id}>
                    <Link href={`/admin/tasks?project=${project.id}`} style={{ '--swatch': project.colour } as React.CSSProperties}>
                      <span className="ds-project-name"><b>{project.name}</b>{project.owner ? <span className="tk-avatar" title={`${project.owner} looks after this`}>{initials(project.owner)}</span> : !project.is_inbox && <small>No owner</small>}</span>
                      <span className="ds-progress" aria-hidden="true"><i style={{ width: `${(done / project.total_tasks) * 100}%` }} /></span>
                      <small>{done} of {project.total_tasks} done</small>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="ds-quiet">No projects with tasks yet.</p>}
        </Card>

        <Card title="Team today" icon="users" href="/admin/tasks/reports" link="Reports" className="ds-w6">
          {!people ? <Unavailable /> : people.length ? (
            <div className="ds-scroll">
              <table className="ds-team">
                <thead><tr><th scope="col">Person</th><th scope="col">Open</th><th scope="col">Overdue</th><th scope="col">Done today</th><th scope="col">Signed off</th></tr></thead>
                <tbody>
                  {people.map(row => (
                    <tr key={row.person}>
                      <th scope="row"><span className="tk-avatar" aria-hidden="true">{initials(row.person)}</span> {row.person}</th>
                      <td>{row.open}</td><td className={row.overdue ? 'is-late' : undefined}>{row.overdue}</td><td>{row.done}</td>
                      <td>{row.signedOff ? <span className="ds-status is-good"><AdminIcon name="check" /> Yes</span> : <span className="ds-status">Not yet</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="ds-quiet">Nobody has tasks yet.</p>}
        </Card>

        <Card title="Connected products" icon="products" href="/admin/api-keys" link="API keys" className="ds-w12">
          {!apps ? <Unavailable /> : (
            <ul className="ds-apps">
              {connected.map(app => {
                const summary = apps.get(app.slug);
                return (
                  <li key={app.slug}>
                    <Link href={`/admin/clients/apps/${app.slug}`}>
                      <b>{app.name}</b>
                      {summary?.total ? (
                        <>
                          <span><strong>{summary.byStatus.active}</strong> active</span>
                          <span><strong>{summary.byStatus.trial}</strong> on trial</span>
                          <span className={summary.byStatus.past_due ? 'is-late' : undefined}><strong>{summary.byStatus.past_due}</strong> with a payment due</span>
                          <span><strong>{moneyList(summary.paid30)}</strong> paid in 30 days</span>
                        </>
                      ) : <span>Not connected yet</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title="Latest enquiries" icon="inbox" href="/admin/enquiries" className="ds-w6">
          {!newest ? <Unavailable /> : newest.length ? (
            <ul className="ds-list">
              {newest.slice(0, 4).map(enquiry => (
                <li key={enquiry.id}><Link href={`/admin/enquiries/${enquiry.id}`}><span><b>{enquiry.name}</b><small>{enquiry.product ? productName(enquiry.product) : enquiry.topic || 'Project enquiry'}</small></span><em className={enquiry.status === 'new' ? 'is-new' : undefined}>{enquiry.status === 'new' ? 'New' : shortDay(enquiry.created_at)}</em></Link></li>
              ))}
            </ul>
          ) : <p className="ds-quiet">The inbox is empty.</p>}
        </Card>

        <Card title="Product queries" icon="queries" href="/admin/queries" className="ds-w6">
          {!queryCounts ? <Unavailable /> : (
            <ul className="ds-pipeline">
              {pipeline.map(({ stage, count }) => (
                <li key={stage}><Link href={`/admin/queries?stage=${stage}`}><span>{stageLabel[stage]}</span><i aria-hidden="true"><b style={{ width: `${(count / mostInStage) * 100}%` }} /></i><strong>{count}</strong></Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
