import 'server-only';
import { isSecretFile, secretLine } from './drive-rules';

// Reads our projects on GitHub for the office's receptionist (GITHUB_TOKEN, a read-only key). Every request
// here is a GET, only to the projects the key can see, and anything that looks like a password or key is
// taken out before it goes anywhere. Never add a request that writes.

const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const FRESH = 5 * 60 * 1000;

/** A problem worth telling the receptionist about in words. */
export class GitHubError extends Error {}
export const gitHubReady = () => Boolean(process.env.GITHUB_TOKEN);

async function read<T>(path: string): Promise<T> {
  if (!gitHubReady()) throw new GitHubError('GitHub isn’t connected yet: GITHUB_TOKEN is missing on the server.');
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'office-reception' },
      cache: 'no-store', signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new GitHubError('GitHub couldn’t be reached.');
  }
  if (response.ok) return (await response.json()) as T;
  if (response.status === 401) throw new GitHubError('GitHub didn’t accept the key (GITHUB_TOKEN). It may have run out.');
  if (response.status === 404) throw new GitHubError('Not found on GitHub (or the key can’t see it).');
  if (response.status === 409) throw new GitHubError('This project is empty.');
  if (response.status === 403 || response.status === 429) throw new GitHubError('GitHub refused that: the key isn’t allowed to read it, or there were too many requests in a short time.');
  throw new GitHubError(`GitHub answered with an error (${response.status}).`);
}

type ApiRepo = { full_name: string; name: string; description: string | null; language: string | null; pushed_at: string | null; archived: boolean; default_branch: string };
export type Repo = { name: string; full: string; about: string; language: string; pushed: string; branch: string };

let kept: { at: number; list: Repo[] } | null = null;
/** Every project the key can see, latest work first. */
export async function listRepos(): Promise<Repo[]> {
  if (kept && Date.now() - kept.at < FRESH) return kept.list;
  const list: Repo[] = [];
  for (let page = 1; page <= 5; page++) {
    const found = await read<ApiRepo[]>(`/user/repos?per_page=100&sort=pushed&page=${page}`);
    list.push(...found.filter(repo => !repo.archived).map(repo => ({ name: repo.name, full: repo.full_name, about: (repo.description ?? '').slice(0, 160), language: repo.language ?? '', pushed: (repo.pushed_at ?? '').slice(0, 10), branch: repo.default_branch })));
    if (found.length < 100) break;
  }
  kept = { at: Date.now(), list };
  return list;
}

async function findRepo(name: string): Promise<Repo> {
  const wanted = name.trim().toLowerCase(), repo = (await listRepos()).find(item => item.name.toLowerCase() === wanted || item.full.toLowerCase() === wanted);
  if (!repo) throw new GitHubError(`There is no project called “${name.slice(0, 80)}”. Use a name from the list.`);
  return repo;
}
const at = (path: string) => path.split('/').filter(part => part && part !== '.' && part !== '..').map(encodeURIComponent).join('/');
const pathOf = (repo: Repo) => `/repos/${at(repo.full)}`;
const firstLine = (text: string) => text.split('\n')[0].slice(0, 200);

/** Text without anything that looks like a password or key. */
function safe(text: string): string {
  let inKey = false;
  return text.split('\n').map(line => {
    if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(line)) inKey = true;
    const hide = inKey || secretLine(line) > 0;
    if (/-----END [A-Z ]*PRIVATE KEY/.test(line)) inKey = false;
    return hide ? '[hidden: looks like a password or key]' : line.slice(0, 600);
  }).join('\n');
}

type Tree = { tree: { path: string; type: string; size?: number }[]; truncated: boolean };
const trees = new Map<string, { at: number; tree: Tree }>();
async function treeOf(repo: Repo): Promise<Tree> {
  const have = trees.get(repo.full);
  if (have && Date.now() - have.at < FRESH) return have.tree;
  const tree = await read<Tree>(`${pathOf(repo)}/git/trees/${encodeURIComponent(repo.branch)}?recursive=1`);
  if (trees.size > 20) trees.clear();
  trees.set(repo.full, { at: Date.now(), tree });
  return tree;
}
const noise = /(^|\/)(node_modules|vendor|dist|build|\.next|\.git|Pods)\//;

async function fileText(repo: Repo, path: string): Promise<string> {
  if (isSecretFile(path)) throw new GitHubError('That file holds passwords or keys, so it stays closed.');
  const file = await read<{ type?: string; size: number; content?: string; encoding?: string }>(`${pathOf(repo)}/contents/${at(path)}?ref=${encodeURIComponent(repo.branch)}`);
  if (Array.isArray(file) || file.type !== 'file') throw new GitHubError('That’s a folder, not a file.');
  if (file.encoding !== 'base64' || !file.content) throw new GitHubError('That file is too big to read here.');
  const bytes = Buffer.from(file.content, 'base64');
  if (bytes.subarray(0, 8000).includes(0)) throw new GitHubError('That file isn’t text.');
  return bytes.toString('utf8');
}

/** A first look: what the project is, its README and top folders, and the latest work. */
export async function overview(name: string): Promise<string> {
  const repo = await findRepo(name), tree = await treeOf(repo);
  const readme = tree.tree.find(item => /^readme(\.\w+)?$/i.test(item.path));
  const [about, recent] = await Promise.all([readme ? fileText(repo, readme.path).catch(() => '') : '', recentWork(name).catch(() => '')]);
  const manifest = tree.tree.find(item => /^(package\.json|composer\.json|pubspec\.yaml|requirements\.txt)$/.test(item.path));
  const parts = manifest ? await fileText(repo, manifest.path).catch(() => '') : '';
  return [`${repo.full} (${repo.language || 'no main language'}), main branch ${repo.branch}, last change ${repo.pushed}. ${repo.about}`, `Top level: ${tree.tree.filter(item => !item.path.includes('/')).map(item => item.path + (item.type === 'tree' ? '/' : '')).join(', ')}`,
    manifest ? `${manifest.path}:\n${safe(parts).slice(0, 4000)}` : '', readme ? `${readme.path}:\n${safe(about).slice(0, 6000)}` : 'No README.', recent].filter(Boolean).join('\n\n');
}

/** File paths, optionally only those with some words in them. */
export async function listFiles(name: string, words: string): Promise<string> {
  const repo = await findRepo(name), { tree, truncated } = await treeOf(repo), want = words.toLowerCase().split(/\s+/).filter(Boolean);
  const files = tree.filter(item => item.type === 'blob' && !noise.test(item.path) && want.every(word => item.path.toLowerCase().includes(word)));
  return files.length ? `${files.slice(0, 400).map(item => item.path).join('\n')}${files.length > 400 ? `\n… and ${files.length - 400} more. Narrow it with a word or folder.` : ''}${truncated ? '\n(GitHub cut this list short; the project is very big.)' : ''}` : 'No files match.';
}

export async function readFile(name: string, path: string, from: number, to: number): Promise<string> {
  const repo = await findRepo(name), lines = (await fileText(repo, path)).split('\n'), start = Math.max(1, from || 1), end = Math.min(lines.length, to >= start ? to : start + 399, start + 599);
  if (start > lines.length) return `The file only has ${lines.length} lines.`;
  const text = safe(lines.join('\n')).split('\n').slice(start - 1, end).map((line, index) => `${start + index}\t${line}`).join('\n').slice(0, 40_000);
  return `${repo.name}/${path}, lines ${start} to ${end} of ${lines.length}:\n${text}`;
}

/** Looks for words in the code. GitHub only indexes the main branch. */
export async function searchCode(name: string, words: string): Promise<string> {
  const repo = await findRepo(name), query = `${words.replace(/\b(repo|org|user):\S*/gi, ' ').trim().slice(0, 150)} repo:${repo.full}`;
  const found = await read<{ total_count: number; items: { path: string }[] }>(`/search/code?per_page=20&q=${encodeURIComponent(query)}`);
  const paths = found.items.map(item => item.path).filter(path => !isSecretFile(path));
  return paths.length ? `Found in ${found.total_count} files:\n${paths.join('\n')}` : 'Nothing found. GitHub’s search misses some files, so try other words or list the files.';
}

export async function recentWork(name: string): Promise<string> {
  const repo = await findRepo(name), path = pathOf(repo);
  type Commit = { sha: string; commit: { message: string; author: { name: string; date: string } | null } };
  type Issue = { number: number; title: string; user: { login: string } | null; pull_request?: object; updated_at: string };
  const [commits, issues] = await Promise.all([
    read<Commit[]>(`${path}/commits?per_page=15`),
    read<Issue[]>(`${path}/issues?state=open&per_page=30`).catch(() => [] as Issue[]),
  ]);
  const line = (item: Issue) => `#${item.number} ${firstLine(item.title)} (${item.user?.login ?? 'someone'}, updated ${item.updated_at.slice(0, 10)})`;
  const pulls = issues.filter(item => item.pull_request), rest = issues.filter(item => !item.pull_request);
  return safe([`Latest changes:\n${commits.map(item => `${item.sha.slice(0, 7)} ${item.commit.author?.date.slice(0, 10) ?? ''} ${item.commit.author?.name ?? ''}: ${firstLine(item.commit.message)}`).join('\n')}`,
    pulls.length ? `Open pull requests:\n${pulls.map(line).join('\n')}` : 'No open pull requests.', rest.length ? `Open issues:\n${rest.map(line).join('\n')}` : ''].filter(Boolean).join('\n\n'));
}

/** One change: its message and what it did to each file. */
export async function readChange(name: string, sha: string): Promise<string> {
  if (!/^[0-9a-f]{7,40}$/i.test(sha)) throw new GitHubError('That isn’t a change’s id.');
  const repo = await findRepo(name);
  const change = await read<{ sha: string; commit: { message: string; author: { name: string; date: string } | null }; files?: { filename: string; status: string; patch?: string }[] }>(`${pathOf(repo)}/commits/${sha}`);
  const files = (change.files ?? []).map(file => `--- ${file.filename} (${file.status})\n${isSecretFile(file.filename) ? '[hidden]' : (file.patch ?? '').slice(0, 5000)}`).join('\n');
  return safe(`${change.sha.slice(0, 7)} by ${change.commit.author?.name ?? 'someone'} on ${change.commit.author?.date.slice(0, 10) ?? ''}\n${change.commit.message}\n\n${files}`).slice(0, 30_000);
}
