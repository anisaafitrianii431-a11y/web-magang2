export function getYouTubeVideoId(value) {
  if (!value) return null;

  try {
    const url = new URL(String(value).trim());
    const host = url.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') return url.pathname.split('/').filter(Boolean)[0] || null;
    if (!['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) return null;

    if (url.pathname === '/watch') return url.searchParams.get('v');
    const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/i);
    return match?.[1] || null;
  } catch {
    return null;
  }
}

export function getYouTubeEmbedUrl(value, { autoplay = true } = {}) {
  const videoId = getYouTubeVideoId(value);
  if (!videoId) return '';

  const params = new URLSearchParams({
    autoplay: autoplay ? '1' : '0',
    mute: '1',
    controls: '1',
    playsinline: '1',
    rel: '0',
    enablejsapi: '1',
    origin: window.location.origin,
  });
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}
