'use client';
import { useEffect, useRef, useState } from 'react';
import type { AppRecord, Resource } from '@/lib/records';
import {
  structuredSchemas,
  scaleQuantity,
  geniusLink,
  type Ingredient,
  type RecipeStep,
  type ArtStage,
} from '@/lib/structured-records';
function StepTimer({ seconds }: { seconds: number }) {
  const [end, setEnd] = useState<number | null>(null),
    [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    if (end === null) return;
    function tick() {
      setRemaining(Math.max(0, Math.ceil((end! - Date.now()) / 1000)));
    }
    tick();
    const timer = setInterval(() => {
      tick();
      if (Date.now() >= end) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [end]);
  return (
    <span className="step-timer">
      <output aria-live={remaining === 0 ? 'polite' : 'off'}>
        {remaining === 0
          ? 'Timer finished'
          : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}
      </output>{' '}
      <button
        type="button"
        onClick={() => {
          setRemaining(seconds);
          setEnd(Date.now() + seconds * 1000);
        }}
      >
        {end === null ? 'Start timer' : 'Restart timer'}
      </button>
      {end !== null && (
        <button
          type="button"
          onClick={() => {
            setEnd(null);
            setRemaining(seconds);
          }}
        >
          Stop timer
        </button>
      )}
    </span>
  );
}
function Recipe({
  record,
  ingredients,
  steps,
}: {
  record: AppRecord;
  ingredients: Ingredient[];
  steps: RecipeStep[];
}) {
  const base =
    typeof record.values.servings === 'number' && record.values.servings > 0
      ? record.values.servings
      : 1;
  const [servings, setServings] = useState(base),
    [checked, setChecked] = useState<number[]>([]),
    [cooking, setCooking] = useState(false),
    [active, setActive] = useState(0),
    [notice, setNotice] = useState('');
  const ref = useRef<HTMLElement>(null);
  const amount = (i: Ingredient) =>
    [scaleQuantity(i.quantity, base, servings), i.unit, i.item]
      .filter((v) => v !== null && v !== '')
      .join(' ');
  function print() {
    const frame = document.createElement('iframe');
    frame.title = 'Print recipe';
    frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-9999px';
    document.body.append(frame);
    const doc = frame.contentDocument,
      win = frame.contentWindow;
    if (!doc || !win || !ref.current) {
      frame.remove();
      return;
    }
    doc.title = record.title;
    const heading = doc.createElement('h1');
    heading.textContent = record.title;
    const content = ref.current.cloneNode(true) as HTMLElement;
    content.querySelectorAll('button,input,.no-print').forEach((el) => el.remove());
    content.querySelectorAll('[hidden]').forEach((el) => el.removeAttribute('hidden'));
    doc.body.append(heading, content);
    const style = doc.createElement('style');
    style.textContent =
      'body{font:12pt Georgia,serif;color:#000}img{max-width:100%;max-height:300px}li{break-inside:avoid;margin:12px 0}.recipe-meta{margin:12px 0}';
    doc.head.append(style);
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    setTimeout(() => frame.remove(), 60000);
    win.focus();
    win.print();
  }
  return (
    <section ref={ref} className="recipe-content" aria-label={'Recipe: ' + record.title}>
      <h4>Recipe</h4>
      <div className="actions no-print">
        <a href={'#method-' + record.id}>Jump to method ↓</a>
        <button type="button" onClick={() => setCooking((v) => !v)}>
          {cooking ? 'Show full recipe' : 'Cook step by step'}
        </button>
        <button type="button" onClick={print}>
          Print recipe
        </button>
        <button
          type="button"
          onClick={() => {
            if (!navigator.clipboard) {
              setNotice('Copy is unavailable in this browser.');
              return;
            }
            void navigator.clipboard
              .writeText(ingredients.map(amount).join('\n'))
              .then(() => setNotice('Shopping list copied'))
              .catch(() => setNotice('Copy was unavailable; select the ingredient list instead.'));
          }}
        >
          Copy shopping list
        </button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <label className="no-print">
        Servings
        <input
          type="number"
          min={1}
          max={1000}
          value={servings}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n >= 1 && n <= 1000) setServings(n);
          }}
        />
      </label>
      <p className="recipe-meta">
        For {servings} servings
        {typeof record.values.prep === 'number' ? ` · Prep: ${record.values.prep} minutes` : ''}
        {typeof record.values.cook === 'number' ? ` · Cook: ${record.values.cook} minutes` : ''}
      </p>
      <h5>Ingredients</h5>
      <ul className="ingredient-list">
        {ingredients.map((item, i) => (
          <li key={i}>
            <label>
              <input
                type="checkbox"
                checked={checked.includes(i)}
                onChange={() =>
                  setChecked((v) => (v.includes(i) ? v.filter((n) => n !== i) : [...v, i]))
                }
              />
              <span className={checked.includes(i) ? 'checked' : ''}>{amount(item)}</span>
            </label>
          </li>
        ))}
      </ul>
      <h5 id={'method-' + record.id}>Method</h5>
      {cooking && (
        <p aria-live="polite">
          Step {active + 1} of {steps.length}
        </p>
      )}
      <ol>
        {steps.map((step, i) => (
          <li hidden={cooking && i !== active} value={i + 1} key={i}>
            <p>{step.text}</p>
            {step.imageUrl && <img alt={'Step ' + (i + 1)} src={step.imageUrl} loading="lazy" />}
            {!!step.seconds && <StepTimer seconds={step.seconds} />}
          </li>
        ))}
      </ol>
      {cooking && (
        <div className="actions no-print">
          <button type="button" disabled={active === 0} onClick={() => setActive((v) => v - 1)}>
            Previous step
          </button>
          <button
            type="button"
            disabled={active >= steps.length - 1}
            onClick={() => setActive((v) => v + 1)}
          >
            Next step
          </button>
        </div>
      )}
    </section>
  );
}
function ArtProcess({
  stages,
  label,
  process,
}: {
  stages: ArtStage[];
  label: string;
  process: boolean;
}) {
  const [index, setIndex] = useState(stages.length - 1);
  const current = Math.min(index, stages.length - 1);
  if (!stages.length) return null;
  return (
    <figure className="art-process" aria-label={process ? 'Artwork stages' : label}>
      <img
        src={stages[current].imageUrl}
        alt={stages[current].caption || `${process ? 'Artwork stage' : 'Photo'} ${current + 1}`}
        loading="lazy"
      />
      <figcaption aria-live="polite">
        {process ? 'Stage' : 'Photo'} {current + 1} of {stages.length} · {stages[current].caption}
      </figcaption>
      {stages.length > 1 && (
        <details>
          <summary>{process ? 'Explore the drawing process' : 'Browse photos'}</summary>
          <label>
            Drawing stage
            <input
              type="range"
              min={0}
              max={stages.length - 1}
              value={current}
              onChange={(e) => setIndex(Number(e.target.value))}
            />
          </label>
          <div className="actions">
            <button
              type="button"
              disabled={current === 0}
              onClick={() => setIndex((v) => Math.max(0, v - 1))}
            >
              {process ? 'Previous stage' : 'Previous photo'}
            </button>
            <button
              type="button"
              disabled={current === stages.length - 1}
              onClick={() => setIndex((v) => Math.min(stages.length - 1, v + 1))}
            >
              {process ? 'Next stage' : 'Next photo'}
            </button>
          </div>
        </details>
      )}
    </figure>
  );
}
export function StructuredContent({ record, resource }: { record: AppRecord; resource: Resource }) {
  const ingredients = resource.fields.find((f) => f.type === 'ingredients'),
    steps = resource.fields.find((f) => f.type === 'steps');
  const ing = structuredSchemas.ingredients.safeParse(
      ingredients ? record.values[ingredients.id] : [],
    ),
    method = structuredSchemas.steps.safeParse(steps ? record.values[steps.id] : []);
  const lyrics =
    resource.fields.some((f) => f.id === 'lyrics' && f.type === 'longtext') &&
    typeof record.values.lyrics === 'string'
      ? record.values.lyrics
      : '';
  const genius = geniusLink(record.values.genius);
  return (
    <>
      {ingredients && ing.success && method.success && (
        <Recipe
          key={record.id + ':' + record.revision}
          record={record}
          ingredients={ing.data}
          steps={method.data}
        />
      )}
      {resource.fields
        .filter((f) => f.type === 'gallery')
        .map((f) => {
          const parsed = structuredSchemas.gallery.safeParse(record.values[f.id]);
          return parsed.success ? (
            <ArtProcess
              key={record.id + ':' + f.id + ':' + record.revision}
              stages={parsed.data}
              label={f.label}
              process={f.id === 'stages'}
            />
          ) : null;
        })}
      {lyrics && (
        <details className="lyrics">
          <summary>Lyrics & annotations</summary>
          <p className="activity-writing">{lyrics}</p>
          <small>Open Details & activity to annotate a passage or add a timestamped comment.</small>
        </details>
      )}
      {genius && (
        <a href={genius} target="_blank" rel="noreferrer">
          Open lyrics and annotations on Genius ↗
        </a>
      )}
    </>
  );
}
