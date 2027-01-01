import type { Metadata } from 'next';
import Link from 'next/link';
import AdminIcon from '../../AdminIcon';
import ApiTabs from '../ApiTabs';
import { CopyText } from '../KeyTools';
import ApiReference, { Fields } from './ApiReference';
import { apiGuide } from '@/lib/api-guide';
import { requireAdmin } from '@/lib/auth';
import { accountSchema, API_BASE, invoiceSchema, operations, taskSchema, userSchema } from '@/lib/openapi';

export const metadata: Metadata = { title: 'API documentation' };

const objects = [
  { id: 'account', schema: accountSchema },
  { id: 'user', schema: userSchema },
  { id: 'invoice', schema: invoiceSchema },
  { id: 'task', schema: taskSchema },
];

/** A Swagger-style reference, drawn from lib/openapi.ts. */
export default async function ApiDocsPage() {
  await requireAdmin('api_keys');
  return (
    <>
      <ApiTabs current="docs" />
      <div className="admin-head">
        <div>
          <p className="mono">Squaberry API · version 1</p>
          <h1>Documentation</h1>
        </div>
        <div className="ak-tools">
          <CopyText text={apiGuide()} label="Copy the guide" />
          <a className="ds-copy" href="/admin/api-keys/openapi.json" download><AdminIcon name="download" /> OpenAPI file</a>
        </div>
      </div>

      <div className="doc-layout">
        <nav className="doc-nav" aria-label="On this page">
          <a href="#start">Getting started</a>
          <p>Requests</p>
          {operations.map(operation => <a key={operation.id} href={`#${operation.id}`}><span className={`doc-method is-${operation.method.toLowerCase()}`}>{operation.method}</span> {operation.summary}</a>)}
          <p>Objects</p>
          {objects.map(({ id, schema }) => <a key={id} href={`#${id}`}>{schema.title}</a>)}
          <p>Good to know</p>
          <a href="#when">When to send</a>
          <a href="#limits">Limits and errors</a>
        </nav>

        <div className="doc-body">
          <section id="start" className="ds-card doc-start">
            <h2>Getting started</h2>
            <p><b>Customers and payments:</b> a product’s server sends its customers, plans and payments here, and they show under Clients. It’s one way: nothing is sent back, and nothing changes in the product.</p>
            <p><b>Importing tasks:</b> each project has its own import link, which needs no key. Give it to an AI thread to add the work it has done, with the hours. <Link href="/admin/api-keys/tasks">Get a project’s link</Link>.</p>
            <dl>
              <div><dt>Address</dt><dd><code>{API_BASE}</code> <CopyText text={API_BASE} label="Copy" name="Copy the address" /></dd></div>
              <div><dt>Sign in</dt><dd>For customers, send the key with every request: <code>Authorization: Bearer sqk_…</code> For tasks, the link is enough.</dd></div>
              <div><dt>Format</dt><dd>JSON both ways. Money is a whole number of pence, so £29.00 is <code>2900</code>. Dates look like <code>2026-12-30</code> or <code>2026-12-30T09:00:00Z</code>.</dd></div>
            </dl>
            <p className="ak-once"><AdminIcon name="lock" /> <span>Call it from a server only. A key in a website’s front end, an app or git can be read by anyone. Never send passwords, tokens or card details.</span></p>
          </section>

          <ApiReference />

          <section aria-labelledby="doc-objects">
            <h2 id="doc-objects" className="doc-heading">Objects</h2>
            {objects.map(({ id, schema }) => (
              <details key={id} id={id} className="ds-card doc-object">
                <summary><b>{schema.title}</b><span>{schema.description}</span></summary>
                <Fields schema={schema} />
              </details>
            ))}
          </section>

          <section id="when" className="ds-card doc-text">
            <h2>When to send customers</h2>
            <ol>
              <li><b>Once at the start:</b> every account you already have, with its people and past invoices, 100 at a time.</li>
              <li><b>On every change:</b> a sign-up, plan change, payment, failed payment or cancellation. Send it after the change is saved, in the background, so a failure never holds up a customer.</li>
              <li><b>Once a night:</b> every account again, to catch anything that was missed.</li>
            </ol>
          </section>

          <section id="limits" className="ds-card doc-text">
            <h2>Limits and errors</h2>
            <ul>
              <li><b>Limits:</b> 100 accounts or 200 tasks and 900 KB a request. 3,000 requests an hour for each key, and 300 for each import link.</li>
              <li><b>400, 413 and 422</b> mean the request needs fixing. The answer says what’s wrong.</li>
              <li><b>401</b> means the key is missing, wrong or switched off. <b>404</b> means the import link is.</li>
              <li><b>429, or anything from 500 up,</b> means try the same request again later. Repeats are safe.</li>
              <li><b>200 can still list problems.</b> Accounts and tasks with a mistake are skipped, so check <code>problems</code> and log it.</li>
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
