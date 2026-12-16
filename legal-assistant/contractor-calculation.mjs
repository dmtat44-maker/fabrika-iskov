// FI-019 CA V02: draft-only calculation, all money integer kopecks.
const modes=['consumer_delay','consumer_voluntary','general_delay','general_voluntary'];
const money=x=>Number.isSafeInteger(x)&&x>=0;
export function refund(x){
 if(!modes.includes(x.mode)||!['none','partial','full','disputed'].includes(x.acceptance)||![x.advance,x.returned,x.price].every(money)||x.returned>x.advance||x.price===0)return {status:'review',reason:'invalid_input'};
 if(x.qualified!==true||x.deliveryConfirmed!==true||x.specialContract!==false||x.disputed!==false||x.acceptance!=='none'||x.customerFault!==false||x.forceMajeure!==false)return {status:'review',reason:'facts_require_review'};
 if(x.mode==='consumer_delay')return {status:'draft',principal:x.advance-x.returned};
 if(x.deductionsVerified!==true||!money(x.workValue)||!money(x.expenses)||!money(x.losses)||x.workValue>x.price)return {status:'review',reason:'deductions_require_review'};
 if(x.mode==='consumer_voluntary'&&x.losses!==0)return {status:'review',reason:'losses_not_automatic'};
 if(x.mode==='general_delay'&&(x.expenses!==0||x.losses!==0))return {status:'review',reason:'general_delay_disputed_deductions'};
 if(x.mode==='general_voluntary'&&(x.expenses!==0||x.losses>x.price-x.workValue))return {status:'review',reason:'article_717_limit'};
 if(x.mode==='consumer_voluntary'&&x.household!==true&&x.workValue!==0)return {status:'review',reason:'article_32_expenses_only'};
 const deductions=x.workValue+x.expenses+x.losses;
 if(!Number.isSafeInteger(deductions)||deductions>x.advance-x.returned)return {status:'review',reason:'possible_counterclaim'};
 return {status:'draft',principal:x.advance-x.returned-deductions};
}
export function penalty({price,units,rateBps=300,eligible,cap,periodsOverlap}){
 if(eligible!==true||periodsOverlap!==false||![price,units,rateBps,cap].every(money)||price===0||rateBps<300||cap>price)return {status:'review'};
 const amount=BigInt(price)*BigInt(units)*BigInt(rateBps)/10000n;
 return {status:'draft',amount:Number(amount>BigInt(cap)?BigInt(cap):amount)};
}
export function interest({segments,eligible,sameBreachPenalty}){
 if(eligible!==true||sameBreachPenalty!==false||!Array.isArray(segments)||!segments.length)return {status:'review'};
 let total=0;for(const s of segments){if(![s.principal,s.days,s.rateBps].every(money)||![365,366].includes(s.yearDays)||s.days>s.yearDays)return {status:'review'};total+=s.principal*s.days*s.rateBps/(10000*s.yearDays)}
 return Number.isSafeInteger(Math.round(total))?{status:'draft',amount:Math.round(total)}:{status:'review'};
}
export function deadline({mode,received,rule,days,calendar,verified}){
 if(verified!==true||!modes.includes(mode)||!/^\d{4}-\d{2}-\d{2}$/.test(received)||!['article31','article314','specific'].includes(rule)||!Number.isInteger(days)||days<1||days>365||!calendar)return {status:'review'};
 if(rule==='article31'&&(mode!=='consumer_delay'||days!==10)||rule==='article314'&&(mode==='consumer_delay'||days!==7))return {status:'review'};
 const d=new Date(received+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==received)return {status:'review'};
 d.setUTCDate(d.getUTCDate()+days);
 for(let i=0;i<32;i++){const key=d.toISOString().slice(0,10);if(calendar[key]===true)return {status:'draft',due:key};if(calendar[key]!==false)return {status:'review'};d.setUTCDate(d.getUTCDate()+1)}
 return {status:'review'};
}
export function losses({items,verified,overlap}){if(verified!==true||overlap!==false||!Array.isArray(items)||items.some(x=>!money(x.amount)||x.documented!==true||x.causal!==true))return {status:'review'};const sum=items.reduce((a,x)=>a+x.amount,0);return money(sum)?{status:'draft',amount:sum}:{status:'review'}}
