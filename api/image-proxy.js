import axios from 'axios';
import net from 'net';

const ALLOWED_HOST_SUFFIXES = ['jw.org', 'jw-cdn.org', 'jw-cdn.com'];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 6000;

function isPrivateOrLoopbackHost(hostname) {
  const lower = String(hostname || '').toLowerCase();
  if (!lower || lower === 'localhost' || lower.endsWith('.local') || lower.endsWith('.internal')) {
    return true;
  }
  const ipType = net.isIP(lower);
  if (ipType === 4) {
    const parts = lower.split('.').map((p) => Number.parseInt(p, 10));
    if (parts[0] === 10 || parts[0] === 127 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return true; // Reject all raw IP literals
  }
  if (ipType === 6) {
    return true; // Reject all raw IPv6 literals
  }
  return false;
}

function validateAllowedImageUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(host)) return null;

  const isAllowed = ALLOWED_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  );
  if (!isAllowed) return null;

  return parsed.toString();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: true, message: 'Method Not Allowed' });
  }

  const initialRaw = req?.query?.url;
  let currentUrl = validateAllowedImageUrl(Array.isArray(initialRaw) ? initialRaw[0] : initialRaw);
  if (!currentUrl) {
    return res.status(400).json({ error: true, message: 'URL image invalide ou domaine non autorisé.' });
  }

  try {
    let response = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await axios.get(currentUrl, {
        responseType: 'arraybuffer',
        timeout: REQUEST_TIMEOUT_MS,
        maxContentLength: MAX_IMAGE_BYTES,
        maxBodyLength: MAX_IMAGE_BYTES,
        maxRedirects: 0,
        validateStatus: (status) => status >= 200 && status < 400,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/*;q=0.8',
          Referer: 'https://wol.jw.org/',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.location;
        if (!location || hop === MAX_REDIRECTS) {
          return res.status(400).json({ error: true, message: 'Redirection image non autorisée.' });
        }
        const resolvedRedirect = new URL(location, currentUrl).toString();
        const safeNext = validateAllowedImageUrl(resolvedRedirect);
        if (!safeNext) {
          return res.status(400).json({ error: true, message: 'Redirection vers un domaine non autorisé.' });
        }
        currentUrl = safeNext;
        continue;
      }
      break;
    }

    if (!response) {
      return res.status(502).json({ error: true, message: 'Impossible de charger cette image.' });
    }

    const rawContentType = String(response.headers?.['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();

    if (!rawContentType.startsWith('image/') || rawContentType === 'image/svg+xml') {
      return res.status(415).json({ error: true, message: 'Format de fichier image non supporté.' });
    }

    const buffer = Buffer.from(response.data || []);
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return res.status(413).json({ error: true, message: 'Image vide ou trop volumineuse.' });
    }

    res.setHeader('Content-Type', rawContentType);
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=1800');
    return res.status(200).send(buffer);
  } catch {
    return res.status(502).json({ error: true, message: 'Image temporairement inaccessible.' });
  }
}
