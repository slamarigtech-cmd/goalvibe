'use strict';

const sharedCache = require('./sharedCache');
const CONFIG_KEY = 'goalvibe:providers:config:v4';
const LEGACY_CONFIG_KEY = 'goalvibe:providers:config:v3';
const PROVIDERS = ['sportscore', 'sportapi', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'football-data', 'thesportsdb', 'youtube', 'worldcup26'];
const DATA_PROVIDERS = PROVIDERS.filter((id) => !['youtube', 'worldcup26'].includes(id));
const MAX_SELECTED_PROVIDERS = 3;

function defaultConfig() {
  return {
    mode: 'single',
    primary: 'sportscore',
    backups: [],
    providers: Object.fromEntries(PROVIDERS.map((id) => [id, {
      enabled: id === 'sportscore',
      role: id === 'sportscore' ? 'primary' : 'disabled',
    }])),
    updatedAt: null,
  };
}

function normalizeConfig(raw) {
  const defaults = defaultConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const primary = DATA_PROVIDERS.includes(raw.primary) ? raw.primary : null;
  const requested = primary
    ? [primary, ...(Array.isArray(raw.backups) ? raw.backups : [])]
    : DATA_PROVIDERS.filter((id) => raw.providers?.[id]?.enabled === true);
  const selected = [...new Set(requested.filter((id) => DATA_PROVIDERS.includes(id)))].slice(0, MAX_SELECTED_PROVIDERS);
  const providers = Object.fromEntries(PROVIDERS.map((id) => {
    const index = selected.indexOf(id);
    return [id, {
      enabled: index >= 0,
      role: index === 0 ? 'primary' : index > 0 ? 'backup' : 'disabled',
    }];
  }));
  return {
    mode: selected.length > 1 ? 'multi' : 'single',
    primary: selected[0] || null,
    backups: selected.slice(1),
    providers,
    updatedAt: raw.updatedAt || null,
  };
}

function createProviderConfigStore({ load, save, appendAudit, persistent = () => sharedCache.isSharedConfigured() } = {}) {
  const loadConfig = load || (async () => (await sharedCache.get(CONFIG_KEY)) || (await sharedCache.get(LEGACY_CONFIG_KEY)));
  const saveConfig = save || ((config) => sharedCache.set(CONFIG_KEY, config, 86400 * 365, 86400 * 365));
  let memoryConfig = null;

  async function getConfig() {
    if (!memoryConfig) memoryConfig = normalizeConfig(await loadConfig());
    return memoryConfig;
  }

  async function saveAndReturn(config) {
    if (!persistent()) throw Object.assign(new Error('Redis-backed persistent storage is required before changing provider configuration.'), { code:'PERSISTENT_STORAGE_REQUIRED' });
    const before = memoryConfig ? JSON.parse(JSON.stringify(memoryConfig)) : null;
    const next = normalizeConfig(config);
    next.updatedAt = new Date().toISOString();
    const saved = await saveConfig(next);
    if (saved === false) throw Object.assign(new Error('Provider configuration could not be persisted.'), { code:'PERSISTENT_STORAGE_FAILED' });
    const audit = appendAudit || (async entry => {
      const current = await sharedCache.get('goalvibe:admin:audit:v1');
      return sharedCache.set('goalvibe:admin:audit:v1', [entry, ...(Array.isArray(current) ? current : [])].slice(0, 2000), 31536000, 31536000);
    });
    const audited = await audit({ action:'providers.configuration_updated', targetType:'provider_config', targetId:next.primary || 'none', actor:'admin', before, after:next, createdAt:next.updatedAt });
    if (audited === false) throw Object.assign(new Error('Provider configuration audit record could not be persisted.'), { code:'AUDIT_WRITE_FAILED' });
    memoryConfig = next;
    return memoryConfig;
  }

  async function setProvider(providerId, patch = {}) {
    if (!DATA_PROVIDERS.includes(providerId)) throw Object.assign(new Error('Unknown or non-feed provider.'), { code:'UNKNOWN_PROVIDER' });
    const current = await getConfig();
    let selected = [current.primary, ...current.backups].filter(Boolean);
    const enable = patch.enabled === undefined ? true : patch.enabled === true;
    if (enable) {
      if (!selected.includes(providerId)) {
        if (selected.length >= MAX_SELECTED_PROVIDERS) throw Object.assign(new Error('Select no more than three providers (one primary and up to two backups).'), { code:'PROVIDER_SELECTION_LIMIT' });
        selected.push(providerId);
      }
    } else {
      selected = selected.filter((id) => id !== providerId);
    }
    const next = { primary:selected[0] || null, backups:selected.slice(1), providers:{} };
    return saveAndReturn(next);
  }

  async function setOrder({ primary, backups = [] }) {
    if (!DATA_PROVIDERS.includes(primary)) throw Object.assign(new Error('Unknown primary provider.'), { code:'UNKNOWN_PROVIDER' });
    if (!Array.isArray(backups) || backups.length > MAX_SELECTED_PROVIDERS - 1) {
      throw Object.assign(new Error('Choose one primary provider and no more than two backups.'), { code:'INVALID_BACKUPS' });
    }
    if (backups.some((id) => !DATA_PROVIDERS.includes(id)) || new Set([primary, ...backups]).size !== backups.length + 1) {
      throw Object.assign(new Error('Backup providers must be valid and unique.'), { code:'INVALID_BACKUPS' });
    }
    return saveAndReturn({ primary, backups, providers:{} });
  }

  async function isEnabled(providerId) {
    const config = await getConfig();
    return config.providers[providerId]?.enabled === true;
  }

  return { getConfig, setProvider, setOrder, isEnabled, PROVIDERS, DATA_PROVIDERS, MAX_SELECTED_PROVIDERS };
}

const defaultStore = createProviderConfigStore();
module.exports = { ...defaultStore, createProviderConfigStore, defaultConfig, normalizeConfig, PROVIDERS, DATA_PROVIDERS, MAX_SELECTED_PROVIDERS };
