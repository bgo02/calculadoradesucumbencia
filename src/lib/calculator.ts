/**
 * Motor de cálculo da sucumbência previdenciária.
 *
 * Data-base: o ajuizamento. A expressão econômica do pedido é estabilizada
 * no momento em que foi formulado, pelo mesmo critério do valor da causa:
 * parcelas vencidas até o ajuizamento acrescidas de doze vincendas
 * (arts. 292, §§1º e 2º, e 323 do CPC).
 *
 * Fórmulas documentadas junto ao código, para auditoria.
 */

import {
  parsePeriodsDetailed,
  consolidate,
  countDays,
  intersect,
  parseSingleDate,
  formatDate,
  MS_PER_DAY,
} from './periodParser';
import { fmtPct, roundTo } from './formatters';

export interface CalcInput {
  periodosControvertidos: string;
  periodosAcolhidos: string;
  beneficioConcedido: boolean;
  dataAjuizamento: string;
  dibPostulada: string;
  dibFixada: string;
  /** Há pedido de dano moral (sempre tratado como rejeitado). */
  danoPedido: boolean;
  valorCausa: number;
  valorDanos: number;
  ajg: boolean;
  casasDecimais: number;
  limiarSucumbencia: number; // pontos percentuais, ex.: 10
}

export interface CalcWarning {
  field: string;
  message: string;
}

/**
 * Situação do pedido temporal (benefício):
 * - nao_concedido: benefício indeferido;
 * - dib_igual: DIB fixada na data postulada;
 * - dib_anterior: DIB fixada antes da postulada (atípico; gera aviso);
 * - dib_posterior: DIB posterior à postulada e anterior ao horizonte;
 * - dib_apos_horizonte: DIB fixada quando já completados doze meses
 *   do ajuizamento — sem proveito aferível na data-base.
 */
export type CasoBeneficio =
  | 'nao_concedido'
  | 'dib_igual'
  | 'dib_anterior'
  | 'dib_posterior'
  | 'dib_apos_horizonte';

export interface CalcResult {
  // Períodos
  diasCont: number;
  diasAcol: number;
  scorePeriodos: number;

  // Benefício
  beneficioConcedido: boolean;
  casoBeneficio: CasoBeneficio;
  ajuizamento: Date | null;
  dibPostulada: Date | null;
  dibFixada: Date | null;
  /** Data em que se completam doze meses do ajuizamento. */
  horizonte: Date | null;
  /** Dias entre a DIB postulada e o horizonte. */
  diasPretendidos: number;
  /** Dias entre a DIB fixada e o horizonte (0 se posterior a ele). */
  diasObtidos: number;
  scoreBeneficio: number;

  // Combinação
  scoreTempo: number;

  // Dano moral
  danoPedido: boolean;
  valorCausa: number;
  valorDanos: number;
  propDecDanos: number;

  // Resultado
  /** Êxito global bruto (fração 0–1). */
  scoreFinal: number;
  /** Parcela dos ônus a cargo do INSS, em pontos percentuais já arredondados. */
  autorPct: number;
  /** Parcela dos ônus a cargo da parte autora, em pontos percentuais. */
  reuPct: number;
  sucumbMinAplicada: boolean;
  sucumbMinRegra: string;

  // Parâmetros
  ajg: boolean;
  casasDecimais: number;
  limiarSucumbencia: number;

  warnings: CalcWarning[];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Data em que se completam doze meses (UTC): dia de igual número do
 * ano seguinte ou, faltando exata correspondência (29/02), o dia
 * imediato — 01/03 (art. 132, §3º, do CC). O transbordamento nativo
 * do Date produz exatamente esse resultado.
 */
export function addDozeMeses(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Dias de benefício abrangidos a partir de uma DIB, na data-base:
 * do dia da DIB (inclusive) até a véspera do horizonte (inclusive),
 * ou seja, horizonte − DIB. Zero se a DIB for igual ou posterior ao
 * horizonte. Uma DIB igual ao ajuizamento abrange exatamente as doze
 * vincendas (365 ou 366 dias).
 */
export function diasAteHorizonte(dib: Date, horizonte: Date): number {
  return Math.max(0, Math.round((horizonte.getTime() - dib.getTime()) / MS_PER_DAY));
}

export function calculate(input: CalcInput): { result: CalcResult; errors: string[] } {
  const errors: string[] = [];
  const warnings: CalcWarning[] = [];
  const dec = input.casasDecimais;

  // ── Períodos ───────────────────────────────────────────────
  // Score = dias acolhidos ÷ dias controvertidos, após consolidar
  // sobreposições e limitar os acolhidos ao universo controvertido.
  const contParsed = parsePeriodsDetailed(input.periodosControvertidos);
  const acolParsed = parsePeriodsDetailed(input.periodosAcolhidos);

  const avisosLeitura = (
    parsed: typeof contParsed,
    texto: string,
    field: string,
    nome: string,
  ) => {
    if (texto.trim() && parsed.periods.length === 0) {
      warnings.push({ field, message: `Nenhum período reconhecido nos ${nome}; verifique o formato das datas.` });
    }
    if (parsed.descartada) {
      warnings.push({
        field,
        message: `Número ímpar de datas nos ${nome}; a última (${formatDate(parsed.descartada)}) foi desconsiderada. Verifique se o texto colado contém data alheia aos períodos.`,
      });
    }
    for (const p of parsed.invertidos) {
      warnings.push({
        field,
        message: `Período com data inicial posterior à final nos ${nome} (lido como ${formatDate(p.start)} a ${formatDate(p.end)}). Verifique se o texto colado contém data alheia aos períodos.`,
      });
    }
  };
  avisosLeitura(contParsed, input.periodosControvertidos, 'periodosControvertidos', 'períodos controvertidos');
  avisosLeitura(acolParsed, input.periodosAcolhidos, 'periodosAcolhidos', 'períodos acolhidos');

  const contPeriods = consolidate(contParsed.periods);
  const diasCont = countDays(contPeriods);
  if (diasCont === 0) {
    errors.push('Informe ao menos um período controvertido válido.');
  }

  const acolBrutos = consolidate(acolParsed.periods);
  const acolPeriods = contPeriods.length > 0 ? intersect(contPeriods, acolBrutos) : acolBrutos;
  const diasAcol = countDays(acolPeriods);
  const diasFora = countDays(acolBrutos) - diasAcol;
  if (diasFora > 0 && diasCont > 0) {
    warnings.push({
      field: 'periodosAcolhidos',
      message: `${diasFora} dia(s) dos períodos acolhidos estão fora dos períodos controvertidos e foram desconsiderados.`,
    });
  }
  const scorePeriodos = diasCont > 0 ? clamp(diasAcol / diasCont, 0, 1) : 0;

  // ── Datas ──────────────────────────────────────────────────
  // Só são exigidas (e consideradas) quando há concessão.
  const concedido = input.beneficioConcedido;
  const ajuizamento = concedido ? parseSingleDate(input.dataAjuizamento) : null;
  const dibPostulada = concedido ? parseSingleDate(input.dibPostulada) : null;
  const dibFixada = concedido ? parseSingleDate(input.dibFixada) : null;

  if (concedido) {
    if (!ajuizamento) errors.push('Informe a data do ajuizamento.');
    if (!dibPostulada) errors.push('Informe a DIB postulada.');
    if (!dibFixada) errors.push('Informe a DIB fixada.');
  }

  const now = new Date();
  const hoje = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const futuras: [Date | null, string, string][] = [
    [ajuizamento, 'dataAjuizamento', 'Data do ajuizamento'],
    [dibPostulada, 'dibPostulada', 'DIB postulada'],
    [dibFixada, 'dibFixada', 'DIB fixada'],
  ];
  for (const [d, field, nome] of futuras) {
    if (d && d > hoje) warnings.push({ field, message: `${nome} posterior a hoje; verifique.` });
  }

  // ── Benefício (pedido temporal) ────────────────────────────
  // Horizonte H = ajuizamento + 12 meses.
  // Valor de uma DIB = dias entre ela e H (zero se ≥ H).
  // Score = valor(DIB fixada) ÷ valor(DIB postulada), limitado a [0, 1].
  let casoBeneficio: CasoBeneficio = 'nao_concedido';
  let horizonte: Date | null = null;
  let diasPretendidos = 0;
  let diasObtidos = 0;
  let scoreBeneficio = 0;

  if (concedido && ajuizamento && dibPostulada && dibFixada) {
    horizonte = addDozeMeses(ajuizamento);
    diasPretendidos = diasAteHorizonte(dibPostulada, horizonte);
    diasObtidos = diasAteHorizonte(dibFixada, horizonte);

    if (diasPretendidos === 0) {
      errors.push(
        `A DIB postulada (${formatDate(dibPostulada)}) é igual ou posterior à data em que se completam doze meses do ajuizamento (${formatDate(horizonte)}); verifique as datas.`,
      );
    } else {
      if (dibPostulada > ajuizamento) {
        warnings.push({ field: 'dibPostulada', message: 'DIB postulada posterior ao ajuizamento; verifique.' });
      }
      if (dibFixada < dibPostulada) {
        warnings.push({ field: 'dibFixada', message: 'DIB fixada anterior à postulada; verifique.' });
      }

      if (dibFixada.getTime() === dibPostulada.getTime()) casoBeneficio = 'dib_igual';
      else if (dibFixada < dibPostulada) casoBeneficio = 'dib_anterior';
      else if (diasObtidos === 0) casoBeneficio = 'dib_apos_horizonte';
      else casoBeneficio = 'dib_posterior';

      scoreBeneficio = clamp(diasObtidos / diasPretendidos, 0, 1);
    }
  }

  // ── Combinação (50/50) ─────────────────────────────────────
  const scoreTempo = 0.5 * scorePeriodos + 0.5 * scoreBeneficio;

  // ── Dano moral (sempre rejeitado) ──────────────────────────
  // Redutor = valor do dano ÷ valor da causa (mesma data-base).
  let propDecDanos = 0;
  if (input.danoPedido) {
    if (!(input.valorCausa > 0)) errors.push('Informe o valor da causa.');
    if (!(input.valorDanos > 0)) errors.push('Informe o valor pedido a título de dano moral.');
    if (input.valorCausa > 0 && input.valorDanos >= input.valorCausa) {
      errors.push('O valor do dano moral deve ser inferior ao valor da causa.');
    }
    if (input.valorCausa > 0 && input.valorDanos > 0 && input.valorDanos < input.valorCausa) {
      propDecDanos = input.valorDanos / input.valorCausa;
    }
  }

  const scoreFinal = scoreTempo * (1 - propDecDanos);

  // ── Distribuição e sucumbência mínima ──────────────────────
  // Os percentuais são arredondados antes da comparação com o limiar,
  // para que o número exibido na minuta seja o mesmo que decidiu o ramo.
  const limiar = input.limiarSucumbencia;
  if (!(limiar >= 0 && limiar <= 50)) {
    errors.push('O limiar de sucumbência mínima deve estar entre 0% e 50%.');
  }

  let autorPct = roundTo(scoreFinal * 100, dec);
  let reuPct = roundTo(100 - autorPct, dec);
  let sucumbMinAplicada = false;
  let sucumbMinRegra = '';

  if (autorPct > 0 && autorPct < limiar) {
    sucumbMinRegra = `Êxito da parte autora (${fmtPct(autorPct, dec)}) inferior ao limiar de ${fmtPct(limiar, dec)}. Sucumbência integral da parte autora.`;
    autorPct = 0;
    reuPct = 100;
    sucumbMinAplicada = true;
  } else if (reuPct > 0 && reuPct < limiar) {
    sucumbMinRegra = `Êxito do INSS (${fmtPct(reuPct, dec)}) inferior ao limiar de ${fmtPct(limiar, dec)}. Sucumbência integral do INSS.`;
    reuPct = 0;
    autorPct = 100;
    sucumbMinAplicada = true;
  }

  return {
    result: {
      diasCont,
      diasAcol,
      scorePeriodos,
      beneficioConcedido: concedido,
      casoBeneficio,
      ajuizamento,
      dibPostulada,
      dibFixada,
      horizonte,
      diasPretendidos,
      diasObtidos,
      scoreBeneficio,
      scoreTempo,
      danoPedido: input.danoPedido,
      valorCausa: input.valorCausa,
      valorDanos: input.valorDanos,
      propDecDanos,
      scoreFinal,
      autorPct,
      reuPct,
      sucumbMinAplicada,
      sucumbMinRegra,
      ajg: input.ajg,
      casasDecimais: dec,
      limiarSucumbencia: limiar,
      warnings,
    },
    errors,
  };
}
