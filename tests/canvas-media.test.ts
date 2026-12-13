import test from 'node:test';
import assert from 'node:assert/strict';
import { placeCanvasMedia } from '../lib/canvas-media';
import { toCanvas, fromCanvas } from '../lib/visual-adapter';
import { newBlock } from '../lib/site-builder';
import { mediaFileKind } from '../lib/media-upload';

test('uploaded media replaces compatible targets or inserts in the captured section without losing newer writing', () => {
  const image = newBlock('image'),
    text = { ...newBlock('markdown'), text: 'Writing typed during upload' };
  const frame = { ...newBlock('layout'), children: [image, text] };
  const before = toCanvas([frame]);
  const file = {
    kind: 'image' as const,
    url: '/api/media/00000000-0000-4000-8000-000000000001',
    name: 'A photograph.png',
  };
  const replaced = placeCanvasMedia(before, { id: image.id, position: 'replace' }, [file]);
  assert.equal(fromCanvas(replaced.data)[0].children[0].imageUrl, file.url);
  assert.equal(fromCanvas(before)[0].children[0].imageUrl, null);
  const card = { ...newBlock('links'), href: '/notes' };
  const custom = fromCanvas(
    placeCanvasMedia(toCanvas([card]), { id: card.id, position: 'replace' }, [file]).data,
  )[0];
  assert.equal(custom.imageUrl, file.url);
  assert.equal(custom.settings.linkPreview, 'custom');
  assert.equal(card.settings.linkPreview, undefined);
  const inserted = placeCanvasMedia(replaced.data, { id: image.id, position: 'after' }, [
    file,
    file,
  ]);
  const children = fromCanvas(inserted.data)[0].children;
  // Vertical drops in a column share its vertical space, using the common section operation.
  assert.equal(children[1].text, text.text);
  assert.equal(children[0].settings.columns, 1);
  assert.equal(children[0].children.length, 3);
  assert.equal(new Set([...children[0].children, children[1]].map((b) => b.id)).size, 4);
  assert.equal(children[0].children[1].settings.authoringLayer, 'content');
  assert.throws(
    () => placeCanvasMedia(before, { id: 'removed', position: 'after' }, [file]),
    /removed/,
  );
  assert.throws(
    () => placeCanvasMedia(before, { id: text.id, position: 'replace' }, [file]),
    /cannot display/,
  );
  assert.throws(() => mediaFileKind({ type: 'application/pdf', size: 200 }), /Choose/);
  assert.throws(() => mediaFileKind({ type: 'image/png', size: 13 * 1024 * 1024 }), /12 MiB/);
});
