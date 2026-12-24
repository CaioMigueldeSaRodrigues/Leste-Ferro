import {z} from 'zod'

const n=z.coerce.number()
const nn=z.union([z.null(),z.coerce.number()])

const payable=z.object({
 id:z.string(),reference:z.string(),category:z.string(),due_on:z.string(),
 open_amount:n,term_days:n,remaining_days:n,gain:n,breakeven_discount:nn
})

export const capitalCostSchema=z.object({
 as_of:z.string(),window_months:n,window_start:z.string(),
 growth:z.object({
  monthly_rate:nn,annual_rate:nn,source:z.enum(['manual','automatica','indisponivel']),
  automatic_rate:nn,manual_rate:nn,effective_rate:n,negative:z.boolean(),
  revenue_recent:n,revenue_previous:n
 }),
 terms:z.object({pmp_days:nn,pmr_days:nn,gap_days:nn,daily_payables:n}),
 balances:z.object({receivable_open:n,payable_open:n,receivable_from_today:n,payable_from_today:n,payable_below_receivable:z.boolean()}),
 purchase_gain:z.object({period_gain:n,open_gain:n,breakeven_discount:nn,top_payables:z.array(payable)}),
 mismatch:z.object({
  active:z.boolean(),tied_capital:nn,capital_loss_month:nn,capital_loss_year:nn,
  max_loan_monthly_rate:nn,max_interest:nn,max_loan_days:nn,
  loan_monthly_rate:nn,loan_interest:nn,loan_advantage:nn
 }),
 advice:z.string()
})
export type CapitalCost=z.infer<typeof capitalCostSchema>

export const capitalSettingsSchema=z.object({
 manual_monthly_rate:nn,loan_monthly_rate:nn,window_months:n
})
export type CapitalSettings=z.infer<typeof capitalSettingsSchema>

/** Converte "2,5" (percentual digitado) em 0.025; vazio vira null. */
export function parsePercent(text:string):number|null{
 const raw=text.trim().replace('%','').trim()
 const t=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw
 if(!t)return null
 const v=Number(t)
 if(!Number.isFinite(v))throw new Error('Percentual inválido: '+text)
 return Math.round(v*10000)/1e6
}

/** Mesmo cálculo do banco, para simulação na tela: ganho de manter o valor no caixa por N dias. */
export function growthGain(amount:number,monthlyRate:number,days:number){
 return amount*(Math.pow(1+Math.max(monthlyRate,0),Math.max(days,0)/30)-1)
}

export function todayManaus(){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Manaus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
}
