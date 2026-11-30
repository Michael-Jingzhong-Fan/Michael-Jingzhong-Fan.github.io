export function providerFrame(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      /[\s\u0000-\u001f]/.test(raw) ||
      raw.length > 2000
    )
      return null;
    if (
      ['soundcloud.com', 'www.soundcloud.com'].includes(u.hostname) &&
      /^\/[^/]+\/[^/]+\/?$/.test(u.pathname)
    )
      return (
        'https://w.soundcloud.com/player/?url=' +
        encodeURIComponent(u.origin + u.pathname) +
        '&auto_play=false'
      );
    if (
      u.hostname === 'open.spotify.com' &&
      /^\/(track|album|playlist|episode|show)\/[a-zA-Z0-9]+\/?$/.test(u.pathname)
    )
      return 'https://open.spotify.com/embed' + u.pathname;
    if (
      ['www.youtube.com', 'youtube.com'].includes(u.hostname) &&
      u.pathname === '/watch' &&
      /^[a-zA-Z0-9_-]{11}$/.test(u.searchParams.get('v') || '')
    )
      return 'https://www.youtube-nocookie.com/embed/' + u.searchParams.get('v');
    if (u.hostname === 'youtu.be' && /^\/[a-zA-Z0-9_-]{11}$/.test(u.pathname))
      return 'https://www.youtube-nocookie.com/embed' + u.pathname;
    if (u.hostname === 'vimeo.com' && /^\/[0-9]+$/.test(u.pathname))
      return 'https://player.vimeo.com/video' + u.pathname;
    return null;
  } catch {
    return null;
  }
}
