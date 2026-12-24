import {z} from 'zod'
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const text=z.string().max(4000)
const amount=z.number().finite().min(-1e12).max(1e12)
const extractRow=z.object({
 line:z.number().int().min(2).max(30000),date,due:date.nullable(),competence:date.nullable(),party:text,description:text,
 type:z.enum(['Receita','Despesa']),origin:text,status:z.enum(['Conciliado','Quitado','Transferido','Perdido/Desconsiderado','Atrasado','Em aberto']),
 account:text,amount,balance:amount,interest:amount,penalty:amount,fee:amount,invoice:text,
 categories:z.array(z.object({name:text,amount})).max(5),centers:z.array(text).max(4)
}).strict().refine(r=>r.type==='Receita'?r.amount>=0:r.amount<=0,'Valor com sinal incompatível')
export const financialExtractSchema=z.object({version:z.literal(1),filename:z.string().min(1).max(200),rows:z.array(extractRow).min(1).max(30000)}).strict().refine(s=>s.rows.every((r,i)=>i===0||r.line>s.rows[i-1].line&&r.date>=s.rows[i-1].date),'Linhas e datas devem estar ordenadas')
