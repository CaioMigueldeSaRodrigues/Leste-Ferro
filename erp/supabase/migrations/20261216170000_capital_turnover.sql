begin;
-- Decisão do proprietário (16/12, revisão): a taxa de capital é o RENDIMENTO DO
-- GIRO LÍQUIDO = lucro líquido médio ÷ custo operacional médio, ao mês.
-- Leitura: cada R$ 1 aplicado na operação volta com X% de lucro por mês. É o que o
-- dinheiro deixa de render quando fica parado (venda parcelada), o que rende quando
-- fica no caixa (compra parcelada) e o teto aceitável de juros de empréstimo.
-- Premissa: o custo do mês gira dentro do mês (giro mensal).
-- Lucro = faturamento fiscal (emissão) − despesas (competência), N meses completos.
create function private.capital_turnover(p_tenant uuid,p_today date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare w integer; finish date; start date; rev numeric; cost numeric; profit numeric; rm numeric;
begin
 select window_months into w from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 w:=coalesce(w,6); finish:=date_trunc('month',p_today)::date; start:=(finish-make_interval(months=>w))::date;
 select coalesce(sum(amount) filter(where kind='receita' and fiscal_reference is not null and btrim(fiscal_reference)<>'' and issued_on>=start and issued_on<finish),0),
        coalesce(sum(amount) filter(where kind='despesa' and competence_on>=start and competence_on<finish),0)
   into rev,cost from public.financial_titles where tenant_id=p_tenant and deleted_at is null and status='ativo';
 profit:=rev-cost;
 if cost>0 and profit>0 then rm:=profit/cost; end if;
 return jsonb_build_object('months',w,'start',start,'end_exclusive',finish,'revenue',rev,'operating_cost',cost,'net_profit',profit,
  'avg_monthly_profit',round(profit/w,2),'avg_monthly_cost',round(cost/w,2),
  'monthly_rate',rm,'annual_rate',case when rm is not null then power(1+rm,12)-1 end,
  'usable',rm is not null and rm<=1);
end $$;
revoke all on function private.capital_turnover(uuid,date) from public,anon,authenticated;

-- get_capital_reference (colunas contextuais) usa esta função: agora giro líquido anualizado.
create or replace function private.capital_growth_annual(p_tenant uuid,p_today date) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare r jsonb:=private.capital_turnover(p_tenant,p_today);
begin
 return case when (r->>'usable')::boolean then round((r->>'annual_rate')::numeric,8) end;
end $$;
revoke all on function private.capital_growth_annual(uuid,date) from public,anon,authenticated;
comment on function private.capital_growth_annual(uuid,date) is 'Nome histórico: devolve a taxa anual do giro líquido (lucro líquido ÷ custo operacional, ao mês, capitalizado).';

create or replace function private.get_capital_rate(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare policy numeric; turnover jsonb; base numeric; rate numeric; d date:=(now() at time zone 'America/Manaus')::date;
begin
 if auth.uid() is null or not private.can(p_tenant,'finance',false) then raise exception 'Indicador não autorizado' using errcode='42501'; end if;
 select capital_annual_rate into policy from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 turnover:=private.capital_turnover(p_tenant,d);
 base:=case when (turnover->>'usable')::boolean then round((turnover->>'annual_rate')::numeric,8) end;
 rate:=coalesce(policy,base);
 return jsonb_build_object('annual_rate',rate,'monthly_rate',case when rate is not null then power(1+rate,1.0/12)-1 end,
  'source',case when policy is not null then 'politica' when base is not null then 'giro' else 'indisponivel' end,
  'base_annual',base,'policy_annual',policy,'turnover',turnover,'net',private.capital_net_growth(p_tenant,d));
end $$;
comment on function public.get_capital_rate(uuid) is 'Taxa de capital efetiva: política da diretoria ou rendimento do giro líquido (lucro líquido ÷ custo operacional, ao mês). monthly_rate é o teto de juros mensais aceitável para empréstimos.';
-- Giro líquido pode passar de 1000% a.a.: aceita até 100% ao mês (4095% a.a.).
alter table public.capital_settings drop constraint if exists capital_settings_capital_annual_rate_check;
alter table public.capital_settings add constraint capital_settings_capital_annual_rate_check check(capital_annual_rate between 0 and 4095);
comment on column public.capital_settings.capital_annual_rate is 'Taxa efetiva anual de capital definida pela diretoria. Vazia: usa o rendimento do giro líquido (lucro líquido médio ÷ custo operacional médio).';
commit;
