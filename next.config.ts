import type { NextConfig } from 'next';
const config: NextConfig = {
  output: 'standalone',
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
    ];
  },
};
export default config;
