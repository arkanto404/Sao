import { useState } from 'react';
import { Check, Copy, RotateCcw, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import type {
  OrderFlowAuditRecord,
  OrderFlowSoftFilterConfig,
  OrderFlowSoftFilterEvaluation,
} from '../types/market';
import { DEFAULT_ORDERFLOW_SOFT_FILTER_CONFIG } from '../lib/orderFlowSoftFilter';

interface OrderFlowSoftFilterCardProps {
  evaluation: OrderFlowSoftFilterEvaluation | null | undefined;
  config: OrderFlowSoftFilterConfig;
  onChangeConfig: (next: OrderFlowSoftFilterConfig) => void;
  auditHistory: OrderFlowAuditRecord[];
  onRefreshAudit?: () => void;
  auditLoading?: boolean;
}

function fmtPx(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return value.toLocaleString('en-US', {
    minimumFractionDigits: value >= 100 ? 2 : 4,
    maximumFractionDigits: value >= 100 ? 2 : 4,
  });
}

const DECISION_STYLE: Record<
  OrderFlowSoftFilterEvaluation['decision'],
  { label: string; className: string }
> = {
  full: {
    label: 'FULL · 1.0x',
    className: 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200',
  },
  reduced: {
    label: 'REDUCED',
    className: 'border-amber-500/45 bg-amber-500/15 text-amber-200',
  },
  skip: {
    label: 'SKIP · 0x',
    className: 'border-rose-500/45 bg-rose-500/15 text-rose-200',
  },
};

export function OrderFlowSoftFilterCard({
  evaluation,
  config,
  onChangeConfig,
  auditHistory,
  onRefreshAudit,
  auditLoading = false,
}: OrderFlowSoftFilterCardProps) {
  const [showConfig, setShowConfig] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const pillars = evaluation
    ? [
        evaluation.pillars.absorption,
        evaluation.pillars.aggression,
        evaluation.pillars.exhaustion,
        evaluation.pillars.balance,
      ]
    : [];

  const handleCopyConfigJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(config, null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Ignore clipboard failures inside restricted iframes
    }
  };

  const decisionMeta = evaluation
    ? DECISION_STYLE[evaluation.decision]
    : DECISION_STYLE.full;

  return (
    <section
      aria-label="Order Flow Soft Filter y 4 Pilares"
      className="rounded-xl border border-slate-800/80 bg-[#1D1F25] p-4 space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-800/70">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-[var(--font-display)] text-sm font-semibold text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-cyan-400" />
              Order Flow Soft Filter (No Bloqueante)
            </h3>
            {evaluation && (
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  evaluation.fallback_used
                    ? 'border-amber-500/45 bg-amber-500/15 text-amber-200'
                    : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                }`}
              >
                {evaluation.mode}
              </span>
            )}
            {evaluation && (
              <span
                className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${decisionMeta.className}`}
              >
                {evaluation.decision === 'reduced'
                  ? `REDUCED · ${evaluation.size_multiplier}x`
                  : decisionMeta.label}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Base intacta: SMC/ICT · EMAs {config.risk_base.ema_fast}/{config.risk_base.ema_slow} · RSI{' '}
            {config.risk_base.rsi_period} · ATR x{config.risk_base.atr_multiplier} + Breakeven ajustado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-lg border border-slate-800 bg-[#141519] px-3 py-1.5 text-right">
            <span className="block text-[10px] text-slate-500 uppercase tracking-wider">
              OrderFlow Score
            </span>
            <span
              className={`font-mono text-base font-bold tabular-nums ${
                !evaluation
                  ? 'text-slate-400'
                  : evaluation.orderflow_score >= config.scoring.full_size_min_score
                    ? 'text-emerald-400'
                    : evaluation.orderflow_score >= config.scoring.reduced_size_min_score
                      ? 'text-amber-300'
                      : 'text-rose-400'
              }`}
            >
              {evaluation ? `${evaluation.orderflow_score}/100` : '—'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowConfig((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#23262E] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
            {showConfig ? 'Ocultar parámetros' : 'Parámetros & Hooks'}
          </button>
        </div>
      </div>

      {/* Reason & Volume Profile strip */}
      {evaluation && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-[#141519] px-3 py-2.5 text-xs">
          <p className="text-slate-200 leading-snug max-w-2xl">{evaluation.reason}</p>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-slate-300">
            <span>
              VAH <strong className="text-rose-300">{fmtPx(evaluation.volume_profile.vah)}</strong>
            </span>
            <span>
              POC <strong className="text-cyan-300">{fmtPx(evaluation.volume_profile.poc)}</strong>
            </span>
            <span>
              VAL <strong className="text-emerald-300">{fmtPx(evaluation.volume_profile.val)}</strong>
            </span>
          </div>
        </div>
      )}

      {/* 4 Pillars Grid */}
      {pillars.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {pillars.map((pillar) => (
            <div
              key={pillar.name}
              className="rounded-lg border border-slate-800/80 bg-[#141519] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100">{pillar.label}</span>
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    pillar.contradicting
                      ? 'text-rose-400'
                      : pillar.score >= 62
                        ? 'text-emerald-400'
                        : 'text-amber-300'
                  }`}
                >
                  {pillar.score}/100
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    pillar.contradicting
                      ? 'bg-rose-500'
                      : pillar.score >= 62
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                  }`}
                  style={{ width: `${pillar.score}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
                <span>Peso {(pillar.weight * 100).toFixed(0)}%</span>
                <span>{pillar.available ? 'Activo' : 'Fallback'}</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">{pillar.detail}</p>
            </div>
          ))}
        </div>
      )}

      {/* Optional Hooks status strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-3 font-mono">
          <span>
            Hook VWAP:{' '}
            <strong
              className={
                config.optional_hooks.vwap.enabled ? 'text-cyan-300' : 'text-slate-500'
              }
            >
              {config.optional_hooks.vwap.enabled ? 'ON' : 'OFF (default)'}
            </strong>
          </span>
          <span>
            Hook Gamma:{' '}
            <strong
              className={
                config.optional_hooks.gamma.enabled ? 'text-cyan-300' : 'text-slate-500'
              }
            >
              {config.optional_hooks.gamma.enabled ? 'ON' : 'OFF (default)'}
            </strong>
          </span>
          <span>
            Backoff WS:{' '}
            <strong className="text-slate-300">
              {config.resilience.max_retries} reintentos · {config.resilience.base_delay_ms}–
              {config.resilience.max_delay_ms}ms
            </strong>
          </span>
        </div>
      </div>

      {/* Collapsible Parameters Editor */}
      {showConfig && (
        <div className="rounded-lg border border-slate-700/80 bg-[#141519] p-3.5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-200">
              Configuración Soft Filter (orderflow.config.json)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyConfigJson}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#1D1F25] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    Copiar JSON
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onChangeConfig(DEFAULT_ORDERFLOW_SOFT_FILTER_CONFIG)}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#1D1F25] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Defaults
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Lookback Delta Div</span>
              <input
                type="number"
                min={4}
                max={40}
                value={config.absorption.delta_div_Lookback}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    absorption: {
                      ...config.absorption,
                      delta_div_Lookback: Number(e.target.value) || 12,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Min Imbalance Ratio</span>
              <input
                type="number"
                step="0.02"
                min={0.05}
                max={0.8}
                value={config.absorption.min_imbalance_ratio}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    absorption: {
                      ...config.absorption,
                      min_imbalance_ratio: Number(e.target.value) || 0.18,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Ventana Tape (ms)</span>
              <input
                type="number"
                step={500}
                min={1000}
                max={60000}
                value={config.aggression.tape_velocity_window_ms}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    aggression: {
                      ...config.aggression,
                      tape_velocity_window_ms: Number(e.target.value) || 5000,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Spike Multiplier</span>
              <input
                type="number"
                step="0.1"
                min={1.1}
                max={5}
                value={config.aggression.spike_multiplier}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    aggression: {
                      ...config.aggression,
                      spike_multiplier: Number(e.target.value) || 1.75,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Exhaustion Bars</span>
              <input
                type="number"
                min={2}
                max={12}
                value={config.exhaustion.exhaustion_bars}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    exhaustion: {
                      ...config.exhaustion,
                      exhaustion_bars: Number(e.target.value) || 4,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">Vol Decay Threshold</span>
              <input
                type="number"
                step="0.05"
                min={0.2}
                max={0.95}
                value={config.exhaustion.vol_decay_threshold}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    exhaustion: {
                      ...config.exhaustion,
                      vol_decay_threshold: Number(e.target.value) || 0.62,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">VP Lookback Sesiones</span>
              <input
                type="number"
                min={1}
                max={5}
                value={config.balance.vp_lookback_sessions}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    balance: {
                      ...config.balance,
                      vp_lookback_sessions: Number(e.target.value) || 2,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[10px] text-slate-400">VA Tolerancia (%)</span>
              <input
                type="number"
                step="0.0005"
                min={0.0005}
                max={0.02}
                value={config.balance.va_rejection_tolerance}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    balance: {
                      ...config.balance,
                      va_rejection_tolerance: Number(e.target.value) || 0.0025,
                    },
                  })
                }
                className="w-full rounded border border-slate-700 bg-[#1D1F25] px-2 py-1 font-mono text-xs text-slate-100"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-800/80">
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={config.optional_hooks.vwap.enabled}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    optional_hooks: {
                      ...config.optional_hooks,
                      vwap: { ...config.optional_hooks.vwap, enabled: e.target.checked },
                    },
                  })
                }
                className="accent-[#3B82F6] w-3.5 h-3.5"
              />
              <span>Activar hook VWAP (solo con feed compatible)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
              <input
                type="checkbox"
                checked={config.optional_hooks.gamma.enabled}
                onChange={(e) =>
                  onChangeConfig({
                    ...config,
                    optional_hooks: {
                      ...config.optional_hooks,
                      gamma: { ...config.optional_hooks.gamma, enabled: e.target.checked },
                    },
                  })
                }
                className="accent-[#3B82F6] w-3.5 h-3.5"
              />
              <span>Activar hook Gamma (positiva freno / negativa aceleración)</span>
            </label>
          </div>
        </div>
      )}

      {/* Compact Audit Trail Table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Auditoría Order Flow (signal_id · smc_valid · orderflow_score · fallback_used · decision)
          </span>
          {onRefreshAudit && (
            <button
              type="button"
              onClick={onRefreshAudit}
              disabled={auditLoading}
              className="text-[11px] text-cyan-300 hover:text-cyan-200 disabled:opacity-50 cursor-pointer"
            >
              {auditLoading ? 'Sincronizando…' : 'Actualizar registro'}
            </button>
          )}
        </div>

        {auditHistory.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            Esperando primera evaluación del motor Order Flow para registrar auditoría.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-800/80 bg-[#141519]">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-slate-800/80 text-slate-400">
                  <th className="py-1.5 px-2.5 font-medium">signal_id</th>
                  <th className="py-1.5 px-2 font-medium">SMC</th>
                  <th className="py-1.5 px-2 font-medium">Score</th>
                  <th className="py-1.5 px-2 font-medium">Fallback</th>
                  <th className="py-1.5 px-2 font-medium">Decisión</th>
                  <th className="py-1.5 px-2.5 font-medium">Razón</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {auditHistory.slice(0, 6).map((row) => (
                  <tr key={`${row.signal_id}-${row.timestamp_utc}`} className="text-slate-300">
                    <td className="py-1.5 px-2.5 font-mono text-[10px] text-slate-200 whitespace-nowrap">
                      {row.signal_id}
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10px]">
                      <span className={row.smc_valid ? 'text-emerald-300' : 'text-rose-300'}>
                        {row.smc_valid ? 'true' : 'false'}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 font-mono font-semibold tabular-nums text-slate-100">
                      {row.orderflow_score}
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10px]">
                      <span className={row.fallback_used ? 'text-amber-300' : 'text-emerald-300'}>
                        {row.fallback_used ? 'true' : 'false'}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 font-mono text-[10px] uppercase">
                      <span
                        className={
                          row.decision === 'full'
                            ? 'text-emerald-300'
                            : row.decision === 'reduced'
                              ? 'text-amber-300'
                              : 'text-rose-300'
                        }
                      >
                        {row.decision} ({row.size_multiplier}x)
                      </span>
                    </td>
                    <td className="py-1.5 px-2.5 text-slate-400 max-w-md truncate" title={row.reason}>
                      {row.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
