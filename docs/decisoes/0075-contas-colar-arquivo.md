# 0075 — Contas a Pagar: colar print ou arquivo no envio

- **Data:** 2026-12-10
- **Status:** aceita em 2026-12-10 (pedido do dono: "tem como colocar função de copiar e colar no enviar comprovante e
  enviar boleto??")

## Decisão

- Em "Enviar boleto" e "Enviar comprovantes", Ctrl+V com print, foto ou PDF copiado entra como se o arquivo tivesse
  sido escolhido (vários de uma vez também). Texto colado num campo continua normal: só age quando há arquivo.
- Botão "Colar print ou arquivo (Ctrl+V)" faz o mesmo pelo navegador (Chrome e Edge pedem licença na primeira vez).
- O print colado chega como "image.png": ganha o nome `colado-AAAAMMDD-HHMMSS-N.ext`, para dois prints não parecerem o
  mesmo arquivo.
- Sem migração (`apps/web/src/lib/colar.ts`).
