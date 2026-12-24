/** Pure, deterministic executive metrics. Sources are authorized ERP rows; no estimated actuals. */
export type ExecRow=Record<string,unknown>
export type DateRange={from:string;to:string}
const DAY=86400000
export const number=(v:unknown):number=>{const x=Number(v??0);return Number.isFinite(x)?x:0}
export const moneySum=(rows:ExecRow[],field:string)=>rows.reduce((s,r)=>s+Math.round(number(r[field])*100),0)/100
export const intSum=(rows:ExecRow[],field:string)=>rows.reduce((s,r)=>s+number(r[field]),0)
export const iso=(v:unknown)=>typeof v==='string'?v.slice(0,10):''
export const shiftDay=(day:string,amount:number)=>new Date(new Date(day+'T00:00:00Z').getTime()+amount*DAY).toISOString().slice(0,10)
export const daysBetween=(a:string,b:string)=>Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/DAY)
export function validRange(r:DateRange,today:string){return /^\d{4}-\d{2}-\d{2}$/.test(r.from)&&/^\d{4}-\d{2}-\d{2}$/.test(r.to)&&Number.isFinite(daysBetween(r.from,r.to))&&r.from<=r.to&&r.to<=today&&daysBetween(r.from,r.to)<=365}
export const previousRange=(r:DateRange):DateRange=>({from:shiftDay(r.from,-(daysBetween(r.from,r.to)+1)),to:shiftDay(r.from,-1)})
export const within=(v:unknown,r:DateRange)=>!!iso(v)&&iso(v)>=r.from&&iso(v)<=r.to
export const percentChange=(now:number,previous:number)=>previous===0?null:(now-previous)/Math.abs(previous)
export const isOpen=(r:ExecRow)=>['planejada','em_execucao','suspensa'].includes(String(r.status))
export function deliveryRisk(r:ExecRow,today:string):'late'|'risk'|'ontrack'|'unknown'|'closed'{if(!isOpen(r))return 'closed';const due=iso(r.due_on),forecast=iso(r.forecast_on);if(due&&due<today)return 'late';if(due&&forecast&&forecast>due)return 'risk';return due&&forecast?'ontrack':'unknown'}
export function latestProposals(rows:ExecRow[]){const latest=new Map<string,ExecRow>();for(const row of rows){const key=String(row.code??row.id);const old=latest.get(key);if(!old||number(row.revision)>number(old.revision))latest.set(key,row)}return [...latest.values()]}
export function financialMetrics(titles:ExecRow[],settlements:ExecRow[],r:DateRange){
 const active=titles.filter(x=>x.status!=='cancelado');const titleMap=new Map(active.map(t=>[String(t.id),t]));const movements=settlements.filter(s=>within(s.paid_on,r)).map(s=>({...s,kind:titleMap.get(String(s.title_id))?.kind} as ExecRow))
 const income=movements.filter(s=>s.kind==='receita'),out=movements.filter(s=>s.kind==='despesa'),unclassified=movements.filter(s=>!['receita','despesa'].includes(String(s.kind)))
 const fiscal=active.filter(t=>t.kind==='receita'&&String(t.fiscal_reference??'').trim()&&within(t.issued_on,r));const competence=active.filter(t=>within(t.competence_on,r));const received=moneySum(income,'amount'),paid=moneySum(out,'amount')
 return {billed:moneySum(fiscal,'amount'),received,paid,net:Math.round((received-paid)*100)/100,competenceIncome:moneySum(competence.filter(t=>t.kind==='receita'),'amount'),competenceExpense:moneySum(competence.filter(t=>t.kind==='despesa'),'amount'),movements,unclassified:unclassified.length}
}
export function openBalances(titles:ExecRow[],today:string){const open=titles.filter(t=>t.status!=='cancelado'&&number(t.open_amount)>0),recv=open.filter(t=>t.kind==='receita'),pay=open.filter(t=>t.kind==='despesa');const late=(r:ExecRow)=>!!iso(r.due_on)&&iso(r.due_on)<today;return {receivable:moneySum(recv,'open_amount'),payable:moneySum(pay,'open_amount'),overdueReceivable:moneySum(recv.filter(late),'open_amount'),overduePayable:moneySum(pay.filter(late),'open_amount'),overdueReceivableCount:recv.filter(late).length,overduePayableCount:pay.filter(late).length,receivables:recv.length,payables:pay.length}}
export function seriesForRange(r:DateRange,rows:ExecRow[],dateField:string,valueField:string){
 const span=daysBetween(r.from,r.to)+1;const monthly=span>62;const interval=span<=14?1:7;const groups=new Map<string,{key:string;label:string;in:number;out:number}>();
 const keyFor=(day:string)=>monthly?day.slice(0,7)+'-01':shiftDay(r.from,Math.floor(daysBetween(r.from,day)/interval)*interval)
 for(let d=r.from;d<=r.to;d=shiftDay(d,1)){const key=keyFor(d);if(!groups.has(key))groups.set(key,{key,label:monthly?key.slice(5,7)+'/'+key.slice(2,4):key.slice(8,10)+'/'+key.slice(5,7),in:0,out:0})}
 for(const row of rows){if(!within(row[dateField],r))continue;const g=groups.get(keyFor(iso(row[dateField])));if(!g)continue;const cents=Math.round(number(row[valueField])*100);if(row.kind==='receita')g.in+=cents;if(row.kind==='despesa')g.out+=cents}
 return Array.from(groups.values()).map(g=>({...g,in:g.in/100,out:g.out/100}))
}
export function futureProjection(titles:ExecRow[],today:string,months=6){const groups=Array.from({length:months},(_,i)=>{const d=new Date(today.slice(0,7)+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+i);const key=d.toISOString().slice(0,7);return {key,label:key.slice(5)+'/'+key.slice(2,4),in:0,out:0}});const map=new Map(groups.map(g=>[g.key,g]));for(const t of titles){const due=iso(t.due_on);if(t.status==='cancelado'||!due||due<today||number(t.open_amount)<=0)continue;const g=map.get(due.slice(0,7));if(!g)continue;const cents=Math.round(number(t.open_amount)*100);if(t.kind==='receita')g.in+=cents;else if(t.kind==='despesa')g.out+=cents}return groups.map(g=>({...g,in:g.in/100,out:g.out/100}))}
export function portfolioMetrics(orders:ExecRow[]){
 const rows=orders.filter(r=>r.status!=='cancelada'),open=rows.filter(isOpen),closed=rows.filter(r=>r.status==='concluida'),estimated=rows.filter(r=>r.estimated_margin!=null&&number(r.contract_price)>0),realized=closed.filter(r=>r.realized_margin!=null&&number(r.billed)>0)
 const average=(a:ExecRow[],m:string,w:string)=>{const total=moneySum(a,w);return total>0?a.reduce((s,r)=>s+number(r[m])*number(r[w]),0)/total:null}
 return {count:rows.length,openCount:open.length,contract:moneySum(rows,'contract_price'),activeContract:moneySum(open,'contract_price'),backlog:open.reduce((s,r)=>s+Math.max(0,Math.round((number(r.contract_price)-number(r.billed))*100)),0)/100,budget:moneySum(rows,'budget_cost'),actual:moneySum(rows,'actual_cost'),billed:moneySum(rows,'billed'),received:moneySum(rows,'received'),plannedMargin:average(estimated,'estimated_margin','contract_price'),realizedMargin:average(realized,'realized_margin','billed'),realizedCount:realized.length,estimatedCount:estimated.length,overBudget:open.filter(r=>number(r.actual_cost)>number(r.budget_cost)).length}
}
