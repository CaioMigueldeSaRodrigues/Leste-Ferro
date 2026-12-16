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
 if(p.capitalAnnual!==null&&!valid(p.capitalAnnual,0,10))return 'Taxa anual de capital deve estar entre 0 e 1000%.'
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
export type CapitalRate={rate:number|null;source:'politica'|'crescimento'|'indisponivel';monthly:number|null}
/** Decisão do proprietário: taxa de capital = crescimento observado do faturamento,
 * salvo taxa informada pela diretoria. Crescimento negativo ou fora de 0–1000% a.a. não vira taxa.
 * A taxa mensal equivalente é também o limite de juros de referência para empréstimos. */
export function effectiveCapitalRate(policyAnnual:number|null,growthAnnual:number|null|undefined):CapitalRate{
 if(policyAnnual!==null&&valid(policyAnnual,0,10))return {rate:policyAnnual,source:'politica',monthly:monthlyFromAnnual(policyAnnual)}
 if(growthAnnual!=null&&valid(growthAnnual,0,10))return {rate:growthAnnual,source:'crescimento',monthly:monthlyFromAnnual(growthAnnual)}
 return {rate:null,source:'indisponivel',monthly:null}
}
