/** Auto-format raw digit input into DD/MM/AAAA */
export function formatDateInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + '/' + digits.slice(2);
  return digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
}

/** Auto-format raw digit input into R$ X.XXX,XX */
export function formatCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const cents = parseInt(digits, 10);
  const value = cents / 100;
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Parse formatted currency string back to number */
export function parseCurrency(formatted: string): number {
  const clean = formatted.replace(/[R$\s.]/g, '').replace(',', '.');
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

/** Arredondamento usado tanto no motor quanto no texto. */
export function roundTo(v: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(v * f) / f;
}

/**
 * Número em formato brasileiro, com até `dec` casas decimais e sem
 * zeros à direita: 100 → "100"; 37.5 → "37,5"; 40.22 → "40,22".
 */
export function fmtNum(v: number, dec: number): string {
  return roundTo(v, dec).toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: dec,
  });
}

/** Fração (0–1) como percentual brasileiro: 0.375 → "37,5%". */
export function fmtFrac(v: number, dec: number): string {
  return fmtNum(v * 100, dec) + '%';
}

/** Valor já em pontos percentuais: 70.1 → "70,1%". */
export function fmtPct(v: number, dec: number): string {
  return fmtNum(v, dec) + '%';
}

/** Inteiro com separador de milhar: 1234 → "1.234". */
export function fmtInt(v: number): string {
  return v.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
}

export function fmtMoney(v: number): string {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
