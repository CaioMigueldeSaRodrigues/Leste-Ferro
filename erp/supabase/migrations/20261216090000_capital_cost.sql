-- Custo de capital pela taxa de crescimento da própria empresa (não pela Selic).
-- Ideia: cada real que fica no caixa pode ser reinvestido na operação e render o
-- mesmo que a empresa cresce. Por isso:
--  * comprar a prazo GANHA o crescimento do período em que o dinheiro fica no caixa;
--  * receber depois de pagar (PMR > PMP) PERDE esse crescimento sobre o capital empatado.
-- Todas as taxas são mensais; prazos em dias, convertidos por 30 dias/mês.
begin;

create table public.capital_settings (
 id uuid not null default gen_random_uuid(),
 tenant_id uuid not null references public.tenants(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid references auth.users(id),
 deleted_at timestamptz,
 version integer not null default 1 check(version>0),
 primary key(id),
 unique(tenant_id,id),
 unique(tenant_id),
 -- Taxa mensal informada pela empresa; quando preenchida substitui a taxa apurada.
 manual_monthly_rate numeric(9,6) check(manual_monthly_rate is null or manual_monthly_rate between -0.5 and 1),
 -- Taxa mensal de uma proposta de empréstimo, para comparar com o crescimento.
 loan_monthly_rate numeric(9,6) check(loan_monthly_rate is null or loan_monthly_rate between 0 and 1),
 -- Janela de apuração: crescimento compara os últimos N meses com os N anteriores.
 window_months integer not null default 6 check(window_months between 3 and 12)
);
alter table public.capital_settings enable row level security;
revoke all on public.capital_settings from anon,authenticated;
grant select,insert,update on public.capital_settings to authenticated;
create trigger a_touch before insert or update on public.capital_settings for each row execute function private.touch();
create trigger z_audit after insert or update on public.capital_settings for each row execute function private.audit();
create policy read_rows on public.capital_settings for select to authenticated using(deleted_at is null and private.can(tenant_id,'finance',false));
create policy insert_rows on public.capital_settings for insert to authenticated with check(private.can(tenant_id,'finance',true) and deleted_at is null);
create policy update_rows on public.capital_settings for update to authenticated using(private.can(tenant_id,'finance',true) and deleted_at is null) with check(private.can(tenant_id,'finance',true) and deleted_at is null);
comment on table public.capital_settings is 'Parâmetros do indicador custo de capital (taxa de crescimento manual, taxa de empréstimo, janela).';

create function public.get_capital_cost(p_tenant uuid,p_as_of date default null) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 d date:=coalesce(p_as_of,(now() at time zone 'America/Manaus')::date);
 s public.capital_settings%rowtype;
 w integer; recent_start date; prev_start date; window_days integer;
 rev_recent numeric; rev_prev numeric; buy_recent numeric;
 g_auto numeric; g numeric; g_source text; g_eff numeric;
 pmp numeric; pmr numeric; gap numeric; daily_buy numeric;
 ar_open numeric; ap_open numeric; ar_after numeric; ap_after numeric;
 gain_period numeric; gain_open numeric; breakeven_discount numeric;
 tied numeric; loss_month numeric; loss_year numeric; max_interest numeric;
 loan numeric; loan_interest numeric; advice text; payables jsonb;
begin
 if not private.can(p_tenant,'finance',false) then raise exception 'Indicador financeiro não autorizado' using errcode='42501'; end if;
 if d < date '2000-01-01' or d > (now() at time zone 'America/Manaus')::date + 366 then raise exception 'Data de referência inválida'; end if;
 select * into s from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 w:=coalesce(s.window_months,6);
 recent_start:=(d - make_interval(months=>w))::date;
 prev_start:=(d - make_interval(months=>2*w))::date;
 window_days:=greatest(d-recent_start,1);

 -- 1. Taxa de crescimento: receita faturada (competência) dos últimos N meses x N meses anteriores, composta ao mês.
 select coalesce(sum(amount) filter(where kind='receita' and competence_on>=recent_start and competence_on<d),0),
        coalesce(sum(amount) filter(where kind='receita' and competence_on>=prev_start and competence_on<recent_start),0),
        coalesce(sum(amount) filter(where kind='despesa' and competence_on>=recent_start and competence_on<d),0)
   into rev_recent,rev_prev,buy_recent
   from public.financial_titles where tenant_id=p_tenant and status='ativo' and deleted_at is null;
 if rev_recent>0 and rev_prev>0 then g_auto:=round(power(rev_recent/rev_prev,1.0/w)-1,6); end if;
 if s.manual_monthly_rate is not null then g:=s.manual_monthly_rate; g_source:='manual';
 elsif g_auto is not null then g:=g_auto; g_source:='automatica';
 else g:=null; g_source:='indisponivel'; end if;
 -- Crescimento negativo não gera "ganho" ao segurar caixa: usa zero nos valores e sinaliza.
 g_eff:=greatest(coalesce(g,0),0);

 -- 2. Prazos médios ponderados por valor (emissão, ou competência, até o vencimento).
 select round(sum(amount*greatest(due_on-coalesce(issued_on,competence_on),0)) filter(where kind='despesa')/nullif(sum(amount) filter(where kind='despesa'),0),1),
        round(sum(amount*greatest(due_on-coalesce(issued_on,competence_on),0)) filter(where kind='receita')/nullif(sum(amount) filter(where kind='receita'),0),1),
        coalesce(sum(amount*(power(1+g_eff,greatest(due_on-coalesce(issued_on,competence_on),0)/30.0)-1)) filter(where kind='despesa'),0)
   into pmp,pmr,gain_period
   from public.financial_titles where tenant_id=p_tenant and status='ativo' and deleted_at is null and competence_on>=recent_start and competence_on<d;

 -- 3. Saldos em aberto e ganho que ainda será obtido nas compras a prazo em aberto.
 select coalesce(sum(open_amount) filter(where kind='receita'),0),coalesce(sum(open_amount) filter(where kind='despesa'),0),
        coalesce(sum(open_amount) filter(where kind='receita' and due_on>=d),0),coalesce(sum(open_amount) filter(where kind='despesa' and due_on>=d),0),
        coalesce(sum(open_amount*(power(1+g_eff,greatest(due_on-d,0)/30.0)-1)) filter(where kind='despesa'),0)
   into ar_open,ap_open,ar_after,ap_after,gain_open
   from public.finance_balances where tenant_id=p_tenant and open_amount>0;

 select coalesce(jsonb_agg(x order by x.gain desc,x.due_on),'[]'::jsonb) into payables from (
  select b.id,b.reference,b.category,b.due_on,b.open_amount,
   greatest(b.due_on-coalesce(b.issued_on,b.competence_on),0) term_days,
   greatest(b.due_on-d,0) remaining_days,
   round(b.open_amount*(power(1+g_eff,greatest(b.due_on-d,0)/30.0)-1),2) gain,
   round(1-power(1+g_eff,-(greatest(b.due_on-coalesce(b.issued_on,b.competence_on),0))/30.0),6) breakeven_discount
  from public.finance_balances b where b.tenant_id=p_tenant and b.kind='despesa' and b.open_amount>0
  order by 8 desc,b.due_on limit 10) x;

 -- Desconto à vista que empata com pagar no prazo médio: acima dele, pagar à vista compensa.
 if pmp is not null then breakeven_discount:=round(1-power(1+g_eff,-pmp/30.0),6); end if;

 -- 4. Descasamento de prazo: a empresa paga antes de receber quando PMR > PMP.
 gap:=case when pmp is not null and pmr is not null then round(pmr-pmp,1) end;
 daily_buy:=buy_recent/window_days;
 if gap is not null and gap>0 then
  tied:=round(daily_buy*gap,2);                                  -- capital empatado financiando clientes
  loss_month:=round(tied*g_eff,2);                               -- crescimento perdido por mês
  loss_year:=round(tied*(power(1+g_eff,12)-1),2);                -- crescimento perdido em 12 meses
  max_interest:=round(tied*(power(1+g_eff,gap/30.0)-1),2);      -- juros máximos que empatam com o crescimento
  loan:=s.loan_monthly_rate;
  if loan is not null then loan_interest:=round(tied*(power(1+loan,gap/30.0)-1),2); end if;
  advice:=case
   when g is null then 'Sem taxa de crescimento: informe a taxa manual ou acumule ao menos '||(2*w)||' meses de faturamento.'
   when g_eff=0 then 'A empresa não está crescendo: qualquer juro de empréstimo é perda. Negocie prazo com fornecedores ou antecipe clientes.'
   when loan is null then 'Empréstimo só compensa com juros abaixo de '||replace(to_char(g_eff*100,'FM990.00'),'.',',')||'% ao mês e prazo de até '||ceil(gap)||' dias.'
   when loan<g_eff then 'Empréstimo compensa: juros de '||replace(to_char(loan*100,'FM990.00'),'.',',')||'% ao mês abaixo do crescimento. Prazo máximo de '||ceil(gap)||' dias.'
   else 'Empréstimo não compensa: juros de '||replace(to_char(loan*100,'FM990.00'),'.',',')||'% ao mês acima do crescimento de '||replace(to_char(g_eff*100,'FM990.00'),'.',',')||'%.' end;
 else
  advice:=case when gap is null then 'Sem títulos suficientes no período para apurar os prazos médios.'
   else 'Fornecedores financiam a operação (prazo de pagamento maior ou igual ao de recebimento): não há perda de capital nem necessidade de empréstimo.' end;
 end if;

 return jsonb_build_object(
  'as_of',d,'window_months',w,'window_start',recent_start,
  'growth',jsonb_build_object('monthly_rate',g,'annual_rate',case when g is not null then round(power(1+g,12)-1,6) end,
    'source',g_source,'automatic_rate',g_auto,'manual_rate',s.manual_monthly_rate,'effective_rate',g_eff,'negative',coalesce(g,0)<0,
    'revenue_recent',rev_recent,'revenue_previous',rev_prev),
  'terms',jsonb_build_object('pmp_days',pmp,'pmr_days',pmr,'gap_days',gap,'daily_payables',round(daily_buy,2)),
  'balances',jsonb_build_object('receivable_open',ar_open,'payable_open',ap_open,'receivable_from_today',ar_after,'payable_from_today',ap_after,
    'payable_below_receivable',ap_after<ar_after),
  'purchase_gain',jsonb_build_object('period_gain',round(gain_period,2),'open_gain',round(gain_open,2),'breakeven_discount',breakeven_discount,'top_payables',payables),
  'mismatch',jsonb_build_object('active',coalesce(gap>0,false),'tied_capital',tied,'capital_loss_month',loss_month,'capital_loss_year',loss_year,
    'max_loan_monthly_rate',case when gap>0 then g_eff end,'max_interest',max_interest,'max_loan_days',case when gap>0 then ceil(gap)::integer end,
    'loan_monthly_rate',loan,'loan_interest',loan_interest,'loan_advantage',case when loan_interest is not null then max_interest-loan_interest end),
  'advice',advice);
end $$;
revoke all on function public.get_capital_cost(uuid,date) from public,anon;
grant execute on function public.get_capital_cost(uuid,date) to authenticated;
comment on function public.get_capital_cost(uuid,date) is 'Custo de capital pela taxa de crescimento: ganho na compra a prazo, perda por descasamento PMR>PMP, juros e prazo máximos de empréstimo.';
commit;
