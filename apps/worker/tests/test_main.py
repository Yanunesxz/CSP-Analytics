"""A entrada do worker nunca escreve a conexão (nem a senha) no log quando ela vem errada."""

import pytest

from csp_worker import __main__ as entrada

SENHA = "senha-inventada-para-o-teste-0123456789abcdef"


@pytest.mark.parametrize(
    "url",
    [
        SENHA,
        f"postgresql://mkt_worker:{SENHA}",
        "mysql://u:p@host/db",
        "postgresql://u:p@",
    ],
)
def test_url_errada_sai_sem_mostrar_o_valor(url, monkeypatch, caplog, capsys):
    monkeypatch.setattr(entrada, "ESPERA_NO_FIM", 0)
    monkeypatch.setenv("WORKER_DATABASE_URL", url)
    assert entrada.main(["ga4"]) == 2
    saida = caplog.text + "".join(capsys.readouterr())
    assert "fora do formato" in saida
    assert SENHA not in saida
    assert url not in saida


@pytest.mark.parametrize(
    "url",
    [
        "postgresql://mkt_worker.abc:segredo@aws-0-sa-east-1.pooler.supabase.com:5432/postgres",
        "postgres://u:p@localhost/db",
    ],
)
def test_url_certa_passa(url):
    assert entrada.url_de_banco_valida(url)


class _Resposta:
    def __init__(self, status, corpo):
        self.status_code = status
        self._corpo = corpo

    def json(self):
        if self._corpo is None:
            raise ValueError("sem json")
        return self._corpo


@pytest.mark.parametrize(
    ("corpo", "motivo"),
    [
        ({"error": {"status": "PERMISSION_DENIED", "details": [{"reason": "SERVICE_DISABLED"}]}}, "SERVICE_DISABLED"),
        ({"error": {"status": "PERMISSION_DENIED", "message": "x"}}, "PERMISSION_DENIED"),
        (None, None),
    ],
)
def test_motivo_do_google(corpo, motivo):
    from csp_worker.google import motivo_do_google

    assert motivo_do_google(_Resposta(403, corpo)) == motivo


def test_api_desligada_diz_o_que_fazer():
    from csp_worker.ga4 import ErroDoGa4
    from csp_worker.google import chamada_http

    class Sessao:
        def post(self, *a, **k):
            return _Resposta(403, {"error": {"details": [{"reason": "SERVICE_DISABLED"}]}})

    with pytest.raises(ErroDoGa4) as erro:
        chamada_http(Sessao())("https://x", {})
    assert "Data API" in str(erro.value)


def test_sigterm_no_meio_da_rodada_vira_linha_no_log(monkeypatch, caplog, capsys):
    import os
    import signal

    monkeypatch.setattr(entrada, "ESPERA_NO_FIM", 0)

    def rodar_e_ser_parado(_argv):
        os.kill(os.getpid(), signal.SIGTERM)
        raise AssertionError("o SIGTERM devia ter parado antes")

    monkeypatch.setattr(entrada, "_rodar", rodar_e_ser_parado)
    try:
        assert entrada.main(["crm-completa"]) == 1
    finally:
        signal.signal(signal.SIGTERM, signal.SIG_DFL)
    assert "SIGTERM" in caplog.text + "".join(capsys.readouterr())


@pytest.mark.parametrize(
    ("ambiente", "trabalho"),
    [
        ({"RAILWAY_SERVICE_NAME": "csp-mkt-meta"}, "meta"),
        ({"RAILWAY_SERVICE_NAME": "csp-mkt-meta-hora"}, "meta-hora"),
        ({"RAILWAY_SERVICE_NAME": "csp-mkt-crm-completa"}, "crm-completa"),
        ({"RAILWAY_SERVICE_NAME": "csp-mkt-crm"}, "crm"),
        ({"RAILWAY_SERVICE_NAME": "@csp-mkt/worker"}, "ga4"),
        ({"RAILWAY_SERVICE_NAME": "csp-mkt-meta", "CSP_WORKER_TRABALHO": "crm"}, "crm"),
        ({"CSP_WORKER_TRABALHO": "outro"}, None),
        ({"RAILWAY_SERVICE_NAME": "algo"}, None),
        ({}, None),
    ],
)
def test_trabalho_vem_do_nome_do_servico(ambiente, trabalho):
    assert entrada.trabalho_do_ambiente(ambiente) == trabalho


def test_sem_trabalho_nem_servico_diz_o_que_fazer(monkeypatch, caplog, capsys):
    monkeypatch.setattr(entrada, "ESPERA_NO_FIM", 0)
    monkeypatch.delenv("CSP_WORKER_TRABALHO", raising=False)
    monkeypatch.delenv("RAILWAY_SERVICE_NAME", raising=False)
    assert entrada.main([]) == 2
    assert "CSP_WORKER_TRABALHO" in caplog.text + "".join(capsys.readouterr())


def test_sem_argumento_usa_o_servico(monkeypatch, caplog, capsys):
    monkeypatch.setattr(entrada, "ESPERA_NO_FIM", 0)
    monkeypatch.delenv("CSP_WORKER_TRABALHO", raising=False)
    monkeypatch.setenv("RAILWAY_SERVICE_NAME", "csp-mkt-meta")
    monkeypatch.delenv("WORKER_DATABASE_URL", raising=False)
    assert entrada.main([]) == 2
    assert "começando o meta" in caplog.text + "".join(capsys.readouterr())


def test_sigterm_no_meio_da_chamada_ao_crm_nao_vira_falha_de_rede(monkeypatch, caplog, capsys):
    """30/11/2026: a parada caía no "except Exception" que repete a chamada, e o contêiner morria calado."""
    import os
    import signal

    from csp_worker.crm_http import chamada_do_crm

    monkeypatch.setattr(entrada, "ESPERA_NO_FIM", 0)
    pedidos = []

    class SessaoParada:
        def get(self, *_args, **_kwargs):
            pedidos.append(1)
            os.kill(os.getpid(), signal.SIGTERM)
            raise AssertionError("o SIGTERM devia ter parado antes")

    def rodar_chamando_o_crm(_argv):
        chamar = chamada_do_crm("https://abc.supabase.co", "anon", "tok", sessao=SessaoParada(), dormir=lambda s: None)
        chamar("marcas", {"select": "id"})
        raise AssertionError("a chamada devia ter parado")

    monkeypatch.setattr(entrada, "_rodar", rodar_chamando_o_crm)
    try:
        assert entrada.main(["crm-completa"]) == 1
    finally:
        signal.signal(signal.SIGTERM, signal.SIG_DFL)
    assert pedidos == [1]
    assert "SIGTERM" in caplog.text + "".join(capsys.readouterr())
