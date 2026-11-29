import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/studio', '/api/admin', '/api/auth'] },
    sitemap: `${process.env.SITE_URL || 'https://michaelfan.dev'}/sitemap.xml`,
  };
}
