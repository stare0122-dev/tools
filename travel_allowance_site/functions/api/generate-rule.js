// Cloudflare Pages Function: free-tier-only Workers AI rule generation.
// Enable only after confirming the Cloudflare account remains on the Workers Free plan.
// On Workers Paid, usage above the free allocation can be billed.
export async function onRequestPost({ request, env }) {
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

  if (env.AI_FREE_PLAN_CONFIRMED !== "ON" || !env.AI) {
    return new Response(JSON.stringify({
      ok: false,
      code: "AI_NOT_ENABLED",
      message: "무료 AI 연결이 아직 활성화되지 않았습니다. Cloudflare Workers Free 요금제와 무료 사용 조건을 확인하기 전에는 AI 호출을 실행하지 않습니다."
    }), { status: 503, headers });
  }

  let body;
  try { body = await request.json(); }
  catch { return new Response(JSON.stringify({ ok:false, message:"요청 형식이 올바르지 않습니다." }), { status:400, headers }); }

  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  if (!prompt.trim()) {
    return new Response(JSON.stringify({ ok:false, message:"분석 요청문이 비어 있습니다." }), { status:400, headers });
  }
  if (prompt.length > 48000) {
    return new Response(JSON.stringify({
      ok:false,
      code:"PROMPT_TOO_LARGE",
      message:"분석 자료가 너무 큽니다. 자료를 나누어 다시 진행하거나 대체 요청문 방식으로 진행해 주세요."
    }), { status:413, headers });
  }

  try {
    const result = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      prompt: prompt + "\n\n중요: 출력은 마크다운 코드펜스 없이 JSON 객체 하나만 반환하라. JSON 외 설명은 쓰지 마라.",
      temperature: 0.1,
      max_tokens: 6000
    });
    const output = result?.response || result?.result?.response || "";
    if (!output) throw new Error("EMPTY_AI_RESPONSE");
    return new Response(JSON.stringify({ ok:true, output }), { status:200, headers });
  } catch (error) {
    // No paid-provider fallback and no automatic plan upgrade.
    return new Response(JSON.stringify({
      ok:false,
      code:"FREE_AI_UNAVAILABLE",
      message:"무료 AI 사용량을 초과했거나 일시적인 AI 오류가 발생했습니다. 자동 생성을 중단했습니다. 유료 API로 전환하지 않고, 프롬프트와 원본 파일을 직접 첨부하는 방식으로 진행해 주세요."
    }), { status:503, headers });
  }
}

export async function onRequest(context) {
  if (context.request.method !== "POST") {
    return new Response(JSON.stringify({ ok:false, message:"POST 요청만 허용됩니다." }), {
      status:405,
      headers:{ "content-type":"application/json; charset=utf-8", "cache-control":"no-store" }
    });
  }
  return onRequestPost(context);
}
