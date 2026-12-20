'use strict';

const express = require('express');
const { capabilityCatalog, getData } = require('./providerDataService');
const { getSport, SPORT_CATALOG } = require('./modules/sports/catalog');
const sharedCache = require('./sharedCache');
const localRateBuckets = new Map();

function createAppSportsRouter(providerConfig) {
  const router = express.Router();

  // Mobile app is a public read-only consumer. Provider credentials remain on
  // the server; this route is intentionally separate from paid developer keys.
  router.use(async (req, res, next) => {
    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const bucket = Math.floor(Date.now() / 60000);
    let count = await sharedCache.increment(`goalvibe:app-sports:${ip}:${bucket}`, 90);
    // Keep the public read-only app feed available on deployments without Redis;
    // Redis-backed counters are used whenever shared storage is configured.
    if (count === null) {
      const key = `${ip}:${bucket}`;
      count = (localRateBuckets.get(key) || 0) + 1;
      localRateBuckets.set(key, count);
      if (localRateBuckets.size > 5000) {
        for (const [entry] of localRateBuckets) {
          if (!entry.endsWith(`:${bucket}`)) localRateBuckets.delete(entry);
        }
      }
    }
    if (count > 120) return res.status(429).json({
      error: 'APP_RATE_LIMITED',
      message: 'Too many requests. Please retry shortly.'
    });
    next();
  });

  router.get('/capabilities', async (req, res) => {
    const config = await providerConfig.getConfig();
    res.json({
      mode: 'single',
      selectedProvider: config.primary,
      sports: SPORT_CATALOG,
      providers: capabilityCatalog().map(item => ({
        id: item.id,
        selected: item.id === config.primary,
        sports: item.sports,
        resourcesBySport: item.resourcesBySport || null
      }))
    });
  });

  router.get('/:sport/:resource', async (req, res) => {
    const sport = getSport(req.params.sport);
    if (!sport) return res.status(404).json({
      error: 'UNKNOWN_SPORT',
      message: 'Sport ID or sport code is not supported.'
    });
    const { resource } = req.params;
    const config = await providerConfig.getConfig();
    const provider = config.primary;
    if (!provider || config.providers?.[provider]?.enabled !== true) {
      return res.status(503).json({
        error: 'NO_PROVIDER_SELECTED',
        message: 'No sports data provider is currently enabled.',
        response: [],
        providerMode: 'single'
      });
    }
    try {
      const data = await getData(provider, sport.code, resource, { ...req.query });
      return res.json({
        response: data?.response ?? data,
        provider,
        source: provider,
        sport: sport.code,
        sportId: sport.id,
        resource,
        providerMode: 'single',
        fallbackAttempted: false,
        ...(provider === 'sportscore' ? {
          attribution: { label: 'Powered by SportScore', url: 'https://sportscore.com/', rel: 'dofollow' }
        } : {})
      });
    } catch (error) {
      const status = error.code === 'PROVIDER_NOT_CONFIGURED' ? 503
        : error.code === 'UNSUPPORTED_CAPABILITY' ? 422
        : error.code === 'INVALID_ARGUMENT' ? 400 : 502;
      return res.status(status).json({
        error: error.code || 'PROVIDER_FAILURE',
        message: error.message,
        provider,
        sport: sport.code,
        sportId: sport.id,
        resource,
        providerMode: 'single',
        fallbackAttempted: false
      });
    }
  });


  return router;
}

module.exports = { createAppSportsRouter };
