import {NextResponse} from 'next/server'
import {authorize,chunkText,embeddings,hasEmbeddings,indexSchema} from '@/lib/knowledge'
export const runtime='nodejs'
export async function POST(req:Request){
 try{
  if(Number(req.headers.get('content-length')??0)>500000)return NextResponse.json({error:'Documento muito grande'},{status:413})
  const p=indexSchema.parse(await req.json())
  const {db,role}=await authorize(req,p.tenant)
  const d=await db.from('documents').select('id,scope').eq('tenant_id',p.tenant).eq('id',p.document).maybeSingle()
  if(d.error||!d.data) return NextResponse.json({error:'Documento não autorizado'},{status:403})
  // Before any external transfer, verify actual write permission under RLS.
  // Role-scope check is independent of the UI; the indexing RPC repeats it.
  const {can}=await import('@/lib/modules')
  if(!can(role,d.data.scope,true))return NextResponse.json({error:'Indexação não autorizada'},{status:403})
  const reservation=await db.rpc('reserve_ai_call',{p_tenant:p.tenant,p_kind:'index'})
  if(reservation.error)return NextResponse.json({error:reservation.error.message},{status:429})
  const chunks=chunkText(p.text)
  const vec=await embeddings(chunks)
  const r=await db.rpc('index_document',{p_tenant:p.tenant,p_document:p.document,p_chunks:chunks.map((body,i)=>({body,embedding:vec[i]}))})
  if(r.error)throw Error(r.error.message)
  return NextResponse.json({chunks:r.data,mode:hasEmbeddings?'híbrida':'texto'})
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Falha de indexação'},{status:400})}
}
