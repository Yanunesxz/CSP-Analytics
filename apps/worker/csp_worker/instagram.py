"""Adaptador do Instagram (docs/dados/integracoes.md, seção 6), pela API do Instagram com o login do Facebook.

O mesmo app e o mesmo usuário do sistema da Meta (token em META_ACCESS_TOKEN_READ, com `instagram_basic`,
`instagram_manage_insights` e `pages_read_engagement`). Por perfil cadastrado, lê:

- o perfil (`username`, `followers_count`) → `ig_account` e os seguidores do dia de hoje (São Paulo);
- o alcance de cada dia (`reach`, `period=day`) e as visualizações e interações do dia (`views`, `total_interactions`,
  `metric_type=total_value`, um dia por chamada) → `ig_account_daily`. O dia é o que a API entrega (o do Pacífico);
- os posts publicados nos últimos dias (`/media`) → `ig_media`, e o retrato de hoje de cada um (`/{post}/insights`) →
  `ig_media_daily`.

Nada aqui fala com o banco nem guarda o token: quem chama passa a `Chamada` já autenticada (meta_http.py).
"""

from __future__ import annotations

import logging
import re
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from .meta import Chamada, ErroDaMeta, _agora

log = logging.getLogger("csp_worker.instagram")
FUSO_DO_DIA = ZoneInfo("America/Los_Angeles")  # o dia das métricas do perfil (end_time; integracoes.md, seção 6)
DIAS_POR_CHAMADA = 30  # a API recusa intervalo maior que 30 dias
METRICAS_DO_POST = "reach,views,likes,comments,saved,shares,total_interactions"
METRICAS_DO_POST_RESERVA = "reach,likes,comments,saved,shares"  # post antigo ou de tipo que não tem visualizações
COLUNA_DO_POST = {
    "reach": "reach",
    "views": "views",
    "likes": "likes",
    "comments": "comments",
    "saved": "saves",
    "shares": "shares",
    "total_interactions": "total_interactions",
}
TIPOS = {"IMAGE": "image", "VIDEO": "video", "CAROUSEL_ALBUM": "carousel"}


def _inicio_do_dia(dia: date) -> int:
    """O começo do dia no fuso do Pacífico, em segundos (since e until da API)."""
    return int(datetime.combine(dia, time(0), tzinfo=FUSO_DO_DIA).timestamp())


def _dia_do_valor(end_time: str) -> str:
    """O `end_time` de um valor diário é o fim do dia (meia-noite do Pacífico): o dia é o anterior a ele."""
    fim = datetime.strptime(end_time, "%Y-%m-%dT%H:%M:%S%z")
    return (fim - timedelta(seconds=1)).astimezone(FUSO_DO_DIA).date().isoformat()


def _numero(valor: Any) -> int | None:
    if isinstance(valor, bool) or valor is None:
        return None
    if isinstance(valor, int | float):
        return int(valor)
    try:
        return int(str(valor))
    except ValueError:
        return None


def ler_perfil(chamar: Chamada, ig_id: str, marca: str, hoje: date) -> tuple[dict, dict]:
    """O @ e os seguidores de agora: o evento do perfil e a linha de seguidores do dia de hoje."""
    p = chamar(f"/{ig_id}", {"fields": "username,followers_count"})
    agora = _agora()
    perfil = {
        "kind": "ig_account",
        "source": "instagram",
        "brand": marca,
        "key": {"external_id": ig_id},
        "values": {"username": p.get("username"), "is_active": True},
        "fetched_at": agora,
    }
    valores: dict[str, Any] = {}
    seguidores = _numero(p.get("followers_count"))
    if seguidores is not None:
        valores["followers_count"] = seguidores
    dia = {
        "kind": "ig_account_daily",
        "source": "instagram",
        "brand": marca,
        "key": {"account_external_id": ig_id, "metric_on": hoje.isoformat()},
        "values": valores,
        "fetched_at": agora,
    }
    return perfil, dia


def ler_dias(chamar: Chamada, ig_id: str, marca: str, inicio: date, fim: date) -> list[dict]:
    """Alcance, visualizações e interações de cada dia de `inicio` a `fim` (inclusive). Métrica que a API não devolveu
    fica de fora da linha (o banco guarda nulo, diferente de 0)."""
    por_dia: dict[str, dict[str, int]] = {}

    # Alcance: uma série por chamada, até 30 dias.
    bloco = inicio
    while bloco <= fim:
        fim_do_bloco = min(bloco + timedelta(days=DIAS_POR_CHAMADA - 1), fim)
        r = chamar(
            f"/{ig_id}/insights",
            {
                "metric": "reach",
                "period": "day",
                "metric_type": "time_series",
                "since": _inicio_do_dia(bloco),
                "until": _inicio_do_dia(fim_do_bloco + timedelta(days=1)),
            },
        )
        for serie in r.get("data") or []:
            if serie.get("name") != "reach":
                continue
            for v in serie.get("values") or []:
                numero = _numero(v.get("value"))
                if numero is None or not v.get("end_time"):
                    continue
                dia = _dia_do_valor(v["end_time"])
                if inicio.isoformat() <= dia <= fim.isoformat():
                    por_dia.setdefault(dia, {})["reach"] = numero
        bloco = fim_do_bloco + timedelta(days=1)

    # Visualizações e interações: o total de cada dia, uma chamada por dia.
    dia = inicio
    while dia <= fim:
        r = chamar(
            f"/{ig_id}/insights",
            {
                "metric": "views,total_interactions",
                "period": "day",
                "metric_type": "total_value",
                "since": _inicio_do_dia(dia),
                "until": _inicio_do_dia(dia + timedelta(days=1)),
            },
        )
        for m in r.get("data") or []:
            numero = _numero((m.get("total_value") or {}).get("value"))
            if numero is not None and m.get("name") in ("views", "total_interactions"):
                por_dia.setdefault(dia.isoformat(), {})[m["name"]] = numero
        dia += timedelta(days=1)

    agora = _agora()
    return [
        {
            "kind": "ig_account_daily",
            "source": "instagram",
            "brand": marca,
            "key": {"account_external_id": ig_id, "metric_on": d},
            "values": valores,
            "fetched_at": agora,
        }
        for d, valores in sorted(por_dia.items())
    ]


def _trecho_da_legenda(legenda: Any) -> str | None:
    """O começo da legenda, sem as menções @ (o banco tira de novo e anula o que parecer dado pessoal)."""
    if not legenda:
        return None
    texto = re.sub(r"\s+", " ", re.sub(r"@[A-Za-z0-9._]+", "", str(legenda))).strip()
    return texto[:120] or None


def _tipo(post: dict) -> str | None:
    if str(post.get("media_product_type") or "").upper() == "REELS":
        return "reel"
    if str(post.get("media_product_type") or "").upper() == "STORY":
        return None  # Story fica fora da v1
    return TIPOS.get(str(post.get("media_type") or "").upper())


def ler_posts(chamar: Chamada, ig_id: str, marca: str, desde: date, hoje: date) -> tuple[list[dict], list[dict]]:
    """Os posts publicados desde `desde` (dia de São Paulo) e o retrato de hoje de cada um."""
    agora = _agora()
    limite = datetime.combine(desde, time(0), tzinfo=ZoneInfo("America/Sao_Paulo")).astimezone(UTC)
    posts: list[dict] = []
    retratos: list[dict] = []
    resposta = chamar(
        f"/{ig_id}/media",
        {"fields": "id,media_type,media_product_type,timestamp,permalink,caption", "limit": 50},
    )
    acabou = False
    while not acabou:
        for p in resposta.get("data") or []:
            try:
                publicado = datetime.strptime(str(p.get("timestamp")), "%Y-%m-%dT%H:%M:%S%z")
            except ValueError:
                continue
            if publicado < limite:
                acabou = True  # a lista vem do mais novo para o mais antigo
                break
            tipo = _tipo(p)
            if tipo is None or not p.get("id"):
                continue
            posts.append(
                {
                    "kind": "ig_media",
                    "source": "instagram",
                    "brand": marca,
                    "key": {"external_id": str(p["id"])},
                    "values": {
                        "account_external_id": ig_id,
                        "media_type": tipo,
                        "published_at": publicado.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
                        "caption_excerpt": _trecho_da_legenda(p.get("caption")),
                        "permalink": p.get("permalink"),
                    },
                    "fetched_at": agora,
                }
            )
            numeros = _numeros_do_post(chamar, str(p["id"]))
            if numeros:
                retratos.append(
                    {
                        "kind": "ig_media_daily",
                        "source": "instagram",
                        "brand": marca,
                        "key": {"media_external_id": str(p["id"]), "captured_on": hoje.isoformat()},
                        "values": numeros,
                        "fetched_at": agora,
                    }
                )
        proxima = (resposta.get("paging") or {}).get("next")
        if acabou or not proxima:
            break
        resposta = chamar(proxima, {})
    return posts, retratos


def _numeros_do_post(chamar: Chamada, post_id: str) -> dict[str, int]:
    """As métricas do post; se a API recusar alguma (post antigo, tipo sem visualizações), tenta o conjunto menor."""
    for metricas in (METRICAS_DO_POST, METRICAS_DO_POST_RESERVA):
        try:
            r = chamar(f"/{post_id}/insights", {"metric": metricas})
        except ErroDaMeta as erro:
            if erro.codigo != "BAD_REQUEST":
                raise
            continue
        numeros: dict[str, int] = {}
        for m in r.get("data") or []:
            coluna = COLUNA_DO_POST.get(str(m.get("name")))
            if coluna is None:
                continue
            valores = m.get("values") or []
            bruto = (m.get("total_value") or {}).get("value") if m.get("total_value") else None
            if bruto is None and valores:
                bruto = valores[0].get("value")
            numero = _numero(bruto)
            if numero is not None:
                numeros[coluna] = numero
        return numeros
    log.warning("Instagram: o post não devolveu métricas; fica sem retrato hoje")
    return {}
