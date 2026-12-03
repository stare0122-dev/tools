
/*
 * 행정문서 자동검토 - 무료 AI 규칙 생성
 * Cloudflare Pages Functions
 *
 * 파일 위치:
 * functions/api/generate-rule.js
 *
 * 필요한 Cloudflare 설정:
 * 1. Workers AI binding 이름: AI
 * 2. 환경변수 AI_FREE_PLAN_CONFIRMED = ON
 */

const MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";

// 입력 길이 제한
const MAX_PROMPT_CHARS = 70000;

// AI 출력 토큰 제한
const MAX_COMPLETION_TOKENS = 3000;

// JSON 응답 공통 함수
function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

// 개인정보 패턴 추가 마스킹
// 완전한 개인정보 제거를 보장하는 기능은 아닙니다.
function maskSensitiveInfo(text) {
  if (typeof text !== "string") return "";

  let result = text;

  // 주민등록번호 형태
  result = result.replace(
    /\b(\d{6})-?([1-8]\d{6})\b/g,
    "$1-*******"
  );

  // 이메일
  result = result.replace(
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[이메일 마스킹]"
  );

  // 휴대전화 및 일반 전화번호 형태
  result = result.replace(
    /(?:\+82[- ]?)?0\d{1,2}[- ]?\d{3,4}[- ]?\d{4}/g,
    "[전화번호 마스킹]"
  );

  return result;
}

// AI 응답에서 텍스트 추출
function extractGeneratedText(result) {
  // Gemma 4의 Chat Completion 응답 형식
  const content = result?.choices?.[0]?.message?.content;

  if (typeof content === "string" && content.trim()) {
    return content.trim();
  }

  // 다른 응답 형식에 대한 호환 처리
  if (
    typeof result?.response === "string" &&
    result.response.trim()
  ) {
    return result.response.trim();
  }

  if (
    typeof result?.output_text === "string" &&
    result.output_text.trim()
  ) {
    return result.output_text.trim();
  }

  // 일부 모델의 배열형 콘텐츠 처리
  if (Array.isArray(content)) {
    const combined = content
      .filter(item => typeof item?.text === "string")
      .map(item => item.text)
      .join("\n")
      .trim();

    if (combined) return combined;
  }

  return "";
}

// AI 응답에서 JSON 객체 추출
function parseGeneratedJson(text) {
  if (!text || typeof text !== "string") {
    throw new Error("EMPTY_TEXT");
  }

  let cleaned = text.trim();

  // Markdown 코드 블록 제거
  cleaned = cleaned
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  // 우선 전체 문자열 JSON 파싱
  try {
    const parsed = JSON.parse(cleaned);

    if (
      parsed &&
      typeof parsed === "object" &&
      !Array.isArray(parsed)
    ) {
      return parsed;
    }
  } catch (_) {
    // 아래에서 JSON 영역을 다시 추출합니다.
  }

  // 앞뒤 설명 문장이 섞인 경우 첫 JSON 객체 추출
  const start = cleaned.indexOf("{");

  if (start < 0) {
    throw new Error("JSON_NOT_FOUND");
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < cleaned.length; i++) {
    const char = cleaned[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}") {
      depth--;

      if (depth === 0) {
        const jsonText = cleaned.slice(start, i + 1);
        const parsed = JSON.parse(jsonText);

        if (
          parsed &&
          typeof parsed === "object" &&
          !Array.isArray(parsed)
        ) {
          return parsed;
        }

        break;
      }
    }
  }

  throw new Error("INVALID_JSON");
}

// POST 요청 처리
export async function onRequestPost({ request, env }) {
  try {
    // 같은 사이트에서 온 요청인지 확인
    const origin = request.headers.get("Origin");

    if (origin) {
      const requestOrigin = new URL(request.url).origin;

      if (origin !== requestOrigin) {
        return jsonResponse({
          success: false,
          error: "INVALID_ORIGIN",
          message: "허용되지 않은 요청입니다."
        }, 403);
      }
    }

    // 무료 AI 사용 설정 확인
    if (env.AI_FREE_PLAN_CONFIRMED !== "ON") {
      return jsonResponse({
        success: false,
        error: "AI_NOT_ENABLED",
        message: "AI 사용 설정이 완료되지 않았습니다."
      }, 503);
    }

    // Workers AI 연결 확인
    if (!env.AI) {
      return jsonResponse({
        success: false,
        error: "AI_BINDING_MISSING",
        message: "Cloudflare AI 연결 설정을 확인해 주세요."
      }, 503);
    }

    // 요청 본문 읽기
    let body;

    try {
      body = await request.json();
    } catch (_) {
      return jsonResponse({
        success: false,
        error: "INVALID_REQUEST",
        message: "요청 데이터를 읽을 수 없습니다."
      }, 400);
    }

    const prompt = body?.prompt;

    // 개인정보 전송 동의 확인
    if (body?.privacyConsent !== true) {
      return jsonResponse({
        success: false,
        error: "PRIVACY_CONSENT_REQUIRED",
        message: "AI 서비스로 자료를 전송하려면 동의가 필요합니다."
      }, 400);
    }

    // 프롬프트 유효성 검사
    if (
      typeof prompt !== "string" ||
      !prompt.trim()
    ) {
      return jsonResponse({
        success: false,
        error: "EMPTY_PROMPT",
        message: "AI에 전달할 검토 자료가 없습니다."
      }, 400);
    }

    if (prompt.length > MAX_PROMPT_CHARS) {
      return jsonResponse({
        success: false,
        error: "PROMPT_TOO_LONG",
        message:
          "자료의 분량이 너무 많습니다. 자료를 나누어 다시 시도해 주세요."
      }, 413);
    }

    // 개인정보 패턴 추가 마스킹
    const safePrompt = maskSensitiveInfo(prompt);

    // AI에게 전달할 시스템 지침
    const systemPrompt = `
당신은 대한민국 공공기관의 행정문서 검토 규칙을 설계하는 전문가입니다.

사용자가 제공한 지침, 규정, 서식, 참고자료를 분석하여
행정문서 자동검토에 사용할 수 있는 규칙을 작성하세요.

다음 원칙을 반드시 지키세요.

1. 제공된 자료에 근거하여 규칙을 작성하세요.
2. 자료에 없는 법령이나 기준을 임의로 만들어내지 마세요.
3. 근거가 불분명하면 확인이 필요하다고 표시하세요.
4. 필수 확인 항목과 권고 확인 항목을 구분하세요.
5. 검토 대상 문서에서 실제로 확인할 수 있는 기준을 작성하세요.
6. 예외사항이 있으면 별도로 정리하세요.
7. 법적 적합성을 확정적으로 보증하지 마세요.
8. 결과는 반드시 JSON 객체로 작성하세요.
9. JSON 바깥에 설명이나 Markdown을 붙이지 마세요.

가능하면 다음 항목을 포함하세요.

{
  "ruleName": "검토 규칙 이름",
  "purpose": "검토 목적",
  "scope": "검토 범위",
  "references": [],
  "reviewItems": [
    {
      "id": "R001",
      "name": "검토 항목",
      "description": "확인할 내용",
      "criteria": "판정 기준",
      "severity": "필수 또는 권고",
      "evidence": "근거 자료",
      "exceptions": []
    }
  ],
  "notes": [],
  "limitations": []
}

자료가 부족한 항목은 임의로 추측하지 말고
확인 필요 사항으로 표시하세요.
`;

    // Gemma 4 AI 실행
    const result = await env.AI.run(MODEL_ID, {
      messages: [
        {
          role: "system",
          content: systemPrompt
        },
        {
          role: "user",
          content: safePrompt
        }
      ],

      // 추론 기능 비활성화: 응답 시간 단축 시도
      chat_template_kwargs: {
        enable_thinking: false
      },

      // JSON 출력 요청
      response_format: {
        type: "json_object"
      },

      temperature: 0.1,

      // 생성 분량 제한
      max_completion_tokens: MAX_COMPLETION_TOKENS
    });

    // 응답 텍스트 추출
    const generatedText = extractGeneratedText(result);

    if (!generatedText) {
      console.error(
        "Workers AI empty response",
        JSON.stringify({
          model: MODEL_ID,
          resultKeys: Object.keys(result || {}),
          hasChoices: Array.isArray(result?.choices)
        })
      );

      return jsonResponse({
        success: false,
        error: "AI_EMPTY_RESPONSE",
        message:
          "AI가 빈 응답을 반환했습니다. 자료 분량을 줄인 뒤 다시 시도해 주세요."
      }, 502);
    }

    // JSON 변환
    let generatedRule;

    try {
      generatedRule = parseGeneratedJson(generatedText);
    } catch (error) {
      console.error(
        "Workers AI JSON parsing failed",
        error?.message || "UNKNOWN"
      );

      return jsonResponse({
        success: false,
        error: "AI_INVALID_JSON",
        message:
          "AI가 규칙을 JSON 형식으로 완성하지 못했습니다. 자료를 줄여 다시 시도해 주세요."
      }, 502);
    }

    // 정상 응답
    return jsonResponse({
      success: true,
      rule: generatedRule,
      generatedRule: generatedRule,
      generatedText: generatedText,
      model: MODEL_ID
    }, 200);

  } catch (error) {
    // 개인정보나 원문 자료가 로그에 남지 않도록
    // 오류 이름만 기록합니다.
    console.error(
      "Workers AI rule generation failed",
      error?.name || "UnknownError"
    );

    return jsonResponse({
      success: false,
      error: "AI_GENERATION_FAILED",
      message:
        "AI 규칙 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
    }, 502);
  }
}
