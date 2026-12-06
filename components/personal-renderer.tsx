import { entries, memories, entry, memory, siteDefinition, utcDay } from '@/lib/server';
import { PersonalComponent } from './personal-components';
import { FramedBlocks } from './site-renderer';
import { notFound } from 'next/navigation';
import { resolveBlocks, type SiteBlock } from '@/lib/site-builder';
import { personalTemplate } from '@/lib/site-compiler';
export async function ServerPersonalComponent({ block }: { block: SiteBlock }) {
  const kind = block.kind,
    id = block.settings.personalId;
  const [day, allEntries, allMemories, item] = await Promise.all([
    utcDay(),
    ['journal-feed', 'personal-dashboard'].includes(kind) ? entries() : undefined,
    ['keepsake-feed', 'memory-palace', 'personal-dashboard'].includes(kind)
      ? memories()
      : undefined,
    ['personal-entry-tools', 'personal-artwork'].includes(kind) && id && id !== '{{id}}'
      ? block.settings.personalSource === 'keepsake'
        ? memory(id)
        : entry(id)
      : undefined,
  ]);
  return (
    <PersonalComponent
      block={block}
      initialDay={day}
      initialEntries={allEntries}
      initialMemories={allMemories}
      initialItem={item}
    />
  );
}
export async function PersonalDetail({
  source,
  id,
}: {
  source: 'journal' | 'keepsake';
  id: string;
}) {
  const [record, item] = await Promise.all([
    siteDefinition(),
    source === 'journal' ? entry(id) : memory(id),
  ]);
  if (!record || !item) notFound();
  const templateId = source === 'journal' ? 'journal-entry' : 'keepsake-entry';
  const site = record.site.templates.some((t) => t.id === templateId)
    ? record.site
    : { ...record.site, templates: [...record.site.templates, personalTemplate(templateId)] };
  const blocks = resolveBlocks(
    site,
    { templateId },
    {
      id,
      title: item.title,
      summary: 'excerpt' in item ? item.excerpt : item.subtitle,
      body: 'body' in item ? item.body : item.note,
    },
  );
  return (
    <article className="compiled-personal-detail">
      <FramedBlocks
        site={site}
        blocks={blocks}
        base=""
        composition={site.templates.find((t) => t.id === templateId)?.composition}
      />
    </article>
  );
}
