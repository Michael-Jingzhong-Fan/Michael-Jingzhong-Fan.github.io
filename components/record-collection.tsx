'use client';
import { Palace } from './palace';
import type { Memory } from '@/lib/contracts';
import { tierForRating } from '@/lib/record-design';
import { RecordActivity } from './record-activity';
import { z } from 'zod';
import type { ReactNode } from 'react';
import type { Resource, AppRecord, recordViews } from '@/lib/records';
export function RecordCollection({
  resource,
  automaticTiers = false,
  summary = false,
  records,
  view,
  busy,
  stageField,
  dateField,
  imageField,
  card,
  onEdit,
  move,
  month,
  setMonth,
  profile,
  setProfile,
}: {
  resource: Resource;
  automaticTiers?: boolean;
  summary?: boolean;
  records: AppRecord[];
  view: (typeof recordViews)[number];
  busy: boolean;
  stageField?: Resource['fields'][number];
  dateField?: Resource['fields'][number];
  imageField?: Resource['fields'][number];
  card: (r: AppRecord) => ReactNode;
  onEdit: (r: AppRecord) => void;
  move: (r: AppRecord, field: string, value: string) => Promise<void>;
  month: string;
  setMonth: (v: string) => void;
  profile: number;
  setProfile: (v: number | ((n: number) => number)) => void;
}) {
  const auto = automaticTiers && resource.features?.includes('ranking');
  const stageOf = (r: AppRecord) =>
    auto
      ? tierForRating(r.rankingRating, stageField?.options || [])
      : String(r.values[stageField!.id] || '');
  if (view === 'palace')
    return (
      <div className="record-palace">
        <Palace
          resource={resource}
          nativeLinks={false}
          memories={records.map((r, i) => ({
            id: r.id,
            title: r.title,
            subtitle: String(r.values.place || ''),
            note: r.body,
            mark: String(i + 1).padStart(2, '0'),
            room: Math.max(
              0,
              ['Atrium', 'Memory room', 'Idea garden'].indexOf(String(r.values.room)),
            ),
            category: ['Objects', 'Words', 'Places'].includes(String(r.values.category))
              ? (r.values.category as Memory['category'])
              : 'Objects',
            art: 'architecture',
            sample: false,
            status: 'published',
            imageUrl:
              imageField && typeof r.values[imageField.id] === 'string'
                ? String(r.values[imageField.id])
                : null,
            revision: r.revision,
            updatedAt: r.updatedAt,
          }))}
        />
        <details>
          <summary>Edit memories and their rooms</summary>
          <div className="record-grid">{records.map(card)}</div>
        </details>
      </div>
    );
  return view === 'table' ? (
    <div className="sheet-scroll">
      <table>
        <thead>
          <tr>
            <th>Title</th>
            {summary && <th>Updated</th>}
            {(summary ? [] : resource.fields).map((f) => (
              <th key={f.id}>{f.label}</th>
            ))}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id}>
              <th>{r.title}</th>
              {summary && (
                <td>
                  <time dateTime={r.updatedAt}>
                    {new Date(r.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  </time>
                </td>
              )}
              {(summary ? [] : resource.fields).map((f) => (
                <td key={f.id}>
                  {f.type === 'image' && r.values[f.id] ? (
                    <img
                      className="record-table-image"
                      alt={r.title}
                      src={String(r.values[f.id])}
                    />
                  ) : Array.isArray(r.values[f.id]) ? (
                    `${(r.values[f.id] as unknown[]).length} items`
                  ) : (
                    String(r.values[f.id] ?? '')
                  )}
                </td>
              ))}
              <td>
                {r.canEdit && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      onEdit(r);
                    }}
                  >
                    Edit {r.title}
                  </button>
                )}
                {!!resource.features?.length && <RecordActivity resource={resource} record={r} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : view === 'board' && stageField ? (
    <div className="record-board">
      {[...(stageField.options || []), ''].map((stage) => (
        <section
          className="record-lane"
          key={stage}
          aria-label={stage || 'Unassigned'}
          onDragOver={(e) => {
            if (!auto && !busy) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData('application/x-in-between-record');
            const r = records.find((r) => r.id === id);
            if (!auto && r?.canEdit && !busy) void move(r, stageField.id, stage);
          }}
        >
          <h3>{stage || 'Unassigned'}</h3>
          <div className="record-lane-items">
            {records
              .filter((r) => stageOf(r) === stage)
              .map((r) => (
                <div
                  className="board-entry"
                  draggable={!auto && r.canEdit && !busy}
                  onDragStart={(e) =>
                    e.dataTransfer.setData('application/x-in-between-record', r.id)
                  }
                  key={r.id}
                >
                  {card(r)}
                  {!auto && r.canEdit && (
                    <label>
                      Move {r.title}
                      <select
                        disabled={busy}
                        value={String(r.values[stageField.id] || '')}
                        onChange={(e) => void move(r, stageField.id, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {stageField.options?.map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              ))}
          </div>
        </section>
      ))}
    </div>
  ) : view === 'calendar' && dateField ? (
    <>
      <label>
        Month
        <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      <div className="record-calendar">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
          <strong key={day}>{day}</strong>
        ))}
        {Array.from({ length: new Date(month + '-01T00:00:00Z').getUTCDay() || 0 }, (_, i) => (
          <div key={'empty-' + i} />
        ))}
        {Array.from({ length: 31 }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
          .filter((date) => z.iso.date().safeParse(date).success)
          .map((date) => (
            <section key={date}>
              <time>{date.slice(-2)}</time>
              {records.filter((r) => r.values[dateField.id] === date).map(card)}
            </section>
          ))}
      </div>
    </>
  ) : view === 'profiles' ? (
    <>
      <div className="profile-deck">
        {records.length > 0 && card(records[Math.min(profile, records.length - 1)])}
      </div>
      <div className="actions">
        <button disabled={profile === 0} onClick={() => setProfile((i) => Math.max(0, i - 1))}>
          Previous profile
        </button>
        <button disabled={profile >= records.length - 1} onClick={() => setProfile((i) => i + 1)}>
          Next profile
        </button>
      </div>
    </>
  ) : (
    <div className="record-results">
      {(view === 'chat' ? [...records].reverse() : records).map(card)}
    </div>
  );
}
