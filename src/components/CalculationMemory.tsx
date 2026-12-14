import { CalcResult } from '@/lib/calculator';
import { formatDate } from '@/lib/periodParser';
import { fmtFrac, fmtPct, fmtInt, fmtMoney } from '@/lib/formatters';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';

interface Props {
  result: CalcResult;
}

const CASO_LABEL: Record<CalcResult['casoBeneficio'], string> = {
  nao_concedido: 'Benefício não concedido',
  dib_igual: 'DIB fixada = DIB postulada',
  dib_anterior: 'DIB fixada anterior à postulada',
  dib_posterior: 'DIB fixada posterior à postulada',
  dib_apos_horizonte: 'DIB fixada após 12 meses do ajuizamento',
};

export function CalculationMemory({ result: r }: Props) {
  const [open, setOpen] = useState(false);
  const d = r.casasDecimais;
  const v = (x: string) => <span className="font-mono text-foreground">{x}</span>;

  return (
    <div className="rounded-lg border bg-card shadow-sm">
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between p-4 text-left text-sm font-semibold text-card-foreground hover:bg-muted/50 transition-colors rounded-lg"
      >
        <span>📊 Memória de Cálculo</span>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="border-t px-4 pb-4 pt-3 space-y-4 text-sm">
          <div>
            <h4 className="font-semibold text-primary mb-1">Períodos</h4>
            <div className="space-y-0.5 text-muted-foreground">
              <p>Dias controvertidos: {v(fmtInt(r.diasCont))}</p>
              <p>Dias acolhidos: {v(fmtInt(r.diasAcol))}</p>
              <p>Êxito nos períodos: {v(fmtFrac(r.scorePeriodos, d))}</p>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-primary mb-1">Benefício (data-base: ajuizamento)</h4>
            <div className="space-y-0.5 text-muted-foreground">
              <p>Situação: {v(CASO_LABEL[r.casoBeneficio])}</p>
              {r.ajuizamento && <p>Ajuizamento: {v(formatDate(r.ajuizamento))}</p>}
              {r.horizonte && <p>12 meses do ajuizamento: {v(formatDate(r.horizonte))}</p>}
              {r.dibPostulada && <p>DIB postulada: {v(formatDate(r.dibPostulada))}</p>}
              {r.dibFixada && <p>DIB fixada: {v(formatDate(r.dibFixada))}</p>}
              {r.beneficioConcedido && (
                <>
                  <p>Dias pretendidos (vencidas + 12 vincendas): {v(fmtInt(r.diasPretendidos))}</p>
                  <p>Dias obtidos: {v(fmtInt(r.diasObtidos))}</p>
                </>
              )}
              <p>Êxito no pedido temporal: {v(fmtFrac(r.scoreBeneficio, d))}</p>
            </div>
          </div>

          <div>
            <h4 className="font-semibold text-primary mb-1">Combinação (50/50)</h4>
            <p className="text-muted-foreground">Êxito combinado: {v(fmtFrac(r.scoreTempo, d))}</p>
          </div>

          {r.danoPedido && (
            <div>
              <h4 className="font-semibold text-primary mb-1">Dano moral (rejeitado)</h4>
              <div className="space-y-0.5 text-muted-foreground">
                <p>Valor da causa: {v(fmtMoney(r.valorCausa))}</p>
                <p>Valor do dano moral: {v(fmtMoney(r.valorDanos))}</p>
                <p>Redutor: {v(fmtFrac(r.propDecDanos, d))}</p>
              </div>
            </div>
          )}

          <div>
            <h4 className="font-semibold text-primary mb-1">Resultado</h4>
            <div className="space-y-0.5 text-muted-foreground">
              <p>Êxito global: <span className="font-mono text-foreground font-semibold">{fmtFrac(r.scoreFinal, d)}</span></p>
              <p>Sucumbência mínima: {v(r.sucumbMinAplicada ? 'Sim' : 'Não')}</p>
              {r.sucumbMinAplicada && <p className="text-xs text-warning">{r.sucumbMinRegra}</p>}
              <p>A cargo do INSS: {v(fmtPct(r.autorPct, d))} · A cargo da parte autora: {v(fmtPct(r.reuPct, d))}</p>
            </div>
          </div>

          {r.warnings.length > 0 && (
            <div>
              <h4 className="font-semibold text-warning mb-1">Avisos</h4>
              {r.warnings.map((w, i) => (
                <p key={i} className="text-xs text-warning">⚠ {w.message}</p>
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground italic">
            Períodos: datas inclusivas. Benefício: dias da DIB até a véspera da data em que se completam 12 meses do ajuizamento.
          </p>
        </div>
      )}
    </div>
  );
}
