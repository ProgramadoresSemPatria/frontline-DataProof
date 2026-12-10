import type { NextConfig } from 'next';

// Todas as telas dependem do usuário logado; sem cacheComponents por enquanto (simplicidade).
const nextConfig: NextConfig = {
  // A fonte local de carga contém conteúdo reservado e não deve entrar no artefato.
  outputFileTracingExcludes: { '/*': ['./.private/**/*'] },
  async headers() {
    return [{
      source: '/browser-runtime/workers/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'" },
        { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
      ],
    }];
  poweredByHeader: false,
  experimental: {
    serverActions: {
      // Até 4 arquivos CSV por envio (limite de payload das Vercel Functions é 4,5 MB).
      bodySizeLimit: '4mb',
    },
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          // Modo prova exige câmera, microfone e tela cheia na própria origem.
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), fullscreen=(self), geolocation=()' },
        ],
      },
      {
        source: '/mediapipe/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
        ],
      },
    ];
  },
};

export default nextConfig;
