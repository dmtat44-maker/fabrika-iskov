// Private rate provider. No client-controlled rate values. Official CBR XML SOAP service.
const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const source='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx';
export async function getTrustedRates(start,end){
 if(!valid(start)||!valid(end)||start>end||end>new Date().toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('rate_range');
 const from=new Date(Date.parse(start)-370*86400000).toISOString().slice(0,10);
 const xml='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRate xmlns="http://web.cbr.ru/"><fromDate>'+from+'T00:00:00</fromDate><ToDate>'+end+'T00:00:00</ToDate></KeyRate></soap:Body></soap:Envelope>';
 const res=await fetch(source,{method:'POST',redirect:'error',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://web.cbr.ru/KeyRate"'},body:xml,signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('rate_http');
 return parseRateResponse(await res.text(),start,end);
}
export function parseRateResponse(xml,start,end){
 if(typeof xml!=='string'||xml.length>2000000||/<!DOCTYPE|<!ENTITY/i.test(xml)||!valid(start)||!valid(end)||start>end)throw Error('rate_xml');
 const rows=[...xml.matchAll(/<KR>([\s\S]*?)<\/KR>/g)].map(m=>{
  const date=m[1].match(/<DT>(\d{4}-\d{2}-\d{2})(?:T[^<]*)?<\/DT>/)?.[1];
  const rate=m[1].match(/<Rate>(\d{1,3}(?:\.\d{1,2})?)<\/Rate>/)?.[1];
  const bps=Math.round(Number(rate)*100);
  if(!valid(date)||!Number.isSafeInteger(bps)||bps<=0||bps>10000)throw Error('rate_row');
  return {from:date,rateBps:bps};
 }).sort((a,b)=>a.from.localeCompare(b.from));
 if(!rows.length||new Set(rows.map(r=>r.from)).size!==rows.length)throw Error('rate_missing_or_duplicate');
 // Require a row for every weekday in requested period or a verified preceding rate.
 // CBR key rate is effective until next change; require response range coverage via latest published row.
 const prior=rows.filter(r=>r.from<=start).at(-1);
 if(!prior||rows.at(-1).from<end)throw Error('rate_coverage_manual');
 const result=[prior,...rows.filter(r=>r.from>start&&r.from<=end)];
 return {source,receivedAt:new Date().toISOString(),rates:result.filter((r,i)=>i===0||r.rateBps!==result[i-1].rateBps)};
}
