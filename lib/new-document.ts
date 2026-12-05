import { blankSite, newBlock, siteRecord } from './site-builder';
import { buildBlogKit } from './blog-kits';
import { layoutPresets } from './page-design';
import { request } from './api';
/** Creation choices share one document contract; a note can grow into a multi-page website. */
export async function createWorkspaceDocument({
  name = 'Untitled note',
  id = 'document-' + crypto.randomUUID().slice(0, 8),
  template = '',
  website = false,
}: { name?: string; id?: string; template?: string; website?: boolean } = {}) {
  const site = blankSite(id, name);
  site.pages[0].title = name;
  if (website) {
    const preset = layoutPresets.find((p) => p.id === 'scroll')!.build();
    site.pages[0].blocks = preset.blocks;
    site.pages[0].frame = preset.frame;
  } else {
    site.theme.navigationStyle = 'minimal';
    site.pages[0].frame = { navigationStyle: 'none', composition: 'stack', footerStyle: 'none' };
    site.pages[0].blocks = [
      { ...newBlock('heading'), title: name },
      { ...newBlock('markdown'), title: '', text: '' },
    ];
  }
  return siteRecord.parse(
    await request(template ? 'admin/site-kits' : 'admin/sites', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(template ? buildBlogKit(id, name, template) : site),
    }),
  );
}
