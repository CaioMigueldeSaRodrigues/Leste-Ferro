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
 const g=m.effectiveCapitalRate(null,.24);assert.equal(g.source,'giro');assert.equal(g.rate,.24);assert.ok(Math.abs(m.annualFromMonthly(g.monthly)-.24)<1e-10)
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
test('installment sale: time dilutes value at the turnover rate; max profitable installments',()=>{
 // Preço 1000, custo 850, giro 5% a.m., parcelas sem juros a partir de 30 dias.
 const r=m.installmentSale({price:1000,cost:850,maxN:12},.05)
 const pv=n=>{let v=0;for(let k=1;k<=n;k++)v+=1000/n/Math.pow(1.05,k);return v}
 assert.ok(Math.abs(r.rows[0].presentValue-1000/1.05)<.01);assert.ok(Math.abs(r.rows[2].presentValue-pv(3))<.01)
 assert.ok(r.rows.every((x,i)=>i===0||x.presentValue<r.rows[i-1].presentValue))
 const last=r.rows.filter(x=>pv(x.n)>850).at(-1).n;assert.equal(r.maxProfitable,last);assert.ok(last>1&&last<12)
 // Margem mínima reduz o limite; juros ao cliente acima do giro tornam o parcelamento mais lucrativo.
 assert.ok(m.installmentSale({price:1000,cost:850,minMargin:.1,maxN:12},.05).maxProfitable<last)
 assert.equal(m.installmentSale({price:1000,cost:850,interestMonthly:.06,maxN:12},.05).maxProfitable,12)
 assert.equal(m.installmentSale({price:1000,cost:1100,maxN:6},.05).maxProfitable,0)
 assert.ok(m.installmentSale({price:0,cost:1},.05).error)
})
test('installment purchase: cash kept turning earns the turnover rate; implied rate and payback',()=>{
 // Máquina 10.000 à vista ou 3x 3.500 (total 10.500). Giro 20% a.m.
 const b=m.installmentPurchase({cashPrice:10000,installment:3500,n:3},.2)
 const pv=3500/1.2+3500/1.44+3500/1.728
 assert.equal(b.total,10500);assert.ok(Math.abs(b.presentValue-pv)<.01);assert.ok(b.worthIt);assert.ok(Math.abs(b.advantage-(10000-pv))<.01)
 assert.ok(Math.abs(m.presentValue(3500,3,b.impliedRate)-10000)<.01);assert.ok(b.impliedRate>0&&b.impliedRate<.2)
 // Rendendo 20% a.m., 10.000 geram 10.500 em ln(2,05)/ln(1,2) ≈ 3,94 → 4 meses: depois da 3ª parcela.
 assert.equal(b.paybackMonth,4);assert.equal(b.paybackInstallment,null)
 const fast=m.installmentPurchase({cashPrice:10000,installment:1000,n:12},.25);assert.equal(fast.paybackMonth,4);assert.equal(fast.paybackInstallment,4)
 // Giro baixo: parcelamento com juros acima do giro não compensa.
 assert.equal(m.installmentPurchase({cashPrice:10000,installment:3500,n:3},.01).worthIt,false)
 assert.equal(m.impliedMonthlyRate(900,300,3),0)
})
test('loan ceiling equals the monthly turnover rate',()=>{
 assert.equal(m.loanVerdict(.03,.05).acceptable,true);assert.equal(m.loanVerdict(.06,.05).acceptable,false);assert.equal(m.loanVerdict(.05,.05).acceptable,true)
 assert.ok(!m.validatePolicy({...policy,capitalAnnual:Math.pow(1.25,12)-1}));assert.ok(m.validatePolicy({...policy,capitalAnnual:5000}))
})
