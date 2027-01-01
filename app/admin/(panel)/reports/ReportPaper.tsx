import { money } from '../money';
import { dayText, exactMoney, fullDay, totals, type ReportColumns, type ReportLine } from '@/lib/report-sums';

// The report as the client gets it: a white A4 page, on screen and in the PDF (reports.css has the print
// rules). Nothing here is for the team only.

type Props = { project: string; client: string; period: string; today: string; lines: ReportLine[]; columns: ReportColumns; rate: number | null; currency: string };

export default function ReportPaper({ project, client, period, today, lines, columns, rate, currency }: Props) {
  const sum = totals(lines);
  const before = 2 + (columns.people ? 1 : 0);
  return (
    <article className="wr-paper" aria-label="The report">
      <header className="wr-head">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/assets/squaberry-logo-light.svg" alt="Squaberry" width="150" height="35" />
        <p>{fullDay(today)}</p>
      </header>

      <h2>{project}</h2>
      <p className="wr-sub">Work completed{period ? `, ${period}` : ''}{client && <><br />Prepared for {client}</>}</p>

      <dl className="wr-figures">
        <div><dt>{lines.length === 1 ? 'Task finished' : 'Tasks finished'}</dt><dd>{lines.length}</dd></div>
        {columns.hours && <div><dt>{sum.hours === 1 ? 'Hour' : 'Hours'}</dt><dd>{sum.hours}</dd></div>}
        {columns.cost && <div><dt>Total{rate !== null && columns.hours ? ` at ${money(rate, currency)} an hour` : ''}</dt><dd>{exactMoney(sum.amount, currency)}</dd></div>}
      </dl>

      <table>
        <thead>
          <tr>
            <th scope="col">Finished</th>
            <th scope="col">Work done</th>
            {columns.people && <th scope="col">Who</th>}
            {columns.hours && <th scope="col" className="is-number">Hours</th>}
            {columns.cost && <th scope="col" className="is-number">Amount</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map(line => (
            <tr key={line.id}>
              <td className="wr-day">{dayText(line.day)}</td>
              <td><strong>{line.title}</strong>{columns.notes && line.notes && <p>{line.notes}</p>}</td>
              {columns.people && <td>{line.person}</td>}
              {columns.hours && <td className="is-number">{line.hours ?? '–'}</td>}
              {columns.cost && <td className="is-number">{line.amount === null ? '–' : exactMoney(line.amount, currency)}</td>}
            </tr>
          ))}
          {(columns.hours || columns.cost) && (
            <tr className="wr-total">
              <th scope="row" colSpan={before}>Total</th>
              {columns.hours && <td className="is-number">{sum.hours}</td>}
              {columns.cost && <td className="is-number">{exactMoney(sum.amount, currency)}</td>}
            </tr>
          )}
        </tbody>
      </table>

      <footer className="wr-foot">
        <p>A summary of the work done. {columns.cost ? 'Your invoice comes separately.' : ''}</p>
        <p>hello@squaberry.co.uk · squaberry.co.uk</p>
      </footer>
    </article>
  );
}
