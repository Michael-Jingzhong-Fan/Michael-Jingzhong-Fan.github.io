import type { NextConfig } from 'next';
const config: NextConfig = {
  allowedDevOrigins: ['127.0.0.1'],
  output: 'standalone',
  env: {
    NEXT_PUBLIC_SITE_ORIGIN: new URL(process.env.SITE_URL || 'https://michaelfan.dev').origin,
  },
  deploymentId: process.env.RELEASE_SHA,
  poweredByHeader: false,
  async redirects() {
    return [{ source: '/Programming.html', destination: '/journal', permanent: true }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      ...['/sites/:path*', '/studio/sites/:site/preview/:path*'].map((source) => ({
        source,
        has: [{ type: 'query' as const, key: 'presentation', value: '1' }],
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      })),
      {
        source: '/studio/sites/:site/preview/:path*',
        has: [{ type: 'query' as const, key: 'version', value: '[1-9][0-9]{0,14}' }],
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self'; script-src 'none'; form-action 'none'",
          },
        ],
      },
    ];
  },
};
export default config;
