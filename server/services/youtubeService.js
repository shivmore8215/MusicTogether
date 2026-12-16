const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

/**
 * Parses ISO 8601 duration strings (e.g. "PT3M45S", "PT1H2M10S") into total seconds.
 */
function parseIsoDurationToSeconds(iso) {
  if (typeof iso !== 'string' || !iso) return 0;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return 0;
  const hours = Number(match[1] || 0);
  const mins = Number(match[2] || 0);
  const secs = Number(match[3] || 0);
  return hours * 3600 + mins * 60 + secs;
}

function pickThumbnailUrl(snippet, videoId) {
  return (
    snippet?.thumbnails?.high?.url ||
    snippet?.thumbnails?.medium?.url ||
    snippet?.thumbnails?.default?.url ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null)
  );
}

/**
 * Inspects YouTube Data API v3 video status & regionRestriction metadata to exclude
 * private/deleted/non-embeddable items and surface regional advisories cleanly.
 */
function inspectVideoAvailability(videoDoc) {
  const status = videoDoc?.status || {};
  const contentDetails = videoDoc?.contentDetails || {};

  if (status.privacyStatus && status.privacyStatus !== 'public') {
    return {
      playable: false,
      code: 'VIDEO_UNAVAILABLE',
      reason: 'This YouTube video is private or unlisted.',
    };
  }

  if (status.uploadStatus && !['processed', 'uploaded'].includes(status.uploadStatus)) {
    return {
      playable: false,
      code: 'VIDEO_UNAVAILABLE',
      reason: 'This YouTube video has been removed or failed processing.',
    };
  }

  if (status.embeddable === false) {
    return {
      playable: false,
      code: 'EMBEDDING_DISABLED',
      reason: 'Embedding is disabled by the uploader or copyright holder.',
    };
  }

  const regionRestriction = contentDetails.regionRestriction || null;
  const blockedCountries = Array.isArray(regionRestriction?.blocked)
    ? regionRestriction.blocked
    : [];
  const allowedCountries = Array.isArray(regionRestriction?.allowed)
    ? regionRestriction.allowed
    : null;
  const regionRestricted =
    blockedCountries.length > 0 || (Array.isArray(allowedCountries) && allowedCountries.length > 0);

  return {
    playable: true,
    embeddable: true,
    regionRestricted,
    blockedRegionsCount: blockedCountries.length,
    availabilityStatus: regionRestricted ? 'region_restricted' : 'embed_ready',
  };
}

function buildTrackRecord(videoDoc) {
  const videoId = typeof videoDoc?.id === 'string' ? videoDoc.id : videoDoc?.id?.videoId;
  if (!videoId) return null;
  const snippet = videoDoc.snippet || {};
  const availability = inspectVideoAvailability(videoDoc);
  if (!availability.playable) return null;

  return {
    videoId,
    title: snippet.title || 'Untitled Track',
    channelTitle: snippet.channelTitle || 'YouTube',
    thumbnailUrl: pickThumbnailUrl(snippet, videoId),
    durationSec: parseIsoDurationToSeconds(videoDoc.contentDetails?.duration),
    publishedAt: snippet.publishedAt || null,
    viewCount: Number(videoDoc.statistics?.viewCount || 0) || null,
    embeddable: true,
    verified: true,
    regionRestricted: availability.regionRestricted,
    blockedRegionsCount: availability.blockedRegionsCount,
    availabilityStatus: availability.availabilityStatus,
  };
}

const STOP_WORDS = new Set([
  'official',
  'music',
  'video',
  'lyric',
  'lyrics',
  'audio',
  'full',
  'song',
  'hd',
  '4k',
  'mv',
  'ft',
  'feat',
  'featuring',
  'by',
  'the',
  'and',
  'with',
  'vevo',
  'topic',
  'officials',
  'status',
  'shorts',
]);

function normalizeTextTokens(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

/**
 * Strips brackets/noise from song titles so keyword-based related searches stay relevant.
 */
function buildRelatedQuery(title = '', channelTitle = '') {
  const cleanedTitle = String(title || '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(official|music video|lyric video|lyrics|hd|4k|audio|full song|mv)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanedChannel = String(channelTitle || '')
    .replace(/\b(vevo|official|topic)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const combined = `${cleanedTitle} ${cleanedChannel}`.trim();
  return combined.slice(0, 80) || 'popular music hits';
}

/**
 * Parses clean song & artist tokens for same-song alternative validation.
 */
function parseSongSeed(title = '', channelTitle = '') {
  const cleanedTitle = String(title || '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(official|music video|lyric video|lyrics|hd|4k|audio|full song|mv|slowed|reverb|mashup|loop)\b/gi, ' ')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const parts = cleanedTitle.split(/\s+-\s+|\s+by\s+/i).map((p) => p.trim()).filter(Boolean);
  const songPart = parts[0] || cleanedTitle;
  const artistPart = parts.slice(1).join(' ') || String(channelTitle || '').replace(/\b(vevo|official|topic)\b/gi, '').trim();

  const songTokens = normalizeTextTokens(songPart);
  const allTitleTokens = normalizeTextTokens(cleanedTitle);
  const artistTokens = normalizeTextTokens(artistPart);

  return {
    baseQuery: cleanedTitle.slice(0, 65) || String(channelTitle || '').trim(),
    songTokens: songTokens.length > 0 ? songTokens : allTitleTokens,
    artistTokens,
  };
}

/**
 * Scores how closely an alternative candidate matches the original song without drifting
 * to completely unrelated songs or short clips.
 */
function scoreAlternativeCandidate(candidate, seed, tierPriority = 1) {
  const titleLower = String(candidate?.title || '').toLowerCase();
  const combinedTokens = new Set([
    ...normalizeTextTokens(candidate?.title || ''),
    ...normalizeTextTokens(candidate?.channelTitle || ''),
  ]);

  if (!seed.songTokens.length) return { matches: false, score: 0 };

  let songHits = 0;
  for (const tok of seed.songTokens) {
    if (combinedTokens.has(tok)) songHits += 1;
  }
  const songRatio = songHits / seed.songTokens.length;
  if (songHits === 0 || (seed.songTokens.length >= 2 && songRatio < 0.5)) {
    return { matches: false, score: 0 };
  }

  let artistHits = 0;
  for (const tok of seed.artistTokens) {
    if (combinedTokens.has(tok)) artistHits += 1;
  }

  // Penalize unintended slowed/mashup/shorts unless original query wanted them
  let penalty = 0;
  if (candidate.durationSec > 0 && candidate.durationSec < 50) penalty += 20;
  if (candidate.durationSec > 1200) penalty += 15;
  if (candidate.regionRestricted) penalty += 6;
  if (/\b(reaction|review|teaser|trailer|remix|8d|slowed|mashup|1 hour|loop)\b/i.test(titleLower)) {
    penalty += 8;
  }

  let matchLabel = 'Verified Match';
  let versionBonus = 0;
  if (/official audio/i.test(titleLower) || /\btopic\b/i.test(candidate?.channelTitle || '')) {
    matchLabel = 'Official Audio';
    versionBonus = 12;
  } else if (/official\s*(music\s*)?video/i.test(titleLower)) {
    matchLabel = 'Official Video';
    versionBonus = 9;
  } else if (/lyric/i.test(titleLower)) {
    matchLabel = 'Lyrics Version';
    versionBonus = 7;
  }

  const score =
    songRatio * 40 +
    (seed.artistTokens.length ? (artistHits / seed.artistTokens.length) * 25 : 5) +
    versionBonus +
    tierPriority * 4 -
    penalty;

  return { matches: score > 0, score, matchLabel };
}

class YouTubeApiError extends Error {
  constructor(message, status = 502, code = 'YOUTUBE_API_ERROR') {
    super(message);
    this.name = 'YouTubeApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Official YouTube Data API v3 proxy with TTL caching, pre-validation,
 * and same-song alternative lookup.
 */
function createYouTubeService(options = {}) {
  const fetchFn = options.fetchFn || global.fetch;
  const getApiKey = () =>
    typeof options.apiKey === 'string'
      ? options.apiKey.trim()
      : process.env.YOUTUBE_API_KEY?.trim() || '';

  const cache = new Map();
  const MAX_CACHE_ENTRIES = 160;

  function getCached(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  function setCached(key, value, ttlMs) {
    if (cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  function isConfigured() {
    return Boolean(getApiKey());
  }

  function assertConfigured() {
    const key = getApiKey();
    if (!key) {
      throw new YouTubeApiError(
        'YouTube Data API v3 is not configured. Add YOUTUBE_API_KEY to server/.env to enable in-app search and alternatives.',
        503,
        'YOUTUBE_API_KEY_MISSING'
      );
    }
    return key;
  }

  async function requestJson(endpoint, params) {
    const key = assertConfigured();
    const url = new URL(`${YT_API_BASE}/${endpoint}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') {
        url.searchParams.set(k, String(v));
      }
    }
    url.searchParams.set('key', key);

    let res;
    try {
      res = await fetchFn(url.toString(), { signal: AbortSignal.timeout(7000) });
    } catch (err) {
      throw new YouTubeApiError(
        `Unable to reach YouTube Data API: ${err.message}`,
        504,
        'YOUTUBE_NETWORK_ERROR'
      );
    }

    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }

    if (!res.ok) {
      const apiReason = body?.error?.errors?.[0]?.reason || '';
      const apiMsg = body?.error?.message || `YouTube API request failed (${res.status}).`;
      if (res.status === 403 && /quota|rateLimit|keyInvalid/i.test(apiReason + apiMsg)) {
        throw new YouTubeApiError(
          'YouTube API quota exceeded or API key invalid. Try again later or check YOUTUBE_API_KEY.',
          403,
          'YOUTUBE_QUOTA_OR_KEY_ERROR'
        );
      }
      throw new YouTubeApiError(apiMsg, res.status >= 400 && res.status < 600 ? res.status : 502);
    }

    return body || {};
  }

  async function enrichVideoIds(videoIds, excludeIds = []) {
    const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : excludeIds ? [excludeIds] : []);
    const uniqueIds = Array.from(new Set(videoIds)).filter((id) => id && !excludeSet.has(id));
    if (uniqueIds.length === 0) return [];

    const data = await requestJson('videos', {
      part: 'snippet,contentDetails,status,statistics',
      id: uniqueIds.slice(0, 25).join(','),
    });

    const tracks = (data.items || []).map(buildTrackRecord).filter(Boolean);
    const byId = new Map(tracks.map((t) => [t.videoId, t]));
    const ordered = uniqueIds.map((id) => byId.get(id)).filter(Boolean);

    // Prioritize unrestricted tracks ahead of region-restricted tracks while keeping order
    return ordered.sort((a, b) => Number(a.regionRestricted) - Number(b.regionRestricted));
  }

  async function validateVideoById(videoId) {
    const cleanId = String(videoId || '').trim();
    if (!/^[a-zA-Z0-9_-]{11}$/.test(cleanId)) {
      throw new YouTubeApiError('Invalid YouTube video ID.', 400, 'INVALID_VIDEO_ID');
    }

    const cacheKey = `validate:${cleanId}`;
    const cached = getCached(cacheKey);
    if (cached) return { ...cached, cached: true };

    const data = await requestJson('videos', {
      part: 'snippet,contentDetails,status,statistics',
      id: cleanId,
    });

    const videoDoc = data.items?.[0];
    if (!videoDoc) {
      const missingResult = {
        valid: false,
        status: 404,
        code: 'VIDEO_UNAVAILABLE',
        error: 'This YouTube track is deleted, private, or unavailable.',
      };
      setCached(cacheKey, missingResult, 5 * 60 * 1000);
      return { ...missingResult, cached: false };
    }

    const availability = inspectVideoAvailability(videoDoc);
    if (!availability.playable) {
      const blockedResult = {
        valid: false,
        status: availability.code === 'EMBEDDING_DISABLED' ? 403 : 404,
        code: availability.code,
        error: availability.reason,
        title: videoDoc.snippet?.title || null,
        channelTitle: videoDoc.snippet?.channelTitle || null,
      };
      setCached(cacheKey, blockedResult, 10 * 60 * 1000);
      return { ...blockedResult, cached: false };
    }

    const track = buildTrackRecord(videoDoc);
    const okResult = { valid: true, track };
    setCached(cacheKey, okResult, 10 * 60 * 1000);
    return { ...okResult, cached: false };
  }

  async function runSearchAndEnrich(
    searchParams,
    { excludeIds = [], cacheKey, ttlMs = 10 * 60 * 1000 }
  ) {
    const cached = getCached(cacheKey);
    if (cached) return { ...cached, cached: true };

    const searchData = await requestJson('search', {
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      safeSearch: 'none',
      ...searchParams,
    });

    const excludeSet = new Set(Array.isArray(excludeIds) ? excludeIds : excludeIds ? [excludeIds] : []);
    const ids = (searchData.items || [])
      .map((item) => item?.id?.videoId)
      .filter((id) => Boolean(id) && !excludeSet.has(id));

    const items = await enrichVideoIds(ids, excludeIds);
    const result = { items, cached: false };
    setCached(cacheKey, result, ttlMs);
    return result;
  }

  async function searchTracks(query, { maxResults = 12, musicOnly = true } = {}) {
    const trimmed = String(query || '').trim();
    if (!trimmed) {
      throw new YouTubeApiError('Search query is required.', 400, 'QUERY_REQUIRED');
    }
    const cappedMax = Math.max(1, Math.min(20, Number(maxResults) || 12));
    const cacheKey = `search:${musicOnly ? 'm' : 'all'}:${cappedMax}:${trimmed.toLowerCase()}`;

    return runSearchAndEnrich(
      {
        q: trimmed,
        maxResults: cappedMax,
        ...(musicOnly ? { videoCategoryId: '10' } : {}),
      },
      { cacheKey }
    );
  }

  async function browseTracks(
    section = 'trending',
    { seedTitle = '', seedChannel = '', maxResults = 12 } = {}
  ) {
    const normalizedSection = String(section || 'trending').trim().toLowerCase();
    const cappedMax = Math.max(1, Math.min(20, Number(maxResults) || 12));

    if (normalizedSection === 'trending') {
      const cacheKey = `browse:trending:${cappedMax}`;
      const cached = getCached(cacheKey);
      if (cached) return { ...cached, cached: true, section: 'trending' };

      const data = await requestJson('videos', {
        part: 'snippet,contentDetails,status,statistics',
        chart: 'mostPopular',
        videoCategoryId: '10',
        regionCode: 'US',
        maxResults: cappedMax,
      });
      const items = (data.items || [])
        .map(buildTrackRecord)
        .filter(Boolean)
        .sort((a, b) => Number(a.regionRestricted) - Number(b.regionRestricted));
      const result = { items, cached: false, section: 'trending' };
      setCached(cacheKey, result, 15 * 60 * 1000);
      return result;
    }

    if (normalizedSection === 'popular') {
      const cacheKey = `browse:popular:${cappedMax}`;
      const res = await runSearchAndEnrich(
        {
          q: 'music official audio',
          videoCategoryId: '10',
          order: 'viewCount',
          maxResults: cappedMax,
        },
        { cacheKey, ttlMs: 15 * 60 * 1000 }
      );
      return { ...res, section: 'popular' };
    }

    if (normalizedSection === 'music_videos') {
      const cacheKey = `browse:music_videos:${cappedMax}`;
      const res = await runSearchAndEnrich(
        {
          q: 'official music video',
          videoCategoryId: '10',
          order: 'relevance',
          maxResults: cappedMax,
        },
        { cacheKey, ttlMs: 15 * 60 * 1000 }
      );
      return { ...res, section: 'music_videos' };
    }

    if (normalizedSection === 'recent') {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const cacheKey = `browse:recent:${cappedMax}:${thirtyDaysAgo.slice(0, 10)}`;
      const res = await runSearchAndEnrich(
        {
          q: 'new music official audio',
          videoCategoryId: '10',
          order: 'date',
          publishedAfter: thirtyDaysAgo,
          maxResults: cappedMax,
        },
        { cacheKey, ttlMs: 15 * 60 * 1000 }
      );
      return { ...res, section: 'recent' };
    }

    const q =
      seedTitle || seedChannel ? buildRelatedQuery(seedTitle, seedChannel) : 'top music hits mix';
    const cacheKey = `browse:recommended:${cappedMax}:${q.toLowerCase()}`;
    const res = await runSearchAndEnrich(
      {
        q,
        videoCategoryId: '10',
        order: 'relevance',
        maxResults: cappedMax,
      },
      { cacheKey }
    );
    return { ...res, section: 'recommended' };
  }

  async function getRelatedTracks({ videoId = '', title = '', channelTitle = '', maxResults = 10 } = {}) {
    const cappedMax = Math.max(1, Math.min(20, Number(maxResults) || 10));
    const q = buildRelatedQuery(title, channelTitle);
    const cacheKey = `related:${videoId || 'none'}:${cappedMax}:${q.toLowerCase()}`;

    const res = await runSearchAndEnrich(
      {
        q,
        videoCategoryId: '10',
        order: 'relevance',
        maxResults: cappedMax + 2,
      },
      { excludeIds: videoId ? [videoId] : [], cacheKey }
    );

    return {
      items: res.items.slice(0, cappedMax),
      cached: res.cached,
      strategy: 'keyword_search',
    };
  }

  async function findAlternativeTracks({
    videoId = '',
    title = '',
    channelTitle = '',
    excludeIds = [],
    maxResults = 5,
  } = {}) {
    const seed = parseSongSeed(title, channelTitle);
    if (!seed.baseQuery) {
      throw new YouTubeApiError(
        'Track title or artist is required to search for alternatives.',
        400,
        'TITLE_REQUIRED'
      );
    }

    const excludeSet = new Set(
      [videoId, ...(Array.isArray(excludeIds) ? excludeIds : [])].filter(Boolean)
    );
    const cappedMax = Math.max(1, Math.min(10, Number(maxResults) || 5));
    const excludeKey = Array.from(excludeSet).sort().join(',');
    const cacheKey = `alt:${seed.baseQuery.toLowerCase()}:${excludeKey}:${cappedMax}`;
    const cached = getCached(cacheKey);
    if (cached) return { ...cached, cached: true };

    const tiers = [
      { q: `${seed.baseQuery} official audio`, priority: 4 },
      { q: `${seed.baseQuery} official music video`, priority: 3 },
      { q: `${seed.baseQuery} lyrics`, priority: 2 },
      { q: seed.baseQuery, priority: 1 },
    ];

    const seenCandidateMap = new Map();

    for (const tier of tiers) {
      if (seenCandidateMap.size >= cappedMax * 2) break;
      const tierCacheKey = `altq:${tier.q.toLowerCase()}`;
      const res = await runSearchAndEnrich(
        {
          q: tier.q,
          videoCategoryId: '10',
          order: 'relevance',
          maxResults: 8,
        },
        { excludeIds: Array.from(excludeSet), cacheKey: tierCacheKey, ttlMs: 10 * 60 * 1000 }
      );

      for (const item of res.items || []) {
        if (excludeSet.has(item.videoId)) continue;
        const verdict = scoreAlternativeCandidate(item, seed, tier.priority);
        if (!verdict.matches) continue;

        const existing = seenCandidateMap.get(item.videoId);
        if (!existing || verdict.score > existing.score) {
          seenCandidateMap.set(item.videoId, {
            ...item,
            matchLabel: verdict.matchLabel,
            score: verdict.score,
          });
        }
      }
    }

    const items = Array.from(seenCandidateMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, cappedMax)
      .map((entry) => {
        const cleanItem = { ...entry };
        delete cleanItem.score;
        return cleanItem;
      });

    const result = {
      originalTitle: title || seed.baseQuery,
      querySeed: seed.baseQuery,
      items,
      cached: false,
    };
    setCached(cacheKey, result, 10 * 60 * 1000);
    return result;
  }

  return {
    isConfigured,
    validateVideoById,
    searchTracks,
    browseTracks,
    getRelatedTracks,
    findAlternativeTracks,
  };
}

module.exports = {
  createYouTubeService,
  YouTubeApiError,
  parseIsoDurationToSeconds,
  buildRelatedQuery,
  parseSongSeed,
  scoreAlternativeCandidate,
};
