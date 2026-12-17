import {z} from 'zod'
const n=z.number().finite()
const nn=n.nullable()
const text=z.string()
const nt=text.nullable()
export const biOrderSchema=z.object({
 id:text,code:text,title:text,status:text,customer_name:text,team_name:text,start_on:text,due_on:text,forecast_on:nt,
 target_kg:n,budget_hours:n,planned_hours:n,earned_hours:nn,progress:nn,actual_hours:n,machine_hours:n,rework_hours:n,final_kg:n,
 stage_count:n,completed_stages:n,blocked_stages:n,overdue_stages:n,pending_logs:n,pending_hours:n,
 hour_variance:nn,kg_per_labor_hour:nn,labor_efficiency:nn,overdue:z.boolean(),forecast_late:z.boolean(),last_worked_on:nt,
 budget_cost:nn,labor_cost:nn,machine_cost:nn,material_cost:nn,actual_cost:nn,cost_variance:nn,actual_cost_per_kg:nn,labor_hour_cost:nn,machine_hour_cost:nn
})
const snapshot=z.object({total_orders:n,open_orders:n,running_orders:n,completed_orders:n,overdue_orders:n,forecast_risk_orders:n,unplanned_orders:n,weighted_orders:n,blocked_stages:n,pending_logs:n,planned_hours:n,actual_hours:n,machine_hours:n,target_kg:n,final_kg:n,progress:nn,budget_cost:nn,actual_cost:nn,labor_cost:nn,machine_cost:nn,material_cost:nn})
const period=z.object({validated_logs:n,pending_logs:n,orders_with_activity:n,labor_hours:n,machine_hours:n,rework_hours:n,final_kg:n,pending_hours:n,kg_per_labor_hour:nn,rework_rate:nn,labor_cost:nn,machine_cost:nn,labor_hour_cost:nn,machine_hour_cost:nn})
export const productionBISchema=z.object({
 as_of:text,from:text,to:text,cost_visible:z.boolean(),snapshot,period,
 orders:z.array(biOrderSchema),
 daily:z.array(z.object({day:text,labor_hours:n,machine_hours:n,final_kg:n,rework_hours:n})),
 processes:z.array(z.object({process:text,labor_hours:n,machine_hours:n,rework_hours:n,final_kg:n,pending_logs:n})),
 quantities:z.array(z.object({process:text,unit:text,processed_qty:n})),
 teams:z.array(z.object({team_id:nt,team_name:text,labor_hours:n,machine_hours:n,final_kg:n,kg_per_labor_hour:nn})),
 equipment:z.array(z.object({equipment_id:text,equipment_name:text,machine_hours:n,days_used:n,machine_cost:nn}))
})
const stage=z.object({id:text,code:text,piece:text,process:text,status:text,team_name:text,start_on:text,due_on:text,block_reason:nt,unit:text,planned_qty:n,processed_qty:n,planned_hours:n,actual_hours:n,pending_hours:n,machine_hours:n,rework_hours:n,final_kg:n,progress:n,earned_hours:nn,hour_variance:nn,overdue:z.boolean(),pending_logs:n,is_final_release:z.boolean()})
const material=z.object({id:text,sku:text,name:text,unit:text,planned_qty:n,reserved_qty:n,used_qty:n,remaining_qty:n,planned_cost:n,actual_cost:n,cost_variance:n})
export const productionDetailSchema=z.object({order:biOrderSchema,stages:z.array(stage),materials:z.array(material),material_visible:z.boolean(),cost_visible:z.boolean()})
export type ProductionBI=z.infer<typeof productionBISchema>
export type ProductionDetail=z.infer<typeof productionDetailSchema>
export type BIOrder=z.infer<typeof biOrderSchema>
export const BI_PAGE_SIZE=25
export const BI_REALTIME_TABLES=['work_orders','fabrication_orders','time_logs','time_costs','material_plans','stock_movements','financial_titles','settlements'] as const
export const BI_STATUSES=[['abertas','OS abertas'],['todas','Todas as OS'],['planejada','Planejadas'],['em_execucao','Em execução'],['suspensa','Suspensas'],['concluida','Concluídas'],['cancelada','Canceladas']] as const
export type BIStatus=typeof BI_STATUSES[number][0]
export type BIFilters={from:string,to:string,status:BIStatus,search:string}
export function initialFilters():BIFilters{
 const to=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
 const start=new Date(to+'T00:00:00Z');start.setUTCDate(start.getUTCDate()-29)
 return {from:start.toISOString().slice(0,10),to,status:'todas',search:''}
}
