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
