export async function onRequestGet({ env }) {
  const hasValue = value => typeof value === 'string' && value.trim().length > 0;
  const turnstileKeys = Object.keys(env).filter(name => /TURNSTILE/i.test(name)).sort();
  return new Response(JSON.stringify({
    turnstileSecret: hasValue(env.TURNSTILE_SECRET),
    turnstileSecretType: typeof env.TURNSTILE_SECRET,
    turnstileSecretKey: hasValue(env.TURNSTILE_SECRET_KEY),
    turnstileSecretKeyType: typeof env.TURNSTILE_SECRET_KEY,
    turnstileKeys,
    awardsAdminSecret: hasValue(env.AWARDS_ADMIN_SECRET),
    punicoesAdminPassword: hasValue(env.PUNICOES_ADMIN_PASSWORD),
    awardsDatabase: Boolean(env.AWARDS_DB)
  }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
