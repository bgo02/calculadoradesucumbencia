/**
 * Gera o texto da minuta de sucumbência para colagem na sentença.
 * Arquitetura: modelos por cenário, a partir de flags derivadas do resultado.
 */

import { CalcResult } from './calculator';
import { formatDate } from './periodParser';
import { fmtFrac, fmtPct, fmtInt, fmtMoney } from './formatters';

// ── Contexto derivado ────────────────────────────────────────

interface MinutaCtx {
  r: CalcResult;
  dec: number;
  sp: string; // êxito nos períodos
  sb: string; // êxito no pedido temporal
  st: string; // êxito combinado (tempo de contribuição)
  sf: string; // êxito global
  autor: string; // parcela a cargo do INSS
  reu: string; // parcela a cargo da parte autora
  integralInss: boolean;
  integralAutor: boolean;
  reciproca: boolean;
}

function buildCtx(r: CalcResult): MinutaCtx {
  const dec = r.casasDecimais;
  // autorPct/reuPct já vêm arredondados do motor; 0 e 100 são exatos.
  const integralInss = r.autorPct === 100;
  const integralAutor = r.autorPct === 0;
  return {
    r,
    dec,
    sp: fmtFrac(r.scorePeriodos, dec),
    sb: fmtFrac(r.scoreBeneficio, dec),
    st: fmtFrac(r.scoreTempo, dec),
    sf: fmtFrac(r.scoreFinal, dec),
    autor: fmtPct(r.autorPct, dec),
    reu: fmtPct(r.reuPct, dec),
    integralInss,
    integralAutor,
    reciproca: !integralInss && !integralAutor,
  };
}

const d = (x: Date | null) => (x ? formatDate(x) : '');

// ── 1) Fundamentação ────────────────────────────────────────

const METODO_TEMPORAL =
  'Como o benefício foi concedido com DIB posterior à postulada, o êxito no pedido temporal é aferido na data do ajuizamento, segundo a mesma expressão econômica que define o valor da causa — parcelas vencidas acrescidas de doze vincendas (arts. 292, §§1º e 2º, e 323 do CPC) —, pela razão entre o período abrangido a partir da DIB fixada e o período abrangido a partir da DIB postulada.';

function buildFundamentacao(ctx: MinutaCtx): string[] {
  const { r } = ctx;
  const parts: string[] = [];

  parts.push('Para a distribuição dos ônus de sucumbência, adota-se critério objetivo de proveito econômico estimado, à luz do resultado efetivo dos pedidos formulados.');

  parts.push('Nos pedidos relacionados ao tempo de contribuição, consideram-se, com igual peso, o êxito no reconhecimento dos períodos controvertidos e o êxito no pedido de concessão do benefício na data postulada.');

  const abertura = `Na hipótese, o êxito quanto aos períodos controvertidos corresponde a ${ctx.sp}.`;

  switch (r.casoBeneficio) {
    case 'nao_concedido':
      parts.push(`${abertura} Como não houve concessão do benefício, o êxito combinado nos pedidos relacionados ao tempo de contribuição corresponde a ${ctx.st}.`);
      break;
    case 'dib_igual':
      parts.push(`${abertura} Concedido o benefício na data postulada, o êxito combinado nos pedidos relacionados ao tempo de contribuição corresponde a ${ctx.st}.`);
      break;
    case 'dib_anterior':
      parts.push(`${abertura} Concedido o benefício com DIB anterior à postulada, o êxito combinado nos pedidos relacionados ao tempo de contribuição corresponde a ${ctx.st}.`);
      break;
    case 'dib_posterior':
      parts.push(METODO_TEMPORAL);
      parts.push(`${abertura} Postulada a DIB em ${d(r.dibPostulada)} e fixada em ${d(r.dibFixada)}, o benefício abrange ${fmtInt(r.diasObtidos)} dos ${fmtInt(r.diasPretendidos)} dias compreendidos entre a DIB postulada e a data em que se completam doze meses do ajuizamento (${d(r.horizonte)}), o que corresponde a êxito de ${ctx.sb} no pedido temporal e conduz a êxito combinado de ${ctx.st} nos pedidos relacionados ao tempo de contribuição.`);
      break;
    case 'dib_apos_horizonte':
      parts.push(METODO_TEMPORAL);
      parts.push(`${abertura} Fixada a DIB em ${d(r.dibFixada)}, quando já completados doze meses do ajuizamento (${d(r.horizonte)}), não há proveito econômico no pedido temporal aferível na data-base, o que conduz a êxito combinado de ${ctx.st} nos pedidos relacionados ao tempo de contribuição.`);
      break;
  }

  if (r.danoPedido && r.propDecDanos > 0) {
    parts.push(`Existindo pedido de indenização por dano moral no valor de ${fmtMoney(r.valorDanos)}, componente do valor atribuído à causa (${fmtMoney(r.valorCausa)}), aplica-se redutor proporcional de ${fmtFrac(r.propDecDanos, ctx.dec)}, refletindo a participação econômica do pedido indenizatório rejeitado. Após a incidência desse redutor, extrai-se êxito global de ${ctx.sf} para fins de sucumbência.`);
  } else {
    parts.push(`Desse conjunto, extrai-se êxito global de ${ctx.sf} para fins de sucumbência.`);
  }

  return parts;
}

// ── 2) Enquadramento do resultado ───────────────────────────

function buildResultadoSucumbencia(ctx: MinutaCtx): string[] {
  const min = ctx.r.sucumbMinAplicada;

  if (ctx.integralInss) {
    return [min
      ? 'Verifica-se que a parte autora decaiu de parcela mínima de seus pedidos, razão pela qual os ônus sucumbenciais devem ser integralmente suportados pelo INSS (art. 86, parágrafo único, do CPC).'
      : 'Verifica-se que a parte autora obteve êxito integral em seus pedidos, razão pela qual os ônus sucumbenciais devem ser integralmente suportados pelo INSS.'];
  }

  if (ctx.integralAutor) {
    return [min
      ? 'Verifica-se que a parte autora obteve êxito mínimo em seus pedidos, razão pela qual deve arcar integralmente com os ônus sucumbenciais (art. 86, parágrafo único, do CPC).'
      : 'Verifica-se que a parte autora decaiu integralmente dos pedidos, razão pela qual deve arcar integralmente com os ônus sucumbenciais.'];
  }

  return [`Caracterizada a sucumbência recíproca (art. 86, caput, do CPC), os ônus sucumbenciais são distribuídos na proporção de ${ctx.autor} a cargo do INSS e ${ctx.reu} a cargo da parte autora.`];
}

// ── 3) Honorários ───────────────────────────────────────────

const VEDADA_COMPENSACAO = 'vedada a compensação (art. 85, §14, do CPC)';

function buildHonorarios(ctx: MinutaCtx): string[] {
  const rateio = `cabendo ao INSS pagar ${ctx.autor} dessa verba ao procurador da parte autora e à parte autora pagar ${ctx.reu} ao procurador do INSS, ${VEDADA_COMPENSACAO}`;

  if (ctx.r.beneficioConcedido) {
    const base = 'fixados no patamar mínimo da faixa aplicável do art. 85, §3º, do CPC, sobre as parcelas vencidas até a data desta sentença (Súmula 111 do STJ)';
    if (ctx.integralInss) {
      return [`Condena-se o INSS ao pagamento de honorários advocatícios, ${base}.`];
    }
    if (ctx.integralAutor) {
      return [`Condena-se a parte autora ao pagamento de honorários advocatícios ao procurador do INSS, ${base}.`];
    }
    return [`Os honorários advocatícios são ${base}, ${rateio}.`];
  }

  // Benefício não concedido: 10% sobre o valor atualizado da causa.
  if (ctx.integralInss) {
    return ['Condena-se o INSS ao pagamento de honorários advocatícios, fixados em 10% sobre o valor atualizado da causa.'];
  }
  if (ctx.integralAutor) {
    return ['Condena-se a parte autora ao pagamento de honorários advocatícios ao procurador do INSS, fixados em 10% sobre o valor atualizado da causa.'];
  }
  return [`Os honorários advocatícios são fixados em 10% sobre o valor atualizado da causa, ${rateio}.`];
}

// ── 4) AJG e custas ─────────────────────────────────────────

function buildAjgECustas(ctx: MinutaCtx): string[] {
  const parts: string[] = [];

  if (ctx.r.ajg) {
    if (!ctx.integralInss) {
      parts.push('Suspende-se a exigibilidade das verbas sucumbenciais impostas à parte autora, nos termos do art. 98, §3º, do CPC.');
    }
    parts.push('As partes ficam isentas do pagamento de custas, na forma da lei.');
    return parts;
  }

  if (ctx.integralInss) {
    parts.push('Condena-se o INSS ao ressarcimento integral das custas adiantadas pela parte autora.');
  } else if (ctx.integralAutor) {
    parts.push('Custas pela parte autora.');
  } else {
    parts.push(`Condena-se o INSS ao ressarcimento de ${ctx.autor} das custas adiantadas pela parte autora.`);
  }
  return parts;
}

// ── Montagem final ──────────────────────────────────────────

export function generateMinuta(r: CalcResult): string {
  const ctx = buildCtx(r);
  return [
    ...buildFundamentacao(ctx),
    ...buildResultadoSucumbencia(ctx),
    ...buildHonorarios(ctx),
    ...buildAjgECustas(ctx),
  ].join('\n\n');
}
