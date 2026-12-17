// Federal five-day calendar snapshot, 2026 only; special/local regimes require review.
// TK RF art.112 and Government decree 24.09.2025 No.1466,
// publication: https://publication.pravo.gov.ru/document/0001202509240023
// Official portal inaccessible during preparation; text cross-checked against published copies.
export const calendarSource=Object.freeze({year:2026,regime:'federal_five_day',act:'1466',url:'https://publication.pravo.gov.ru/document/0001202509240023',verification:'reference_copies_pending_official_control'});
const off=new Set(['01-01','01-02','01-03','01-04','01-05','01-06','01-07','01-08','01-09','02-23','03-08','03-09','05-01','05-09','05-11','06-12','11-04','12-31']);
export function workingDay(d){
 if(typeof d!=='string'||!/^2026-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d)throw Error('calendar_year_or_date');
 return ![0,6].includes(new Date(d).getUTCDay())&&!off.has(d.slice(5));
}
export function serverCalendar(start,days){
 if(!Number.isInteger(days)||days<1||days>30||typeof start!=='string'||!Number.isFinite(Date.parse(start))||new Date(start).toISOString().slice(0,10)!==start)throw Error('calendar_input');
 const c={};let t=Date.parse(start)+days*86400000;
 for(let i=0;i<31;i++,t+=86400000){const d=new Date(t).toISOString().slice(0,10);c[d]=workingDay(d);if(c[d])return c}
 throw Error('calendar_coverage');
}
