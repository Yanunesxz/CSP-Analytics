-- Contas a Pagar (decisão 0081, pedido do dono em 10/12/2026: "analisar inteiro e com opus todos"; "deixe opus como
-- padrão"): a leitura pela IA passa a usar o Opus 5.5 por padrão (continua trocável no card "Leitura pela IA" do
-- Resumo). O teto do dia não muda aqui: o dono subiu só por hoje pelo SQL Editor.
-- Idempotente. Para reverter:
--   alter table mkt.ap_settings alter column ai_model set default 'claude-sonnet-5-5';
--   update mkt.ap_settings set ai_model = 'claude-sonnet-5-5';

alter table mkt.ap_settings alter column ai_model set default 'claude-opus-5-5';
update mkt.ap_settings set ai_model = 'claude-opus-5-5' where ai_model <> 'claude-opus-5-5';
insert into mkt.ap_settings (is_singleton, ai_model) values (true, 'claude-opus-5-5')
on conflict (is_singleton) do nothing;
