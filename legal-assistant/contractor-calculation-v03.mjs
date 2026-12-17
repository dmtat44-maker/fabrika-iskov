// FI-019 V03. Private draft calculator. Integer kopecks, no release authorization.
const modes=['consumer_delay','consumer_voluntary','general_delay','general_voluntary'];
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const money=x=>Number.isSafeInteger(x)&&x>=0;
const str=x=>typeof x==='string'&&x.trim().length>0;
const review=reason=>({status:'review',reason});
const day=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const t=Date.parse(s+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t/86400000:null};
const iso=d=>new Date(d*86400000).toISOString().slice(0,10);
const unique=(xs,key)=>new Set(xs.map(x=>x[key])).size===xs.length;
const round=(n,d)=>(2n*n+d)/(2n*d);
const safe=n=>n<=BigInt(Number.MAX_SAFE_INTEGER)?Number(n):null;
const guard=fn=>x=>{try{return fn(x)}catch{return review('invalid_input')}};
export const deadline=guard(x=>{
 if(!obj(x)||!modes.includes(x.mode)||x.verified!==true||!obj(x.calendar))return review('deadline_facts');
 const demand=day(x.demandReceived),notice=day(x.noticeReceived);
 if(demand===null||notice===null||demand<notice)return review('delivery');
 let days;
 if(x.mode==='consumer_delay'){if(x.rule!=='article31'||x.days!==10)return review('mandatory_article31');days=10}
 else if(x.rule==='article314'&&x.article314Applicable===true&&x.days===7)days=7;
 else return review('special_or_contract_deadline_manual');
 let due=demand+days;
 for(let i=0;i<32;i++,due++){const k=iso(due);if(!Object.hasOwn(x.calendar,k))return review('calendar_missing');if(x.calendar[k]===true)return {status:'draft',due:k,overdueFrom:iso(due+1)};if(x.calendar[k]!==false)return review('calendar_invalid')}
 return review('calendar_missing');
});
export const refund=guard(x=>{
 if(!obj(x)||!modes.includes(x.mode)||![x.advance,x.returned,x.price].every(money)||x.returned>x.advance||!x.price)return review('invalid_amount');
 if(x.qualified!==true||x.deliveryConfirmed!==true||x.specialContract!==false||x.customerFault!==false||x.forceMajeure!==false||x.acceptance!=='none'||x.disputed!==false)return review('facts_require_review');
 if(!Array.isArray(x.holdings)||x.holdings.length>100||x.holdings.some(h=>!obj(h)||!str(h.id)||!str(h.document)||!money(h.amount)||!['work','expense','contractor_loss'].includes(h.kind)||h.disputed!==false)||!unique(x.holdings,'id')||!unique(x.holdings,'document'))return review('holdings_invalid_or_disputed');
 const gross=x.advance-x.returned,ledger=x.holdings.map(h=>({id:h.id,kind:h.kind,amount:h.amount,document:h.document}));
 if(x.mode==='consumer_delay')return {status:'draft',principal:gross,holdings:ledger,contractorClaims:0};
 if(x.deductionsVerified!==true||x.holdings.some(h=>h.verified!==true||h.beforeNotice!==true))return review('holdings_unverified');
 const sum=k=>x.holdings.filter(h=>h.kind===k).reduce((a,h)=>a+BigInt(h.amount),0n);
 const work=sum('work'),expenses=sum('expense'),contractorLoss=sum('contractor_loss');
 if(work>BigInt(x.price))return review('work_value');
 let recognized=0n;
 if(x.mode==='general_delay'){
  if(expenses||contractorLoss||work&&x.equivalentBenefitVerified!==true)return review('equivalent_benefit');recognized=work;
 }else if(x.mode==='consumer_voluntary'){
  if(contractorLoss||typeof x.household!=='boolean'||(!x.household&&work))return review('consumer_basis');
  if(x.holdings.filter(h=>h.kind==='expense').some(h=>!['included','excluded'].includes(h.workPriceOverlap)))return review('expense_overlap');
  if(!x.household&&x.holdings.some(h=>h.kind==='expense'&&h.workPriceOverlap==='included'))return review('expense_overlap');
  recognized=work+x.holdings.filter(h=>h.kind==='expense'&&h.workPriceOverlap==='excluded').reduce((a,h)=>a+BigInt(h.amount),0n);
 }else{
  if(expenses||!money(x.workPaid)||!money(x.workValue)||BigInt(x.workValue)!==work||x.workPaid!==x.workValue||x.workPaid>gross||contractorLoss>BigInt(x.price-x.workPaid))return review('article717_payment_or_limit');
  recognized=work+contractorLoss;
 }
 const n=safe(recognized);if(n===null||n>gross)return review('counterclaim');
 if(n>0&&(!str(x.setoffEvidence)||x.setoffVerified!==true))return review('setoff_requires_review');
 return {status:'draft',principal:gross-n,holdings:ledger,contractorClaims:safe(contractorLoss)};
});
export const penalty=guard(x=>{
 if(!obj(x)||x.eligible!==true||x.priceVerified!==true||!str(x.pricePlace)||day(x.priceDate)===null||!str(x.breachId)||!['work_start','work_end','refund'].includes(x.breach)||!money(x.price)||!x.price||!money(x.priorUsed)||x.priorUsed>x.price||Object.hasOwn(x,'cap')||!money(x.rateBps)||x.rateBps<300||x.rateBps>300&&x.higherRateVerified!==true||!str(x.limitEvidence)||x.periodVerified!==true)return review('penalty_basis');
 const start=day(x.start),end=day(x.end);
 if(start===null||end===null||end<start||end-start>36525||x.unit!=='day')return review('penalty_period');
 if(!Array.isArray(x.previousPeriods)||x.previousPeriods.length>100||x.previousPeriods.some(p=>!obj(p)||!str(p.breachId)||day(p.start)===null||day(p.end)===null||day(p.end)<day(p.start)||!money(p.amount)))return review('previous_periods');
 const all=[...x.previousPeriods,{breachId:x.breachId,start:x.start,end:x.end}];
 if(all.some((p,i)=>all.slice(0,i).some(q=>p.breachId===q.breachId&&day(p.start)<=day(q.end)&&day(p.end)>=day(q.start))))return review('duplicate_period');
 if(x.previousPeriods.reduce((a,p)=>a+BigInt(p.amount),0n)!==BigInt(x.priorUsed))return review('cap_history');
 const raw=round(BigInt(x.price)*BigInt(end-start+1)*BigInt(x.rateBps),10000n),remaining=BigInt(x.price-x.priorUsed);
 return {status:'draft',amount:Number(raw>remaining?remaining:raw),limit:x.price,breachId:x.breachId};
});
const leap=y=>y%4===0&&(y%100!==0||y%400===0);
export const interest=guard(x=>{
 if(!obj(x)||x.eligible!==true||!str(x.breachId)||!['395','1107'].includes(x.basis)||x.startVerified!==true||x.sameBreachPenalty!==false||!money(x.principal)||!x.principal||!Array.isArray(x.rates)||!x.rates.length||x.rates.length>500||!Array.isArray(x.payments)||x.payments.length>500||x.ratesVerified!==true||!str(x.rateSource)||x.paymentsVerified!==true)return review('interest_basis');
 const start=day(x.start),end=day(x.end);if(start===null||end===null||end<start||end-start>36525)return review('interest_dates');
 if(x.rates.some(r=>!obj(r)||day(r.from)===null||!money(r.rateBps)||r.rateBps>100000)||!unique(x.rates,'from')||x.payments.some(p=>!obj(p)||!str(p.id)||day(p.date)===null||day(p.date)<start||day(p.date)>end||!money(p.amount)||!p.amount)||!unique(x.payments,'id'))return review('interest_duplicate_or_invalid');
 if(x.rates.some((r,i)=>i>0&&day(r.from)<=day(x.rates[i-1].from))||day(x.rates[0].from)>start)return review('rate_order');
 let balance=BigInt(x.principal),numerator=0n,ri=0;const denominator=10000n*365n*366n;
 const byDay=new Map();for(const p of x.payments){const d=day(p.date);byDay.set(d,(byDay.get(d)||0n)+BigInt(p.amount))}
 for(let d=start;d<=end;d++){
  while(ri+1<x.rates.length&&day(x.rates[ri+1].from)<=d)ri++;
  numerator+=balance*BigInt(x.rates[ri].rateBps)*BigInt(leap(Number(iso(d).slice(0,4)))?365:366);
  const paid=byDay.get(d)||0n;if(paid>balance)return review('payment_exceeds_balance');balance-=paid;
 }
 const amount=safe(round(numerator,denominator));return amount===null?review('overflow'):{status:'draft',amount,balance:Number(balance),breachId:x.breachId};
});
export const losses=guard(x=>{
 if(!obj(x)||x.verified!==true||!Array.isArray(x.items)||x.items.length>100||!Array.isArray(x.excludedEvidence)||x.excludedEvidence.some(v=>!str(v)))return review('losses_basis');
 if(x.items.some(i=>!obj(i)||!str(i.id)||!str(i.evidence)||!str(i.eventId)||!str(i.basis)||!money(i.amount)||i.documented!==true||i.causal!==true||i.overlap!==false||i.party!=='customer')||!unique(x.items,'id')||!unique(x.items,'evidence')||!unique(x.items,'eventId')||x.items.some(i=>x.excludedEvidence.includes(i.evidence)))return review('losses_duplicate_or_invalid');
 const amount=safe(x.items.reduce((a,i)=>a+BigInt(i.amount),0n));return amount===null?review('overflow'):{status:'draft',amount};
});
const required=['recipient','sender','contract','work','facts','payment','requisites','attachments','date','signature'];
const basis={consumer_delay:'п. 1 ст. 28 Закона РФ № 2300-1',consumer_voluntary:'ст. 32 Закона РФ № 2300-1',general_delay:'п. 2 ст. 715 ГК РФ',general_voluntary:'ст. 717 ГК РФ'};
export const prepare=guard(x=>{
 if(!obj(x)||!obj(x.facts)||!obj(x.fields)||!required.every(k=>str(x.fields[k])&&!/[\[\]{}]/.test(x.fields[k]))||!modes.includes(x.facts.mode))return review('document_fields');
 if(x.phase==='before_delivery'){
  if(x.facts.qualified!==true||x.facts.specialContract!==false||x.facts.disputed!==false||x.facts.acceptance!=='none'||x.facts.customerFault!==false||x.facts.forceMajeure!==false)return review('notice_facts');
  return {status:'draft',internalOnly:true,release:false,sale:false,text:'Черновик уведомления: '+basis[x.facts.mode]+'. '+required.map(k=>x.fields[k]).join('\n')};
 }
 const r=refund(x.facts);if(r.status!=='draft')return r;
 if(!obj(x.deadline)||x.deadline.mode!==x.facts.mode)return review('deadline_mode');
 const d=deadline(x.deadline);if(d.status!=='draft')return d;
 if(!obj(x.claims)||!Array.isArray(x.claims.penalties)||!Array.isArray(x.claims.interests)||!obj(x.claims.losses)||x.claims.penalties.length>10||x.claims.interests.length>10)return review('claims_schema');
 const ps=x.claims.penalties.map(penalty),is=x.claims.interests.map(interest),ls=losses(x.claims.losses);
 if([...ps,...is,ls].some(v=>v.status!=='draft')||!unique(ps,'breachId')||!unique(is,'breachId')||ps.some(p=>is.some(i=>p.breachId===i.breachId)))return review('claims_conflict');
 if(ps.length>1||is.length>1||ls.amount>0&&(ps.length||is.length))return review('aggregate_manual');
 if(x.claims.interests.some(i=>i.principal!==r.principal||day(i.start)<day(d.overdueFrom))||x.claims.penalties.some(p=>x.facts.mode!=='consumer_delay'||p.breach==='refund'&&day(p.start)<day(d.overdueFrom)))return review('claims_inconsistent');
 return {status:'draft',internalOnly:true,release:false,sale:false,template:x.facts.mode,principal:r.principal,due:d.due,penalties:ps,interests:is,losses:ls.amount,text:required.map(k=>x.fields[k]).join('\n')+'\nОтказываюсь от исполнения договора на основании '+basis[x.facts.mode]+'. Требую возврата '+(r.principal/100).toFixed(2)+' руб. в срок до '+d.due+'.'};
});
export const release=()=>review('V03_not_approved_release_and_sale_disabled');
