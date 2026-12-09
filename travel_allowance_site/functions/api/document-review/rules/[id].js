const ID = /^[a-z0-9-]{1,40}$/;
const authed = (req, env) =>
  Boolean(env.ADMIN_PASSWORD) && req.headers.get("Authorization") === `Bearer ${env.ADMIN_PASSWORD}`;
const fail = (msg, status) => new Response(msg, { status });
 
export async function onRequestGet({ params, env }) {
  const v = await env.RULES.get("rule:" + params.id);
  return v ? new Response(v, { headers: { "Content-Type": "application/json" } })
           : fail("규칙 없음", 404);
}
 
export async function onRequestPut({ params, env, request }) {
  if (!authed(request, env)) return fail("인증 실패", 401);
  let r;
  try { r = await request.json(); } catch { return fail("JSON 형식 오류", 400); }
  const err = validate(r, params.id);
  if (err) return fail(err, 400);
  await env.RULES.put("rule:" + params.id, JSON.stringify(r), {
    metadata: { name: r.name, icon: r.icon || "📄",
                description: (r.description || "").slice(0, 200),
                fileTypes: r.fileTypes }
  });
  return Response.json({ ok: true });
}
 
export async function onRequestDelete({ params, env, request }) {
  if (!authed(request, env)) return fail("인증 실패", 401);
  await env.RULES.delete("rule:" + params.id);
  return Response.json({ ok: true });
}
 
const TYPES = ["requiredText","forbiddenText","textOrder","regexFormat",
  "lengthLimit","paragraphStyle","pageSetup","tableHeader","emptyCell",
  "xlsxSheet","xlsxCell","xlsxFormat"];
 
function validate(r, id) {
  if (!ID.test(id) || r.id !== id) return "id가 올바르지 않거나 주소와 다릅니다";
  if (r.schemaVersion !== 1) return "schemaVersion은 1이어야 합니다";
  if (!r.name) return "name 누락";
  if (!Array.isArray(r.rules) || !r.rules.length) return "rules가 비어 있습니다";
  const seen = new Set();
  for (const x of r.rules) {
    if (!x.ruleId || seen.has(x.ruleId)) return `ruleId 누락/중복: ${x.ruleId}`;
    seen.add(x.ruleId);
    if (!TYPES.includes(x.type)) return `지원하지 않는 type: ${x.type}`;
    if (!x.title || !x.reason) return `${x.ruleId}: title/reason 누락`;
    for (const k of ["match","find","expect"]) {
      if (x.params?.[k]) try { new RegExp(x.params[k]); }
      catch { return `${x.ruleId}: 정규식 오류(${k})`; }
    }
  }
  return null;
}
