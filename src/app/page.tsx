import Link from 'next/link';
import { signOut } from '@/app/auth-actions';
import { BentoInteractive } from '@/components/landing/BentoInteractive';
import { BrandMark, Icon } from '@/components/landing/Icons';
import {
  COMPARE_ROWS,
  FAQ_ITEMS,
  HERO_HIGHLIGHTS,
  PROOF_STATS,
  TECH_STACK,
  TRACK_ICON,
  type CompareCell,
} from '@/components/landing/landing-data';
import { LandingNav } from '@/components/landing/LandingNav';
import { LandingToastProvider } from '@/components/landing/LandingToast';
import { ProductWindow } from '@/components/landing/ProductWindow';
import { RoadmapTimeline } from '@/components/landing/RoadmapTimeline';
import '@/components/landing/landing.css';
import { DEFAULT_POLICY } from '@/domain/scoring';
import { TRACKS } from '@/domain/tracks';
import { getSession } from '@/server/session';

function renderCompareCell(value: CompareCell) {
  if (value === true) return <Icon name="check" />;
  if (value === false) return <span className="dp-dash" aria-label="Não incluído">&mdash;</span>;
  return <span className="dp-partial">{value}</span>;
}

export default async function Home() {
  const session = await getSession();
  const user = session ? { name: session.name, role: session.role } : null;
  const primaryHref = user ? '/trilhas' : '/cadastro';
  const primaryLabel = user ? 'Ir para as trilhas' : 'Testar jornada agora';

  return (
    <div className="dp-landing">
      <LandingToastProvider>
        <LandingNav user={user} signOutAction={signOut} />

        <main>
          <section id="produto" className="dp-hero">
            <div className="dp-hero-glow" aria-hidden="true" />

            <a className="dp-announce" href="#roteiro">
              <span className="dp-announce-badge">Hackathon Demo</span>
              <span>
                Avaliação prática, defesa técnica com IA e antifraude ao vivo
              </span>
              <Icon name="arrow-right" />
            </a>

            <h1 className="dp-hero-h">
              <span className="dp-ln">Certificação com</span>{' '}
              <span className="dp-ln">
                trabalho <span className="dp-serif">real</span>
              </span>
            </h1>

            <p className="dp-hero-lede">
              Provas de múltipla escolha perderam o valor na era da IA. O DataProof gera uma variante única por candidato, avalia código e saídas no servidor, conduz defesa técnica por IA e blinda a prova no navegador e no DataProof Exam.
            </p>

            <div className="dp-ctas">
              <Link className="dp-btn dp-btn-primary" href={primaryHref}>
                <span>{primaryLabel}</span>
                <Icon name="arrow-right" />
              </Link>
              <a className="dp-btn dp-btn-ghost" href="#janela-produto">
                <span>Simular prova ao vivo</span>
                <Icon name="terminal" />
              </a>
            </div>

            <div className="dp-highlights" aria-label="Destaques técnicos">
              {HERO_HIGHLIGHTS.map((item) => (
                <span key={item} className="dp-highlight-item">
                  {item}
                </span>
              ))}
            </div>

            <ProductWindow />
          </section>

          <section className="dp-logos" aria-label="Stack da demonstração">
            <span className="dp-logos-label">Construído de ponta a ponta com padrões abertos e verificáveis</span>
            <div className="dp-logos-row">
              {TECH_STACK.map((item) => (
                <span key={item.name} className="dp-logo-item">
                  <Icon name={item.icon} className="dp-b" />
                  <span>{item.name}</span>
                </span>
              ))}
            </div>
          </section>

          <section id="trilhas" className="dp-sec">
            <div className="dp-wrap">
              <div className="dp-shead">
                <div>
                  <p className="dp-eyebrow">01 — Trilhas técnicas</p>
                  <h2 className="dp-h2x">
                    Três perfis de engenharia. <span className="dp-serif">Zero</span> decoreba.
                  </h2>
                </div>
                <p>
                  Data Engineer já roda ponta a ponta na demo com lote exclusivo, testes determinísticos e modo prova. Full Stack e AI Engineer seguem o mesmo motor de avaliação.
                </p>
              </div>

              <div className="dp-cq-wrap">
                <div className="dp-fgrid">
                  {TRACKS.map((track, idx) => {
                    const available = track.status === 'available';
                    return (
                      <article key={track.id} className="dp-bx dp-feat">
                        <div className="dp-feat-top">
                          <span className="dp-ficon">
                            <Icon name={TRACK_ICON[track.id]} />
                          </span>
                          <span className={`dp-tag ${available ? 'mint' : 'amber'}`}>
                            {available ? 'Disponível na demo' : 'Em preparação'}
                          </span>
                        </div>

                        <h3>{track.title}</h3>
                        <p className="dp-feat-summary">{track.summary}</p>

                        <div className="dp-feat-challenge">
                          <span>Desafio prático · 0{idx + 1}</span>
                          {track.challenge}
                        </div>

                        <div className="dp-feat-meta">
                          <span>{track.blocks.length} blocos sem pontos</span>
                          {available ? (
                            <Link className="dp-feat-link" href={primaryHref}>
                              <span>Abrir desafio</span>
                              <Icon name="arrow-right" />
                            </Link>
                          ) : (
                            <span>No roadmap MVP</span>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          <section id="avaliacao" className="dp-sec">
            <div className="dp-wrap">
              <div className="dp-shead">
                <div>
                  <p className="dp-eyebrow">02 — Anticola por design</p>
                  <h2 className="dp-h2x">
                    Cinco camadas que <span className="dp-serif">nenhuma</span> cola atravessa.
                  </h2>
                </div>
                <p>
                  Cada elemento abaixo é interativo: teste estados de verificação da credencial, inspecione as 8 camadas antifraude e simule uma contestação humana LGPD.
                </p>
              </div>

              <BentoInteractive />
            </div>
          </section>

          <section id="comparativo" className="dp-compare-sec">
            <div className="dp-wrap">
              <div className="dp-compare-head">
                <p className="dp-eyebrow">03 — Duas camadas de execução</p>
                <h2 className="dp-h2x">
                  Do treino no navegador ao <span className="dp-serif">bloqueio</span> rígido.
                </h2>
                <p className="dp-compare-lede">
                  Funciona direto no navegador sem instalar nada para prática e demo, e escala para o DataProof Exam (fork próprio do Safe Exam Browser) em certificações oficiais.
                </p>
              </div>

              <div className="dp-tbl-scroll">
                <table className="dp-tbl">
                  <thead>
                    <tr>
                      <th scope="col">Capacidade</th>
                      <th scope="col">Prova tradicional</th>
                      <th scope="col">Navegador (Prática)</th>
                      <th scope="col" className="pro">DataProof Exam</th>
                    </tr>
                  </thead>
                  <tbody>
                    {COMPARE_ROWS.map((row) => (
                      <tr key={row.feature}>
                        <td>{row.feature}</td>
                        <td>{renderCompareCell(row.traditional)}</td>
                        <td>{renderCompareCell(row.browserMode)}</td>
                        <td>{renderCompareCell(row.examApp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          <section id="roadmap" className="dp-roadmap-sec">
            <div className="dp-wrap">
              <div className="dp-compare-head">
                <p className="dp-eyebrow">04 — Roadmap de execução</p>
                <h2 className="dp-h2x">
                  Do que já roda hoje à <span className="dp-serif">escala</span> oficial.
                </h2>
                <p className="dp-compare-lede">
                  Evolução transparente baseada no backlog real do projeto: o que já está validado, o que entra nesta demo de hackathon e os próximos marcos antes da emissão oficial.
                </p>
              </div>

              <RoadmapTimeline />
            </div>
          </section>

          <section className="dp-testi" aria-label="Princípio de avaliação">
            <div className="dp-wrap dp-testi-inner">
              <div className="dp-qmark" aria-hidden="true">
                &ldquo;
              </div>
              <blockquote className="dp-quote">
                Múltipla escolha testa memória. O DataProof valida código{' '}
                <span className="dp-serif">executável, autoral e defensável</span>.
              </blockquote>
              <div className="dp-quote-meta">
                <b>Política de Avaliação DataProof</b>
                <small>{DEFAULT_POLICY.version}</small>
              </div>

              <div className="dp-proof">
                {PROOF_STATS.map((stat) => (
                  <div key={stat.label} className="dp-proof-item">
                    <b>
                      {stat.prefix ?? ''}
                      {stat.value}
                      {stat.suffix ?? ''}
                    </b>
                    <span>{stat.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section id="duvidas" className="dp-faq-sec">
            <div className="dp-wrap">
              <div className="dp-faq-head">
                <p className="dp-eyebrow">05 — Perguntas da banca</p>
                <h2 className="dp-h2x">
                  Respostas diretas sobre <span className="dp-serif">arquitetura</span>.
                </h2>
              </div>

              <div className="dp-faq-list">
                {FAQ_ITEMS.map((item, index) => (
                  <details key={item.q} className="dp-qa" open={index === 0}>
                    <summary>
                      <span>{item.q}</span>
                      <span className="dp-qa-ic" aria-hidden="true">
                        <Icon name="plus" />
                      </span>
                    </summary>
                    <p className="dp-qa-body">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          </section>

          <section className="dp-cta-sec">
            <div className="dp-wrap">
              <div className="dp-cta-card">
                <div className="dp-cta-glow" aria-hidden="true" />
                <p className="dp-eyebrow">Pronto para a demonstração ao vivo</p>
                <h2 className="dp-cta-h">
                  Prove na prática. <span className="dp-serif">Sem atalhos</span>.
                </h2>
                <p className="dp-cta-copy">
                  Crie uma conta de candidato, inicie a trilha Data Engineer e veja o modo prova, o MediaPipe e a avaliação determinística rodando no servidor.
                </p>
                <div className="dp-ctas">
                  <Link className="dp-btn dp-btn-primary" href={primaryHref}>
                    <span>{user ? 'Acessar minhas trilhas' : 'Criar conta e testar'}</span>
                    <Icon name="arrow-right" />
                  </Link>
                  {!user && (
                    <Link className="dp-btn dp-btn-ghost" href="/entrar">
                      <span>Entrar como avaliador</span>
                      <Icon name="arrow-right" />
                    </Link>
                  )}
                </div>
                <p className="dp-dev-notice">
                  <span className="dp-dev-dot" aria-hidden="true" />
                  <span>Versão em desenvolvimento: a emissão de certificados ainda não está disponível.</span>
                </p>
              </div>
            </div>
          </section>
        </main>

        <footer className="dp-footer">
          <div className="dp-wrap">
            <div className="dp-footer-top">
              <div className="dp-footer-brand">
                <Link className="dp-brand" href="/">
                  <BrandMark />
                  <span>DataProof</span>
                </Link>
                <p>
                  Certificação técnica com trabalho real: variante única por candidato, correção determinística no servidor e antifraude em duas camadas.
                </p>
              </div>

              <div className="dp-footer-cols">
                <div className="dp-footer-col">
                  <h4>Demo</h4>
                  <a href="#produto">Visão geral</a>
                  <a href="#janela-produto">Simulador ao vivo</a>
                  <a href="#roadmap">Roadmap</a>
                </div>
                <div className="dp-footer-col">
                  <h4>Trilhas</h4>
                  <a href="#trilhas">Data Engineer</a>
                  <a href="#trilhas">Full Stack Engineer</a>
                  <a href="#trilhas">AI Engineer</a>
                </div>
                <div className="dp-footer-col">
                  <h4>Integridade</h4>
                  <a href="#integridade">8 camadas antifraude</a>
                  <a href="#comparativo">Navegador vs. Exam</a>
                  <a href="#duvidas">Revisão humana LGPD</a>
                </div>
                <div className="dp-footer-col">
                  <h4>Acesso</h4>
                  <Link href="/cadastro">Criar conta</Link>
                  <Link href="/entrar">Entrar</Link>
                  <Link href="/trilhas">Trilhas</Link>
                </div>
              </div>
            </div>

            <div className="dp-footer-bottom">
              <span>© 2026 DataProof · DataProof Exam baseado em Safe Exam Browser (MPL 2.0)</span>
              <span className="dp-status">Hackathon build · *Open Badge 3.0 em validação independente</span>
            </div>

            <div className="dp-wordmark" aria-hidden="true">
              DataProof
            </div>
          </div>
        </footer>
      </LandingToastProvider>
    </div>
  );
}
