import test from 'node:test'
import assert from 'node:assert/strict'
import {tsImport} from 'tsx/esm/api'
const {parseExtract,computeExtract,respondToExtract,impactOnTitle}=await tsImport('../lib/financial-extract.ts',import.meta.url)
const header=Array(42).fill('');Object.assign(header,{0:'Data movimento',11:'Valor (R$)',12:'Saldo conta (R$)',13:'Situação',24:'Categoria 1'})
const row=(date,type,origin,amount,balance,status,category,party='Empresa de teste')=>{const r=Array(42).fill('');Object.assign(r,{0:date,2:party,7:type,8:origin,11:amount,12:balance,13:status,20:date,24:category,25:amount});return r}
const extract=parseExtract([header,row('01/01/2026','Receita','Venda',1000,600,'Conciliado','Venda teste'),row('02/01/2026','Despesa','Lançamento Financeiro',-100,500,'Quitado','Juros Cheque Especial'),row('03/01/2026','Receita','Venda',200,500,'Atrasado','Venda teste'),row('04/01/2026','Despesa','Compra',-750,-250,'Em aberto','Matéria Prima')],'teste.xlsx')
test('realizado é separado de aberto e atraso; não usa o saldo previsto como realizado',()=>{const d=computeExtract(extract);assert.equal(d.start,-400);assert.equal(d.balance,500);assert.equal(d.dueAR,200);assert.equal(d.dueAP,750);assert.equal(d.projected,-50);assert.equal(d.cheque.amount,100);assert.equal(d.reconciling,0)})
test('agente local somente consulta resultados e inclui as linhas de origem',()=>{const r=respondToExtract(extract,'Qual o saldo?');assert.ok(r.answer.includes('50,00'));assert.deepEqual(r.evidence[0].lines,[2,3]);assert.deepEqual(r.evidence[1].lines,[4,5]);assert.deepEqual(respondToExtract(extract,'qual a gravidade de Marte?').evidence,[])})
test('prazo vencido não recebe benefício fictício; uma taxa aprovada é necessária',()=>{const r=extract.rows[3];assert.equal(impactOnTitle(r,'2026-01-05',.02),null);assert.equal(impactOnTitle(r,'2026-01-01',null),null);assert.ok(impactOnTitle(r,'2026-01-01',.02).impact>0)})
const {computeTurnover,classifyCategory}=await tsImport('../lib/financial-extract.ts',import.meta.url)
test('descontos rateados reduzem a despesa em vez de virar custo no ranking',()=>{
 const r=row('05/01/2026','Despesa','Compra',-95,-345,'Quitado','Matéria Prima');Object.assign(r,{25:-100,30:'Descontos incondicionais obtidos',31:5})
 const s=parseExtract([header,row('01/01/2026','Receita','Venda',1000,600,'Conciliado','Venda teste'),r],'t.xlsx'),d=computeExtract(s)
 assert.equal(d.costs.find(c=>c.name==='Matéria Prima').amount,100);assert.equal(d.costs.some(c=>c.name.startsWith('Descontos')),false)
})
test('giro líquido: lucro líquido ÷ custo operacional por mês completo, sem financiamento, investimento e transferências',()=>{
 const s=parseExtract([header,
  row('05/01/2026','Receita','Venda',1200,1200,'Conciliado','Estrutura Metálica'),
  row('06/01/2026','Despesa','Compra',-800,400,'Quitado','Matéria Prima - Aço'),
  row('07/01/2026','Despesa','Lançamento Financeiro',-100,300,'Conciliado','Juros Cheque Especial'),
  row('08/01/2026','Receita','Lançamento Financeiro',5000,5300,'Conciliado','Receita - Empréstimo de Bancos'),
  row('09/01/2026','Despesa','Compra',-3000,2300,'Conciliado','Máquinas, Equipamentos e Instalações Industriais'),
  row('10/01/2026','Despesa','Transferência',-500,1800,'Conciliado','Transferência de Saída'),
  row('11/01/2026','Despesa','Compra',-50,1750,'Em aberto','Insumos'),
  row('03/02/2026','Receita','Venda',900,2650,'Conciliado','Serralheria'),
  row('04/02/2026','Despesa','Compra',-1000,1650,'Conciliado','Salários')],'t.xlsx')
 const t=computeTurnover(s,'2026-02-15')
 assert.equal(t.months.length,1);const j=t.months[0]
 assert.equal(j.revenue,1200);assert.equal(j.cost,800);assert.equal(j.financial,-100);assert.equal(j.net,300);assert.equal(j.investment,3000);assert.equal(j.financing,5000)
 assert.equal(t.period.rate,300/800);assert.ok(Math.abs(t.period.annual-(Math.pow(1.375,12)-1))<1e-9)
 const all=computeTurnover(s,'2026-03-01');assert.equal(all.months.length,2);assert.deepEqual(all.lossMonths,['2026-02']);assert.equal(all.period.net,200);assert.equal(all.period.rate,200/1800)
 assert.equal(classifyCategory('Juros','Despesa'),'financeiro');assert.equal(classifyCategory('Salários','Despesa'),'custo')
 assert.match(respondToExtract(s,'Qual o limite de juros para empréstimo?','2026-03-01').answer,/11,11% ao mês/)
})
