import type {SupabaseClient} from '@supabase/supabase-js'
import {z} from 'zod'
import type {CapitalPolicy} from './capital-model'
const n=z.coerce.number().finite(),nn=n.nullable()
export const emptyPolicy:CapitalPolicy={capitalAnnual:null,growthAnnual:null,minimumMargin:null,cetLimitMonthly:null}
export const contextSchema=z.object({months:n,recent_start:z.string(),end_exclusive:z.string(),prior_start:z.string(),recent_revenue:n,prior_revenue:n,growth_monthly:nn,growth_annual:nn,pmp:nn,pmr:nn,daily_expenses:n,gap_estimate:nn})
const netSchema=z.object({months:n,revenue_recent:n,revenue_prior:n,operating_cost_recent:n,operating_cost_prior:n,net_recent:n,net_prior:n,net_growth_monthly:nn,net_growth_annual:nn,usable:z.boolean()})
const turnoverSchema=z.object({months:n,revenue:n,operating_cost:n,net_profit:n,avg_monthly_profit:n,avg_monthly_cost:n,monthly_rate:nn,annual_rate:nn,usable:z.boolean()})
export const rateSchema=z.object({annual_rate:nn,monthly_rate:nn,source:z.enum(['politica','giro','indisponivel']),base_annual:nn,policy_annual:nn,turnover:turnoverSchema,net:netSchema})
export type CapitalRateInfo=z.infer<typeof rateSchema>
const policySchema=z.object({capital_annual_rate:nn,growth_target_annual:nn,minimum_margin:nn,loan_cet_limit_monthly:nn})
export type CapitalContext=z.infer<typeof contextSchema>
export async function loadCapitalContext(db:SupabaseClient,tenant:string,today:string){
 const [c,s,r]=await Promise.all([db.rpc('get_capital_context',{p_tenant:tenant,p_today:today}),db.from('capital_settings').select('capital_annual_rate,growth_target_annual,minimum_margin,loan_cet_limit_monthly').eq('tenant_id',tenant).is('deleted_at',null).maybeSingle(),db.rpc('get_capital_rate',{p_tenant:tenant})])
 let context:CapitalContext|null=null,policy:CapitalPolicy|null=null,rate:CapitalRateInfo|null=null
 const errors:string[]=[]
 try{if(c.error)throw c.error;context=contextSchema.parse(c.data)}catch(e){errors.push('Histórico indisponível: '+(e&&typeof e==='object'&&'message'in e?String(e.message):String(e)))}
 try{if(s.error)throw s.error;const row=s.data?policySchema.parse(s.data):null;policy=row?{capitalAnnual:row.capital_annual_rate,growthAnnual:row.growth_target_annual,minimumMargin:row.minimum_margin,cetLimitMonthly:row.loan_cet_limit_monthly}:emptyPolicy}catch(e){errors.push('Política indisponível: '+(e&&typeof e==='object'&&'message'in e?String(e.message):String(e)))}
 try{if(r.error)throw r.error;rate=rateSchema.parse(r.data)}catch(e){errors.push('Giro líquido indisponível: '+(e&&typeof e==='object'&&'message'in e?String(e.message):String(e)))}
 return {context,policy,rate,errors}
}
