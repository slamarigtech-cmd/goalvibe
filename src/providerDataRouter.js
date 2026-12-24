'use strict';

const express = require('express');
const crypto = require('crypto');
const { capabilityCatalog, getData } = require('./providerDataService');
const { selectedProviders, primaryProviders, fetchSelected, hasUsableData } = require('./appSportsRouter');
const sharedCache = require('./sharedCache');

function createProviderDataRouter(providerConfig) {
  const router = express.Router();
  router.get('/capabilities', async (req, res) => {
    const config = await providerConfig.getConfig();
    const selected = primaryProviders(config);
    const configured = selectedProviders(config);
    res.json({
      mode:'primary-only',
      selectedProvider:config.primary, selectedProviders:selected,
      configuredBackups:configured.filter(id => id !== config.primary),
      providers:capabilityCatalog().map(item => ({ ...item, selected:selected.includes(item.id), enabled:configured.includes(item.id), role:config.providers?.[item.id]?.role || 'disabled' }))
    });
  });

  async function handle(req, res, id) {
    const sport = req.params.sport;
    const resource = req.params.resource;
    const config = await providerConfig.getConfig();
    const providers = primaryProviders(config);
    if (!providers.length) return res.status(503).json({ error:'NO_PROVIDER_SELECTED', response:[], providerMode:'single' });
    const params = { ...req.query, ...(id ? { id, slug:req.query.slug || id } : {}) };
    const hash = crypto.createHash('sha256').update(JSON.stringify({ providers, sport, resource, params })).digest('hex');
    const key = `goalvibe:provider-data:v3:${hash}`;
    const ttl = ({matches:20,match:20,events:12,statistics:20,lineups:60,tracker:8,standings:900,player:21600,team:21600,topscorers:900,bracket:900})[resource] || 60;
    try {
      const cached = await sharedCache.get(key);
      if (cached && hasUsableData(cached.response)) return res.json({ ...cached, cache:'hit' });
      const selected = await sharedCache.singleFlight(key, () => fetchSelected(config, sport, resource, params));
      const payload = {
        response:selected.result?.response ?? selected.result?.data ?? selected.result,
        provider:selected.provider, source:selected.provider, sport, resource,
        providerMode:'primary-only', selectedProviders:providers,
        attemptedProviders:selected.attempted, providerFailures:selected.failures,
        fallbackAttempted:selected.attempted.length > 1,
        fallbackUsed:selected.provider !== config.primary,
        providerMapping:{
          selectedProvider:config.primary,
          resolvedProvider:selected.provider,
          fallbackUsed:selected.provider !== config.primary,
          attemptedProviders:selected.attempted,
          providerFailures:selected.failures,
        },
        coverage:{supported:true},
        ...(selected.provider === 'sportscore' ? { attribution:{label:'Powered by SportScore',url:'https://sportscore.com/',rel:'dofollow'} } : {})
      };
      await sharedCache.set(key, payload, ttl, Math.max(ttl * 6, 300));
      return res.json({ ...payload, cache:'miss' });
    } catch (error) {
      const stale = await sharedCache.getStale(key);
      if (stale && hasUsableData(stale.response)) return res.json({ ...stale, cache:'stale', staleFallback:true });
      const status = error.code === 'NO_PROVIDER_SELECTED'
        ? 503
        : error.code === 'INVALID_ARGUMENT'
          ? 400
          : error.code === 'UNSUPPORTED_CAPABILITY'
            ? 422
            : 502;
      return res.status(status).json({
        error:error.code || 'PROVIDER_FAILURE',
        message:error.message,
        failures:error.failures || [],
        attemptedProviders:error.attempted || [],
        providerMode:'primary-only',
        selectedProviders:providers,
        fallbackAttempted:(error.attempted?.length || 0) > 1,
      });
    }
  }

  router.get('/:sport/:resource', (req, res) => handle(req, res, null));
  router.get('/:sport/:resource/:id', (req, res) => handle(req, res, req.params.id));
  return router;
}

module.exports = { createProviderDataRouter };
