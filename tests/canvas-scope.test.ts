import { uncoveredCanvas } from '../lib/canvas-viewport';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { childInScope, pageEdgeTarget } from '../lib/canvas-scope';
import { cropOutputSize, rotatedImageSize } from '../lib/image-crop';
import { newMagicBox, pageView } from '../lib/magic-box';
import { placeObject, newText, newSection } from '../lib/section-layout';
import { siteSchema, blankSite, newBlock } from '../lib/site-builder';
import { toCanvas, fromCanvas } from '../lib/visual-adapter';
import { placeCanvasMedia } from '../lib/canvas-media';
test('insertion cannot enter a nested group until that scope is entered; other branches are rejected', () => {
  const parent = (id: string) =>
    (({ a: 'root', b: 'a', c: 'b', d: 'root' }) as Record<string, string>)[id];
  assert.equal(childInScope('c', undefined, parent), 'a');
  assert.equal(childInScope('c', 'a', parent), 'b');
  assert.equal(childInScope('c', 'b', parent), 'c');
  assert.equal(childInScope('b', 'b', parent), 'b');
  assert.equal(childInScope('d', 'b', parent), undefined);
});
test('boxes resolve once, then compose without discarding writing, media, links or identity', () => {
  const box = newMagicBox(),
    text = { ...newText(), text: 'My writing' };
  const image = {
    ...newBlock('image'),
    imageUrl: '/api/media/00000000-0000-4000-8000-000000000001',
  };
  box.settings.appearance = { surface: 'accent', align: 'center' };
  box.settings.sizing = { width: 70 };
  box.settings.clickable = true;
  box.settings.linkHref = '/notes';
  box.settings.linkPageId = 'notes';
  const initial = JSON.stringify(box);
  let blocks = placeObject([box], image, { id: box.id, position: 'inside' });
  assert.equal(blocks[0].kind, 'layout');
  assert.equal(blocks[0].children[0].kind, 'image');
  assert.equal(blocks[0].id, box.id);
  assert.equal(blocks[0].settings.linkPageId, 'notes');
  assert.deepEqual(blocks[0].settings.appearance, box.settings.appearance);
  assert.deepEqual(blocks[0].settings.sizing, box.settings.sizing);
  blocks = placeObject(blocks, text, { id: box.id, position: 'inside' });
  assert.equal(blocks[0].kind, 'layout');
  assert.equal(blocks[0].id, box.id);
  assert.equal(blocks[0].children[0].id, image.id);
  assert.deepEqual(blocks[0].settings.appearance, box.settings.appearance);
  assert.equal(blocks[0].children[0].settings.appearance, undefined);
  assert.equal(blocks[0].children[0].imageUrl, image.imageUrl);
  assert.equal(blocks[0].children[1].text, text.text);
  blocks = placeObject(
    blocks,
    { ...text, text: 'A continued caption' },
    { id: box.id, position: 'inside', writing: true },
  );
  assert.equal(blocks[0].children.length, 2);
  assert.equal(blocks[0].children[1].text, 'A continued caption');
  const typed = placeObject([box], text, { id: box.id, position: 'inside', writing: true });
  const continued = placeObject(
    typed,
    { ...text, text: 'Continued writing' },
    { id: box.id, position: 'inside', writing: true },
  );
  assert.equal(continued[0].kind, 'layout');
  assert.equal(continued[0].children[0].text, 'Continued writing');
  assert.equal(continued[0].children.length, 1);
  const incoming = newMagicBox();
  const nested = placeObject([box], incoming, { id: box.id, position: 'inside' });
  assert.equal(nested[0].kind, 'layout');
  assert.equal(nested[0].settings.magicBox, undefined);
  assert.equal(nested[0].children[0].id, incoming.id);
  assert.equal(JSON.stringify(box), initial);
  const page = { id: 'notes', path: '/notes', title: 'Notes' };
  const view = placeObject([box], pageView(page), { id: box.id, position: 'inside' })[0];
  assert.equal(view.kind, 'layout');
  assert.equal(view.children[0].kind, 'page-embed');
  assert.equal(view.children[0].settings.linkPageId, 'notes');
  const site = blankSite('boxes', 'Boxes');
  site.pages.push({ ...site.pages[0], id: 'notes', path: '/notes', title: 'Notes' });
  site.pages[0].blocks = blocks;
  assert.equal(siteSchema.safeParse(site).success, true);
  const functional = newBlock('collection');
  functional.collectionId = 'entries';
  assert.equal(
    placeObject([box], functional, { id: box.id, position: 'inside' })[0].children[0].id,
    functional.id,
  );
});
test('asynchronous media placement uses the same composition and directional split contract', () => {
  const box = newMagicBox();
  const first = placeCanvasMedia(toCanvas([box]), { id: box.id, position: 'inside' }, [
    { kind: 'image', url: '/api/media/00000000-0000-4000-8000-000000000001', name: 'light.png' },
  ]);
  assert.equal(first.selectedId, fromCanvas(first.data)[0].children[0].id);
  const section = newSection();
  section.children = fromCanvas(first.data);
  const second = placeCanvasMedia(toCanvas([section]), { id: box.id, position: 'right' }, [
    { kind: 'video', url: '/api/assets/12345678-1234-1234-1234-123456789abc', name: 'film.mp4' },
  ]);
  const blocks = fromCanvas(second.data);
  assert.equal(blocks[0].children[0].settings.columns, 2);
  assert.equal(blocks[0].children[0].children[0].id, box.id);
  assert.equal(blocks[0].children[0].children[1].kind, 'video');
});

test('canvas controls stay clear of side and bottom docks, including narrow mobile slivers', () => {
  const bounds = { left: 16, top: 330, right: 374, bottom: 844 };
  const viewport = Object.create(bounds) as typeof bounds;
  assert.deepEqual(uncoveredCanvas(viewport, [{ left: 0, top: 162, right: 350, bottom: 844 }]), {
    ...bounds,
    left: 350,
  });
  assert.deepEqual(uncoveredCanvas(viewport, [{ left: 0, top: 600, right: 350, bottom: 844 }]), {
    ...bounds,
    bottom: 600,
  });
  assert.deepEqual(
    uncoveredCanvas(viewport, [{ left: 374, top: 0, right: 600, bottom: 844 }]),
    bounds,
  );
});

test('nested boxes share a wrapping section while image captions remain stacked', () => {
  const text = { ...newText(), text: 'Writing that should flow around any inset.' };
  const box = newMagicBox();
  const wrapped = placeObject([text], box, { id: text.id, position: 'inside' })[0];
  assert.equal(wrapped.settings.textFlow, true);
  assert.deepEqual(
    wrapped.children.map((b) => b.id),
    [box.id, text.id],
  );
  assert.equal(wrapped.children[0].settings.textWrap, 'tight');
  const picture = newBlock('image');
  const filled = placeObject([wrapped], picture, { id: box.id, position: 'inside' })[0];
  assert.equal(filled.children[0].kind, 'layout');
  assert.equal(filled.children[0].children[0].kind, 'image');
  assert.equal(filled.children[0].settings.textWrap, 'tight');
  assert.equal(filled.children[1].text, text.text);
  const caption = placeObject([picture], text, {
    id: picture.id,
    position: 'inside',
    writing: true,
  })[0];
  assert.equal(caption.settings.textFlow, undefined);
  assert.deepEqual(
    caption.children.map((b) => b.kind),
    ['image', 'markdown'],
  );
  const site = blankSite('flow', 'Flow');
  site.pages[0].blocks = [filled];
  assert.equal(siteSchema.safeParse(site).success, true);
  assert.equal(
    siteSchema.safeParse({
      ...site,
      pages: [{ ...site.pages[0], blocks: [{ ...filled, settings: { textWrap: 'invalid' } }] }],
    }).success,
    false,
  );
  assert.deepEqual(cropOutputSize(1, 24000), { width: 1, height: 1200 });
  assert.deepEqual(cropOutputSize(24000, 1), { width: 1200, height: 1 });
  assert.deepEqual(rotatedImageSize(1200, 800, 1), { width: 800, height: 1200 });
  assert.deepEqual(rotatedImageSize(1200, 800, 2), { width: 1200, height: 800 });
});

test('docking follows the visible frame on scrolled or overflowing pages', () => {
  const rail = {};
  const doc = {
    documentElement: { clientWidth: 1000, clientHeight: 700 },
    querySelector: (selector: string) =>
      selector === '.canvas-page'
        ? {
            getBoundingClientRect: () => ({
              left: 0,
              top: -1000,
              right: 1200,
              bottom: 5000,
              width: 1200,
            }),
          }
        : rail,
  } as unknown as Document;
  assert.equal(pageEdgeTarget(doc, 980, 200)?.target.dock, 'right');
  assert.equal(pageEdgeTarget(doc, 500, 690)?.target.dock, 'bottom');
  assert.equal(pageEdgeTarget(doc, 500, 350), undefined);
  assert.equal(pageEdgeTarget(doc, 1100, 200), undefined);
});
