-- Migração · Contas a Pagar (decisão 0081): o Opus 5.5 vira o modelo padrão da leitura pela IA (pedidos do dono em
-- 10/12/2026: "analisar inteiro e com opus todos"; "deixe opus como padrão")
--
-- O que faz:
--   - mkt.ap_settings.ai_model passa a ter o Opus 5.5 como padrão, e a configuração atual muda para ele (continua
--     trocável no card "Leitura pela IA" do Resumo).
--   - O teto do dia não muda aqui (o dono subiu só por hoje pelo SQL Editor).
-- Risco: baixo. Só a configuração da leitura; o Opus custa mais por leitura (limite em dólar no Console).
-- Como reverter (só no projeto de teste, antes de produção, e depois de reverter as migrações seguintes):
--   alter table mkt.ap_settings alter column ai_model set default 'claude-sonnet-5-5';
--   update mkt.ap_settings set ai_model = 'claude-sonnet-5-5';
-- Conferir (como o dono, no SQL Editor):
--   select api.ap_ai_settings() ->> 'model';

alter table mkt.ap_settings alter column ai_model set default 'claude-opus-5-5';
update mkt.ap_settings set ai_model = 'claude-opus-5-5' where ai_model <> 'claude-opus-5-5';
insert into mkt.ap_settings (is_singleton, ai_model) values (true, 'claude-opus-5-5')
on conflict (is_singleton) do nothing;
