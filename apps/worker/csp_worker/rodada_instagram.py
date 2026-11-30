"""O trabalho do Instagram (integracoes.md, seções 2.1 e 6): `ig_daily`, uma rodada para todos os perfis cadastrados.

Por perfil: grava o @ e os seguidores de hoje, o alcance, as visualizações e as interações dos últimos dias (3 na rodada
de todo dia; 30 na primeira leitura do perfil) e os posts dos últimos 30 dias com o retrato de hoje.
Um perfil que falha não para os outros: a rodada termina `partial` com o código da primeira falha.
Sem nenhum perfil lido, termina `failed`.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Protocol

from .banco import PerfilDoInstagram
from .instagram import ler_dias, ler_perfil, ler_posts
from .meta import Chamada, ErroDaMeta

LIMITE_DO_LOTE = 1000
DIAS_DE_POSTS = 30
DIAS_DA_PRIMEIRA_CARGA = 30  # perfil que nunca foi lido: o mês para trás, sem precisar de outro comando
log = logging.getLogger("csp_worker.instagram")


class BancoDaRodada(Protocol):
    def perfis_instagram(self) -> list[PerfilDoInstagram]: ...
    def abrir_rodada(self, conector: str, trabalho: str, gatilho: str) -> str: ...
    def gravar(self, rodada: str, funcao: str, linhas: list[dict]) -> list[str]: ...
    def fechar_rodada(
        self, rodada: str, status: str, codigo: str | None = None, mensagem: str | None = None
    ) -> None: ...


@dataclass
class Resultado:
    status: str
    codigo: str | None = None
    mensagem: str | None = None
    linhas: int = 0
    recusadas: int = 0
    falhas: list[str] = field(default_factory=list)


def _lotes(linhas: list[dict]) -> list[list[dict]]:
    return [linhas[i : i + LIMITE_DO_LOTE] for i in range(0, len(linhas), LIMITE_DO_LOTE)]


def rodar(banco: BancoDaRodada, chamar: Chamada, hoje: date, dias: int = 3) -> Resultado:
    """`hoje` é o dia de São Paulo. Lê os `dias` completos até ontem (o de hoje ainda muda)."""
    perfis = banco.perfis_instagram()
    if not perfis:
        log.info("nenhum perfil do Instagram cadastrado; nada a ler")
        return Resultado(status="skipped", codigo="NO_ACCOUNT")

    primeira = any(not p.ja_lido for p in perfis)
    rodada = banco.abrir_rodada("instagram", "ig_daily", "backfill" if dias > 3 or primeira else "schedule")
    r = Resultado(status="succeeded")
    leu_algum = False
    fim = hoje - timedelta(days=1)

    def falhou(perfil: PerfilDoInstagram, codigo: str, mensagem: str) -> None:
        r.falhas.append(f"{perfil.marca}:{codigo}")
        r.codigo = r.codigo or codigo
        r.mensagem = r.mensagem or f"{perfil.marca}: {mensagem}"

    def gravar(funcao: str, linhas: list[dict]) -> list[str]:
        todas: list[str] = []
        for lote in _lotes(linhas):
            recusadas = banco.gravar(rodada, funcao, lote)
            r.linhas += len(lote) - len(recusadas)
            r.recusadas += len(recusadas)
            if recusadas:
                r.codigo = r.codigo or recusadas[0]
            todas.extend(recusadas)
        return todas

    try:
        for perfil in perfis:
            try:
                evento, seguidores = ler_perfil(chamar, perfil.external_id, perfil.marca, hoje)
                recusadas = gravar("upsert_ig_accounts", [evento])
                if recusadas:
                    falhou(perfil, recusadas[0], "perfil recusado pelo banco; os números dele não foram lidos")
                    continue
                n = max(dias, 1) if perfil.ja_lido else max(dias, DIAS_DA_PRIMEIRA_CARGA)
                inicio = fim - timedelta(days=n - 1)
                gravar("upsert_ig_account_daily", ler_dias(chamar, perfil.external_id, perfil.marca, inicio, fim))
                if seguidores["values"]:
                    gravar("upsert_ig_account_daily", [seguidores])
                posts, retratos = ler_posts(
                    chamar, perfil.external_id, perfil.marca, hoje - timedelta(days=DIAS_DE_POSTS), hoje
                )
                gravar("upsert_ig_media", posts)
                gravar("upsert_ig_media_daily", retratos)
                leu_algum = True
            except ErroDaMeta as erro:
                log.warning("Instagram %s (%s): %s", perfil.marca, erro.codigo, erro)
                falhou(perfil, erro.codigo, str(erro))
    except BaseException as erro:  # falha do banco, inesperada ou parada de fora: fecha a rodada antes de sair
        banco.fechar_rodada(rodada, "failed", "WORKER", type(erro).__name__)
        raise

    if r.falhas and not leu_algum:
        r.status = "failed"
    elif r.falhas or r.recusadas:
        r.status = "partial"
    banco.fechar_rodada(rodada, r.status, r.codigo if r.status != "succeeded" else None, r.mensagem)
    return r
