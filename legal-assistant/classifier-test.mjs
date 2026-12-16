import assert from 'node:assert/strict';import {classify,confirmedCode,topicCodes} from './classifier.mjs';
const cases=[
['Строитель взял деньги и пропал','contractor_advance'],
['Подрядчик не возвращает предоплату','contractor_advance'],
['Заплатил за стройку, работы не начались','contractor_advance'],
['Затопили соседи','flood'],['Залили квартиру','flood'],['Не возвращают залог за квартиру','deposit'],
['Отказали в гарантийном ремонте','warranty'],['Задерживают зарплату','salary'],
['Пришел судебный приказ','court_order'],['На меня оформили чужой кредит','fraud_loan'],
['Заставляют уволиться','forced_resignation'],['Некачественный ремонт','bad_repair'],
['Подрядчик сорвал сроки','construction_delay'],['Дефекты квартиры от застройщика','developer_defect'],
['Хочу взыскать алименты','alimony'],['Вступить в наследство','inheritance'],['Спор о границах земельного участка','land_boundary']
];
for(const [q,code] of cases){const r=classify(q);assert.equal(r.status,'matched',q);assert.equal(r.code,code,q);assert.equal(confirmedCode(r,code),code)}
assert.equal(classify('Иван Иванов 123456789').status,'unknown');
assert.equal(classify('Затопили соседи, задерживают зарплату').status,'ambiguous');
assert.equal(classify('').status,'invalid');assert.equal(classify('а'.repeat(241)).status,'invalid');
assert.throws(()=>confirmedCode(classify('Затопили соседи'),'salary'));
assert.throws(()=>confirmedCode(classify('неизвестно'),'Иван Иванов'));
assert.equal(new Set(topicCodes).size,15);
console.log('PASS classifier: '+cases.length+' matched scenarios + 7 edge checks');
