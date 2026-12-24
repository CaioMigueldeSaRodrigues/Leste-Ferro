import {NextResponse} from 'next/server'
import {createHash} from 'node:crypto'
import {z} from 'zod'
import {authorize,uuid} from '@/lib/knowledge'
import {financialExtractSchema} from '@/lib/financial-extract-schema'
export const runtime='nodejs'
const input=z.object({tenant:uuid,snapshot:financialExtractSchema}).strict()
const permitted=(role:string)=>['admin','diretor'].includes(role)
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}})
export async function GET(req:Request){try{
 const tenant=uuid.parse(new URL(req.url).searchParams.get('tenant'));const {db,role}=await authorize(req,tenant)
 if(!permitted(role))return response({error:'Acesso restrito à diretoria'},403)
 const {data,error}=await db.from('financial_extract_snapshots').select('id,dataset,created_at').eq('tenant_id',tenant).is('deleted_at',null).order('created_at',{ascending:false}).limit(1).maybeSingle()
 if(error)throw Error('Não foi possível carregar o extrato autorizado.')
 return response({id:data?.id??null,snapshot:data?financialExtractSchema.parse(data.dataset):null})
 }catch{return response({error:'Não foi possível carregar o extrato. Verifique autenticação e migrações.'},400)}}
export async function POST(req:Request){try{
 // Validate max body locally; deployment proxy must additionally enforce a request-size cap.
 if(Number(req.headers.get('content-length')??0)>16000000)return response({error:'Arquivo normalizado muito grande'},413)
 const raw=await req.text();if(Buffer.byteLength(raw)>16000000)return response({error:'Arquivo normalizado muito grande'},413)
 const p=input.parse(JSON.parse(raw)),{db,role,user}=await authorize(req,p.tenant)
 if(!permitted(role))return response({error:'Acesso restrito à diretoria'},403)
 const sha256=createHash('sha256').update(JSON.stringify(p.snapshot.rows)).digest('hex')
 const existing=await db.from('financial_extract_snapshots').select('id').eq('tenant_id',p.tenant).eq('sha256',sha256).is('deleted_at',null).maybeSingle()
 if(existing.error)throw Error('Falha de consulta')
 if(existing.data)return response({id:existing.data.id,duplicate:true})
 const {data,error}=await db.from('financial_extract_snapshots').insert({tenant_id:p.tenant,created_by:user.id,source_name:p.snapshot.filename,sha256,row_count:p.snapshot.rows.length,dataset:p.snapshot}).select('id').single()
 if(error)throw Error('Falha ao gravar')
 return response({id:data.id,duplicate:false},201)
 }catch{return response({error:'Não foi possível salvar o extrato. Verifique autenticação, tamanho, layout e migrações.'},400)}}
