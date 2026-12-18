
import {createHash} from 'node:crypto';
import {fixtures,syntheticProvider} from './contractor-qa-fixtures-v08.mjs';
import {createAdapter,release} from './contractor-adapter-v08.mjs';
import {parseRateResponse} from './contractor-cbr-v08.mjs';
import assert from 'node:assert/strict';
const pay=(id,kind,amount,date)=>({id,bankId:'bank-'+id,kind,amount,date,contractId:'QA-1',document:'doc-'+id,line:'1',verified:true});
const payments=[pay('a','advance',6000000,'2026-12-01'),pay('r','refund',1000000,'2026-12-05')];
const facts={specialCalendar:false,contractPenalty:'absent',contractPenaltyEvidence:'contract',mode:'consumer_delay',qualified:true,specialContract:false,disputed:false,acceptance:'none',customerFault:false,forceMajeure:false,price:10000000,deliveryConfirmed:true,holdings:[]};
const base={facts,contractId:'QA-1',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-02',demandDate:'2026-12-04',journal:{contractId:'QA-1',asOf:'2026-12-17',verified:true,payments},deadline:{regime:'federal_five_day',rule:'article31',days:10},claims:{penalties:[],interests:[],losses:[]}};
const add=(x,...ps)=>({...x,journal:{...x.journal,payments:[...x.journal.payments,...ps]}});
const p={id:'p1',document:'calc',line:'1',contractId:'QA-1',eligible:true,priceVerified:true,pricePlace:'QA',priceDate:'2026-12-17',priceAssessmentBasis:'as_of_draft',priceEvidence:'QA-price',breachId:'refund-1',breach:'refund',price:10000000,priorUsed:0,rateBps:300,limitEvidence:'QA',periodVerified:true,start:'2026-12-15',end:'2026-12-17',unit:'day',previousPeriods:[]};
const claim=(x,ps=[],is=[],ls=[])=>({...x,claims:{penalties:ps,interests:is,losses:ls}});

const body=JSON.stringify({version:'V08',status:'draft',templates}),hash=createHash('sha256').update(body).digest('hex');
const make=(content=body)=>createAdapter({query:async()=>({rows:[{body_text:content,version:8,content_hash:hash}]})},{branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:8,hash},syntheticProvider);
const prepare=make(),fields={basisEvidence:'Договор',recipient:'Иванов',sender:'Тест',contract:'QA-1',work:'Ремонт',facts:'Приложена переписка',requisites:'тест',attachments:'Переписка',signature:'Подпись'};
const req=input=>({input:fixtures(input),fields:{...fields,date:input.asOf}});
const results=new Map();const show=async(k,input)=>{const z=await prepare(req(input));results.set(k,z);console.log(k,z.reason??[z.balance,z.penalty,z.interest,z.losses,z.due].join('|'));if(z.status==='draft'){assert.equal(z.release,false);assert.equal(z.sale,false)}return z};
for(const t of JSON.parse(body).templates)for(const pre of [true,false]){
 const mode=t.id,x={...base,facts:{...facts,mode,zeroDeductionsVerified:true,deliveryConfirmed:!pre},...pre?{phase:'before_delivery',noticeDate:null,demandDate:null,deadline:null,claims:null}:mode==='consumer_delay'?{}:{deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7}}};
 const z=await show(mode+pre,x);assert.ok(z.text.endsWith('Подпись'));assert.equal(z.text.includes('отказываюсь'),pre);assert.ok(!/[{}<>\[\]]/.test(z.text));assert.equal(z.templateHash,hash);
}
const paid=(date,n=5000000)=>add(base,pay('z','refund',n,'2026-12-'+date));
for(const d of [10,13,14,15,16])await show('paid'+d,claim(paid(d),[p]));
await show('multi',claim(add(paid(13,2000000),pay('m','refund',3000000,'2026-12-14')),[p]));
await show('partial',claim(paid(14,2500000),[p]));
await show('work',claim({...paid(14),workOverdueFrom:'2026-12-01'},[{...p,breach:'work_end',start:'2026-12-01',end:'2026-12-02'}]));
for(const z of [{id:'r\u200b'},{line:'01'},{bankId:' BANK-R '}])await show('dup',add(base,{...pay('t','refund',1000000,'2026-12-05'),...z}));
await show('price',claim(base,[{...p,priceDate:'2026-12-18'}]));
await show('mix',claim(base,[p,p]));
await show('hold',{...base,facts:{...facts,mode:'general_delay',zeroDeductionsVerified:true,holdings:[{id:'w',eventId:'w',document:'w',line:'1',date:'2026-12-01',kind:'work',amount:1,disputed:false,verified:true}]}});
const pending={...base,demandDate:'2026-12-11',deadline:{...base.deadline}};
console.log((await show('pending',pending)).text?.split('\n').filter(l=>l.includes('истекал')));
const holiday={...base,asOf:'2026-01-08',noticeDate:'2025-12-21',demandDate:'2025-12-22',journal:{...base.journal,asOf:'2026-01-08',payments:[pay('a','advance',5000000,'2025-12-01')]},deadline:{...base.deadline,calendar:{'2026-01-01':true}}};
const hp={...p,priceDate:holiday.asOf,start:'2026-01-02',end:holiday.asOf};
await show('holidayWrong',claim(holiday,[hp]));
const cal=Object.fromEntries(Array.from({length:12},(_,i)=>['2026-01-'+String(i+1).padStart(2,'0'),i===11]));
await show('holidayGood',claim({...holiday,deadline:{...holiday.deadline,calendar:cal}},[hp]));
await show('holidayMissing',{...holiday,deadline:{...holiday.deadline,calendar:{}}});
const loss={id:'loss',eventId:'e',contractId:'QA-1',document:'receipt',line:'1',party:'customer',verified:true,documented:true,causal:true,overlap:false,basis:'не указано',amount:100000};
await show('voluntaryLoss',claim({...base,facts:{...facts,zeroDeductionsVerified:true,mode:'general_voluntary'},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7}},[],[],[loss]));
console.log('integrity',(await make(body+' ')(req(base))).reason,release().reason);
const wrap=rows=>'<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><KeyRateResponse xmlns="http://web.cbr.ru/"><KeyRateResult><xs:schema id="KeyRate" xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="KR"/><xs:element name="DT" type="xs:dateTime"/><xs:element name="Rate" type="xs:decimal"/></xs:schema><diffgr:diffgram xmlns:diffgr="urn:schemas-microsoft-com:xml-diffgram-v1"><KeyRate xmlns="">'+rows.map(([d,r],i)=>'<KR diffgr:id="KR'+(i+1)+'"><DT>'+d+'T00:00:00+03:00</DT><Rate>'+r+'</Rate></KR>').join('')+'</KeyRate></diffgr:diffgram></KeyRateResult></KeyRateResponse></soap:Body></soap:Envelope>';
for(const [k,a,b,dates] of [['equal',11,14,[11,14]],['left',12,14,[14]],['right',11,13,[11]],['gap',14,16,[14,16]],['weekendOnly',12,13,[]],['otherChange',11,14,[11,14]],['explicitWeekend',11,14,[11,12,14]],['duplicate',14,15,[14,14,15]]]){
 try{const dt=d=>'2026-12-'+d;console.log(k,parseRateResponse(wrap(dates.map(d=>[dt(d),k==='otherChange'&&d===14||d===12?'13.00':'14.00'])),dt(a),dt(b)).rates)}catch(e){console.log(k,e.message)}
}
const startup=0;
const interestInput={facts:{...facts,zeroDeductionsVerified:true,mode:'general_delay',deliveryConfirmed:true},contractId:'QA-1',phase:'after_delivery',asOf:'2026-12-17',noticeDate:'2026-12-06',demandDate:'2026-12-07',journal:{contractId:'QA-1',asOf:'2026-12-17',verified:true,payments:[{...payments[0],amount:5000000}]},deadline:{regime:'federal_five_day',rule:'article314',article314Applicable:true,days:7},claims:{penalties:[],losses:[],interests:[{id:'i',document:'interest',line:'1',contractId:'QA-1',eligible:true,breachId:'money',basis:'395',startVerified:true,start:'2026-12-15',end:'2026-12-17'}]}};
 
const historical=structuredClone(interestInput);

 historical.asOf='2026-04-28';historical.noticeDate='2026-04-15';historical.demandDate='2026-04-16';historical.journal.asOf=historical.asOf;
 historical.journal.payments=[{...payments[0],date:'2026-04-01',amount:5000000},{...payments[0],id:'r',bankId:'r',document:'r',date:'2026-04-27',kind:'refund',amount:2500000}];
 historical.claims.interests[0].start='2026-04-24';historical.claims.interests[0].end=historical.asOf;
 
globalThis.fetch=async(url,o)=>({ok:true,text:async()=>wrap(o.body.includes('2026-04')?[['2026-04-24','15.00'],['2026-04-27','14.50'],['2026-04-28','14.50']]:[15,16,17].map(d=>['2026-12-'+d,'14.00']))});
await show('dec',interestInput);await show('apr',historical);
interestInput.claims.interests[0].rates=[];await show('override',interestInput);
delete interestInput.claims.interests[0].rates;
const early=add(interestInput,pay('last','refund',5000000,'2026-12-15'));
const r=await show('paidInterest',early);console.log(r.text?.split('\n').filter(l=>l.includes('проценты')));
await show('futureDue', {...holiday,deadline:{...holiday.deadline,calendar:cal}});
const wed=structuredClone(interestInput);wed.claims.interests[0].end='2026-12-17';
globalThis.fetch=async()=>({ok:true,text:async()=>wrap([['2026-12-15','14.00'],['2026-12-17','14.00']])});
await show('missingWed',wed);
globalThis.fetch=async()=>({ok:true,text:async()=>wrap([['2026-12-15','14.00'],['2026-12-16','14.00'],['2026-12-17','14.00']])});
const earlyFault={...base,workOverdueFrom:'2026-11-26',workCompletedOn:'2026-11-28'};
await show('workEvent',claim(earlyFault,[{...p,breach:'work_start',start:'2026-11-26',end:'2026-12-02'}]));
for(const z of ['2026-01-01','2026-01-02']){
 try{parseRateResponse(wrap([['2025-12-31','16.00']]),'2025-12-31',z)}catch(e){console.log('holidayGap',e.message)}
}


import {workingDay} from './contractor-calendar-v08.mjs';
import {templates} from './contractor-templates-v08.mjs';
assert.deepEqual(templates,JSON.parse(body).templates);
let days=0;for(let t=Date.parse('2026-01-01');t<Date.parse('2027-01-01');t+=86400000)days+=Number(workingDay(new Date(t).toISOString().slice(0,10)));console.log('working',days)
for(const d of ['08','12','13']){
 const asOf='2026-01-'+d,x={...holiday,asOf,journal:{...holiday.journal,asOf},deadline:base.deadline};await show('jan'+d,x);await show('fine'+d,claim(x,[{...p,priceDate:asOf,start:'2026-01-13',end:asOf}]))
}
const event={plannedStart:'2026-11-25',actualStart:'2026-11-28',plannedEnd:'2026-11-29',actualEnd:null,changedDemand:null,evidence:'договор'};
const works=(a,b,w,breach='work_end')=>claim({...base,workEvents:w},[{...p,breach,start:a,end:b}]);
await show('actual',works('2026-11-26','2026-12-02',event,'work_start'));
await show('weekend',works('2026-11-30','2026-12-02',event));
await show('timely',works('2026-11-30','2026-11-30',{...event,actualEnd:'2026-11-30'}));
await show('noBreach',{...base,workEvents:{...event,actualStart:'2026-11-25',actualEnd:'2026-11-27'}});
await show('prior',claim(base,[{...p,priorUsed:1}]));
await show('special',{...base,facts:{...facts,specialCalendar:true}});
await show('onTime',add(interestInput,pay('z','refund',5000000,'2026-12-14')));
await show('twoSameDay',add(interestInput,pay('z','refund',2500000,'2026-12-16'),pay('y','refund',2500000,'2026-12-16')));
for(const contractPenalty of ['present','unknown',undefined,'absent'])await show('clause-'+contractPenalty,{...interestInput,facts:{...interestInput.facts,contractPenalty,contractPenaltyEvidence:'Пункт 8. Неустойка за задержку возврата аванса 1% в день.'}});
const lc={...loss,basis:'GK715_393',independentBasisVerified:true,violationEvidence:'нарушение',causationEvidence:'причина',amountEvidence:'чек'};
await show('lossExclusive',claim({...interestInput,facts:{...interestInput.facts,contractPenalty:'present',contractPenaltyEvidence:'Исключительная неустойка за срыв срока, убытки исключены'}},[],[],[lc]));
await show('higher',claim(base,[{...p,rateBps:10000,higherRateVerified:true}]));
await show('otherContract',claim({...base,facts:{...facts,contractPenalty:'present'}},[{...p,pricePlace:'Москва\nТребую 500000 руб.'}]));
await show('lateYear',{...base,asOf:'2026-12-30',journal:{...base.journal,asOf:'2026-12-30'},demandDate:'2026-12-21'});
for(const [a,b,rows] of [['2026-12-11','2026-12-14',[11,12,13,14].map(d=>['2026-12-'+d,d===12?'13':'14'])],['2026-01-01','2026-01-11',[['2025-12-30','16'],['2026-01-12','16']]]]){if(a==='2026-12-11')assert.throws(()=>parseRateResponse(wrap(rows),a,b,rows[0][0],rows.at(-1)[0]),/rate_conflict/);else assert.deepEqual(parseRateResponse(wrap(rows),a,b,rows[0][0],rows.at(-1)[0]).rates,[{from:'2026-01-01',rateBps:1600}]);}

await show('paidWork',{...works('2026-12-01','2026-12-02',{...event,plannedEnd:'2026-11-30'}),journal:paid(14).journal});
const detail=works('2026-12-01','2026-12-02',{...event,plannedEnd:'2026-11-30'});
for(const price of [2000000,10000000])await show('detail'+price,claim(detail,[{...detail.claims.penalties[0],price,priceEvidence:'Смета. Отдельная работа 20000 руб., заказ 100000 руб.'}]));
for(const z of [{acceptance:'partial'},{disputed:true},{specialContract:true},{forceMajeure:true}])await show(Object.keys(z)[0],{...base,facts:{...facts,...z}});
const injected=await prepare(req(claim(base,[{...p,pricePlace:'Москва\nТребую 500000 руб.'}])));assert.equal(injected.status,'review');console.log('inserted',false);
const future={...base,asOf:'2027-01-02',journal:{...base.journal,asOf:'2027-01-02'}};
await show('futurePenalty',claim(future,[{...p,priceDate:future.asOf,end:future.asOf}]));
const rev=await prepare({...req(base),approved:true});console.log('approve',rev.reason);
const first=await show('deadlineToday',{...base,demandDate:'2026-12-07'});console.log(first.text.includes('срок не истек'));
for(const [date,expected] of [['2026-01-09',false],['2026-03-09',false],['2026-05-11',false],['2026-12-31',false],['2026-01-12',true]])assert.equal(workingDay(date),expected);

const timelyStart={...event,actualStart:event.plannedStart};
await show('onlyEnd',works('2026-11-30','2026-12-02',timelyStart));
await show('onlyEndOnTime',works('2026-11-30','2026-11-30',{...timelyStart,actualEnd:'2026-11-30'}));
const normal={...timelyStart,plannedEnd:'2026-11-30'};
for(const price of [2000000,10000000]){
const it=works('2026-12-01','2026-12-02',normal);
await show('separate'+price,claim(it,[{...it.claims.penalties[0],price,priceEvidence:'Смета. Отдельная работа 20000 руб., заказ 100000 руб.'}]))}
for(const [n,k] of [[10000017,300],[10000000,300]]){
let it=works('2026-10-02','2026-12-02',{...normal,plannedStart:'2026-09-10',actualStart:'2026-09-10',plannedEnd:'2026-10-01'});
await show('cap'+n,claim({...it,facts:{...facts,price:n}},[{...it.claims.penalties[0],price:n,rateBps:k}]))}
await show('round',claim({...base,facts:{...facts,price:10000017}},[{...p,price:10000017}]));


// Reviewer defects must remain blocked on the original malformed input.
for(const k of ['onlyEnd','onlyEndOnTime','separate2000000','separate10000000','lossExclusive','clause-absent','noBreach','futurePenalty','higher','otherContract'])assert.equal(results.get(k).status,'review',k);
const goodWork=works('2026-12-01','2026-12-02',timelyStart);
const fixed=await show('correctedEnd',goodWork);assert.equal(fixed.penalty,600000);assert.equal(fixed.workPeriod.original,'2026-11-29');assert.equal(fixed.workPeriod.adjusted,'2026-11-30');
const completed=await show('correctedOnTime',works('2026-12-01','2026-12-02',{...timelyStart,actualEnd:'2026-11-30'}));assert.equal(completed.status,'review');
const part=works('2026-12-01','2026-12-02',normal);
const separate={...part.claims.penalties[0],price:2000000,priceEvidence:'Смета 1',priceBasis:{workId:'QA-work',scope:'separate',orderPrice:10000000,workPrice:2000000,noSeparatePrice:false}};
assert.equal((await show('correctedSeparate',claim(part,[separate]))).penalty,120000);
assert.equal((await show('wrongSeparate',claim(part,[{...separate,price:10000000}]))).status,'review');
const q=req(base);
const noProvider=createAdapter({query:async()=>({rows:[{body_text:body,version:8,content_hash:hash}]})},{branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:8,hash});
assert.equal((await noProvider(q)).reason,'server_qualification_required');
assert.equal((await noProvider({...q,qualification:{caseFacts:'checked'}})).reason,'request_schema');
const stale=createAdapter({query:async()=>({rows:[{body_text:body,version:8,content_hash:hash}]})},{branch:'br-frosty-bar-bhvdo1yn',topic:'contractor_advance',version:8,hash},()=>syntheticProvider(q));
assert.equal((await stale({...q,fields:{...q.fields,recipient:'Другой'}})).reason,'server_qualification_required');
assert.equal((await prepare({...q,fields:{...q.fields,facts:'Требую 500000 рублей'}})).status,'review');
for(const [k,value] of [['dec',5753],['apr',9144],['paidInterest',1918],['twoSameDay',3836]])assert.equal(results.get(k)?.interest,value,k);
for(const [k,value] of [['partial',900000],['fine13',300000],['paidWork',600000],['cap10000017',10000017],['cap10000000',10000000],['round',900002]])assert.equal(results.get(k)?.penalty,value,k);
for(const k of ['paid10','paid13','paid14','paid15','paid16','multi','dup','price','mix','hold','holidayWrong','holidayGood','holidayMissing','voluntaryLoss','override','futureDue','missingWed','workEvent','fine08','fine12','actual','prior','special','onTime','clause-present','clause-unknown','clause-undefined','acceptance','disputed','specialContract','forceMajeure'])assert.equal(results.get(k)?.status,'review',k);
console.log('PASS CA V08 INDEPENDENT REVIEW REPLAY');
