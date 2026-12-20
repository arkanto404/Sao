import type {
  AiUsageSnapshot,
  Candle,
  CapitalRiskConfig,
  CapitalRiskSummary,
  ConnectionCheckResult,
  DerivConnectionState,
  DerivSymbol,
  DiscordCommandsStatus,
  DiscordConsultExchange,
  EntryConfirmationRecord,
  KairosAnalysis,
  MarketFeedResult,
  OrderBookGrouping,
  OrderBookMarket,
  OrderBookSnapshot,
  OrderBookTriggerSource,
  OrderFlowAuditRecord,
  OrderFlowFootprintBar,
  OrderFlowGammaContext,
  OrderFlowSignalSummary,
  OrderFlowSoftFilterConfig,
  OrderFlowTapeTrade,
  OrderFlowVwapContext,
  QuantAuditAiSynthesis,
  ServerStatus,
  Timeframe,
  WatcherAiReview,
  WatcherRadarEntry,
  WatcherTelemetrySnapshot,
} from '../types/market';
import { authFetch } from './auth';
import { generateSimulatedPair } from './simulatedData';

export interface DualMarketResponse {
  btc: MarketFeedResult;
  dxy: MarketFeedResult;
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await authFetch(url, { signal: controller.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let msg = text;
      try {
        const parsed = JSON.parse(text) as { error?: string };
        if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
          msg = parsed.error.trim();
        }
      } catch {
        // leave plain text or HTTP fallback
      }
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchMarketData(interval: Timeframe, limit = 220): Promise<DualMarketResponse> {
  const fallback = generateSimulatedPair(interval, limit);

  const [btcResult, dxyResult] = await Promise.allSettled([
    fetchJsonWithTimeout<MarketFeedResult>(
      `/api/market/btc?symbol=BTCUSDT&interval=${encodeURIComponent(interval)}&limit=${limit}`,
      9000,
    ),
    fetchJsonWithTimeout<MarketFeedResult>(
      `/api/market/dxy?interval=${encodeURIComponent(interval)}&limit=${limit}`,
      9000,
    ),
  ]);

  let btc: MarketFeedResult;
  if (
    btcResult.status === 'fulfilled' &&
    Array.isArray(btcResult.value.candles) &&
    btcResult.value.candles.length >= 20
  ) {
    btc = btcResult.value;
  } else {
    btc = {
      symbol: 'BTCUSDT',
      interval,
      source: 'simulated',
      candles: fallback.btc,
      fetchedAt: new Date().toISOString(),
      notice: 'Servidor/Binance no disponible — mostrando velas simuladas realistas.',
    };
  }

  let dxy: MarketFeedResult;
  if (
    dxyResult.status === 'fulfilled' &&
    Array.isArray(dxyResult.value.candles) &&
    dxyResult.value.candles.length >= 10
  ) {
    dxy = dxyResult.value;
  } else {
    // Scale simulated DXY to match live or fallback BTC timestamps for correlation display
    const btcBase = btc.candles;
    const simDxy = fallback.dxy.slice(-btcBase.length).map((c, idx) => ({
      ...c,
      time: btcBase[idx]?.time ?? c.time,
    }));
    dxy = {
      symbol: 'DX-Y.NYB',
      interval,
      source: 'simulated',
      candles: simDxy,
      fetchedAt: new Date().toISOString(),
      notice: 'Feed DXY no disponible — usando serie DX-Y.NYB simulada correlacionada.',
    };
  }

  return { btc, dxy };
}

export async function fetchServerStatus(): Promise<ServerStatus> {
  try {
    return await fetchJsonWithTimeout<ServerStatus>('/api/status', 4000);
  } catch {
    return { geminiConfigured: false, discordEnvConfigured: false };
  }
}

export interface MtfMarketResponse {
  symbol: DerivSymbol;
  execInterval: '1m' | '3m';
  m5: MarketFeedResult;
  exec: MarketFeedResult;
  derivErrorDetail?: string | null;
  usingBinanceBackup?: boolean;
}

const DEFAULT_BASE_PRICES: Record<DerivSymbol, number> = {
  cryBTCUSD: 94200,
  cryETHUSD: 3350,
  R_100: 2150,
  R_75: 184500,
  R_50: 412.5,
  '1HZ100V': 1420,
};

async function fetchSingleDerivOrFallback(
  symbol: DerivSymbol,
  interval: '1m' | '3m' | '5m',
  limit: number,
  preferBinanceBackup = false,
): Promise<{ feed: MarketFeedResult; derivError: string | null; usedBinanceBackup: boolean }> {
  let derivError: string | null = null;
  const supportsBinance = symbol === 'cryBTCUSD' || symbol === 'cryETHUSD';

  if (!preferBinanceBackup || !supportsBinance) {
    try {
      const derivData = await fetchJsonWithTimeout<MarketFeedResult>(
        `/api/market/deriv?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=${limit}`,
        8000,
      );
      if (Array.isArray(derivData.candles) && derivData.candles.length >= 20) {
        return { feed: derivData, derivError: null, usedBinanceBackup: false };
      }
      derivError = 'Deriv devolvió menos de 20 velas válidas.';
    } catch (err) {
      derivError = err instanceof Error ? err.message : 'Deriv WebSocket no respondió.';
    }
  }

  if (supportsBinance) {
    const binanceSym = symbol === 'cryBTCUSD' ? 'BTCUSDT' : 'ETHUSDT';
    try {
      const backup = await fetchJsonWithTimeout<MarketFeedResult>(
        `/api/market/btc?symbol=${binanceSym}&interval=${interval}&limit=${limit}`,
        8000,
      );
      if (Array.isArray(backup.candles) && backup.candles.length >= 20) {
        return {
          feed: {
            ...backup,
            volumeIsProxy: false,
            notice:
              preferBinanceBackup
                ? `Respaldo Binance activo manualmente (${binanceSym} volumen real).`
                : backup.notice ||
                  'Deriv WS degradado — operando con Binance vía servidor como respaldo confiable.',
          },
          derivError,
          usedBinanceBackup: true,
        };
      }
    } catch {
      // Fall through to simulated
    }
  }

  const basePrice = DEFAULT_BASE_PRICES[symbol] ?? 1000;
  const sim = generateSimulatedPair(interval, limit, basePrice);
  return {
    feed: {
      symbol,
      interval,
      source: 'simulated',
      volumeIsProxy: true,
      candles: sim.btc,
      fetchedAt: new Date().toISOString(),
      notice: `Feed ${symbol} (${interval.toUpperCase()}) no disponible — usando serie simulada realista.`,
    },
    derivError,
    usedBinanceBackup: false,
  };
}

export async function fetchMtfData(
  symbol: DerivSymbol = 'cryBTCUSD',
  execInterval: '1m' | '3m' = '1m',
  limit = 260,
  preferBinanceBackup = false,
): Promise<MtfMarketResponse> {
  const [m5Res, execRes] = await Promise.all([
    fetchSingleDerivOrFallback(symbol, '5m', limit, preferBinanceBackup),
    fetchSingleDerivOrFallback(symbol, execInterval, limit, preferBinanceBackup),
  ]);
  return {
    symbol,
    execInterval,
    m5: m5Res.feed,
    exec: execRes.feed,
    derivErrorDetail: execRes.derivError ?? m5Res.derivError,
    usingBinanceBackup: execRes.usedBinanceBackup || m5Res.usedBinanceBackup,
  };
}

export async function requestAiAnalysis(
  context: Record<string, unknown>,
  note?: string,
  mode: 'standard' | 'mtf' = 'standard',
): Promise<{
  report: string;
  model: string;
  generatedAt: string;
  degraded?: boolean;
  fallback?: boolean;
  cached?: boolean;
  aiError?: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 34000);
  try {
    const res = await authFetch('/api/analysis', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, note, mode }),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      report?: string;
      model?: string;
      generatedAt?: string;
      degraded?: boolean;
      fallback?: boolean;
      cached?: boolean;
      aiError?: string;
      error?: string;
    };

    if (!res.ok || !data.report) {
      throw new Error(data.error || `Error del servidor (HTTP ${res.status})`);
    }

    return {
      report: data.report,
      model: data.model || 'gemini-helium',
      generatedAt: data.generatedAt || new Date().toISOString(),
      degraded: Boolean(data.degraded),
      fallback: Boolean(data.fallback),
      cached: Boolean(data.cached),
      aiError: typeof data.aiError === 'string' ? data.aiError : undefined,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado al consultar Gemini. Reintentá en unos segundos.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function requestWatcherAiReview(
  payload: Record<string, unknown>,
  meta: {
    pair: string;
    execTf: '1m' | '3m';
    direction: 'long' | 'short' | 'none';
    closedCandleTime: number;
  },
  timeoutMs = 9500,
): Promise<WatcherAiReview> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const compactBody = (() => {
    try {
      const raw = JSON.stringify({ payload });
      if (raw.length <= 3500) return raw;
      const trimmed: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(payload)) {
        if (k === 'candles' || k === 'rawCandles' || k === 'execCandles' || k === 'm5Candles') continue;
        trimmed[k] = typeof v === 'string' ? v.slice(0, 240) : v;
      }
      return JSON.stringify({ payload: trimmed });
    } catch {
      return JSON.stringify({ payload: { par: meta.pair, temporalidad: meta.execTf } });
    }
  })();
  try {
    const res = await authFetch('/api/watcher/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: compactBody,
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => ({}))) as {
      verdict?: 'Confirmar' | 'Observar' | 'Descartar';
      summaryLines?: string[];
      summaryText?: string;
      reason?: string;
      model?: string;
      generatedAt?: string;
      degraded?: boolean;
      fallback?: boolean;
      cached?: boolean;
      aiError?: string;
      providerUsed?: 'gemini-primary' | 'cloud-secondary' | 'technical-only';
      failoverUsed?: boolean;
      aiUsage?: AiUsageSnapshot;
      error?: string;
    };

    if (!res.ok || !data.verdict) {
      throw new Error(data.error || `Error del analizador IA del vigía (HTTP ${res.status})`);
    }

    const lines = Array.isArray(data.summaryLines)
      ? data.summaryLines.filter((l) => typeof l === 'string' && l.trim()).slice(0, 5)
      : [];
    const summaryText =
      typeof data.summaryText === 'string' && data.summaryText.trim()
        ? data.summaryText.trim()
        : lines.join('\n');

    return {
      verdict: data.verdict,
      summaryLines: lines,
      summaryText,
      reason: typeof data.reason === 'string' ? data.reason : '',
      model: data.model || 'gemini-helium',
      generatedAt: data.generatedAt || new Date().toISOString(),
      pair: meta.pair,
      execTf: meta.execTf,
      direction: meta.direction,
      closedCandleTime: meta.closedCandleTime,
      degraded: Boolean(data.degraded),
      fallback: Boolean(data.fallback),
      cached: Boolean(data.cached),
      aiError: typeof data.aiError === 'string' ? data.aiError : undefined,
      providerUsed: data.providerUsed,
      failoverUsed: Boolean(data.failoverUsed),
      aiUsage: data.aiUsage,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado en el analizador IA del vigía.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendDiscordWebhook(payload: {
  title: string;
  report?: string;
  summary?: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
  chartPng?: string;
  auto?: boolean;
  isSimulated?: boolean;
  isBacktest?: boolean;
  sourceLabel?: string;
  footerText?: string;
}): Promise<{ ok: boolean; sentAt: string; imageAttached: boolean; attachmentError?: string }> {
  const res = await authFetch('/api/discord', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sentAt?: string;
    imageAttached?: boolean;
    attachmentError?: string;
    error?: string;
  };

  if (!res.ok || !data.ok) {
    throw new Error(data.error || `No se pudo enviar a Discord (HTTP ${res.status})`);
  }

  return {
    ok: true,
    sentAt: data.sentAt || new Date().toISOString(),
    imageAttached: Boolean(data.imageAttached),
    attachmentError: data.attachmentError,
  };
}

export async function testApiConnection(payload: {
  service: 'deriv' | 'market_backup' | 'ai';
  symbol?: DerivSymbol;
  interval?: '1m' | '3m' | '5m';
}): Promise<ConnectionCheckResult> {
  const res = await authFetch('/api/connections/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => null)) as
    | (ConnectionCheckResult & { error?: string })
    | null;
  if (!data || !data.status) {
    return {
      service: payload.service,
      status: 'error',
      detail: data?.error || `Respuesta inválida del servidor (HTTP ${res.status}).`,
      checkedAt: new Date().toISOString(),
    };
  }
  return data;
}

export async function fetchBtcOrderBook(params: {
  market: OrderBookMarket;
  group: OrderBookGrouping;
  cacheMs: number;
  triggerSource?: OrderBookTriggerSource;
  triggerReason?: string;
  signal?: AbortSignal;
}): Promise<OrderBookSnapshot> {
  const qs = new URLSearchParams({
    market: params.market,
    group: String(params.group),
    cacheMs: String(params.cacheMs),
    source: params.triggerSource ?? 'manual',
  });
  if (params.triggerReason?.trim()) {
    qs.set('reason', params.triggerReason.trim().slice(0, 120));
  }
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (params.signal) {
    if (params.signal.aborted) controller.abort();
    else params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await authFetch(`/api/orderbook/btc?${qs.toString()}`, {
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => null)) as
      | (OrderBookSnapshot & { error?: string })
      | { error?: string }
      | null;
    if (!res.ok || !data || !('bids' in data)) {
      const msg =
        data && 'error' in data && typeof data.error === 'string'
          ? data.error
          : `Libro BTC sin conexión (HTTP ${res.status}).`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function requestOrderFlowSummary(params: {
  symbol: string;
  execTf: '1m' | '3m' | '5m' | '15m' | '1h' | '4h' | '1d';
  execCandles: Candle[];
  m5Candles?: Candle[];
  kairos?: Pick<
    KairosAnalysis,
    'scenario' | 'asiaPattern' | 'inducements' | 'dominantInducementTier' | 'htfBlocked' | 'pullbackTimingOk' | 'trigger' | 'levels'
  > | null;
  market: OrderBookMarket;
  isSimulated: boolean;
  depth?: number;
  softFilterConfig?: Partial<OrderFlowSoftFilterConfig> | null;
  footprintBars?: OrderFlowFootprintBar[];
  tapeTrades?: OrderFlowTapeTrade[];
  vwapContext?: OrderFlowVwapContext | null;
  gammaContext?: OrderFlowGammaContext | null;
}): Promise<OrderFlowSignalSummary | null> {
  try {
    const res = await authFetch('/api/orderflow/summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: params.symbol,
        execTf: params.execTf,
        execCandles: params.execCandles.slice(-220),
        m5Candles: params.m5Candles?.slice(-220),
        kairos: params.kairos ?? null,
        market: params.market,
        isSimulated: params.isSimulated,
        depth: params.depth ?? 30,
        softFilterConfig: params.softFilterConfig ?? undefined,
        footprintBars: params.footprintBars,
        tapeTrades: params.tapeTrades,
        vwapContext: params.vwapContext ?? undefined,
        gammaContext: params.gammaContext ?? undefined,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { summary?: OrderFlowSignalSummary } | null;
    return data?.summary ?? null;
  } catch {
    return null;
  }
}

export async function saveOrderFlowSoftFilterConfig(
  config: OrderFlowSoftFilterConfig,
): Promise<OrderFlowSoftFilterConfig | null> {
  try {
    const res = await authFetch('/api/orderflow/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { config?: OrderFlowSoftFilterConfig } | null;
    return data?.config ?? null;
  } catch {
    return null;
  }
}

export async function fetchOrderFlowAuditLog(): Promise<{
  latest: OrderFlowAuditRecord | null;
  history: OrderFlowAuditRecord[];
  total: number;
  fallbackCount: number;
  skipCount: number;
}> {
  try {
    const res = await authFetch('/api/orderflow/audit');
    if (!res.ok) {
      return { latest: null, history: [], total: 0, fallbackCount: 0, skipCount: 0 };
    }
    const data = (await res.json().catch(() => null)) as {
      latest?: OrderFlowAuditRecord | null;
      history?: OrderFlowAuditRecord[];
      total?: number;
      fallbackCount?: number;
      skipCount?: number;
    } | null;
    return {
      latest: data?.latest ?? null,
      history: Array.isArray(data?.history) ? data.history : [],
      total: data?.total ?? 0,
      fallbackCount: data?.fallbackCount ?? 0,
      skipCount: data?.skipCount ?? 0,
    };
  } catch {
    return { latest: null, history: [], total: 0, fallbackCount: 0, skipCount: 0 };
  }
}

export async function postWatcherTelemetry(entry: WatcherRadarEntry): Promise<void> {
  try {
    await authFetch('/api/watcher/telemetry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entry }),
    });
  } catch {
    // Non-blocking telemetry: never interfere with watcher alerts
  }
}

export async function fetchWatcherTelemetry(): Promise<WatcherTelemetrySnapshot> {
  try {
    const res = await authFetch('/api/watcher/telemetry');
    if (!res.ok) return { latest: null, history: [] };
    const data = (await res.json()) as Partial<WatcherTelemetrySnapshot>;
    return {
      latest: data.latest ?? null,
      history: Array.isArray(data.history) ? data.history : [],
    };
  } catch {
    return { latest: null, history: [] };
  }
}

export async function fetchDiscordCommandsStatus(): Promise<DiscordCommandsStatus | null> {
  try {
    const res = await authFetch('/api/discord/commands-status');
    if (!res.ok) return null;
    return (await res.json()) as DiscordCommandsStatus;
  } catch {
    return null;
  }
}

export async function requestDiscordConsult(
  question: string,
  context?: Record<string, unknown>,
): Promise<{ exchange: DiscordConsultExchange; contextSummary: Record<string, unknown> }> {
  const res = await authFetch('/api/discord/consultar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, ...(context ? { context } : {}) }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    exchange?: DiscordConsultExchange;
    contextSummary?: Record<string, unknown>;
    error?: string;
  };
  if (!res.ok || !data.exchange) {
    throw new Error(data.error || `No se pudo ejecutar /consultar (HTTP ${res.status})`);
  }
  return {
    exchange: data.exchange,
    contextSummary: data.contextSummary ?? {},
  };
}

export async function syncRadarContextToServer(payload: {
  orderFlowSummary: OrderFlowSignalSummary | null;
  latestConfirmation: EntryConfirmationRecord | null;
  activeZones: EntryConfirmationRecord[];
  recentConfirmations: EntryConfirmationRecord[];
  lastClosedPrice?: number | null;
  isBacktest?: boolean;
}): Promise<void> {
  try {
    await authFetch('/api/discord/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking sync for Discord slash commands
  }
}

export async function fetchCapitalRiskSummary(params: {
  trades: EntryConfirmationRecord[];
  currentPrice: number | null;
  config: CapitalRiskConfig;
}): Promise<CapitalRiskSummary | null> {
  try {
    const cleanTrades = params.trades.slice(0, 80).map((t) => {
      const { preTradeSnapshot: _omit, ...rest } = t;
      void _omit;
      return rest;
    });
    const res = await authFetch('/api/radar/capital-risk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trades: cleanTrades,
        currentPrice: params.currentPrice,
        config: params.config,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { summary?: CapitalRiskSummary } | null;
    return data?.summary ?? null;
  } catch {
    return null;
  }
}

export async function fetchAiUsage(): Promise<AiUsageSnapshot | null> {
  try {
    const res = await authFetch('/api/ai/usage');
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { usage?: AiUsageSnapshot } | null;
    return data?.usage ?? null;
  } catch {
    return null;
  }
}

export async function updateAndTestDerivCredentials(params: {
  appId?: string;
  token?: string;
  clearRuntimeToken?: boolean;
  resetToEnv?: boolean;
  symbol: DerivSymbol;
  interval: '1m' | '3m';
}): Promise<{ ok: boolean; derivConnection: DerivConnectionState }> {
  const res = await authFetch('/api/connections/deriv', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    derivConnection?: DerivConnectionState;
    error?: string;
  };
  if (!res.ok || !data.derivConnection) {
    throw new Error(data.error || `No se pudo actualizar Deriv (HTTP ${res.status})`);
  }
  return {
    ok: Boolean(data.ok),
    derivConnection: data.derivConnection,
  };
}

export async function requestAuditAiSynthesis(
  summary: Record<string, unknown>,
): Promise<QuantAuditAiSynthesis> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 19000);
  try {
    const res = await authFetch('/api/audit/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Partial<QuantAuditAiSynthesis> & { error?: string };
    if (!res.ok || !data.executiveSummary) {
      throw new Error(data.error || `No se pudo generar la síntesis IA (HTTP ${res.status})`);
    }
    return {
      executiveSummary: data.executiveSummary,
      contextInsights: Array.isArray(data.contextInsights) ? data.contextInsights : [],
      overfittingCaution: data.overfittingCaution ?? '',
      promotionVerdict: data.promotionVerdict ?? '',
      model: data.model ?? 'gemini-helium',
      providerUsed: data.providerUsed,
      failoverUsed: Boolean(data.failoverUsed),
      fallback: Boolean(data.fallback),
      cached: Boolean(data.cached),
      aiError: data.aiError,
      generatedAt: data.generatedAt ?? new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Tiempo de espera agotado al consultar la síntesis IA de auditoría.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}


