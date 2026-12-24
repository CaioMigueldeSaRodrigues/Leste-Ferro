-- Production BI module. Live semantic read models, one source of truth.
-- The CLI-generated migration was numbered after integrated_workflow to satisfy dependency order.
begin;
create index time_logs_bi_tenant_date_idx on public.time_logs(tenant_id,worked_on,order_id) where deleted_at is null;
create index fabrication_orders_bi_tenant_order_idx on public.fabrication_orders(tenant_id,order_id,status) where deleted_at is null;

-- Fact grain: one submitted time log. Distinguish physical output from pending review.
-- Team is the CURRENT assignment of the fabrication order, not historical payroll membership.
create view public.production_bi_activity with(security_invoker=true) as
select l.tenant_id,l.id,l.order_id,l.fabrication_id,l.worked_on,l.status,
 f.process,f.unit,f.status stage_status,coalesce(f.team_id,o.team_id) team_id,
 coalesce(tm.name,'Sem equipe atribuída') team_name,
 l.equipment_id,coalesce(e.name,'Sem equipamento') equipment_name,
 l.worker_id,coalesce(w.name,'Colaborador não disponível') worker_name,
 case when l.status='validado' then l.hours else 0 end labor_hours,
 case when l.status='validado' then l.machine_hours else 0 end machine_hours,
 case when l.status='validado' then l.rework_hours else 0 end rework_hours,
 case when l.status='validado' then l.processed_qty else 0 end processed_qty,
 case when l.status='validado' and f.is_final_release then l.final_kg else 0 end final_kg,
 case when l.status='pendente' then l.hours else 0 end pending_hours,
 case when l.status='validado' and private.can(l.tenant_id,'finance',false) then c.labor_cost end labor_cost,
 case when l.status='validado' and private.can(l.tenant_id,'finance',false) then c.machine_cost end machine_cost
from public.time_logs l
join public.fabrication_orders f on f.tenant_id=l.tenant_id and f.id=l.fabrication_id and f.order_id=l.order_id
join public.work_orders o on o.tenant_id=l.tenant_id and o.id=l.order_id
left join public.teams tm on tm.tenant_id=o.tenant_id and tm.id=coalesce(f.team_id,o.team_id) and tm.deleted_at is null
left join public.workers w on w.tenant_id=l.tenant_id and w.id=l.worker_id and w.deleted_at is null
left join public.equipment e on e.tenant_id=l.tenant_id and e.id=l.equipment_id and e.deleted_at is null
left join public.time_costs c on c.tenant_id=l.tenant_id and c.log_id=l.id and c.deleted_at is null
where l.deleted_at is null and f.deleted_at is null and o.deleted_at is null and private.can(l.tenant_id,'execution',false);

-- Grain: one fabrication order, including cancelled stages (historical work is not erased).
create view public.production_bi_stages with(security_invoker=true) as
with a as (
 select tenant_id,fabrication_id,sum(machine_hours) machine_hours,sum(rework_hours) rework_hours,
 sum(final_kg) final_kg,count(*) filter(where status='pendente') pending_logs,max(worked_on) filter(where status='validado') last_worked_on
 from public.production_bi_activity group by tenant_id,fabrication_id
)
select p.tenant_id,p.id,p.order_id,p.code,p.piece,p.process,p.status,f.start_on,p.due_on,p.unit,
 coalesce(f.team_id,o.team_id) team_id,coalesce(t.name,'Sem equipe atribuída') team_name,
 f.is_final_release,f.block_reason,p.quantity planned_qty,p.processed_qty,p.planned_hours,p.actual_hours,p.pending_hours,
 coalesce(a.machine_hours,0) machine_hours,coalesce(a.rework_hours,0) rework_hours,coalesce(a.final_kg,0) final_kg,
 coalesce(a.pending_logs,0) pending_logs,a.last_worked_on,
 least(p.progress,1) progress,
 case when p.status<>'cancelada' and p.planned_hours>0 then p.planned_hours*least(p.progress,1) end earned_hours,
 case when p.planned_hours>0 then p.actual_hours-p.planned_hours end hour_variance,
 (p.due_on<current_date and p.status not in ('cancelada','concluida')) overdue
from public.production_progress p
join public.fabrication_orders f on f.tenant_id=p.tenant_id and f.id=p.id
join public.work_orders o on o.tenant_id=f.tenant_id and o.id=f.order_id and o.deleted_at is null
left join public.teams t on t.tenant_id=f.tenant_id and t.id=coalesce(f.team_id,o.team_id) and t.deleted_at is null
left join a on a.tenant_id=p.tenant_id and a.fabrication_id=p.id;

-- Grain: one work order. Baseline planning, lifetime actuals and finance metrics have different meanings.
-- project_delivery is the shared physical-progress/ETA source; project_cost_detail is the cost source.
create view public.production_bi_orders with(security_invoker=true) as
with stages as (
 select tenant_id,order_id,count(*) filter(where status<>'cancelada') stage_count,
 count(*) filter(where status='concluida') completed_stages,count(*) filter(where status='bloqueada') blocked_stages,
 count(*) filter(where overdue) overdue_stages,
 sum(planned_hours) filter(where status<>'cancelada') planned_hours,
 sum(earned_hours) earned_hours
 from public.production_bi_stages group by tenant_id,order_id
), act as (
 select tenant_id,order_id,sum(labor_hours) labor_hours,sum(machine_hours) machine_hours,
 sum(rework_hours) rework_hours,sum(final_kg) final_kg,sum(pending_hours) pending_hours,
 count(*) filter(where status='pendente') pending_logs,max(worked_on) filter(where status='validado') last_worked_on
 from public.production_bi_activity group by tenant_id,order_id
)
select o.tenant_id,o.id,o.code,o.title,o.status,o.start_on,o.due_on,o.closed_at,o.team_id,
 coalesce(p.name,'Cliente não disponível') customer_name,coalesce(t.name,'Sem equipe atribuída') team_name,
 o.target_kg,o.target_hours budget_hours,coalesce(s.planned_hours,0) planned_hours,
 case when d.progress is not null then coalesce(s.earned_hours,0) end earned_hours,d.progress,d.forecast_on,
 coalesce(s.stage_count,0) stage_count,coalesce(s.completed_stages,0) completed_stages,coalesce(s.blocked_stages,0) blocked_stages,coalesce(s.overdue_stages,0) overdue_stages,
 coalesce(a.labor_hours,0) actual_hours,coalesce(a.machine_hours,0) machine_hours,coalesce(a.rework_hours,0) rework_hours,
 coalesce(a.final_kg,0) final_kg,coalesce(a.pending_hours,0) pending_hours,coalesce(a.pending_logs,0) pending_logs,a.last_worked_on,
 case when s.planned_hours>0 then coalesce(a.labor_hours,0)-s.planned_hours end hour_variance,
 case when a.labor_hours>0 then round(a.final_kg/a.labor_hours,4) end kg_per_labor_hour,
 case when a.labor_hours>0 and d.progress is not null then round(s.earned_hours/a.labor_hours,6) end labor_efficiency,
 (o.due_on<current_date and o.status not in ('concluida','cancelada')) overdue,
 coalesce(d.forecast_on>o.due_on and o.status not in ('concluida','cancelada'),false) forecast_late,
 case when private.can(o.tenant_id,'finance',false) then c.budget_cost end budget_cost,
 case when private.can(o.tenant_id,'finance',false) then c.labor_cost end labor_cost,
 case when private.can(o.tenant_id,'finance',false) then c.machine_cost end machine_cost,
 case when private.can(o.tenant_id,'finance',false) then c.material_cost end material_cost,
 case when private.can(o.tenant_id,'finance',false) then c.actual_cost end actual_cost,
 case when private.can(o.tenant_id,'finance',false) then c.cost_variance end cost_variance,
 case when private.can(o.tenant_id,'finance',false) then c.actual_cost_per_kg end actual_cost_per_kg,
 case when private.can(o.tenant_id,'finance',false) then round(c.labor_cost/nullif(a.labor_hours,0),2) end labor_hour_cost,
 case when private.can(o.tenant_id,'finance',false) then round(c.machine_cost/nullif(a.machine_hours,0),2) end machine_hour_cost
from public.work_orders o
join public.project_delivery d on d.tenant_id=o.tenant_id and d.id=o.id
left join public.partners p on p.tenant_id=o.tenant_id and p.id=o.partner_id and p.deleted_at is null
left join public.teams t on t.tenant_id=o.tenant_id and t.id=o.team_id and t.deleted_at is null
left join stages s on s.tenant_id=o.tenant_id and s.order_id=o.id
left join act a on a.tenant_id=o.tenant_id and a.order_id=o.id
left join public.project_cost_detail c on c.tenant_id=o.tenant_id and c.id=o.id
where o.deleted_at is null and private.can(o.tenant_id,'execution',false);

revoke all on public.production_bi_activity,public.production_bi_stages,public.production_bi_orders from public,anon,authenticated;
grant select on public.production_bi_activity,public.production_bi_stages,public.production_bi_orders to authenticated;
comment on view public.production_bi_activity is 'Fato de produção por apontamento: pendente separado; kg final somente etapa de liberação. Custos protegidos por finance.';
comment on view public.production_bi_orders is 'Resumo de OS acumulado (não limitado por data de apontamento); peso de progresso por horas de OF. Horas efetivas incluem apontamentos de etapas canceladas.';
comment on view public.production_bi_stages is 'Fato de OF; quantidades não somáveis entre unidades ou etapas de um mesmo produto.';

-- API of the BI module. All aggregations happen in Postgres: paging never changes portfolio KPIs.
-- Date range only filters flow metrics (validated/pending logs); status/search filter the portfolio.
create function public.get_production_bi(
 p_tenant uuid,p_from date,p_to date,p_status text default 'todas',p_search text default '',
 p_page integer default 0,p_size integer default 25
) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare result jsonb; cost_visible boolean;
begin
 if not private.can(p_tenant,'execution',false) then raise exception 'BI de produção não autorizado' using errcode='42501'; end if;
 if p_from is null or p_to is null or p_from>p_to or p_to-p_from>365 then raise exception 'Informe um período válido de até 366 dias'; end if;
 if p_status is null or p_status not in ('todas','abertas','planejada','em_execucao','suspensa','concluida','cancelada') or p_page is null or p_page not between 0 and 100000 or p_size is null or p_size not between 1 and 100 or length(coalesce(p_search,''))>100 then raise exception 'Filtros inválidos'; end if;
 cost_visible:=private.can(p_tenant,'finance',false);
 with selected as materialized (
  select * from public.production_bi_orders o where o.tenant_id=p_tenant and
  (p_status='todas' or (p_status='abertas' and o.status in ('planejada','em_execucao','suspensa')) or o.status=p_status)
  and (coalesce(trim(p_search),'')='' or strpos(lower(o.code||' '||o.title||' '||o.customer_name),lower(trim(p_search)))>0)
 ), activity as materialized (
  select a.* from public.production_bi_activity a join selected o on o.tenant_id=a.tenant_id and o.id=a.order_id
  where a.tenant_id=p_tenant and a.worked_on between p_from and p_to
 ), summary as (
  select count(*) total_orders,count(*) filter(where status in ('planejada','em_execucao','suspensa')) open_orders,
  count(*) filter(where status='em_execucao') running_orders,count(*) filter(where status='concluida') completed_orders,
  count(*) filter(where overdue) overdue_orders,count(*) filter(where forecast_late and not overdue) forecast_risk_orders,
  count(*) filter(where progress is null and status<>'cancelada') unplanned_orders,
  count(*) filter(where progress is not null and status<>'cancelada') weighted_orders,
  coalesce(sum(blocked_stages),0) blocked_stages,coalesce(sum(pending_logs),0) pending_logs,
  coalesce(sum(planned_hours) filter(where status<>'cancelada'),0) planned_hours,
  coalesce(sum(actual_hours),0) actual_hours,coalesce(sum(machine_hours),0) machine_hours,
  coalesce(sum(target_kg) filter(where status<>'cancelada'),0) target_kg,coalesce(sum(final_kg),0) final_kg,
  round(sum(earned_hours) filter(where progress is not null and status<>'cancelada')/nullif(sum(planned_hours) filter(where progress is not null and status<>'cancelada'),0),6) progress,
  case when cost_visible then coalesce(sum(budget_cost) filter(where status<>'cancelada'),0) end budget_cost,
  case when cost_visible then coalesce(sum(actual_cost),0) end actual_cost,
  case when cost_visible then coalesce(sum(labor_cost),0) end labor_cost,
  case when cost_visible then coalesce(sum(machine_cost),0) end machine_cost,
  case when cost_visible then coalesce(sum(material_cost),0) end material_cost
  from selected
 ), period as (
  select count(*) filter(where status='validado') validated_logs,count(*) filter(where status='pendente') pending_logs,
  count(distinct order_id) filter(where status='validado') orders_with_activity,
  coalesce(sum(labor_hours),0) labor_hours,coalesce(sum(machine_hours),0) machine_hours,coalesce(sum(rework_hours),0) rework_hours,
  coalesce(sum(final_kg),0) final_kg,coalesce(sum(pending_hours),0) pending_hours,
  round(sum(final_kg)/nullif(sum(labor_hours),0),4) kg_per_labor_hour,
  round(sum(rework_hours)/nullif(sum(labor_hours),0),6) rework_rate,
  case when cost_visible then coalesce(sum(labor_cost),0) end labor_cost,
  case when cost_visible then coalesce(sum(machine_cost),0) end machine_cost,
  case when cost_visible then round(sum(labor_cost)/nullif(sum(labor_hours),0),2) end labor_hour_cost,
  case when cost_visible then round(sum(machine_cost)/nullif(sum(machine_hours),0),2) end machine_hour_cost
  from activity
 ), daily as (
  select worked_on as day,sum(labor_hours) labor_hours,sum(machine_hours) machine_hours,sum(final_kg) final_kg,sum(rework_hours) rework_hours
  from activity group by worked_on
 ), processes as (
  select process,sum(labor_hours) labor_hours,sum(machine_hours) machine_hours,sum(rework_hours) rework_hours,sum(final_kg) final_kg,count(*) filter(where status='pendente') pending_logs
  from activity group by process
 ), quantities as (
  select process,unit,sum(processed_qty) processed_qty from activity where status='validado' group by process,unit
 ), teams as (
  select team_id,team_name,sum(labor_hours) labor_hours,sum(machine_hours) machine_hours,sum(final_kg) final_kg,
   round(sum(final_kg)/nullif(sum(labor_hours),0),4) kg_per_labor_hour
   from activity where status='validado' group by team_id,team_name
 ), equipment as (
  select equipment_id,equipment_name,sum(machine_hours) machine_hours,count(distinct worked_on) days_used,
   case when cost_visible then coalesce(sum(machine_cost),0) end machine_cost,
  case when cost_visible then round(sum(labor_cost)/nullif(sum(labor_hours),0),2) end labor_hour_cost,
  case when cost_visible then round(sum(machine_cost)/nullif(sum(machine_hours),0),2) end machine_hour_cost
  from activity where status='validado' and equipment_id is not null and machine_hours>0 group by equipment_id,equipment_name
 ), page_rows as (
  select * from selected order by overdue desc,forecast_late desc,due_on,code,id limit p_size offset p_page*p_size
 )
 select jsonb_build_object('as_of',now(),'from',p_from,'to',p_to,'cost_visible',cost_visible,
 'snapshot',(select to_jsonb(summary) from summary),'period',(select to_jsonb(period) from period),
 'orders',coalesce((select jsonb_agg(to_jsonb(page_rows) order by overdue desc,forecast_late desc,due_on,code,id) from page_rows),'[]'::jsonb),
 'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb),
 'processes',coalesce((select jsonb_agg(to_jsonb(processes) order by labor_hours desc,process) from processes),'[]'::jsonb),
 'quantities',coalesce((select jsonb_agg(to_jsonb(quantities) order by process,unit) from quantities),'[]'::jsonb),
 'teams',coalesce((select jsonb_agg(to_jsonb(teams) order by labor_hours desc,team_name) from teams),'[]'::jsonb),
 'equipment',coalesce((select jsonb_agg(to_jsonb(equipment) order by machine_hours desc,equipment_name) from equipment),'[]'::jsonb))
 into result;
 return result;
end $$;
revoke all on function public.get_production_bi(uuid,date,date,text,text,integer,integer) from public,anon;
grant execute on function public.get_production_bi(uuid,date,date,text,text,integer,integer) to authenticated;

-- Drill-down: independent endpoint tied to the same tenant and semantic views.
create function public.get_production_bi_order(p_tenant uuid,p_order uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare o public.production_bi_orders%rowtype; result jsonb;
begin
 if not private.can(p_tenant,'execution',false) then raise exception 'BI de produção não autorizado' using errcode='42501'; end if;
 select * into o from public.production_bi_orders where tenant_id=p_tenant and id=p_order;
 if not found then raise exception 'OS não encontrada no contexto autorizado' using errcode='P0002'; end if;
 select jsonb_build_object('order',to_jsonb(o),
 'stages',coalesce((select jsonb_agg(to_jsonb(s) order by s.start_on,s.due_on,s.code) from public.production_bi_stages s where s.tenant_id=p_tenant and s.order_id=p_order),'[]'::jsonb),
 'material_visible',private.can(p_tenant,'stock',false),
 'materials',case when private.can(p_tenant,'stock',false) then coalesce((select jsonb_agg(to_jsonb(m) order by m.sku) from public.project_material_control m where m.tenant_id=p_tenant and m.order_id=p_order),'[]'::jsonb) else '[]'::jsonb end,
 'cost_visible',private.can(p_tenant,'finance',false)) into result;
 return result;
end $$;
revoke all on function public.get_production_bi_order(uuid,uuid) from public,anon;
grant execute on function public.get_production_bi_order(uuid,uuid) to authenticated;
commit;
