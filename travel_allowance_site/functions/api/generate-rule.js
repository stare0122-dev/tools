
// Cloudflare Pages Function
// Privacy-conscious Workers AI rule generation
// Required:
//   Workers AI binding: AI
//   Production variable: AI_FREE_PLAN_CONFIRMED = ON
//
// IMPORTANT:
// AI_FREE_PLAN_CONFIRMED is NOT a billing lock.
// Keep the Cloudflare account on Workers Free.

const MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";
const MAX_PROMPT_CHARS = 100000;
const MAX_OUTPUT_TOKENS = 6000;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, no-cache, must-revalidate",
  "pragma": "no-cache",
  "x-content-type-options": "nosniff"
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: JSON_HEADERS
  });
}

// Best-effort masking of common personal information.
// This does NOT guarantee complete anonymization.
function maskCommonPersonalData(text) {
  return text
    .replace(
      /\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/g,
      "[주민등록번호 마스킹]"
    )
    .replace(
      /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
      "[이메일 마스킹]"
    )
    .replace(
      /(?:\+82[- ]?)?0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}\b/g,
      "[전화번호 마스킹]"
    );
}

function classifyAiError(error) {
  const message = String(error?.message || "").toLowerCase();
  const status = Number(error?.status || error?.statusCode || 0);
  const code = String(error?.code || "").toLowerCase();

  if (
    status === 429 ||
    code.includes("rate") ||
    message.includes("rate limit") ||
    message.includes("quota") ||
    message.includes("neurons") ||
    message.includes("exceeded")
  ) {
    return {
      code: "AI_FREE_LIMIT_REACHED",
      message: "무료 AI 사용 한도에 도달했거나 요청 제한이 발생했습니다. 유료 서비스로 전환하지 않고 요청을 중단했습니다."
    };
  }

  if (
    status === 403 ||
    status === 404 ||
    status === 410 ||
    code.includes("model") ||
    message.includes("model")
  ) {
    return {
      code: "AI_MODEL_UNAVAILABLE",
      message: "선택한 무료 AI 모델을 현재 사용할 수 없습니다. 모델 설정과 Cloudflare 이용 가능 상태를 확인해 주세요."
    };
  }

  return {
    code: "AI_TEMPORARY_ERROR",
    message: "무료 AI 처리 중 일시적인 오류가 발생했습니다. 유료 API로 전환하지 않고 요청을 중단했습니다."
  };
}

export async function onRequestPost({ request, env }) {
  // Reject browser cross-origin requests.
  const origin = request.headers.get("Origin");

  if (origin) {
    try {
      if (
        new URL(origin).origin !==
        new URL(request.url).origin
      ) {
        return jsonResponse({
          ok: false,
          code: "ORIGIN_NOT_ALLOWED",
          message: "허용되지 않은 요청 경로입니다."
        }, 403);
      }
    } catch {
      return jsonResponse({
        ok: false,
        code: "INVALID_ORIGIN",
        message: "요청 출처를 확인할 수 없습니다."
      }, 403);
    }
  }

  // Application-level safety gate.
  // This does NOT lock the Cloudflare billing plan.
  if (env.AI_FREE_PLAN_CONFIRMED !== "ON") {
    return jsonResponse({
      ok: false,
      code: "AI_NOT_ENABLED",
      message: "무료 AI 사용 설정이 확인되지 않아 실행을 중단했습니다."
    }, 503);
  }

  if (!env.AI || typeof env.AI.run !== "function") {
    return jsonResponse({
      ok: false,
      code: "AI_BINDING_MISSING",
      message: "Cloudflare Workers AI 연결(AI)을 찾을 수 없습니다."
    }, 503);
  }

  const contentType =
    request.headers.get("content-type") || "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonResponse({
      ok: false,
      code: "JSON_REQUIRED",
      message: "JSON 형식의 요청만 처리할 수 있습니다."
    }, 415);
  }

  const contentLength = Number(
    request.headers.get("content-length") || 0
  );

  if (contentLength > 150000) {
    return jsonResponse({
      ok: false,
      code: "REQUEST_TOO_LARGE",
      message: "요청 크기가 너무 큽니다. 자료를 나누어 다시 진행해 주세요."
    }, 413);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return jsonResponse({
      ok: false,
      code: "INVALID_JSON",
      message: "요청 형식이 올바르지 않습니다."
    }, 400);
  }

  // The front-end must obtain consent before sending document text.
  if (body?.privacyConsent !== true) {
    return jsonResponse({
      ok: false,
      code: "PRIVACY_CONSENT_REQUIRED",
      message: "AI 서버로 문서 내용을 전송하기 전에 개인정보 처리 안내를 확인하고 동의해 주세요."
    }, 400);
  }

  const rawPrompt =
    typeof body?.prompt === "string"
      ? body.prompt
      : "";

  if (!rawPrompt.trim()) {
    return jsonResponse({
      ok: false,
      code: "EMPTY_PROMPT",
      message: "분석 요청문이 비어 있습니다."
    }, 400);
  }

  if (rawPrompt.length > MAX_PROMPT_CHARS) {
    return jsonResponse({
      ok: false,
      code: "PROMPT_TOO_LARGE",
      message: "분석 자료가 너무 큽니다. 자료를 나누어 다시 진행해 주세요."
    }, 413);
  }

  // Best-effort masking before AI transmission.
  const prompt = maskCommonPersonalData(rawPrompt);

  try {
    const result = await env.AI.run(MODEL_ID, {
      prompt:
        prompt +
        "\n\n중요한 출력 지침:\n" +
        "1. 마크다운 코드펜스 없이 JSON 객체 하나만 반환하라.\n" +
        "2. JSON 외의 설명이나 인사말을 쓰지 마라.\n" +
        "3. 확인할 수 없는 법령 조항이나 근거를 만들어내지 마라.\n" +
        "4. 자료에 근거가 없으면 추측하지 말고 확인 필요로 표시하라.\n" +
        "5. 문서의 개인정보를 답변에 불필요하게 재현하지 마라.",
      temperature: 0.1,
      max_tokens: MAX_OUTPUT_TOKENS
    });

    const output =
      result?.response ||
      result?.result?.response ||
      result?.output_text ||
      "";

    if (
      typeof output !== "string" ||
      !output.trim()
    ) {
      console.error(
        "Workers AI rule generation: empty response"
      );

      return jsonResponse({
        ok: false,
        code: "AI_EMPTY_RESPONSE",
        message: "AI가 결과를 반환하지 않았습니다. 자료를 나누어 다시 시도해 주세요."
      }, 502);
    }

    return jsonResponse({
      ok: true,
      output,
      model: MODEL_ID,
      privacy: {
        provider: "Cloudflare Workers AI",
        personalDataMasking: "best_effort",
        notice: "일반적인 개인정보 패턴을 일부 마스킹했지만 완전한 비식별화를 보장하지 않습니다."
      }
    });

  } catch (error) {
    const classified = classifyAiError(error);

    // Never log prompts, documents, outputs or raw error messages.
    console.error(
      "Workers AI rule generation failed:",
      classified.code
    );

    const status =
      classified.code === "AI_FREE_LIMIT_REACHED"
        ? 429
        : classified.code === "AI_MODEL_UNAVAILABLE"
          ? 503
          : 502;

    return jsonResponse({
      ok: false,
      code: classified.code,
      message: classified.message
    }, status);
  }
}

export async function onRequest(context) {
  if (context.request.method !== "POST") {
    return jsonResponse({
      ok: false,
      code: "METHOD_NOT_ALLOWED",
      message: "POST 요청만 허용됩니다."
    }, 405);
  }

  return onRequestPost(context);
}
