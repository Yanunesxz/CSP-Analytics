#!/usr/bin/env python3
"""Gera o SQL que grava um mês de faturados do Control no CSP-MKT (decisão 0054).

Entrada: o PDF "Listagem dos pedidos · Por Faturamento" do Control, de UM mês e UMA marca.
Saída (stdout): SQL para o dono colar no SQL Editor do Supabase. Troca o mês inteiro da marca (apaga e grava de novo),
numa transação só. O script não liga no banco e não imprime cliente nem representante: só número do pedido, dia da
nota, peças e valor. O SQL gerado não vai para o repositório (é dado da empresa).

Uso: python3 scripts/faturados-do-control.py faturados.pdf --marca cs > faturados-2026-11.sql
Precisa do `pdftotext` (poppler-utils).
"""

import argparse
import re
import subprocess
import sys
from datetime import date
from decimal import Decimal

LINHA = re.compile(r"^[A-Z]{3} ([A-Z]{2}\d{3,10}) ")
DIA = re.compile(r"^(\d{2})/(\d{2})/(\d{2})$")
TOTAL = re.compile(r"^\s*(\d+) Pedidos\s+([\d.]+,\d{2})\s", re.M)


def centavos(texto: str) -> int:
    return int(Decimal(texto.replace(".", "").replace(",", ".")) * 100)


def ler(texto: str) -> tuple[list[tuple[str, date, int, int]], int, int]:
    pedidos = []
    for linha in texto.splitlines():
        achou = LINHA.match(linha)
        if not achou:
            continue
        partes = linha.split()
        dia = DIA.match(partes[-2])
        if not dia or not partes[-3].isdigit():
            raise SystemExit(f"Linha fora do formato (pedido {achou.group(1)}): sem dia da nota ou sem peças.")
        nota = date(2000 + int(dia.group(3)), int(dia.group(2)), int(dia.group(1)))
        pedidos.append((achou.group(1), nota, centavos(partes[-1]), int(partes[-3])))
    total = TOTAL.search(texto)
    if not total:
        raise SystemExit("Não achei a linha de total do relatório (\"N Pedidos  valor\").")
    return pedidos, int(total.group(1)), centavos(total.group(2))


def main() -> int:
    args = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    args.add_argument("pdf")
    args.add_argument("--marca", required=True, choices=["cs", "plumene"])
    a = args.parse_args()
    texto = subprocess.run(["pdftotext", "-layout", a.pdf, "-"], check=True, capture_output=True, text=True).stdout
    if "Por Faturamento" not in texto:
        raise SystemExit("Este não é o relatório \"Por Faturamento\" do Control.")
    pedidos, n, soma = ler(texto)
    meses = {(d.year, d.month) for _, d, _, _ in pedidos}
    numeros = [p[0] for p in pedidos]
    if len(meses) != 1:
        raise SystemExit(f"O relatório tem nota de mais de um mês: {sorted(meses)}. Gere um mês por vez.")
    if len(set(numeros)) != len(numeros):
        raise SystemExit("Pedido repetido no relatório.")
    if len(pedidos) != n or sum(p[2] for p in pedidos) != soma:
        raise SystemExit(
            f"Li {len(pedidos)} pedidos e R$ {sum(p[2] for p in pedidos) / 100:.2f}; "
            f"o relatório diz {n} e R$ {soma / 100:.2f}. Nada gerado."
        )
    ano, mes = meses.pop()
    inicio = date(ano, mes, 1).isoformat()
    linhas = ",\n".join(f"    ('{num}', '{d.isoformat()}', {valor}, {pecas})" for num, d, valor, pecas in pedidos)
    print(f"""-- Faturados do Control · {a.marca} · {inicio[:7]} · {n} pedidos · R$ {soma / 100:.2f}
-- Cole tudo no SQL Editor do Supabase do CSP MKT e clique em Run. Troca o mês inteiro desta marca.
begin;
delete from mkt.erp_invoice_months m using mkt.brands b
 where b.id = m.brand_id and b.code = '{a.marca}' and m.month = '{inicio}';
with mes as (
  insert into mkt.erp_invoice_months (brand_id, month, orders, total_cents)
  select b.id, '{inicio}', {n}, {soma} from mkt.brands b where b.code = '{a.marca}'
  returning id, brand_id, month
)
insert into mkt.erp_invoiced_orders (invoice_month_id, brand_id, month, order_number, invoiced_on, total_cents, pieces)
select mes.id, mes.brand_id, mes.month, v.num, v.dia::date, v.valor, v.pecas
  from mes, (values
{linhas}
  ) as v(num, dia, valor, pecas);
commit;
select to_char(m.month, 'MM/YYYY') as mes, b.code as marca, m.orders as pedidos,
       (select count(*) from mkt.erp_invoiced_orders o where o.invoice_month_id = m.id) as gravados,
       (select sum(o.total_cents) from mkt.erp_invoiced_orders o where o.invoice_month_id = m.id) / 100.0 as reais
  from mkt.erp_invoice_months m join mkt.brands b on b.id = m.brand_id
 where m.month = '{inicio}' and b.code = '{a.marca}';""")
    return 0


if __name__ == "__main__":
    sys.exit(main())
