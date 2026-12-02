const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "Content-Type"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestGet({ request, env }) {
  try {
    const key = env.OPINET_API_KEY;
    if (!key) return json({ error: "서버에 오피넷 API 키가 설정되지 않았습니다." }, 503);

    const incoming = new URL(request.url);
    const date = incoming.searchParams.get("date") || "";
    const prodcd = incoming.searchParams.get("prodcd") || "";

    if (!/^\d{8}$/.test(date)) return json({ error: "조회 날짜 형식이 올바르지 않습니다." }, 400);
    if (!["B027", "D047", "K015"].includes(prodcd)) return json({ error: "지원하지 않는 유종입니다." }, 400);

    // 오피넷 최근 7일간 전국 일일 평균가격 API.
    // API 인증키는 브라우저에 노출하지 않고 Pages Secret에서 읽습니다.
    const upstream = new URL("https://www.opinet.co.kr/api/avgRecentPrice.do");
    upstream.searchParams.set("code", key);
    upstream.searchParams.set("out", "json");
    upstream.searchParams.set("date", date);
    upstream.searchParams.set("prodcd", prodcd);

    const response = await fetch(upstream.toString(), {
      method: "GET",
      headers: { "Accept": "application/json" },
      cf: { cacheTtl: 1800, cacheEverything: true }
    });
    if (!response.ok) return json({ error: `오피넷 응답 오류 (${response.status})` }, 502);

    const payload = await response.json();
    const raw = payload?.RESULT?.OIL ?? payload?.result?.oil ?? payload?.OIL ?? [];
    const rows = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    const found = rows.find(row =>
      String(row.PRODCD ?? row.prodcd ?? "") === prodcd &&
      (!row.DATE && !row.TRADE_DT || String(row.DATE ?? row.TRADE_DT) === date)
    ) || rows.find(row => String(row.PRODCD ?? row.prodcd ?? "") === prodcd);

    const price = Number(found?.PRICE ?? found?.price);
    if (!Number.isFinite(price) || price <= 0) {
      return json({
        error: "해당 날짜의 전국 평균 유가 자료가 없습니다. 조회 가능 기간(최근 7일)을 확인해 주세요."
      }, 404);
    }

    return json({
      date: String(found.DATE ?? found.TRADE_DT ?? date),
      prodcd,
      price
    });
  } catch (error) {
    return json({ error: "오피넷 자료를 불러오지 못했습니다. API 키, 응답 형식 또는 통신 상태를 확인해 주세요." }, 502);
  }
}
