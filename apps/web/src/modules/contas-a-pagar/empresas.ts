/** As empresas que quem está logado pode escolher: a única dele (decisão 0062) ou as quatro. */
import { EMPRESAS_DE_CONTAS, type EmpresaDeConta } from '@csp-mkt/shared';
import { marcaUnicaAtual } from '../../lib/auth';

export function empresasPermitidas(): readonly EmpresaDeConta[] {
  const unica = marcaUnicaAtual();
  return unica ? [unica] : EMPRESAS_DE_CONTAS;
}
