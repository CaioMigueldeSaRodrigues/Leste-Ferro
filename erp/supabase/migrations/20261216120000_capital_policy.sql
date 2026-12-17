begin;
-- Existing tenant-level RLS, audit, soft-delete and unique tenant remain in force.
alter table public.capital_settings
  add column capital_annual_rate numeric(12,8) check(capital_annual_rate between 0 and 10),
  add column growth_target_annual numeric(12,8) check(growth_target_annual between 0 and 10),
  add column minimum_margin numeric(10,8) check(minimum_margin between 0 and 0.99),
  add column loan_cet_limit_monthly numeric(10,8) check(loan_cet_limit_monthly between 0 and 1);
comment on column public.capital_settings.capital_annual_rate is 'Taxa efetiva anual de capital definida pela diretoria. Não inferida do crescimento da receita.';
comment on column public.capital_settings.growth_target_annual is 'Meta anual para provisionamento gerencial de reinvestimento sobre custo de produção e duração do cenário. Não é retorno sobre capital.';
comment on column public.capital_settings.minimum_margin is 'Margem mínima sobre preço líquido de venda, depois de custos, provisão e encargos do cenário.';
comment on column public.capital_settings.loan_cet_limit_monthly is 'Teto mensal efetivo de CET da política interna; não é limite legal ou oferta de crédito.';
revoke execute on function public.get_capital_cost(uuid,date) from authenticated;
comment on function public.get_capital_cost(uuid,date) is 'Indicadores históricos legados. Crescimento de receita não é retorno sobre capital; não utilizar mismatch.max_loan_monthly_rate, advice ou purchase_gain para decisão de crédito. A política econômica é apurada por operação.';
-- Source metrics are computed over complete months; monthly growth is geometric.
create function public.get_capital_context(p_tenant uuid,p_today date default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 d date:=coalesce(p_today,(now() at time zone 'America/Manaus')::date);
 w integer; finish date; recent_start date; prev_start date;
 a numeric; b numeric; days integer; pay numeric; pmp numeric; pmr numeric; g numeric;
begin
 if not private.can(p_tenant,'finance',false) then raise exception 'Indicador não autorizado' using errcode='42501'; end if;
 if d<date '2000-01-01' or d>(now() at time zone 'America/Manaus')::date then raise exception 'Data inválida'; end if;
 select window_months into w from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 w:=coalesce(w,6); finish:=date_trunc('month',d)::date;
 recent_start:=(finish-make_interval(months=>w))::date;prev_start:=(finish-make_interval(months=>2*w))::date; days:=finish-recent_start;
 select coalesce(sum(amount) filter(where kind='receita' and fiscal_reference is not null and btrim(fiscal_reference)<>'' and issued_on>=recent_start and issued_on<finish),0),
 coalesce(sum(amount) filter(where kind='receita' and fiscal_reference is not null and btrim(fiscal_reference)<>'' and issued_on>=prev_start and issued_on<recent_start),0),
 coalesce(sum(amount) filter(where kind='despesa' and competence_on>=recent_start and competence_on<finish),0),
 sum(amount*greatest(due_on-coalesce(issued_on,competence_on),0)) filter(where kind='despesa' and competence_on>=recent_start and competence_on<finish)/nullif(sum(amount) filter(where kind='despesa' and competence_on>=recent_start and competence_on<finish),0),
 sum(amount*greatest(due_on-coalesce(issued_on,competence_on),0)) filter(where kind='receita' and competence_on>=recent_start and competence_on<finish)/nullif(sum(amount) filter(where kind='receita' and competence_on>=recent_start and competence_on<finish),0)
 into a,b,pay,pmp,pmr from public.financial_titles
 where tenant_id=p_tenant and deleted_at is null and status='ativo';
 if a>0 and b>0 then g:=power(a/b,1.0/w)-1; end if;
 return jsonb_build_object('months',w,'recent_start',recent_start,'end_exclusive',finish,'prior_start',prev_start,
 'recent_revenue',a,'prior_revenue',b,'growth_monthly',g,'growth_annual',case when g is not null then power(1+g,12)-1 end,
 'pmp',pmp,'pmr',pmr,'daily_expenses',pay/greatest(days,1),
 'gap_estimate',case when pmp is not null and pmr is not null then greatest(pmr-pmp,0)*pay/greatest(days,1) end);
end $$;
revoke all on function public.get_capital_context(uuid,date) from public,anon;
grant execute on function public.get_capital_context(uuid,date) to authenticated;
comment on function public.get_capital_context(uuid,date) is 'Crescimento observado do faturamento fiscal em janelas de meses completos e prazos contratados ponderados. Gap é aproximação de exposição, não saldo ou crédito recomendado.';
commit;
