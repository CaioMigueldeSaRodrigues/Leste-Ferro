'use client'
import {useCallback,useEffect,useState,type FormEvent,type ReactNode} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {AlertTriangle,Banknote,CalendarClock,Clock3,Landmark,PiggyBank,RefreshCw,Scale,TrendingDown,TrendingUp,Wallet} from 'lucide-react'
import {capitalCostSchema,capitalSettingsSchema,growthGain,parsePercent,todayManaus,type CapitalCost} from '@/lib/capital-cost'
import {can} from '@/lib/modules'

const brl=(v:number|null)=>v===null?'—':v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const pct=(v:number|null,dec=2)=>v===null?'—':(v*100).toLocaleString('pt-BR',{minimumFractionDigits:dec,maximumFractionDigits:dec})+'%'
const days=(v:number|null)=>v===null?'—':v.toLocaleString('pt-BR',{maximumFractionDigits:1})+' dias'
const date=(v:string)=>v.slice(0,10).split('-').reverse().join('/')
const err=(e:unknown)=>e&&typeof e==='object'&&'message'in e?String(e.message):String(e)
const pctInput=(v:number|null)=>v===null?'':(v*100).toLocaleString('pt-BR',{maximumFractionDigits:4})
type Icon=typeof Wallet

function Metric({label,value,sub,icon:I,warn=false}:{label:string,value:string,sub?:string,icon:Icon,warn?:boolean}){
 return <div className={'bi-metric '+(warn?'bi-warn':'')}><div><span>{label}</span><I size={18}/></div><strong>{value}</strong>{sub&&<small>{sub}</small>}</div>
}
function Section({title,note,children}:{title:string,note?:string,children:ReactNode}){
 return <><div className="bi-section-title"><h2>{title}</h2>{note&&<span>{note}</span>}</div>{children}</>
}

export function CapitalCostPage({db,tenant,role}:{db:SupabaseClient,tenant:string,role:string}){
 const [asOf,setAsOf]=useState(todayManaus())
 const [data,setData]=useState<CapitalCost|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true)
 const [manual,setManual]=useState(''),[loan,setLoan]=useState(''),[windowMonths,setWindowMonths]=useState('6'),[saving,setSaving]=useState(false),[saved,setSaved]=useState('')
 const [simAmount,setSimAmount]=useState('10000'),[simDays,setSimDays]=useState('30')
 const writable=can(role,'finance',true)

 const load=useCallback(async(day:string)=>{
  setLoading(true);setError('')
  try{
   const {data,error}=await db.rpc('get_capital_cost',{p_tenant:tenant,p_as_of:day})
   if(error)throw error
   setData(capitalCostSchema.parse(data))
  }catch(e){setError(err(e));setData(null)}finally{setLoading(false)}
 },[db,tenant])

 useEffect(()=>{void load(todayManaus())},[load])
 useEffect(()=>{let alive=true;void (async()=>{
  const {data}=await db.from('capital_settings').select('manual_monthly_rate,loan_monthly_rate,window_months').eq('tenant_id',tenant).maybeSingle()
  if(!alive||!data)return
  const s=capitalSettingsSchema.parse(data);setManual(pctInput(s.manual_monthly_rate));setLoan(pctInput(s.loan_monthly_rate));setWindowMonths(String(s.window_months))
 })();return()=>{alive=false}},[db,tenant])

 async function save(e:FormEvent){
  e.preventDefault();setSaving(true);setSaved('');setError('')
  try{
   const payload={tenant_id:tenant,manual_monthly_rate:parsePercent(manual),loan_monthly_rate:parsePercent(loan),window_months:Number(windowMonths)}
   const {error}=await db.from('capital_settings').upsert(payload,{onConflict:'tenant_id'})
   if(error)throw error
   setSaved('Parâmetros salvos.');await load(asOf)
  }catch(e){setError(err(e))}finally{setSaving(false)}
 }

 const g=data?.growth.effective_rate??0
 const simGain=growthGain(Number(simAmount.replace(/\./g,'').replace(',','.'))||0,g,Number(simDays)||0)
 const m=data?.mismatch

 return <div className="production-bi">
  <div className="page-heading"><div><div className="breadcrumb">FINANCEIRO</div><h1>Custo de capital</h1><p>Quanto vale o dinheiro no caixa pela taxa de crescimento da própria empresa, não pela Selic.</p></div></div>
  <form className="data-card bi-filters" onSubmit={e=>{e.preventDefault();void load(asOf)}}>
   <label>Data de referência<input type="date" value={asOf} onChange={e=>setAsOf(e.target.value)} required/></label>
   <button className="primary" disabled={loading}><RefreshCw size={16} className={loading?'bi-spin':''}/> Calcular</button>
  </form>
  {error&&<p className="error">{error}</p>}
  {data&&<>
   <div className={'notice '+(m?.active&&g>0?'error':'')} role="status"><span>{data.advice}</span></div>

   <Section title="Taxa de crescimento" note={data.growth.source==='manual'?'Taxa informada manualmente':data.growth.source==='automatica'?`Receita dos últimos ${data.window_months} meses x ${data.window_months} anteriores`:'Sem histórico suficiente'}>
    <div className="bi-kpis">
     <Metric label="Crescimento ao mês" value={pct(data.growth.monthly_rate)} sub={'Ao ano: '+pct(data.growth.annual_rate,1)} icon={data.growth.negative?TrendingDown:TrendingUp} warn={data.growth.negative||data.growth.monthly_rate===null}/>
     <Metric label="Receita recente" value={brl(data.growth.revenue_recent)} sub={'Desde '+date(data.window_start)} icon={Banknote}/>
     <Metric label="Receita anterior" value={brl(data.growth.revenue_previous)} sub={data.growth.automatic_rate===null?'Sem base para cálculo automático':'Taxa apurada: '+pct(data.growth.automatic_rate)} icon={Wallet}/>
    </div>
    {data.growth.negative&&<p className="bi-note">A empresa está encolhendo no período: os ganhos e perdas abaixo usam taxa zero.</p>}
   </Section>

   <Section title="Ganho na compra a prazo" note="Rendimento do dinheiro que fica no caixa até o vencimento">
    <div className="bi-kpis">
     <Metric label="Ganho nas compras do período" value={brl(data.purchase_gain.period_gain)} sub="Prazo total de cada título de despesa" icon={PiggyBank}/>
     <Metric label="Ganho a obter (em aberto)" value={brl(data.purchase_gain.open_gain)} sub="Dias que faltam até o vencimento" icon={Clock3}/>
     <Metric label="Desconto à vista que empata" value={pct(data.purchase_gain.breakeven_discount)} sub={'No prazo médio de '+days(data.terms.pmp_days)+'. Desconto maior: pague à vista'} icon={Scale}/>
    </div>
    {data.purchase_gain.top_payables.length>0&&<section className="data-card bi-panel"><header className="section-head"><h3>Contas a pagar em aberto com maior ganho</h3></header><div className="table-scroll"><table><thead><tr><th>Título</th><th>Vencimento</th><th>Em aberto</th><th>Dias restantes</th><th>Ganho</th><th>Desconto que empata</th></tr></thead><tbody>
     {data.purchase_gain.top_payables.map(p=><tr key={p.id}><td><b>{p.reference}</b><div className="muted">{p.category}</div></td><td>{date(p.due_on)}</td><td>{brl(p.open_amount)}</td><td>{p.remaining_days}</td><td>{brl(p.gain)}</td><td>{pct(p.breakeven_discount)}</td></tr>)}
    </tbody></table></div></section>}
    <section className="data-card bi-panel"><header className="section-head"><h3>Simular uma compra a prazo</h3></header>
     <div className="bi-filters"><label>Valor (R$)<input inputMode="decimal" value={simAmount} onChange={e=>setSimAmount(e.target.value)}/></label><label>Prazo (dias)<input type="number" min={0} value={simDays} onChange={e=>setSimDays(e.target.value)}/></label><label>Ganho estimado<input readOnly value={brl(simGain)}/></label></div>
    </section>
   </Section>

   <Section title="Prazo de pagamento x recebimento" note="Prazo médio ponderado pelo valor dos títulos do período">
    <div className="bi-kpis">
     <Metric label="Prazo médio de pagamento" value={days(data.terms.pmp_days)} icon={CalendarClock}/>
     <Metric label="Prazo médio de recebimento" value={days(data.terms.pmr_days)} icon={CalendarClock}/>
     <Metric label="Diferença (recebe − paga)" value={days(data.terms.gap_days)} sub={m?.active?'A empresa paga antes de receber':'Fornecedores financiam a operação'} icon={AlertTriangle} warn={Boolean(m?.active)}/>
    </div>
    <div className="bi-kpis">
     <Metric label="A receber a partir de hoje" value={brl(data.balances.receivable_from_today)} sub={'Total em aberto: '+brl(data.balances.receivable_open)} icon={Banknote}/>
     <Metric label="A pagar a partir de hoje" value={brl(data.balances.payable_from_today)} sub={'Total em aberto: '+brl(data.balances.payable_open)} icon={Wallet} warn={data.balances.payable_below_receivable}/>
     <Metric label="Pagamentos diários médios" value={brl(data.terms.daily_payables)} icon={Clock3}/>
    </div>
   </Section>

   {m?.active&&<Section title="Perda de capital e limite de empréstimo" note="Capital empatado = pagamentos diários × diferença de prazo">
    <div className="bi-kpis">
     <Metric label="Capital empatado" value={brl(m.tied_capital)} sub="Dinheiro pago que espera o cliente pagar" icon={Wallet} warn/>
     <Metric label="Perda de capital por mês" value={brl(m.capital_loss_month)} sub={'Em 12 meses: '+brl(m.capital_loss_year)} icon={TrendingDown} warn/>
     <Metric label="Prazo máximo do empréstimo" value={days(m.max_loan_days)} sub="Até os recebimentos cobrirem o capital" icon={CalendarClock}/>
    </div>
    <div className="bi-kpis">
     <Metric label="Juros máximos ao mês" value={pct(m.max_loan_monthly_rate)} sub="Acima disso o empréstimo custa mais que o crescimento" icon={Landmark}/>
     <Metric label="Juros máximos no prazo" value={brl(m.max_interest)} sub="Valor total que ainda empata com o crescimento" icon={Scale}/>
     <Metric label="Empréstimo informado" value={m.loan_monthly_rate===null?'Não informado':pct(m.loan_monthly_rate)+' ao mês'} sub={m.loan_interest===null?'Informe a taxa nos parâmetros para comparar':'Juros: '+brl(m.loan_interest)+' · Saldo: '+brl(m.loan_advantage)} icon={Landmark} warn={m.loan_advantage!==null&&m.loan_advantage<0}/>
    </div>
   </Section>}
  </>}

  <section className="data-card bi-panel"><header className="section-head"><h3>Parâmetros</h3></header>
   <form className="bi-filters" onSubmit={save}>
    <label>Crescimento manual (% ao mês)<input inputMode="decimal" placeholder="Automático" value={manual} onChange={e=>setManual(e.target.value)} disabled={!writable}/></label>
    <label>Juros do empréstimo (% ao mês)<input inputMode="decimal" placeholder="Opcional" value={loan} onChange={e=>setLoan(e.target.value)} disabled={!writable}/></label>
    <label>Janela de apuração<select value={windowMonths} onChange={e=>setWindowMonths(e.target.value)} disabled={!writable}>{[3,6,9,12].map(n=><option key={n} value={n}>{n} meses</option>)}</select></label>
    {writable&&<button className="primary" disabled={saving}>{saving?'Salvando…':'Salvar'}</button>}
   </form>
   {saved&&<p className="bi-note">{saved}</p>}
   <p className="bi-note">Deixe o crescimento manual vazio para usar a taxa apurada pelo faturamento. Com menos de {2*Number(windowMonths)} meses de histórico, informe a taxa manualmente.</p>
  </section>
 </div>
}
