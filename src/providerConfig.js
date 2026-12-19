'use strict';

const sharedCache = require('./sharedCache');

const CONFIG_KEY = 'goalvibe:providers:config:v1';
const PROVIDERS = ['sportscore', 'sportapi', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'football-data', 'thesportsdb', 'youtube', 'worldcup26'];

function defaultConfig() {
  return {
    primary: 'sportscore',
    backups: ['sportapi', 'espn', 'api-football', 'highlightly', 'allsportsapi'],
    providers: Object.fromEntries(PROVIDERS.map((id) => [id, {
      enabled: !['youtube', 'worldcup26'].includes(id),
      role: id === 'sportscore' ? 'primary' : ['sportapi', 'espn', 'api-football', 'highlightly', 'allsportsapi'].includes(id) ? 'backup' : 'standalone',
    }])),
    updatedAt: null,
  };
}

function normalizeConfig(raw) {
  const defaults = defaultConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const providers = { ...defaults.providers };
  for (const id of PROVIDERS) {
    if (raw.providers?.[id]) {
      providers[id] = {
        enabled: raw.providers[id].enabled !== false,
        role: ['primary', 'backup', 'standalone', 'disabled'].includes(raw.providers[id].role) ? raw.providers[id].role : providers[id].role,
      };
    }
  }
  const primary = PROVIDERS.includes(raw.primary) ? raw.primary : defaults.primary;
  const backups = Array.isArray(raw.backups)
    ? [...new Set(raw.backups.filter((id) => PROVIDERS.includes(id)))]
    : defaults.backups;
  return { primary, backups, providers, updatedAt: raw.updatedAt || null };
}

function createProviderConfigStore({ load, save, appendAudit, persistent = () => sharedCache.isSharedConfigured() } = {}) {
  const loadConfig = load || (() => sharedCache.get(CONFIG_KEY));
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
    const audited = await audit({ action:'providers.configuration_updated', targetType:'provider_config', targetId:next.primary, actor:'admin', before, after:next, createdAt:next.updatedAt });
    if (audited === false) throw Object.assign(new Error('Provider configuration audit record could not be persisted.'), { code:'AUDIT_WRITE_FAILED' });
    memoryConfig = next;
    return memoryConfig;
  }

  async function setProvider(providerId, patch = {}) {
    if (!PROVIDERS.includes(providerId)) throw Object.assign(new Error('Unknown provider.'), { code: 'UNKNOWN_PROVIDER' });
    const config = await getConfig();
    const enabled = patch.enabled === undefined ? config.providers[providerId].enabled : patch.enabled === true;
    let role = patch.role || config.providers[providerId].role;
    if (!['primary', 'backup', 'standalone', 'disabled'].includes(role)) {
      throw Object.assign(new Error('Invalid provider role.'), { code: 'INVALID_ROLE' });
    }
    if (!enabled && role === 'primary') role = 'disabled';
    if (role === 'primary') {
      const previousPrimary = config.primary;
      config.primary = providerId;
      config.providers[providerId] = { enabled, role: 'primary' };
      for (const id of PROVIDERS) {
        if (id !== providerId && config.providers[id].role === 'primary') {
          config.providers[id].role = 'backup';
          if (!config.backups.includes(id)) config.backups.unshift(id);
        }
      }
      if (previousPrimary !== providerId && !config.backups.includes(previousPrimary)) {
        config.backups.unshift(previousPrimary);
      }
    } else {
      config.providers[providerId] = { enabled, role };
    }
    if (enabled && role === 'backup' && !config.backups.includes(providerId)) config.backups.push(providerId);
    if (!enabled || role !== 'backup') config.backups = config.backups.filter((id) => id !== providerId);
    if (providerId === config.primary && (!enabled || role !== 'primary')) {
      const fallback = config.backups.find((id) => config.providers[id]?.enabled);
      config.primary = fallback || 'sportscore';
      config.providers[config.primary] = { enabled: true, role: 'primary' };
      config.backups = config.backups.filter((id) => id !== config.primary);
    }
    return saveAndReturn(config);
  }

  async function setOrder({ primary, backups }) {
    if (!PROVIDERS.includes(primary)) throw Object.assign(new Error('Unknown primary provider.'), { code: 'UNKNOWN_PROVIDER' });
    if (!Array.isArray(backups) || backups.some((id) => !PROVIDERS.includes(id))) throw Object.assign(new Error('Invalid backup provider list.'), { code: 'INVALID_BACKUPS' });
    const config = await getConfig();
    const ordered = [...new Set(backups.filter((id) => id !== primary))];
    config.primary = primary;
    config.backups = ordered;
    for (const id of PROVIDERS) {
      config.providers[id].role = id === primary ? 'primary' : ordered.includes(id) ? 'backup' : config.providers[id].role;
      if (id === primary || ordered.includes(id)) config.providers[id].enabled = true;
    }
    return saveAndReturn(config);
  }

  async function isEnabled(providerId) {
    const config = await getConfig();
    return config.providers[providerId]?.enabled === true;
  }

  return { getConfig, setProvider, setOrder, isEnabled, PROVIDERS };
}

const defaultStore = createProviderConfigStore();

module.exports = {
  ...defaultStore,
  createProviderConfigStore,
  defaultConfig,
  normalizeConfig,
  PROVIDERS,
};
