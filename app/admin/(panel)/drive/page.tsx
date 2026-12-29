import type { Metadata } from 'next';
import Link from 'next/link';
import { after } from 'next/server';
import { DropLink, FileList, Group, SearchArea } from './DriveParts';
import AdminIcon from '../AdminIcon';
import { timeAgo } from '../tasks/task-ui-text';
import { requireAdmin } from '@/lib/auth';
import { countBin, driveSize, loadDrive, sweepBin, viewerFor } from '@/lib/drive';

export const metadata: Metadata = { title: 'Drive' };

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const used = (bytes: number) => (bytes < 1e9 ? `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

export default async function DrivePage() {
  const viewer = viewerFor(await requireAdmin('drive'));
  const loaded = await Promise.all([loadDrive(viewer), countBin(viewer), driveSize()]).catch(error => {
    console.error('The drive could not be loaded:', error instanceof Error ? error.message : error);
    return null;
  });
  after(() => sweepBin().catch(error => console.error('The bin could not be cleared:', error instanceof Error ? error.message : error)));
  const head = <div className="admin-head"><div><h1>Drive</h1><p className="dv-lead">Every project in Tasks has a folder here. New projects get one by themselves.</p></div><div className="dv-actions"><Link className="admin-button is-small dv-btn" href="/admin/drive/claude"><AdminIcon name="sparkles" /> Connect Claude</Link></div></div>;
  if (!loaded) return <>{head}<p className="admin-flash is-error" role="alert">The drive couldn’t be loaded. If it has just been added to the site, run npm run db:migrate; otherwise try again in a moment.</p></>;
  const [drive, binned, bytes] = loaded;
  const names = new Map(drive.projects.map(project => [project.id, project.name]));
  return (
    <>
      {head}
      <SearchArea where="every project" tasks={drive.tasks} folders={drive.folders}>
        <div className="dv-folders">
          {drive.projects.map(project => {
            const files = drive.files.filter(file => file.projectId === project.id);
            const notes = drive.notes.filter(note => note.projectId === project.id);
            const latest = [...files, ...notes].map(item => item.at).sort().at(-1);
            return (
              <DropLink key={project.id} className="dv-project" href={`/admin/drive/${project.id}`} here={{ projectId: project.id, place: '', colour: project.colour, tasks: drive.tasks.filter(task => task.projectId === project.id), folders: drive.folders.filter(folder => folder.projectId === project.id) }}>
                <h2>{project.name}</h2>
                <p>{[files.length && count(files.length, 'file'), notes.length && count(notes.length, 'note')].filter(Boolean).join(', ') || 'Empty'}</p>
                <small>{latest ? `Changed ${timeAgo(latest)}` : project.inbox ? 'For tasks without a project' : 'Nothing added yet'}</small>
              </DropLink>
            );
          })}
        </div>
        {drive.files.length > 0 && <div className="dv-gap"><Group title="Latest files"><FileList files={drive.files.slice(0, 5)} tasks={drive.tasks} folders={drive.folders} projects={names} /></Group></div>}
        <p className="dv-foot"><span>The drive uses {used(bytes)}. Our storage plan includes 250 GB, shared with the website’s images.</span><Link href="/admin/drive/bin">Bin ({binned})</Link></p>
      </SearchArea>
    </>
  );
}
