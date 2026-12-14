import { describe, it, expect } from 'vitest';
import { calculate, CalcInput, addDozeMeses } from '@/lib/calculator';
import { generateMinuta } from '@/lib/minutaGenerator';
import { formatDate, parseSingleDate } from '@/lib/periodParser';

const base: CalcInput = {
  periodosControvertidos: '01/01/1995 a 31/12/2000',
  periodosAcolhidos: '01/01/1995 a 31/12/2000',
  beneficioConcedido: true,
  dataAjuizamento: '02/04/2024',
  dibPostulada: '10/01/2023',
  dibFixada: '10/01/2023',
  danoPedido: false,
  valorCausa: 0,
  valorDanos: 0,
  ajg: false,
  casasDecimais: 1,
  limiarSucumbencia: 10,
};

function run(over: Partial<CalcInput>) {
  const { result, errors } = calculate({ ...base, ...over });
  return { r: result, errors, minuta: errors.length ? '' : generateMinuta(result) };
}

describe('horizonte (ajuizamento + 12 meses)', () => {
  it('soma doze meses', () => {
    expect(formatDate(addDozeMeses(parseSingleDate('02/04/2024')!))).toBe('02/04/2025');
  });
  it('29/02 vence no dia imediato, 01/03 (art. 132, §3º, do CC)', () => {
    expect(formatDate(addDozeMeses(parseSingleDate('29/02/2024')!))).toBe('01/03/2025');
  });
});

describe('pedido temporal', () => {
  it('DIB posterior à postulada e anterior ao horizonte', () => {
    const { r, minuta } = run({ dibFixada: '10/05/2024' });
    expect(r.casoBeneficio).toBe('dib_posterior');
    expect(r.diasPretendidos).toBe(813);
    expect(r.diasObtidos).toBe(327);
    expect(r.autorPct).toBe(70.1);
    expect(r.reuPct).toBe(29.9);
    expect(minuta).toContain('abrange 327 dos 813 dias');
    expect(minuta).toContain('(02/04/2025)');
    expect(minuta).toContain('êxito de 40,2% no pedido temporal');
    expect(minuta).toContain('êxito combinado de 70,1%');
    expect(minuta).toContain('arts. 292, §§1º e 2º, e 323 do CPC');
    expect(minuta).not.toMatch(/\b0 dias/);
  });

  it('DIB fixada quando já completados doze meses do ajuizamento', () => {
    const { r, minuta } = run({ dibFixada: '02/04/2025' });
    expect(r.casoBeneficio).toBe('dib_apos_horizonte');
    expect(r.scoreBeneficio).toBe(0);
    expect(r.autorPct).toBe(50);
    expect(minuta).toContain('quando já completados doze meses do ajuizamento (02/04/2025)');
    expect(minuta).not.toMatch(/\b0 dias/);
  });

  it('DIB fixada um dia antes e um dia depois do ajuizamento: sem salto', () => {
    const antes = run({ dibPostulada: '03/03/2024', dibFixada: '01/04/2024' }).r.scoreBeneficio;
    const depois = run({ dibPostulada: '03/03/2024', dibFixada: '03/04/2024' }).r.scoreBeneficio;
    expect(antes - depois).toBeLessThan(0.01);
    expect(depois).toBeGreaterThan(0.9);
  });

  it('DIB igual à postulada', () => {
    const { r, minuta } = run({});
    expect(r.casoBeneficio).toBe('dib_igual');
    expect(r.scoreBeneficio).toBe(1);
    expect(minuta).toContain('Concedido o benefício na data postulada');
  });

  it('DIB postulada no próprio ajuizamento: 12 vincendas, sem divisão por zero', () => {
    const { r, errors } = run({ dibPostulada: '02/04/2024', dibFixada: '02/08/2024' });
    expect(errors).toEqual([]);
    expect(r.diasPretendidos).toBe(365);
    expect(r.casoBeneficio).toBe('dib_posterior');
  });

  it('DIB postulada após o horizonte gera erro', () => {
    const { errors } = run({ dibPostulada: '05/04/2025', dibFixada: '05/04/2025' });
    expect(errors.join(' ')).toMatch(/doze meses do ajuizamento/);
  });

  it('DIB fixada anterior à postulada gera aviso', () => {
    const { r } = run({ dibFixada: '01/01/2023' });
    expect(r.casoBeneficio).toBe('dib_anterior');
    expect(r.warnings.some(w => w.field === 'dibFixada')).toBe(true);
  });

  it('benefício não concedido dispensa as datas', () => {
    const { errors, r } = run({ beneficioConcedido: false, dataAjuizamento: '', dibPostulada: '', dibFixada: '' });
    expect(errors).toEqual([]);
    expect(r.casoBeneficio).toBe('nao_concedido');
  });

  it('benefício concedido exige as três datas', () => {
    const { errors } = run({ dataAjuizamento: '', dibPostulada: '', dibFixada: '' });
    expect(errors).toHaveLength(3);
  });
});

describe('enquadramento, honorários e custas', () => {
  it('êxito integral', () => {
    const { r, minuta } = run({});
    expect(r.autorPct).toBe(100);
    expect(minuta).toContain('obteve êxito integral');
    expect(minuta).not.toContain('parcela mínima');
    expect(minuta).toContain('ressarcimento integral das custas');
  });

  it('sucumbência mínima do autor (INSS arca integralmente)', () => {
    const { r, minuta } = run({ periodosAcolhidos: '01/01/1995 a 31/05/2000' });
    expect(r.sucumbMinAplicada).toBe(true);
    expect(r.autorPct).toBe(100);
    expect(minuta).toContain('decaiu de parcela mínima');
    expect(minuta).toContain('art. 86, parágrafo único');
  });

  it('derrota integral, sem AJG: custas pela parte autora', () => {
    const { r, minuta } = run({ beneficioConcedido: false, periodosAcolhidos: '' });
    expect(r.autorPct).toBe(0);
    expect(minuta).toContain('decaiu integralmente');
    expect(minuta).toContain('Custas pela parte autora.');
    expect(minuta).not.toContain('Condena-se o INSS ao ressarcimento');
  });

  it('êxito mínimo do autor', () => {
    const { r, minuta } = run({ beneficioConcedido: false, periodosAcolhidos: '01/01/1995 a 31/07/1995' });
    expect(r.sucumbMinAplicada).toBe(true);
    expect(r.autorPct).toBe(0);
    expect(minuta).toContain('obteve êxito mínimo');
  });

  it('recíproca com benefício concedido', () => {
    const { minuta } = run({ dibFixada: '10/05/2024' });
    expect(minuta).toContain('na proporção de 70,1% a cargo do INSS e 29,9% a cargo da parte autora');
    expect(minuta).toContain('patamar mínimo da faixa aplicável do art. 85, §3º');
    expect(minuta).toContain('cabendo ao INSS pagar 70,1% dessa verba ao procurador da parte autora e à parte autora pagar 29,9% ao procurador do INSS');
    expect(minuta).toContain('vedada a compensação (art. 85, §14, do CPC)');
    expect(minuta).toContain('ressarcimento de 70,1% das custas');
  });

  it('recíproca com benefício não concedido: 10% sobre o valor da causa', () => {
    const { minuta } = run({ beneficioConcedido: false });
    expect(minuta).toContain('fixados em 10% sobre o valor atualizado da causa, cabendo ao INSS pagar 50% dessa verba');
  });

  it('AJG: suspensão e isenção de custas', () => {
    const { minuta } = run({ dibFixada: '10/05/2024', ajg: true });
    expect(minuta).toContain('art. 98, §3º');
    expect(minuta).toContain('isentas do pagamento de custas');
  });

  it('limiar compara o valor arredondado exibido', () => {
    // êxito bruto de 9,96% → exibido como 10% → não aplica sucumbência mínima
    const { r } = run({ danoPedido: true, valorCausa: 10000, valorDanos: 9004 });
    expect(r.autorPct).toBe(10);
    expect(r.sucumbMinAplicada).toBe(false);
  });

  it('percentuais em formato brasileiro, sem ponto decimal', () => {
    const { minuta } = run({ dibFixada: '10/05/2024', casasDecimais: 2 });
    expect(minuta).not.toMatch(/\d\.\d+%/);
    expect(minuta).toContain('40,22%');
  });
});

describe('dano moral (sempre rejeitado)', () => {
  it('aplica o redutor', () => {
    const { r, minuta } = run({ danoPedido: true, valorCausa: 150000, valorDanos: 50000 });
    expect(r.propDecDanos).toBeCloseTo(1 / 3);
    expect(minuta).toContain('redutor proporcional de 33,3%');
  });
  it('exige valor da causa', () => {
    expect(run({ danoPedido: true, valorCausa: 0, valorDanos: 5000 }).errors.length).toBeGreaterThan(0);
  });
  it('rejeita dano igual ou maior que o valor da causa', () => {
    expect(run({ danoPedido: true, valorCausa: 5000, valorDanos: 5000 }).errors.length).toBeGreaterThan(0);
  });
});

describe('leitura dos períodos', () => {
  it('avisa número ímpar de datas', () => {
    const { r } = run({ periodosControvertidos: '01/01/1995 a 31/12/2000 DER 10/01/2023' });
    expect(r.warnings.some(w => w.message.includes('10/01/2023'))).toBe(true);
  });
  it('avisa par invertido (data alheia desloca os pares)', () => {
    const { r } = run({ periodosControvertidos: 'DER 10/01/2023\n01/01/1995 a 31/12/2000\n01/01/2002' });
    expect(r.warnings.some(w => w.message.includes('data inicial posterior à final'))).toBe(true);
  });
  it('avisa texto sem datas reconhecidas', () => {
    const { r } = run({ periodosAcolhidos: 'todos' });
    expect(r.warnings.some(w => w.message.includes('Nenhum período reconhecido'))).toBe(true);
  });
  it('avisa acolhidos fora dos controvertidos', () => {
    const { r } = run({ periodosAcolhidos: '01/01/1995 a 31/12/2001' });
    expect(r.warnings.some(w => w.field === 'periodosAcolhidos')).toBe(true);
    expect(r.scorePeriodos).toBe(1);
  });
});
