-- Migração · Contas a Pagar (decisão 0079): pesquisar em todas as contas e tudo sempre na ordem do código (pedidos do
-- dono em 10/12/2026: "função pesquisar ... todos de todos os boletos, até dos pagos e não pagos"; "coloque para
-- sempre aparecerem em ordem")
--
-- O que faz:
--   - api.ap_list aceita search: procura em todas as contas (pagas e em aberto, qualquer mês) pelo código, nome,
--     descrição, observação, Pix, nome do arquivo, linha digitável ou CNPJ (4 dígitos ou mais), valor (1.234,56) e
--     código do comprovante ligado. A empresa escolhida continua valendo; a aba, o mês e os outros filtros não.
--   - As contas e os comprovantes saem sempre na ordem do número do código (CAP-0001, CAP-0002...).
-- Risco: baixo. Só a função de leitura; nada grava.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   reaplicar api.ap_list de 20261209240000_contas_desconto_observacao.sql;
-- Conferir (como o dono, no SQL Editor):
--   select jsonb_path_query_array(api.ap_list('{"search": "sabesp"}'), '$.bills[*].code');

create or replace function api.ap_list(p_filters jsonb) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  v_tab text := coalesce(p_filters->>'tab', 'pending');
  v_company text := nullif(p_filters->>'company', '');
  v_scheduled text := nullif(p_filters->>'scheduled', '');
  v_method text := nullif(p_filters->>'method', '');
  -- Pesquisa (decisão 0079): em todos os boletos, pagos e em aberto, sem olhar a aba nem o mês.
  v_busca text := nullif(btrim(coalesce(p_filters->>'search', '')), '');
  v_chave text;
  v_digitos text;
  v_centavos bigint;
  v_month date;
  v_end date;
  v_bills jsonb;
  v_receipts jsonb;
  v_counts jsonb;
begin
  if not authz.can('view_payables') then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  if v_tab not in ('pending', 'issues', 'paid', 'receipts', 'all')
     or (p_filters ? 'month' and coalesce(p_filters->>'month', '') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
     or (v_company is not null and v_company not in ('cs', 'plumene', 'alune', 'corpo_natural'))
     or (v_scheduled is not null and v_scheduled not in ('yes', 'no'))
     or (v_method is not null and v_method not in ('boleto', 'pix')) then
    raise sqlstate 'PT400' using message = 'CAP-400';
  end if;
  -- Sócio de uma empresa só (decisão 0062): a empresa dele vale sempre, peça a tela o que pedir.
  if authz.only_brand() is not null then
    v_company := authz.only_brand()::text;
  end if;
  if v_busca is not null then
    v_tab := 'all';
    v_scheduled := null;
    v_method := null;
    v_chave := lower(translate(v_busca, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
                                         'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'));
    v_digitos := nullif(regexp_replace(v_busca, '\D', '', 'g'), '');
    -- Valor digitado (1.234,56 ou 1234,56 ou 1234.56) vira centavos.
    if v_busca ~ '^(R\$\s*)?[0-9]{1,3}(\.[0-9]{3})*,[0-9]{2}$' or v_busca ~ '^(R\$\s*)?[0-9]+[,.][0-9]{2}$' then
      v_centavos := regexp_replace(v_busca, '\D', '', 'g')::bigint;
    end if;
  end if;
  v_month := coalesce(to_date(p_filters->>'month' || '-01', 'YYYY-MM-DD'), date_trunc('month', mkt.today())::date);
  v_end := (v_month + interval '1 month')::date - 1;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.ordem1, x.ordem2, x.code), '[]') into v_bills
    from (
      select b.id, b.code, b.company, b.category, b.beneficiary, b.beneficiary_doc, b.description,
             to_char(b.competence_on, 'YYYY-MM') as competence, b.due_on, b.amount_cents, b.digitable_line,
             b.file_path, b.file_name, b.payment_status, b.paid_on, b.paid_cents, b.system_status, b.notes,
             b.updated_at, (b.due_on < mkt.today() and b.payment_status <> 'paid') as is_overdue,
             to_jsonb(mkt.ap_issues_of(b)) as issues, b.scheduled_at,
             b.payment_method, b.pix_code, b.discount_cents, b.discount_note,
             (select r.code from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1) as receipt_code,
             (select r.file_path from mkt.ap_receipts r where r.bill_id = b.id order by r.created_at limit 1)
               as receipt_file_path,
             -- Sempre na ordem do código (pedido do dono em 10/12/2026: "coloque para sempre aparecerem em ordem").
             coalesce(nullif(regexp_replace(b.code, '\D', '', 'g'), '')::bigint, 0) as ordem1,
             b.created_at as ordem2
        from mkt.ap_bills b
       where (v_company is null or b.company = v_company)
         and (v_scheduled is null or (b.scheduled_at is not null) = (v_scheduled = 'yes'))
         and (v_method is null or b.payment_method = v_method)
         and (v_busca is null
              or exists (
                   select 1
                     from unnest(array[b.code, b.beneficiary, b.description, b.notes, b.pix_code, b.file_name,
                                       b.discount_note]) as t(texto)
                    where lower(translate(t.texto, 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇáàâãäéèêëíìîïóòôõöúùûüç',
                                                   'AAAAAEEEEIIIIOOOOOUUUUCaaaaaeeeeiiiiooooouuuuc'))
                          like '%' || v_chave || '%')
              or (length(v_digitos) >= 4
                  and (b.digitable_line like '%' || v_digitos || '%' or b.beneficiary_doc like '%' || v_digitos || '%'))
              or (v_centavos is not null
                  and v_centavos in (b.amount_cents, b.paid_cents, b.amount_cents - coalesce(b.discount_cents, 0)))
              or exists (select 1 from mkt.ap_receipts r
                          where r.bill_id = b.id and lower(r.code) like '%' || v_chave || '%'))
         and case v_tab
               when 'pending' then b.payment_status <> 'paid'
               when 'issues' then b.payment_status <> 'paid' and cardinality(mkt.ap_issues_of(b)) > 0
               when 'paid' then b.payment_status = 'paid' and b.paid_on between v_month and v_end
               when 'receipts' then false
               else true
             end
       limit 500
    ) x;

  select coalesce(jsonb_agg(to_jsonb(y) order by coalesce(nullif(regexp_replace(y.code, '\D', '', 'g'), '')::bigint, 0)), '[]')
    into v_receipts
    from (
      select r.id, r.code, r.link_status, r.pix_id, r.paid_on, r.amount_cents, r.payee, r.is_scheduled,
             r.file_path, r.file_name, r.notes, r.created_at,
             (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'code', b.code, 'company', b.company,
                                                           'beneficiary', b.beneficiary, 'due_on', b.due_on,
                                                           'amount_cents', b.amount_cents, 'score', c.score)
                                        order by c.score desc, b.due_on), '[]')
                from mkt.ap_open_candidates(r.id) c join mkt.ap_bills b on b.id = c.bill_id
               where v_company is null or b.company = v_company) as candidates
        from mkt.ap_receipts r
       where v_tab in ('receipts', 'all') and v_busca is null and r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid())
       limit 500
    ) y;

  select jsonb_build_object(
           'pending', count(*) filter (where b.payment_status = 'pending'),
           'scheduled', count(*) filter (where b.payment_status <> 'paid' and b.scheduled_at is not null),
           'issues', count(*) filter (where b.payment_status <> 'paid' and cardinality(mkt.ap_issues_of(b)) > 0),
           'pix', count(*) filter (where b.payment_status <> 'paid' and b.payment_method = 'pix'),
           'boleto', count(*) filter (where b.payment_status <> 'paid' and b.payment_method = 'boleto'),
           'overdue', count(*) filter (where b.payment_status <> 'paid' and b.due_on < mkt.today()),
           'informed_no_receipt', count(*) filter (where b.payment_status = 'informed_no_receipt'),
           'to_post', count(*) filter (where b.payment_status = 'paid' and b.system_status in ('to_define', 'to_post')),
           'receipts_to_review', (select count(*) from mkt.ap_receipts r where r.link_status in ('unlinked', 'to_review') and (authz.only_brand() is null or r.created_by = auth.uid())))
    into v_counts
    from mkt.ap_bills b
   where v_company is null or b.company = v_company;

  return jsonb_build_object('has_data', exists (select 1 from mkt.ap_bills) or exists (select 1 from mkt.ap_receipts),
                            'month', to_char(v_month, 'YYYY-MM'), 'bills', v_bills, 'receipts', v_receipts,
                            'counts', v_counts);
end $$;
