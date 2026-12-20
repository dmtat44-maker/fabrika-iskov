// FI-019 V10: closed internal workflow. No public release.
import * as v3 from './contractor-calculation-v03.mjs';
import {createHash} from 'node:crypto';
import {serverCalendar,calendarSource,adjustedPeriodEnd} from './contractor-calendar-v10.mjs';
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const money=x=>Number.isSafeInteger(x)&&x>=0;
const norm=x=>typeof x==='string'?x.normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase():'';
const day=x=>typeof x==='string'&&/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x?x:null;
const review=reason=>({status:'review',reason,release:false,sale:false});
const guard=f=>x=>{try{return f(x)}catch{return review('invalid_input')}};
const good=x=>x?.status==='draft';
const keys=['consumer_delay','consumer_voluntary','general_delay','general_voluntary'];
const dedup=(xs,key)=>new Set(xs.map(key)).size===xs.length;
const evidence=x=>norm(x.document)+'#'+norm(x.line);
const clean=x=>typeof x==='string'&&x.length<=512&&!/[\p{C}\p{Default_Ignorable_Code_Point}]/u.test(x)&&norm(x)!=='';
const validEvidence=x=>obj(x)&&clean(x.id)&&clean(x.document)&&typeof x.line==='string'&&/^[1-9]\d{0,8}$/.test(x.line);
export const ledger=guard(x=>{
 if(!obj(x)||!day(x.asOf)||!Array.isArray(x.payments)||!x.payments.length||x.payments.length>1000||x.verified!==true||!norm(x.contractId))return review('ledger');
 const ps=x.payments;
 if(ps.some(p=>!validEvidence(p)||!day(p.date)||p.date>x.asOf||!money(p.amount)||!p.amount||!['advance','refund'].includes(p.kind)||norm(p.contractId)!==norm(x.contractId)||p.verified!==true||!clean(p.bankId))||!dedup(ps,p=>norm(p.bankId))||!dedup(ps,p=>norm(p.id))||!dedup(ps,evidence))return review('payment_duplicate_or_invalid');
 const sorted=[...ps].sort((a,b)=>a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind));
 let advance=0n,returned=0n;
 for(const p of sorted){if(p.kind==='advance')advance+=BigInt(p.amount);else returned+=BigInt(p.amount);if(returned>advance||advance>BigInt(Number.MAX_SAFE_INTEGER))return review('payment_balance')}
 if(!advance)return review('no_advance');
 return {status:'draft',advance:Number(advance),returned:Number(returned),balance:Number(advance-returned),payments:sorted,asOf:x.asOf};
});
const holdings=guard(x=>{
 if(!obj(x)||!Array.isArray(x.holdings)||x.holdings.some(h=>!validEvidence(h)||!norm(h.eventId)||!money(h.amount)||h.disputed!==false||h.verified!==true||!day(h.date)||h.date>x.asOf||!['work','expense','contractor_loss'].includes(h.kind))||!dedup(x.holdings,h=>norm(h.id))||!dedup(x.holdings,evidence)||!dedup(x.holdings,h=>norm(h.eventId)))return review('holdings');
 const hs=x.holdings;
 for(const h of hs){
  if(h.kind==='contractor_loss')return review('contractor_loss_manual');
  if(h.date>x.noticeDate)return review('holding_after_notice');
  if(h.kind==='expense'&&h.workPriceOverlap==='included'){
   const work=hs.find(w=>w.kind==='work'&&norm(w.id)===norm(h.workId));
   if(!work)return review('expense_without_work');
   const total=hs.filter(e=>e.kind==='expense'&&e.workPriceOverlap==='included'&&norm(e.workId)===norm(work.id)).reduce((a,e)=>a+BigInt(e.amount),0n);
   if(total>BigInt(work.amount))return review('expense_exceeds_work');
  }
 }
 if(hs.some(h=>h.kind==='expense'&&!['included','excluded'].includes(h.workPriceOverlap)))return review('expense_overlap');
 // Nonzero disputed/contractual/setoff deductions are deliberately manual until independent admission.
 if(x.mode!=='consumer_delay'&&hs.some(h=>h.amount>0))return review('deduction_or_setoff_manual');
 return {status:'draft',holdings:hs};
});
// Qualification is an independent server input, never a request property.
const canonical=v=>JSON.stringify(v,(_k,x)=>obj(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
export const requestDigest=x=>createHash('sha256').update(canonical(x)).digest('hex');
const snapshotMeta=new Set(['text','templateHash','documentHash','requestHash','qualificationRef','documentReviewRequired','internalOnly','finalReview','rateAudit']);
export const documentIdentity=(snapshot,requestHash)=>requestDigest({schema:'FI019-V10',requestHash,text:snapshot.text,templateHash:snapshot.templateHash,calculation:Object.fromEntries(Object.entries(snapshot).filter(([k])=>!snapshotMeta.has(k)))});

const moscowDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());
const safeLine=x=>clean(x)&&!/[\p{Zl}\p{Zp}\[\]{}<>]/u.test(x)&&!/(требу[юе]|взыск|уплат|выплат|перечисл|вернут|возмест|пен[яию]|неустойк|процент|руб\.?|₽|%)/iu.test(x.normalize('NFKC'));
const evidenceRef=x=>safeLine(x)&&x.length<=160;
const place=x=>evidenceRef(x)&&/^[\p{L}][\p{L} .,’'–-]{0,80}$/u.test(x);
function workCheck(w,asOf,notice,mode){
 if(!obj(w)||!evidenceRef(w.evidence)||!evidenceRef(w.workId)||w.termKind!=='period_days'||!day(w.plannedStart)||!day(w.plannedEnd)||w.plannedEnd<w.plannedStart||!Object.hasOwn(w,'actualStart')||!Object.hasOwn(w,'actualEnd')||!Object.hasOwn(w,'changedDemand')||[w.actualStart,w.actualEnd,w.changedDemand].some(a=>a!==null&&(!day(a)||a>asOf))||w.actualEnd&&(!w.actualStart||w.actualEnd<w.actualStart))return review('work_events_required');
 let startDue,endDue;try{startDue=adjustedPeriodEnd(w.plannedStart);endDue=adjustedPeriodEnd(w.plannedEnd)}catch{return review('work_calendar_manual')}
 const late=(due,actual)=>notice>due&&(!actual||actual>due);
 const startLate=late(startDue,w.actualStart),endLate=late(endDue,w.actualEnd);
 if(w.changedDemand&&w.changedDemand<startDue)return review('changed_demand_manual');
 if(mode==='general_delay'&&(!startLate||w.actualEnd&&w.actualEnd<=notice))return review('article715_manual');
 if(mode==='consumer_delay'&&!startLate&&!endLate)return review('no_work_breach');
 return {status:'draft',startDue,endDue,startLate,endLate};
}
export const penaltyScopeHash=(x,pb)=>requestDigest({contractId:x.contractId,asOf:x.asOf,workId:pb.workId,priceScope:pb.scope,priceBasisHash:requestDigest(pb)});
const penaltyHistory=(x,p,pb,h,used)=>{
 if(!obj(h)||h.complete!==true||h.asOf!==x.asOf||h.scopeHash!==penaltyScopeHash(x,pb)||!evidenceRef(h.recordRef)||!Array.isArray(h.entries)||h.entries.length>100)return review('penalty_history_required');
 const es=h.entries;
 if(es.some(e=>!validEvidence(e)||e.verified!==true||!clean(e.transactionId)||!clean(e.breachId)||!clean(e.workId)||norm(e.contractId)!==norm(x.contractId)||e.priceScope!==pb.scope||(pb.scope==='separate'&&norm(e.workId)!==norm(pb.workId))||!day(e.start)||!day(e.end)||e.end<e.start||e.end>x.asOf||!money(e.amount)||e.amount===0||[...used,p].some(u=>norm(u.id)===norm(e.id)||evidence(u)===evidence(e)||norm(u.bankId)===norm(e.transactionId))))return review('penalty_history_invalid');
 if(!dedup(es,e=>norm(e.id))||!dedup(es,evidence)||!dedup(es,e=>norm(e.transactionId)))return review('penalty_history_duplicate');
 const overlaps=(a,b)=>a.start<=b.end&&b.start<=a.end;
 if(es.some((a,i)=>overlaps(a,p)||es.slice(0,i).some(b=>overlaps(a,b))))return review('penalty_history_overlap');
 const consumed=es.reduce((sum,e)=>sum+BigInt(e.amount),0n);
 if(consumed>=BigInt(p.price))return review('penalty_cap_exhausted');
 return {status:'draft',priorUsed:Number(consumed),previousPeriods:es.map(e=>({breachId:norm(e.breachId),start:e.start,end:e.end,amount:e.amount}))};
};
const calculateInternal=(x,trustedRates,qualification)=>{
 if(!obj(x)||!obj(x.facts)||!obj(x.journal)||!keys.includes(x.facts.mode)||!['before_delivery','after_delivery'].includes(x.phase)||!day(x.asOf)||x.asOf!==x.journal.asOf||norm(x.contractId)!==norm(x.journal.contractId)||!norm(x.contractId))return review('context');
 if(x.asOf>moscowDay())return review('future_asof');
 const f=x.facts;if(['advance','returned','payments','principal'].some(k=>Object.hasOwn(f,k)||Object.hasOwn(x,k)))return review('parallel_payment_input');
 if(f.qualified!==true||f.specialContract!==false||f.disputed!==false||f.acceptance!=='none'||f.customerFault!==false||f.forceMajeure!==false||!money(f.price)||!f.price)return review('qualification');
 if(f.mode!=='consumer_delay'&&f.zeroDeductionsVerified!==true)return review('deduction_confirmation_required');
 const l=ledger(x.journal);if(!good(l))return l;
 const pre=x.phase==='before_delivery';
 const notice=pre?x.asOf:x.noticeDate;
 if(!day(notice)||notice>x.asOf||pre&&(x.noticeDate!=null||x.demandDate!=null)||!pre&&(!day(x.demandDate)||x.demandDate<notice||x.demandDate>x.asOf||f.deliveryConfirmed!==true)||pre&&f.deliveryConfirmed!==false)return review('delivery');
 if(f.specialCalendar!==false)return review('client_calendar_or_regime');
 const w=x.workEvents;
 let wc=null;
 if(['consumer_delay','general_delay'].includes(f.mode)){
  wc=workCheck(w,x.asOf,notice,f.mode);if(!good(wc))return wc;
 }
 if(!qualification||qualification.inputHash!==requestDigest(x)||qualification.caseFacts!=='checked'||!evidenceRef(qualification.reviewerRef)||!evidenceRef(qualification.recordRef))return review('server_qualification_required');
 const h=holdings({...f,asOf:x.asOf,noticeDate:notice});if(!good(h))return h;
 if(l.payments.some(p=>h.holdings.some(q=>evidence(p)===evidence(q)||norm(p.id)===norm(q.id))))return review('cross_group_duplicate');
 if(l.payments.some(p=>p.kind==='advance'&&p.date>notice))return review('advance_after_notice');
 const balance=l.balance;
 if(pre){if(!balance)return review('no_principal');if(x.claims!=null||x.deadline!=null)return review('premature_calculation');return {status:'draft',balance,advance:l.advance,returned:l.returned,phase:x.phase,release:false,sale:false}}
 if(!obj(x.deadline)||['mode','noticeReceived','demandReceived'].some(k=>Object.hasOwn(x.deadline,k)))return review('parallel_dates');
 if(Object.hasOwn(x.deadline,'calendar')||Object.hasOwn(x.deadline,'verified')||x.deadline.regime!=='federal_five_day'||f.specialCalendar!==false)return review('client_calendar_or_regime');
 const days=f.mode==='consumer_delay'?10:7;let calendar;try{calendar=serverCalendar(x.demandDate,days)}catch{return review('calendar_unavailable')}
 const d=v3.deadline({...x.deadline,verified:true,calendar,mode:f.mode,noticeReceived:notice,demandReceived:x.demandDate});if(!good(d)||!day(d.due)||!day(d.overdueFrom))return review('deadline');
 if(!obj(x.claims)||!Array.isArray(x.claims.penalties)||!Array.isArray(x.claims.interests)||!Array.isArray(x.claims.losses)||x.claims.penalties.length+x.claims.interests.length+x.claims.losses.length>1)return review('combined_claims_manual');
 const balanceAtDue=l.payments.filter(p=>p.date<=d.due).reduce((a,p)=>a+(p.kind==='advance'?p.amount:-p.amount),0);
 const result={status:'draft',phase:x.phase,calendarSource,balanceAtDue,penaltyKind:null,balance,advance:l.advance,returned:l.returned,due:d.due,overdueFrom:d.overdueFrom,penalty:0,interest:0,losses:0,release:false,sale:false};
 const used=[...l.payments,...h.holdings];
 const claims=[...x.claims.penalties,...x.claims.interests,...x.claims.losses];
 if(claims.some(c=>!validEvidence(c)||norm(c.contractId)!==norm(x.contractId)||used.some(u=>evidence(u)===evidence(c)||norm(u.id)===norm(c.id)||norm(u.eventId)&&norm(u.eventId)===norm(c.eventId))))return review('claim_evidence');
 if(x.claims.penalties.length){
  const p=x.claims.penalties[0];if(f.mode!=='consumer_delay'||p.priorUsed!==0||!Array.isArray(p.previousPeriods)||p.previousPeriods.length||!day(p.start)||!day(p.end)||p.end>x.asOf||!day(p.priceDate)||p.priceDate>x.asOf||p.priceDate!==x.asOf||p.priceAssessmentBasis!=='as_of_draft'||!evidenceRef(p.priceEvidence)||!place(p.pricePlace)||p.rateBps!==300)return review('penalty_basis');
  const pb=p.priceBasis;if(!obj(pb)||!evidenceRef(pb.workId)||pb.workId!==w?.workId||pb.orderPrice!==f.price||!['separate','order'].includes(pb.scope)||qualification.priceBasisHash!==requestDigest(pb))return review('price_scope_manual');
  if(pb.scope==='separate'?(!money(pb.workPrice)||pb.workPrice<=0||pb.workPrice>pb.orderPrice||p.price!==pb.workPrice):pb.workPrice!==null||pb.noSeparatePrice!==true||p.price!==pb.orderPrice)return review('price_scope_manual');
  if(p.breach==='refund'){
   if(p.start!==d.overdueFrom)return review('refund_period');
   if(balanceAtDue===0){if(!balance)return review('no_remaining_claim');return review('no_refund_delay');}
   if(l.payments.some(q=>q.kind==='refund'&&q.date>=p.start))return review('refund_penalty_payment_manual');
  }else {
   if(!wc||!['work_start','work_end'].includes(p.breach))return review('work_events_required');
   const original=p.breach==='work_start'?w.plannedStart:w.plannedEnd, adjusted=p.breach==='work_start'?wc.startDue:wc.endDue, actual=p.breach==='work_start'?w.actualStart:w.actualEnd;
   const first=new Date(Date.parse(adjusted)+86400000).toISOString().slice(0,10);
   const last=[notice,x.demandDate,actual,w.changedDemand,x.asOf].filter(Boolean).sort()[0];
   if(p.start!==first||p.end>last||p.end<p.start)return review('work_period');
   result.workPeriod={original,adjusted,first,last};
  }
  const history=penaltyHistory(x,p,pb,qualification.penaltyHistory,used);if(!good(history))return history;const z=v3.penalty({...p,breachId:norm(p.breachId),priorUsed:history.priorUsed,previousPeriods:history.previousPeriods});if(!good(z))return z;result.penalty=z.amount;result.penaltyKind=p.breach;result.penaltyDetails={start:p.start,end:p.end,price:p.price,pricePlace:p.pricePlace,priceDate:p.priceDate,priceEvidence:p.priceEvidence,workId:pb.workId,priceScope:pb.scope,orderPrice:pb.orderPrice,rateBps:p.rateBps,limit:z.limit,priorUsed:history.priorUsed,remainingBeforeClaim:p.price-history.priorUsed};
 }
 if(x.claims.interests.length){
  const i=x.claims.interests[0];
  if(f.contractPenalty!=='absent'||!evidenceRef(f.contractPenaltyEvidence)||qualification.moneyPenalty!=='absent_same_obligation'||qualification.moneyPenaltyPeriod!==x.asOf||qualification.otherInterestRate!==false||qualification.statutoryPenalty!==false||qualification.interestOverlap!==false)return review('contract_penalty_manual');
  if(['rates','ratesVerified','rateSource'].some(k=>Object.hasOwn(i,k)))return review('client_rate_override');
  if(!trustedRates||trustedRates.source!=='https://www.cbr.ru/DailyInfoWebServ/DailyInfo.asmx')return review('trusted_rate_series_required');
  if(['rates','ratesVerified','rateSource'].some(k=>Object.hasOwn(i,k)))return review('client_rate_override');
  if(['principal','payments','sameBreachPenalty'].some(k=>Object.hasOwn(i,k))||i.basis!=='395'||i.start!==d.overdueFrom||i.end!==x.asOf||f.mode==='consumer_delay')return review('interest_basis_manual');
  const before=l.payments.filter(p=>p.kind==='refund'&&p.date<i.start).reduce((a,p)=>a+p.amount,0);
  const principal=l.advance-before;
  const payments=l.payments.filter(p=>p.kind==='refund'&&p.date>=i.start).map(p=>({id:norm(p.id),date:p.date,amount:p.amount}));
  if(principal<=0)return review('no_interest_principal');
  const z=v3.interest({...i,principal,payments,sameBreachPenalty:false,paymentsVerified:true,rates:trustedRates.rates,ratesVerified:true,rateSource:trustedRates.source});if(!good(z)||z.balance!==balance)return review('interest_balance_mismatch');result.interest=z.amount;let remaining=principal,last=i.end;const segments=[];for(let t=Date.parse(i.start);t<=Date.parse(i.end)&&remaining>0;t+=86400000){const date=new Date(t).toISOString().slice(0,10);const rate=trustedRates.rates.filter(r=>r.from<=date).at(-1);if(!rate)return review('rate_coverage');const year=new Date(t).getUTCFullYear(),den=(year%4===0&&(year%100!==0||year%400===0))?366:365;const payment=payments.filter(p=>p.date===date).reduce((a,p)=>a+p.amount,0);segments.push({date,principal:remaining,rateBps:rate.rateBps,denominator:den,payment});remaining-=payment;last=date}result.interestDetails={start:i.start,end:last,asOf:i.end,segments,effectiveSource:trustedRates.effectiveSource,source:trustedRates.source,rates:trustedRates.rates};result.rateAudit={receivedAt:trustedRates.receivedAt,responseSha256:trustedRates.responseSha256};
 }
 if(x.claims.losses.length){
  const c=x.claims.losses[0];if(qualification.priorRecovery!==0||qualification.lossOverlap!==false)return review('loss_recovery_manual');if(f.mode==='general_delay'&&(f.contractPenalty!=='absent'||qualification.lossPenaltyType!=='none'))return review('loss_contract_manual');if(qualification.lossBasisHash!==requestDigest(c))return review('loss_basis_manual');if(!['consumer_delay','general_delay'].includes(f.mode)||c.basis!==(f.mode==='consumer_delay'?'ZPP28':'GK715_393')||!evidenceRef(c.violationEvidence)||!evidenceRef(c.causationEvidence)||!evidenceRef(c.amountEvidence)||c.independentBasisVerified!==true)return review('loss_basis_manual');const z=v3.losses({verified:c.verified,excludedEvidence:used.map(evidence),items:[{...c,evidence:evidence(c),id:norm(c.id),eventId:norm(c.eventId)}]});if(!good(z))return z;result.losses=z.amount;result.lossDetails={basis:f.mode==='consumer_delay'?'п. 1 ст. 28 Закона РФ № 2300-1':'п. 2 ст. 715, ст. 393–394 ГК РФ',violation:c.violationEvidence,causation:c.causationEvidence,amount:c.amountEvidence};
 }
 if(!balance&&!result.penalty&&!result.interest&&!result.losses)return review('no_remaining_claim');
 return result;
};
export const calculate=(x,qualification)=>{try{return calculateInternal(x,null,qualification)}catch{return review('invalid_input')}};
const required=['recipient','sender','contract','work','facts','requisites','attachments','basisEvidence','date','signature'];
const fieldOK=s=>safeLine(s);
const rub=n=>(Math.floor(n/100))+','+String(n%100).padStart(2,'0');
const renderInternal=(x,trustedRates,qualification)=>{
 if(!obj(x)||!obj(x.input)||!obj(x.fields)||!required.every(k=>fieldOK(x.fields[k]))||!day(x.fields.date)||x.fields.date!==x.input.asOf||norm(x.fields.contract)!==norm(x.input.contractId))return review('document_fields');
 // Bundled versioned template bytes and hash, pinned by the private adapter.
 if(typeof x.bodyText!=='string'||!/^([a-f0-9]{64})$/.test(x.expectedHash)||createHash('sha256').update(x.bodyText,'utf8').digest('hex')!==x.expectedHash)return review('template_hash');
 const body=JSON.parse(x.bodyText);if(body.version!=='V10'||body.status!=='draft'||!Array.isArray(body.templates))return review('template_version');
 const t=body.templates.find(t=>t.id===x.input.facts?.mode);if(!t||body.templates.filter(a=>a.id===t.id).length!==1)return review('template_mode');
 if(!qualification||qualification.requestHash!==requestDigest({input:x.input,fields:x.fields}))return review('server_qualification_required');
 const r=calculateInternal(x.input,trustedRates,qualification);if(!good(r))return r;
 const template=r.phase==='before_delivery'?t.before:t.after;
 if(typeof template!=='string'||!template.endsWith('{{signature}}')||!template.includes('{{balance}}'))return review('template_structure');
 const vals={...x.fields,balance:rub(r.balance),advance:rub(r.advance),returned:rub(r.returned),due:r.due||'',deadlineState:r.due?(r.due<x.input.asOf?'На дату расчета срок прошел.':'На дату расчета срок не истек.'):'',noticeDate:x.input.noticeDate||'',demandDate:x.input.demandDate||'',principalLine:r.balance?'Требую вернуть '+rub(r.balance)+' руб.':'Основной долг погашен. Повторно его не требую.',sanctions:r.phase==='after_delivery'?(r.penalty?'Требую уплатить неустойку за '+(r.penaltyKind==='refund'?'просрочку возврата (ст. 31 и п. 5 ст. 28)':'просрочку работ (п. 5 ст. 28)')+' с '+r.penaltyDetails.start+' по '+r.penaltyDetails.end+', база '+rub(r.penaltyDetails.price)+' руб., предварительная оценка на '+r.penaltyDetails.priceDate+', место '+r.penaltyDetails.pricePlace+', источник '+r.penaltyDetails.priceEvidence+'; ставка '+(r.penaltyDetails.rateBps/100)+'% в день, предел '+rub(r.penaltyDetails.limit)+' руб., ранее использовано в пределах лимита '+rub(r.penaltyDetails.priorUsed)+' руб., сумма '+rub(r.penalty)+' руб.':r.interest?'Требую уплатить проценты по ст. 395 ГК РФ с '+r.interestDetails.start+' по '+r.interestDetails.end+' в размере '+rub(r.interest)+' руб. на основании официального ряда ЦБ. Расчет по дням: '+r.interestDetails.segments.map(q=>q.date+' база '+rub(q.principal)+' руб., ставка '+(q.rateBps/100)+'%, знаменатель '+q.denominator+', платеж '+rub(q.payment)+' руб.').join('; ')+' .':r.losses?'Заявляю предварительно рассчитанные убытки '+rub(r.losses)+' руб.; основание '+r.lossDetails.basis+', нарушение: '+r.lossDetails.violation+', причинная связь: '+r.lossDetails.causation+', размер: '+r.lossDetails.amount+'.':'Дополнительные денежные требования не заявлены.'):'',asOf:x.input.asOf};
 if(r.phase==='before_delivery'&&(/\{\{(?:due|noticeDate|demandDate|sanctions)\}\}/.test(template)))return review('pre_delivery_template');
 const text=template.replace(/\{\{(\w+)\}\}/g,(_,k)=>Object.hasOwn(vals,k)?vals[k]:'{{UNKNOWN}}');
 if(/[\[\]{}<>]/u.test(text))return review('unfilled_template');
 const snapshot={...r,text,templateHash:x.expectedHash,requestHash:qualification.requestHash,qualificationRef:qualification.recordRef,documentReviewRequired:true,internalOnly:true};
 return {...snapshot,documentHash:documentIdentity(snapshot,qualification.requestHash)};
};
export const render=(x,qualification)=>{try{return renderInternal(x,null,qualification)}catch{return review('invalid_input')}};
export async function renderServer(x,qualification){try{if(!day(x?.input?.asOf)||x.input.asOf>moscowDay())return review('future_asof');const i=x?.input?.claims?.interests?.[0];if(!i)return renderInternal(x,null,qualification);if(['rates','ratesVerified','rateSource'].some(k=>Object.hasOwn(i,k)))return review('client_rate_override');const l=ledger(x.input.journal);if(!good(l))return l;let end=i.end;if(l.balance===0){const lastRefund=l.payments.filter(p=>p.kind==='refund').at(-1);if(lastRefund&&lastRefund.date<end)end=lastRefund.date;}if(end<i.start)return review('no_interest_principal');const {getTrustedRates}=await import('./contractor-cbr-v10.mjs');return renderInternal(x,await getTrustedRates(i.start,end),qualification);}catch{return review('trusted_rate_unavailable')}}
export const release=()=>review('V10_not_approved');


