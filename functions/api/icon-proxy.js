// Proxy de ícones externos para a imagem do perfil (mesma origem, sem CORS).
const ALLOWED = ['cdn.brawlytix.com', 'cdn.brawlify.com', 'e-cdn-images.dzcdn.net', 'cdn-images.dzcdn.net', 'media.ffycdn.net', 'raw.githubusercontent.com'];
export async function onRequestGet({ request }) {
  const url = new URL(request.url).searchParams.get('url') || '';
  let target;
  try { target = new URL(url); } catch { return new Response('URL inválida', { status: 400 }); }
  if (target.protocol !== 'https:' || !ALLOWED.includes(target.hostname)) return new Response('Não permitido', { status: 403 });
  const upstream = await fetch(target.toString());
  if (!upstream.ok) return new Response('Ícone não encontrado', { status: 404 });
  return new Response(upstream.body, { headers: { 'content-type': upstream.headers.get('content-type') || 'image/png', 'cache-control': 'public, max-age=86400' } });
}
