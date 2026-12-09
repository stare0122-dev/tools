export async function onRequestPost({ request, env }) {
  const ok = Boolean(env.ADMIN_PASSWORD) && request.headers.get("Authorization") === `Bearer ${env.ADMIN_PASSWORD}`;
  return new Response(ok ? "ok" : "인증 실패", { status: ok ? 200 : 401 });
}
