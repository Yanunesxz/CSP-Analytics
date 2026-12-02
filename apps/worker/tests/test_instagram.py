"""Adaptador e rodada do Instagram com respostas inventadas no formato da API do Instagram (sem rede)."""

from datetime import date

from csp_worker.banco import PerfilDoInstagram
from csp_worker.instagram import _dia_do_valor, _trecho_da_legenda, ler_dias, ler_perfil, ler_posts
from csp_worker.meta import ErroDaMeta
from csp_worker.rodada_instagram import rodar

HOJE = date(2026, 11, 30)
IG = "17840000000000099"


def chamada(respostas, feitas=None):
    feitas = [] if feitas is None else feitas

    def chamar(caminho, parametros):
        feitas.append((caminho, dict(parametros)))
        for teste, resposta in respostas:
            if teste(caminho, parametros):
                if isinstance(resposta, Exception):
                    raise resposta
                return resposta(caminho, parametros) if callable(resposta) else resposta
        raise AssertionError(f"chamada inesperada: {caminho} {parametros}")

    chamar.feitas = feitas
    return chamar


PERFIL = {"username": "corposensual", "followers_count": 15200, "id": IG}
ALCANCE = {
    "data": [
        {
            "name": "reach",
            "period": "day",
            "values": [
                {"value": 300, "end_time": "2026-11-28T08:00:00+0000"},
                {"value": 410, "end_time": "2026-11-29T08:00:00+0000"},
                {"value": 999, "end_time": "2026-11-30T08:00:00+0000"},
            ],
        }
    ]
}
TOTAL = {
    "data": [
        {"name": "views", "total_value": {"value": 900}},
        {"name": "total_interactions", "total_value": {"value": 40}},
    ]
}
POSTS = {
    "data": [
        {
            "id": "1801",
            "media_type": "VIDEO",
            "media_product_type": "REELS",
            "timestamp": "2026-11-28T15:00:00+0000",
            "permalink": "https://www.instagram.com/reel/abc/",
            "caption": "Coleção nova @fulana   já na loja",
        },
        {"id": "1802", "media_type": "IMAGE", "media_product_type": "STORY", "timestamp": "2026-11-28T14:00:00+0000"},
        {"id": "1700", "media_type": "IMAGE", "media_product_type": "FEED", "timestamp": "2026-09-01T10:00:00+0000"},
    ],
    "paging": {"next": "https://graph.facebook.com/v26.0/pagina-2"},
}
METRICAS_DO_POST = {
    "data": [
        {"name": "reach", "values": [{"value": 2100}]},
        {"name": "saved", "values": [{"value": 30}]},
        {"name": "likes", "values": [{"value": 240}]},
        {"name": "total_interactions", "total_value": {"value": 290}},
    ]
}


RESPOSTAS = [
    (lambda c, p: c == f"/{IG}", PERFIL),
    (lambda c, p: c == f"/{IG}/insights" and p.get("metric") == "reach", ALCANCE),
    (lambda c, p: c == f"/{IG}/insights", TOTAL),
    (lambda c, p: c == f"/{IG}/media", POSTS),
    (lambda c, p: c == "/1801/insights", METRICAS_DO_POST),
]


def test_dia_do_valor_e_o_anterior_ao_fim_no_pacifico():
    assert _dia_do_valor("2026-11-29T08:00:00+0000") == "2026-11-28"
    assert _dia_do_valor("2026-07-02T07:00:00+0000") == "2026-07-01"


def test_legenda_sem_mencoes_e_curta():
    assert _trecho_da_legenda("Oi @fulana.x  tudo") == "Oi tudo"
    assert _trecho_da_legenda(None) is None
    assert len(_trecho_da_legenda("a" * 500)) == 120


def test_perfil_e_seguidores_de_hoje():
    perfil, dia = ler_perfil(chamada(RESPOSTAS), IG, "cs", HOJE)
    assert perfil["values"] == {"username": "corposensual", "is_active": True}
    assert dia["key"] == {"account_external_id": IG, "metric_on": "2026-11-30"}
    assert dia["values"] == {"followers_count": 15200}


def test_dias_juntam_alcance_e_totais_e_ignoram_fora_da_janela():
    chamar = chamada(RESPOSTAS)
    linhas = ler_dias(chamar, IG, "cs", date(2026, 11, 27), date(2026, 11, 28))
    por_dia = {x["key"]["metric_on"]: x["values"] for x in linhas}
    assert por_dia == {
        "2026-11-27": {"reach": 300, "views": 900, "total_interactions": 40},
        "2026-11-28": {"reach": 410, "views": 900, "total_interactions": 40},
    }
    # 1 chamada de alcance + 1 por dia de totais.
    assert len(chamar.feitas) == 3
    assert chamar.feitas[1][1]["metric_type"] == "total_value"


def test_posts_param_no_mais_antigo_tiram_story_e_reels_vira_reel():
    chamar = chamada(RESPOSTAS)
    posts, retratos = ler_posts(chamar, IG, "cs", date(2026, 10, 31), HOJE)
    assert [p["key"]["external_id"] for p in posts] == ["1801"]
    assert posts[0]["values"]["media_type"] == "reel"
    assert posts[0]["values"]["caption_excerpt"] == "Coleção nova já na loja"
    assert retratos[0]["values"] == {"reach": 2100, "saves": 30, "likes": 240, "total_interactions": 290}
    assert retratos[0]["key"]["captured_on"] == "2026-11-30"
    # Parou no post antigo: não pediu a página 2.
    assert not any(c.startswith("https://") for c, _ in chamar.feitas)


def test_post_que_recusa_as_metricas_tenta_o_conjunto_menor():
    respostas = [
        (lambda c, p: c == "/1801/insights" and "views" in p["metric"], ErroDaMeta("BAD_REQUEST", "x")),
        *RESPOSTAS,
    ]
    _, retratos = ler_posts(chamada(respostas), IG, "cs", date(2026, 10, 31), HOJE)
    assert retratos[0]["values"]["reach"] == 2100


class BancoFalso:
    def __init__(self, perfis, recusar=None):
        self.perfis = [PerfilDoInstagram(external_id=e, marca=m) for e, m in perfis]
        self.recusar = recusar or {}
        self.gravados = []
        self.fechada = None

    def perfis_instagram(self):
        return self.perfis

    def abrir_rodada(self, conector, trabalho, gatilho):
        self.aberta = (conector, trabalho, gatilho)
        return "r1"

    def gravar(self, rodada, funcao, linhas):
        self.gravados.append((funcao, len(linhas)))
        return self.recusar.get(funcao, [])

    def fechar_rodada(self, rodada, status, codigo=None, mensagem=None):
        self.fechada = (status, codigo)


def test_rodada_grava_perfil_dias_seguidores_e_posts():
    banco = BancoFalso([(IG, "cs")])
    r = rodar(banco, chamada(RESPOSTAS), HOJE, 2)
    assert banco.aberta == ("instagram", "ig_daily", "schedule")
    assert banco.gravados == [
        ("upsert_ig_accounts", 1),
        ("upsert_ig_account_daily", 2),
        ("upsert_ig_account_daily", 1),
        ("upsert_ig_media", 1),
        ("upsert_ig_media_daily", 1),
    ]
    assert r.status == "succeeded" and banco.fechada == ("succeeded", None)


def test_sem_perfil_cadastrado_nao_abre_rodada():
    assert rodar(BancoFalso([]), chamada([]), HOJE).status == "skipped"


def test_sem_permissao_a_rodada_falha_com_o_codigo():
    banco = BancoFalso([(IG, "cs")])
    r = rodar(banco, chamada([(lambda c, p: True, ErroDaMeta("PERMISSION", "sem permissão"))]), HOJE)
    assert r.status == "failed" and banco.fechada == ("failed", "PERMISSION")


def test_primeira_carga_e_backfill():
    banco = BancoFalso([(IG, "cs")])
    rodar(banco, chamada(RESPOSTAS), HOJE, 30)
    assert banco.aberta[2] == "backfill"


def test_perfil_nunca_lido_puxa_30_dias():
    banco = BancoFalso([])
    banco.perfis = [PerfilDoInstagram(external_id=IG, marca="cs", ja_lido=False)]
    chamar = chamada(RESPOSTAS)
    rodar(banco, chamar, HOJE)
    assert banco.aberta[2] == "backfill"
    totais = [p for c, p in chamar.feitas if c == f"/{IG}/insights" and p.get("metric_type") == "total_value"]
    assert len(totais) == 30
