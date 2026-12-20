// V10: official effective-date snapshot; unsupported gaps fail closed.
import {workingDay} from "./contractor-calendar-v10.mjs";
export const dailySource="https://www.cbr.ru/hd_base/KeyRate/?UniDbQuery.From=17.09.2013&UniDbQuery.Posted=True";
export const effectiveSource="https://www.cbr.ru/Collection/Collection/File/64578/Bbs2611r.pdf#page=87";
const transitions=[["2025-12-22",1600],["2026-02-16",1550],["2026-03-23",1500],["2026-04-27",1450],["2026-06-22",1425],["2026-07-27",1400]];
const known=d=>d>="2025-12-22"&&d<="2026-12-18"?transitions.filter(r=>r[0]<=d).at(-1)?.[1]:undefined;
import {createHash} from 'node:crypto';
const source='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx';
const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const next=s=>new Date(Date.parse(s)+86400000).toISOString().slice(0,10);
export function parseRateResponse(xml,start,end,queryStart=start,queryEnd=end){
 if(typeof xml!=='string'||xml.length>2000000||/<!DOCTYPE|<!ENTITY|<soap:Fault\b/i.test(xml)||!valid(start)||!valid(end)||start>end||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('rate_xml');
 if(!valid(queryStart)||!valid(queryEnd)||queryStart>start||queryEnd<end)throw Error('rate_query_range');
 if(!/<soap:Envelope\b[^>]*xmlns:soap="http:\/\/schemas.xmlsoap.org\/soap\/envelope\/"/.test(xml)||!/<soap:Body>\s*<KeyRateResponse xmlns="http:\/\/web.cbr.ru\/">\s*<KeyRateResult>/.test(xml)||!/<\/KeyRateResult>\s*<\/KeyRateResponse>\s*<\/soap:Body>\s*<\/soap:Envelope>\s*$/.test(xml)||!/<xs:schema\b[^>]*id="KeyRate"/.test(xml)||!/<xs:element\b[^>]*name="KR"/.test(xml)||!/<xs:element\b[^>]*name="DT"[^>]*type="xs:dateTime"/.test(xml)||!/<xs:element\b[^>]*name="Rate"[^>]*type="xs:decimal"/.test(xml)||!xml.includes('urn:schemas-microsoft-com:xml-diffgram-v1'))throw Error('rate_schema');
 const datasets=[...xml.matchAll(/<diffgr:diffgram\b[^>]*>\s*<KeyRate\b[^>]*>([\s\S]*?)<\/KeyRate>\s*<\/diffgr:diffgram>/g)];
 if(datasets.length!==1)throw Error('rate_dataset');
 const data=datasets[0][1], rows=new Map(), ids=new Set();
 const remainder=data.replace(/<KR\b([^>]*)>([\s\S]*?)<\/KR>/g,(_,attrs,body)=>{
  const id=attrs.match(/\bdiffgr:id="(KR\d+)"/)?.[1];
  const m=body.trim().match(/^<DT>(\d{4}-\d{2}-\d{2})T00:00:00(?:\+03:00)?<\/DT>\s*<Rate>(\d{1,3}(?:\.\d{1,2})?)<\/Rate>$/);
  if(!id||ids.has(id)||!m||!valid(m[1])||rows.has(m[1]))throw Error('rate_row_duplicate_or_invalid');
  const rateBps=Math.round(Number(m[2])*100);
  if(rateBps<=0||rateBps>10000||m[1]<queryStart||m[1]>queryEnd)throw Error('rate_row');
  ids.add(id);rows.set(m[1],rateBps);return '';
 });
 if(remainder.trim()||!rows.size)throw Error('rate_dataset');
 // Every explicit row in the verified period must agree with the official effective-date table.
 for(const [d,r] of rows)if(known(d)!==undefined&&known(d)!==r)throw Error('rate_conflict');
 const daily=[];for(let d=start;d<=end;d=next(d)){if(known(d)===undefined)throw Error('rate_snapshot_manual');let rate=rows.get(d);if(rate===undefined){
   if(workingDay(d)||known(d)===undefined)throw Error('rate_coverage_manual');
   const prev=[...rows.keys()].filter(k=>k<d).sort().at(-1),following=[...rows.keys()].filter(k=>k>d).sort()[0];
   if(!prev||!following||known(prev)!==rows.get(prev)||known(following)!==rows.get(following))throw Error('rate_coverage_manual');
   rate=known(d);
 }daily.push({from:d,rateBps:rate})}
 return {source,effectiveSource,dailySource,receivedAt:new Date().toISOString(),responseSha256:createHash('sha256').update(xml).digest('hex'),start,end,rates:daily.filter((r,i)=>i===0||r.rateBps!==daily[i-1].rateBps)};
}
export async function getTrustedRates(start,end){
 if(!valid(start)||!valid(end)||start>end||end>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date())||Date.parse(end)-Date.parse(start)>366*86400000)throw Error('rate_range');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
 const queryStart=new Date(Date.parse(start)-14*86400000).toISOString().slice(0,10),queryEnd=[today,new Date(Date.parse(end)+14*86400000).toISOString().slice(0,10)].sort()[0];
 const xml='<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRate xmlns="http://web.cbr.ru/"><fromDate>'+queryStart+'T00:00:00</fromDate><ToDate>'+queryEnd+'T00:00:00</ToDate></KeyRate></soap:Body></soap:Envelope>';
 const res=await fetch(source,{method:'POST',redirect:'error',headers:{'Content-Type':'text/xml; charset=utf-8',SOAPAction:'"http://web.cbr.ru/KeyRate"'},body:xml,signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('rate_http');
 return parseRateResponse(await res.text(),start,end,queryStart,queryEnd);
}


