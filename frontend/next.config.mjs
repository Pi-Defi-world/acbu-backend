import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bundleAnalyzer from '@next/bundle-analyzer';
import { validateEnv } from './lib/env-safety.js';

validateEnv(process.env);

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

// Conditionally load the Sentry webpack plugin only when the required
// environment tokens are present (production CI builds).  This avoids
// forcing every developer to install the plugin locally.
let sentryWebpackPlugin;
if (
  process.env.SENTRY_AUTH_TOKEN &&
  process.env.SENTRY_ORG &&
  process.env.SENTRY_PROJECT
) {
  try {
    ({ sentryWebpackPlugin } = await import('@sentry/webpack-plugin'));
  } catch {
    console.warn(
      '[next.config] @sentry/webpack-plugin not installed — skipping source-map upload.',
    );
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  turbopack: {},
  typescript: {
    // F-001: TypeScript errors must fail the build to prevent shipping broken code
    ignoreBuildErrors: false,
  },
  crossOrigin: 'anonymous',
  // Improve tree-shaking for large packages and local UI exports
  experimental: {
    // W11-AUD-023: include @stellar/stellar-sdk so Next.js tree-shakes and
    // code-splits the package; combined with dynamic imports for Horizon/rpc
    // this reduces the initial client bundle by the heaviest sub-modules.
    optimizePackageImports: ['lucide-react', '@/components/ui', '@stellar/stellar-sdk'],
  },
  // Don't advertise the framework to reduce attack surface
  poweredByHeader: false,

  /**
   * Security headers — W10-F-010 / W11-AUD-005 (Issue #1408)
   *
   * Applied to every response via the `headers()` hook below. The CSP is
   * intentionally strict and reports violations to the existing
   * /api/csp-report endpoint (W2-F-036) so the endpoint is no longer dead.
   *
   * Headers configured:
   *   - Content-Security-Policy: restrictive directives including frame-ancestors 'none',
   *     strict default-src/script-src/connect-src, and isolated workers/wasm.
   *   - X-Frame-Options: DENY to prevent clickjacking in legacy browsers.
   *   - X-Content-Type-Options: nosniff to stop MIME-type sniffing.
   *   - Strict-Transport-Security: 2-year HSTS with includeSubDomains and preload.
   *   - Referrer-Policy: strict-origin-when-cross-origin.
   *   - Permissions-Policy: restrictive device API permissions.
   *   - X-DNS-Prefetch-Control: on.
   *   - Cross-Origin-Opener-Policy: same-origin-allow-popups.
   *   - Cross-Origin-Resource-Policy: same-origin.
   */
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';

    const apiOrigin = process.env.NEXT_PUBLIC_API_BASE_URL
      ? new URL(process.env.NEXT_PUBLIC_API_BASE_URL).origin
      : '';

    const cspDirectives = [
      "default-src 'self'",
      // 'wasm-unsafe-eval' is required for @aztec/bb.js (Barretenberg) and
      // @noir-lang/noir_wasm to instantiate their WebAssembly modules inside
      // the ZK proof Web Worker (W11-CAR-013).
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''} 'wasm-unsafe-eval'`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      `connect-src 'self'${apiOrigin ? ` ${apiOrigin}` : ''} https://*.sentry.io https://crs.aztec.network https://*.stellar.org https://*.soroban-rpc.com https://*.vercel-analytics.com${isDev ? " ws://localhost:*" : ''}`,
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      // Allow the ZK proof Web Worker served from /public (W11-CAR-013).
      // blob: covers browsers that wrap module workers in a blob URL.
      "worker-src 'self' blob:",
      // Allow WASM binary fetches for Barretenberg / noir_wasm.
      // script-src-elem and worker-src do not cover fetch() calls, so the
      // CRS download that @aztec/bb.js makes from https://crs.aztec.network
      // must be explicitly allowed in connect-src (CR-3, PR #1494).
      "script-src-elem 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
      'report-uri /api/csp-report',
    ];

    const securityHeaders = [
      { key: 'Content-Security-Policy', value: cspDirectives.join('; ') },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      {
        key: 'Permissions-Policy',
        value: 'camera=(), microphone=(), geolocation=(), payment=()',
      },
      {
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      },
      {
        key: 'X-DNS-Prefetch-Control',
        value: 'on',
      },
      {
        key: 'Cross-Origin-Opener-Policy',
        value: 'same-origin-allow-popups',
      },
      {
        key: 'Cross-Origin-Resource-Policy',
        value: 'same-origin',
      },
    ];

    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },

  /**
   * Image optimisation — intentional configuration (see docs/adr/image-pipeline.md)
   *
   * Optimisation is ENABLED (unoptimized is not set / defaults to false).
   * Next.js will resize, convert to modern formats, and serve images through
   * the built-in /_next/image endpoint.
   *
   * Remote patterns:
   *   - The API origin (NEXT_PUBLIC_API_BASE_URL) is whitelisted so that
   *     user avatars, KYC documents, and other media served from the backend
   *     can be loaded via next/image without disabling optimisation.
   *   - Add additional hostnames here rather than setting unoptimized:true.
   *
   * Caching:
   *   - minimumCacheTTL: 60 s floor to avoid thrashing the image endpoint
   *     on rapidly-changing assets.  CDN/Vercel Edge will respect
   *     Cache-Control headers emitted by the image handler above this floor.
   *
   * Formats:
   *   - avif first (best compression), webp fallback; browsers that support
   *     neither receive the original format (jpeg/png).
   */
  images: {
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 60,
    remotePatterns: [
      // API origin — derives hostname from the runtime env var at build time.
      // If the env var is absent (e.g. during local dev without .env.local)
      // the pattern is simply omitted; add a localhost entry below if needed.
      ...(process.env.NEXT_PUBLIC_API_BASE_URL
        ? [
            {
              protocol: 'https',
              hostname: new URL(process.env.NEXT_PUBLIC_API_BASE_URL).hostname,
              pathname: '/**',
            },
          ]
        : []),
      // ── Add project-specific CDN / storage origins below ────────────────
      // Example — uncomment and fill in when a dedicated media CDN is added:
      // { protocol: 'https', hostname: 'media.acbu.io', pathname: '/**' },
    ],
  },

  // Emit hidden source maps in production so error stack traces can be
  // resolved to original source.  The maps are uploaded to the error
  // tracking service and then stripped from the public build output
  // (see webpack config below) so they are never served to browsers.
  productionBrowserSourceMaps: false,

  webpack(config, { isServer, dev }) {
    // --- Path alias (must match tsconfig.json `paths`) --------------------
    // Keep the `@/*` alias in sync with tsconfig.json so that module
    // specifiers such as `@/components` resolve identically in the IDE
    // (TypeScript) and in the Next.js webpack build.  Without this the
    // build fails with "Module not found" even though the IDE is happy.
    config.resolve.alias = {
      ...config.resolve.alias,
      '@': path.resolve(__dirname),
    };

    // --- WebAssembly support for ZK proof packages (W11-CAR-013) ----------
    // @aztec/bb.js and @noir-lang/noir_wasm ship .wasm binaries that must be
    // served as assets, not inlined.  asyncWebAssembly enables the
    // WebAssembly ESM integration proposal so the packages can use
    // `import` / `instantiate` on the WASM modules at runtime.
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    };

    // Treat .wasm files as assets served from /_next/static/wasm/
    config.module.rules.push({
      test: /\.wasm$/,
      type: 'asset/resource',
      generator: {
        filename: 'static/wasm/[name].[contenthash][ext]',
      },
    });

    // --- Source-map upload (production client builds only) ----------------
    if (!dev && !isServer && sentryWebpackPlugin) {
      config.plugins.push(
        sentryWebpackPlugin({
          authToken: process.env.SENTRY_AUTH_TOKEN,
          org: process.env.SENTRY_ORG,
          project: process.env.SENTRY_PROJECT,
          // Upload source maps from the Next.js client chunks directory.
          sourcemaps: {
            assets: ['.next/static/**'],
            ignore: ['node_modules/**'],
            // Delete .map files from the build output after a successful
            // upload so they are never deployed to the CDN / public origin.
            deleteSourcemapsAfterUpload: true,
          },
          // Associate uploads with the current release (git SHA or build id).
          release: {
            name: process.env.SENTRY_RELEASE || process.env.VERCEL_GIT_COMMIT_SHA,
            create: true,
          },
          // Silence non-error output in CI to keep logs clean.
          silent: !process.env.CI,
        }),
      );
    }

    return config;
  },

  async redirects() {
    // Supported locale slugs – keep in sync with i18n/locales.ts
    const localePattern = '(en|en-NG|en-KE|ar|ru|pl)';

    return [
      // ── Locale-aware redirects (must come first so they take priority) ──
      // Visitors arriving at /:locale/account/* keep their locale on the way
      // to the canonical /me/* destination (fixes #766).
      {
        source: `/:locale${localePattern}/account`,
        destination: '/:locale/me',
        permanent: false,
      },
      {
        source: `/:locale${localePattern}/account/profile`,
        destination: '/:locale/me/profile',
        permanent: false,
      },
      {
        source: `/:locale${localePattern}/account/kyc`,
        destination: '/:locale/me/kyc',
        permanent: false,
      },
      {
        source: `/:locale${localePattern}/account/recovery`,
        destination: '/:locale/recovery',
        permanent: false,
      },

      // ── Bare (non-localised) redirects ──────────────────────────────────
      // Visitors without a locale prefix are redirected as before; the
      // locale middleware will add the preferred locale afterwards.
      { source: '/account', destination: '/me', permanent: false },
      { source: '/account/profile', destination: '/me/profile', permanent: false },
      { source: '/account/kyc', destination: '/me/kyc', permanent: false },
      { source: '/account/recovery', destination: '/recovery', permanent: false }
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
