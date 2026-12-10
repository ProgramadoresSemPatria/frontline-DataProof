'use client';

import { useEffect, useState } from 'react';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { TRACKS, type TrackId } from '@/domain/tracks';
import { Icon } from './Icons';
import {
  DEMO_SCRIPT_STAGES,
  INTEGRITY_LAYERS,
  POLICY_CHIPS,
  TRACK_BADGE_META,
  VERIFY_STATES,
  type VerifyState,
} from './landing-data';
import { useLandingToast } from './LandingToast';

const VERIFY_KEYS: readonly VerifyState[] = ['valid', 'tampered', 'revoked'];

export function BentoInteractive() {
  const [activeTrack, setActiveTrack] = useState<TrackId>('data-engineer');
  const [verifyState, setVerifyState] = useState<VerifyState>('valid');
  const [activeLayerId, setActiveLayerId] = useState<string>(INTEGRITY_LAYERS[3].id);
  const [activeChipId, setActiveChipId] = useState<string>(POLICY_CHIPS[0].id);
  const [reviewRequested, setReviewRequested] = useState(false);
  const [stageStep, setStageStep] = useState<number>(DEMO_SCRIPT_STAGES.length);
  const { showToast } = useLandingToast();

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const id = setInterval(() => {
      setStageStep((prev) => (prev >= DEMO_SCRIPT_STAGES.length + 1 ? 1 : prev + 1));
    }, 1150);
    return () => clearInterval(id);
  }, []);

  const badgeMeta = TRACK_BADGE_META[activeTrack];
  const verifyMeta = VERIFY_STATES[verifyState];
  const activeLayer = INTEGRITY_LAYERS.find((item) => item.id === activeLayerId) ?? INTEGRITY_LAYERS[0];
  const activePolicyChip = POLICY_CHIPS.find((item) => item.id === activeChipId) ?? POLICY_CHIPS[0];

  return (
    <div className="dp-bento">
      <div className="dp-brow">
        <div className="dp-bx dp-team">
          <div className="dp-team-copy">
            <span className="dp-kick">VARIANTE ÚNICA + VERIFICAÇÃO</span>
            <h3>Lote exclusivo por candidato e credencial verificável.</h3>
            <p>
              Alternar a trilha e o estado de verificação simula como a credencial planejada distingue original, adulterada e revogada.
            </p>
            <div className="dp-roles" role="group" aria-label="Selecionar trilha na prévia">
              {TRACKS.map((track) => {
                const selected = track.id === activeTrack;
                return (
                  <button
                    key={track.id}
                    type="button"
                    className={`dp-role${selected ? ' on' : ''}`}
                    aria-pressed={selected}
                    onClick={() => setActiveTrack(track.id)}
                  >
                    {TRACK_BADGE_META[track.id].short}
                  </button>
                );
              })}
            </div>
            <div className="dp-roles" role="group" aria-label="Simular estado da verificação">
              {VERIFY_KEYS.map((stateKey) => {
                const selected = stateKey === verifyState;
                return (
                  <button
                    key={stateKey}
                    type="button"
                    className={`dp-role dp-role-state dp-state-${VERIFY_STATES[stateKey].tone}${selected ? ' on' : ''}`}
                    aria-pressed={selected}
                    onClick={() => {
                      setVerifyState(stateKey);
                      showToast(VERIFY_STATES[stateKey].detail);
                    }}
                  >
                    {VERIFY_STATES[stateKey].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="dp-badge-wrap">
            <div className="dp-badge" aria-live="polite">
              <div className={`dp-badge-visual dp-vstate-${verifyMeta.tone}`}>
                <div className="dp-badge-top">
                  <span>DATAPROOF</span>
                  <span className={`dp-badge-pill dp-pill-${verifyMeta.tone}`}>{verifyMeta.pill}</span>
                </div>
                <div className="dp-badge-grid">
                  <div className="dp-badge-cell">
                    <b>{DEFAULT_POLICY.weights.functionality}</b>
                    <span>Prática</span>
                  </div>
                  <div className="dp-badge-cell">
                    <b>{DEFAULT_POLICY.weights.quality}</b>
                    <span>Qualid.</span>
                  </div>
                  <div className="dp-badge-cell">
                    <b>{DEFAULT_POLICY.weights.defense}</b>
                    <span>Defesa</span>
                  </div>
                </div>
                <div className="dp-badge-hash">
                  {verifyState === 'valid' && `CORTE ${DEFAULT_POLICY.passScore}/100 · ${badgeMeta.blocksLabel.toUpperCase()}`}
                  {verifyState === 'tampered' && 'HASH DIVERGENTE · ASSINATURA INVÁLIDA'}
                  {verifyState === 'revoked' && 'REVOGADA PELO EMISSOR · AUDITADA'}
                </div>
              </div>

              <div className="dp-badge-info">
                <span className="dp-n">Prévia · emissão em desenvolvimento</span>
                <span className="dp-t">
                  <em>{badgeMeta.roleA}</em> {badgeMeta.roleB}
                </span>
                <span className="dp-id">{badgeMeta.variantCode}</span>
              </div>
            </div>
          </div>
        </div>

        <div id="integridade" className="dp-bx dp-tools">
          <span className="dp-kick">8 CAMADAS ANTIFRAUDE</span>
          <h3>Navegador + DataProof Exam.</h3>
          <div className="dp-tiles" role="group" aria-label="Camadas de integridade">
            {INTEGRITY_LAYERS.map((layer) => {
              const isSelected = layer.id === activeLayer.id;
              return (
                <button
                  key={layer.id}
                  type="button"
                  className={`dp-tile${isSelected ? ' active' : ''}`}
                  aria-label={layer.label}
                  aria-pressed={isSelected}
                  onClick={() => {
                    setActiveLayerId(layer.id);
                    showToast(`${layer.label}: ${layer.detail}`);
                  }}
                >
                  <Icon name={layer.icon} />
                </button>
              );
            })}
          </div>
          <p className="dp-tile-caption">
            {activeLayer.label} · {activeLayer.detail}
          </p>
        </div>
      </div>

      <div className="dp-brow dp-brow-3">
        <div className="dp-bx">
          <span className="dp-kick">POLÍTICA APROVADA</span>
          <h3>Nota 50/15/15 no servidor.</h3>
          <div className="dp-models" role="group" aria-label="Componentes da política de nota">
            {POLICY_CHIPS.map((chip) => {
              const pressed = chip.id === activePolicyChip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  className="dp-model"
                  aria-pressed={pressed}
                  onClick={() => setActiveChipId(chip.id)}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
          <p className="dp-model-note">{activePolicyChip.note}</p>
        </div>

        <div className="dp-bx">
          <span className="dp-kick">DECISÃO + CONTESTAÇÃO LGPD</span>
          <h3>IA decide com prova. Pessoa revisa.</h3>
          <div className={`dp-approval${reviewRequested ? ' ok' : ''}`}>
            <Icon name="shield-check" />
            <span className="dp-approval-q">
              {reviewRequested
                ? 'Contestação registrada para revisão humana.'
                : 'Sinal forte registrado na tentativa?'}
            </span>
            <button
              type="button"
              className="dp-approve"
              onClick={() => {
                if (reviewRequested) {
                  setReviewRequested(false);
                  showToast('Simulação reiniciada.');
                  return;
                }
                setReviewRequested(true);
                showToast('Simulação local: na plataforma real, o pedido entra na fila de revisão humana com evidências.');
              }}
            >
              {reviewRequested && <Icon name="check" />}
              <span>{reviewRequested ? 'Registrada' : 'Contestar'}</span>
            </button>
          </div>
          <p className="dp-model-note">
            Motivo, evidência e versão da política ficam auditados em cada decisão (art. 20 da LGPD).
          </p>
        </div>

        <div id="roteiro" className="dp-bx">
          <span className="dp-kick">ROTEIRO DA DEMO · 3 MIN</span>
          <h3>Fluxo ponta a ponta ao vivo.</h3>
          <div className="dp-run-list">
            {DEMO_SCRIPT_STAGES.map((stage, index) => {
              const lit = index < stageStep;
              const now = index === stageStep - 1;
              return (
                <div key={stage.step} className={`dp-run${lit ? ' lit' : ''}${now ? ' now' : ''}`}>
                  <span className="dp-run-tm">{stage.time}</span>
                  <span className="dp-run-dot" aria-hidden="true" />
                  <span className="dp-run-nm">{stage.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
