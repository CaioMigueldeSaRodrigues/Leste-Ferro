import type {SupabaseClient} from '@supabase/supabase-js'
import {byKey,readable,can} from './modules'
import {productionBISchema,type ProductionBI,BI_REALTIME_TABLES} from './production-bi'
import {previousRange,type DateRange,type ExecRow} from './executive-metrics'
export type Source={rows:ExecRow[];state:'ready'|'restricted'|'error'|'limit';count:number;message?:string}
export type ExecutiveData={sources:Record<string,Source>;bi:ProductionBI|null;biError?:string;asOf:string}
export const EXECUTIVE_LIMIT=5000
export const EXECUTIVE_SOURCE_FIELDS:Record<string,string>={finance_balances:'id,kind,category,amount,open_amount,liquidated,competence_on,due_on,issued_on,fiscal_reference',settlements:'id,title_id,amount,paid_on',order_metrics:'id,code,title,status,contract_price,budget_cost,actual_cost,billed,received,estimated_margin,realized_margin,actual_cost_per_kg',project_delivery:'id,code,title,status,due_on,forecast_on,progress,actual_hours,machine_hours,pending_hours',work_orders:'id,code,title,status,due_on,partner_id',project_cost_detail:'id,code,labor_cost,machine_cost,material_cost,actual_cost',opportunities:'id,status,title,service_line,next_action_on',proposals:'id,code,revision,status,valid_until',proposal_totals:'id,proposed_price,estimated_cost,status',inventory_balance:'id,sku,name,unit,balance,minimum_qty',purchase_items:'id,status,due_on,reference,quantity,unit_cost,order_id',purchase_balances:'id,status,remaining_qty',safety_records:'id,reference,status,expires_on',assets:'id,code,status,next_service_on',nonconformities:'id,status,due_on',contracts:'id,status,billing,agreed_value,starts_on,ends_on'}
export const EXECUTIVE_REALTIME=Array.from(new Set([...BI_REALTIME_TABLES,'opportunities','proposals','proposal_lines','financial_titles','measurements','purchase_items','purchase_requests','purchase_invoice_lines','materials','stock_movements','safety_records','assets','nonconformities','contracts','order_changes','other_costs']))
const restricted=():Source=>({rows:[],state:'restricted',count:0})
const problem=(state:'error'|'limit',message:string,count=0):Source=>({rows:[],state,count,message})
export async function loadExecutive(db:SupabaseClient,tenant:string,role:string,period:DateRange):Promise<ExecutiveData>{
 const prev=previousRange(period);const PAGE=500
 const pairs=await Promise.all(Object.entries(EXECUTIVE_SOURCE_FIELDS).map(async ([table,fields]):Promise<[string,Source]>=>{
  const mod=byKey(table);if(!mod||!readable(role,mod))return [table,restricted()]
  try{
   const query=(from:number,to:number)=>{let q=db.from(table).select(fields,{count:'exact'}).eq('tenant_id',tenant);if(!mod.view)q=q.is('deleted_at',null);if(table==='settlements')q=q.gte('paid_on',prev.from).lte('paid_on',period.to);return q.order('id',{ascending:true}).range(from,to)}
   const first=await query(0,PAGE-1);if(first.error)throw first.error;const count=first.count;if(count==null)return [table,problem('error','Contagem da fonte indisponível')];if(count>EXECUTIVE_LIMIT)return [table,problem('limit',`Fonte com ${count} registros: consolidação acima do limite de segurança de ${EXECUTIVE_LIMIT}.`,count)]
   const rows=(first.data??[]) as unknown as ExecRow[];for(let i=PAGE;i<count;i+=PAGE){const page=await query(i,Math.min(i+PAGE-1,count-1));if(page.error)throw page.error;if(page.count!==count)return [table,problem('error','Fonte alterada durante a leitura. Atualize o painel.')];rows.push(...(page.data??[]) as unknown as ExecRow[])}
   if(rows.length!==count||new Set(rows.map(r=>String(r.id))).size!==count)return [table,problem('error','Leitura incompleta ou alteração durante paginação. Atualize o painel.')]
   return [table,{rows,count,state:'ready'}]
  }catch(e){return [table,problem('error',e&&typeof e==='object'&&'message'in e?String(e.message):String(e))]}
 }))
 let bi:ProductionBI|null=null,biError:string|undefined;if(can(role,'execution'))try{const res=await db.rpc('get_production_bi',{p_tenant:tenant,p_from:period.from,p_to:period.to,p_status:'todas',p_search:'',p_page:0,p_size:25});if(res.error)throw res.error;bi=productionBISchema.parse(res.data)}catch(e){biError=e&&typeof e==='object'&&'message'in e?String(e.message):String(e)}
 return {sources:Object.fromEntries(pairs),bi,biError,asOf:new Date().toISOString()}
}
