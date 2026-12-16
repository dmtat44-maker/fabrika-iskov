// FI-019 V0.2: deterministic classification, no external calls or raw-query storage.
const rules=[
  [
    "contractor_advance",
    "(подрядчик|строител|строительн|стройк|строительств|бригада)",
    "(аванс|предоплат|заплатил|деньг|оплатил)",
    "(пропа|исчез|не возвращ|вернуть|не начал|не приступ|не выполн|не сдела|не выход|не работа)"
  ],
  [
    "flood",
    "(затоп|залив|залил|протеч|потоп)",
    "(квартир|сосед|потолок|потолк|дом|вод)"
  ],
  [
    "deposit",
    "(залог|депозит|обеспечительн)",
    "(квартир|аренд|найм|съём|съем|возвращ|удерж)"
  ],
  [
    "warranty",
    "(гаранти)",
    "(ремонт|отказ|товар|сервис)"
  ],
  [
    "salary",
    "(зарплат|заработн|оклад)",
    "(задерж|не плат|не выплат|невыплат|долг|взыск)"
  ],
  [
    "court_order",
    "(судебн)",
    "(приказ)"
  ],
  [
    "fraud_loan",
    "(кредит|займ|заем|микрозайм)",
    "(чуж|мошен|без соглас|не брал|не брала|оформил.*на меня|на мое имя|на моё имя)"
  ],
  [
    "forced_resignation",
    "(увол|увольнен|по собственному)",
    "(застав|принуж|вынуж|требу|давлен)"
  ],
  [
    "bad_repair",
    "(ремонт|отделк)",
    "(некачествен|плох|дефект|недостат|брак|испорт)"
  ],
  [
    "construction_delay",
    "(строител|стройк|строительств|подрядчик|бригада)",
    "(срок|задерж|просроч|не успе|сорвал)"
  ],
  [
    "developer_defect",
    "(застройщик|новостройк|дду|долев)",
    "(дефект|недостат|брак|трещин|некачествен)"
  ],
  [
    "alimony",
    "(алимент)"
  ],
  [
    "inheritance",
    "(наследств|наследник|завещан)"
  ],
  [
    "land_boundary",
    "(границ|межеван|межа|забор)",
    "(участ|земл|сосед)"
  ]
];
export const topicCodes=Object.freeze([...rules.map(r=>r[0]),'other']);
const compiled=rules.map(([code,...patterns])=>({code,patterns:patterns.map(p=>new RegExp(p,'u'))}));
export function classify(input){
 if(typeof input!=='string'||input.length>240)return {status:'invalid',candidates:[]};
 const q=input.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9 ]/gu,' ').replace(/\s+/gu,' ').trim();
 if(!q)return {status:'invalid',candidates:[]};
 const matches=compiled.filter(r=>r.patterns.every(p=>p.test(q))).map(r=>r.code);
 if(matches.length===1)return {status:'matched',code:matches[0],candidates:matches};
 if(matches.length>1)return {status:'ambiguous',candidates:matches};
 return {status:'unknown',code:'other',candidates:[]};
}
// Only a confirmed controlled code goes to the server; no raw query.
export function confirmedCode(result,chosen){
 if(!topicCodes.includes(chosen)||result.status==='invalid')throw Error('Invalid topic');
 if(result.status==='matched'&&chosen===result.code)return chosen;
 if(result.status==='ambiguous'&&result.candidates.includes(chosen))return chosen;
 if(result.status==='unknown'&&chosen==='other')return chosen;
 throw Error('Confirmation does not match classification');
}
