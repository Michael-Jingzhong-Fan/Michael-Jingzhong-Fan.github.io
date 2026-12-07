# Testing

Keep a test when it protects a distinct behaviour or failure boundary. Do not add one solely because a file or label changed. Prefer extending the existing owner of that behaviour over adding another overlapping journey.

- Use Node tests for transformations, calculations, graph integrity and portable data contracts. Test public results rather than reimplementing the function's branches.
- Keep shared TypeScript/Rust contract fixtures: these exercise separate validators at the same persisted-data boundary, rather than rerunning one implementation.
- Use PostgreSQL API tests for permissions, revision conflicts, atomicity, publication and data isolation. Keep gateway/release tests for authentication, preview routing and rollback.
- Use browser tests for actual interactions: focus, scrolling, drag/drop, keyboard/native text history, dialogs, media and task navigation. Chromium and Firefox cover different engines.
- Exercise a shared component's complete journey once per distinct interaction or renderer. Check template wiring in the existing preset contracts instead of replaying the same journey for each preset.
- Avoid fixed product lists, marketing-copy assertions, incidental example counts and tests that simply enumerate a property filter's implementation. Retain assertions about private defaults, reference integrity and real user-visible outcomes.
- Preserve ordered regressions for known bugs even when individual steps appear elsewhere. The post-drag duplication/undo/inline-edit sequence in `design-workflow.spec.ts` previously exposed a focus/drag race and remains intact.

The December 2026 pruning gives these overlapping checks clear owners:

| Behaviour                                                                                    | Coverage owner                                                                       |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Template/resource validity, source connections, private defaults and ranking-enabled presets | `blog-components.test.ts`                                                            |
| Layout/frame round trips                                                                     | `page-design.test.ts`                                                                |
| Catalog factories, saved component types and application preset references                   | `capabilities.test.ts`                                                               |
| Route collisions, invalid navigation and schema rejection                                    | Shared fixtures in `site-builder.test.ts` and Rust                                   |
| Page landmarks, quiet structure display, persistent tools and visible stage changes          | `editor-surface.spec.ts`                                                             |
| Website creation, saved preview, publication and restore                                     | `site-builder.spec.ts`                                                               |
| Pointer ranking and automatic tiers                                                          | `blog-kits.spec.ts`                                                                  |
| Touch/keyboard ranking and stale-index handling                                              | `authoring-ux.spec.ts`                                                               |
| Duplication, clipboard, native/document undo and saving                                      | `keyboard-editing.spec.ts`, `document-workflow.spec.ts` and `editor-surface.spec.ts` |

Run `npm test` for the Node suite and `npm run backend:test` for Rust. Browser commands are `npm run test:e2e` and `npm run test:e2e:firefox`; the separate gate command is `npm run test:gate`. See the README for service/environment setup. Browser tests create and delete content, so use a disposable database. API integration tests require database-creation permission and create their own isolated databases.

Current observed verification is recorded in [VALIDATION.md](VALIDATION.md). Older sections there describe historical runs, not the current number of tests.

The production Next.js build includes TypeScript validation, so CI does not repeat `npm run typecheck` immediately afterwards. That command remains available for local checks without a production build. Lint, formatting, API tests and browser tests check different concerns and remain separate.
