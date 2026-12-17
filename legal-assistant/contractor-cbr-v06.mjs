// V06: bounded weekend coverage; no inferred missing weekdays.
import {createHash} from 'node:crypto';
const source='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx';
const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const next=s=>new Date(Date.parse(s)+86400000).toISOString().slice(0,10);
export function parseRateResponse(xml,start,end){
 if(typeof xml!=='string'||xml.length>2000000||/<!DOCTYPE|<!ENTITY|<soap:Fault\b/i.test(xml)||!valid(start)||!valid(end)||start>end||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('rate_xml');
 const datasets=[...xml.matchAll(/<diffgr:diffgram\b[^>]*>\s*<KeyRate\b[^>]*>([\s\S]*?)<\/KeyRate>\s*<\/diffgr:diffgram>/g)];
 if(datasets.length!==1)throw Error('rate_dataset');
 const data=datasets[0][1], rows=new Map(), ids=new Set();
 const remainder=data.replace(/<KR\b([^>]*)>([\s\S]*?)<\/KR>/g,(_,attrs,body)=>{
  const id=attrs.match(/\bdiffgr:id="(KR\d+)"/)?.[1];
  const m=body.trim().match(/^<DT>(\d{4}-\d{2}-\d{2})T00:00:00(?:\+03:00)?<\/DT>\s*<Rate>(\d{1,3}(?:\.\d{1,2})?)<\/Rate>$/);
  if(!id||ids.has(id)||!m||!valid(m[1])||rows.has(m[1]))throw Error('rate_row_duplicate_or_invalid');
  const rateBps=Math.round(Number(m[2])*100);
  if(rateBps<=0||rateBps>10000||m[1]<start||m[1]>end)throw Error('rate_row');
  ids.add(id);rows.set(m[1],rateBps);return '';
 });
 if(remainder.trim()||!rows.size)throw Error('rate_dataset');
 // CBR publishes weekdays; only bracketed weekends with equal rates or independently verified transition are automatic.
 // Official effective date: https://cbr.ru/rbr/dir_decisions/rsd_2026-04-24_20_02/
 const daily=[];for(let d=start;d<=end;d=next(d)){let rate=rows.get(d);if(rate===undefined){const weekday=new Date(d+'T00:00:00Z').getUTCDay();if(weekday!==0&&weekday!==6)throw Error('rate_coverage_manual');const prev=new Date(Date.parse(d)-(weekday===6?1:2)*86400000).toISOString().slice(0,10),following=new Date(Date.parse(d)+(weekday===6?2:1)*86400000).toISOString().slice(0,10);if(!rows.has(prev)||!rows.has(following))throw Error('rate_coverage_manual');/* Equal adjacent rates are safe; unequal rates require independently verified effective date. */if(rows.get(prev)!==rows.get(following)&&!(prev==='2026-04-24'&&following==='2026-04-27'&&rows.get(prev)===1500&&rows.get(following)===1450))throw Error('rate_transition_manual');rate=rows.get(prev)}daily.push({from:d,rateBps:rate})}
 return {source,receivedAt:new Date().toISOString(),responseSha256:createHash('sha256').update(xml).digest('hex'),start,end,rates:daily.filter((r,i)=>i===0||r.rateBps!==daily[i-1].rateBps)};
}
export async function getTrustedRates(start,end){
 if(!valid(start)||!valid(end)||start>end||end>new Date().toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('rate_range');
 const xml='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRate xmlns="http://web.cbr.ru/"><fromDate>'+start+'T00:00:00</fromDate><ToDate>'+end+'T00:00:00</ToDate></KeyRate></soap:Body></soap:Envelope>';
 const res=await fetch(source,{method:'POST',redirect:'error',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://web.cbr.ru/KeyRate"'},body:xml,signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('rate_http');
 return parseRateResponse(await res.text(),start,end);
}
