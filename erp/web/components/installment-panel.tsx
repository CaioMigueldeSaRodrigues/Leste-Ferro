'use client'
import {useState} from 'react'
import {ArrowDownLeft,ArrowUpRight,Landmark} from 'lucide-react'
import {installmentPurchase,installmentSale,loanVerdict,parseDecimal} from '@/lib/capital-model'

const brl=(v:number|null|undefined)=>v==null?'—':v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const pct=(v:number|null|undefined)=>v==null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%'
const num=(t:string)=>parseDecimal(t)??NaN
const rate=(t:string)=>t.trim()?num(t)/100:0
function Field({label,value,onChange,placeholder}:{label:string;value:string;onChange:(v:string)=>void;placeholder?:string}){return <label className="cap-field">{label}<input inputMode="decimal" value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>}
function Metric({label,value,sub,tone=''}:{label:string;value:string;sub?:string;tone?:string}){return <div className={'cap-metric '+tone}><span>{label}</span><strong>{value}</strong>{sub&&<small>{sub}</small>}</div>}

/** Parcelamento pelo giro líquido: r = quanto R$ 1 rende por mês na operação. */
export function InstallmentPanel({monthly,minimumMargin}:{monthly:number|null;minimumMargin:number|null}){
 const [sale,setSale]=useState({price:'',cost:'',interest:'',first:'1'})
 const [buy,setBuy]=useState({cash:'',installment:'',n:'3',first:'1'})
 const [loan,setLoan]=useState('')
 if(monthly===null)return <section className="ex-panel"><header className="ex-panel-head"><div><h2>Parcelamento pelo giro líquido</h2><p>Sem lucro líquido positivo nos meses completos nem taxa da diretoria: informe a taxa na política para simular.</p></div></header></section>
 const r=monthly
 const s=sale.price&&sale.cost?installmentSale({price:num(sale.price),cost:num(sale.cost),interestMonthly:rate(sale.interest),firstMonth:Number(sale.first),minMargin:minimumMargin??0,maxN:12},r):null
 const b=buy.cash&&buy.installment?installmentPurchase({cashPrice:num(buy.cash),installment:num(buy.installment),n:Number(buy.n),firstMonth:Number(buy.first)},r):null
 const l=loan.trim()?loanVerdict(rate(loan),r):null
 return <section className="ex-panel">
  <header className="ex-panel-head"><div><h2>Parcelamento pelo giro líquido</h2><p>Cada R$ 1 na operação rende {pct(r)} ao mês. Dinheiro parado perde esse rendimento; dinheiro que fica no caixa ganha.</p></div></header>
  <div className="cap-sim-grid">
   <div><h3><ArrowDownLeft size={17}/> Venda parcelada (orçamento)</h3>
    <div className="cap-fields two">
     <Field label="Preço de venda (R$)" value={sale.price} onChange={v=>setSale(x=>({...x,price:v}))}/>
     <Field label="Custo total: produção + operacional (R$)" value={sale.cost} onChange={v=>setSale(x=>({...x,cost:v}))}/>
     <Field label="Juros cobrados do cliente (% a.m.)" value={sale.interest} onChange={v=>setSale(x=>({...x,interest:v}))} placeholder="Sem juros"/>
     <label className="cap-field">1ª parcela<select value={sale.first} onChange={e=>setSale(x=>({...x,first:e.target.value}))}><option value="0">No ato (entrada)</option><option value="1">Em 30 dias</option><option value="2">Em 60 dias</option></select></label>
    </div>
    {s&&'error'in s&&<p className="cap-note">{s.error}</p>}
    {s&&!('error'in s)&&<>
     <div className={'cap-verdict '+(s.maxProfitable>0?'good':'bad')}>{s.maxProfitable>0?`Lucrativo parcelar em até ${s.maxProfitable}x${minimumMargin?` mantendo a margem mínima de ${pct(minimumMargin)}`:''}.`:'Nem à vista em 1x a venda cobre o custo com a margem mínima.'}</div>
     <div className="ex-table-wrap"><table><thead><tr><th>Vezes</th><th>Parcela</th><th>Valor hoje</th><th>Perda pelo tempo</th><th>Lucro hoje</th><th>Margem</th></tr></thead><tbody>
      {s.rows.map(x=><tr key={x.n} style={x.profitable?undefined:{color:'#a64737'}}><td>{x.n}x</td><td>{brl(x.installment)}</td><td>{brl(x.presentValue)}</td><td>{brl(x.timeLoss)}</td><td>{brl(x.profit)}</td><td>{pct(x.margin)}</td></tr>)}
     </tbody></table></div>
    </>}
   </div>
   <div><h3><ArrowUpRight size={17}/> Compra parcelada</h3>
    <div className="cap-fields two">
     <Field label="Preço à vista (R$)" value={buy.cash} onChange={v=>setBuy(x=>({...x,cash:v}))}/>
     <Field label="Valor da parcela (R$)" value={buy.installment} onChange={v=>setBuy(x=>({...x,installment:v}))}/>
     <Field label="Número de parcelas" value={buy.n} onChange={v=>setBuy(x=>({...x,n:v.replace(/\D/g,'')}))}/>
     <label className="cap-field">1ª parcela<select value={buy.first} onChange={e=>setBuy(x=>({...x,first:e.target.value}))}><option value="0">No ato</option><option value="1">Em 30 dias</option><option value="2">Em 60 dias</option></select></label>
    </div>
    {b&&'error'in b&&<p className="cap-note">{b.error}</p>}
    {b&&!('error'in b)&&<>
     <div className={'cap-verdict '+(b.worthIt?'good':'bad')}>{b.worthIt?`Parcelar compensa: economia de ${brl(b.advantage)} em valor de hoje.`:`Pagar à vista compensa: o parcelamento custa ${brl(-b.advantage)} a mais em valor de hoje.`}</div>
     <div className="cap-metrics two">
      <Metric label="Total parcelado / valor hoje" value={brl(b.total)} sub={'Valor hoje: '+brl(b.presentValue)}/>
      <Metric label="Juros embutidos do fornecedor" value={pct(b.impliedRate)+' a.m.'} sub={b.impliedRate<=r?'Abaixo do giro: o caixa rende mais':'Acima do giro'} tone={b.impliedRate<=r?'highlight':'negative'}/>
      <Metric label="Se paga em" value={b.paybackMonth==null?'—':b.paybackMonth+(b.paybackMonth===1?' mês':' meses')} sub={b.paybackInstallment!=null?`Na ${b.paybackInstallment}ª parcela, rendendo como o giro, o bem já gerou o total pago`:'Depois da última parcela'} tone={b.paybackInstallment!=null?'highlight':''}/>
     </div>
    </>}
   </div>
  </div>
  <div className="cap-sim-grid" style={{marginTop:16}}>
   <div><h3><Landmark size={17}/> Empréstimo</h3>
    <div className="cap-metrics two">
     <Metric label="Juros máximos aceitáveis" value={pct(r)+' a.m.'} sub="Acima disso o empréstimo custa mais do que o dinheiro rende no giro" tone="highlight"/>
     <Field label="Juros da proposta (% a.m., CET)" value={loan} onChange={setLoan}/>
    </div>
    {l&&<div className={'cap-verdict '+(l.acceptable?'good':'bad')}>{l.acceptable?`Aceitável: sobra ${pct(l.spread)} ao mês entre o giro e os juros.`:`Não compensa: juros ${pct(-l.spread)} ao mês acima do giro.`}</div>}
   </div>
   <div><p className="cap-note">Premissas: giro mensal (o custo do mês gira dentro do mês); taxa = lucro líquido médio ÷ custo operacional médio dos meses completos, ou a taxa da diretoria. Valor hoje = parcelas descontadas pela taxa do giro. “Se paga em” supõe que o bem comprado rende como o giro da empresa. Não inclui impostos, IOF nem tarifas.</p></div>
  </div>
 </section>
}
