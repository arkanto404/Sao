import { useState } from 'react';
import { Loader2, PlugZap, Power, Send, ShieldCheck } from 'lucide-react';
import type {
  AiUsageSnapshot,
  ConnectionCheckResult,
  DerivConnectionState,
  DerivSymbol,
  PngAlertPolicy,
  ServerStatus,
} from '../types/market';
import { testApiConnection } from '../lib/marketApi';

interface ApiConfigPanelProps {
  serverStatus: ServerStatus;
  symbol: DerivSymbol;
  execInterval: '1m' | '3m';
  isMtfSimulated: boolean;
  btcSourceLabel: string;
  dxySourceLabel: string;
  autoAlertsEnabled: boolean;
  onToggleAutoAlerts: (enabled: boolean) => void;
  attachChartPng: boolean;
  onToggleAttachChartPng: (enabled: boolean) => void;
  pngPolicy: PngAlertPolicy;
  onChangePngPolicy: (policy: PngAlertPolicy) => void;
  sendingTestAlert: boolean;
  testAlertFeedback: { type: 'ok' | 'error'; text: string } | null;
  onSendTestAlert: () => void;
  onApplyAndRefreshDeriv: () => void;
  derivConnection: DerivConnectionState | null;
  preferBinanceBackup: boolean;
  onTogglePreferBinanceBackup: (enabled: boolean) => void;
  onUpdateDerivCredentials: (creds: {
    appId?: string;
    apiToken?: string;
    clearToken?: boolean;
  }) => Promise<{ ok: boolean; status: string; detail: string }>;
  aiMasterEnabled: boolean;
  onToggleAiMaster: (enabled: boolean) => void;
  aiUsage: AiUsageSnapshot | null;
}

function StatusBadge({
  loading,
  result,
  fallbackLabel,
}: {
  loading: boolean;
  result?: ConnectionCheckResult | null;
  fallbackLabel: string;
}) {
  if (loading) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-blue-400 font-medium">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        Probando…
      </span>
    );
  }
  if (!result) {
    return <span className="text-xs text-slate-400 font-medium">{fallbackLabel}</span>;
  }
  if (result.status === 'ok') {
    return (
      <span className="text-xs font-mono font-semibold text-emerald-400">
        OK{result.latencyMs !== undefined ? ` · ${result.latencyMs}ms` : ''}
      </span>
    );
  }
  if (result.status === 'simulated') {
    return (
      <span className="text-xs font-mono font-semibold text-amber-400">
        Simulado{result.latencyMs !== undefined ? ` · ${result.latencyMs}ms` : ''}
      </span>
    );
  }
  return <span className="text-xs font-mono font-semibold text-rose-400">Error</span>;
}

export function ApiConfigPanel({
  serverStatus,
  symbol,
  execInterval,
  isMtfSimulated,
  btcSourceLabel,
  dxySourceLabel,
  autoAlertsEnabled,
  onToggleAutoAlerts,
  attachChartPng,
  onToggleAttachChartPng,
  pngPolicy,
  onChangePngPolicy,
  sendingTestAlert,
  testAlertFeedback,
  onSendTestAlert,
  onApplyAndRefreshDeriv,
  derivConnection,
  preferBinanceBackup,
  onTogglePreferBinanceBackup,
  onUpdateDerivCredentials,
  aiMasterEnabled,
  onToggleAiMaster,
  aiUsage,
}: ApiConfigPanelProps) {
  const [testingDeriv, setTestingDeriv] = useState(false);
  const [derivResult, setDerivResult] = useState<ConnectionCheckResult | null>(null);
  const [derivAppIdInput, setDerivAppIdInput] = useState(
    serverStatus.derivAppId || derivConnection?.appId || '1089',
  );
  const [derivTokenInput, setDerivTokenInput] = useState('');
  const [savingDeriv, setSavingDeriv] = useState(false);

  const [testingBackup, setTestingBackup] = useState(false);
  const [backupResult, setBackupResult] = useState<ConnectionCheckResult | null>(null);

  const [testingAi, setTestingAi] = useState(false);
  const [aiResult, setAiResult] = useState<ConnectionCheckResult | null>(null);

  const handleTestDeriv = async () => {
    setTestingDeriv(true);
    try {
      const res = await testApiConnection({
        service: 'deriv',
        symbol,
        interval: execInterval,
      });
      setDerivResult(res);
    } finally {
      setTestingDeriv(false);
    }
  };

  const handleSaveDerivCredentials = async (clearToken = false) => {
    setSavingDeriv(true);
    try {
      const res = await onUpdateDerivCredentials({
        appId: derivAppIdInput.trim() || undefined,
        apiToken: clearToken ? '' : derivTokenInput.trim() || undefined,
        clearToken,
      });
      if (clearToken || res.ok) setDerivTokenInput('');
      setDerivResult({
        service: 'deriv',
        status: res.ok ? 'ok' : 'error',
        detail: res.detail,
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setSavingDeriv(false);
    }
  };

  const handleTestBackup = async () => {
    setTestingBackup(true);
    try {
      const res = await testApiConnection({ service: 'market_backup' });
      setBackupResult(res);
    } finally {
      setTestingBackup(false);
    }
  };

  const handleTestAi = async () => {
    setTestingAi(true);
    try {
      const res = await testApiConnection({ service: 'ai' });
      setAiResult(res);
    } finally {
      setTestingAi(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-slate-800/80 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-[var(--font-display)] text-xl font-semibold text-slate-100">
            Configuración de APIs y conexiones
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Todas las claves y webhooks se leen exclusivamente desde variables de entorno en{' '}
            <span className="font-mono text-slate-300">server.ts</span>. El navegador nunca recibe
            ni almacena credenciales.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <ShieldCheck className="w-4 h-4" />
          Acceso privado:{' '}
          {serverStatus.authSource === 'env'
            ? 'ACCESS_PASSCODE (env)'
            : serverStatus.authSource === 'runtime'
              ? 'Clave en memoria'
              : 'Sin definir'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* 1. Deriv Feed */}
        <section className="rounded-xl border border-slate-800/80 bg-[#1D1F25] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/70 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-[var(--font-display)] text-sm font-semibold text-slate-100">
                Deriv WebSocket (Motor M1 / M3 / M5)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Proxy en servidor · Activo: {symbol} ({execInterval.toUpperCase()})
              </p>
            </div>
            <StatusBadge
              loading={testingDeriv}
              result={derivResult}
              fallbackLabel={isMtfSimulated ? 'Simulado' : 'Listo'}
            />
          </div>

          <div className="p-5 space-y-4">
            <div className="divide-y divide-slate-800/60 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">DERIV_APP_ID</span>
                <span className="font-mono text-slate-200">
                  {derivConnection?.appId || serverStatus.derivAppId || '1089'}{' '}
                  <span className="text-slate-500">
                    ({serverStatus.derivAppIdConfigured ? 'env/runtime' : 'público'})
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">DERIV_API_TOKEN</span>
                <span
                  className={`font-mono ${
                    derivConnection?.tokenConfigured || serverStatus.derivTokenConfigured
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {derivConnection?.tokenConfigured || serverStatus.derivTokenConfigured
                    ? 'Configurado (solo servidor)'
                    : 'No configurado (feed público)'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Estado WS aislado</span>
                <span
                  className={`font-mono ${
                    derivConnection?.status === 'ok'
                      ? 'text-emerald-400'
                      : derivConnection?.status === 'error'
                        ? 'text-rose-400'
                        : 'text-amber-300'
                  }`}
                >
                  {derivConnection?.status === 'ok'
                    ? 'OK'
                    : derivConnection?.status === 'error'
                      ? 'Error aislado (M1 protegido)'
                      : 'Degradado / En espera'}
                </span>
              </div>
            </div>

            {/* Runtime Deriv Credential Override (stored only in server RAM) */}
            <div className="rounded-lg border border-slate-800 bg-[#141519] p-3 space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-400">DERIV_APP_ID</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={derivAppIdInput}
                    onChange={(e) => setDerivAppIdInput(e.target.value)}
                    placeholder="1089"
                    className="w-full rounded-md border border-slate-700 bg-[#1D1F25] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[10px] text-slate-400">Token Deriv opcional</span>
                  <input
                    type="password"
                    value={derivTokenInput}
                    onChange={(e) => setDerivTokenInput(e.target.value)}
                    placeholder="Solo memoria servidor"
                    className="w-full rounded-md border border-slate-700 bg-[#1D1F25] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:outline-none focus:border-blue-500"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={savingDeriv}
                  onClick={() => void handleSaveDerivCredentials(false)}
                  className="rounded-md border border-blue-500/45 bg-blue-500/15 hover:bg-blue-500/25 disabled:opacity-60 px-3 py-1.5 text-[11px] font-medium text-blue-200 cursor-pointer"
                >
                  {savingDeriv ? 'Aplicando…' : 'Guardar y reintentar Deriv'}
                </button>
                <button
                  type="button"
                  disabled={savingDeriv}
                  onClick={() => void handleSaveDerivCredentials(true)}
                  className="rounded-md border border-slate-700 bg-[#23262E] hover:bg-slate-800 px-2.5 py-1.5 text-[11px] text-slate-300 cursor-pointer"
                >
                  Limpiar token
                </button>
              </div>
            </div>

            {(derivResult || derivConnection?.status === 'error') && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  derivResult?.status === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {derivResult?.detail || derivConnection?.detail}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleTestDeriv()}
                disabled={testingDeriv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
              >
                <PlugZap className="w-3.5 h-3.5" />
                Probar conexión
              </button>
              <button
                type="button"
                onClick={onApplyAndRefreshDeriv}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#23262E] hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer"
              >
                Sincronizar M1/M3
              </button>
            </div>
          </div>
        </section>

        {/* 2. Market Backup (Binance + Yahoo DXY) */}
        <section className="rounded-xl border border-slate-800/80 bg-[#1D1F25] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/70 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-[var(--font-display)] text-sm font-semibold text-slate-100">
                Respaldo de Mercado (Binance / DXY)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Feeds públicos consultados únicamente vía proxy en el servidor.
              </p>
            </div>
            <StatusBadge
              loading={testingBackup}
              result={backupResult}
              fallbackLabel={btcSourceLabel}
            />
          </div>

          <div className="p-5 space-y-4">
            <div className="divide-y divide-slate-800/60 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">BTCUSDT / ETHUSDT (Binance)</span>
                <span className="font-mono text-slate-200">{btcSourceLabel}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">DX-Y.NYB (Yahoo Finance)</span>
                <span className="font-mono text-slate-200">{dxySourceLabel}</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Fallback local</span>
                <span className="text-slate-500">Solo visual (auto-alertas bloqueadas)</span>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#141519] px-3 py-2 text-xs text-slate-200 cursor-pointer">
              <span>Priorizar Binance como motor principal en BTC/ETH</span>
              <input
                type="checkbox"
                checked={preferBinanceBackup}
                onChange={(e) => onTogglePreferBinanceBackup(e.target.checked)}
                className="accent-[#3B82F6] w-4 h-4 cursor-pointer"
              />
            </label>

            {backupResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  backupResult.status === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : backupResult.status === 'simulated'
                      ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                      : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {backupResult.detail}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleTestBackup()}
              disabled={testingBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              <PlugZap className="w-3.5 h-3.5" />
              Probar conexión
            </button>
          </div>
        </section>

        {/* 3. Discord Webhook */}
        <section className="rounded-xl border border-slate-800/80 bg-[#1D1F25] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/70 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-[var(--font-display)] text-sm font-semibold text-slate-100">
                Discord Webhook (Alertas Kairos + PNG)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                POST /api/discord · Solo cierre de vela, cooldown 5 min y sin datos simulados.
              </p>
            </div>
            <span
              className={`text-xs font-mono font-semibold ${
                serverStatus.discordEnvConfigured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {serverStatus.discordEnvConfigured ? 'Env OK' : 'No configurado'}
            </span>
          </div>

          <div className="p-5 space-y-4">
            <div className="divide-y divide-slate-800/60 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Variable de entorno</span>
                <span className="font-mono text-slate-200">DISCORD_WEBHOOK_URL</span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Estado en servidor</span>
                <span
                  className={
                    serverStatus.discordEnvConfigured ? 'text-emerald-400' : 'text-amber-400'
                  }
                >
                  {serverStatus.discordEnvConfigured
                    ? 'Activa (URL validada en backend)'
                    : 'Pendiente en .env / hosting'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={autoAlertsEnabled && !isMtfSimulated}
                disabled={isMtfSimulated}
                onClick={() => onToggleAutoAlerts(!autoAlertsEnabled)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  autoAlertsEnabled && !isMtfSimulated
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-[#23262E] text-slate-400'
                }`}
              >
                Auto-alertas: {isMtfSimulated ? 'BLOQUEADAS' : autoAlertsEnabled ? 'ACTIVAS' : 'PAUSADAS'}
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={attachChartPng && !isMtfSimulated}
                disabled={isMtfSimulated}
                onClick={() => onToggleAttachChartPng(!attachChartPng)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  attachChartPng && !isMtfSimulated
                    ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                    : 'border-slate-700 bg-[#23262E] text-slate-400'
                }`}
              >
                PNG: {attachChartPng && !isMtfSimulated ? 'SÍ' : 'NO'}
              </button>

              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#141519] border border-slate-800">
                {(
                  [
                    ['ready_caution', 'Solo READY/CAUTION'],
                    ['all', 'Todas'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => onChangePngPolicy(k)}
                    className={`px-2 py-1 text-[11px] rounded-md transition-colors cursor-pointer ${
                      pngPolicy === k ? 'bg-slate-700 text-slate-100 font-medium' : 'text-slate-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {testAlertFeedback && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  testAlertFeedback.type === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {testAlertFeedback.text}
              </div>
            )}

            <button
              type="button"
              onClick={onSendTestAlert}
              disabled={sendingTestAlert || !serverStatus.discordEnvConfigured}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sendingTestAlert ? 'Enviando prueba…' : 'Probar alerta Kairos'}
            </button>
          </div>
        </section>

        {/* 4. AI Provider (Server-managed secret + Cloud Failover + Quota) */}
        <section className="rounded-xl border border-slate-800/80 bg-[#1D1F25] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800/70 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-[var(--font-display)] text-sm font-semibold text-slate-100">
                Proveedor de IA y Failover (Analista SMC)
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Claves gestionadas exclusivamente en el servidor (GEMINI_API_KEY / AI_SECONDARY_API_KEY).
              </p>
            </div>
            <StatusBadge
              loading={testingAi}
              result={aiResult}
              fallbackLabel={serverStatus.geminiConfigured ? 'Configurada' : 'No configurada'}
            />
          </div>

          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#141519] px-3 py-2.5 text-xs">
              <div>
                <p className="font-medium text-slate-200">Switch maestro de IA</p>
                <p className="text-[10px] text-slate-400">
                  Alterná entre modo «Con IA» y «Solo técnica» sin perder configuraciones.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={aiMasterEnabled}
                onClick={() => onToggleAiMaster(!aiMasterEnabled)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  aiMasterEnabled
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                    : 'border-amber-500/50 bg-amber-500/15 text-amber-200'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                {aiMasterEnabled ? 'Con IA: ON' : 'Solo técnica'}
              </button>
            </div>

            <div className="divide-y divide-slate-800/60 text-xs">
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Modelo primario</span>
                <span className="font-mono text-slate-200">
                  {aiUsage?.primaryProvider ?? 'gemini-helium'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Failover secundario (cloud)</span>
                <span className="font-mono text-cyan-200">
                  {aiUsage?.secondaryProvider ?? 'gemini-3.5-flash-lite'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Consumo diario / restante</span>
                <span className="font-mono text-slate-200 tabular-nums">
                  {aiUsage
                    ? `${aiUsage.requestsToday}/${aiUsage.requestsLimitDaily} (${aiUsage.remainingPct.toFixed(0)}% libre)`
                    : '0 / —'}
                </span>
              </div>
              <div className="flex items-center justify-between py-2">
                <span className="text-slate-400">Exposición en navegador</span>
                <span className="text-emerald-400">Protegida (solo servidor)</span>
              </div>
            </div>

            {aiUsage && (
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-[#23262E] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      aiUsage.quotaState === 'exhausted'
                        ? 'bg-rose-500'
                        : aiUsage.quotaState === 'low'
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.min(100, Math.max(3, 100 - aiUsage.remainingPct))}%` }}
                  />
                </div>
                <p className="text-[10px] font-mono text-slate-500 tabular-nums">
                  Caché: {aiUsage.cacheHitsToday} · Failover secundario hoy: {aiUsage.secondaryRequestsToday}
                </p>
              </div>
            )}

            {aiResult && (
              <div
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  aiResult.status === 'ok'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                }`}
              >
                {aiResult.detail}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleTestAi()}
              disabled={testingAi}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#3B82F6] hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
            >
              <PlugZap className="w-3.5 h-3.5" />
              Probar conexión
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
