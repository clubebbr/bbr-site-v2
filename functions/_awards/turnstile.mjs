export async function verifyTurnstile(token, secret, request, options={}, fetcher=fetch) {
  if (typeof options === 'function') { fetcher = options; options = {}; }
  if (typeof secret !== 'string' || !secret.trim() || typeof token !== 'string' || !token || token.length > 2048) return false;

  const expectedAction = options.action || 'awards_nomination';
  const expectedHostnames = new Set(['clubebbr.com']);
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) body.set('remoteip', ip);

  try {
    const res = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(10000)
    });
    if (!res.ok) return false;
    const data = await res.json();
    const hostOk = expectedHostnames.has(data.hostname) ||
      (options.allowPreview && typeof data.hostname === 'string' && data.hostname.endsWith('.pages.dev'));
    return data.success === true &&
      data.action === expectedAction &&
      hostOk;
  } catch {
    return false;
  }
}
