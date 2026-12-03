import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionVisibility } from '../lib/publication-review';
test('publication review distinguishes already public content, a future connection and private content', () => {
  assert.match(
    sectionVisibility({ inPublished: true, inDraft: true, publicEligible: true }),
    /already available.*immediately/,
  );
  assert.match(
    sectionVisibility({ inPublished: false, inDraft: true, publicEligible: true }),
    /will become reachable/,
  );
  assert.match(
    sectionVisibility({ inPublished: true, inDraft: false, publicEligible: true }),
    /will disconnect/,
  );
  assert.match(
    sectionVisibility({ inPublished: false, inDraft: false, publicEligible: true }),
    /will not expose/,
  );
  assert.match(
    sectionVisibility({ inPublished: true, inDraft: true, publicEligible: false }),
    /will not make its entries public/,
  );
});
