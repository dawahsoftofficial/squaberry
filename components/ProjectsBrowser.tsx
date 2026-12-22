'use client';

import { useState } from 'react';
import ProjectCard from './ProjectCard';
import { cardLayout, type CardProject } from '@/lib/case-study';

type Filter = { value: string; label: string; count: number };
type Props = { filters: Filter[]; projects: CardProject[] };


/** Segmented service filter (with count badges) above the project grid. */
export default function ProjectsBrowser({ filters, projects }: Props) {
  const [active, setActive] = useState('all');
  const visible = projects.filter(project => active === 'all' || project.service_slug === active);
  const layout = cardLayout(visible.length);

  return (
    <>
      <div className="work-toolbar">
        <div className="filter-seg" role="group" aria-label="Filter projects by service">
          <button type="button" className="filter-btn" aria-pressed={active === 'all'} onClick={() => setActive('all')}>
            All projects<span className="filter-count">{projects.length}</span>
          </button>
          {filters.map(filter => (
            <button key={filter.value} type="button" className="filter-btn" aria-pressed={active === filter.value} onClick={() => setActive(filter.value)}>
              {filter.label}<span className="filter-count">{filter.count}</span>
            </button>
          ))}
        </div>
        <p className="work-count" role="status" aria-live="polite">Showing {visible.length} of {projects.length}</p>
      </div>
      <div className="bento work-grid">
        {visible.map((project, index) => (
          <ProjectCard key={project.id} project={project} className={layout[index].className} featured={layout[index].featured} priority={index < 2} />
        ))}
      </div>
    </>
  );
}
