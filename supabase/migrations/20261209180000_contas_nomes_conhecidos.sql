-- Migração · Contas a Pagar: nomes de beneficiário já usados (pedido do dono em 09/12/2026: "ja tem nomes padroes
-- em alguns boletos mas ta puxando uns nomes nada ve mesmo que seja o mesmo modelo de boleto" e "Fransci... nao
-- termina de escrever o nome todo completo")
--
-- O que faz:
--   - api.ap_payees(): os beneficiários já gravados, um por CNPJ (ou pelo nome, sem CNPJ), com a grafia mais usada
--     e o número de boletos. A tela usa a lista para trocar o nome lido pelo nome que já existe (mesmo CNPJ ou nome
--     quase igual) e para completar o nome enquanto a pessoa digita. O sócio de uma empresa só vê os nomes dela.
-- Risco: baixo. Só leitura, função nova.
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   drop function api.ap_payees();
-- Conferir (como o dono, no SQL Editor):
--   select jsonb_array_length(api.ap_payees());

create or replace function api.ap_payees() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not (authz.can('edit_payables') or authz.can('view_payables')) then
    raise sqlstate 'PT403' using message = 'CAP-403';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'doc', x.doc, 'uses', x.uses)
                              order by x.uses desc, x.name), '[]')
      from (select distinct on (k.chave) k.name, k.doc, k.total as uses
              from (select b.beneficiary as name, b.beneficiary_doc as doc,
                           coalesce(b.beneficiary_doc, mkt.ap_name_key(b.beneficiary)) as chave,
                           count(*) over (partition by coalesce(b.beneficiary_doc, mkt.ap_name_key(b.beneficiary)))
                             as total,
                           count(*) over (partition by coalesce(b.beneficiary_doc, mkt.ap_name_key(b.beneficiary)),
                                                       b.beneficiary) as desta,
                           b.updated_at
                      from mkt.ap_bills b
                     where mkt.ap_name_key(b.beneficiary) is not null
                       and (authz.only_brand() is null or b.company = authz.only_brand()::text)) k
             order by k.chave, k.desta desc, k.updated_at desc) x);
end $$;

revoke all on function api.ap_payees() from public, anon;
grant execute on function api.ap_payees() to authenticated;
