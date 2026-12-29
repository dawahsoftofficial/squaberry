'use client';

import { useState } from 'react';

// Visitors a day from clients' websites, as bars. Point at (or tap) a day for its number and top sites;
// the same figures are in the table under it.

export type VisitDay = { day: string; visits: number; top: { name: string; visits: number }[] };

const label = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
const short = (day: string) => label(day, { day: 'numeric', month: 'short' });

/** The top of the scale: a round number that halves cleanly, so the grid lines are whole visitors. */
function ceiling(most: number) {
  if (most <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(most));
  return [1, 2, 4, 6, 8, 10].map(step => step * size).find(value => value >= most && value % 2 === 0) ?? most;
}

export default function VisitsChart({ days }: { days: VisitDay[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = ceiling(Math.max(...days.map(day => day.visits)));
  const every = Math.ceil(days.length / 6);
  const point = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(days.length - 1, Math.floor(((event.clientX - box.left) / box.width) * days.length))));
  };
  const shown = active === null ? null : days[active];
  return (
    <div className="vc">
      <div className="vc-plot">
        {[top, top / 2, 0].map(value => <span key={value} className="vc-line" style={{ bottom: `${(value / top) * 100}%` }}><i>{value}</i></span>)}
        <div className="vc-bars" aria-hidden="true" onPointerMove={point} onPointerDown={point} onPointerLeave={() => setActive(null)}>
          {days.map((day, index) => (
            <span key={day.day} className={active === index ? 'is-active' : undefined}>
              {day.visits > 0 && <i style={{ height: `${(day.visits / top) * 100}%` }} />}
            </span>
          ))}
        </div>
        {shown && active !== null && (
          <div className="vc-tip" style={{ left: `${Math.max(14, Math.min(86, ((active + 0.5) / days.length) * 100))}%` }}>
            <small>{label(shown.day, { weekday: 'short', day: 'numeric', month: 'short' })}</small>
            <strong>{shown.visits} {shown.visits === 1 ? 'visitor' : 'visitors'}</strong>
            {shown.top.map(site => <span key={site.name}>{site.name} <b>{site.visits}</b></span>)}
          </div>
        )}
      </div>
      <div className="vc-days" aria-hidden="true">
        {days.map((day, index) => {
          const back = days.length - 1 - index;
          // On a phone only every other date fits.
          return <span key={day.day} className={(back / every) % 2 === 0 ? undefined : 'is-minor'}>{back % every === 0 ? short(day.day) : ''}</span>;
        })}
      </div>
      <details className="vc-table">
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th scope="col">Day</th><th scope="col">Visitors</th><th scope="col">Top sites</th></tr></thead>
          <tbody>
            {[...days].reverse().filter(day => day.visits > 0).map(day => (
              <tr key={day.day}><td>{short(day.day)}</td><td>{day.visits}</td><td>{day.top.map(site => `${site.name} (${site.visits})`).join(', ')}</td></tr>
            ))}
            {days.every(day => !day.visits) && <tr><td colSpan={3}>No visitors in these {days.length} days.</td></tr>}
          </tbody>
        </table>
      </details>
    </div>
  );
}
