import test from 'node:test'
import assert from 'node:assert/strict'
import {tsImport} from 'tsx/esm/api'
const m=await tsImport('../lib/capital-model.ts',import.meta.url)
const policy={capitalAnnual:.18,growthAnnual:.15,minimumMargin:.15,cetLimitMonthly:.025}
const scenario={productionCost:85000,cashPurchase:35000,termPurchase:36500,payDays:30,salePrice:120000,entry:10000,receiveDays:90,cetMonthly:.018}
test('funding gap, replacement of material cost and A/R and A/P only once',()=>{
 const r=m.simulateCapital(scenario,policy);assert.equal(r.adjustedCost,86500);assert.equal(r.peak,76500);assert.equal(r.fundingDays,90);assert.equal(r.receivableIncrement,110000);assert.equal(r.payableIncrement,36500);assert.equal(r.flows.at(-1).balance,33500);assert.ok(r.minPrice>r.adjustedCost);assert.ok(r.economicCet>0);assert.equal(r.allowedCet,Math.min(r.economicCet,.025));assert.equal(r.loanAssessment,'dentro')
})
test('loan cap preserves target margin and growth reserve and rejects above ceiling',()=>{
 const r=m.simulateCapital({...scenario,cetMonthly:.10},policy);assert.equal(r.loanAssessment,'acima');assert.ok(r.loanCost>r.maxCharge)
 const uncapped=m.simulateCapital(scenario,{...policy,cetLimitMonthly:null});assert.ok(Math.abs(uncapped.maxCharge-uncapped.room)<.02)
})
test('no false approval for missing margin, or a shortage never repaid',()=>{
 const m1=m.simulateCapital(scenario,{...policy,growthAnnual:null});assert.equal(m1.allowedCet,null);assert.equal(m1.loanAssessment,'sem_politica')
 const m2=m.simulateCapital({...scenario,salePrice:80000},policy);assert.equal(m2.allowedCet,null);assert.equal(m2.loanAssessment,'sem_ponte')
 const m3=m.simulateCapital({...scenario,salePrice:90000},policy);assert.equal(m3.allowedCet,null);assert.equal(m3.loanAssessment,'sem_margem')
})
test('purchase equivalent at zero and positive rates; no double-count material',()=>{
 const a=m.purchaseComparison(1000,1000,30,0);assert.equal(a.advantage,0);assert.equal(a.maxTerm,1000)
 assert.ok(m.purchaseComparison(1000,1100,30,.18).advantage<0)
 assert.equal(m.purchaseComparison(1000,1100,30,null).advantage,null)
 assert.ok(m.simulateCapital({...scenario,cashPurchase:90000},policy).error)
})
test('same-day receipts and payments netted; no loan when supplier and advance finance it',()=>{
 const r=m.simulateCapital({...scenario,entry:50000,payDays:100,receiveDays:90},policy);assert.equal(r.peak,0);assert.equal(r.loanAssessment,'sem_ponte')
})
test('exposure excludes overdue from future discount, and missing rate is unavailable',()=>{
 const t=[{kind:'receita',open_amount:1000,due_on:'2027-01-15'},{kind:'despesa',open_amount:400,due_on:'2027-01-15'},{kind:'receita',open_amount:100,due_on:'2026-12-15'}]
 const r=m.capitalExposure(t,'2026-12-16',.18);assert.equal(r.ar,1100);assert.equal(r.ap,400);assert.equal(r.overAR,100);assert.ok(r.arCost>r.apBenefit);assert.equal(m.capitalExposure(t,'2026-12-16',null).arCost,null)
})
test('annual/monthly compound conversions, invalid settings and no rate guessed',()=>{
 assert.ok(Math.abs(m.annualFromMonthly(m.monthlyFromAnnual(.18))-.18)<1e-10)
 assert.equal(m.parseDecimal('1.250,50'),1250.5);assert.equal(m.parseDecimal('abc'),null)
 assert.ok(m.validatePolicy({...policy,minimumMargin:1}));assert.equal(m.simulateCapital(scenario,{capitalAnnual:null,growthAnnual:null,minimumMargin:null,cetLimitMonthly:null}).minPrice,null)
})
test('capital rate defaults to observed growth; directors policy overrides; negative growth is not a rate',()=>{
 const g=m.effectiveCapitalRate(null,.24);assert.equal(g.source,'crescimento');assert.equal(g.rate,.24);assert.ok(Math.abs(m.annualFromMonthly(g.monthly)-.24)<1e-10)
 const p=m.effectiveCapitalRate(.18,.24);assert.equal(p.source,'politica');assert.equal(p.rate,.18)
 assert.equal(m.effectiveCapitalRate(null,-.05).source,'indisponivel');assert.equal(m.effectiveCapitalRate(null,null).rate,null)
 // Growth-based rate drives the operation: own capital cost on production cost and the loan ceiling.
 const r=m.simulateCapital(scenario,{...policy,capitalAnnual:g.rate});assert.ok(r.ownCapitalCost>0);assert.ok(r.allowedCet>0)
})
test('operating cost joins production cost: raises total cost, cash need and minimum price',()=>{
 const base=m.simulateCapital(scenario,policy),op=m.simulateCapital({...scenario,operatingCost:6000},policy)
 assert.equal(op.adjustedCost,base.adjustedCost+6000);assert.equal(op.peak,base.peak+6000);assert.ok(op.minPrice>base.minPrice);assert.ok(op.ownCapitalCost>base.ownCapitalCost)
 assert.ok(m.simulateCapital({...scenario,operatingCost:-1},policy).error)
})
