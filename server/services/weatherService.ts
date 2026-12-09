import type { WeatherTelemetry } from '../types.js';

let cachedWeatherEntry: { key: string; expiresAt: number; data: WeatherTelemetry } | null = null;
const WEATHER_CACHE_TTL_MS = 30_000;

/**
 * Queries real Open-Meteo Weather & GloFAS Flood Discharge feeds for the South Basin corridor
 * with a 30s response cache to prevent redundant upstream calls under rapid UI refreshes.
 */
export async function fetchLiveBasinWeather(
  fallback: WeatherTelemetry,
  lat = 13.03,
  lng = 80.23,
  bypassCache = false
): Promise<WeatherTelemetry> {
  const cacheKey = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (!bypassCache && cachedWeatherEntry && cachedWeatherEntry.key === cacheKey && Date.now() < cachedWeatherEntry.expiresAt) {
    return cachedWeatherEntry.data;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3200);

  try {
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=precipitation,wind_speed_10m`;
    const floodUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${lat}&longitude=${lng}&daily=river_discharge&forecast_days=1`;

    const [weatherRes, floodRes] = await Promise.all([
      fetch(weatherUrl, { signal: controller.signal }),
      fetch(floodUrl, { signal: controller.signal }),
    ]);

    if (!weatherRes.ok) return fallback;
    const weatherJson = (await weatherRes.json()) as {
      current?: { precipitation?: number; wind_speed_10m?: number };
    };

    let discharge = fallback.riverDischargeM3s;
    if (floodRes.ok) {
      const floodJson = (await floodRes.json()) as {
        daily?: { river_discharge?: (number | null)[] };
      };
      const val = floodJson.daily?.river_discharge?.[0];
      if (typeof val === 'number' && Number.isFinite(val)) {
        discharge = Number(val.toFixed(1));
      }
    }

    const precip = Number((weatherJson.current?.precipitation ?? fallback.precipitationMmHr).toFixed(1));
    const wind = Number((weatherJson.current?.wind_speed_10m ?? fallback.windKmh).toFixed(1));

    let floodRiskLevel: WeatherTelemetry['floodRiskLevel'] = 'advisory';
    if (precip >= 30 || discharge >= 500) floodRiskLevel = 'severe';
    else if (precip >= 10 || discharge >= 200) floodRiskLevel = 'warning';
    else if (precip < 2 && discharge < 80) floodRiskLevel = 'normal';

    const result: WeatherTelemetry = {
      source: 'open_meteo_live',
      updatedAt: new Date().toISOString(),
      locationLabel: `South Basin Live Gauge (${lat.toFixed(2)}°N, ${lng.toFixed(2)}°E)`,
      precipitationMmHr: precip,
      windKmh: wind,
      riverDischargeM3s: discharge,
      floodRiskLevel,
      capAlertHeadline:
        floodRiskLevel === 'severe' || floodRiskLevel === 'warning'
          ? `CAP v1.2 Live Telemetry: ${precip} mm/h rain · ${discharge} m³/s basin discharge`
          : `CAP v1.2 Clear Telemetry: ${precip} mm/h rain · ${discharge} m³/s normal flow`,
    };

    cachedWeatherEntry = {
      key: cacheKey,
      expiresAt: Date.now() + WEATHER_CACHE_TTL_MS,
      data: result,
    };

    return result;
  } catch {
    return {
      ...fallback,
      source: 'cached_fallback',
      updatedAt: new Date().toISOString(),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function clearWeatherCacheForTest(): void {
  cachedWeatherEntry = null;
}
