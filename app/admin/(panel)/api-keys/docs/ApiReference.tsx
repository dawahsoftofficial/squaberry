'use client';

import { Fragment, useEffect, useId, useState } from 'react';
import AdminIcon from '../../AdminIcon';
import { CopyText } from '../KeyTools';
import { API_BASE, operations, type ApiOperation, type ApiSchema } from '@/lib/openapi';

// The requests part of the documentation: each one opens to its fields, code, answers and "Try it". The key
// typed for trying is kept in this page's memory only.

const languages = ['cURL', 'Node', 'PHP', 'Python'] as const;
type Language = (typeof languages)[number];

const pretty = (value: unknown) => JSON.stringify(value, null, 2);
const exampleOf = (operation: ApiOperation) => (operation.parameters ?? []).reduce((path, item) => path.replace(`{${item.name}}`, item.example), operation.path);

function sample(operation: ApiOperation, language: Language): string {
  const url = `${API_BASE}${exampleOf(operation)}`;
  const body = operation.body ? pretty(operation.body.example) : '';
  if (operation.byLink) {
    // The secret is in the address, so there is no key to send.
    const withHeader = body ? { cURL: '-H "Content-Type: application/json"', Node: "\n  headers: { 'Content-Type': 'application/json' }," } : { cURL: '', Node: '' };
    if (language === 'cURL') return [`curl${body ? ' -X POST' : ''} ${url}`, ...(body ? [`  ${withHeader.cURL}`, `  -d '${body}'`] : [])].join(' \\\n');
    if (language === 'Node') return body ? `const response = await fetch('${url}', {\n  method: 'POST',${withHeader.Node}\n  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),\n});\nconsole.log(response.status, await response.json());` : `const response = await fetch('${url}');\nconsole.log(await response.text());`;
    if (language === 'PHP') return body ? `$request = curl_init('${url}');\ncurl_setopt_array($request, [\n    CURLOPT_RETURNTRANSFER => true,\n    CURLOPT_POST => true,\n    CURLOPT_HTTPHEADER => ['Content-Type: application/json'],\n    CURLOPT_POSTFIELDS => <<<'JSON'\n${body}\nJSON,\n]);\n$answer = json_decode(curl_exec($request), true);` : `echo file_get_contents('${url}');`;
    return body ? `import requests\n\nresponse = requests.post(\n    "${url}",\n    json=${body.replace(/\btrue\b/g, 'True').replace(/\n/g, '\n    ')},\n    timeout=15,\n)\nprint(response.status_code, response.json())` : `import requests\n\nprint(requests.get("${url}", timeout=15).text)`;
  }
  const inside = (text: string, spaces: number) => text.replace(/\n/g, `\n${' '.repeat(spaces)}`);
  if (language === 'cURL') {
    return [`curl${operation.method === 'GET' ? '' : ` -X ${operation.method}`} ${url}`, '  -H "Authorization: Bearer $SQUABERRY_API_KEY"', ...(body ? ['  -H "Content-Type: application/json"', `  -d '${body}'`] : [])].join(' \\\n');
  }
  if (language === 'Node') {
    return `const response = await fetch('${url}', {${operation.method === 'GET' ? '' : `\n  method: '${operation.method}',`}
  headers: {
    Authorization: \`Bearer \${process.env.SQUABERRY_API_KEY}\`,${body ? "\n    'Content-Type': 'application/json'," : ''}
  },${body ? `\n  body: JSON.stringify(${inside(body, 2)}),` : ''}
});
console.log(response.status, await response.json());`;
  }
  if (language === 'PHP') {
    return `$request = curl_init('${url}');
curl_setopt_array($request, [
    CURLOPT_RETURNTRANSFER => true,${operation.method === 'GET' ? '' : `\n    CURLOPT_CUSTOMREQUEST => '${operation.method}',`}
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . getenv('SQUABERRY_API_KEY'),${body ? "\n        'Content-Type: application/json'," : ''}
    ],${body ? `\n    CURLOPT_POSTFIELDS => <<<'JSON'\n${body}\nJSON,` : ''}
]);
$answer = json_decode(curl_exec($request), true);
$status = curl_getinfo($request, CURLINFO_RESPONSE_CODE);`;
  }
  return `import os, requests

response = requests.${operation.method.toLowerCase()}(
    "${url}",
    headers={"Authorization": f"Bearer {os.environ['SQUABERRY_API_KEY']}"},${body ? `\n    json=${inside(body.replace(/\btrue\b/g, 'True').replace(/\bfalse\b/g, 'False').replace(/\bnull\b/g, 'None'), 4)},` : ''}
    timeout=15,
)
print(response.status_code, response.json())`;
}

/** Colours the names, text and numbers in JSON. Anything else is shown as it is. */
function Json({ text }: { text: string }) {
  const parts = text.split(/("(?:\\.|[^"\\])*"(?:\s*:)?|-?\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b)/g);
  return <>{parts.map((part, index) => (index % 2 ? <span key={index} className={/:$/.test(part) ? 'is-name' : part.startsWith('"') ? 'is-text' : 'is-value'}>{part}</span> : <Fragment key={index}>{part}</Fragment>))}</>;
}

function Code({ text, json = false, label }: { text: string; json?: boolean; label: string }) {
  return (
    <div className="doc-code">
      <CopyText text={text} label="Copy" name={`Copy: ${label}`} />
      <pre tabIndex={0} aria-label={label}>{json ? <Json text={text} /> : text}</pre>
    </div>
  );
}

const typeOf = (field: ApiSchema) => (field.type === 'array' ? 'list' : field.format?.startsWith('date') ? 'date' : field.format === 'email' ? 'email' : field.format === 'uri' ? 'web address' : field.type === 'integer' ? 'whole number' : field.type === 'number' ? 'number' : field.type === 'boolean' ? 'true or false' : field.type === 'object' ? 'object' : 'text');

export function Fields({ schema, open = false }: { schema: ApiSchema; open?: boolean }) {
  return (
    <ul className="doc-fields">
      {Object.entries(schema.properties ?? {}).map(([name, field]) => {
        const inner = field.items ?? field;
        const limits = [field.maxLength && `up to ${field.maxLength} characters`, field.maxItems && `up to ${field.maxItems}`, field.default && `${field.default} if left out`].filter(Boolean).join(', ');
        return (
          <li key={name}>
            <p><code>{name}</code> <span>{typeOf(field)}</span>{schema.required?.includes(name) && <b>needed</b>}</p>
            {(field.description || limits) && <p className="doc-about">{field.description}{limits && <small>{field.description ? ' ' : ''}({limits})</small>}</p>}
            {field.enum && <p className="doc-enum">{field.enum.map(value => <code key={value}>{value}</code>)}</p>}
            {field.examples && !field.enum && <p className="doc-about">Example: <code>{String(field.examples[0])}</code></p>}
            {inner.properties && <details className="doc-inner" open={open}><summary>{field.type === 'array' ? 'Fields of each one' : 'Its fields'}</summary><Fields schema={inner} /></details>}
          </li>
        );
      })}
    </ul>
  );
}

const statusTone = (status: string | number) => (Number(status) < 300 ? 'is-good' : Number(status) < 500 ? 'is-warn' : 'is-bad');

function TryIt({ operation, apiKey, setApiKey }: { operation: ApiOperation; apiKey: string; setApiKey: (key: string) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [body, setBody] = useState(operation.body ? pretty(operation.body.example) : '');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{ status: number; time: number; text: string } | null>(null);
  const [error, setError] = useState('');
  const id = useId();
  async function send() {
    setError('');
    setAnswer(null);
    if (operation.body) {
      try { JSON.parse(body); } catch { setError('The body isn’t valid JSON. Check for a missing comma or quote.'); return; }
    }
    setBusy(true);
    const started = performance.now();
    try {
      const path = (operation.parameters ?? []).reduce((text, item) => text.replace(`{${item.name}}`, encodeURIComponent(values[item.name] ?? '')), operation.path);
      const response = await fetch(`/api/v1${path}`, { method: operation.method, headers: { ...(operation.byLink ? {} : { Authorization: `Bearer ${apiKey.trim()}` }), ...(operation.body ? { 'Content-Type': 'application/json' } : {}) }, body: operation.body ? body : undefined });
      const text = await response.text();
      let shown = text;
      try { shown = pretty(JSON.parse(text)); } catch { /* not JSON */ }
      setAnswer({ status: response.status, time: Math.round(performance.now() - started), text: shown });
    } catch {
      setError('The request couldn’t be sent. Check that the key has no spaces or odd characters in it, and your connection.');
    }
    setBusy(false);
  }
  return (
    <form className="doc-try" onSubmit={event => { event.preventDefault(); void send(); }}>
      {operation.method !== 'GET' && <p className="ak-once"><AdminIcon name="alert" /> <span>{operation.method === 'DELETE' ? 'This is the real system: it deletes the account you name, for good.' : `This is the real system: what you send is saved, and shows ${operation.group === 'tasks' ? 'on that project’s board' : 'under Clients'}.`}</span></p>}
      {!operation.byLink && <div className="field">
        <label htmlFor={`${id}-key`}>API key</label>
        <input id={`${id}-key`} type="password" value={apiKey} required autoComplete="off" spellCheck={false} placeholder="sqk_…" onChange={event => setApiKey(event.target.value)} />
        <p className="field-hint">Used for these requests only. It isn’t saved, and it’s gone when you leave this page.</p>
      </div>}
      {operation.parameters?.map(item => (
        <div className="field" key={item.name}>
          <label htmlFor={`${id}-${item.name}`}>{item.name}</label>
          <input id={`${id}-${item.name}`} value={values[item.name] ?? ''} required maxLength={100} autoComplete="off" placeholder={item.example} onChange={event => setValues({ ...values, [item.name]: event.target.value })} />
        </div>
      ))}
      {operation.body && (
        <div className="field">
          <label htmlFor={`${id}-body`}>Body</label>
          <textarea id={`${id}-body`} className="doc-editor" value={body} rows={14} spellCheck={false} onChange={event => setBody(event.target.value)} />
        </div>
      )}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className={operation.method === 'DELETE' ? 'admin-button is-small is-danger' : 'button is-small'} disabled={busy}>{busy ? 'Sending…' : operation.method === 'DELETE' ? 'Delete the account' : 'Send request'}</button>
      <div role="status">
        {answer && (
          <div className="doc-answer">
            <p><span className={`doc-status ${statusTone(answer.status)}`}>{answer.status}</span> in {answer.time} ms</p>
            <Code text={answer.text} json label="The answer" />
          </div>
        )}
      </div>
    </form>
  );
}

function Operation({ operation, open, onToggle, language, setLanguage, apiKey, setApiKey }: { operation: ApiOperation; open: boolean; onToggle: () => void; language: Language; setLanguage: (language: Language) => void; apiKey: string; setApiKey: (key: string) => void }) {
  const [trying, setTrying] = useState(false);
  const statuses = Object.keys(operation.responses);
  const [status, setStatus] = useState(statuses[0]);
  const method = operation.method.toLowerCase();
  return (
    <article id={operation.id} className={`ds-card doc-op is-${method}`}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={`${operation.id}-body`} onClick={onToggle}>
          <span className={`doc-method is-${method}`}>{operation.method}</span>
          <code>{operation.path}</code>
          <span className="doc-summary">{operation.summary}</span>
          <AdminIcon name="down" />
        </button>
      </h3>
      <div id={`${operation.id}-body`} className="doc-op-body" hidden={!open}>
        <p className="doc-lead">{operation.description}</p>
        <div className="doc-columns">
          <div>
            {operation.parameters && (
              <>
                <h4>In the address</h4>
                <ul className="doc-fields">{operation.parameters.map(item => <li key={item.name}><p><code>{item.name}</code> <span>text</span><b>needed</b></p><p className="doc-about">{item.description}</p></li>)}</ul>
              </>
            )}
            {operation.body && <><h4>Body</h4><Fields schema={operation.body.schema} open /></>}
            {!operation.parameters && !operation.body && <><h4>Body</h4><p className="doc-about">Nothing to send, only the key.</p></>}
          </div>
          <div>
            <div className="doc-pick">
              <h4>Request</h4>
              <div role="group" aria-label="Language">{languages.map(item => <button key={item} type="button" aria-pressed={language === item} onClick={() => setLanguage(item)}>{item}</button>)}</div>
            </div>
            <Code text={sample(operation, language)} label={`${operation.summary} in ${language}`} />
            <div className="doc-pick">
              <h4>Answers</h4>
              <div role="group" aria-label="Answer">{statuses.map(item => <button key={item} type="button" aria-pressed={status === item} onClick={() => setStatus(item)}><i className={`doc-dot ${statusTone(item)}`} aria-hidden="true" />{item}</button>)}</div>
            </div>
            <p className="doc-about">{operation.responses[status].description}</p>
            <Code text={typeof operation.responses[status].example === 'string' ? String(operation.responses[status].example) : pretty(operation.responses[status].example)} json label={`Example ${status} answer`} />
          </div>
        </div>
        <div className="doc-try-bar">
          <button type="button" className="admin-button is-small" aria-expanded={trying} onClick={() => setTrying(!trying)}>{trying ? 'Close' : 'Try it'}</button>
        </div>
        {trying && <TryIt operation={operation} apiKey={apiKey} setApiKey={setApiKey} />}
      </div>
    </article>
  );
}

export default function ApiReference() {
  const [open, setOpen] = useState<string[]>(['save-accounts']);
  const [language, setLanguage] = useState<Language>('cURL');
  const [apiKey, setApiKey] = useState('');

  // A link to a request or an object opens it.
  useEffect(() => {
    const show = () => {
      const id = window.location.hash.slice(1);
      if (operations.some(operation => operation.id === id)) setOpen(current => (current.includes(id) ? current : [...current, id]));
      const target = document.getElementById(id);
      if (target instanceof HTMLDetailsElement) target.open = true;
    };
    show();
    window.addEventListener('hashchange', show);
    return () => window.removeEventListener('hashchange', show);
  }, []);

  return (
    <section aria-labelledby="doc-requests">
      <h2 id="doc-requests" className="doc-heading">Requests</h2>
      {operations.map((operation, index) => (
        <Fragment key={operation.id}>
        {operation.group !== operations[index - 1]?.group && <h3 className="doc-group">{operation.group === 'tasks' ? 'Importing tasks' : 'Customers and payments'}</h3>}
        <Operation key={operation.id} operation={operation} open={open.includes(operation.id)} language={language} setLanguage={setLanguage} apiKey={apiKey} setApiKey={setApiKey}
          onToggle={() => setOpen(current => (current.includes(operation.id) ? current.filter(id => id !== operation.id) : [...current, operation.id]))} />
        </Fragment>
      ))}
    </section>
  );
}
