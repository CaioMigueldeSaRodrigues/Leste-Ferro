begin;
-- Decisão do proprietário (16/12): a taxa de capital é o percentual de crescimento
-- LÍQUIDO, isto é, do resultado = faturamento fiscal − custo operacional (todos os
-- títulos de despesa por competência: material, mão de obra, despesas gerais).
-- Janelas de N meses-calendário completos, comparadas às N anteriores; crescimento
-- composto mensal e anualizado. Resultado não positivo em qualquer janela ou
-- crescimento negativo: sem taxa (a diretoria informa uma em capital_settings).
create function private.capital_net_growth(p_tenant uuid,p_today date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w integer; finish date; recent_start date; prev_start date;
 rev_a numeric; rev_b numeric; exp_a numeric; exp_b numeric; net_a numeric; net_b numeric; gm numeric; ga numeric;
begin
 select window_months into w from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 w:=coalesce(w,6); finish:=date_trunc('month',p_today)::date;
 recent_start:=(finish-make_interval(months=>w))::date; prev_start:=(finish-make_interval(months=>2*w))::date;
 select coalesce(sum(amount) filter(where kind='receita' and fiscal_reference is not null and btrim(fiscal_reference)<>'' and issued_on>=recent_start and issued_on<finish),0),
        coalesce(sum(amount) filter(where kind='receita' and fiscal_reference is not null and btrim(fiscal_reference)<>'' and issued_on>=prev_start and issued_on<recent_start),0),
        coalesce(sum(amount) filter(where kind='despesa' and competence_on>=recent_start and competence_on<finish),0),
        coalesce(sum(amount) filter(where kind='despesa' and competence_on>=prev_start and competence_on<recent_start),0)
   into rev_a,rev_b,exp_a,exp_b from public.financial_titles
  where tenant_id=p_tenant and deleted_at is null and status='ativo';
 net_a:=rev_a-exp_a; net_b:=rev_b-exp_b;
 if net_a>0 and net_b>0 then gm:=power(net_a/net_b,1.0/w)-1; ga:=power(1+gm,12)-1; end if;
 return jsonb_build_object('months',w,'recent_start',recent_start,'prior_start',prev_start,'end_exclusive',finish,
  'revenue_recent',rev_a,'revenue_prior',rev_b,'operating_cost_recent',exp_a,'operating_cost_prior',exp_b,
  'net_recent',net_a,'net_prior',net_b,'net_growth_monthly',gm,'net_growth_annual',ga,
  'usable',ga is not null and ga between 0 and 10);
end $$;
revoke all on function private.capital_net_growth(uuid,date) from public,anon,authenticated;

-- Mesma assinatura usada por get_capital_reference: agora crescimento líquido.
create or replace function private.capital_growth_annual(p_tenant uuid,p_today date) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=private.capital_net_growth(p_tenant,p_today);
begin
 return case when (r->>'usable')::boolean then round((r->>'net_growth_annual')::numeric,8) end;
end $$;
revoke all on function private.capital_growth_annual(uuid,date) from public,anon,authenticated;

create or replace function private.get_capital_rate(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare policy numeric; growth numeric; rate numeric; detail jsonb;
begin
 if auth.uid() is null or not private.can(p_tenant,'finance',false) then raise exception 'Indicador não autorizado' using errcode='42501'; end if;
 select capital_annual_rate into policy from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 detail:=private.capital_net_growth(p_tenant,(now() at time zone 'America/Manaus')::date);
 growth:=case when (detail->>'usable')::boolean then round((detail->>'net_growth_annual')::numeric,8) end;
 rate:=coalesce(policy,growth);
 return jsonb_build_object('annual_rate',rate,'monthly_rate',case when rate is not null then power(1+rate,1.0/12)-1 end,
  'source',case when policy is not null then 'politica' when growth is not null then 'crescimento' else 'indisponivel' end,
  'growth_annual',growth,'policy_annual',policy,'net',detail);
end $$;
comment on function public.get_capital_rate(uuid) is 'Taxa de capital efetiva: política da diretoria ou crescimento líquido (faturamento fiscal − custo operacional). monthly_rate é também o limite de juros mensais de referência para empréstimos.';
comment on column public.capital_settings.capital_annual_rate is 'Taxa efetiva anual de capital definida pela diretoria. Vazia: usa o crescimento líquido observado (faturamento − custo operacional).';
commit;
