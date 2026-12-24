begin;
-- Payment terms are distinct from production and delivery dates.
alter table public.proposals
 add column payment_term_days integer check(payment_term_days between 0 and 730),
 add column payment_term_basis text check(payment_term_basis in ('aprovacao','entrega')),
 add column payment_advance_rate numeric(10,8) check(payment_advance_rate between 0 and 1);
alter table public.proposals add constraint proposal_structured_terms check(
 (payment_term_days is null and payment_term_basis is null and payment_advance_rate is null)
 or (payment_term_days is not null and payment_term_basis is not null and payment_advance_rate is not null));
alter table public.purchase_items
 add column payment_term_days integer check(payment_term_days between 0 and 730),
 add column cash_unit_cost numeric(18,4) check(cash_unit_cost>0);
comment on column public.proposals.payment_term_days is 'Dias até pagar saldo, contados da aprovação ou entrega. Não é prazo fabril.';
comment on column public.proposals.payment_advance_rate is 'Parcela recebida no início (aprovação), em fração 0 a 1.';
comment on column public.purchase_items.payment_term_days is 'Prazo financeiro desde emissão/compra; não confundir com entrega.';
comment on column public.purchase_items.cash_unit_cost is 'Cotação à vista comparável, opcional; não inferida.';
grant usage on schema private to authenticated;
-- Only reference rate is exposed to budget/stock roles; no disclosure of treasury balances.
create function private.get_capital_reference(p_tenant uuid) returns numeric
language plpgsql stable security definer set search_path='' as $$
declare r numeric;
begin
 if auth.uid() is null or not coalesce((private.can(p_tenant,'finance',false) or private.can(p_tenant,'budget',false) or private.can(p_tenant,'stock',false)),false) then
  raise exception 'Referência de capital não autorizada' using errcode='42501';
 end if;
 select capital_annual_rate into r from public.capital_settings where tenant_id=p_tenant and deleted_at is null;
 return r;
end $$;
revoke all on function private.get_capital_reference(uuid) from public,anon;
grant execute on function private.get_capital_reference(uuid) to authenticated;
create function public.get_capital_reference(p_tenant uuid) returns numeric
language sql stable security invoker set search_path='' as $$ select private.get_capital_reference(p_tenant) $$;
revoke all on function public.get_capital_reference(uuid) from public,anon;
grant execute on function public.get_capital_reference(uuid) to authenticated;
-- Restricted to installment schedules of invoices visible in the stock/finance area.
create function private.get_capital_invoice_terms(p_tenant uuid,p_ids uuid[]) returns table(invoice_id uuid,amount numeric,due_on date)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce((private.can(p_tenant,'stock',false) or private.can(p_tenant,'finance',false)),false) then
  raise exception 'Condições de NF não autorizadas' using errcode='42501';
 end if;
 if coalesce(cardinality(p_ids),0)>50 then raise exception 'Máximo de 50 notas por consulta'; end if;
 if (select count(*) from public.financial_titles t join public.purchase_invoices i on i.tenant_id=t.tenant_id and i.id=t.purchase_invoice_id where t.tenant_id=p_tenant and i.id=any(p_ids) and t.deleted_at is null and i.deleted_at is null and t.status='ativo' and t.kind='despesa')>1000 then raise exception 'Cronograma de parcelas excede o limite';end if;
 return query select t.purchase_invoice_id,t.amount,t.due_on from public.financial_titles t
 join public.purchase_invoices i on i.tenant_id=t.tenant_id and i.id=t.purchase_invoice_id
 where t.tenant_id=p_tenant and i.id=any(p_ids) and t.deleted_at is null and i.deleted_at is null and t.status='ativo' and t.kind='despesa'
 order by t.purchase_invoice_id,t.due_on,t.id;
end $$;
revoke all on function private.get_capital_invoice_terms(uuid,uuid[]) from public,anon;
grant execute on function private.get_capital_invoice_terms(uuid,uuid[]) to authenticated;
create function public.get_capital_invoice_terms(p_tenant uuid,p_ids uuid[]) returns table(invoice_id uuid,amount numeric,due_on date)
language sql stable security invoker set search_path='' as $$ select * from private.get_capital_invoice_terms(p_tenant,p_ids) $$;
revoke all on function public.get_capital_invoice_terms(uuid,uuid[]) from public,anon;
grant execute on function public.get_capital_invoice_terms(uuid,uuid[]) to authenticated;
commit;
