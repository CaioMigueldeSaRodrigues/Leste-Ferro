import {cents,periodRate,monthlyForDays} from './capital-model'
import {shiftDay,daysBetween,iso,type ExecRow} from './executive-metrics'
export const asNumber=(v:unknown):number|null=>v===null||v===undefined||v===''?null:Number.isFinite(Number(v))?Number(v):null
export const validRate=(r:number|null)=>r!==null&&r>=0&&r<=10
export type CapitalImpact={pct:number;amount:number;pv:number;nominal:number;days:number;label:string;detail?:string;minPrice?:number|null;margin?:number|null}
export function discounted(amount:number,days:number,rate:number):number{return amount/(1+periodRate(rate,days))}
export function paymentImpact(nominal:number,days:number,rate:number|null,kind:'receita'|'despesa'):CapitalImpact|null{
 if(!validRate(rate)||!Number.isFinite(nominal)||nominal<=0||!Number.isFinite(days)||days<0||days>36500)return null
 const pv=discounted(nominal,days,rate!),diff=(nominal-pv)*(kind==='receita'?-1:1)
 return {pct:diff/nominal,amount:cents(diff),pv:cents(pv),nominal,days,label:kind==='receita'?'Perda temporal':'Benefício temporal'}
}
export function titleImpact(row:ExecRow,today:string,rate:number|null):{impact:CapitalImpact|null;note:string}{
 const amount=asNumber(row.open_amount),due=iso(row.due_on)
 if(amount===null)return {impact:null,note:'Saldo não disponível'}
 if(amount<=0)return {impact:null,note:'Liquidado'}
 if(!due)return {impact:null,note:'Sem vencimento'}
 const days=daysBetween(today,due)
 if(days<0)return {impact:null,note:`Vencido há ${-days} dias; risco não precificado`}
 if(row.kind!=='receita'&&row.kind!=='despesa')return {impact:null,note:'Classificação indisponível'}
 return {impact:paymentImpact(amount,days,rate,row.kind),note:days===0?'Vence hoje':'Sobre saldo em aberto'}
}
export function proposalImpact(proposal:ExecRow,total:ExecRow,rate:number|null):CapitalImpact|null{
 const price=asNumber(total.proposed_price),cost=asNumber(total.estimated_cost),tax=asNumber(proposal.tax_rate),comm=asNumber(proposal.commission_rate),margin=asNumber(proposal.margin_rate),term=asNumber(proposal.payment_term_days),advance=asNumber(proposal.payment_advance_rate),lead=asNumber(proposal.lead_days)
 const basis=proposal.payment_term_basis
 if(price===null||price<=0||cost===null||cost<0||tax===null||comm===null||tax<0||comm<0||tax+comm>=1||term===null||term<0||term>730||!Number.isInteger(term)||advance===null||advance<0||advance>1||!['aprovacao','entrega'].includes(String(basis))||!validRate(rate)||(basis==='entrega'&&(lead===null||lead<0)))return null
 const days=term+(basis==='entrega'?lead!:0)
 const net=price*(1-tax-comm),factor=advance+(1-advance)/(1+periodRate(rate!,days)),pv=net*factor,loss=net-pv
 // Percentage against net receipt (not gross); gross-denominated margin consistent with original proposal.
 const denom= (1-tax-comm)*factor-(margin??0)
 return {pct:-loss/net,amount:-cents(loss),pv:cents(pv),nominal:net,days,label:'Perda temporal da venda',detail:'Entrada na aprovação; saldo no vencimento. Custo integral no início (conservador).',minPrice:margin!==null&&margin>=0&&denom>0?Math.ceil(cost/denom*100)/100:null,margin:(pv-cost)/price}
}
export function invoiceImpact(invoice:ExecRow,installments:ExecRow[],rate:number|null):CapitalImpact|null{
 const amount=asNumber(invoice.total),issued=iso(invoice.issued_on)
 if(amount===null||amount<=0||!issued||!validRate(rate)||!installments.length)return null
 let sum=0,pv=0,weighted=0
 for(const p of installments){const value=asNumber(p.amount),due=iso(p.due_on);if(value===null||value<=0||!due)return null;const days=daysBetween(issued,due);if(!Number.isFinite(days)||days<0)return null;sum+=value;pv+=discounted(value,days,rate!);weighted+=value*days}
 if(Math.abs(cents(sum)-cents(amount))>.02)return null
 return {pct:(sum-pv)/sum,amount:cents(sum-pv),pv:cents(pv),nominal:sum,days:weighted/sum,label:'Benefício temporal contratado'}
}
export function purchaseOrderImpact(row:ExecRow,rate:number|null):CapitalImpact|null{
 const qty=asNumber(row.quantity),unit=asNumber(row.unit_cost),days=asNumber(row.payment_term_days),cash=asNumber(row.cash_unit_cost)
 if(qty===null||qty<=0||unit===null||unit<=0||days===null||!Number.isInteger(days)||days<0||days>730||!validRate(rate))return null
 const term=qty*unit
 const benefit=paymentImpact(term,days,rate,'despesa')
 if(!benefit||cash===null||cash<=0)return benefit
 const base=qty*cash,pv=discounted(term,days,rate!),diff=base-pv
 return {...benefit,pct:diff/base,amount:cents(diff),nominal:base,label:diff>=0?'Vantagem vs à vista':'Perda vs à vista'}
}

export type CashAssumption={opening:number;extraOutMonthly:number;extraInMonthly:number;interestMonthly:number|null;months:number;collectOverdue:boolean}
export function operatingCashForecast(titles:ExecRow[],today:string,a:CashAssumption){
 if(!Number.isFinite(a.opening)||!Number.isFinite(a.extraOutMonthly)||a.extraOutMonthly<0||!Number.isFinite(a.extraInMonthly)||a.extraInMonthly<0||!Number.isInteger(a.months)||a.months<1||a.months>24||(a.interestMonthly!==null&&(!Number.isFinite(a.interestMonthly)||a.interestMonthly<0||a.interestMonthly>1)))return null
 const first=today.slice(0,7)+'-01';const end=new Date(first+'T00:00:00Z');end.setUTCMonth(end.getUTCMonth()+a.months);const endDay=end.toISOString().slice(0,10)
 const due=new Map<string,{in:number;out:number}>();let ar=0,ap=0,overAR=0,overAP=0,afterAR=0,afterAP=0,unknown=0
 for(const t of titles){const v=asNumber(t.open_amount),d=iso(t.due_on);if(v===null||v<=0)continue;const isAR=t.kind==='receita';if(!isAR&&t.kind!=='despesa'){unknown++;continue}if(isAR)ar+=v;else ap+=v;if(!d){unknown++;continue}
  if(d<today){if(isAR)overAR+=v;else overAP+=v;if(isAR&&!a.collectOverdue)continue}
  if(d>=endDay){if(isAR)afterAR+=v;else afterAP+=v;continue}
  const k=d<today?today:d,old=due.get(k)??{in:0,out:0};if(isAR)old.in+=v;else old.out+=v;due.set(k,old)
 }
 let balance=a.opening,min=balance,charge=0,firstPositive:string|null=a.opening>=0?today:null
 const points:{month:string;receivable:number;payable:number;operationOut:number;operationIn:number;interest:number;closing:number;minimum:number}[]=[]
 for(let d=today;d<endDay;d=shiftDay(d,1)){const month=d.slice(0,7);let p=points.at(-1);if(!p||p.month!==month){p={month,receivable:0,payable:0,operationOut:0,operationIn:0,interest:0,closing:balance,minimum:balance};points.push(p)}
  const dd=new Date(d+'T00:00:00Z');const monthDays=new Date(Date.UTC(dd.getUTCFullYear(),dd.getUTCMonth()+1,0)).getUTCDate()
  const f=due.get(d)??{in:0,out:0};const opOut=a.extraOutMonthly/monthDays,opIn=a.extraInMonthly/monthDays
  balance+=f.in-f.out-opOut+opIn
  const i=balance<0&&a.interestMonthly!==null?-balance*monthlyForDays(a.interestMonthly,1):0
  balance-=i;charge+=i;p.receivable+=f.in;p.payable+=f.out;p.operationOut+=opOut;p.operationIn+=opIn;p.interest+=i;p.closing=balance;p.minimum=Math.min(p.minimum,balance);min=Math.min(min,balance)
  if(firstPositive===null&&balance>=0)firstPositive=d
 }
 const netKnown=ar-ap
 const details=points.map(p=>({...p,receivable:cents(p.receivable),payable:cents(p.payable),operationOut:cents(p.operationOut),operationIn:cents(p.operationIn),interest:cents(p.interest),closing:cents(p.closing),minimum:cents(p.minimum)}))
 return {points:details,ar:cents(ar),ap:cents(ap),overAR:cents(overAR),overAP:cents(overAP),afterAR:cents(afterAR),afterAP:cents(afterAP),nominalCover:cents(a.opening+ar),netKnown:cents(netKnown),closing:cents(balance),min:cents(min),interest:cents(charge),firstPositive,unknown,opOut:cents(points.reduce((s,p)=>s+p.operationOut,0)),opIn:cents(points.reduce((s,p)=>s+p.operationIn,0))}
}
