# Strategy games, text RPGs and page presentations

## Starting a game

In **Site workshop → Create a separate website → Website template**, choose **Castle strategy game · build and explore** or **City RPG · train and progress**. Creation provisions a private page draft and a connected game source atomically through the existing site-kit endpoint. Preview it, then choose **Start your adventure** with a participating account. Normal invitations/accounts apply; viewers watch but cannot play. No game-provider account, extra hosting service or dependency is required.

| Reference       | Playable starting template                                                                                                                                     | Further systems required for a full equivalent                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goodgame Empire | **Rosekeep:** production/storage, limited building upgrades, recruitment, scouting, a location map, resource trade actions and prerequisite-gated expeditions. | Territorial ownership, army composition and simulated battles, player trading, alliances/diplomacy, coordinated warfare and live events.                         |
| Torn            | **After Hours:** regenerating energy/health, training, work, equipment/supplies, recovery, reputation, city locations and prerequisite-gated missions.         | Player combat, faction permissions, player markets, random outcomes, branching narrative and moderation/economic-balancing tools for a public multiplayer world. |

These are original configurable presets, not integrations with those games or copies of their assets. Missions exchange stated costs for deterministic rewards after a timer; they do not run a hidden combat simulation. Shops/trades exchange resources with the game. Existing discussion/chat, profile and meeting components can sit alongside a game; their workspace permissions do not automatically become faction-private rooms.

## Reusable systems and rules

Drag **Game world** from the dock, connect a game source in Configure and choose **all**, **status**, **actions**, **map**, **inventory**, **journal** or **leaderboard**. Several components/pages can use the same source and account progress. Components on one page share successful state updates. Existing reusable libraries carry these designs; imported design packs disconnect live source IDs as before.

Customise a new world through **Data & apps → Configure data source → Game rules and world design**. Normal names and presets come first; advanced details stay collapsed:

- Resources have a key/name, type (currency, stat or inventory item), starting amount, capacity and hourly production/regeneration.
- Actions have a category, duration, costs, rewards, minimum-resource requirements and optional completion limit. Requirements are checked before costs are spent. Limited upgrades can increase production.
- Optional uploaded action artwork and coordinates provide the image/text map. This is a 10×10 location grid, not pathfinding or territorial ownership. Choose separated positions for readable markers.
- The selected resource supplies the leaderboard. Display names and saved scores are visible to permitted world readers; balances, inventory, queued action and journal are returned only to their account.

Rules become fixed after the first player joins, preventing changes to pending rewards, resources or production. Page layout can still change; create a new source for another ruleset. Source names/descriptions and access policies remain editable. There is no progress-reset button or cross-world inventory transfer.

Limits: 16 resources, 60 actions and 20,000 players per source; maximum action duration seven days; resource capacities/configured amounts at most one million. Journals retain 40 events; leaderboards show the top 20 saved scores. Production continues while away until capacity. Overflow rewards are lost. One timed action runs per account/world; cancellation does not refund spent costs. **Collect completion** and **Refresh progress** persist settlement; reads show a current projection without changing the saved revision. Closing a browser does not cancel work. Completion does not schedule a push notification.

## A shared page-presentation interface

Place **Page / component embed** in a page, column, tab, disclosure or reusable section. Set **Page path to embed**, such as `/recipes`; Configure optionally accepts another website ID. Presentation choices are:

- **auto:** honour the target's preference, otherwise select live records (recipes/reviews/boards), a game, library, image, video, audio or spreadsheet; then writing; then a summary.
- **summary:** page title, introduction/description and a representative uploaded image.
- **component:** the representative component, with its normal interactions and permissions.
- **page:** complete compiled content, inherited template, frame regions and navigation inside the containing site. It inherits the containing site's theme. Open its link for the original outer chrome.

In **Pages → How this page appears when embedded**, authors can set a default and optionally choose a representative component. Absent settings enable automatic selection. **link** prevents inline rendering even when the caller requests a whole page. This is a presentation preference, not private access or protection against copying public content. Choose a containing section or the whole page when several sibling components work together.

**Page directory → Directory content → Page presentations** uses the same interface. The mixed blog starts with summaries; choose auto/component for interactive recipe, film, board, art or game sections. The directory needs no per-blog renderer.

Same-site embeds use the containing document, including its authenticated draft preview. **Cross-site embeds always use published documents**, even in a private preview. Embedded sources retain their access policies: a private diary/game does not become public. Published target updates appear on the next request; unavailable/unpublished targets fall back to links.

Block IDs and internal action targets are namespaced per instance. Individual component menus stay in flow; whole-page embeds retain frame-edge navigation. Cycles, more than three nested embedding levels and the shared budget of 24 presentations fall back to links. Nested embeds do not render indefinitely.

## External webpages

Use **External webpage** with a full HTTPS URL, or the existing media-player component for SoundCloud, Spotify, YouTube and Vimeo. Frames connect only after **Load webpage**, use a bounded height, restrictive sandbox and no referrer, and receive no same-origin, camera or microphone privileges. **Open webpage** remains available; **Unload webpage** removes the frame.

External sites can refuse framing through CSP/X-Frame-Options; sandbox restrictions can prevent scripts, login or storage from working. The builder cannot extract arbitrary private components from another service's DOM or bypass its policies. Use its supported embed URL, a provider player or a link. Native cross-site embedding within this builder does not use third-party frames.

## Persistence and contracts

`lib/game.ts` and `backend/src/games.rs` define the bounded rules/state. Rules belong to an existing application source. Migration `0013_games_and_page_embeds.sql` adds per-source/per-principal state and marks the additive document boundary.

`GET /api/sites/{site}/resources/{source}/game` returns rules, the account's projected progress, server time, participation permission and a saved-score leaderboard. Anonymous reads require a public source reachable from the published site. `POST /api/admin/sites/{site}/resources/{source}/game` accepts only `revision`, `sourceRevision`, `operation` (`join`, `start`, `cancel`, `sync`) and optional `actionId`. Origin checks, roles, source/player locks, optimistic revisions and database time enforce costs, prerequisites, capacity, limits and exactly-once settlement. Client balances/clocks are rejected. Integer amounts/remainders and wider intermediate arithmetic handle offline production, including upgrade-completion boundaries.

Game state is live data, separate from page-design revisions. Full database dumps include it in matching backups and isolated code previews. Publishing layouts preserves progress. Implementing these templates does not deploy to the VPS.
