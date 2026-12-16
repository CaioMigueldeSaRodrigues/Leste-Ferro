'use client'
import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {asNumber,invoiceImpact,proposalImpact,purchaseOrderImpact,titleImpact,type CapitalImpact} from '@/lib/capital-integrated'
import type {ExecRow} from '@/lib/executive-metrics'
import {todayManaus} from '@/lib/capital-cost'
import {can} from '@/lib/modules'
const keys=new Set(['proposals','proposal_totals','purchase_items','purchase_invoices','financial_titles','finance_balances'])
export const hasCapitalColumn=(key:string,role:string)=>keys.has(key)&&(can(role,'finance')||can(role,'budget')||can(role,'stock'))
const currency=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
const percent=(v:number)=>v.toLocaleString('pt-BR',{style:'percent',minimumFractionDigits:2,maximumFractionDigits:2})
type Result={impact:CapitalImpact|null;note:string}
export function useContextualCapital(db:SupabaseClient,tenant:string,role:string,key:string,rows:ExecRow[]){
 const [state,setState]=useState<{rate:number|null;items:Record<string,Result>;error?:string}>({rate:null,items:{}})
 const enabled=hasCapitalColumn(key,role)
 useEffect(()=>{let active=true;if(!enabled){setState({rate:null,items:{}});return}
 async function load(){try{
  const rateResult=await db.rpc('get_capital_reference',{p_tenant:tenant});if(rateResult.error)throw rateResult.error
  const rate=asNumber(rateResult.data),ids=rows.map(r=>String(r.id)).filter(x=>x&&x!=='undefined'),items:Record<string,Result>={}
  if(!ids.length){if(active)setState({rate,items});return}
  let linked:ExecRow[]=[]
  if(key==='proposals'||key==='proposal_totals'||key==='financial_titles'){
   const table=key==='proposals'?'proposal_totals':key==='proposal_totals'?'proposals':'finance_balances'
   let req=db.from(table).select('*').eq('tenant_id',tenant).in('id',ids)
   if(table==='proposals')req=req.is('deleted_at',null)
   const out=await req;if(out.error)throw out.error;linked=(out.data??[]) as ExecRow[]
  }else if(key==='purchase_invoices'){const out=await db.rpc('get_capital_invoice_terms',{p_tenant:tenant,p_ids:ids});if(out.error)throw out.error;linked=(out.data??[]) as ExecRow[]}
  const byId=new Map(linked.map(x=>[String(x.id),x]))
  for(const r of rows){const id=String(r.id),other=byId.get(id);let impact:CapitalImpact|null=null,note='Sem prazo financeiro estruturado'
   if(key==='proposals'||key==='proposal_totals'){impact=other?proposalImpact(key==='proposals'?r:other,key==='proposals'?other:r,rate):null;note=impact?'Sobre recebimento líquido':'Informe entrada, base e dias; confira o preço calculado'}
   else if(key==='purchase_items'){impact=purchaseOrderImpact(r,rate);note=impact?'Prazo de pagamento, não entrega':'Informe prazo financeiro; cotação à vista opcional'}
   else if(key==='purchase_invoices'){impact=invoiceImpact(r,linked.filter(x=>String(x.invoice_id)===id),rate);note=impact?'Parcelas contratadas desde a emissão':'Parcelas ausentes ou não conciliadas com a NF'}
   else {const result=titleImpact(key==='financial_titles'?(other??{}):r,todayManaus(),rate);impact=result.impact;note=result.note}
   items[id]={impact,note:rate===null?'Taxa de capital não configurada':note}
  }
  if(active)setState({rate,items})
 }catch(e){if(active)setState({rate:null,items:{},error:e&&typeof e==='object'&&'message'in e?String(e.message):String(e)})}}
 void load();const t=setInterval(()=>void load(),30000);return()=>{active=false;clearInterval(t)}
 },[db,tenant,key,role,rows,enabled])
 return {enabled,...state}
}
export function CapitalCell({item}:{item?:Result}){
 if(!item?.impact)return <div className="capital-cell empty-cap"><b>—</b><small>{item?.note??'Aguardando fonte'}</small></div>
 const r=item.impact,sign=r.amount>0?'+':'',tone=r.amount<0?'loss':r.amount>0?'gain':'neutral'
 return <div className={'capital-cell '+tone} title={r.detail??r.label}><b>{sign}{percent(r.pct)} <span>{sign}{currency(r.amount)}</span></b><small>{r.label} · {Math.round(r.days)} d</small><small>VP {currency(r.pv)}{r.margin!=null?' · Margem econ. '+percent(r.margin):''}</small>{r.minPrice!=null&&<small>Preço mín. {currency(r.minPrice)}</small>}</div>
}
export function CapitalTableContext({rate,error,keyName}:{rate:number|null;error?:string;keyName:string}){
 return <div className="capital-table-note"><b>Custo de capital no contexto</b><span>{rate===null?'Taxa efetiva anual não configurada':percent(rate)+' a.a. · valor presente'} — {keyName==='purchase_invoices'?'prazo contratual da NF, não ganho realizado':keyName==='proposals'||keyName==='proposal_totals'?'perda sobre recebimento líquido e margem econômica; custo no início':keyName==='purchase_items'?'prazo financeiro; com cotação à vista, compara a vantagem real':'perda/benefício temporal do saldo futuro; vencidos separados'}. {error?'Fonte indisponível: '+error:''}</span></div>
}
