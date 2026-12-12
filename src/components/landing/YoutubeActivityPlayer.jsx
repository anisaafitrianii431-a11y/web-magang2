import { useEffect, useRef, useState } from 'react';
import { getYouTubeEmbedUrl } from '../../utils/youtube';

export default function YoutubeActivityPlayer({ url, title, className = '' }) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const [isVisible, setIsVisible] = useState(false);
  const [hasEnteredViewport, setHasEnteredViewport] = useState(false);
  const [playerLoaded, setPlayerLoaded] = useState(false);
  const embedUrl = getYouTubeEmbedUrl(url, { autoplay: true });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    if (!('IntersectionObserver' in window)) {
      const timeoutId = window.setTimeout(() => {
        setIsVisible(true);
        setHasEnteredViewport(true);
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }

    const observer = new IntersectionObserver(([entry]) => {
      const visible = entry.isIntersecting && entry.intersectionRatio >= 0.35;
      setIsVisible(visible);
      if (visible) setHasEnteredViewport(true);
    }, { threshold: [0, 0.35] });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playerLoaded || !playerRef.current?.contentWindow) return;
    const command = isVisible ? 'playVideo' : 'pauseVideo';
    playerRef.current.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func: command, args: [] }),
      'https://www.youtube.com'
    );
  }, [isVisible, playerLoaded]);

  return (
    <div ref={containerRef} className={`youtube-activity-player ${className}`.trim()}>
      {embedUrl && hasEnteredViewport ? (
        <iframe
          ref={playerRef}
          src={embedUrl}
          title={`Video aktivitas: ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          onLoad={() => setPlayerLoaded(true)}
        />
      ) : (
        <div className="youtube-activity-placeholder" aria-label={`Video aktivitas ${title} akan diputar saat terlihat`} />
      )}
    </div>
  );
}
