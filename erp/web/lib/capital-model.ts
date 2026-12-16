/** A scenario is not a posting or a credit approval. All rates are effective fractions. */
export type CapitalPolicy={capitalAnnual:number|null;growthAnnual:number|null;minimumMargin:number|null;cetLimitMonthly:number|null}
export type Scenario={productionCost:number;operatingCost?:number;cashPurchase:number;termPurchase:number;payDays:number;salePrice:number;entry:number;receiveDays:number;cetMonthly:number|null}
export type Flow={day:number;in:number;out:number;balance:number}
export const cents=(v:number)=>Math.round((v+Number.EPSILON)*100)/100
export const periodRate=(annual:number,days:number)=>Math.expm1(Math.log1p(annual)*days/365)
export const monthlyFromAnnual=(annual:number)=>Math.expm1(Math.log1p(annual)/12)
export const annualFromMonthly=(monthly:number)=>Math.expm1(Math.log1p(monthly)*12)
export const monthlyForDays=(monthly:number,days:number)=>Math.expm1(Math.log1p(monthly)*days/30)
const valid=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max
export function parseDecimal(text:string):number|null{
 const s=text.trim();if(!s)return null
 const normalized=s.includes(',')?s.replace(/\./g,'').replace(',','.'):s
 const n=Number(normalized);return Number.isFinite(n)?n:null
}
export function validatePolicy(p:CapitalPolicy):string|null{
 // Até 100% ao mês (4095% ao ano): o giro líquido de uma operação enxuta pode passar de 1000% a.a.
 if(p.capitalAnnual!==null&&!valid(p.capitalAnnual,0,Math.pow(2,12)-1))return 'Taxa de capital deve estar entre 0 e 100% ao mês.'
 if(p.growthAnnual!==null&&!valid(p.growthAnnual,0,10))return 'Meta anual de crescimento deve estar entre 0 e 1000%.'
 if(p.minimumMargin!==null&&!valid(p.minimumMargin,0,.99))return 'Margem mínima deve estar entre 0 e 99%.'
 if(p.cetLimitMonthly!==null&&!valid(p.cetLimitMonthly,0,1))return 'Teto de CET mensal deve estar entre 0 e 100%.'
 return null
}
export function purchaseComparison(cash:number,term:number,days:number,annual:number|null){
 if(![cash,term].every(v=>valid(v,0,1e12))||!Number.isInteger(days)||!valid(days,0,730)||cash<=0)return null
 const implied=days>0&&term>0?Math.expm1(Math.log(term/cash)*30/days):null
 const pv=annual===null?null:term/(1+periodRate(annual,days))
 return {impliedMonthly:implied,presentValue:pv===null?null:cents(pv),advantage:pv===null?null:cents(cash-pv),maxTerm:annual===null?null:cents(cash*(1+periodRate(annual,days))),discount:annual===null?null:1-1/(1+periodRate(annual,days))}
}
function flowsFor(s:Scenario,price=s.salePrice):Flow[]{
 const rows=new Map<number,{in:number;out:number}>()
 function add(day:number,inc:number,out:number){const old=rows.get(day)??{in:0,out:0};rows.set(day,{in:old.in+inc,out:old.out+out})}
 add(0,s.entry,s.productionCost-s.cashPurchase+(s.operatingCost??0))
 add(s.payDays,0,s.termPurchase)
 add(s.receiveDays,price-s.entry,0)
 let balance=0;return [...rows].sort(([a],[b])=>a-b).map(([day,f])=>({day,...f,balance:balance=cents(balance+f.in-f.out)}))
}
export function simulateCapital(s:Scenario,p:CapitalPolicy){
 const problem=validatePolicy(p);if(problem)return {error:problem} as const
 if(![s.productionCost,s.cashPurchase,s.termPurchase,s.salePrice,s.entry].every(v=>valid(v,0,1e12))||s.productionCost<=0||s.salePrice<=0||s.cashPurchase>s.productionCost||s.entry>s.salePrice||(!s.cashPurchase&&s.termPurchase>0)||!Number.isInteger(s.payDays)||!Number.isInteger(s.receiveDays)||!valid(s.payDays,0,730)||!valid(s.receiveDays,0,730)||(s.cetMonthly!==null&&!valid(s.cetMonthly,0,1))||!valid(s.operatingCost??0,0,1e12))return {error:'Informe valores válidos. O material à vista deve estar incluído no custo de produção; entrada não pode superar o preço; prazos inteiros de 0 a 730 dias.'} as const
 // Custo total da operação: produção (com material a prazo no lugar do à vista) + custo operacional atribuído.
 const adjustedCost=cents(s.productionCost-s.cashPurchase+s.termPurchase+(s.operatingCost??0))
 const horizon=Math.max(s.receiveDays,s.payDays),flows=flowsFor(s)
 const peak=Math.max(0,...flows.map(f=>-f.balance))
 const deficitStart=flows.find(f=>f.balance<0)?.day??null
 // A bullet loan is only modeled if the shortfall occurs before collection and total cash recovers.
 const fundingDays=deficitStart!==null&&s.receiveDays>deficitStart&&s.salePrice>=adjustedCost?s.receiveDays-deficitStart:null
 const canBridge=peak>0&&fundingDays!==null&&flows.at(-1)!.balance>=0
 // Discount every project cash flow consistently. Price floor covers all cash costs,
 // nominal reserve and profit margin at the actual collection date.
 const rate=p.capitalAnnual
 const growthReserve=p.growthAnnual===null?null:cents(adjustedCost*periodRate(p.growthAnnual,horizon))
 const currentMargin=(s.salePrice-adjustedCost)/s.salePrice
 let ownCapitalCost:number|null=null,minPrice:number|null=null
 if(rate!==null){
  let burden=0
  for(let i=0;i<flows.length-1;i++){const f=flows[i];if(f.balance<0)burden+=(-f.balance)*periodRate(rate,flows[i+1].day-f.day)}
  ownCapitalCost=cents(burden)
  // At required price the collection covers the costs; cost of own funding
  // before collection is independent of the final price (fixed advance).
  const before=flows.filter(f=>f.day<s.receiveDays)
  let carry=0;for(let i=0;i<before.length;i++){const f=before[i],next=before[i+1]?.day??s.receiveDays;if(f.balance<0)carry+=(-f.balance)*periodRate(rate,next-f.day)}
  if(growthReserve!==null&&p.minimumMargin!==null)minPrice=cents(Math.ceil(Math.max(s.entry,(adjustedCost+carry+growthReserve)/(1-p.minimumMargin))*100)/100)
 }
 const room=p.minimumMargin===null||growthReserve===null?null:cents(s.salePrice-adjustedCost-growthReserve-s.salePrice*p.minimumMargin)
 const economicCet=canBridge&&room!==null&&room>=0?Math.expm1(Math.log1p(room/peak)*30/fundingDays!):null
 const allowedCet=economicCet===null?null:Math.min(economicCet,p.cetLimitMonthly??Infinity)
 const maxCharge=allowedCet===null?null:cents(peak*monthlyForDays(allowedCet,fundingDays!))
 const loanCost=canBridge&&s.cetMonthly!==null?cents(peak*monthlyForDays(s.cetMonthly,fundingDays!)):null
 const loanMargin=loanCost===null?null:(s.salePrice-adjustedCost-loanCost)/s.salePrice
 const remainingAfterReserve=loanCost===null||growthReserve===null?null:cents(s.salePrice-adjustedCost-loanCost-growthReserve)
 const loanAssessment=!canBridge?'sem_ponte':room===null?'sem_politica':room<0?'sem_margem':s.cetMonthly===null?'sem_cet':allowedCet!==null&&s.cetMonthly<=allowedCet+1e-10?'dentro':'acima'
 return {adjustedCost,flows,peak,fundingDays:canBridge?fundingDays:null,currentMargin,growthReserve,ownCapitalCost,minPrice,room,economicCet,allowedCet,maxCharge,loanCost,loanMargin,remainingAfterReserve,loanAssessment,
  receivableIncrement:s.receiveDays>0?cents(s.salePrice-s.entry):0,payableIncrement:s.payDays>0?s.termPurchase:0,
  purchase:purchaseComparison(s.cashPurchase,s.termPurchase,s.payDays,rate)}
}
export function growthReserveEstimate(annual:number|null,cost:number,days:number){return annual===null?null:cents(cost*periodRate(annual,days))}
export function capitalExposure(titles:Record<string,unknown>[],today:string,annual:number|null){
 let ar=0,ap=0,arCost=0,apBenefit=0,overAR=0,overAP=0
 for(const t of titles){const v=Number(t.open_amount),due=String(t.due_on??'').slice(0,10)
  if(!(v>0)||!['receita','despesa'].includes(String(t.kind)))continue
  const isAR=t.kind==='receita',d=(Date.parse(due+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000
  if(isAR)ar+=v;else ap+=v
  if(d<0){if(isAR)overAR+=v;else overAP+=v}
  if(annual!==null&&Number.isFinite(d)&&d>0){const impact=v-v/(1+periodRate(annual,d));if(isAR)arCost+=impact;else apBenefit+=impact}
 }
 return {ar:cents(ar),ap:cents(ap),overAR:cents(overAR),overAP:cents(overAP),arCost:annual===null?null:cents(arCost),apBenefit:annual===null?null:cents(apBenefit)}
}
export type CapitalRate={rate:number|null;source:'politica'|'giro'|'indisponivel';monthly:number|null}
/** Decisão do proprietário: taxa de capital = rendimento do giro líquido (lucro líquido ÷ custo operacional, ao mês),
 * salvo taxa informada pela diretoria. Giro negativo ou acima de 100% a.m. não vira taxa.
 * A taxa mensal equivalente é também o limite de juros de referência para empréstimos. */
export function effectiveCapitalRate(policyAnnual:number|null,growthAnnual:number|null|undefined):CapitalRate{
 if(policyAnnual!==null&&valid(policyAnnual,0,10))return {rate:policyAnnual,source:'politica',monthly:monthlyFromAnnual(policyAnnual)}
 if(growthAnnual!=null&&valid(growthAnnual,0,Math.pow(2,12)-1))return {rate:growthAnnual,source:'giro',monthly:monthlyFromAnnual(growthAnnual)}
 return {rate:null,source:'indisponivel',monthly:null}
}

// ---------- Parcelamento pelo giro líquido ----------
// r = taxa mensal do giro: quanto R$ 1 rende por mês dentro da operação.

/** Valor presente de n parcelas mensais iguais (1ª em firstMonth meses), descontadas a r. */
export function presentValue(installment:number,n:number,r:number,firstMonth=1){
 let pv=0;for(let k=0;k<n;k++)pv+=installment/Math.pow(1+r,firstMonth+k);return pv
}
export type SaleRow={n:number;installment:number;received:number;presentValue:number;timeLoss:number;profit:number;margin:number;profitable:boolean}
/** Venda parcelada: o tempo dilui o valor recebido, porque o dinheiro poderia girar a r.
 * minMargin: margem mínima exigida sobre o valor presente (0 = só não ter prejuízo). */
export function installmentSale(input:{price:number;cost:number;interestMonthly?:number;firstMonth?:number;minMargin?:number;maxN?:number},r:number):{rows:SaleRow[];maxProfitable:number}|{error:string}{
 const {price,cost}=input,i=input.interestMonthly??0,first=input.firstMonth??1,min=input.minMargin??0,maxN=input.maxN??24
 if(!valid(price,0.01,1e12)||!valid(cost,0,1e12)||!valid(r,0,1)||!valid(i,0,1)||!valid(first,0,12)||!valid(min,0,.99))return {error:'Informe preço, custo e taxas válidos.'}
 const rows:SaleRow[]=[];let maxProfitable=0
 for(let n=1;n<=maxN;n++){
  // Com juros ao cliente, parcela pela tabela Price; sem juros, preço dividido.
  const inst=i>0?price*i/(1-Math.pow(1+i,-n)):price/n
  const pv=presentValue(inst,n,r,first),profit=pv-cost,margin=pv>0?profit/pv:0
  const profitable=profit>0&&margin>=min
  if(profitable)maxProfitable=n
  rows.push({n,installment:cents(inst),received:cents(inst*n),presentValue:cents(pv),timeLoss:cents(inst*n-pv),profit:cents(profit),margin,profitable})
 }
 // Lucratividade cai com n; o limite é o último n lucrativo antes do primeiro prejuízo.
 const firstBad=rows.findIndex(x=>!x.profitable);if(firstBad>=0)maxProfitable=firstBad
 return {rows,maxProfitable}
}
/** Taxa mensal implícita de um parcelamento (TIR) frente ao preço à vista; null se não houver acréscimo. */
export function impliedMonthlyRate(cashPrice:number,installment:number,n:number,firstMonth=1){
 if(installment*n<=cashPrice+1e-9)return 0
 let lo=0,hi=1;for(let k=0;k<100;k++){const mid=(lo+hi)/2;if(presentValue(installment,n,mid,firstMonth)>cashPrice)lo=mid;else hi=mid}
 return (lo+hi)/2
}
/** Compra parcelada: o dinheiro que fica no caixa gira a r. Vantagem = à vista − valor presente das parcelas.
 * paybackInstallment: parcela em que o bem, rendendo como o giro, já gerou o total pago (null se não ocorre até n). */
export function installmentPurchase(input:{cashPrice:number;installment:number;n:number;firstMonth?:number},r:number){
 const {cashPrice,installment,n}=input,first=input.firstMonth??1
 if(!valid(cashPrice,0.01,1e12)||!valid(installment,0.01,1e12)||!Number.isInteger(n)||n<1||n>120||!valid(r,0,1))return {error:'Informe preço à vista, parcela, número de parcelas e taxa válidos.'}
 const total=installment*n,pv=presentValue(installment,n,r,first),implied=impliedMonthlyRate(cashPrice,installment,n,first)
 let payback:number|null=null
 if(r>0){const k=Math.ceil(Math.log1p(total/cashPrice)/Math.log1p(r)-1e-9);payback=k<=n+first-1?Math.max(1,k-first+1):null}
 return {total:cents(total),presentValue:cents(pv),advantage:cents(cashPrice-pv),impliedRate:implied,worthIt:cashPrice-pv>=0,paybackMonth:r>0?Math.ceil(Math.log1p(total/cashPrice)/Math.log1p(r)-1e-9):null,paybackInstallment:payback}
}
/** Teto de juros para empréstimo: acima do giro líquido mensal, o crédito custa mais do que o dinheiro rende na operação. */
export function loanVerdict(loanMonthly:number,r:number){return {limit:r,acceptable:loanMonthly<=r,spread:r-loanMonthly}}
