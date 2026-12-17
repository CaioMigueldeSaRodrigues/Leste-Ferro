import {NextResponse} from 'next/server'
import {askSchema,authorize,draft,embeddings,hasEmbeddings} from '@/lib/knowledge'
import {can} from '@/lib/modules'
export const runtime='nodejs'
type Source={document_id?:string;chunk_id?:string;id?:string;title:string;source_ref?:string|null;body?:string;score?:number}
export async function POST(req:Request){
 try{
  if(Number(req.headers.get('content-length')??0)>10000)return NextResponse.json({error:'Consulta muito grande'},{status:413})
  const p=askSchema.parse(await req.json());const {db,role,user}=await authorize(req,p.tenant)
  const reservation=await db.rpc('reserve_ai_call',{p_tenant:p.tenant,p_kind:'ask'})
  if(reservation.error)return NextResponse.json({error:reservation.error.message},{status:429})
  let answer:string,sources:Source[]=[],model='consulta autorizada',input:number|undefined,output:number|undefined
  if(p.mode==='metrics'){
   if(!can(role,'finance'))return NextResponse.json({error:'Indicador financeiro não autorizado'},{status:403})
   const r=await db.from('order_metrics').select('*').eq('tenant_id',p.tenant).eq('code',p.query).maybeSingle()
   if(r.error)throw Error(r.error.message)
   if(!r.data)answer='Não encontrei uma OS autorizada com esse código.'
   else{const v=r.data;const money=(x:unknown)=>Number(x).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});const pct=(x:unknown)=>x==null?'Ainda não apurada':(Number(x)*100).toFixed(2).replace('.',',')+'%';answer=[`OS ${v.code} — ${v.title} [1]`,`Contrato: ${money(v.contract_price)}`,`Custo orçado: ${money(v.budget_cost)} | apropriado: ${money(v.actual_cost)}`,`Faturado: ${money(v.billed)} | recebido: ${money(v.received)}`,`Margem orçada: ${pct(v.estimated_margin)} | margem realizada: ${pct(v.realized_margin)}`,`Apontamentos pendentes: ${v.pending_logs}`].join('\n');sources=[{id:v.id,title:'OS '+v.code,source_ref:'order_metrics / '+v.id}]}
  }else{
   const vector=hasEmbeddings?(await embeddings([p.query]))[0]:null
   const result=await db.rpc('search_knowledge',{p_tenant:p.tenant,p_query:p.query,p_embedding:vector?JSON.stringify(vector):null,p_limit:6})
   if(result.error)throw Error(result.error.message)
   sources=(result.data??[]) as Source[]
   if(!sources.length)answer='Não encontrei trechos autorizados que sustentem uma resposta. Consulte o documento original ou refine a pesquisa.'
   else{
    const snippets=sources.map((s,i)=>`[${i+1}] ${s.title}: ${s.body}`).join('\n\n')
    const generated=await draft(p.query,sources.map(s=>({title:s.title,body:s.body??'',source_ref:s.source_ref})))
    if(generated&&/\[\d+\]/.test(generated.text)&&[...generated.text.matchAll(/\[(\d+)\]/g)].every(m=>Number(m[1])>=1&&Number(m[1])<=sources.length)&&!/\d/.test(generated.text.replace(/\[\d+\]/g,''))){answer='Rascunho de IA — confira as fontes antes de usar.\n'+generated.text;model=generated.model;input=generated.input;output=generated.output}
    else answer='Trechos encontrados (sem síntese não verificada):\n'+snippets
   }
  }
  const log=await db.from('ai_runs').insert({tenant_id:p.tenant,question:p.query,answer,sources:sources.map(({body,...s})=>s),model,input_tokens:input??null,output_tokens:output??null})
  if(log.error)throw Error('Falha no registro de auditoria da consulta')
  return NextResponse.json({answer,sources,model})
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Falha na consulta'},{status:400})}
}
