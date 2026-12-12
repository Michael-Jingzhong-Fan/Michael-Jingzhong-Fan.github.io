export const escape = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escape(title)} · The In-Between</title><style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#111113;color:#eee9e4}*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 80% 0,#49312555,transparent 60%);min-height:100dvh}main{max-width:960px;margin:auto;padding:60px 24px}h1,h2{font-family:Georgia,serif;font-weight:400}h1{font-size:clamp(38px,7vw,66px);margin:22px 0}h2{font-size:28px}p{line-height:1.7;color:#c0b6b1}a{color:#deb69f}button,input{font:inherit}input[type=password],input[type=text]{width:100%;padding:14px;background:#111113;color:inherit;border:1px solid #76604f;margin:10px 0 20px}button,.button{display:inline-block;padding:12px 20px;border:1px solid #b78b71;background:#d8b09b;color:#151114;text-decoration:none;cursor:pointer}button:disabled{opacity:.5;cursor:wait}.quiet{background:transparent;color:#deb69f}button:focus-visible,a:focus-visible,input:focus-visible{outline:2px solid #f0c2aa;outline-offset:4px}label{display:block;line-height:1.8}label.inline{display:flex;gap:10px;align-items:center;margin-bottom:22px}.panel{padding:26px;border:1px solid #514038;background:#191618;margin:22px 0;overflow-wrap:anywhere}.login{max-width:520px;margin:40px auto}.eyebrow{font-size:11px;letter-spacing:3px;color:#d8b09b}.actions{display:flex;gap:12px;flex-wrap:wrap;align-items:center}form{margin:0}code{overflow-wrap:anywhere;color:#e7c3b0}.error{color:#ffbeb4}small{color:#bfb1a9}pre{white-space:pre-wrap;overflow-wrap:anywhere}.badge{font-size:12px;color:#d8b09b}.toolbar{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}details{margin:18px 0}summary{cursor:pointer;color:#deb69f}@media(max-width:500px){main{padding:36px 18px}.panel{padding:20px}.actions>*{max-width:100%}}
</style></head><body><main>${body}</main></body></html>`;
}
export function loginPage({ developer = false, next = '/', error = '' }) {
  return page(
    developer ? 'Developer sign-in' : 'A little privacy',
    `<div class="login"><div class="eyebrow">THE IN-BETWEEN · ${developer ? 'DEVELOPER ACCESS' : 'A PRIVATE WORK IN PROGRESS'}</div><h1>${developer ? 'Behind the scenes.' : 'A little space,<br>still taking shape.'}</h1><p>${developer ? 'Use your Studio publishing key to manage previews and releases.' : 'This collection is private while it is being made. Enter the site password to come inside.'}</p>${error ? `<p role="alert" class="error">${escape(error)}</p>` : ''}<form method="post" action="${developer ? '/_releases/login' : '/_access/login'}"><input type="hidden" name="next" value="${escape(next)}"><label>${developer ? 'Publishing key' : 'Site password'}<input type="password" name="password" required maxlength="512" autocomplete="${developer ? 'current-password' : 'current-password'}" autofocus></label>${developer ? '' : '<label class="inline"><input type="checkbox" name="remember" value="yes" checked> Remember this browser for 30 days</label>'}<button>${developer ? 'Open developer controls' : 'Enter the collection'}</button></form>${developer ? '<p><a href="/">Back to the website</a></p>' : '<p><small>Your browser stores a secure sign-in cookie. You can sign out at any time.</small></p><p><a href="/_releases">Developer previews</a></p>'}</div>`,
  );
}
export function releasesPage(state, { preview, job, notice = '' }) {
  const published = state.releases.find((r) => r.id === state.published);
  return page(
    'Releases',
    `<div class="eyebrow">THE PRIVATE DEVELOPER WORKSPACE</div><div class="toolbar"><h1>Make room for what’s next.</h1><a href="/">Open website ↗</a></div><p>Published: <code>${escape(published?.id.slice(0, 12) || 'unavailable')}</code>. ${preview ? `This browser previews <code>${escape(preview.slice(0, 12))}</code>.` : 'This browser sees the published version.'}</p>${notice ? `<p role="status">${escape(notice)}</p>` : ''}${state.maintenance ? '<p role="alert" class="error">A release is being applied, or recovery needs attention. The site is temporarily in maintenance mode.</p>' : ''}<div class="panel"><h2>From GitHub to a private preview</h2><p>Build the latest commit from <code>${escape(state.branch || 'recovery/in-between')}</code>. New previews continue the latest saved development workspace, including documents and photos. The first preview copies live data. Publishing code preserves live documents; development data stays separate.</p><form method="post" action="/_releases/jobs"><input type="hidden" name="action" value="stage"><button>Build latest development preview</button></form></div>${job ? `<div class="panel"><h2>Release job · ${escape(job.status)}</h2><p>${escape(job.message || 'Waiting for the release worker…')}</p><small>Job ${escape(job.id)} · refresh to see progress.</small>${job.log ? `<details><summary>Deployment log</summary><pre>${escape(job.log)}</pre></details>` : ''}</div>` : ''}<div class="actions"><form method="post" action="/_releases/select"><input type="hidden" name="release" value="published"><button class="quiet">Return to published version</button></form><a class="button quiet" href="/_releases">Refresh release list</a></div>${[
      ...state.releases,
    ]
      .reverse()
      .map(
        (r) =>
          `<article class="panel"><div class="badge">${r.id === state.published ? 'PUBLISHED' : r.preview ? 'PRIVATE PREVIEW' : 'PREVIOUS RELEASE'}</div><h2>${escape(r.label || r.id.slice(0, 12))}</h2><p><code>${escape(r.id)}</code><br><small>${escape(r.createdAt)}${r.schemaChanged ? ' · Database migration changes' : ''}</small></p><div class="actions">${r.preview ? `<form method="post" action="/_releases/select"><input type="hidden" name="release" value="${escape(r.id)}"><button class="quiet">Preview in this browser</button></form>` : ''}${r.id !== state.published ? `<a class="button" href="/_releases/review?release=${escape(r.id)}">Review ${r.preview ? 'publication' : 'rollback'}</a>` : ''}</div></article>`,
      )
      .join(
        '',
      )}<div class="actions"><form method="post" action="/_releases/logout"><button class="quiet">Lock developer controls</button></form><form method="post" action="/_access/logout"><button class="quiet">Sign out of this website</button></form></div>`,
  );
}
export function reviewPage(release, published) {
  return page(
    'Review publication',
    `<div class="eyebrow">REVIEW BEFORE PUBLISHING</div><h1>A new chapter?</h1><div class="panel"><p>Replace code <code>${escape(published?.slice(0, 12))}</code> with <code>${escape(release.id)}</code> for everyone visiting the site.</p><p>The worker backs up the live database and photos first. Live content stays in place; preview edits are not copied to production. There can be brief maintenance while containers restart.</p><form method="post" action="/_releases/jobs"><input type="hidden" name="action" value="publish"><input type="hidden" name="release" value="${escape(release.id)}"><label class="inline"><input type="checkbox" name="confirmed" value="yes" required> I have tested this release and want to publish it.</label>${release.schemaChanged ? '<label class="inline"><input type="checkbox" name="allowMigrations" value="yes" required> I reviewed the database migration changes and recovery plan.</label>' : ''}<div class="actions"><button>Publish this release</button><a href="/_releases">Cancel</a></div></form></div>`,
  );
}
