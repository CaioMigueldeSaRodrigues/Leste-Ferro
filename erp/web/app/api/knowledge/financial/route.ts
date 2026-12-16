import {NextResponse} from 'next/server'
import {z} from 'zod'
import {authorize,uuid} from '@/lib/knowledge'
import {financialExtractSchema} from '@/lib/financial-extract-schema'
import {respondToExtract} from '@/lib/financial-extract'
export const runtime='nodejs'
const input=z.object({tenant:uuid,snapshotId:uuid,query:z.string().trim().min(1).max(500)}).strict()
export async function POST(req:Request){try{
 if(Number(req.headers.get('content-length')??0)>10000)return NextResponse.json({error:'Consulta muito grande'},{status:413})
 const raw=await req.text();if(raw.length>10000)return NextResponse.json({error:'Consulta muito grande'},{status:413})
 const p=input.parse(JSON.parse(raw)),{db,role}=await authorize(req,p.tenant)
 if(!['admin','diretor'].includes(role))return NextResponse.json({error:'Acesso restrito à diretoria'},{status:403})
 const reserved=await db.rpc('reserve_ai_call',{p_tenant:p.tenant,p_kind:'ask'})
 if(reserved.error)return NextResponse.json({error:'Limite de consultas atingido'},{status:429})
 const r=await db.from('financial_extract_snapshots').select('dataset').eq('tenant_id',p.tenant).eq('id',p.snapshotId).is('deleted_at',null).single()
 if(r.error||!r.data)return NextResponse.json({error:'Extrato não localizado ou não autorizado'},{status:404})
 // Exact numerical computations and grounded responses. No transfer of financial records to an external LLM.
 const snapshot=financialExtractSchema.parse(r.data.dataset),result=respondToExtract(snapshot,p.query)
 const sources=result.evidence.map(e=>({id:p.snapshotId,title:e.text,source_ref:snapshot.filename,lines:e.lines.slice(0,200),count:e.lines.length}))
 const log=await db.from('ai_runs').insert({tenant_id:p.tenant,question:p.query,answer:result.answer,sources,model:'ferraz-financial-retrieval-v1'})
 if(log.error)throw Error('Falha de auditoria')
 return NextResponse.json(result,{headers:{'Cache-Control':'no-store'}})
 }catch{return NextResponse.json({error:'Consulta não concluída. Verifique o acesso e a base importada.'},{status:400})}}
