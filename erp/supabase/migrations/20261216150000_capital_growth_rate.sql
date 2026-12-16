begin;
-- Decisão do proprietário: o custo de capital da empresa é a taxa de crescimento
-- observada do faturamento, aplicada sobre o custo de produção, salvo quando a
-- diretoria informar uma taxa em capital_settings.capital_annual_rate (substitui).
-- Crescimento negativo ou sem base comparável não vira taxa: fica indisponível.

-- Mesma apuração de get_capital_context: N meses-calendário completos de receita
-- com referência fiscal e emissão, comparados aos N anteriores; anualização composta.
create function private.capital_growth_annual(p_tenant uuid,p_today date) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare w integer; finish date; recent_start date; prev_start date; a numeric; b numeric; g numeric;
begin
 select window_months into w from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 w:=coalesce(w,6); finish:=date_trunc('month',p_today)::date;
 recent_start:=(finish-make_interval(months=>w))::date; prev_start:=(finish-make_interval(months=>2*w))::date;
 select coalesce(sum(amount) filter(where issued_on>=recent_start and issued_on<finish),0),
        coalesce(sum(amount) filter(where issued_on>=prev_start and issued_on<recent_start),0)
   into a,b from public.financial_titles
  where tenant_id=p_tenant and deleted_at is null and status='ativo' and kind='receita'
    and fiscal_reference is not null and btrim(fiscal_reference)<>'';
 if a>0 and b>0 then g:=power(power(a/b,1.0/w),12)-1; end if;
 return case when g between 0 and 10 then round(g,8) end;
end $$;
revoke all on function private.capital_growth_annual(uuid,date) from public,anon,authenticated;

-- Taxa de referência usada nas colunas de custo de capital de propostas, compras,
-- notas e títulos: política da diretoria, senão crescimento observado.
create or replace function private.get_capital_reference(p_tenant uuid) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare r numeric;
begin
 if auth.uid() is null or not coalesce((private.can(p_tenant,'finance',false) or private.can(p_tenant,'budget',false) or private.can(p_tenant,'stock',false)),false) then
  raise exception 'Referência de capital não autorizada' using errcode='42501';
 end if;
 select capital_annual_rate into r from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 return coalesce(r,private.capital_growth_annual(p_tenant,(now() at time zone 'America/Manaus')::date));
end $$;

-- Detalhe da taxa para a tela financeira: valor, origem e limite de juros correspondente.
create function private.get_capital_rate(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare policy numeric; growth numeric; rate numeric;
begin
 if auth.uid() is null or not private.can(p_tenant,'finance',false) then raise exception 'Indicador não autorizado' using errcode='42501'; end if;
 select capital_annual_rate into policy from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 growth:=private.capital_growth_annual(p_tenant,(now() at time zone 'America/Manaus')::date);
 rate:=coalesce(policy,growth);
 return jsonb_build_object('annual_rate',rate,'monthly_rate',case when rate is not null then power(1+rate,1.0/12)-1 end,
  'source',case when policy is not null then 'politica' when growth is not null then 'crescimento' else 'indisponivel' end,
  'growth_annual',growth,'policy_annual',policy);
end $$;
revoke all on function private.get_capital_rate(uuid) from public,anon;
grant execute on function private.get_capital_rate(uuid) to authenticated;
create function public.get_capital_rate(p_tenant uuid) returns jsonb
language sql stable security invoker set search_path='' as $$ select private.get_capital_rate(p_tenant) $$;
revoke all on function public.get_capital_rate(uuid) from public,anon;
grant execute on function public.get_capital_rate(uuid) to authenticated;
comment on function public.get_capital_rate(uuid) is 'Taxa de capital efetiva: política da diretoria ou crescimento observado do faturamento fiscal. monthly_rate é também o limite de juros mensais de referência para empréstimos.';
comment on column public.capital_settings.capital_annual_rate is 'Taxa efetiva anual de capital definida pela diretoria. Vazia: usa a taxa de crescimento observada do faturamento (decisão do proprietário).';
commit;
