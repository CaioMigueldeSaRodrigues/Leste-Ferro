-- Leste Ferro ERP / schema v1. PostgreSQL 15+ / Supabase.
-- All business relationships use composite (tenant_id,id) foreign keys.
begin;
create schema if not exists private;
create schema if not exists analytics;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
grant usage on schema extensions to authenticated;
revoke all on schema private from public;
grant usage on schema private to authenticated;
create table public.tenants (
 id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0),
 slug text not null unique check(slug ~ '^[a-z0-9-]+$'), created_at timestamptz not null default now(),
 deleted_at timestamptz
);
create table public.memberships (
 tenant_id uuid not null references public.tenants(id), user_id uuid not null references auth.users(id),
 role text not null check(role in ('admin','diretor','comercial','engenharia','encarregado','operador','almoxarifado','financeiro','qualidade','sst','campo','manutencao','consulta')),
 created_at timestamptz not null default now(), revoked_at timestamptz, primary key(tenant_id,user_id)
);
alter table public.tenants enable row level security;
alter table public.memberships enable row level security;
revoke all on public.tenants, public.memberships from anon,authenticated;
grant select on public.tenants, public.memberships to authenticated;
create index memberships_user_idx on public.memberships(user_id,tenant_id) where revoked_at is null;
-- Membership provisioning is trusted DBA-only, not user-editable metadata.
create function private.role_for(t uuid) returns text language sql stable security definer
 set search_path='' as $$
 select m.role from public.memberships m join public.tenants x on x.id=m.tenant_id
 where m.tenant_id=t and m.user_id=(select auth.uid()) and m.revoked_at is null and x.deleted_at is null
 $$;
revoke all on function private.role_for(uuid) from public;
grant execute on function private.role_for(uuid) to authenticated;
create function private.can(t uuid, scope text, writing boolean default false) returns boolean
 language sql stable security invoker set search_path='' as $$
 select coalesce(case private.role_for(t)

 when 'admin' then true
 when 'diretor' then true
 when 'comercial' then (case when writing then scope=any(array['commercial','budget']::text[]) else scope=any(array['cadastros','catalog','commercial','budget','projects','operations','maintenance','documents']::text[]) end)
 when 'engenharia' then (case when writing then scope=any(array['budget','projects','planning','documents']::text[]) else scope=any(array['cadastros','catalog','commercial','budget','projects','planning','operations','execution','quality','documents']::text[]) end)
 when 'encarregado' then (case when writing then scope=any(array['planning','execution','field']::text[]) else scope=any(array['cadastros','catalog','operations','planning','execution','field','quality','safety','documents']::text[]) end)
 when 'operador' then (case when writing then scope=any(array['execution']::text[]) else scope=any(array['cadastros','catalog','operations','planning','execution','documents']::text[]) end)
 when 'almoxarifado' then (case when writing then scope=any(array['stock']::text[]) else scope=any(array['cadastros','catalog','operations','stock','documents']::text[]) end)
 when 'financeiro' then (case when writing then scope=any(array['finance','documents']::text[]) else scope=any(array['cadastros','catalog','commercial','budget','operations','execution','stock','finance','maintenance','documents']::text[]) end)
 when 'qualidade' then (case when writing then scope=any(array['quality','documents']::text[]) else scope=any(array['cadastros','catalog','operations','planning','execution','quality','documents']::text[]) end)
 when 'sst' then (case when writing then scope=any(array['safety','documents']::text[]) else scope=any(array['cadastros','operations','safety','documents']::text[]) end)
 when 'campo' then (case when writing then scope=any(array['execution','field']::text[]) else scope=any(array['cadastros','catalog','operations','planning','execution','field','maintenance','safety','documents']::text[]) end)
 when 'manutencao' then (case when writing then scope=any(array['maintenance','field']::text[]) else scope=any(array['cadastros','catalog','operations','maintenance','field','documents']::text[]) end)
 when 'consulta' then (case when writing then scope=any(array[]::text[]) else scope=any(array['cadastros','catalog','operations','planning']::text[]) end)
 else false end,false) $$;
revoke all on function private.can(uuid,text,boolean) from public;
grant execute on function private.can(uuid,text,boolean) to authenticated;
create policy tenant_read on public.tenants for select to authenticated using(private.role_for(id) is not null);
create policy membership_read on public.memberships for select to authenticated using(user_id=(select auth.uid()) and revoked_at is null);
create table public.audit_log (
 id bigint generated always as identity primary key, tenant_id uuid not null references public.tenants(id),
 actor_id uuid references auth.users(id), entity text not null, entity_id uuid, operation text not null,
 occurred_at timestamptz not null default now(), previous_version integer, new_version integer
);
create table public.domain_events (
 id bigint generated always as identity primary key, tenant_id uuid not null references public.tenants(id),
 actor_id uuid references auth.users(id), entity text not null, entity_id uuid, event_type text not null,
 occurred_at timestamptz not null default now(), payload jsonb not null default '{}'::jsonb,
 processed_at timestamptz
);
alter table public.audit_log enable row level security;
alter table public.domain_events enable row level security;
revoke all on public.audit_log,public.domain_events from anon,authenticated;
grant select on public.audit_log,public.domain_events to authenticated;
create policy audit_read on public.audit_log for select to authenticated using(private.role_for(tenant_id) in ('admin','diretor'));
create policy events_read on public.domain_events for select to authenticated using(private.role_for(tenant_id) in ('admin','diretor'));
create index audit_tenant_date on public.audit_log(tenant_id,occurred_at desc);
create index events_pending on public.domain_events(tenant_id,id) where processed_at is null;
create function private.touch() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  new.created_by=auth.uid(); new.created_at=now(); new.updated_at=now(); new.version=1; new.deleted_at=null;
 else
  if new.tenant_id<>old.tenant_id or new.id<>old.id or new.created_by is distinct from old.created_by or new.created_at<>old.created_at then
   raise exception 'Identidade do registro imutável';
  end if;
  new.version=old.version+1; new.updated_at=now();
 end if;
 return new;
end $$;
create function private.audit() returns trigger language plpgsql security definer set search_path='' as $$
declare event_name text;
begin
 insert into public.audit_log(tenant_id,actor_id,entity,entity_id,operation,previous_version,new_version)
 values(new.tenant_id,auth.uid(),tg_table_name,new.id,tg_op,case when tg_op='UPDATE' then old.version end,new.version);
 event_name=tg_table_name||'.'||lower(tg_op);
 -- no confidential business content in the outbox
 insert into public.domain_events(tenant_id,actor_id,entity,entity_id,event_type,payload)
 values(new.tenant_id,auth.uid(),tg_table_name,new.id,event_name,jsonb_build_object('version',new.version));
 return new;
end $$;
revoke all on function private.touch(),private.audit() from public;

-- partners: scope cadastros; normal.
create table public.partners (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 code text not null check (length(trim(code))>0),
 name text not null check (length(trim(name))>0),
 kind text not null default 'cliente' check (kind in ('cliente','fornecedor','ambos')),
 tax_id text,
 contact text,
 email text,
 phone text,
 city text,
 state text,
 payment_terms text,
 active boolean not null default true,
 unique(tenant_id,code)
);
create index partners_tenant_active on public.partners(tenant_id,created_at desc) where deleted_at is null;
alter table public.partners enable row level security;
revoke all on public.partners from anon,authenticated;
grant select on public.partners to authenticated;
create trigger a_touch before insert or update on public.partners for each row execute function private.touch();
create trigger z_audit after insert or update on public.partners for each row execute function private.audit();
create policy read_rows on public.partners for select to authenticated using(deleted_at is null and (private.can(tenant_id,'cadastros',false) or private.can(tenant_id,'cadastros',true)));
grant insert on public.partners to authenticated;
create policy insert_rows on public.partners for insert to authenticated with check(private.can(tenant_id,'cadastros',true) and deleted_at is null);
grant update on public.partners to authenticated;
create policy update_rows on public.partners for update to authenticated using(private.can(tenant_id,'cadastros',true) and deleted_at is null) with check(private.can(tenant_id,'cadastros',true));
-- materials: scope stock; normal.
create table public.materials (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 sku text not null check (length(trim(sku))>0),
 name text not null check (length(trim(name))>0),
 family text not null default 'perfil' check (family in ('perfil','chapa','retalho','consumivel','outro')),
 specification text,
 unit text not null default 'kg' check (unit in ('kg','m','m2','un','l')),
 length_m numeric(18,4) check (length_m >= 0),
 width_m numeric(18,4) check (width_m >= 0),
 kg_per_base numeric(18,4) check (kg_per_base >= 0),
 location text,
 minimum_qty numeric(18,4) not null default 0 check (minimum_qty >= 0),
 active boolean not null default true,
 unique(tenant_id,sku)
);
create index materials_tenant_active on public.materials(tenant_id,created_at desc) where deleted_at is null;
alter table public.materials enable row level security;
revoke all on public.materials from anon,authenticated;
grant select on public.materials to authenticated;
create trigger a_touch before insert or update on public.materials for each row execute function private.touch();
create trigger z_audit after insert or update on public.materials for each row execute function private.audit();
create policy read_rows on public.materials for select to authenticated using(deleted_at is null and (private.can(tenant_id,'catalog',false) or private.can(tenant_id,'stock',true)));
grant insert on public.materials to authenticated;
create policy insert_rows on public.materials for insert to authenticated with check(private.can(tenant_id,'stock',true) and deleted_at is null);
grant update on public.materials to authenticated;
create policy update_rows on public.materials for update to authenticated using(private.can(tenant_id,'stock',true) and deleted_at is null) with check(private.can(tenant_id,'stock',true));
-- services: scope cadastros; normal.
create table public.services (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 code text not null check (length(trim(code))>0),
 name text not null check (length(trim(name))>0),
 description text,
 unit text not null default 'kg' check (unit in ('kg','h','un','m','m2','servico')),
 active boolean not null default true,
 unique(tenant_id,code)
);
create index services_tenant_active on public.services(tenant_id,created_at desc) where deleted_at is null;
alter table public.services enable row level security;
revoke all on public.services from anon,authenticated;
grant select on public.services to authenticated;
create trigger a_touch before insert or update on public.services for each row execute function private.touch();
create trigger z_audit after insert or update on public.services for each row execute function private.audit();
create policy read_rows on public.services for select to authenticated using(deleted_at is null and (private.can(tenant_id,'cadastros',false) or private.can(tenant_id,'cadastros',true)));
grant insert on public.services to authenticated;
create policy insert_rows on public.services for insert to authenticated with check(private.can(tenant_id,'cadastros',true) and deleted_at is null);
grant update on public.services to authenticated;
create policy update_rows on public.services for update to authenticated using(private.can(tenant_id,'cadastros',true) and deleted_at is null) with check(private.can(tenant_id,'cadastros',true));
-- teams: scope cadastros; normal.
create table public.teams (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 name text not null check (length(trim(name))>0),
 leader text,
 description text,
 active boolean not null default true,
 unique(tenant_id,name)
);
create index teams_tenant_active on public.teams(tenant_id,created_at desc) where deleted_at is null;
alter table public.teams enable row level security;
revoke all on public.teams from anon,authenticated;
grant select on public.teams to authenticated;
create trigger a_touch before insert or update on public.teams for each row execute function private.touch();
create trigger z_audit after insert or update on public.teams for each row execute function private.audit();
create policy read_rows on public.teams for select to authenticated using(deleted_at is null and (private.can(tenant_id,'cadastros',false) or private.can(tenant_id,'cadastros',true)));
grant insert on public.teams to authenticated;
create policy insert_rows on public.teams for insert to authenticated with check(private.can(tenant_id,'cadastros',true) and deleted_at is null);
grant update on public.teams to authenticated;
create policy update_rows on public.teams for update to authenticated using(private.can(tenant_id,'cadastros',true) and deleted_at is null) with check(private.can(tenant_id,'cadastros',true));
-- workers: scope cadastros; normal.
create table public.workers (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 team_id uuid,
 code text not null check (length(trim(code))>0),
 name text not null check (length(trim(name))>0),
 job_title text,
 auth_user_id uuid,
 active boolean not null default true,
 foreign key(tenant_id,team_id) references public.teams(tenant_id,id),
 foreign key(tenant_id,auth_user_id) references public.memberships(tenant_id,user_id),
 unique(tenant_id,code)
);
create index workers_tenant_active on public.workers(tenant_id,created_at desc) where deleted_at is null;
create index workers_team_id_idx on public.workers(tenant_id,team_id);
alter table public.workers enable row level security;
revoke all on public.workers from anon,authenticated;
grant select on public.workers to authenticated;
create trigger a_touch before insert or update on public.workers for each row execute function private.touch();
create trigger z_audit after insert or update on public.workers for each row execute function private.audit();
create policy read_rows on public.workers for select to authenticated using(deleted_at is null and (private.can(tenant_id,'cadastros',false) or private.can(tenant_id,'cadastros',true)));
grant insert on public.workers to authenticated;
create policy insert_rows on public.workers for insert to authenticated with check(private.can(tenant_id,'cadastros',true) and deleted_at is null);
grant update on public.workers to authenticated;
create policy update_rows on public.workers for update to authenticated using(private.can(tenant_id,'cadastros',true) and deleted_at is null) with check(private.can(tenant_id,'cadastros',true));
-- equipment: scope cadastros; normal.
create table public.equipment (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 code text not null check (length(trim(code))>0),
 name text not null check (length(trim(name))>0),
 serial text,
 location text,
 status text not null default 'disponivel' check (status in ('disponivel','em_uso','manutencao','inativo')),
 unique(tenant_id,code)
);
create index equipment_tenant_active on public.equipment(tenant_id,created_at desc) where deleted_at is null;
alter table public.equipment enable row level security;
revoke all on public.equipment from anon,authenticated;
grant select on public.equipment to authenticated;
create trigger a_touch before insert or update on public.equipment for each row execute function private.touch();
create trigger z_audit after insert or update on public.equipment for each row execute function private.audit();
create policy read_rows on public.equipment for select to authenticated using(deleted_at is null and (private.can(tenant_id,'cadastros',false) or private.can(tenant_id,'cadastros',true)));
grant insert on public.equipment to authenticated;
create policy insert_rows on public.equipment for insert to authenticated with check(private.can(tenant_id,'cadastros',true) and deleted_at is null);
grant update on public.equipment to authenticated;
create policy update_rows on public.equipment for update to authenticated using(private.can(tenant_id,'cadastros',true) and deleted_at is null) with check(private.can(tenant_id,'cadastros',true));
-- opportunities: scope commercial; normal.
create table public.opportunities (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 partner_id uuid not null,
 title text not null check (length(trim(title))>0),
 scope text,
 service_line text not null default 'estruturas' check (service_line in ('estruturas','montagem','serralheria','reservatorios','containers','cacambas','manutencao','outro')),
 status text not null default 'novo' check (status in ('novo','visita','orcamento','negociacao','ganho','perdido')),
 owner text,
 next_action_on date,
 next_action text,
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id)
);
create index opportunities_tenant_active on public.opportunities(tenant_id,created_at desc) where deleted_at is null;
create index opportunities_partner_id_idx on public.opportunities(tenant_id,partner_id);
alter table public.opportunities enable row level security;
revoke all on public.opportunities from anon,authenticated;
grant select on public.opportunities to authenticated;
create trigger a_touch before insert or update on public.opportunities for each row execute function private.touch();
create trigger z_audit after insert or update on public.opportunities for each row execute function private.audit();
create policy read_rows on public.opportunities for select to authenticated using(deleted_at is null and (private.can(tenant_id,'commercial',false) or private.can(tenant_id,'commercial',true)));
grant insert on public.opportunities to authenticated;
create policy insert_rows on public.opportunities for insert to authenticated with check(private.can(tenant_id,'commercial',true) and deleted_at is null);
grant update on public.opportunities to authenticated;
create policy update_rows on public.opportunities for update to authenticated using(private.can(tenant_id,'commercial',true) and deleted_at is null) with check(private.can(tenant_id,'commercial',true));
-- technical_visits: scope commercial; normal.
create table public.technical_visits (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 opportunity_id uuid not null,
 visited_on date not null,
 location text,
 findings text not null check (length(trim(findings))>0),
 requirements text,
 responsible text,
 foreign key(tenant_id,opportunity_id) references public.opportunities(tenant_id,id)
);
create index technical_visits_tenant_active on public.technical_visits(tenant_id,created_at desc) where deleted_at is null;
create index technical_visits_opportunity_id_idx on public.technical_visits(tenant_id,opportunity_id);
alter table public.technical_visits enable row level security;
revoke all on public.technical_visits from anon,authenticated;
grant select on public.technical_visits to authenticated;
create trigger a_touch before insert or update on public.technical_visits for each row execute function private.touch();
create trigger z_audit after insert or update on public.technical_visits for each row execute function private.audit();
create policy read_rows on public.technical_visits for select to authenticated using(deleted_at is null and (private.can(tenant_id,'commercial',false) or private.can(tenant_id,'commercial',true)));
grant insert on public.technical_visits to authenticated;
create policy insert_rows on public.technical_visits for insert to authenticated with check(private.can(tenant_id,'commercial',true) and deleted_at is null);
grant update on public.technical_visits to authenticated;
create policy update_rows on public.technical_visits for update to authenticated using(private.can(tenant_id,'commercial',true) and deleted_at is null) with check(private.can(tenant_id,'commercial',true));
-- proposals: scope budget; proposal.
create table public.proposals (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 partner_id uuid not null,
 opportunity_id uuid,
 code text not null check (length(trim(code))>0),
 revision integer not null default 1 check(revision>0),
 title text not null check (length(trim(title))>0),
 scope text not null check (length(trim(scope))>0),
 exclusions text,
 valid_until date not null,
 lead_days integer not null check(lead_days>=0),
 payment_terms text not null check (length(trim(payment_terms))>0),
 pricing_method text not null default 'calculado' check (pricing_method in ('calculado','por_kg','por_hora','por_unidade','global')),
 manual_rate numeric(18,2) check (manual_rate>=0),
 billing_qty numeric(18,4) check (billing_qty >= 0),
 tax_rate numeric(9,6) not null check(tax_rate between 0 and 1),
 commission_rate numeric(9,6) not null check(commission_rate between 0 and 1),
 margin_rate numeric(9,6) not null check(margin_rate between 0 and 1),
 status text not null default 'rascunho' check (status in ('rascunho','aprovada','cancelada')),
 approved_at timestamptz,
 approved_by uuid references auth.users(id),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,opportunity_id) references public.opportunities(tenant_id,id),
 unique(tenant_id,code,revision),
 check(tax_rate+commission_rate+margin_rate<1)
);
create index proposals_tenant_active on public.proposals(tenant_id,created_at desc) where deleted_at is null;
create index proposals_partner_id_idx on public.proposals(tenant_id,partner_id);
create index proposals_opportunity_id_idx on public.proposals(tenant_id,opportunity_id);
alter table public.proposals enable row level security;
revoke all on public.proposals from anon,authenticated;
grant select on public.proposals to authenticated;
create trigger a_touch before insert or update on public.proposals for each row execute function private.touch();
create trigger z_audit after insert or update on public.proposals for each row execute function private.audit();
create policy read_rows on public.proposals for select to authenticated using(deleted_at is null and (private.can(tenant_id,'budget',false) or private.can(tenant_id,'budget',true)));
grant insert on public.proposals to authenticated;
create policy insert_rows on public.proposals for insert to authenticated with check(private.can(tenant_id,'budget',true) and status='rascunho' and deleted_at is null);
grant update on public.proposals to authenticated;
create policy update_rows on public.proposals for update to authenticated using(private.can(tenant_id,'budget',true) and deleted_at is null and status='rascunho') with check(private.can(tenant_id,'budget',true) and status='rascunho');
-- proposal_lines: scope budget; line.
create table public.proposal_lines (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 proposal_id uuid not null,
 material_id uuid,
 service_id uuid,
 kind text not null default 'material' check (kind in ('material','mao_de_obra','maquina','extra')),
 description text not null check (length(trim(description))>0),
 basis text not null default 'kg' check (basis in ('kg','perfil_m','chapa_m2','unidade','hora','servico')),
 quantity numeric(18,4) not null check (quantity > 0),
 length_m numeric(18,4) check (length_m >= 0),
 width_m numeric(18,4) check (width_m >= 0),
 kg_per_base numeric(18,4) check (kg_per_base >= 0),
 loss_rate numeric(18,4) not null default 0 check (loss_rate >= 0),
 unit_cost numeric(18,2) not null check (unit_cost>=0),
 net_kg numeric(18,4) generated always as (case when kind<>'material' then 0 when basis='kg' then quantity when basis='perfil_m' then quantity*length_m*kg_per_base when basis='chapa_m2' then quantity*length_m*width_m*kg_per_base when basis='unidade' then quantity*coalesce(kg_per_base,0) else 0 end) stored,
 cost numeric(18,2) generated always as (round(case when kind='material' and basis in ('kg','perfil_m','chapa_m2') then (case basis when 'kg' then quantity when 'perfil_m' then quantity*length_m*kg_per_base else quantity*length_m*width_m*kg_per_base end)*(1+loss_rate)*unit_cost else quantity*(1+loss_rate)*unit_cost end,2)) stored,
 foreign key(tenant_id,proposal_id) references public.proposals(tenant_id,id),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id),
 foreign key(tenant_id,service_id) references public.services(tenant_id,id),
 check((kind='material' and basis in ('kg','perfil_m','chapa_m2','unidade')) or (kind in ('mao_de_obra','maquina') and basis='hora' and loss_rate=0) or (kind='extra' and basis in ('unidade','hora','servico') and loss_rate=0)),
 check(basis<>'perfil_m' or (length_m is not null and length_m>0 and kg_per_base is not null and kg_per_base>0)),
 check(basis<>'chapa_m2' or (length_m is not null and length_m>0 and width_m is not null and width_m>0 and kg_per_base is not null and kg_per_base>0))
);
create index proposal_lines_tenant_active on public.proposal_lines(tenant_id,created_at desc) where deleted_at is null;
create index proposal_lines_proposal_id_idx on public.proposal_lines(tenant_id,proposal_id);
create index proposal_lines_material_id_idx on public.proposal_lines(tenant_id,material_id);
create index proposal_lines_service_id_idx on public.proposal_lines(tenant_id,service_id);
alter table public.proposal_lines enable row level security;
revoke all on public.proposal_lines from anon,authenticated;
grant select on public.proposal_lines to authenticated;
create trigger a_touch before insert or update on public.proposal_lines for each row execute function private.touch();
create trigger z_audit after insert or update on public.proposal_lines for each row execute function private.audit();
create policy read_rows on public.proposal_lines for select to authenticated using(deleted_at is null and (private.can(tenant_id,'budget',false) or private.can(tenant_id,'budget',true)));
grant insert on public.proposal_lines to authenticated;
create policy insert_rows on public.proposal_lines for insert to authenticated with check(private.can(tenant_id,'budget',true) and exists(select 1 from public.proposals p where p.id=proposal_id and p.tenant_id=proposal_lines.tenant_id and p.status='rascunho') and deleted_at is null);
grant update on public.proposal_lines to authenticated;
create policy update_rows on public.proposal_lines for update to authenticated using(private.can(tenant_id,'budget',true) and deleted_at is null and exists(select 1 from public.proposals p where p.id=proposal_id and p.tenant_id=proposal_lines.tenant_id and p.status='rascunho')) with check(private.can(tenant_id,'budget',true) and exists(select 1 from public.proposals p where p.id=proposal_id and p.tenant_id=proposal_lines.tenant_id and p.status='rascunho'));
-- work_orders: scope projects; order.
create table public.work_orders (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 proposal_id uuid not null,
 partner_id uuid not null,
 code text not null check (length(trim(code))>0),
 title text not null check (length(trim(title))>0),
 scope text not null check (length(trim(scope))>0),
 location text,
 team_id uuid,
 start_on date not null,
 due_on date not null,
 target_kg numeric(18,4) not null default 0 check (target_kg >= 0),
 target_hours numeric(18,4) not null default 0 check (target_hours >= 0),
 status text not null default 'planejada' check (status in ('planejada','em_execucao','suspensa','concluida','cancelada')),
 closed_at timestamptz,
 foreign key(tenant_id,proposal_id) references public.proposals(tenant_id,id),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,team_id) references public.teams(tenant_id,id),
 unique(tenant_id,code),
 unique(tenant_id,proposal_id),
 check(due_on>=start_on)
);
create index work_orders_tenant_active on public.work_orders(tenant_id,created_at desc) where deleted_at is null;
create index work_orders_proposal_id_idx on public.work_orders(tenant_id,proposal_id);
create index work_orders_partner_id_idx on public.work_orders(tenant_id,partner_id);
create index work_orders_team_id_idx on public.work_orders(tenant_id,team_id);
alter table public.work_orders enable row level security;
revoke all on public.work_orders from anon,authenticated;
grant select on public.work_orders to authenticated;
create trigger a_touch before insert or update on public.work_orders for each row execute function private.touch();
create trigger z_audit after insert or update on public.work_orders for each row execute function private.audit();
create policy read_rows on public.work_orders for select to authenticated using(deleted_at is null and (private.can(tenant_id,'operations',false) or private.can(tenant_id,'projects',true)));
-- order_baselines: scope finance; readonly.
create table public.order_baselines (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 estimated_cost numeric(18,2) not null check (estimated_cost>=0),
 contract_price numeric(18,2) not null check (contract_price>=0),
 tax_rate numeric(9,6) not null check(tax_rate between 0 and 1),
 commission_rate numeric(9,6) not null check(commission_rate between 0 and 1),
 margin_rate numeric(9,6) not null check(margin_rate between 0 and 1),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 unique(tenant_id,order_id)
);
create index order_baselines_tenant_active on public.order_baselines(tenant_id,created_at desc) where deleted_at is null;
create index order_baselines_order_id_idx on public.order_baselines(tenant_id,order_id);
alter table public.order_baselines enable row level security;
revoke all on public.order_baselines from anon,authenticated;
grant select on public.order_baselines to authenticated;
create trigger a_touch before insert or update on public.order_baselines for each row execute function private.touch();
create trigger z_audit after insert or update on public.order_baselines for each row execute function private.audit();
create policy read_rows on public.order_baselines for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
-- order_changes: scope finance; append.
create table public.order_changes (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 reference text not null check (length(trim(reference))>0),
 description text not null check (length(trim(description))>0),
 price_delta numeric(18,2) not null,
 cost_delta numeric(18,2) not null,
 approved_on date not null,
 evidence text not null check (length(trim(evidence))>0),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 unique(tenant_id,order_id,reference)
);
create index order_changes_tenant_active on public.order_changes(tenant_id,created_at desc) where deleted_at is null;
create index order_changes_order_id_idx on public.order_changes(tenant_id,order_id);
alter table public.order_changes enable row level security;
revoke all on public.order_changes from anon,authenticated;
grant select on public.order_changes to authenticated;
create trigger a_touch before insert or update on public.order_changes for each row execute function private.touch();
create trigger z_audit after insert or update on public.order_changes for each row execute function private.audit();
create policy read_rows on public.order_changes for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
grant insert on public.order_changes to authenticated;
create policy insert_rows on public.order_changes for insert to authenticated with check(private.can(tenant_id,'finance',true) and deleted_at is null);
-- fabrication_orders: scope planning; normal.
create table public.fabrication_orders (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 team_id uuid,
 code text not null check (length(trim(code))>0),
 piece text not null check (length(trim(piece))>0),
 drawing_revision text,
 process text not null default 'corte' check (process in ('corte','dobra','calandragem','soldagem','usinagem','jateamento','pintura','montagem','inspecao','outro')),
 quantity numeric(18,4) not null check (quantity > 0),
 unit text not null default 'kg' check (unit in ('kg','un','m','m2')),
 planned_hours numeric(18,4) not null default 0 check (planned_hours >= 0),
 is_final_release boolean not null default false,
 start_on date not null,
 due_on date not null,
 status text not null default 'fila' check (status in ('fila','em_execucao','bloqueada','concluida','cancelada')),
 block_reason text,
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,team_id) references public.teams(tenant_id,id),
 unique(tenant_id,code),
 check(due_on>=start_on)
);
create index fabrication_orders_tenant_active on public.fabrication_orders(tenant_id,created_at desc) where deleted_at is null;
create index fabrication_orders_order_id_idx on public.fabrication_orders(tenant_id,order_id);
create index fabrication_orders_team_id_idx on public.fabrication_orders(tenant_id,team_id);
alter table public.fabrication_orders enable row level security;
revoke all on public.fabrication_orders from anon,authenticated;
grant select on public.fabrication_orders to authenticated;
create trigger a_touch before insert or update on public.fabrication_orders for each row execute function private.touch();
create trigger z_audit after insert or update on public.fabrication_orders for each row execute function private.audit();
create policy read_rows on public.fabrication_orders for select to authenticated using(deleted_at is null and (private.can(tenant_id,'operations',false) or private.can(tenant_id,'planning',true)));
grant insert on public.fabrication_orders to authenticated;
create policy insert_rows on public.fabrication_orders for insert to authenticated with check(private.can(tenant_id,'planning',true) and deleted_at is null);
grant update on public.fabrication_orders to authenticated;
create policy update_rows on public.fabrication_orders for update to authenticated using(private.can(tenant_id,'planning',true) and deleted_at is null) with check(private.can(tenant_id,'planning',true));
-- time_logs: scope execution; time.
create table public.time_logs (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 fabrication_id uuid not null,
 worker_id uuid not null,
 equipment_id uuid,
 worked_on date not null,
 hours numeric(18,4) not null check (hours > 0),
 machine_hours numeric(18,4) not null default 0 check (machine_hours >= 0),
 processed_qty numeric(18,4) not null default 0 check (processed_qty >= 0),
 final_kg numeric(18,4) not null default 0 check (final_kg >= 0),
 rework_hours numeric(18,4) not null default 0 check (rework_hours >= 0),
 notes text,
 status text not null default 'pendente' check (status in ('pendente','validado')),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,fabrication_id) references public.fabrication_orders(tenant_id,id),
 foreign key(tenant_id,worker_id) references public.workers(tenant_id,id),
 foreign key(tenant_id,equipment_id) references public.equipment(tenant_id,id),
 check(rework_hours<=hours),
 check(machine_hours=0 or equipment_id is not null)
);
create index time_logs_tenant_active on public.time_logs(tenant_id,created_at desc) where deleted_at is null;
create index time_logs_order_id_idx on public.time_logs(tenant_id,order_id);
create index time_logs_fabrication_id_idx on public.time_logs(tenant_id,fabrication_id);
create index time_logs_worker_id_idx on public.time_logs(tenant_id,worker_id);
create index time_logs_equipment_id_idx on public.time_logs(tenant_id,equipment_id);
alter table public.time_logs enable row level security;
revoke all on public.time_logs from anon,authenticated;
grant select on public.time_logs to authenticated;
create trigger a_touch before insert or update on public.time_logs for each row execute function private.touch();
create trigger z_audit after insert or update on public.time_logs for each row execute function private.audit();
create policy read_rows on public.time_logs for select to authenticated using(deleted_at is null and (private.can(tenant_id,'execution',false) or private.can(tenant_id,'execution',true)));
grant insert on public.time_logs to authenticated;
create policy insert_rows on public.time_logs for insert to authenticated with check(private.can(tenant_id,'execution',true) and status='pendente' and created_by=(select auth.uid()) and deleted_at is null);
grant update on public.time_logs to authenticated;
create policy update_rows on public.time_logs for update to authenticated using(private.can(tenant_id,'execution',true) and deleted_at is null and status='pendente' and (created_by=(select auth.uid()) or private.role_for(tenant_id) in ('admin','diretor','encarregado'))) with check(private.can(tenant_id,'execution',true) and status='pendente' and (created_by=(select auth.uid()) or private.role_for(tenant_id) in ('admin','diretor','encarregado')));
-- cost_rates: scope finance; normal.
create table public.cost_rates (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 worker_id uuid,
 equipment_id uuid,
 hourly_cost numeric(18,2) not null check (hourly_cost>=0),
 effective_on date not null,
 foreign key(tenant_id,worker_id) references public.workers(tenant_id,id),
 foreign key(tenant_id,equipment_id) references public.equipment(tenant_id,id),
 check((worker_id is null)<>(equipment_id is null)),
 unique(tenant_id,worker_id,effective_on),
 unique(tenant_id,equipment_id,effective_on)
);
create index cost_rates_tenant_active on public.cost_rates(tenant_id,created_at desc) where deleted_at is null;
create index cost_rates_worker_id_idx on public.cost_rates(tenant_id,worker_id);
create index cost_rates_equipment_id_idx on public.cost_rates(tenant_id,equipment_id);
alter table public.cost_rates enable row level security;
revoke all on public.cost_rates from anon,authenticated;
grant select on public.cost_rates to authenticated;
create trigger a_touch before insert or update on public.cost_rates for each row execute function private.touch();
create trigger z_audit after insert or update on public.cost_rates for each row execute function private.audit();
create policy read_rows on public.cost_rates for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
grant insert on public.cost_rates to authenticated;
create policy insert_rows on public.cost_rates for insert to authenticated with check(private.can(tenant_id,'finance',true) and deleted_at is null);
grant update on public.cost_rates to authenticated;
create policy update_rows on public.cost_rates for update to authenticated using(private.can(tenant_id,'finance',true) and deleted_at is null) with check(private.can(tenant_id,'finance',true));
-- time_costs: scope finance; readonly.
create table public.time_costs (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 log_id uuid not null,
 order_id uuid not null,
 labor_cost numeric(18,2) not null check (labor_cost>=0),
 machine_cost numeric(18,2) not null check (machine_cost>=0),
 foreign key(tenant_id,log_id) references public.time_logs(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 unique(tenant_id,log_id)
);
create index time_costs_tenant_active on public.time_costs(tenant_id,created_at desc) where deleted_at is null;
create index time_costs_log_id_idx on public.time_costs(tenant_id,log_id);
create index time_costs_order_id_idx on public.time_costs(tenant_id,order_id);
alter table public.time_costs enable row level security;
revoke all on public.time_costs from anon,authenticated;
grant select on public.time_costs to authenticated;
create trigger a_touch before insert or update on public.time_costs for each row execute function private.touch();
create trigger z_audit after insert or update on public.time_costs for each row execute function private.audit();
create policy read_rows on public.time_costs for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
-- purchase_requests: scope stock; normal.
create table public.purchase_requests (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid,
 material_id uuid not null,
 quantity numeric(18,4) not null check (quantity > 0),
 needed_on date,
 reason text,
 status text not null default 'solicitada' check (status in ('solicitada','cotacao','atendida','cancelada')),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id)
);
create index purchase_requests_tenant_active on public.purchase_requests(tenant_id,created_at desc) where deleted_at is null;
create index purchase_requests_order_id_idx on public.purchase_requests(tenant_id,order_id);
create index purchase_requests_material_id_idx on public.purchase_requests(tenant_id,material_id);
alter table public.purchase_requests enable row level security;
revoke all on public.purchase_requests from anon,authenticated;
grant select on public.purchase_requests to authenticated;
create trigger a_touch before insert or update on public.purchase_requests for each row execute function private.touch();
create trigger z_audit after insert or update on public.purchase_requests for each row execute function private.audit();
create policy read_rows on public.purchase_requests for select to authenticated using(deleted_at is null and (private.can(tenant_id,'stock',false) or private.can(tenant_id,'stock',true)));
grant insert on public.purchase_requests to authenticated;
create policy insert_rows on public.purchase_requests for insert to authenticated with check(private.can(tenant_id,'stock',true) and deleted_at is null);
grant update on public.purchase_requests to authenticated;
create policy update_rows on public.purchase_requests for update to authenticated using(private.can(tenant_id,'stock',true) and deleted_at is null) with check(private.can(tenant_id,'stock',true));
-- purchase_items: scope stock; purchase.
create table public.purchase_items (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 request_id uuid,
 supplier_id uuid not null,
 material_id uuid not null,
 order_id uuid,
 reference text not null check (length(trim(reference))>0),
 quantity numeric(18,4) not null check (quantity > 0),
 unit_cost numeric(18,2) not null check (unit_cost>=0),
 due_on date,
 status text not null default 'aberto' check (status in ('aberto','cancelado')),
 foreign key(tenant_id,request_id) references public.purchase_requests(tenant_id,id),
 foreign key(tenant_id,supplier_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id)
);
create index purchase_items_tenant_active on public.purchase_items(tenant_id,created_at desc) where deleted_at is null;
create index purchase_items_request_id_idx on public.purchase_items(tenant_id,request_id);
create index purchase_items_supplier_id_idx on public.purchase_items(tenant_id,supplier_id);
create index purchase_items_material_id_idx on public.purchase_items(tenant_id,material_id);
create index purchase_items_order_id_idx on public.purchase_items(tenant_id,order_id);
alter table public.purchase_items enable row level security;
revoke all on public.purchase_items from anon,authenticated;
grant select on public.purchase_items to authenticated;
create trigger a_touch before insert or update on public.purchase_items for each row execute function private.touch();
create trigger z_audit after insert or update on public.purchase_items for each row execute function private.audit();
create policy read_rows on public.purchase_items for select to authenticated using(deleted_at is null and (private.can(tenant_id,'stock',false) or private.can(tenant_id,'stock',true)));
grant insert on public.purchase_items to authenticated;
create policy insert_rows on public.purchase_items for insert to authenticated with check(private.can(tenant_id,'stock',true) and deleted_at is null);
grant update on public.purchase_items to authenticated;
create policy update_rows on public.purchase_items for update to authenticated using(private.can(tenant_id,'stock',true) and deleted_at is null and status='aberto') with check(private.can(tenant_id,'stock',true));
-- stock_movements: scope stock; readonly.
create table public.stock_movements (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 material_id uuid not null,
 order_id uuid,
 purchase_id uuid,
 kind text not null default 'entrada_compra' check (kind in ('entrada_compra','saida_os','devolucao_os','ajuste_entrada','ajuste_saida')),
 quantity numeric(18,4) not null check (quantity > 0),
 unit_cost numeric(18,2) not null check (unit_cost>=0),
 moved_on date not null,
 lot text,
 reference text not null check (length(trim(reference))>0),
 foreign key(tenant_id,material_id) references public.materials(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,purchase_id) references public.purchase_items(tenant_id,id)
);
create index stock_movements_tenant_active on public.stock_movements(tenant_id,created_at desc) where deleted_at is null;
create index stock_movements_material_id_idx on public.stock_movements(tenant_id,material_id);
create index stock_movements_order_id_idx on public.stock_movements(tenant_id,order_id);
create index stock_movements_purchase_id_idx on public.stock_movements(tenant_id,purchase_id);
alter table public.stock_movements enable row level security;
revoke all on public.stock_movements from anon,authenticated;
grant select on public.stock_movements to authenticated;
create trigger a_touch before insert or update on public.stock_movements for each row execute function private.touch();
create trigger z_audit after insert or update on public.stock_movements for each row execute function private.audit();
create policy read_rows on public.stock_movements for select to authenticated using(deleted_at is null and (private.can(tenant_id,'stock',false) or private.can(tenant_id,'stock',true)));
-- contracts: scope maintenance; normal.
create table public.contracts (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 partner_id uuid not null,
 code text not null check (length(trim(code))>0),
 scope text not null check (length(trim(scope))>0),
 starts_on date not null,
 ends_on date not null,
 billing text not null default 'mensal' check (billing in ('mensal','por_ativo','por_evento','global')),
 agreed_value numeric(18,2) not null check (agreed_value>=0),
 interval_days integer check(interval_days>0),
 sla text,
 contract_reference text not null check (length(trim(contract_reference))>0),
 status text not null default 'negociacao' check (status in ('negociacao','ativo','encerrado','suspenso')),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 unique(tenant_id,code),
 check(ends_on>=starts_on)
);
create index contracts_tenant_active on public.contracts(tenant_id,created_at desc) where deleted_at is null;
create index contracts_partner_id_idx on public.contracts(tenant_id,partner_id);
alter table public.contracts enable row level security;
revoke all on public.contracts from anon,authenticated;
grant select on public.contracts to authenticated;
create trigger a_touch before insert or update on public.contracts for each row execute function private.touch();
create trigger z_audit after insert or update on public.contracts for each row execute function private.audit();
create policy read_rows on public.contracts for select to authenticated using(deleted_at is null and (private.can(tenant_id,'maintenance',false) or private.can(tenant_id,'maintenance',true)));
grant insert on public.contracts to authenticated;
create policy insert_rows on public.contracts for insert to authenticated with check(private.can(tenant_id,'maintenance',true) and deleted_at is null);
grant update on public.contracts to authenticated;
create policy update_rows on public.contracts for update to authenticated using(private.can(tenant_id,'maintenance',true) and deleted_at is null) with check(private.can(tenant_id,'maintenance',true));
-- assets: scope maintenance; normal.
create table public.assets (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 partner_id uuid not null,
 contract_id uuid,
 code text not null check (length(trim(code))>0),
 kind text not null default 'roll_on' check (kind in ('roll_on','poli','basculante','tampa','contentor','container','equipamento','outro')),
 serial text,
 location text,
 next_service_on date,
 status text not null default 'operacao' check (status in ('operacao','aguardando','manutencao','inativo')),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,contract_id) references public.contracts(tenant_id,id),
 unique(tenant_id,code)
);
create index assets_tenant_active on public.assets(tenant_id,created_at desc) where deleted_at is null;
create index assets_partner_id_idx on public.assets(tenant_id,partner_id);
create index assets_contract_id_idx on public.assets(tenant_id,contract_id);
alter table public.assets enable row level security;
revoke all on public.assets from anon,authenticated;
grant select on public.assets to authenticated;
create trigger a_touch before insert or update on public.assets for each row execute function private.touch();
create trigger z_audit after insert or update on public.assets for each row execute function private.audit();
create policy read_rows on public.assets for select to authenticated using(deleted_at is null and (private.can(tenant_id,'maintenance',false) or private.can(tenant_id,'maintenance',true)));
grant insert on public.assets to authenticated;
create policy insert_rows on public.assets for insert to authenticated with check(private.can(tenant_id,'maintenance',true) and deleted_at is null);
grant update on public.assets to authenticated;
create policy update_rows on public.assets for update to authenticated using(private.can(tenant_id,'maintenance',true) and deleted_at is null) with check(private.can(tenant_id,'maintenance',true));
-- maintenance_jobs: scope maintenance; normal.
create table public.maintenance_jobs (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 asset_id uuid not null,
 order_id uuid not null,
 kind text not null default 'preventiva' check (kind in ('preventiva','corretiva','reforma','inspecao')),
 received_on date not null,
 due_on date,
 delivered_on date,
 initial_condition text not null check (length(trim(initial_condition))>0),
 work_done text,
 acceptance text,
 status text not null default 'recebida' check (status in ('recebida','em_reparo','aguardando_aceite','concluida','cancelada')),
 foreign key(tenant_id,asset_id) references public.assets(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 check(status<>'concluida' or (delivered_on is not null and acceptance is not null and length(trim(acceptance))>0))
);
create index maintenance_jobs_tenant_active on public.maintenance_jobs(tenant_id,created_at desc) where deleted_at is null;
create index maintenance_jobs_asset_id_idx on public.maintenance_jobs(tenant_id,asset_id);
create index maintenance_jobs_order_id_idx on public.maintenance_jobs(tenant_id,order_id);
alter table public.maintenance_jobs enable row level security;
revoke all on public.maintenance_jobs from anon,authenticated;
grant select on public.maintenance_jobs to authenticated;
create trigger a_touch before insert or update on public.maintenance_jobs for each row execute function private.touch();
create trigger z_audit after insert or update on public.maintenance_jobs for each row execute function private.audit();
create policy read_rows on public.maintenance_jobs for select to authenticated using(deleted_at is null and (private.can(tenant_id,'maintenance',false) or private.can(tenant_id,'maintenance',true)));
grant insert on public.maintenance_jobs to authenticated;
create policy insert_rows on public.maintenance_jobs for insert to authenticated with check(private.can(tenant_id,'maintenance',true) and deleted_at is null);
grant update on public.maintenance_jobs to authenticated;
create policy update_rows on public.maintenance_jobs for update to authenticated using(private.can(tenant_id,'maintenance',true) and deleted_at is null) with check(private.can(tenant_id,'maintenance',true));
-- field_diaries: scope field; normal.
create table public.field_diaries (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 team_id uuid,
 day date not null,
 location text not null check (length(trim(location))>0),
 weather text,
 work_done text not null check (length(trim(work_done))>0),
 incidents text,
 permit_reference text,
 latitude numeric(9,6) check(latitude between -90 and 90),
 longitude numeric(9,6) check(longitude between -180 and 180),
 client_acceptance text,
 status text not null default 'rascunho' check (status in ('rascunho','enviado','aceito')),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,team_id) references public.teams(tenant_id,id),
 check(status<>'aceito' or nullif(trim(client_acceptance),'') is not null)
);
create index field_diaries_tenant_active on public.field_diaries(tenant_id,created_at desc) where deleted_at is null;
create index field_diaries_order_id_idx on public.field_diaries(tenant_id,order_id);
create index field_diaries_team_id_idx on public.field_diaries(tenant_id,team_id);
alter table public.field_diaries enable row level security;
revoke all on public.field_diaries from anon,authenticated;
grant select on public.field_diaries to authenticated;
create trigger a_touch before insert or update on public.field_diaries for each row execute function private.touch();
create trigger z_audit after insert or update on public.field_diaries for each row execute function private.audit();
create policy read_rows on public.field_diaries for select to authenticated using(deleted_at is null and (private.can(tenant_id,'field',false) or private.can(tenant_id,'field',true)));
grant insert on public.field_diaries to authenticated;
create policy insert_rows on public.field_diaries for insert to authenticated with check(private.can(tenant_id,'field',true) and deleted_at is null);
grant update on public.field_diaries to authenticated;
create policy update_rows on public.field_diaries for update to authenticated using(private.can(tenant_id,'field',true) and deleted_at is null) with check(private.can(tenant_id,'field',true));
-- field_checklists: scope field; normal.
create table public.field_checklists (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 diary_id uuid,
 item text not null check (length(trim(item))>0),
 result text not null default 'pendente' check (result in ('pendente','conforme','nao_conforme','nao_aplicavel')),
 evidence text,
 responsible text,
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,diary_id) references public.field_diaries(tenant_id,id)
);
create index field_checklists_tenant_active on public.field_checklists(tenant_id,created_at desc) where deleted_at is null;
create index field_checklists_order_id_idx on public.field_checklists(tenant_id,order_id);
create index field_checklists_diary_id_idx on public.field_checklists(tenant_id,diary_id);
alter table public.field_checklists enable row level security;
revoke all on public.field_checklists from anon,authenticated;
grant select on public.field_checklists to authenticated;
create trigger a_touch before insert or update on public.field_checklists for each row execute function private.touch();
create trigger z_audit after insert or update on public.field_checklists for each row execute function private.audit();
create policy read_rows on public.field_checklists for select to authenticated using(deleted_at is null and (private.can(tenant_id,'field',false) or private.can(tenant_id,'field',true)));
grant insert on public.field_checklists to authenticated;
create policy insert_rows on public.field_checklists for insert to authenticated with check(private.can(tenant_id,'field',true) and deleted_at is null);
grant update on public.field_checklists to authenticated;
create policy update_rows on public.field_checklists for update to authenticated using(private.can(tenant_id,'field',true) and deleted_at is null) with check(private.can(tenant_id,'field',true));
-- measurements: scope finance; measurement.
create table public.measurements (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 reference text not null check (length(trim(reference))>0),
 measured_on date not null,
 description text not null check (length(trim(description))>0),
 unit text not null default 'kg' check (unit in ('kg','h','un','m','m2','servico')),
 quantity numeric(18,4) not null check (quantity > 0),
 unit_price numeric(18,2) not null check (unit_price>=0),
 amount numeric(18,2) generated always as (round(quantity*unit_price,2)) stored,
 acceptance text,
 status text not null default 'rascunho' check (status in ('rascunho','aprovada','cancelada')),
 approved_at timestamptz,
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 unique(tenant_id,order_id,reference)
);
create index measurements_tenant_active on public.measurements(tenant_id,created_at desc) where deleted_at is null;
create index measurements_order_id_idx on public.measurements(tenant_id,order_id);
alter table public.measurements enable row level security;
revoke all on public.measurements from anon,authenticated;
grant select on public.measurements to authenticated;
create trigger a_touch before insert or update on public.measurements for each row execute function private.touch();
create trigger z_audit after insert or update on public.measurements for each row execute function private.audit();
create policy read_rows on public.measurements for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
grant insert on public.measurements to authenticated;
create policy insert_rows on public.measurements for insert to authenticated with check(private.can(tenant_id,'finance',true) and status='rascunho' and deleted_at is null);
grant update on public.measurements to authenticated;
create policy update_rows on public.measurements for update to authenticated using(private.can(tenant_id,'finance',true) and deleted_at is null and status='rascunho') with check(private.can(tenant_id,'finance',true) and status='rascunho');
-- financial_titles: scope finance; title.
create table public.financial_titles (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid,
 partner_id uuid not null,
 measurement_id uuid,
 kind text not null default 'receita' check (kind in ('receita','despesa')),
 reference text not null check (length(trim(reference))>0),
 category text not null check (length(trim(category))>0),
 competence_on date not null,
 due_on date not null,
 issued_on date,
 fiscal_reference text,
 amount numeric(18,2) not null check (amount>=0),
 status text not null default 'ativo' check (status in ('ativo','cancelado')),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,measurement_id) references public.measurements(tenant_id,id),
 unique(tenant_id,reference),
 check(amount>0),
 check(measurement_id is null or (kind='receita' and order_id is not null))
);
create index financial_titles_tenant_active on public.financial_titles(tenant_id,created_at desc) where deleted_at is null;
create index financial_titles_order_id_idx on public.financial_titles(tenant_id,order_id);
create index financial_titles_partner_id_idx on public.financial_titles(tenant_id,partner_id);
create index financial_titles_measurement_id_idx on public.financial_titles(tenant_id,measurement_id);
alter table public.financial_titles enable row level security;
revoke all on public.financial_titles from anon,authenticated;
grant select on public.financial_titles to authenticated;
create trigger a_touch before insert or update on public.financial_titles for each row execute function private.touch();
create trigger z_audit after insert or update on public.financial_titles for each row execute function private.audit();
create policy read_rows on public.financial_titles for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
grant insert on public.financial_titles to authenticated;
create policy insert_rows on public.financial_titles for insert to authenticated with check(private.can(tenant_id,'finance',true) and status='ativo' and deleted_at is null);
-- settlements: scope finance; readonly.
create table public.settlements (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 title_id uuid not null,
 amount numeric(18,2) not null check (amount>=0),
 paid_on date not null,
 method text not null check (length(trim(method))>0),
 reference text not null check (length(trim(reference))>0),
 foreign key(tenant_id,title_id) references public.financial_titles(tenant_id,id),
 check(amount>0),
 unique(tenant_id,title_id,reference)
);
create index settlements_tenant_active on public.settlements(tenant_id,created_at desc) where deleted_at is null;
create index settlements_title_id_idx on public.settlements(tenant_id,title_id);
alter table public.settlements enable row level security;
revoke all on public.settlements from anon,authenticated;
grant select on public.settlements to authenticated;
create trigger a_touch before insert or update on public.settlements for each row execute function private.touch();
create trigger z_audit after insert or update on public.settlements for each row execute function private.audit();
create policy read_rows on public.settlements for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
-- other_costs: scope finance; append.
create table public.other_costs (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 competence_on date not null,
 category text not null check (length(trim(category))>0),
 description text not null check (length(trim(description))>0),
 reference text not null check (length(trim(reference))>0),
 amount numeric(18,2) not null check (amount>=0),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 unique(tenant_id,order_id,reference)
);
create index other_costs_tenant_active on public.other_costs(tenant_id,created_at desc) where deleted_at is null;
create index other_costs_order_id_idx on public.other_costs(tenant_id,order_id);
alter table public.other_costs enable row level security;
revoke all on public.other_costs from anon,authenticated;
grant select on public.other_costs to authenticated;
create trigger a_touch before insert or update on public.other_costs for each row execute function private.touch();
create trigger z_audit after insert or update on public.other_costs for each row execute function private.audit();
create policy read_rows on public.other_costs for select to authenticated using(deleted_at is null and (private.can(tenant_id,'finance',false) or private.can(tenant_id,'finance',true)));
grant insert on public.other_costs to authenticated;
create policy insert_rows on public.other_costs for insert to authenticated with check(private.can(tenant_id,'finance',true) and deleted_at is null);
-- inspections: scope quality; normal.
create table public.inspections (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 fabrication_id uuid,
 inspected_on date not null,
 item text not null check (length(trim(item))>0),
 criterion_reference text not null check (length(trim(criterion_reference))>0),
 inspector text not null check (length(trim(inspector))>0),
 result text not null default 'pendente' check (result in ('pendente','conforme','nao_conforme')),
 evidence text,
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,fabrication_id) references public.fabrication_orders(tenant_id,id)
);
create index inspections_tenant_active on public.inspections(tenant_id,created_at desc) where deleted_at is null;
create index inspections_order_id_idx on public.inspections(tenant_id,order_id);
create index inspections_fabrication_id_idx on public.inspections(tenant_id,fabrication_id);
alter table public.inspections enable row level security;
revoke all on public.inspections from anon,authenticated;
grant select on public.inspections to authenticated;
create trigger a_touch before insert or update on public.inspections for each row execute function private.touch();
create trigger z_audit after insert or update on public.inspections for each row execute function private.audit();
create policy read_rows on public.inspections for select to authenticated using(deleted_at is null and (private.can(tenant_id,'quality',false) or private.can(tenant_id,'quality',true)));
grant insert on public.inspections to authenticated;
create policy insert_rows on public.inspections for insert to authenticated with check(private.can(tenant_id,'quality',true) and deleted_at is null);
grant update on public.inspections to authenticated;
create policy update_rows on public.inspections for update to authenticated using(private.can(tenant_id,'quality',true) and deleted_at is null) with check(private.can(tenant_id,'quality',true));
-- nonconformities: scope quality; normal.
create table public.nonconformities (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 order_id uuid not null,
 inspection_id uuid,
 description text not null check (length(trim(description))>0),
 root_cause text,
 corrective_action text,
 responsible text,
 due_on date,
 status text not null default 'aberta' check (status in ('aberta','tratamento','encerrada')),
 closure_evidence text,
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,inspection_id) references public.inspections(tenant_id,id),
 check(status<>'encerrada' or nullif(trim(closure_evidence),'') is not null)
);
create index nonconformities_tenant_active on public.nonconformities(tenant_id,created_at desc) where deleted_at is null;
create index nonconformities_order_id_idx on public.nonconformities(tenant_id,order_id);
create index nonconformities_inspection_id_idx on public.nonconformities(tenant_id,inspection_id);
alter table public.nonconformities enable row level security;
revoke all on public.nonconformities from anon,authenticated;
grant select on public.nonconformities to authenticated;
create trigger a_touch before insert or update on public.nonconformities for each row execute function private.touch();
create trigger z_audit after insert or update on public.nonconformities for each row execute function private.audit();
create policy read_rows on public.nonconformities for select to authenticated using(deleted_at is null and (private.can(tenant_id,'quality',false) or private.can(tenant_id,'quality',true)));
grant insert on public.nonconformities to authenticated;
create policy insert_rows on public.nonconformities for insert to authenticated with check(private.can(tenant_id,'quality',true) and deleted_at is null);
grant update on public.nonconformities to authenticated;
create policy update_rows on public.nonconformities for update to authenticated using(private.can(tenant_id,'quality',true) and deleted_at is null) with check(private.can(tenant_id,'quality',true));
-- safety_records: scope safety; normal.
create table public.safety_records (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 worker_id uuid,
 order_id uuid,
 kind text not null default 'treinamento' check (kind in ('treinamento','epi','apr','pt','certificado','outro')),
 requirement text not null check (length(trim(requirement))>0),
 reference text not null check (length(trim(reference))>0),
 issued_on date not null,
 expires_on date,
 responsible text not null check (length(trim(responsible))>0),
 status text not null default 'pendente' check (status in ('pendente','verificado','revogado')),
 foreign key(tenant_id,worker_id) references public.workers(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 check(expires_on is null or expires_on>=issued_on)
);
create index safety_records_tenant_active on public.safety_records(tenant_id,created_at desc) where deleted_at is null;
create index safety_records_worker_id_idx on public.safety_records(tenant_id,worker_id);
create index safety_records_order_id_idx on public.safety_records(tenant_id,order_id);
alter table public.safety_records enable row level security;
revoke all on public.safety_records from anon,authenticated;
grant select on public.safety_records to authenticated;
create trigger a_touch before insert or update on public.safety_records for each row execute function private.touch();
create trigger z_audit after insert or update on public.safety_records for each row execute function private.audit();
create policy read_rows on public.safety_records for select to authenticated using(deleted_at is null and (private.can(tenant_id,'safety',false) or private.can(tenant_id,'safety',true)));
grant insert on public.safety_records to authenticated;
create policy insert_rows on public.safety_records for insert to authenticated with check(private.can(tenant_id,'safety',true) and deleted_at is null);
grant update on public.safety_records to authenticated;
create policy update_rows on public.safety_records for update to authenticated using(private.can(tenant_id,'safety',true) and deleted_at is null) with check(private.can(tenant_id,'safety',true));
-- documents: scope documents; document.
create table public.documents (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 partner_id uuid,
 order_id uuid,
 asset_id uuid,
 visit_id uuid,
 diary_id uuid,
 title text not null check (length(trim(title))>0),
 scope text not null default 'cadastros' check (scope in ('cadastros','commercial','budget','projects','planning','execution','stock','maintenance','field','finance','quality','safety','documents')),
 category text not null check (length(trim(category))>0),
 storage_path text,
 source_ref text,
 document_date date,
 index_revision integer not null default 1 check(index_revision>0),
 foreign key(tenant_id,partner_id) references public.partners(tenant_id,id),
 foreign key(tenant_id,order_id) references public.work_orders(tenant_id,id),
 foreign key(tenant_id,asset_id) references public.assets(tenant_id,id),
 foreign key(tenant_id,visit_id) references public.technical_visits(tenant_id,id),
 foreign key(tenant_id,diary_id) references public.field_diaries(tenant_id,id)
);
create index documents_tenant_active on public.documents(tenant_id,created_at desc) where deleted_at is null;
create index documents_partner_id_idx on public.documents(tenant_id,partner_id);
create index documents_order_id_idx on public.documents(tenant_id,order_id);
create index documents_asset_id_idx on public.documents(tenant_id,asset_id);
create index documents_visit_id_idx on public.documents(tenant_id,visit_id);
create index documents_diary_id_idx on public.documents(tenant_id,diary_id);
alter table public.documents enable row level security;
revoke all on public.documents from anon,authenticated;
grant select on public.documents to authenticated;
create trigger a_touch before insert or update on public.documents for each row execute function private.touch();
create trigger z_audit after insert or update on public.documents for each row execute function private.audit();
create policy read_rows on public.documents for select to authenticated using(deleted_at is null and private.can(tenant_id,scope,false));
grant insert on public.documents to authenticated;
create policy insert_rows on public.documents for insert to authenticated with check(private.can(tenant_id,scope,true) and deleted_at is null);
grant update on public.documents to authenticated;
create policy update_rows on public.documents for update to authenticated using(private.can(tenant_id,scope,true) and deleted_at is null) with check(private.can(tenant_id,scope,true));
-- document_chunks: scope documents; chunk.
create table public.document_chunks (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 document_id uuid not null,
 chunk_no integer not null check(chunk_no>=0),
 body text not null check (length(trim(body))>0),
 embedding extensions.vector(1536),
 search_vector tsvector generated always as (to_tsvector('portuguese'::regconfig,body)) stored,
 document_revision integer not null check(document_revision>0),
 foreign key(tenant_id,document_id) references public.documents(tenant_id,id),
 unique(tenant_id,document_id,document_revision,chunk_no)
);
create index document_chunks_tenant_active on public.document_chunks(tenant_id,created_at desc) where deleted_at is null;
create index document_chunks_document_id_idx on public.document_chunks(tenant_id,document_id);
alter table public.document_chunks enable row level security;
revoke all on public.document_chunks from anon,authenticated;
grant select on public.document_chunks to authenticated;
create trigger a_touch before insert or update on public.document_chunks for each row execute function private.touch();
create trigger z_audit after insert or update on public.document_chunks for each row execute function private.audit();
create policy read_rows on public.document_chunks for select to authenticated using(deleted_at is null and exists(select 1 from public.documents d where d.tenant_id=document_chunks.tenant_id and d.id=document_chunks.document_id and d.index_revision=document_chunks.document_revision));
-- ai_runs: scope documents; ai_log.
create table public.ai_runs (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 question text not null check (length(trim(question))>0),
 answer text not null check (length(trim(answer))>0),
 sources jsonb not null default '[]'::jsonb check(jsonb_typeof(sources)='array'),
 model text not null,
 input_tokens integer check(input_tokens>=0),
 output_tokens integer check(output_tokens>=0)
);
create index ai_runs_tenant_active on public.ai_runs(tenant_id,created_at desc) where deleted_at is null;
alter table public.ai_runs enable row level security;
revoke all on public.ai_runs from anon,authenticated;
grant select on public.ai_runs to authenticated;
create trigger a_touch before insert or update on public.ai_runs for each row execute function private.touch();
create trigger z_audit after insert or update on public.ai_runs for each row execute function private.audit();
create policy read_rows on public.ai_runs for select to authenticated using(deleted_at is null and (created_by=(select auth.uid()) or private.role_for(tenant_id) in ('admin','diretor')) and private.role_for(tenant_id) is not null and not exists(
 select 1 from jsonb_array_elements(sources) s where
 (s ? 'document_id' and not exists(select 1 from public.documents d where d.tenant_id=ai_runs.tenant_id and d.id::text=s->>'document_id' and d.deleted_at is null))
 or (s ? 'id' and not private.can(ai_runs.tenant_id,'finance',false))
));
grant insert on public.ai_runs to authenticated;
create policy insert_rows on public.ai_runs for insert to authenticated with check(private.role_for(tenant_id) is not null and created_by=(select auth.uid()) and deleted_at is null);
grant update(location,team_id,start_on,due_on,status) on public.work_orders to authenticated;
create policy order_plan_update on public.work_orders for update to authenticated
 using(deleted_at is null and private.can(tenant_id,'projects',true) and status in ('planejada','em_execucao','suspensa'))
 with check(private.can(tenant_id,'projects',true) and status in ('planejada','em_execucao','suspensa'));
create index document_chunks_fts on public.document_chunks using gin(search_vector);
create index document_chunks_vector on public.document_chunks using hnsw (embedding extensions.vector_cosine_ops) where embedding is not null;


-- Never archive master/reference rows referenced by operational facts; mark inactive instead.
create function private.guard_archive() returns trigger language plpgsql set search_path='' as $$
begin
 if new.deleted_at is distinct from old.deleted_at then raise exception 'Use o status de inativação; histórico não pode ser apagado'; end if;
 return new;
end $$;
revoke all on function private.guard_archive() from public;

create trigger b_guard_archive before update on public.partners for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.materials for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.services for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.teams for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.workers for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.equipment for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.opportunities for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.technical_visits for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.work_orders for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.fabrication_orders for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.cost_rates for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.purchase_requests for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.purchase_items for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.contracts for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.assets for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.maintenance_jobs for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.field_diaries for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.field_checklists for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.inspections for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.nonconformities for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.safety_records for each row execute function private.guard_archive();
create trigger b_guard_archive before update on public.documents for each row execute function private.guard_archive();
-- Enforce active and consistent references: composite foreign keys protect tenant identity.
create function private.lock_draft_line() returns trigger language plpgsql set search_path='' as $$
declare state text;
begin
 if tg_op='UPDATE' and new.proposal_id<>old.proposal_id then raise exception 'Não é permitido transferir composição'; end if;
 select status into state from public.proposals where tenant_id=new.tenant_id and id=new.proposal_id and deleted_at is null for update;
 if state is distinct from 'rascunho' then raise exception 'Revisão não editável'; end if;
 return new;
end $$;
create trigger b_lock_draft before insert or update on public.proposal_lines for each row execute function private.lock_draft_line();
revoke all on function private.lock_draft_line() from public;
create function private.check_log() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.fabrication_orders f where f.tenant_id=new.tenant_id and f.id=new.fabrication_id and f.order_id=new.order_id and f.deleted_at is null and f.status<>'cancelada') then raise exception 'OF não pertence à OS ativa'; end if;
 perform 1 from public.work_orders o where o.tenant_id=new.tenant_id and o.id=new.order_id and o.status in ('planejada','em_execucao','suspensa') and o.deleted_at is null for share;
 if not found then raise exception 'OS não disponível'; end if;
 if private.role_for(new.tenant_id)='operador' and not exists(select 1 from public.workers w where w.tenant_id=new.tenant_id and w.id=new.worker_id and w.auth_user_id=auth.uid() and w.active and w.deleted_at is null) then raise exception 'Vincule o colaborador autenticado antes de apontar'; end if;
 if new.final_kg>0 and not exists(select 1 from public.fabrication_orders f where f.tenant_id=new.tenant_id and f.id=new.fabrication_id and f.is_final_release) then raise exception 'Kg finais somente na operação marcada para liberação final'; end if;
 return new;
end $$;
create trigger b_check_log before insert or update on public.time_logs for each row execute function private.check_log();
revoke all on function private.check_log() from public;

-- Semantic pricing: a single numeric source for proposal and approval.
create view public.proposal_totals with(security_invoker=true) as
with parts as (
 select p.id,p.tenant_id,p.status,p.pricing_method,p.manual_rate,p.billing_qty,
 p.tax_rate,p.commission_rate,p.margin_rate,
 coalesce(sum(l.cost),0)::numeric(18,2) estimated_cost,
 coalesce(sum(l.net_kg),0)::numeric(18,4) net_kg,
 coalesce(sum(l.quantity) filter(where l.kind='mao_de_obra'),0)::numeric(18,4) labor_hours,
 count(l.id) line_count
 from public.proposals p left join public.proposal_lines l
 on l.tenant_id=p.tenant_id and l.proposal_id=p.id and l.deleted_at is null
 where p.deleted_at is null group by p.id
), priced as (
 select parts.*,round(estimated_cost/(1-tax_rate-commission_rate-margin_rate),2) recommended_price,
 round(case pricing_method when 'calculado' then estimated_cost/(1-tax_rate-commission_rate-margin_rate)
 when 'global' then manual_rate when 'por_kg' then manual_rate*net_kg
 when 'por_hora' then manual_rate*labor_hours when 'por_unidade' then manual_rate*billing_qty end,2) proposed_price
 from parts
)
select priced.*,case when proposed_price>0 then
 round((proposed_price*(1-tax_rate-commission_rate)-estimated_cost)/proposed_price,6) end actual_margin
from priced;
revoke all on public.proposal_totals from anon,authenticated;
grant select on public.proposal_totals to authenticated;

create function private.require_role(t uuid, roles text[]) returns void language plpgsql stable set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(private.role_for(t)=any(roles),false) then
 raise exception using errcode='42501',message='Ação não autorizada'; end if;
end $$;
revoke all on function private.require_role(uuid,text[]) from public;

create function private.approve_internal(p_tenant uuid,p_proposal uuid,p_code text,p_start date,p_due date,p_location text,p_confirm boolean,p_allow_below_margin boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.proposals%rowtype; t public.proposal_totals%rowtype; oid uuid;
begin
 perform private.require_role(p_tenant,array['admin','diretor']);
 if p_confirm is distinct from true then raise exception 'Confirmação explícita obrigatória'; end if;
 select * into p from public.proposals where tenant_id=p_tenant and id=p_proposal and deleted_at is null;
 if not found then raise exception 'Revisão indisponível'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text||':'||p.code,2));
 select * into p from public.proposals where tenant_id=p_tenant and id=p_proposal and deleted_at is null for update;
 if not found or p.status<>'rascunho' then raise exception 'Revisão indisponível'; end if;
 if exists(select 1 from public.proposals x where x.tenant_id=p_tenant and x.code=p.code and x.status='aprovada' and x.deleted_at is null) then raise exception 'Código comercial já aprovado: registre aditivo ou novo orçamento'; end if;
 if p.valid_until<current_date then raise exception 'Validade comercial vencida'; end if;
 if not exists(select 1 from public.partners where tenant_id=p_tenant and id=p.partner_id and kind in ('cliente','ambos') and active and deleted_at is null) then raise exception 'Cliente inválido'; end if;
 if p.opportunity_id is not null and not exists(select 1 from public.opportunities where tenant_id=p_tenant and id=p.opportunity_id and partner_id=p.partner_id and deleted_at is null) then raise exception 'Oportunidade não corresponde ao cliente'; end if;
 select * into t from public.proposal_totals where tenant_id=p_tenant and id=p_proposal;
 if t.line_count=0 or t.estimated_cost<=0 or coalesce(t.proposed_price,0)<=0 then raise exception 'Composição/preço pendente'; end if;
 if t.actual_margin<p.margin_rate-0.000001 and p_allow_below_margin is distinct from true then raise exception 'Margem abaixo da meta; confirme a exceção'; end if;
 if p_start is null or p_due is null or p_due<p_start or nullif(trim(p_code),'') is null then raise exception 'Código e datas da OS obrigatórios'; end if;
 update public.proposals set status='aprovada',approved_at=now(),approved_by=auth.uid() where id=p.id;
 insert into public.work_orders(tenant_id,proposal_id,partner_id,code,title,scope,location,start_on,due_on,target_kg,target_hours)
 values(p_tenant,p.id,p.partner_id,trim(p_code),p.title,p.scope,p_location,p_start,p_due,t.net_kg,t.labor_hours) returning id into oid;
 insert into public.order_baselines(tenant_id,order_id,estimated_cost,contract_price,tax_rate,commission_rate,margin_rate)
 values(p_tenant,oid,t.estimated_cost,t.proposed_price,p.tax_rate,p.commission_rate,p.margin_rate);
 if p.opportunity_id is not null then update public.opportunities set status='ganho' where id=p.opportunity_id and tenant_id=p_tenant; end if;
 insert into public.domain_events(tenant_id,actor_id,entity,entity_id,event_type,payload)
 values(p_tenant,auth.uid(),'proposals',p.id,'proposal.approved',jsonb_build_object('order_id',oid));
 return oid;
end $$;

create function private.post_stock_internal(p_tenant uuid,p_material uuid,p_kind text,p_qty numeric,p_unit_cost numeric,p_day date,p_reference text,p_order uuid default null,p_purchase uuid default null,p_lot text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid; balance numeric; received numeric; po public.purchase_items%rowtype; used numeric;
begin
 perform private.require_role(p_tenant,array['admin','diretor','almoxarifado']);
 perform 1 from public.materials where tenant_id=p_tenant and id=p_material and active and deleted_at is null for update;
 if not found then raise exception 'Material inválido'; end if;
 if p_qty is null or p_qty<=0 or p_unit_cost is null or p_unit_cost<0 or p_day is null or nullif(trim(p_reference),'') is null then raise exception 'Quantidade, custo, data e referência obrigatórios'; end if;
 if p_kind is null or p_kind not in ('entrada_compra','saida_os','devolucao_os','ajuste_entrada','ajuste_saida') then raise exception 'Movimento inválido'; end if;
 if p_kind in ('saida_os','devolucao_os') then
  perform 1 from public.work_orders where tenant_id=p_tenant and id=p_order and status in ('planejada','em_execucao','suspensa') and deleted_at is null for share;
  if not found then raise exception 'OS não disponível'; end if;
 elsif p_order is not null then raise exception 'Alocação de OS apenas para consumo/devolução'; end if;
 if p_kind='entrada_compra' then
  select * into po from public.purchase_items where tenant_id=p_tenant and id=p_purchase and material_id=p_material and status='aberto' and deleted_at is null for update;
  if not found then raise exception 'Pedido inválido'; end if;
  select coalesce(sum(quantity),0) into received from public.stock_movements where tenant_id=p_tenant and purchase_id=p_purchase and kind='entrada_compra';
  if received+p_qty>po.quantity then raise exception 'Recebimento excede quantidade pedida'; end if;
  if p_unit_cost<>po.unit_cost then raise exception 'Custo diverge do pedido'; end if;
 elsif p_purchase is not null then raise exception 'Pedido somente em entrada de compra'; end if;
 if p_kind='devolucao_os' then
  select coalesce(sum(case kind when 'saida_os' then quantity else -quantity end),0) into used
  from public.stock_movements where tenant_id=p_tenant and material_id=p_material and order_id=p_order and kind in ('saida_os','devolucao_os') and unit_cost=p_unit_cost;
  if p_qty>used then raise exception 'Devolução superior ao consumo líquido nessa referência de custo'; end if;
 end if;
 select coalesce(sum(case when kind in ('entrada_compra','devolucao_os','ajuste_entrada') then quantity else -quantity end),0) into balance
 from public.stock_movements where tenant_id=p_tenant and material_id=p_material;
 if p_kind in ('saida_os','ajuste_saida') and p_qty>balance then raise exception 'Saldo insuficiente'; end if;
 insert into public.stock_movements(tenant_id,material_id,order_id,purchase_id,kind,quantity,unit_cost,moved_on,reference,lot)
 values(p_tenant,p_material,p_order,p_purchase,p_kind,p_qty,p_unit_cost,p_day,p_reference,p_lot) returning id into sid;
 return sid;
end $$;
create unique index stock_reference_unique on public.stock_movements(tenant_id,reference,material_id,kind);

create unique index one_final_stage_per_piece on public.fabrication_orders(tenant_id,order_id,piece) where is_final_release and deleted_at is null and status<>'cancelada';
create function private.guard_fabrication() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.work_orders where tenant_id=new.tenant_id and id=new.order_id and status in ('planejada','em_execucao','suspensa') for share;
 if not found then raise exception 'OS não disponível para planejamento'; end if;
 if tg_op='UPDATE' and exists(select 1 from public.time_logs where tenant_id=old.tenant_id and fabrication_id=old.id and deleted_at is null) and
 (new.order_id<>old.order_id or new.unit<>old.unit or new.process<>old.process or new.is_final_release<>old.is_final_release or new.piece<>old.piece) then raise exception 'OF com apontamentos: campos históricos imutáveis'; end if;
 return new;
end $$;
create trigger b_guard_fabrication before insert or update on public.fabrication_orders for each row execute function private.guard_fabrication();
revoke all on function private.guard_fabrication() from public;
create function private.guard_purchase() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.stock_movements where tenant_id=old.tenant_id and purchase_id=old.id) and
 (new.quantity is distinct from old.quantity or new.unit_cost is distinct from old.unit_cost or new.material_id<>old.material_id or new.supplier_id<>old.supplier_id or new.status<>old.status or new.deleted_at is distinct from old.deleted_at)
 then raise exception 'Pedido com recebimento não pode ser alterado'; end if;
 return new;
end $$;
create trigger b_guard_purchase before update on public.purchase_items for each row execute function private.guard_purchase();

create function private.validate_time_internal(p_tenant uuid,p_log uuid,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare t public.time_logs%rowtype; rate_l numeric; rate_m numeric:=0; planned numeric; done numeric;
begin
 perform private.require_role(p_tenant,array['admin','diretor','encarregado','financeiro']);
 if p_confirm is distinct from true then raise exception 'Confirme o apontamento'; end if;
 select * into t from public.time_logs where tenant_id=p_tenant and id=p_log and status='pendente' and deleted_at is null for update;
 if not found then raise exception 'Apontamento não disponível'; end if;
 select quantity into planned from public.fabrication_orders where tenant_id=p_tenant and id=t.fabrication_id and order_id=t.order_id for update;
 select coalesce(sum(processed_qty),0) into done from public.time_logs where tenant_id=p_tenant and fabrication_id=t.fabrication_id and status='validado' and deleted_at is null;
 if done+t.processed_qty>planned then raise exception 'Quantidade validada ultrapassa o plano; revise a OF'; end if;
 select hourly_cost into rate_l from public.cost_rates where tenant_id=p_tenant and worker_id=t.worker_id and effective_on<=t.worked_on and deleted_at is null order by effective_on desc limit 1;
 if rate_l is null then raise exception 'Custo-hora do colaborador não cadastrado'; end if;
 if t.machine_hours>0 then
 select hourly_cost into rate_m from public.cost_rates where tenant_id=p_tenant and equipment_id=t.equipment_id and effective_on<=t.worked_on and deleted_at is null order by effective_on desc limit 1;
 if rate_m is null then raise exception 'Custo-hora do equipamento não cadastrado'; end if;
 end if;
 insert into public.time_costs(tenant_id,log_id,order_id,labor_cost,machine_cost)
 values(p_tenant,t.id,t.order_id,round(t.hours*rate_l,2),round(t.machine_hours*rate_m,2));
 update public.time_logs set status='validado' where id=t.id;
 return t.id;
end $$;

create function private.approve_measurement_internal(p_tenant uuid,p_measurement uuid,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare m public.measurements%rowtype; total numeric; prev numeric;
begin
 perform private.require_role(p_tenant,array['admin','diretor','financeiro']);
 if p_confirm is distinct from true then raise exception 'Confirmação obrigatória'; end if;
 select * into m from public.measurements where tenant_id=p_tenant and id=p_measurement and status='rascunho' and deleted_at is null for update;
 if not found or nullif(trim(m.acceptance),'') is null or m.amount<=0 then raise exception 'Medição sem aceite ou valor'; end if;
 perform 1 from public.work_orders where tenant_id=p_tenant and id=m.order_id and status<>'cancelada' for update;
 if not found then raise exception 'OS inválida'; end if;
 select b.contract_price+coalesce((select sum(c.price_delta) from public.order_changes c where c.tenant_id=p_tenant and c.order_id=m.order_id),0)
 into total from public.order_baselines b where b.tenant_id=p_tenant and b.order_id=m.order_id;
 select coalesce(sum(amount),0) into prev from public.measurements where tenant_id=p_tenant and order_id=m.order_id and status='aprovada' and deleted_at is null;
 if total is null or prev+m.amount>total then raise exception 'Medições ultrapassam contrato e aditivos aprovados'; end if;
 update public.measurements set status='aprovada',approved_at=now() where id=m.id;
 return m.id;
end $$;

create function private.guard_title() returns trigger language plpgsql security definer set search_path='' as $$
declare m public.measurements%rowtype; total numeric;
begin
 if new.order_id is not null and not exists(select 1 from public.work_orders o where o.id=new.order_id and o.tenant_id=new.tenant_id and o.status<>'cancelada' and (new.kind='despesa' or o.partner_id=new.partner_id)) then raise exception 'Parceiro ou OS inválida'; end if;
 if new.measurement_id is not null then
 select * into m from public.measurements where tenant_id=new.tenant_id and id=new.measurement_id and order_id=new.order_id and status='aprovada' and deleted_at is null for update;
 if not found then raise exception 'Medição não aprovada'; end if;
 select coalesce(sum(amount),0) into total from public.financial_titles where tenant_id=new.tenant_id and measurement_id=new.measurement_id and status='ativo';
 if total+new.amount>m.amount then raise exception 'Faturamento excede medição'; end if;
 end if;
 return new;
end $$;
create trigger b_title before insert on public.financial_titles for each row execute function private.guard_title();

create function private.settle_internal(p_tenant uuid,p_title uuid,p_amount numeric,p_day date,p_method text,p_reference text)
returns uuid language plpgsql security definer set search_path='' as $$
declare t public.financial_titles%rowtype; paid numeric; sid uuid;
begin
 perform private.require_role(p_tenant,array['admin','diretor','financeiro']);
 select * into t from public.financial_titles where tenant_id=p_tenant and id=p_title and status='ativo' and deleted_at is null for update;
 if not found then raise exception 'Título inválido'; end if;
 select coalesce(sum(amount),0) into paid from public.settlements where tenant_id=p_tenant and title_id=p_title;
 if p_amount is null or p_amount<=0 or paid+p_amount>t.amount or p_day is null or nullif(trim(p_method),'') is null or nullif(trim(p_reference),'') is null then raise exception 'Liquidação inválida ou excede saldo'; end if;
 insert into public.settlements(tenant_id,title_id,amount,paid_on,method,reference) values(p_tenant,p_title,p_amount,p_day,p_method,p_reference) returning id into sid;
 return sid;
end $$;

create function private.close_order_internal(p_tenant uuid,p_order uuid,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role(p_tenant,array['admin','diretor']);
 if p_confirm is distinct from true then raise exception 'Confirme encerramento e custos'; end if;
 perform 1 from public.work_orders where tenant_id=p_tenant and id=p_order and status in ('planejada','em_execucao','suspensa') for update;
 if not found then raise exception 'OS não disponível'; end if;
 if exists(select 1 from public.fabrication_orders where tenant_id=p_tenant and order_id=p_order and deleted_at is null and status not in ('concluida','cancelada')) or
 exists(select 1 from public.time_logs where tenant_id=p_tenant and order_id=p_order and deleted_at is null and status<>'validado') or
 exists(select 1 from public.nonconformities where tenant_id=p_tenant and order_id=p_order and deleted_at is null and status<>'encerrada') or
 exists(select 1 from public.inspections where tenant_id=p_tenant and order_id=p_order and deleted_at is null and result='pendente')
 then raise exception 'Existem pendências de produção, custo ou qualidade'; end if;
 update public.work_orders set status='concluida',closed_at=now() where id=p_order;
 insert into public.domain_events(tenant_id,actor_id,entity,entity_id,event_type) values(p_tenant,auth.uid(),'work_orders',p_order,'order.closed');
 return p_order;
end $$;

-- Expose narrow, typed RPCs; privileged implementations are not exposed by Data API.
revoke all on function private.approve_internal(uuid,uuid,text,date,date,text,boolean,boolean) from public;
grant execute on function private.approve_internal(uuid,uuid,text,date,date,text,boolean,boolean) to authenticated;
create function public.approve_proposal(p_tenant uuid,p_proposal uuid,p_code text,p_start date,p_due date,p_location text,p_confirm boolean,p_allow_below_margin boolean) returns uuid language sql security invoker set search_path='' as $$ select private.approve_internal(p_tenant,p_proposal,p_code,p_start,p_due,p_location,p_confirm,p_allow_below_margin) $$;
revoke all on function public.approve_proposal(uuid,uuid,text,date,date,text,boolean,boolean) from public;
grant execute on function public.approve_proposal(uuid,uuid,text,date,date,text,boolean,boolean) to authenticated;
revoke all on function private.post_stock_internal(uuid,uuid,text,numeric,numeric,date,text,uuid,uuid,text) from public;
grant execute on function private.post_stock_internal(uuid,uuid,text,numeric,numeric,date,text,uuid,uuid,text) to authenticated;
create function public.post_stock(p_tenant uuid,p_material uuid,p_kind text,p_qty numeric,p_unit_cost numeric,p_day date,p_reference text,p_order uuid default null,p_purchase uuid default null,p_lot text default null) returns uuid language sql security invoker set search_path='' as $$ select private.post_stock_internal(p_tenant,p_material,p_kind,p_qty,p_unit_cost,p_day,p_reference,p_order,p_purchase,p_lot) $$;
revoke all on function public.post_stock(uuid,uuid,text,numeric,numeric,date,text,uuid,uuid,text) from public;
grant execute on function public.post_stock(uuid,uuid,text,numeric,numeric,date,text,uuid,uuid,text) to authenticated;
revoke all on function private.validate_time_internal(uuid,uuid,boolean) from public;
grant execute on function private.validate_time_internal(uuid,uuid,boolean) to authenticated;
create function public.validate_time(p_tenant uuid,p_log uuid,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$ select private.validate_time_internal(p_tenant,p_log,p_confirm) $$;
revoke all on function public.validate_time(uuid,uuid,boolean) from public;
grant execute on function public.validate_time(uuid,uuid,boolean) to authenticated;
revoke all on function private.approve_measurement_internal(uuid,uuid,boolean) from public;
grant execute on function private.approve_measurement_internal(uuid,uuid,boolean) to authenticated;
create function public.approve_measurement(p_tenant uuid,p_measurement uuid,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$ select private.approve_measurement_internal(p_tenant,p_measurement,p_confirm) $$;
revoke all on function public.approve_measurement(uuid,uuid,boolean) from public;
grant execute on function public.approve_measurement(uuid,uuid,boolean) to authenticated;
revoke all on function private.settle_internal(uuid,uuid,numeric,date,text,text) from public;
grant execute on function private.settle_internal(uuid,uuid,numeric,date,text,text) to authenticated;
create function public.settle_title(p_tenant uuid,p_title uuid,p_amount numeric,p_day date,p_method text,p_reference text) returns uuid language sql security invoker set search_path='' as $$ select private.settle_internal(p_tenant,p_title,p_amount,p_day,p_method,p_reference) $$;
revoke all on function public.settle_title(uuid,uuid,numeric,date,text,text) from public;
grant execute on function public.settle_title(uuid,uuid,numeric,date,text,text) to authenticated;
revoke all on function private.close_order_internal(uuid,uuid,boolean) from public;
grant execute on function private.close_order_internal(uuid,uuid,boolean) to authenticated;
create function public.close_order(p_tenant uuid,p_order uuid,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$ select private.close_order_internal(p_tenant,p_order,p_confirm) $$;
revoke all on function public.close_order(uuid,uuid,boolean) from public;
grant execute on function public.close_order(uuid,uuid,boolean) to authenticated;
revoke all on function private.guard_purchase(),private.guard_title() from public;

-- Analytics: protected views only. Never join multiple fact streams directly (fan-out).
create view analytics.fact_hours with(security_invoker=true) as
select t.tenant_id,t.id,t.order_id,t.fabrication_id,t.worker_id,t.worked_on,t.hours,t.machine_hours,t.final_kg,t.rework_hours,t.status
from public.time_logs t where t.deleted_at is null;
create view analytics.fact_consumption with(security_invoker=true) as
select tenant_id,id,order_id,material_id,moved_on,
 case kind when 'saida_os' then quantity else -quantity end quantity,
 case kind when 'saida_os' then quantity*unit_cost else -quantity*unit_cost end cost
from public.stock_movements where kind in ('saida_os','devolucao_os');
create view analytics.fact_billing with(security_invoker=true) as
select tenant_id,id,order_id,measurement_id,partner_id,competence_on,due_on,issued_on,kind,amount
from public.financial_titles where status='ativo' and deleted_at is null;
create view analytics.fact_maintenance with(security_invoker=true) as
select tenant_id,id,asset_id,order_id,kind,received_on,delivered_on,status from public.maintenance_jobs where deleted_at is null;
create view analytics.dim_order with(security_invoker=true) as
select tenant_id,id,code,title,partner_id,team_id,start_on,due_on,status from public.work_orders where deleted_at is null;
create view public.inventory_balance with(security_invoker=true) as
select m.tenant_id,m.id,m.sku,m.name,m.unit,m.minimum_qty,
 coalesce(sum(case when s.kind in ('entrada_compra','ajuste_entrada','devolucao_os') then s.quantity else -s.quantity end),0) balance
from public.materials m left join public.stock_movements s on s.tenant_id=m.tenant_id and s.material_id=m.id
where m.deleted_at is null and private.can(m.tenant_id,'stock',false) group by m.id;
create view public.purchase_balances with(security_invoker=true) as
select p.tenant_id,p.id,p.reference,p.material_id,p.quantity,p.unit_cost,p.status,
 coalesce(sum(s.quantity),0) received_qty,p.quantity-coalesce(sum(s.quantity),0) remaining_qty
from public.purchase_items p left join public.stock_movements s on s.tenant_id=p.tenant_id and s.purchase_id=p.id and s.kind='entrada_compra'
where p.deleted_at is null group by p.id;
create view public.production_progress with(security_invoker=true) as
select f.tenant_id,f.id,f.order_id,f.code,f.piece,f.process,f.status,f.due_on,f.quantity,f.unit,f.planned_hours,
 coalesce(sum(t.hours) filter(where t.status='validado'),0) actual_hours,
 coalesce(sum(t.processed_qty) filter(where t.status='validado'),0) processed_qty,
 coalesce(sum(t.hours) filter(where t.status='pendente'),0) pending_hours,
 coalesce(sum(t.processed_qty) filter(where t.status='validado'),0)/f.quantity progress
from public.fabrication_orders f left join public.time_logs t on t.tenant_id=f.tenant_id and t.fabrication_id=f.id and t.deleted_at is null
where f.deleted_at is null and private.can(f.tenant_id,'execution',false) group by f.id;
create view public.finance_balances with(security_invoker=true) as
select f.tenant_id,f.id,f.order_id,f.partner_id,f.kind,f.reference,f.category,f.due_on,f.competence_on,f.issued_on,f.fiscal_reference,f.amount,
 coalesce(sum(s.amount),0) liquidated,f.amount-coalesce(sum(s.amount),0) open_amount
from public.financial_titles f left join public.settlements s on s.tenant_id=f.tenant_id and s.title_id=f.id
where f.status='ativo' and f.deleted_at is null group by f.id;
create view public.order_metrics with(security_invoker=true) as
with h as (select tenant_id,order_id,sum(hours) filter(where status='validado') hours,sum(final_kg) filter(where status='validado') kg,
 count(*) filter(where status='pendente') pending_logs from public.time_logs where deleted_at is null group by tenant_id,order_id),
 tc as (select tenant_id,order_id,sum(labor_cost+machine_cost) cost from public.time_costs group by tenant_id,order_id),
 mat as (select tenant_id,order_id,sum(case kind when 'saida_os' then quantity*unit_cost else -quantity*unit_cost end) cost from public.stock_movements where kind in ('saida_os','devolucao_os') group by tenant_id,order_id),
 ext as (select tenant_id,order_id,sum(amount) cost from public.other_costs group by tenant_id,order_id),
 ch as (select tenant_id,order_id,sum(price_delta) price_delta,sum(cost_delta) cost_delta from public.order_changes group by tenant_id,order_id),
 med as (select tenant_id,order_id,sum(amount) value from public.measurements where status='aprovada' and deleted_at is null group by tenant_id,order_id),
 fin as (select tenant_id,order_id,sum(amount) filter(where kind='receita' and issued_on is not null and fiscal_reference is not null) billed,sum(liquidated) filter(where kind='receita') received
 from public.finance_balances group by tenant_id,order_id),
 calc as (select o.tenant_id,o.id,o.code,o.title,o.status,o.due_on,o.target_hours,o.target_kg,
 b.contract_price+coalesce(ch.price_delta,0) contract_price,b.estimated_cost+coalesce(ch.cost_delta,0) budget_cost,
 coalesce(tc.cost,0)+coalesce(mat.cost,0)+coalesce(ext.cost,0) actual_cost,
 coalesce(h.hours,0) actual_hours,coalesce(h.kg,0) final_kg,coalesce(h.pending_logs,0) pending_logs,
 coalesce(med.value,0) approved_measurements,coalesce(fin.billed,0) billed,coalesce(fin.received,0) received,
 b.tax_rate,b.commission_rate,b.margin_rate
 from public.work_orders o join public.order_baselines b on b.tenant_id=o.tenant_id and b.order_id=o.id
 left join h on h.tenant_id=o.tenant_id and h.order_id=o.id left join tc on tc.tenant_id=o.tenant_id and tc.order_id=o.id
 left join mat on mat.tenant_id=o.tenant_id and mat.order_id=o.id left join ext on ext.tenant_id=o.tenant_id and ext.order_id=o.id
 left join ch on ch.tenant_id=o.tenant_id and ch.order_id=o.id left join med on med.tenant_id=o.tenant_id and med.order_id=o.id
 left join fin on fin.tenant_id=o.tenant_id and fin.order_id=o.id
 where o.deleted_at is null and private.can(o.tenant_id,'finance',false))
select calc.*,actual_cost-budget_cost cost_variance,
 case when final_kg>0 then round(actual_cost/final_kg,2) end actual_cost_per_kg,
 case when contract_price>0 then round((contract_price*(1-tax_rate-commission_rate)-budget_cost)/contract_price,6) end estimated_margin,
 case when status='concluida' and pending_logs=0 and billed>0 then round((billed*(1-tax_rate-commission_rate)-actual_cost)/billed,6) end realized_margin
from calc;
revoke all on public.inventory_balance,public.purchase_balances,public.production_progress,public.finance_balances,public.order_metrics from anon,authenticated;
grant select on public.inventory_balance,public.purchase_balances,public.production_progress,public.finance_balances,public.order_metrics to authenticated;
revoke all on schema analytics from public;
grant usage on schema analytics to authenticated;
grant select on all tables in schema analytics to authenticated;

-- Private Storage: object path tenant UUID / document UUID / filename.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('erp-private','erp-private',false,20971520,array['application/pdf','image/jpeg','image/png','image/webp','text/plain','text/csv','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict(id) do nothing;
create function private.document_path_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if new.storage_path is not null and (split_part(new.storage_path,'/',1)<>new.tenant_id::text or split_part(new.storage_path,'/',2)<>new.id::text or split_part(new.storage_path,'/',3)='' or new.storage_path like '%..%') then raise exception 'Caminho de arquivo inválido'; end if;
 if tg_op='UPDATE' then
  if new.scope<>old.scope or (new.index_revision<>old.index_revision and current_user='authenticated') then raise exception 'Classificação e revisão do índice são controladas'; end if;
 end if;
 return new;
end $$;
create trigger b_document_path before insert or update on public.documents for each row execute function private.document_path_guard();
create policy erp_object_read on storage.objects for select to authenticated using(bucket_id='erp-private' and exists(
 select 1 from public.documents d where d.storage_path=storage.objects.name and d.deleted_at is null
));
create policy erp_object_insert on storage.objects for insert to authenticated with check(bucket_id='erp-private' and exists(
 select 1 from public.documents d where d.storage_path=storage.objects.name and d.deleted_at is null and private.can(d.tenant_id,d.scope,true)
));
-- No overwrite or public links: use fresh document ID per version.

-- RAG: authenticated caller's tenant and document classification are enforced at retrieval.
create function public.search_knowledge(p_tenant uuid,p_query text,p_embedding extensions.vector(1536) default null,p_limit integer default 6)
returns table(document_id uuid,chunk_id uuid,title text,source_ref text,body text,score double precision)
language sql stable security invoker set search_path='' as $$
 with q as (select websearch_to_tsquery('portuguese'::regconfig,left(p_query,500)) query),
 hits as (select d.id doc,c.id chunk,d.title,d.source_ref,c.body,
  (case when c.search_vector @@ q.query then ts_rank_cd(c.search_vector,q.query)::double precision else 0 end+
   case when p_embedding is not null and c.embedding is not null then greatest(0,1-(c.embedding operator(extensions.<=>) p_embedding)) else 0 end) score
 from public.document_chunks c join public.documents d on d.tenant_id=c.tenant_id and d.id=c.document_id and d.index_revision=c.document_revision cross join q
 where c.tenant_id=p_tenant and c.deleted_at is null and d.deleted_at is null and
 (c.search_vector @@ q.query or (p_embedding is not null and c.embedding is not null and c.embedding operator(extensions.<=>) p_embedding<0.5)))
 select doc,chunk,title,source_ref,body,score from hits order by score desc,chunk limit least(20,greatest(1,coalesce(p_limit,6)))
 $$;
revoke all on function public.search_knowledge(uuid,text,extensions.vector,integer) from public;
grant execute on function public.search_knowledge(uuid,text,extensions.vector,integer) to authenticated;

-- Atomic replace of text/embeddings for the current document revision, no arbitrary SQL.
create function private.index_internal(p_tenant uuid,p_document uuid,p_chunks jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare d public.documents%rowtype; c jsonb; i integer:=0;
begin
 select * into d from public.documents where tenant_id=p_tenant and id=p_document and deleted_at is null for update;
 if not found or not private.can(p_tenant,d.scope,true) then raise exception using errcode='42501',message='Documento não autorizado'; end if;
 if jsonb_typeof(p_chunks) is distinct from 'array' or jsonb_array_length(p_chunks)<1 or jsonb_array_length(p_chunks)>200 then raise exception 'Quantidade de trechos inválida'; end if;
 update public.document_chunks set deleted_at=now() where tenant_id=p_tenant and document_id=p_document and deleted_at is null;
 update public.documents set index_revision=index_revision+1 where id=p_document and tenant_id=p_tenant returning * into d;
 for c in select value from jsonb_array_elements(p_chunks) loop
  if length(coalesce(c->>'body','')) not between 1 and 4000 then raise exception 'Trecho inválido'; end if;
  insert into public.document_chunks(tenant_id,document_id,chunk_no,body,embedding,document_revision)
  values(p_tenant,p_document,i,c->>'body',case when jsonb_typeof(c->'embedding')='array' then (c->'embedding')::text::extensions.vector else null end,d.index_revision);
  i=i+1;
 end loop;
 insert into public.domain_events(tenant_id,actor_id,entity,entity_id,event_type,payload)
 values(p_tenant,auth.uid(),'documents',p_document,'document.indexed',jsonb_build_object('chunks',i));
 return i;
end $$;
revoke all on function private.index_internal(uuid,uuid,jsonb) from public;
grant execute on function private.index_internal(uuid,uuid,jsonb) to authenticated;
create function public.index_document(p_tenant uuid,p_document uuid,p_chunks jsonb) returns integer language sql security invoker set search_path='' as $$ select private.index_internal(p_tenant,p_document,p_chunks) $$;
revoke all on function public.index_document(uuid,uuid,jsonb) from public;
grant execute on function public.index_document(uuid,uuid,jsonb) to authenticated;
revoke all on function private.document_path_guard() from public;
comment on view public.order_metrics is 'Margens gerenciais, não DRE fiscal: receita faturada menos tributos/comissão estimados e custos apropriados; apuração somente após encerramento.';
comment on column public.proposal_lines.loss_rate is 'Acréscimo de perda decimal sobre consumo líquido (ex.: 0.10), não percentual da compra.';
comment on table public.safety_records is 'Registro documental auxiliar; não autoriza atividade ou substitui responsável de SST.';
comment on table public.documents is 'Classificação por escopo de acesso. Não inserir credenciais, dados médicos ou documentação fora da autorização comercial.';

-- Reservations persist before calling paid providers. Defaults are conservative quotas, not cost estimates.
create table public.ai_usage (
 id uuid primary key default gen_random_uuid(),tenant_id uuid not null references public.tenants(id),
 user_id uuid not null references auth.users(id),kind text not null check(kind in ('ask','index')),
 created_at timestamptz not null default now()
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon,authenticated;
grant select on public.ai_usage to authenticated;
create policy ai_usage_read on public.ai_usage for select to authenticated using(private.role_for(tenant_id) in ('admin','diretor') or (private.role_for(tenant_id) is not null and user_id=(select auth.uid())));
create index ai_usage_limit_idx on public.ai_usage(tenant_id,created_at desc,user_id);
create function private.reserve_ai_internal(p_tenant uuid,p_kind text) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid; used bigint; user_used bigint;
begin
 if private.role_for(p_tenant) is null or auth.uid() is null or p_kind not in ('ask','index') then raise exception 'Consulta não autorizada'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text,1));
 select count(*) into used from public.ai_usage where tenant_id=p_tenant and created_at>now()-interval '24 hours';
 select count(*) into user_used from public.ai_usage where tenant_id=p_tenant and user_id=auth.uid() and created_at>now()-interval '1 hour';
 if used>=100 or user_used>=30 then raise exception 'Limite de consultas/indexações atingido'; end if;
 insert into public.ai_usage(tenant_id,user_id,kind) values(p_tenant,auth.uid(),p_kind) returning id into rid;
 return rid;
end $$;
revoke all on function private.reserve_ai_internal(uuid,text) from public;
grant execute on function private.reserve_ai_internal(uuid,text) to authenticated;
create function public.reserve_ai_call(p_tenant uuid,p_kind text) returns uuid language sql security invoker set search_path='' as $$ select private.reserve_ai_internal(p_tenant,p_kind) $$;
revoke all on function public.reserve_ai_call(uuid,text) from public;
grant execute on function public.reserve_ai_call(uuid,text) to authenticated;
create view analytics.dim_partner with(security_invoker=true) as select tenant_id,id,name,kind,city,state from public.partners where deleted_at is null;
create view analytics.dim_material with(security_invoker=true) as select tenant_id,id,sku,name,family,unit from public.materials where deleted_at is null;
create view analytics.dim_team with(security_invoker=true) as select tenant_id,id,name from public.teams where deleted_at is null;
create view analytics.fact_cash with(security_invoker=true) as select s.tenant_id,s.id,f.kind,f.order_id,s.paid_on,s.amount from public.settlements s join public.financial_titles f on f.tenant_id=s.tenant_id and f.id=s.title_id where f.status='ativo';
create view public.cash_projection with(security_invoker=true) as select tenant_id,date_trunc('month',due_on::timestamp)::date period,
 sum(open_amount) filter(where kind='receita') projected_in,sum(open_amount) filter(where kind='despesa') projected_out,
 sum(case when kind='receita' then open_amount else -open_amount end) net_projection
 from public.finance_balances where open_amount>0 and private.can(tenant_id,'finance',false) group by tenant_id,date_trunc('month',due_on::timestamp)::date;
create view public.maintenance_metrics with(security_invoker=true) as
 select c.tenant_id,c.id,c.code,c.billing,c.agreed_value,c.status,c.ends_on,
 (select count(*) from public.assets a where a.tenant_id=c.tenant_id and a.contract_id=c.id and a.deleted_at is null and a.status<>'inativo') active_assets,
 (select count(*) from public.assets a where a.tenant_id=c.tenant_id and a.contract_id=c.id and a.deleted_at is null and a.next_service_on<current_date and a.status<>'inativo') overdue_assets
 from public.contracts c where c.deleted_at is null;
revoke all on public.cash_projection,public.maintenance_metrics from anon,authenticated;
grant select on public.cash_projection,public.maintenance_metrics to authenticated;
grant select on all tables in schema analytics to authenticated;
-- Internal materialized snapshot: no application role can read unfiltered tenant data.
create materialized view analytics.order_snapshot as select tenant_id,order_id,sum(hours) filter(where status='validado') validated_hours,sum(final_kg) filter(where status='validado') final_kg from public.time_logs where deleted_at is null group by tenant_id,order_id with no data;
create unique index order_snapshot_id_idx on analytics.order_snapshot(tenant_id,order_id);
revoke all on analytics.order_snapshot from public,anon,authenticated;
comment on materialized view analytics.order_snapshot is 'Reservado à operação analítica; visão order_metrics é canônica e respeita RLS. Popular somente via job administrativo com escopo autorizado.';

-- Copy a reference budget into a new draft. The user supplies the code and validity.
create function private.revise_internal(p_tenant uuid,p_source uuid,p_code text,p_valid_until date,p_confirm boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare p public.proposals%rowtype; next_rev integer; nid uuid;
begin
 perform private.require_role(p_tenant,array['admin','diretor','comercial','engenharia']);
 if p_confirm is distinct from true or nullif(trim(p_code),'') is null or p_valid_until is null or p_valid_until<current_date then raise exception 'Confirme código e validade da nova revisão'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant::text||':'||trim(p_code),2));
 select * into p from public.proposals where tenant_id=p_tenant and id=p_source and deleted_at is null for update;
 if not found then raise exception 'Orçamento de referência inválido'; end if;
 if exists(select 1 from public.proposals where tenant_id=p_tenant and code=trim(p_code) and (status='aprovada' or partner_id<>p.partner_id)) then raise exception 'Código já aprovado ou pertencente a outro cliente; use novo código'; end if;
 select coalesce(max(revision),0)+1 into next_rev from public.proposals where tenant_id=p_tenant and code=trim(p_code);
 insert into public.proposals(tenant_id,partner_id,opportunity_id,code,revision,title,scope,exclusions,valid_until,lead_days,payment_terms,pricing_method,manual_rate,billing_qty,tax_rate,commission_rate,margin_rate)
 values(p_tenant,p.partner_id,case when trim(p_code)=p.code then p.opportunity_id else null end,trim(p_code),next_rev,p.title,p.scope,p.exclusions,p_valid_until,p.lead_days,p.payment_terms,p.pricing_method,p.manual_rate,p.billing_qty,p.tax_rate,p.commission_rate,p.margin_rate) returning id into nid;
 insert into public.proposal_lines(tenant_id,proposal_id,material_id,service_id,kind,description,basis,quantity,length_m,width_m,kg_per_base,loss_rate,unit_cost)
 select tenant_id,nid,material_id,service_id,kind,description,basis,quantity,length_m,width_m,kg_per_base,loss_rate,unit_cost from public.proposal_lines where tenant_id=p_tenant and proposal_id=p_source and deleted_at is null;
 return nid;
end $$;
revoke all on function private.revise_internal(uuid,uuid,text,date,boolean) from public;
grant execute on function private.revise_internal(uuid,uuid,text,date,boolean) to authenticated;
create function public.revise_proposal(p_tenant uuid,p_source uuid,p_code text,p_valid_until date,p_confirm boolean) returns uuid language sql security invoker set search_path='' as $$ select private.revise_internal(p_tenant,p_source,p_code,p_valid_until,p_confirm) $$;
revoke all on function public.revise_proposal(uuid,uuid,text,date,boolean) from public;
grant execute on function public.revise_proposal(uuid,uuid,text,date,boolean) to authenticated;
commit;
