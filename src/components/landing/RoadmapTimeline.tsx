'use client';

import { useState } from 'react';
import { Icon } from './Icons';
import { ROADMAP_PHASES, type RoadmapStatus } from './landing-data';

type FilterValue = 'all' | RoadmapStatus;

const FILTERS: readonly { id: FilterValue; label: string }[] = [
  { id: 'all', label: 'Todas as fases' },
  { id: 'done', label: 'Já roda hoje' },
  { id: 'now', label: 'Hackathon' },
  { id: 'next', label: 'Próximos passos' },
];

export function RoadmapTimeline() {
  const [filter, setFilter] = useState<FilterValue>('all');
  const [activeId, setActiveId] = useState<string>(ROADMAP_PHASES[1].id);

  const visiblePhases =
    filter === 'all' ? ROADMAP_PHASES : ROADMAP_PHASES.filter((phase) => phase.status === filter);

  const currentActiveId = visiblePhases.some((phase) => phase.id === activeId)
    ? activeId
    : (visiblePhases[0]?.id ?? '');

  return (
    <div className="dp-roadmap-wrap">
      <div className="dp-rm-filters" role="tablist" aria-label="Filtrar fases do roadmap">
        {FILTERS.map((item) => {
          const selected = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              className={`dp-rm-pill${selected ? ' on' : ''}`}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="dp-rm-list">
        {visiblePhases.map((phase) => {
          const isActive = phase.id === currentActiveId;
          return (
            <article
              key={phase.id}
              className={`dp-rel${isActive ? ' active' : ''}`}
              onMouseEnter={() => setActiveId(phase.id)}
              onClick={() => setActiveId(phase.id)}
            >
              <div className="dp-rel-meta">
                <span className="dp-rel-ver">{phase.phase}</span>
                <span className="dp-rel-date">{phase.window}</span>
              </div>

              <div className="dp-rel-rail" aria-hidden="true">
                <span className="dp-rel-dot" />
              </div>

              <div className="dp-rel-entry">
                <div className="dp-rel-card">
                  <div className="dp-rel-tags">
                    {phase.tags.map((tag) => (
                      <span key={tag.label} className={`dp-tag ${tag.tone}`}>
                        {tag.label}
                      </span>
                    ))}
                  </div>

                  <h3 className="dp-rel-title">{phase.title}</h3>
                  <p className="dp-rel-desc">{phase.description}</p>

                  <ul className="dp-rel-bullets">
                    {phase.deliverables.map((item) => (
                      <li key={item}>
                        <Icon name="check" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
