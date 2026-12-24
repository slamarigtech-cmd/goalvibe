'use strict';

const express = require('express');
const crypto = require('crypto');
const { capabilityCatalog, getData } = require('./providerDataService');
const { getSport, SPORT_CATALOG } = require('./modules/sports/catalog');
const sharedCache = require('./sharedCache');
const localRateBuckets = new Map();

const CACHE_TTL = { matches:20, match:20, events:12, statistics:20, lineups:60, tracker:8, standings:900, teams:21600, players:21600, player:21600, team:21600, leagues:3600, topscorers:900, bracket:900, leaders:900, 'team-leaders':900 };

function extractMatchRows(data, depth = 0) {
  if (Array.isArray(data)) return data.filter(item => item && typeof item === 'object');
  if (!data || typeof data !== 'object' || depth > 4) return [];
  for (const key of ['response', 'matches', 'events', 'fixtures', 'results', 'data']) {
    if (Array.isArray(data[key])) return data[key].filter(item => item && typeof item === 'object');
  }
  for (const key of ['response', 'data', 'result']) {
    if (data[key] && typeof data[key] === 'object') {
      const rows = extractMatchRows(data[key], depth + 1);
      if (rows.length) return rows;
    }
  }
  return [];
}

function hasUsableData(data) {
  if (data == null) return false;
  if (Array.isArray(data)) return data.length > 0;
  if (typeof data !== 'object') return Boolean(data);
  const knownCollections = ['response', 'matches', 'events', 'fixtures', 'results', 'data'];
  for (const key of knownCollections) {
    if (Array.isArray(data[key])) return data[key].length > 0;
    if (data[key] && typeof data[key] === 'object' && hasUsableData(data[key])) return true;
  }
  return Object.keys(data).length > 0;
}

function selectedProviders(config) {
  return [config.primary, ...(config.backups || [])]
    .filter((id, index, all) => id && all.indexOf(id) === index && config.providers?.[id]?.enabled === true)
;
}

function primaryProviders(config) {
  const primary = config.primary;
  return primary && config.providers?.[primary]?.enabled === true ? [primary] : [];
}

async function fetchSelected(config, sport, resource, params, dataFetcher = getData) {
  const primary = config.primary;
  const providers = primaryProviders(config);
  if (!providers.length) throw Object.assign(new Error('No sports data provider is currently enabled.'), { code:'NO_PROVIDER_SELECTED' });
  const failures = [];
  const attempted = [];
  let emptySuccess = null;
  for (const provider of providers) {
    try {
      const result = await dataFetcher(provider, sport, resource, params);
      attempted.push(provider);
      if (resource === 'matches') {
        const rows = extractMatchRows(result);
        if (rows.length) {
          return { result: { response: rows }, provider, attempted, failures };
        }
        failures.push({ provider, error:'EMPTY_OR_UNRECOGNIZED_MATCH_RESPONSE' });
        continue;
      }
      if (!hasUsableData(result)) {
        if (!emptySuccess && result && typeof result === 'object' && Array.isArray(result.response)) {
          emptySuccess = { result, provider };
        }
        failures.push({ provider, error:'EMPTY_PROVIDER_RESPONSE' });
        continue;
      }
      return { result, provider, attempted, failures };
    } catch (error) {
      attempted.push(provider);
      failures.push({ provider, error:error.code || error.message || 'PROVIDER_FAILURE' });
    }
  }
  if (emptySuccess) {
    return { result: emptySuccess.result, provider: emptySuccess.provider, attempted, failures };
  }
  const error = Object.assign(
    new Error(`The selected primary provider "${primary}" returned no usable data for this request. No backup provider was queried.`),
    { code:'PRIMARY_PROVIDER_FAILED', failures, providers, attempted }
  );
  throw error;
}

function createAppSportsRouter(providerConfig) {
  const router = express.Router();

  // Human-readable API index: opening the base URL in a browser should
  // explain the available routes instead of returning the global 404.
  router.get('/', async (req, res) => {
    const config = await providerConfig.getConfig();
    const providers = primaryProviders(config);
    res.set('Cache-Control', 'no-store');
    res.json({
      name: 'GoalVibe App Sports Data API',
      version: '1.0',
      status: 'available',
      baseUrl: '/app/sports/data',
      description: 'Read-only sports data gateway for GoalVibe web and mobile apps.',
      endpoints: {
        capabilities: 'GET /app/sports/data/capabilities',
        resource: 'GET /app/sports/data/:sport/:resource',
        resourceById: 'GET /app/sports/data/:sport/:resource/:id',
      },
      examples: {
        liveFootball: '/app/sports/data/1/matches',
        standings: '/app/sports/data/1/standings?id=LEAGUE_ID&season=2026',
        match: '/app/sports/data/1/match?id=FIXTURE_ID',
      },
      sports: SPORT_CATALOG,
      providerMode: 'primary-only',
      selectedProviders: providers,
      configuredBackups: selectedProviders(config).filter(id => id !== config.primary),
      capabilitiesUrl: '/app/sports/data/capabilities',
      documentationUrl: '/developer'
    });
  });

  router.use(async (req, res, next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const bucket = Math.floor(Date.now() / 60000);
    let count = await sharedCache.increment(`goalvibe:app-sports:${ip}:${bucket}`, 90);
    if (count === null) {
      const key = `${ip}:${bucket}`;
      count = (localRateBuckets.get(key) || 0) + 1;
      localRateBuckets.set(key, count);
      if (localRateBuckets.size > 5000) {
        for (const [entry] of localRateBuckets) if (!entry.endsWith(`:${bucket}`)) localRateBuckets.delete(entry);
      }
    }
    if (count > 120) return res.status(429).json({ error:'APP_RATE_LIMITED', message:'Too many requests. Please retry shortly.' });
    next();
  });

  router.get('/capabilities', async (req, res) => {
    const config = await providerConfig.getConfig();
    const selected = primaryProviders(config);
    const configured = selectedProviders(config);
    res.json({
      mode: 'primary-only',
      selectedProvider: config.primary,
      selectedProviders: selected,
      configuredBackups: configured.filter(id => id !== config.primary),
      sports: SPORT_CATALOG,
      providers: capabilityCatalog().map(item => ({
        id:item.id, selected:selected.includes(item.id), enabled:configured.includes(item.id),
        role:config.providers?.[item.id]?.role || 'disabled',
        configured:item.configured, sports:item.sports, resources:item.resources,
        resourcesBySport:item.resourcesBySport || null
      }))
    });
  });

  // Accept REST-style /:sport/:resource/:id as well as query-string IDs.
  // Rewrite to the shared handler so primary-provider routing and cache policy stay identical.
  router.get('/:sport/:resource/:id', (req, res, next) => {
    const query = new URLSearchParams({ ...req.query, id:req.params.id, slug:req.query.slug || req.params.id });
    req.url = `/${req.params.sport}/${req.params.resource}?${query.toString()}`;
    next();
  });

  router.get('/:sport/:resource', async (req, res) => {
    const sport = getSport(req.params.sport);
    if (!sport) return res.status(404).json({ error:'UNKNOWN_SPORT', message:'Sport ID or sport code is not supported.' });
    const { resource } = req.params;
    const config = await providerConfig.getConfig();
    const providers = primaryProviders(config);
    if (!providers.length) return res.status(503).json({ error:'NO_PROVIDER_SELECTED', message:'No sports data provider is currently enabled.', response:[], providerMode:'primary-only' });
    const params = { ...req.query };
    const cacheHash = crypto.createHash('sha256').update(JSON.stringify({ providers, sport:sport.code, resource, params })).digest('hex');
    const cacheKey = `goalvibe:app-data:v3:${cacheHash}`;
    const ttl = CACHE_TTL[resource] || 60;
    try {
      const cached = await sharedCache.get(cacheKey);
      if (cached && hasUsableData(cached.response)) return res.json({ ...cached, cache:'hit', cacheAgeSeconds:0 });
      const { result, provider, attempted, failures } = await sharedCache.singleFlight(cacheKey, () => fetchSelected(config, sport.code, resource, params));
      const payload = {
        response:result?.response ?? result?.data ?? result,
        provider, source:provider, sport:sport.code, sportId:sport.id, resource,
        providerMode:'primary-only',
        selectedProviders:providers, attemptedProviders:attempted, providerFailures:failures,
        fallbackAttempted:false,
        fallbackUsed:false,
        providerMapping:{
          selectedProvider:config.primary,
          resolvedProvider:provider,
          fallbackUsed:false,
          attemptedProviders:attempted,
          providerFailures:failures,
        },
        ...(provider === 'sportscore' ? { attribution:{ label:'Powered by SportScore', url:'https://sportscore.com/', rel:'dofollow' } } : {})
      };
      await sharedCache.set(cacheKey, payload, ttl, Math.max(ttl * 6, 300));
      return res.json({ ...payload, cache:'miss' });
    } catch (error) {
      const stale = await sharedCache.getStale(cacheKey);
      if (stale && hasUsableData(stale.response)) return res.json({ ...stale, cache:'stale', staleFallback:true, error:error.code || 'PROVIDER_FAILURE' });
      const status = error.code === 'NO_PROVIDER_SELECTED'
        ? 503
        : error.code === 'INVALID_ARGUMENT'
          ? 400
          : error.code === 'UNSUPPORTED_CAPABILITY'
            ? 422
            : 502;
      return res.status(status).json({
        error:error.code || 'PROVIDER_FAILURE', message:error.message, failures:error.failures || [],
        attemptedProviders:error.attempted || [],
        providerMode:'primary-only', selectedProviders:providers,
        sport:sport.code, sportId:sport.id, resource,
        fallbackAttempted:false
      });
    }
  });

  return router;
}

module.exports = { createAppSportsRouter, selectedProviders, primaryProviders, fetchSelected, hasUsableData, extractMatchRows };
