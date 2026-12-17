-- Contracts between commercial, planning, procurement, warehouse, fiscal and cost control.
-- Every command uses the authenticated tenant; the outbox is committed with its source.
begin;

-- COMERCIAL: suggestions from owned customer data, never unsolicited messages.
alter table public.opportunities add column signal_key text;
create unique index one_accepted_budget_per_opportunity on public.proposals(tenant_id,opportunity_id) where opportunity_id is not null and status='aprovada' and deleted_at is null;
create function private.guard_won_opportunity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='ganho' and not exists(select 1 from public.proposals p join public.work_orders o on o.tenant_id=p.tenant_id and o.proposal_id=p.id where p.tenant_id=new.tenant_id and p.opportunity_id=new.id and p.status='aprovada') then raise exception 'Oportunidade ganha exige orçamento aprovado e OS gerada'; end if;
 return new;
end $$;
create trigger b_guard_won before insert or update on public.opportunities for each row execute function private.guard_won_opportunity();
revoke all on function private.guard_won_opportunity() from public;
create unique index opportunities_signal_unique on public.opportunities(tenant_id,signal_key) where signal_key is not null;
create function private.generate_prospects_internal(p_tenant uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer; a integer;
begin
 perform private.require_role(p_tenant,array['admin','diretor','comercial']);
 insert into public.opportunities(tenant_id,partner_id,title,service_line,status,scope,next_action_on,next_action,signal_key)
 select p_tenant,x.partner_id,'Manutenção prevista — '||x.code,'manutencao','novo',
 'Ativo '||x.code||' com manutenção prevista para '||x.next_service_on::text||'. Confirmar necessidade e contrato.',
 current_date,'Validar intervenção e escopo','ativo:'||x.id||':'||x.next_service_on::text
 from public.assets x join public.partners p on p.tenant_id=x.tenant_id and p.id=x.partner_id
 where x.tenant_id=p_tenant and x.deleted_at is null and x.status in ('operacao','aguardando') and x.next_service_on<=current_date+30
 and p.active and p.deleted_at is null and p.kind in ('cliente','ambos')
 and not exists(select 1 from public.maintenance_jobs j where j.tenant_id=x.tenant_id and j.asset_id=x.id and j.deleted_at is null and j.status not in ('concluida','cancelada'))
 on conflict do nothing;
 get diagnostics a=row_count;
 insert into public.opportunities(tenant_id,partner_id,title,service_line,status,scope,next_action_on,next_action,signal_key)
 select p_tenant,p.id,'Revisão de necessidades — '||p.name,'outro','novo',
 'Sugestão automática da carteira de clientes. Confirmar demanda, escopo e contato.',
 current_date,'Validar necessidade com o cliente','carteira:'||p.id||':'||to_char(current_date,'YYYY-MM')
 from public.partners p
 where p.tenant_id=p_tenant and p.kind in ('cliente','ambos') and p.active and p.deleted_at is null
 and not exists(select 1 from public.opportunities o where o.tenant_id=p_tenant and o.partner_id=p.id and o.deleted_at is null and o.status not in ('ganho','perdido'))
 on conflict do nothing;
 get diagnostics n=row_count; return n+a;
end $$;
create function public.generate_prospects(p_tenant uuid) returns integer language sql security invoker set search_path='' as $$select private.generate_prospects_internal(p_tenant)$$;
revoke all on function private.generate_prospects_internal(uuid),public.generate_prospects(uuid) from public,anon;
grant execute on function private.generate_prospects_internal(uuid),public.generate_prospects(uuid) to authenticated;

-- PLANEJAMENTO: frozen material requirements in inventory base units.
create table public.material_plans (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 order_id uuid not null, material_id uuid not null, unit text not null check(unit in ('kg','m','m2','un','l')),
 planned_qty numeric(18,4) not null check(planned_qty>0),
 planned_cost numeric(18,2) not null check(planned_cost>=0),
 reserved_qty numeric(18,4) not null default 0 check(reserved_qty>=0 and reserved_qty<=planned_qty),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id), deleted_at timestamptz, version integer not null default 1,
 unique(tenant_id,id), unique(tenant_id,order_id,material_id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id)
);
create index plan_material_idx on public.material_plans(tenant_id,material_id);
alter table public.material_plans enable row level security;
revoke all on public.material_plans from anon,authenticated;
grant select on public.material_plans to authenticated;
create policy plan_read on public.material_plans for select to authenticated using(private.can(tenant_id,'stock',false) or private.can(tenant_id,'finance',false));
create trigger a_touch before insert or update on public.material_plans for each row execute function private.touch();
create trigger z_audit after insert or update on public.material_plans for each row execute function private.audit();

create function private.guard_material_unit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.unit<>old.unit and (exists(select 1 from public.material_plans where tenant_id=old.tenant_id and material_id=old.id) or exists(select 1 from public.stock_movements where tenant_id=old.tenant_id and material_id=old.id)) then raise exception 'Unidade de SKU com histórico é imutável'; end if; return new;
end $$;
create trigger b_material_unit before update on public.materials for each row execute function private.guard_material_unit();
revoke all on function private.guard_material_unit() from public;

-- COMPRAS: each automatic shortage produces a draft line, not a real supplier commitment.
alter table public.purchase_items alter column supplier_id drop not null;
alter table public.purchase_items drop constraint purchase_items_status_check;
alter table public.purchase_items add constraint purchase_items_status_check check(status in ('rascunho','aberto','cancelado'));
alter table public.purchase_items add constraint purchase_supplier_guard check(status<>'aberto' or supplier_id is not null);
alter table public.purchase_items add column plan_id uuid;
alter table public.purchase_items add foreign key(tenant_id,plan_id) references public.material_plans(tenant_id,id);
create function private.guard_linked_request() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.purchase_items p where p.tenant_id=old.tenant_id and p.request_id=old.id and p.plan_id is not null)
 and (new.material_id<>old.material_id or new.order_id is distinct from old.order_id or new.quantity<>old.quantity or new.deleted_at is distinct from old.deleted_at) then raise exception 'Requisição automática vinculada ao planejamento'; end if;
 return new;
end $$;
-- A policy rather than a definer current_user check controls writes from clients.
drop policy update_rows on public.purchase_requests;
create policy update_rows on public.purchase_requests for update to authenticated using(private.can(tenant_id,'stock',true) and deleted_at is null and not exists(select 1 from public.purchase_items p where p.tenant_id=purchase_requests.tenant_id and p.request_id=purchase_requests.id and p.plan_id is not null)) with check(private.can(tenant_id,'stock',true));
revoke all on function private.guard_linked_request() from public;
create trigger b_linked_request before update on public.purchase_requests for each row execute function private.guard_linked_request();
create unique index purchase_plan_unique on public.purchase_items(tenant_id,plan_id) where plan_id is not null;
-- Only the system generates linked purchase requirements; only the authorization command issues them.
drop policy insert_rows on public.purchase_items;
create policy insert_rows on public.purchase_items for insert to authenticated with check(private.can(tenant_id,'stock',true) and deleted_at is null and plan_id is null and status='rascunho');
drop policy update_rows on public.purchase_items;
create policy update_rows on public.purchase_items for update to authenticated using(private.can(tenant_id,'stock',true) and deleted_at is null and status='rascunho' and plan_id is null) with check(private.can(tenant_id,'stock',true) and status='rascunho' and plan_id is null);

create function private.plan_approved_order() returns trigger language plpgsql security definer set search_path='' as $$
declare r record; avail numeric; reserve numeric; shortage numeric; pid uuid; rid uuid;
begin
 -- Explicit SKU and dimensional conversion; budget basis kg remains R$/kg.
 if exists(select 1 from public.proposal_lines l left join public.materials m on m.tenant_id=l.tenant_id and m.id=l.material_id
 where l.tenant_id=new.tenant_id and l.proposal_id=new.proposal_id and l.kind='material' and l.deleted_at is null
 and (m.id is null or not m.active or m.deleted_at is not null or not (
 (m.unit='kg' and l.basis in ('kg','perfil_m','chapa_m2')) or (m.unit='m' and l.basis='perfil_m') or
 (m.unit='m2' and l.basis='chapa_m2') or (m.unit in ('un','l') and l.basis='unidade'))))
 then raise exception 'Associe cada material do orçamento a um SKU ativo com unidade compatível'; end if;
 for r in select m.id material_id,m.unit,sum(l.cost) cost,
 ceil(sum((case m.unit when 'kg' then l.net_kg when 'm' then l.quantity*l.length_m when 'm2' then l.quantity*l.length_m*l.width_m else l.quantity end)*(1+l.loss_rate))*case when m.unit='un' then 1 else 10000 end)/case when m.unit='un' then 1 else 10000 end qty
 from public.proposal_lines l join public.materials m on m.tenant_id=l.tenant_id and m.id=l.material_id
 where l.tenant_id=new.tenant_id and l.proposal_id=new.proposal_id and l.kind='material' and l.deleted_at is null group by m.id,m.unit order by m.id
 loop
  perform 1 from public.materials where tenant_id=new.tenant_id and id=r.material_id for update;
  select coalesce(sum(case when kind in ('entrada_compra','ajuste_entrada','devolucao_os') then quantity else -quantity end),0) into avail from public.stock_movements where tenant_id=new.tenant_id and material_id=r.material_id;
  select greatest(0,avail-coalesce(sum(reserved_qty),0)) into avail from public.material_plans where tenant_id=new.tenant_id and material_id=r.material_id;
  reserve:=least(r.qty,avail); shortage:=r.qty-reserve;
  insert into public.material_plans(tenant_id,order_id,material_id,unit,planned_qty,planned_cost,reserved_qty)
  values(new.tenant_id,new.id,r.material_id,r.unit,r.qty,r.cost,reserve) returning id into pid;
  if shortage>0 then
   insert into public.purchase_requests(tenant_id,order_id,material_id,quantity,needed_on,reason)
   values(new.tenant_id,new.id,r.material_id,shortage,new.start_on,'Falta após reserva automática do orçamento aprovado') returning id into rid;
   insert into public.purchase_items(tenant_id,request_id,material_id,order_id,reference,quantity,unit_cost,due_on,status,plan_id)
   values(new.tenant_id,rid,r.material_id,new.id,'OC-'||new.code||'-'||left(pid::text,8),shortage,round(r.cost/r.qty,2),new.start_on,'rascunho',pid);
  end if;
 end loop;
 return new;
end $$;
create trigger c_plan_approved_order after insert on public.work_orders for each row execute function private.plan_approved_order();
revoke all on function private.plan_approved_order() from public;

create function private.authorize_purchase_internal(p_tenant uuid,p_purchase uuid,p_supplier uuid,p_cost numeric,p_due date,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.purchase_items%rowtype;
begin
 perform private.require_role(p_tenant,array['admin','diretor']);
 if p_confirm is distinct from true or p_cost is null or p_cost<0 or p_due is null then raise exception 'Confirme fornecedor, preço e prazo reais'; end if;
 select * into p from public.purchase_items where tenant_id=p_tenant and id=p_purchase and status='rascunho' and deleted_at is null for update;
 if not found then raise exception 'Pedido não está em rascunho'; end if;
 if not exists(select 1 from public.partners where tenant_id=p_tenant and id=p_supplier and kind in ('fornecedor','ambos') and active and deleted_at is null) then raise exception 'Fornecedor inválido'; end if;
 if p.order_id is not null and not exists(select 1 from public.work_orders where tenant_id=p_tenant and id=p.order_id and status in ('planejada','em_execucao','suspensa')) then raise exception 'OS não disponível'; end if;
 update public.purchase_items set status='aberto',supplier_id=p_supplier,unit_cost=p_cost,due_on=p_due where id=p.id;
 if p.request_id is not null then update public.purchase_requests set status='cotacao' where tenant_id=p_tenant and id=p.request_id; end if;
 return p.id;
end $$;
create function public.authorize_purchase(p_tenant uuid,p_purchase uuid,p_supplier uuid,p_cost numeric,p_due date,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$select private.authorize_purchase_internal(p_tenant,p_purchase,p_supplier,p_cost,p_due,p_confirm)$$;
revoke all on function private.authorize_purchase_internal(uuid,uuid,uuid,numeric,date,boolean),public.authorize_purchase(uuid,uuid,uuid,numeric,date,boolean) from public,anon;
grant execute on function private.authorize_purchase_internal(uuid,uuid,uuid,numeric,date,boolean),public.authorize_purchase(uuid,uuid,uuid,numeric,date,boolean) to authenticated;

-- FISCAL: imported purchase document, mapped items and installments, not tax authorization.
create table public.fiscal_profiles (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null unique references public.tenants(id),
 tax_id text not null check(tax_id~'^[0-9A-Z]{14}$'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),deleted_at timestamptz,version integer not null default 1,
 unique(tenant_id,id)
);
alter table public.fiscal_profiles enable row level security;
revoke all on public.fiscal_profiles from anon,authenticated;
grant select,insert,update on public.fiscal_profiles to authenticated;
create policy fiscal_profile_read on public.fiscal_profiles for select to authenticated using(private.can(tenant_id,'finance',false));
create policy fiscal_profile_insert on public.fiscal_profiles for insert to authenticated with check(private.role_for(tenant_id) in ('admin','diretor') and deleted_at is null);
create policy fiscal_profile_update on public.fiscal_profiles for update to authenticated using(private.role_for(tenant_id) in ('admin','diretor') and deleted_at is null) with check(private.role_for(tenant_id) in ('admin','diretor') and deleted_at is null);
create trigger a_touch before insert or update on public.fiscal_profiles for each row execute function private.touch();
create trigger z_audit after insert or update on public.fiscal_profiles for each row execute function private.audit();
create table public.purchase_invoices (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 supplier_id uuid not null, access_key text not null check(access_key~'^[0-9]{44}$'),
 number text not null check(length(trim(number))>0), issued_on date not null, received_on date not null,
 total numeric(18,2) not null check(total>0), inventory_value numeric(18,2) not null check(inventory_value>=0),
 xml_document text not null check(octet_length(xml_document)<=2097152),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid references auth.users(id), deleted_at timestamptz, version integer not null default 1,
 unique(tenant_id,id),unique(tenant_id,access_key),foreign key(tenant_id,supplier_id) references public.partners(tenant_id,id)
);
create table public.purchase_invoice_lines (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.tenants(id),
 invoice_id uuid not null, purchase_id uuid not null, order_id uuid, material_id uuid not null,
 item_number integer not null check(item_number>0), fiscal_code text not null, fiscal_unit text not null,
 fiscal_qty numeric(18,4) not null check(fiscal_qty>0), base_qty numeric(18,4) not null check(base_qty>0),
 unit_cost numeric(18,2) not null check(unit_cost>=0), fiscal_value numeric(18,2) not null check(fiscal_value>=0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), created_by uuid references auth.users(id), deleted_at timestamptz, version integer not null default 1,
 unique(tenant_id,id),unique(tenant_id,invoice_id,item_number),
 foreign key(tenant_id,invoice_id) references public.purchase_invoices(tenant_id,id),
 foreign key(tenant_id,purchase_id) references public.purchase_items(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id)
);
create index invoice_line_purchase_idx on public.purchase_invoice_lines(tenant_id,purchase_id);
create index invoice_line_order_idx on public.purchase_invoice_lines(tenant_id,order_id);
alter table public.stock_movements add column invoice_line_id uuid;
alter table public.stock_movements add foreign key(tenant_id,invoice_line_id) references public.purchase_invoice_lines(tenant_id,id);
create unique index stock_invoice_line_unique on public.stock_movements(tenant_id,invoice_line_id) where invoice_line_id is not null;
alter table public.financial_titles add column purchase_invoice_id uuid;
alter table public.financial_titles add foreign key(tenant_id,purchase_invoice_id) references public.purchase_invoices(tenant_id,id);
create index title_invoice_idx on public.financial_titles(tenant_id,purchase_invoice_id);
-- Deny forged payable links from the generic financial form.
drop policy insert_rows on public.financial_titles;
create policy insert_rows on public.financial_titles for insert to authenticated with check(private.can(tenant_id,'finance',true) and status='ativo' and deleted_at is null and purchase_invoice_id is null);
do $$declare t text;begin foreach t in array array['purchase_invoices','purchase_invoice_lines'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon,authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy invoice_read on public.%I for select to authenticated using(private.can(tenant_id,''finance'',false) or private.can(tenant_id,''stock'',false))',t);
 execute format('create trigger a_touch before insert or update on public.%I for each row execute function private.touch()',t);
 execute format('create trigger z_audit after insert or update on public.%I for each row execute function private.audit()',t);
 end loop;end$$;

-- ESTOQUE: stock writes remain ledger-only, protected by SKU row lock.
-- Ledger valuation uses moving average of the recorded movement values.
create function private.guard_integrated_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare bal numeric; value numeric; held numeric; own numeric; plan public.material_plans%rowtype; il public.purchase_invoice_lines%rowtype;
begin
 perform 1 from public.materials where tenant_id=new.tenant_id and id=new.material_id and active and deleted_at is null for update;
 if not found then raise exception 'Material inválido'; end if;
 select coalesce(sum(case when kind in ('entrada_compra','ajuste_entrada','devolucao_os') then quantity else -quantity end),0),
 coalesce(sum((case when kind in ('entrada_compra','ajuste_entrada','devolucao_os') then 1 else -1 end)*quantity*unit_cost),0)
 into bal,value from public.stock_movements where tenant_id=new.tenant_id and material_id=new.material_id;
 select coalesce(sum(reserved_qty),0) into held from public.material_plans where tenant_id=new.tenant_id and material_id=new.material_id;
 select * into plan from public.material_plans where tenant_id=new.tenant_id and order_id=new.order_id and material_id=new.material_id for update;
 own:=coalesce(plan.reserved_qty,0);
 if new.kind='entrada_compra' then
  select * into il from public.purchase_invoice_lines where tenant_id=new.tenant_id and id=new.invoice_line_id;
  if not found or il.purchase_id is distinct from new.purchase_id or il.material_id<>new.material_id or il.base_qty<>new.quantity or il.unit_cost<>new.unit_cost then raise exception 'Recebimento de compra exige NF vinculada e conferida'; end if;
 elsif new.invoice_line_id is not null then raise exception 'NF somente em entrada de compra';
 elsif new.kind in ('saida_os','ajuste_saida') then
  if new.quantity>bal-held+(case when new.kind='saida_os' then own else 0 end) then raise exception 'Saldo livre insuficiente: material reservado a outra OS'; end if;
  -- Unplanned use is recorded as a variance (not silently omitted).
  if bal<=0 or new.unit_cost<>round(greatest(value,0)/bal,2) then raise exception 'Use o custo médio corrente do estoque'; end if;
 end if;
 return new;
end $$;
create trigger c_integrated_stock before insert on public.stock_movements for each row execute function private.guard_integrated_stock();
revoke all on function private.guard_integrated_stock() from public;
create function private.allocate_stock() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid; used numeric;
begin
 if new.kind='saida_os' then
  update public.material_plans set reserved_qty=greatest(0,reserved_qty-new.quantity) where tenant_id=new.tenant_id and order_id=new.order_id and material_id=new.material_id;
 elsif new.kind='devolucao_os' then
  select coalesce(sum(case kind when 'saida_os' then quantity else -quantity end),0) into used from public.stock_movements where tenant_id=new.tenant_id and material_id=new.material_id and order_id=new.order_id and kind in ('saida_os','devolucao_os');
  update public.material_plans set reserved_qty=least(reserved_qty+new.quantity,greatest(0,planned_qty-used)) where tenant_id=new.tenant_id and order_id=new.order_id and material_id=new.material_id;
 elsif new.kind='entrada_compra' then
  select plan_id into pid from public.purchase_items where tenant_id=new.tenant_id and id=new.purchase_id;
  if pid is not null then
   select coalesce(sum(case s.kind when 'saida_os' then s.quantity else -s.quantity end),0) into used
   from public.material_plans p join public.stock_movements s on s.tenant_id=p.tenant_id and s.order_id=p.order_id and s.material_id=p.material_id
   where p.tenant_id=new.tenant_id and p.id=pid and s.kind in ('saida_os','devolucao_os');
   update public.material_plans p set reserved_qty=least(reserved_qty+new.quantity,greatest(0,planned_qty-used)) where tenant_id=new.tenant_id and id=pid
   and exists(select 1 from public.work_orders o where o.tenant_id=p.tenant_id and o.id=p.order_id and o.status in ('planejada','em_execucao','suspensa'));
  end if;
 end if;
 return new;
end $$;
create trigger c_allocate_stock after insert on public.stock_movements for each row execute function private.allocate_stock();
revoke all on function private.allocate_stock() from public;
create function private.release_order_reservation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('concluida','cancelada') and new.status<>old.status then
  update public.material_plans set reserved_qty=0 where tenant_id=new.tenant_id and order_id=new.id and reserved_qty>0;
 end if; return new;
end $$;
create function private.guard_physical_completion() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='concluida' and old.status<>'concluida' then
  if not exists(select 1 from public.fabrication_orders f where f.tenant_id=new.tenant_id and f.order_id=new.id and f.deleted_at is null and f.status<>'cancelada') then raise exception 'Planeje e valide ao menos uma etapa antes de encerrar a OS'; end if;
  if exists(select 1 from public.fabrication_orders f where f.tenant_id=new.tenant_id and f.order_id=new.id and f.deleted_at is null and f.status<>'cancelada' and (select coalesce(sum(t.processed_qty),0) from public.time_logs t where t.tenant_id=f.tenant_id and t.fabrication_id=f.id and t.status='validado' and t.deleted_at is null)<f.quantity) then raise exception 'Existem quantidades planejadas ainda não validadas'; end if;
 end if; return new;
end $$;
create trigger b_physical_completion before update on public.work_orders for each row execute function private.guard_physical_completion();
revoke all on function private.guard_physical_completion() from public;
create trigger c_release_stock after update on public.work_orders for each row execute function private.release_order_reservation();
revoke all on function private.release_order_reservation() from public;

-- Receive entire document in one transaction, matching quantity in commercial XML to SKU base unit.
-- Supplier document, quantities and installments are explicitly reviewed by finance.
create function private.receive_invoice_internal(p_tenant uuid,p_supplier uuid,p_key text,p_number text,p_issued date,p_received date,p_total numeric,p_xml text,p_lines jsonb,p_installments jsonb,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare inv uuid; rec record; po public.purchase_items%rowtype; item uuid; received numeric; sum_total numeric; inv_value numeric:=0; common_order uuid; mixed boolean:=false; first_line boolean:=true; i integer:=0; xml_doc xml; xkey text; xnumber text; xcnpj text; xdest text; xtotal numeric; xcount integer; xissued text; xitem xml; xqty numeric; xval numeric; xcode text; xunit text;
begin
 perform private.require_role(p_tenant,array['admin','diretor','financeiro']);
 if p_confirm is distinct from true or p_total is null or p_total<=0 or p_total<>round(p_total,2) or p_issued is null or p_received is null or p_received<p_issued or p_key is null or p_key!~'^[0-9]{44}$' or nullif(trim(p_number),'') is null then raise exception 'Confirme documento, data, total e recebimento físico'; end if;
 if p_xml is null or octet_length(p_xml)>2097152 or p_xml~*'<![[:space:]]*(DOCTYPE|ENTITY)' then raise exception 'XML inválido ou acima de 2 MB'; end if;
 if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 500 or jsonb_typeof(p_installments) is distinct from 'array' or jsonb_array_length(p_installments) not between 1 and 120 then raise exception 'Mapeie todos os itens e parcelas'; end if;
 -- Parse independently of the browser; no DTD / non-XML upload.
 xml_doc:=xmlparse(document p_xml);
 select (xpath('string(//*[local-name()="infNFe"]/@Id)',xml_doc))[1]::text,
 (xpath('string(//*[local-name()="ide"]/*[local-name()="nNF"])',xml_doc))[1]::text,
 (xpath('string(//*[local-name()="emit"]/*[local-name()="CNPJ"])',xml_doc))[1]::text,
 (xpath('string(//*[local-name()="dest"]/*[local-name()="CNPJ"])',xml_doc))[1]::text,
 (xpath('string(//*[local-name()="ICMSTot"]/*[local-name()="vNF"])',xml_doc))[1]::text::numeric,
 cardinality(xpath('//*[local-name()="infNFe"]/*[local-name()="det"]',xml_doc)),
 (xpath('string(//*[local-name()="ide"]/*[local-name()="dhEmi"])',xml_doc))[1]::text
 into xkey,xnumber,xcnpj,xdest,xtotal,xcount,xissued;
 if xkey is distinct from 'NFe'||p_key or xnumber is distinct from p_number or xtotal is distinct from p_total or xcount<>jsonb_array_length(p_lines) or substring(xissued,1,10)::date is distinct from p_issued then raise exception 'Cabeçalho ou quantidade de itens diverge do XML'; end if;
 if not exists(select 1 from public.partners where tenant_id=p_tenant and id=p_supplier and kind in ('fornecedor','ambos') and active and deleted_at is null and regexp_replace(upper(coalesce(tax_id,'')),'[^0-9A-Z]','','g')=xcnpj and length(xcnpj)=14) then raise exception 'CNPJ emitente não corresponde ao fornecedor cadastrado'; end if;
 if not exists(select 1 from public.fiscal_profiles where tenant_id=p_tenant and tax_id=xdest and deleted_at is null) then raise exception 'Configure o CNPJ da empresa e confira o destinatário do XML'; end if;
 select sum(amount) into sum_total from jsonb_to_recordset(p_installments) as x(due_on date,amount numeric);
 if sum_total is distinct from p_total or exists(select 1 from jsonb_to_recordset(p_installments) as x(due_on date,amount numeric) where due_on is null or due_on<p_issued or amount is null or amount<=0 or amount<>round(amount,2)) then raise exception 'Parcelas devem somar exatamente o total da NF'; end if;
 -- Global deterministic lock order (SKU first), avoids double receipt and overselling.
 perform m.id from public.materials m where m.tenant_id=p_tenant and m.id in (select q.material_id from public.purchase_items q join jsonb_to_recordset(p_lines) as x(purchase_id uuid) on x.purchase_id=q.id where q.tenant_id=p_tenant) order by m.id for update;
 insert into public.purchase_invoices(tenant_id,supplier_id,access_key,number,issued_on,received_on,total,inventory_value,xml_document) values(p_tenant,p_supplier,p_key,p_number,p_issued,p_received,p_total,0,p_xml) returning id into inv;
 for rec in select * from jsonb_to_recordset(p_lines) as x(item_number integer,purchase_id uuid,fiscal_qty numeric,base_qty numeric,fiscal_code text,fiscal_unit text,fiscal_value numeric) order by purchase_id,item_number loop
  select * into po from public.purchase_items where tenant_id=p_tenant and id=rec.purchase_id and supplier_id=p_supplier and status='aberto' and deleted_at is null for update;
  if not found or rec.item_number is null or rec.item_number<1 or rec.base_qty is null or rec.base_qty<=0 or rec.base_qty<>round(rec.base_qty,4) then raise exception 'Pedido ou quantidade base inválidos'; end if;
  select d into xitem from unnest(xpath('//*[local-name()="infNFe"]/*[local-name()="det"]',xml_doc)) d where (xpath('string(/*/@nItem)',d))[1]::text=rec.item_number::text;
  if not found then raise exception 'Item não localizado no XML'; end if;
  select (xpath('string(//*[local-name()="qCom"])',xitem))[1]::text::numeric,(xpath('string(//*[local-name()="vProd"])',xitem))[1]::text::numeric,(xpath('string(//*[local-name()="cProd"])',xitem))[1]::text,(xpath('string(//*[local-name()="uCom"])',xitem))[1]::text into xqty,xval,xcode,xunit;
  if xqty is distinct from rec.fiscal_qty or xval is distinct from rec.fiscal_value or xcode is distinct from rec.fiscal_code or xunit is distinct from rec.fiscal_unit then raise exception 'Dados fiscais do item divergem do XML'; end if;
  select coalesce(sum(quantity),0) into received from public.stock_movements where tenant_id=p_tenant and purchase_id=po.id and kind='entrada_compra';
  if received+rec.base_qty>po.quantity then raise exception 'Recebimento supera pedido autorizado'; end if;
  insert into public.purchase_invoice_lines(tenant_id,invoice_id,purchase_id,order_id,material_id,item_number,fiscal_code,fiscal_unit,fiscal_qty,base_qty,unit_cost,fiscal_value)
  values(p_tenant,inv,po.id,po.order_id,po.material_id,rec.item_number,rec.fiscal_code,rec.fiscal_unit,rec.fiscal_qty,rec.base_qty,po.unit_cost,rec.fiscal_value) returning id into item;
  insert into public.stock_movements(tenant_id,material_id,purchase_id,invoice_line_id,kind,quantity,unit_cost,moved_on,reference)
  values(p_tenant,po.material_id,po.id,item,'entrada_compra',rec.base_qty,po.unit_cost,p_received,'NF-'||p_key||'-'||rec.item_number);
  inv_value:=inv_value+round(rec.base_qty*po.unit_cost,2);
  if po.request_id is not null and received+rec.base_qty=po.quantity then update public.purchase_requests set status='atendida' where tenant_id=p_tenant and id=po.request_id; end if;
  if first_line then common_order:=po.order_id;first_line:=false;elsif common_order is distinct from po.order_id then mixed:=true;end if;
 end loop;
 update public.purchase_invoices set inventory_value=inv_value where id=inv;
 for rec in select * from jsonb_to_recordset(p_installments) as x(due_on date,amount numeric) loop
  i:=i+1;
  insert into public.financial_titles(tenant_id,order_id,partner_id,purchase_invoice_id,kind,reference,category,competence_on,due_on,issued_on,fiscal_reference,amount)
  values(p_tenant,case when mixed then null else common_order end,p_supplier,inv,'despesa','NF-'||p_key||'-'||i,'Compra de material',p_issued,rec.due_on,p_issued,p_key,rec.amount);
 end loop;
 return inv;
end $$;
create function public.receive_purchase_invoice(p_tenant uuid,p_supplier uuid,p_key text,p_number text,p_issued date,p_received date,p_total numeric,p_xml text,p_lines jsonb,p_installments jsonb,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$select private.receive_invoice_internal(p_tenant,p_supplier,p_key,p_number,p_issued,p_received,p_total,p_xml,p_lines,p_installments,p_confirm)$$;
revoke all on function private.receive_invoice_internal(uuid,uuid,text,text,date,date,numeric,text,jsonb,jsonb,boolean),public.receive_purchase_invoice(uuid,uuid,text,text,date,date,numeric,text,jsonb,jsonb,boolean) from public,anon;
grant execute on function private.receive_invoice_internal(uuid,uuid,text,text,date,date,numeric,text,jsonb,jsonb,boolean),public.receive_purchase_invoice(uuid,uuid,text,text,date,date,numeric,text,jsonb,jsonb,boolean) to authenticated;

-- BI: shared operational and financial read models, independent of UI.
create view public.stock_availability with(security_invoker=true) as
with s as (select tenant_id,material_id,sum(case when kind in ('entrada_compra','ajuste_entrada','devolucao_os') then quantity else -quantity end) qty,
 sum((case when kind in ('entrada_compra','ajuste_entrada','devolucao_os') then 1 else -1 end)*quantity*unit_cost) value from public.stock_movements group by tenant_id,material_id),
 p as (select tenant_id,material_id,sum(reserved_qty) reserved from public.material_plans group by tenant_id,material_id)
select m.tenant_id,m.id,m.sku,m.name,m.unit,coalesce(s.qty,0) balance,coalesce(p.reserved,0) reserved_qty,coalesce(s.qty,0)-coalesce(p.reserved,0) available_qty,
 case when s.qty>0 then round(greatest(s.value,0)/s.qty,2) end average_cost
from public.materials m left join s on s.tenant_id=m.tenant_id and s.material_id=m.id left join p on p.tenant_id=m.tenant_id and p.material_id=m.id
where m.deleted_at is null and private.can(m.tenant_id,'stock',false);
create view public.project_material_control with(security_invoker=true) as
with use_qty as (select tenant_id,order_id,material_id,sum(case kind when 'saida_os' then quantity else -quantity end) used_qty,sum((case kind when 'saida_os' then 1 else -1 end)*quantity*unit_cost) actual_cost from public.stock_movements where kind in ('saida_os','devolucao_os') group by tenant_id,order_id,material_id)
select coalesce(p.tenant_id,u.tenant_id) tenant_id,coalesce(p.id::text,md5(u.order_id::text||u.material_id::text)) id,coalesce(p.order_id,u.order_id) order_id,coalesce(p.material_id,u.material_id) material_id,m.sku,m.name,m.unit,
 coalesce(p.planned_qty,0) planned_qty,coalesce(p.reserved_qty,0) reserved_qty,
 coalesce(u.used_qty,0) used_qty,coalesce(p.planned_qty,0)-coalesce(u.used_qty,0) remaining_qty,coalesce(p.planned_cost,0) planned_cost,coalesce(u.actual_cost,0) actual_cost,
 coalesce(u.actual_cost,0)-coalesce(p.planned_cost,0) cost_variance
from public.material_plans p full join use_qty u on u.tenant_id=p.tenant_id and u.order_id=p.order_id and u.material_id=p.material_id
join public.materials m on m.tenant_id=coalesce(p.tenant_id,u.tenant_id) and m.id=coalesce(p.material_id,u.material_id);
create view public.project_delivery with(security_invoker=true) as
with f as (select tenant_id,order_id,sum(planned_hours) planned,sum(planned_hours*least(progress,1)) earned,
 sum(actual_hours) actual_hours,sum(pending_hours) pending_hours,count(*) stages,count(*) filter(where planned_hours<=0) unweighted
 from public.production_progress where status<>'cancelada' group by tenant_id,order_id),
 d as (select tenant_id,order_id,min(worked_on) first_day,max(worked_on) last_day,count(distinct worked_on) sample_days,sum(machine_hours) machine_hours
 from public.time_logs where status='validado' and deleted_at is null group by tenant_id,order_id)
select o.tenant_id,o.id,o.code,o.title,o.status,o.due_on,coalesce(f.stages,0) stages,coalesce(f.actual_hours,0) actual_hours,coalesce(d.machine_hours,0) machine_hours,coalesce(f.pending_hours,0) pending_hours,
 case when f.planned>0 and f.unweighted=0 then round(f.earned/f.planned,6) end progress,
 case when f.planned>0 and f.unweighted=0 and f.earned>=f.planned then d.last_day
 when f.earned>0 and f.unweighted=0 and d.sample_days>=2 then greatest(current_date,d.last_day)+ceil((f.planned-f.earned)*(d.last_day-d.first_day+1)/f.earned)::integer end forecast_on
from public.work_orders o left join f on f.tenant_id=o.tenant_id and f.order_id=o.id left join d on d.tenant_id=o.tenant_id and d.order_id=o.id
where o.deleted_at is null and private.can(o.tenant_id,'execution',false);
create view public.project_cost_detail with(security_invoker=true) as
with c as(select tenant_id,order_id,sum(labor_cost) labor_cost,sum(machine_cost) machine_cost from public.time_costs group by tenant_id,order_id),
 m as(select tenant_id,order_id,sum(actual_cost) material_cost from public.project_material_control group by tenant_id,order_id)
select o.tenant_id,o.id,o.code,o.title,o.budget_cost,coalesce(c.labor_cost,0) labor_cost,coalesce(c.machine_cost,0) machine_cost,coalesce(m.material_cost,0) material_cost,o.actual_cost,o.cost_variance,o.billed,o.received,o.actual_hours,o.actual_cost_per_kg,
 case when o.actual_hours>0 then round(c.labor_cost/o.actual_hours,2) end labor_hour_cost
from public.order_metrics o left join c on c.tenant_id=o.tenant_id and c.order_id=o.id left join m on m.tenant_id=o.tenant_id and m.order_id=o.id;
-- Accounting integration: balanced *managerial pre-postings*, pending accountant mapping.
-- No presumed fiscal classification or tax credit.
create view public.accounting_prepostings with(security_invoker=true) as
with entries as (select i.tenant_id,i.id,i.access_key reference,i.issued_on as entry_on,null::uuid order_id,'estoque' debit_account,'fornecedores' credit_account,i.inventory_value amount,'NF: valor do pedido' source from public.purchase_invoices i where private.can(i.tenant_id,'finance',false) and i.inventory_value>0
union all select i.tenant_id,i.id,i.access_key,i.issued_on,null,case when i.total>i.inventory_value then 'diferenca_a_classificar' else 'fornecedores' end,case when i.total>i.inventory_value then 'fornecedores' else 'diferenca_a_classificar' end,abs(i.total-i.inventory_value),'NF: diferença pendente de classificação' from public.purchase_invoices i where private.can(i.tenant_id,'finance',false) and i.total<>i.inventory_value
union all select s.tenant_id,s.id,s.reference,s.moved_on,s.order_id,case when s.kind='saida_os' then 'obra_em_andamento' else 'estoque' end,case when s.kind='saida_os' then 'estoque' else 'obra_em_andamento' end,round(s.quantity*s.unit_cost,2),'Consumo/devolução' from public.stock_movements s where private.can(s.tenant_id,'finance',false) and s.kind in ('saida_os','devolucao_os') and s.unit_cost>0
union all select c.tenant_id,c.id,t.id::text,t.worked_on,c.order_id,'obra_em_andamento','apropriacao_mao_de_obra',c.labor_cost,'Horas validadas' from public.time_costs c join public.time_logs t on t.tenant_id=c.tenant_id and t.id=c.log_id where c.labor_cost>0
union all select c.tenant_id,c.id,t.id::text,t.worked_on,c.order_id,'obra_em_andamento','apropriacao_maquinas',c.machine_cost,'Máquinas validadas' from public.time_costs c join public.time_logs t on t.tenant_id=c.tenant_id and t.id=c.log_id where c.machine_cost>0
union all select f.tenant_id,f.id,f.fiscal_reference,f.issued_on,f.order_id,'clientes','receita_a_classificar',f.amount,'Faturamento registrado' from public.financial_titles f where f.kind='receita' and f.status='ativo' and f.issued_on is not null and f.fiscal_reference is not null
union all select s.tenant_id,s.id,s.reference,s.paid_on,f.order_id,case when f.kind='receita' then 'caixa' else 'fornecedores' end,case when f.kind='receita' then 'clientes' else 'caixa' end,s.amount,'Liquidação' from public.settlements s join public.financial_titles f on f.tenant_id=s.tenant_id and f.id=s.title_id where f.status='ativo')
select md5(id::text||source||debit_account||credit_account) entry_id,entries.* from entries;
revoke all on public.stock_availability,public.project_material_control,public.project_delivery,public.project_cost_detail,public.accounting_prepostings from anon,authenticated;
grant select on public.stock_availability,public.project_material_control,public.project_delivery,public.project_cost_detail,public.accounting_prepostings to authenticated;
comment on view public.project_delivery is 'Progresso físico ponderado por horas planejadas; ETA extrapolação em dias corridos com pelo menos dois dias apontados, não compromisso.';
comment on view public.accounting_prepostings is 'Sugestão gerencial de débito/crédito, não livro contábil oficial. Conferência, classificação e exportação para contador obrigatórias.';

-- Lead qualification creates a linked budget draft with explicit commercial assumptions.
create function private.qualify_lead_internal(p_tenant uuid,p_lead uuid,p_code text,p_scope text,p_valid date,p_lead_days integer,p_terms text,p_tax numeric,p_commission numeric,p_margin numeric,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare o public.opportunities%rowtype; result uuid;
begin
 perform private.require_role(p_tenant,array['admin','diretor','comercial']);
 if p_confirm is distinct from true then raise exception 'Confirme o escopo e parâmetros comerciais'; end if;
 select * into o from public.opportunities where tenant_id=p_tenant and id=p_lead and status in ('novo','visita','orcamento','negociacao') and deleted_at is null for update;
 if not found then raise exception 'Oportunidade indisponível'; end if;
 if exists(select 1 from public.proposals where tenant_id=p_tenant and opportunity_id=o.id and deleted_at is null and status<>'cancelada') then raise exception 'Já existe orçamento para esta oportunidade; use revisão'; end if;
 insert into public.proposals(tenant_id,partner_id,opportunity_id,code,title,scope,valid_until,lead_days,payment_terms,tax_rate,commission_rate,margin_rate)
 values(p_tenant,o.partner_id,o.id,p_code,o.title,p_scope,p_valid,p_lead_days,p_terms,p_tax,p_commission,p_margin) returning id into result;
 update public.opportunities set status='orcamento' where id=o.id;
 return result;
end $$;
create function public.qualify_lead(p_tenant uuid,p_lead uuid,p_code text,p_scope text,p_valid date,p_lead_days integer,p_terms text,p_tax numeric,p_commission numeric,p_margin numeric,p_confirm boolean)
returns uuid language sql security invoker set search_path='' as $$select private.qualify_lead_internal(p_tenant,p_lead,p_code,p_scope,p_valid,p_lead_days,p_terms,p_tax,p_commission,p_margin,p_confirm)$$;
revoke all on function private.qualify_lead_internal(uuid,uuid,text,text,date,integer,text,numeric,numeric,numeric,boolean),public.qualify_lead(uuid,uuid,text,text,date,integer,text,numeric,numeric,numeric,boolean) from public,anon;
grant execute on function private.qualify_lead_internal(uuid,uuid,text,text,date,integer,text,numeric,numeric,numeric,boolean),public.qualify_lead(uuid,uuid,text,text,date,integer,text,numeric,numeric,numeric,boolean) to authenticated;

-- Realtime invalidation is only a hint to requery RLS-protected read models, not an authority.
do $$declare t text;begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
  foreach t in array array['opportunities','proposals','work_orders','fabrication_orders','time_logs','time_costs','purchase_requests','purchase_items','stock_movements','material_plans','purchase_invoice_lines','financial_titles','settlements'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t); end if;
  end loop;
 end if;
end $$;
commit;
