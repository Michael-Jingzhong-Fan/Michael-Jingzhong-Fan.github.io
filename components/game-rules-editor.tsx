'use client';
import type { GameDefinition, GameAction } from '@/lib/game';
import { uploadImage } from '@/lib/media-upload';
import { useState } from 'react';
export function GameRulesEditor({
  value,
  onChange,
  siteId,
}: {
  value: GameDefinition;
  onChange: (v: GameDefinition) => void;
  siteId: string;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  function edit(fn: (v: GameDefinition) => void) {
    const next = structuredClone(value);
    fn(next);
    onChange(next);
  }
  const amountEditor = (
    a: GameAction,
    index: number,
    key: 'costs' | 'rewards' | 'requires' | 'production',
  ) => (
    <details key={key}>
      <summary>{key}</summary>
      {value.resources.map((r) => (
        <label key={r.id}>
          {r.name}
          <input
            type="number"
            min={0}
            max={key === 'production' ? 1000000 : r.cap}
            value={a[key]?.[r.id] || 0}
            onChange={(e) =>
              edit((v) => {
                const m = { ...v.actions[index][key] };
                const n = Number(e.target.value);
                if (n) m[r.id] = n;
                else delete m[r.id];
                v.actions[index][key] = m;
              })
            }
          />
        </label>
      ))}
    </details>
  );
  return (
    <details className="game-rules">
      <summary>Game rules and world design</summary>
      <p>
        Start with the preset. Rules become fixed after the first player joins; create another
        source for a different ruleset. Existing progress is preserved when you edit page layout.
      </p>
      {error && <p role="alert">{error}</p>}
      <label>
        World name
        <input
          value={value.name}
          maxLength={100}
          onChange={(e) =>
            edit((v) => {
              v.name = e.target.value;
            })
          }
        />
      </label>
      <label>
        World description
        <textarea
          value={value.description}
          maxLength={500}
          onChange={(e) =>
            edit((v) => {
              v.description = e.target.value;
            })
          }
        />
      </label>
      <label>
        Leaderboard score
        <select
          value={value.scoreResource}
          onChange={(e) =>
            edit((v) => {
              v.scoreResource = e.target.value;
            })
          }
        >
          {value.resources.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>Resources, stats and inventory</summary>
        {value.resources.map((r, i) => (
          <fieldset key={i}>
            <legend>{r.name || 'Resource'}</legend>
            <label>
              Resource key
              <input
                value={r.id}
                onChange={(e) =>
                  edit((v) => {
                    v.resources[i].id = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Resource name
              <input
                value={r.name}
                onChange={(e) =>
                  edit((v) => {
                    v.resources[i].name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Resource type
              <select
                value={r.kind}
                onChange={(e) =>
                  edit((v) => {
                    v.resources[i].kind = e.target.value as typeof r.kind;
                  })
                }
              >
                {['currency', 'stat', 'item'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {(['initial', 'cap', 'perHour'] as const).map((k) => (
              <label key={k}>
                {k === 'initial'
                  ? 'Starting amount'
                  : k === 'cap'
                    ? 'Storage capacity'
                    : 'Production per hour'}
                <input
                  type="number"
                  min={k === 'cap' ? 1 : 0}
                  max={1000000}
                  value={r[k]}
                  onChange={(e) =>
                    edit((v) => {
                      v.resources[i][k] = Number(e.target.value);
                    })
                  }
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() =>
                edit((v) => {
                  v.resources.splice(i, 1);
                })
              }
            >
              Remove resource
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          disabled={value.resources.length >= 16}
          onClick={() =>
            edit((v) => {
              v.resources.push({
                id: 'resource-' + crypto.randomUUID().slice(0, 8),
                name: 'New resource',
                kind: 'currency',
                initial: 0,
                cap: 1000,
                perHour: 0,
              });
            })
          }
        >
          Add resource
        </button>
      </details>
      <details>
        <summary>Actions, buildings and locations</summary>
        {value.actions.map((a, i) => (
          <details key={i}>
            <summary>{a.name || 'Action'}</summary>
            <label>
              Action key
              <input
                value={a.id}
                onChange={(e) =>
                  edit((v) => {
                    v.actions[i].id = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Action name
              <input
                value={a.name}
                onChange={(e) =>
                  edit((v) => {
                    v.actions[i].name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Action description
              <textarea
                value={a.description}
                onChange={(e) =>
                  edit((v) => {
                    v.actions[i].description = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Category
              <select
                value={a.category}
                onChange={(e) =>
                  edit((v) => {
                    v.actions[i].category = e.target.value as GameAction['category'];
                  })
                }
              >
                {['build', 'train', 'mission', 'work', 'shop', 'craft'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Duration in seconds
              <input
                type="number"
                min={0}
                max={604800}
                value={a.seconds}
                onChange={(e) =>
                  edit((v) => {
                    v.actions[i].seconds = Number(e.target.value);
                  })
                }
              />
            </label>
            <label>
              Completion limit (blank for repeatable)
              <input
                type="number"
                min={1}
                max={1000}
                value={a.maxCompletions ?? ''}
                onChange={(e) =>
                  edit((v) => {
                    if (e.target.value) v.actions[i].maxCompletions = Number(e.target.value);
                    else delete v.actions[i].maxCompletions;
                  })
                }
              />
            </label>
            {(['costs', 'rewards', 'requires', 'production'] as const).map((k) =>
              amountEditor(a, i, k),
            )}
            <label>
              Action artwork
              <input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setBusy(true);
                  setError('');
                  void uploadImage(f, siteId)
                    .then((imageUrl) =>
                      edit((v) => {
                        v.actions[i].imageUrl = imageUrl;
                      }),
                    )
                    .catch((e) => setError(e.message))
                    .finally(() => setBusy(false));
                }}
              />
            </label>
            {a.imageUrl && (
              <>
                <img className="upload-preview" src={a.imageUrl} alt="Action artwork" />
                <button
                  type="button"
                  onClick={() =>
                    edit((v) => {
                      delete v.actions[i].imageUrl;
                    })
                  }
                >
                  Remove artwork
                </button>
              </>
            )}
            <label>
              <input
                type="checkbox"
                checked={!!a.position}
                onChange={(e) =>
                  edit((v) => {
                    if (e.target.checked) v.actions[i].position = { x: 0, y: 0 };
                    else delete v.actions[i].position;
                  })
                }
              />
              Show on map
            </label>
            {a.position &&
              (['x', 'y'] as const).map((k) => (
                <label key={k}>
                  Map {k}
                  <input
                    type="number"
                    min={0}
                    max={9}
                    value={a.position![k]}
                    onChange={(e) =>
                      edit((v) => {
                        v.actions[i].position![k] = Number(e.target.value);
                      })
                    }
                  />
                </label>
              ))}
            <button
              type="button"
              onClick={() =>
                edit((v) => {
                  v.actions.splice(i, 1);
                })
              }
            >
              Remove action
            </button>
          </details>
        ))}
        <button
          type="button"
          disabled={value.actions.length >= 60}
          onClick={() =>
            edit((v) => {
              v.actions.push({
                id: 'action-' + crypto.randomUUID().slice(0, 8),
                name: 'New action',
                description: '',
                category: 'mission',
                seconds: 10,
                costs: {},
                rewards: {},
                requires: {},
              });
            })
          }
        >
          Add action
        </button>
      </details>
    </details>
  );
}
