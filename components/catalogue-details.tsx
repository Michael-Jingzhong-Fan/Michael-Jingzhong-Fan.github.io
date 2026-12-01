import type { AppRecord, Resource } from '@/lib/records';
import Markdown from 'react-markdown';
export function CatalogueDetails({ record, resource }: { record: AppRecord; resource: Resource }) {
  return (
    <>
      {record.catalog && (
        <small className="catalogue-credit">
          {record.catalog.credit}{' '}
          <a href={record.catalog.url} target="_blank" rel="noreferrer">
            Source ↗
          </a>
        </small>
      )}
      {record.catalog?.statement && (
        <details>
          <summary>Problem statement</summary>
          <div className="article-content">
            <Markdown>{record.catalog.statement}</Markdown>
          </div>
        </details>
      )}
      {resource.fields
        .filter((f) => f.editor && record.values[f.id])
        .map((f) => (
          <details key={f.id}>
            <summary>{f.label}</summary>
            <pre className="solution-code">
              <code>{String(record.values[f.id])}</code>
            </pre>
          </details>
        ))}
    </>
  );
}
