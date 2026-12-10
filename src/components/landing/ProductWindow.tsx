'use client';

import { useId, useState } from 'react';
import { Icon, type IconName } from './Icons';
import { PREVIEW_REPORTS } from './landing-data';
import { useLandingToast } from './LandingToast';

const SIDEBAR_ACTIONS: readonly { label: string; icon: IconName; feedback: string }[] = [
  { label: 'Nova tentativa', icon: 'plus', feedback: 'Clique em "Testar jornada agora" para gerar seu lote exclusivo em /cadastro.' },
  { label: 'Modo prova', icon: 'shield-check', feedback: 'Consentimento LGPD, tela cheia, sessão única e bloqueio de colar ativos.' },
  { label: 'Defesa em áudio', icon: 'bot', feedback: 'A IA lê o código e o lote entregue para formular 2 perguntas autorais.' },
  { label: 'Painel admin', icon: 'activity', feedback: 'Alertas e fotos de integridade ficam restritos ao perfil administrador.' },
];

function buildSparkPaths(points: readonly number[]) {
  const width = 776;
  const count = points.length;
  let line = '';
  for (let i = 0; i < count; i++) {
    const x = ((width * i) / (count - 1)).toFixed(1);
    const y = (10 + points[i]).toFixed(1);
    line += `${i === 0 ? 'M' : 'L'}${x} ${y}`;
  }
  return {
    line,
    area: `${line}L${width} 130L0 130Z`,
  };
}

export function ProductWindow() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [simulatedByTab, setSimulatedByTab] = useState<Record<string, boolean>>({});
  const [seenLive, setSeenLive] = useState(false);
  const gradientId = useId();
  const { showToast } = useLandingToast();

  const report = PREVIEW_REPORTS[selectedIndex];
  const simActive = Boolean(report.simulation && simulatedByTab[report.id]);
  const activeView = simActive && report.simulation ? report.simulation : report;
  const isAlert = simActive && report.simulation?.findingTone === 'bad';
  const strokeColor = isAlert ? '#ff7a7a' : '#6ee7c8';
  const { line, area } = buildSparkPaths(activeView.points);

  const toggleSimulation = () => {
    if (!report.simulation) return;
    const next = !simActive;
    setSimulatedByTab((prev) => ({ ...prev, [report.id]: next }));
    showToast(next ? report.simulation.toastText : 'Cenário padrão restaurado na prévia.');
  };

  return (
    <div id="janela-produto" className="dp-shot">
      <div className="dp-win" role="group" aria-label="Simulador interativo do ambiente DataProof">
        <aside className="dp-side">
          <div className="dp-lights" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>

          {SIDEBAR_ACTIONS.map((item) => (
            <button
              key={item.label}
              type="button"
              className="dp-s-item"
              onClick={() => showToast(item.feedback)}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}

          <div className="dp-s-label">CENÁRIOS DA DEMO</div>
          <div className="dp-tasks" role="tablist" aria-label="Cenários da demonstração">
            {PREVIEW_REPORTS.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`dp-s-item dp-task${active ? ' on' : ''}`}
                  onClick={() => {
                    setSelectedIndex(idx);
                    if (item.live) setSeenLive(true);
                  }}
                >
                  <span className="dp-dot" aria-hidden="true" />
                  <span>{item.step} · {item.label}</span>
                  {item.live && !seenLive && <span className="dp-live" aria-label="ao vivo" />}
                </button>
              );
            })}
          </div>

          <div className="dp-side-footer">
            <span className="dp-side-badge" aria-hidden="true">DP</span>
            <span>Prévia interativa · v1</span>
          </div>
        </aside>

        <div className="dp-win-main" role="tabpanel" aria-label={report.title}>
          <div className="dp-topbar">
            <span>{report.title}</span>
            <div className="dp-topbar-right">
              {report.simulation && (
                <button
                  type="button"
                  className={`dp-sim-btn${simActive ? ' active' : ''}`}
                  onClick={toggleSimulation}
                >
                  <Icon name={simActive ? 'check' : 'activity'} />
                  <span>{simActive ? report.simulation.resetLabel : report.simulation.buttonLabel}</span>
                </button>
              )}
              <span
                className={`dp-status-pill${activeView.done ? ' done' : ''}${isAlert ? ' alert' : ''}`}
              >
                {activeView.status}
              </span>
            </div>
          </div>

          <div className="dp-perf-h">{activeView.heading}</div>

          <div className="dp-kpis">
            {activeView.kpis.map((kpi) => (
              <div key={kpi.label} className="dp-kpi">
                <span className="dp-kpi-l">{kpi.label}</span>
                <span className="dp-kpi-v">{kpi.value}</span>
                <span
                  className={`dp-kpi-d${kpi.tone === 'warn' ? ' warn' : ''}${kpi.tone === 'bad' ? ' bad' : ''}`}
                >
                  {kpi.delta}
                </span>
              </div>
            ))}
          </div>

          <div className={`dp-chart${isAlert ? ' alert' : ''}`}>
            <div className="dp-chart-head">
              <span>{activeView.chartLabel}</span>
              <b>{activeView.chartTotal}</b>
            </div>
            <svg
              key={`${report.id}-${simActive ? 'sim' : 'base'}`}
              className="dp-spark dp-spark-draw"
              viewBox="0 0 776 130"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor={strokeColor} stopOpacity="0.24" />
                  <stop offset="1" stopColor={strokeColor} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path fill={`url(#${gradientId})`} d={area} />
              <path
                fill="none"
                stroke={strokeColor}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                d={line}
              />
            </svg>
          </div>

          <div className={`dp-finding${isAlert ? ' alert' : ''}`}>
            <span className="dp-finding-k">
              {isAlert ? 'ALERTA REGISTRADO NO SERVIDOR' : 'DIAGNÓSTICO DO SERVIDOR'}
            </span>
            <p>{activeView.finding}</p>
          </div>
        </div>
      </div>

      <div className="dp-shot-fade" aria-hidden="true" />
    </div>
  );
}
