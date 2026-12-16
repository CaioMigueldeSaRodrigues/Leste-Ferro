import { PGlite } from '@electric-sql/pglite'
import { vector } from '@electric-sql/pglite/vector'
import { readFileSync,readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const db = await PGlite.create({extensions:{vector}})
const migrationDir=new URL('../../supabase/migrations/',import.meta.url)
const migrations=readdirSync(migrationDir).filter(n=>n.endsWith('.sql')).sort()
const setup=`
create role anon; create role authenticated;
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid default gen_random_uuid() primary key,bucket_id text,name text);
alter table storage.objects enable row level security; grant usage on schema storage to authenticated; grant select,insert on storage.objects to authenticated;
`
const sql=(q,p=[])=>db.query(q,p)
const one=async(q,p=[]) => (await sql(q,p)).rows[0]
const scalar=async(q,p=[])=>Object.values(await one(q,p))[0]
const reject=async(q,p=[])=>assert.rejects(()=>sql(q,p))
const tenant=randomUUID(), other=randomUUID(), admin=randomUUID(), outsider=randomUUID(), worker=randomUUID(), material=randomUUID(), customer=randomUUID(), sku2=randomUUID(), operator=randomUUID()
let passed=0
const check=(label,fn)=>fn().then(()=>{passed++;console.log('PASS',label)})
try {
 await db.exec(setup);for(const migration of migrations) await db.exec(readFileSync(new URL(migration,migrationDir),'utf8'))
 console.log('Schema applied')
 await sql('insert into auth.users values ($1),($2),($3)',[admin,outsider,operator])
 await sql("insert into tenants(id,name,slug) values ($1,'Teste A','teste-a'),($2,'Teste B','teste-b')",[tenant,other])
 await sql("insert into memberships(tenant_id,user_id,role) values ($1,$2,'admin'),($3,$4,'admin'),($1,$5,'operador')",[tenant,admin,other,outsider,operator])
 await db.exec('set role authenticated')
 await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
 await check('isolamento de tenant e FK composta',async()=>{
  assert.equal((await sql('select id from tenants')).rows.length,1)
  await reject("insert into partners(tenant_id,code,name) values ($1,'X','Outro')",[other])
  await sql("insert into partners(id,tenant_id,code,name) values ($1,$2,'C1','Cliente teste')",[customer,tenant])
  await sql("insert into workers(id,tenant_id,code,name) values ($1,$2,'W1','Soldador')",[worker,tenant])
  await sql("insert into materials(id,tenant_id,sku,name,unit) values ($1,$2,'P1','Perfil','kg'),($3,$2,'P2','Chapa','kg')",[material,tenant,sku2])
 })
 const proposal=await scalar("insert into proposals(tenant_id,partner_id,code,title,scope,valid_until,lead_days,payment_terms,tax_rate,commission_rate,margin_rate) values ($1,$2,'ORC1','Teste','Fabricação',current_date+30,5,'A combinar',.1,.05,.2) returning id",[tenant,customer])
 await check('composição peso, perda, mão de obra e preço',async()=>{
  await sql("insert into proposal_lines(tenant_id,proposal_id,kind,description,basis,quantity,length_m,kg_per_base,loss_rate,unit_cost,material_id) values ($1,$2,'material','Perfil','perfil_m',2,5,10,.1,2,$3)",[tenant,proposal,material])
  await sql("insert into proposal_lines(tenant_id,proposal_id,kind,description,basis,quantity,unit_cost) values ($1,$2,'mao_de_obra','Solda','hora',10,30),($1,$2,'maquina','Máquina','hora',2,15),($1,$2,'extra','Frete','servico',1,100)",[tenant,proposal])
  const t=await one('select * from proposal_totals where id=$1',[proposal]);assert.equal(Number(t.estimated_cost),650);assert.equal(Number(t.net_kg),100);assert.equal(Number(t.proposed_price),1000);assert.equal(Number(t.actual_margin),.2)
 })
 await check('RLS bloqueia operador e atualização direta de aprovação',async()=>{
  await reject("update proposals set status='aprovada' where id=$1",[proposal])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[operator])
  assert.equal((await sql('select id from proposals')).rows.length,0)
  await reject("select approve_proposal($1,$2,'OS1',current_date,current_date+5,'Oficina',true,false)",[tenant,proposal])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
 })
 let order
 await check('aprovação atômica e imutabilidade',async()=>{
  order=await scalar("select approve_proposal($1,$2,'OS1',current_date,current_date+5,'Oficina',true,false)",[tenant,proposal])
  assert.equal(Number(await scalar('select contract_price from order_baselines where order_id=$1',[order])),1000)
  await reject("select approve_proposal($1,$2,'OS2',current_date,current_date+5,'Oficina',true,false)",[tenant,proposal])
  await reject("insert into proposal_lines(tenant_id,proposal_id,kind,description,basis,quantity,unit_cost) values ($1,$2,'extra','Novo','servico',1,1)",[tenant,proposal])
 })
 const fo=await scalar("insert into fabrication_orders(tenant_id,order_id,code,piece,process,quantity,unit,planned_hours,start_on,due_on,is_final_release) values ($1,$2,'OF1','Peça','soldagem',2,'un',10,current_date,current_date+5,true) returning id",[tenant,order])
 await check('estoque append-only e bloqueio de saldo negativo',async()=>{
  await scalar("select post_stock($1,$2,'ajuste_entrada',10,20,current_date,'INV1')",[tenant,material])
  await scalar("select post_stock($1,$2,'saida_os',2,20,current_date,'SAI1',$3)",[tenant,material,order])
  assert.equal(Number(await scalar('select balance from inventory_balance where id=$1',[material])),8)
  await reject("select post_stock($1,$2,'saida_os',9,20,current_date,'SAI2',$3)",[tenant,material,order])
  await reject("insert into stock_movements(tenant_id,material_id,kind,quantity,unit_cost,moved_on,reference) values ($1,$2,'ajuste_entrada',1,20,current_date,'X')",[tenant,material])
 })
 await check('apontamento e custo congelado',async()=>{
  await sql("insert into cost_rates(tenant_id,worker_id,hourly_cost,effective_on) values ($1,$2,30,current_date)",[tenant,worker])
  const log=await scalar("insert into time_logs(tenant_id,order_id,fabrication_id,worker_id,worked_on,hours,processed_qty,final_kg) values ($1,$2,$3,$4,current_date,4,1,50) returning id",[tenant,order,fo,worker])
  await scalar('select validate_time($1,$2,true)',[tenant,log])
  assert.equal(Number(await scalar('select labor_cost from time_costs where log_id=$1',[log])),120)
  assert.equal(Number(await scalar('select progress from production_progress where id=$1',[fo])),.5)
  await reject('select validate_time($1,$2,true)',[tenant,log])
 })
 await check('medição e financeiro sem duplicação',async()=>{
  const m=await scalar("insert into measurements(tenant_id,order_id,reference,measured_on,description,quantity,unit_price,acceptance) values($1,$2,'M1',current_date,'Etapa',1,500,'ACEITE-1') returning id",[tenant,order])
  await scalar('select approve_measurement($1,$2,true)',[tenant,m])
  const title=await scalar("insert into financial_titles(tenant_id,order_id,partner_id,measurement_id,reference,category,competence_on,due_on,issued_on,fiscal_reference,amount) values($1,$2,$3,$4,'T1','Serviço',current_date,current_date+10,current_date,'NF TESTE',500) returning id",[tenant,order,customer,m])
  await scalar("select settle_title($1,$2,200,current_date,'PIX','P1')",[tenant,title])
  await reject("select settle_title($1,$2,301,current_date,'PIX','P2')",[tenant,title])
  await reject("insert into financial_titles(tenant_id,order_id,partner_id,measurement_id,reference,category,competence_on,due_on,amount) values($1,$2,$3,$4,'T2','Serviço',current_date,current_date+10,1)",[tenant,order,customer,m])
  const metrics=await one('select * from order_metrics where id=$1',[order])
  assert.equal(Number(metrics.billed),500);assert.equal(Number(metrics.received),200);assert.equal(Number(metrics.actual_cost),160);assert.equal(metrics.realized_margin,null)
 })
 await check('prospecção deduplicada e qualificação comercial',async()=>{
  assert.equal(Number(await scalar('select generate_prospects($1)',[tenant])),1)
  assert.equal(Number(await scalar('select generate_prospects($1)',[tenant])),0)
  const lead=await scalar('select id from opportunities where tenant_id=$1',[tenant])
  await reject("update opportunities set status='ganho' where id=$1",[lead])
  const prop=await scalar("select qualify_lead($1,$2,'ORC-NOVO','Escopo validado',current_date+30,5,'A combinar',.1,.05,.2,true)",[tenant,lead])
  assert.equal(await scalar('select opportunity_id from proposals where id=$1',[prop]),lead)
  await reject("select qualify_lead($1,$2,'ORC-DUP','Escopo',current_date+30,5,'A combinar',.1,.05,.2,true)",[tenant,lead])
 })
 await check('compra automática, NF vinculada, estoque, reserva e contabilidade',async()=>{
  const plan=await one('select * from material_plans where order_id=$1',[order])
  assert.equal(Number(plan.planned_qty),110)
  const po=await one('select * from purchase_items where plan_id=$1',[plan.id])
  assert.equal(po.status,'rascunho');assert.equal(Number(po.quantity),110)
  const supplier=await scalar("insert into partners(tenant_id,code,name,kind,tax_id) values($1,'F1','Fornecedor sintético','fornecedor','12345678000199') returning id",[tenant])
  await reject("select post_stock($1,$2,'entrada_compra',10,20,current_date,'SEM-NF',null,$3)",[tenant,material,po.id])
  await scalar("select authorize_purchase($1,$2,$3,20,current_date+5,true)",[tenant,po.id,supplier])
  await reject("select post_stock($1,$2,'entrada_compra',10,20,current_date,'SEM-NF',null,$3)",[tenant,material,po.id])
  await sql("insert into fiscal_profiles(tenant_id,tax_id) values($1,'98765432000199')",[tenant])
  const key='1'.repeat(44),day=await scalar('select current_date::text'),xml='<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe'+key+'"><ide><nNF>1</nNF><dhEmi>'+day+'T12:00:00-04:00</dhEmi></ide><emit><CNPJ>12345678000199</CNPJ></emit><dest><CNPJ>98765432000199</CNPJ></dest><det nItem="1"><prod><cProd>P1</cProd><uCom>KG</uCom><qCom>10</qCom><vProd>200</vProd></prod></det><total><ICMSTot><vNF>220</vNF></ICMSTot></total></infNFe></NFe></nfeProc>'
  const lines=[{item_number:1,purchase_id:po.id,fiscal_qty:10,base_qty:10,fiscal_code:'P1',fiscal_unit:'KG',fiscal_value:200}]
  const params=[tenant,supplier,key,'1',day,day,220,xml,JSON.stringify(lines),JSON.stringify([{due_on:day,amount:100},{due_on:day,amount:120}])]
  const cmd="select receive_purchase_invoice($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9::jsonb,$10::jsonb,true)"
  await reject(cmd,[...params.slice(0,9),JSON.stringify([{due_on:day,amount:219}])])
  assert.equal(Number(await scalar('select count(*) from purchase_invoices')),0)
  const inv=await scalar(cmd,params)
  await reject(cmd,params)
  assert.equal(Number(await scalar('select count(*) from purchase_invoices')),1)
  assert.equal(Number(await scalar('select sum(amount) from financial_titles where purchase_invoice_id=$1',[inv])),220)
  const availability=await one('select * from stock_availability where id=$1',[material])
  assert.equal(Number(availability.balance),18);assert.equal(Number(availability.reserved_qty),10);assert.equal(Number(availability.available_qty),8)
  await reject("select post_stock($1,$2,'ajuste_saida',9,20,current_date,'INV-ERR')",[tenant,material])
  assert.equal(Number(await scalar("select sum(amount) from accounting_prepostings where reference=$1",[key])),220)
  assert.equal(Number(await scalar("select progress from project_delivery where id=$1",[order])),.5)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[outsider])
  assert.equal(Number(await scalar('select count(*) from purchase_invoices')),0)
  await reject(cmd,params)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
 })
 await check('RAG texto e classificação',async()=>{
  const d=await scalar("insert into documents(tenant_id,title,scope,category,source_ref) values($1,'Procedimento','finance','Interno','REF1') returning id",[tenant])
  await scalar('select index_document($1,$2,$3::jsonb)',[tenant,d,JSON.stringify([{body:'Procedimento de faturamento das medições aprovadas.'}])])
  assert.equal((await sql("select * from search_knowledge($1,'faturamento')",[tenant])).rows.length,1)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[operator])
  assert.equal((await sql("select * from search_knowledge($1,'faturamento')",[tenant])).rows.length,0)
  assert.equal((await sql('select * from order_metrics')).rows.length,0)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[outsider])
  assert.equal((await sql("select * from search_knowledge($1,'faturamento')",[tenant])).rows.length,0)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
 })
 await check('revisão preserva versão aprovada e custos',async()=>{
  const draft=await scalar("select revise_proposal($1,$2,'ORC2',current_date+20,true)",[tenant,proposal])
  assert.equal(await scalar('select status from proposals where id=$1',[draft]),'rascunho')
  assert.equal(Number(await scalar('select estimated_cost from proposal_totals where id=$1',[draft])),650)
  await reject("select revise_proposal($1,$2,'ORC1',current_date+20,true)",[tenant,proposal])
 })
 await check('reserva de consultas e projeção de caixa',async()=>{
  assert.ok(await scalar("select reserve_ai_call($1,'ask')",[tenant]))
  assert.equal(Number(await scalar('select sum(projected_in) from cash_projection where tenant_id=$1',[tenant])),300)
  await reject("select reserve_ai_call($1,'ask')",[other])
 })
 await check('auditoria, bloqueio de encerramento e RLS',async()=>{
  await reject('select close_order($1,$2,true)',[tenant,order])
  await sql("update fabrication_orders set status='concluida' where id=$1",[fo])
  await reject('select close_order($1,$2,true)',[tenant,order])
  const finish=await scalar("insert into time_logs(tenant_id,order_id,fabrication_id,worker_id,worked_on,hours,processed_qty,final_kg) values($1,$2,$3,$4,current_date,4,1,50) returning id",[tenant,order,fo,worker])
  await scalar('select validate_time($1,$2,true)',[tenant,finish])
  await scalar('select close_order($1,$2,true)',[tenant,order])
  assert.equal(await scalar('select status from work_orders where id=$1',[order]),'concluida')
  assert.ok(Number(await scalar('select count(*) from audit_log'))>10)
 })

 await check('BI produção: OS, período, unidades, custos, paginação e permissões',async()=>{
  const draft=await scalar("select revise_proposal($1,$2,'ORC-BI',current_date+20,true)",[tenant,proposal])
  const os=await scalar("select approve_proposal($1,$2,'OS-BI',current_date-2,current_date+7,'Oficina',true,false)",[tenant,draft])
  const team=await scalar("insert into teams(tenant_id,name) values($1,'Equipe BI') returning id",[tenant])
  const equipment=await scalar("insert into equipment(tenant_id,code,name) values($1,'MAQ-BI','Máquina BI') returning id",[tenant])
  await sql("insert into cost_rates(tenant_id,worker_id,hourly_cost,effective_on) values($1,$2,30,current_date-1)",[tenant,worker])
  await sql("insert into cost_rates(tenant_id,equipment_id,hourly_cost,effective_on) values($1,$2,20,current_date-1)",[tenant,equipment])
  const cut=await scalar("insert into fabrication_orders(tenant_id,order_id,team_id,code,piece,process,quantity,unit,planned_hours,start_on,due_on) values($1,$2,$3,'OF-BI-1','Chapa','corte',100,'kg',4,current_date-2,current_date+3) returning id",[tenant,os,team])
  const weld=await scalar("insert into fabrication_orders(tenant_id,order_id,team_id,code,piece,process,quantity,unit,planned_hours,start_on,due_on,is_final_release) values($1,$2,$3,'OF-BI-2','Peça','soldagem',2,'un',6,current_date-2,current_date+5,true) returning id",[tenant,os,team])
  const l1=await scalar("insert into time_logs(tenant_id,order_id,fabrication_id,worker_id,equipment_id,worked_on,hours,machine_hours,processed_qty) values($1,$2,$3,$4,$5,current_date-1,2,1,50) returning id",[tenant,os,cut,worker,equipment])
  const l2=await scalar("insert into time_logs(tenant_id,order_id,fabrication_id,worker_id,equipment_id,worked_on,hours,machine_hours,processed_qty,final_kg,rework_hours) values($1,$2,$3,$4,$5,current_date,3,.5,1,50,1) returning id",[tenant,os,weld,worker,equipment])
  await scalar('select validate_time($1,$2,true)',[tenant,l1]);await scalar('select validate_time($1,$2,true)',[tenant,l2])
  await sql("insert into time_logs(tenant_id,order_id,fabrication_id,worker_id,worked_on,hours,processed_qty) values($1,$2,$3,$4,current_date,2,0)",[tenant,os,weld,worker])
  const q="select get_production_bi($1,current_date-1,current_date,'abertas','OS-BI',0,25)"
  const b=await scalar(q,[tenant])
  assert.equal(b.snapshot.total_orders,1);assert.equal(b.snapshot.progress,.5)
  assert.equal(b.snapshot.planned_hours,10);assert.equal(b.snapshot.actual_hours,5);assert.equal(b.snapshot.final_kg,50)
  assert.equal(b.period.labor_hours,5);assert.equal(b.period.machine_hours,1.5);assert.equal(b.period.final_kg,50)
  assert.equal(b.period.kg_per_labor_hour,10);assert.equal(b.period.rework_rate,.2)
  assert.equal(b.period.pending_hours,2);assert.equal(b.period.pending_logs,1);assert.equal(b.period.labor_cost,150);assert.equal(b.period.machine_cost,30);assert.equal(b.period.labor_hour_cost,30);assert.equal(b.period.machine_hour_cost,20)
  assert.equal(b.teams[0].team_name,'Equipe BI');assert.equal(b.equipment[0].machine_hours,1.5)
  assert.ok(b.quantities.some(x=>x.process==='corte'&&x.unit==='kg'&&x.processed_qty===50))
  assert.ok(b.quantities.some(x=>x.process==='soldagem'&&x.unit==='un'&&x.processed_qty===1))
  assert.equal(b.orders[0].progress,.5);assert.equal(b.orders[0].earned_hours,5);assert.ok(b.orders[0].forecast_on)
  const onlyToday=await scalar("select get_production_bi($1,current_date,current_date,'abertas','OS-BI',0,25)",[tenant])
  assert.equal(onlyToday.snapshot.actual_hours,5);assert.equal(onlyToday.period.labor_hours,3);assert.equal(onlyToday.period.machine_hours,.5)
  const noActivity=await scalar("select get_production_bi($1,current_date-5,current_date-4,'abertas','OS-BI',0,25)",[tenant])
  assert.equal(noActivity.snapshot.total_orders,1);assert.equal(noActivity.period.labor_hours,0);assert.equal(noActivity.period.kg_per_labor_hour,null)
  const paged=await scalar("select get_production_bi($1,current_date-1,current_date,'todas','',0,1)",[tenant])
  assert.equal(paged.snapshot.total_orders,2);assert.equal(paged.orders.length,1)
  const detail=await scalar('select get_production_bi_order($1,$2)',[tenant,os])
  assert.equal(detail.stages.length,2);assert.ok(detail.materials.length>0);assert.equal(detail.order.labor_cost,150)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[operator])
  const operatorBi=await scalar(q,[tenant]);assert.equal(operatorBi.cost_visible,false);assert.equal(operatorBi.period.labor_cost,null);assert.equal(operatorBi.period.labor_hour_cost,null);assert.equal(operatorBi.orders[0].actual_cost,null)
  const operatorDetail=await scalar('select get_production_bi_order($1,$2)',[tenant,os])
  assert.equal(operatorDetail.material_visible,false);assert.equal(operatorDetail.materials.length,0);assert.equal(operatorDetail.order.labor_cost,null)
  await reject('select get_production_bi_order($1,$2)',[other,os])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[outsider])
  await reject(q,[tenant]);await reject('select get_production_bi_order($1,$2)',[tenant,os])
  assert.equal((await sql('select * from production_bi_orders where tenant_id=$1',[tenant])).rows.length,0)
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
  await reject("select get_production_bi($1,current_date,current_date-1)",[tenant])
  await reject("select get_production_bi($1,current_date-366,current_date)",[tenant])
 })
 await check('custo de capital pelo giro líquido, política da diretoria e permissões',async()=>{
  // Últimos 6 meses completos: faturamento fiscal 2000, custo operacional 1600 => lucro 400.
  // Giro líquido = 400 ÷ 1600 = 25% ao mês (1.25^12−1 ao ano). Crescimento bruto do faturamento (1000 → 2000) seria 300% a.a.
  await sql("insert into financial_titles(tenant_id,partner_id,kind,reference,category,competence_on,issued_on,due_on,amount,fiscal_reference) values($1,$2,'receita','CC-R0','Serviço',(date_trunc('month',current_date)-interval '8 months')::date,(date_trunc('month',current_date)-interval '8 months')::date,(date_trunc('month',current_date)-interval '7 months')::date,1000,'NF-CC-0'),($1,$2,'receita','CC-R1','Serviço',(date_trunc('month',current_date)-interval '2 months')::date,(date_trunc('month',current_date)-interval '2 months')::date,(date_trunc('month',current_date)-interval '1 month')::date,2000,'NF-CC-1')",[tenant,customer])
  await sql("insert into financial_titles(tenant_id,partner_id,kind,reference,category,competence_on,issued_on,due_on,amount) values($1,$2,'despesa','CC-D0','Operacional',(date_trunc('month',current_date)-interval '8 months')::date,(date_trunc('month',current_date)-interval '8 months')::date,(date_trunc('month',current_date)-interval '7 months')::date,400),($1,$2,'despesa','CC-D1','Operacional',(date_trunc('month',current_date)-interval '2 months')::date,(date_trunc('month',current_date)-interval '2 months')::date,(date_trunc('month',current_date)-interval '1 month')::date,1600)",[tenant,customer])
  const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(Number(a)-b)<=tol,`${a} ≠ ${b}`)
  const g=await scalar('select get_capital_rate($1)',[tenant])
  const A=Math.pow(1.25,12)-1
  assert.equal(g.source,'giro');near(g.annual_rate,A);near(g.monthly_rate,.25)
  near(g.turnover.net_profit,400);near(g.turnover.operating_cost,1600);near(g.turnover.avg_monthly_profit,66.67,.001);assert.equal(g.net.usable,false)
  near(await scalar('select get_capital_reference($1)',[tenant]),A)
  const ctx=await scalar('select get_capital_context($1)',[tenant]);near(ctx.growth_annual,3)
  // Taxa da diretoria substitui o crescimento; vazia volta a usar o crescimento.
  await sql('insert into capital_settings(tenant_id,capital_annual_rate) values($1,.18) on conflict(tenant_id) do update set capital_annual_rate=.18',[tenant])
  const p=await scalar('select get_capital_rate($1)',[tenant]);assert.equal(p.source,'politica');near(p.annual_rate,.18);near(p.base_annual,A)
  await sql('update capital_settings set capital_annual_rate=null where tenant_id=$1',[tenant])
  near(await scalar('select get_capital_reference($1)',[tenant]),A)
  await reject('select private.capital_net_growth($1,current_date)',[tenant]);await reject('select private.capital_turnover($1,current_date)',[tenant])
  // Função legada e helper interno não são acessíveis; operador e outra empresa bloqueados.
  await reject('select get_capital_cost($1,current_date)',[tenant])
  await reject('select private.capital_growth_annual($1,current_date)',[tenant])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[operator])
  await reject('select get_capital_rate($1)',[tenant])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[outsider])
  await reject('select get_capital_rate($1)',[tenant]);await reject('select get_capital_reference($1)',[tenant])
  await sql("select set_config('request.jwt.claim.sub',$1,false)",[admin])
 })
 console.log(`PASS ${passed} grupos de testes do banco`)
} finally {await db.close()}
