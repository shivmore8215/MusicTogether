/**
 * Resolves the backend base URL dynamically:
 * - Static cross-origin deploys set VITE_API_URL (e.g., GitHub Pages -> Render).
 * - Local dev, preview, and single-port tunnels (VS Code Dev Tunnels on :5173) route same-origin.
 */
const configuredApiUrl = String(import.meta.env?.VITE_API_URL || '')
  .trim()
  .replace(/\/+$/, '');

const useSameOriginProxy =
  import.meta.env?.DEV ||
  (typeof window !== 'undefined' &&
    (window.location.port === '5173' || window.location.protocol === 'https:'));

export const API_BASE =
  configuredApiUrl ||
  (useSameOriginProxy
    ? window.location.origin
    : `${window.location.protocol}//${window.location.hostname}:5000`);

export const GOOGLE_CLIENT_ID_ENV = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getYouTubeThumbnail(videoId) {
  if (!videoId) return null;
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Parses YouTube & YouTube Music URLs (watch, youtu.be, shorts, live, embed,
 * music.youtube.com/watch?v=...) or bare 11-character video IDs.
 */
export function parseYouTubeInput(input) {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return { videoId: null, error: 'Please paste a YouTube or YouTube Music song link.' };
  }

  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return { videoId: trimmed, error: null };
  }

  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) {
        return { videoId: id, error: null };
      }
    }

    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'm.youtube.com') {
      const vParam = url.searchParams.get('v');
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return { videoId: vParam, error: null };
      }

      const pathParts = url.pathname.split('/').filter(Boolean);
      if (['embed', 'shorts', 'live', 'v'].includes(pathParts[0]) && /^[a-zA-Z0-9_-]{11}$/.test(pathParts[1])) {
        return { videoId: pathParts[1], error: null };
      }

      if (url.searchParams.has('list') || pathParts[0] === 'playlist' || pathParts[0] === 'browse') {
        return {
          videoId: null,
          error:
            'Playlist and album links cannot be embedded directly. Paste a specific song or video link (containing ?v=...).',
        };
      }
    }
  } catch {
    // Fallback to regex matching below
  }

  const patterns = [
    /(?:(?:music|m|www)\.)?youtube\.com\/watch\?(?:.*&)?v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const regex of patterns) {
    const match = trimmed.match(regex);
    if (match?.[1]) return { videoId: match[1], error: null };
  }

  return { videoId: null, error: 'Invalid YouTube or YouTube Music URL.' };
}

export function extractYouTubeVideoId(url) {
  return parseYouTubeInput(url).videoId;
}
