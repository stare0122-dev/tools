const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers});
export async function onRequestPost({request,env}) {
  if (!env.YES24_TEST_PASSWORD || !env.YES24_API_KEY) return json({error:'서버 Secret 설정을 확인하세요.'},503);
  if (request.headers.get('Authorization') !== `Bearer ${env.YES24_TEST_PASSWORD}`) return json({error:'시험용 암호가 올바르지 않습니다.'},401);
  let body; try { body=await request.json(); } catch { return json({error:'잘못된 요청입니다.'},400); }
  const isbn=String(body?.isbn ?? '');
  if (!/^\d{13}$/.test(isbn)) return json({error:'ISBN13 숫자 13자리를 입력하세요.'},400);
  const url=new URL('https://apis.yes24.com/v1/goods/itemDetail');
  url.searchParams.set('query',isbn); url.searchParams.set('detail','Y');
  try {
    const r=await fetch(url,{headers:{'X-Api-Key':env.YES24_API_KEY,'Accept':'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000)});
    if (!r.ok) return json({error:`YES24 HTTP 오류 (${r.status})`},502);
    const p=await r.json();
    if (!p.success) return json({error:'YES24 조회 실패',code:p.errorCode ?? null},422);
    const items=p.data?.items;
    if (!Array.isArray(items)) return json({error:'예상과 다른 응답 구조입니다.'},502);
    return json({success:true,items:items.map(x=>({title:x.title,author:x.author,publisher:x.publisher,isbn13:x.isbn13,shopPrice:x.shopPrice,salePrice:x.salePrice,publishDate:x.publishDate,pages:x.pages,itemStatus:x.itemStatus,link:x.link}))});
  } catch {return json({error:'YES24 통신 또는 응답 처리 실패'},502);}
}
