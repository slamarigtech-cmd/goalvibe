'use strict';

const sharedCache = require('./sharedCache');
const CONFIG_KEY = 'goalvibe:providers:config:v3';
const PROVIDERS = ['sportscore', 'sportapi', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'football-data', 'thesportsdb', 'youtube', 'worldcup26'];
const DATA_PROVIDERS = PROVIDERS.filter((id) => !['youtube', 'worldcup26'].includes(id));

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
  const hasExplicitSelection = Object.prototype.hasOwnProperty.call(raw, 'primary');
  const enabledProvider = DATA_PROVIDERS.find((id) => raw.providers?.[id]?.enabled === true);
  const requested = hasExplicitSelection && raw.primary === null
    ? null
    : DATA_PROVIDERS.includes(raw.primary) && raw.providers?.[raw.primary]?.enabled !== false
      ? raw.primary
      : enabledProvider || (hasExplicitSelection ? null : defaults.primary);
  const providers = Object.fromEntries(PROVIDERS.map((id) => [id, {
    enabled: Boolean(requested) && id === requested && (raw.providers?.[id]?.enabled !== false),
    role: Boolean(requested) && id === requested && (raw.providers?.[id]?.enabled !== false) ? 'primary' : 'disabled',
  }]));
  return { mode: 'single', primary: requested && providers[requested]?.enabled ? requested : null, backups: [], providers, updatedAt: raw.updatedAt || null };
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
    const audited = await audit({ action:'providers.configuration_updated', targetType:'provider_config', targetId:next.primary || 'none', actor:'admin', before, after:next, createdAt:next.updatedAt });
    if (audited === false) throw Object.assign(new Error('Provider configuration audit record could not be persisted.'), { code:'AUDIT_WRITE_FAILED' });
    memoryConfig = next;
    return memoryConfig;
  }

  async function setProvider(providerId, patch = {}) {
    if (!DATA_PROVIDERS.includes(providerId)) throw Object.assign(new Error('Unknown or non-feed provider.'), { code:'UNKNOWN_PROVIDER' });
    const current = await getConfig();
    const enable = patch.enabled === undefined ? true : patch.enabled === true;
    const selected = enable ? providerId : (current.primary === providerId ? null : current.primary);
    const next = defaultConfig();
    for (const id of PROVIDERS) next.providers[id] = { enabled: false, role: 'disabled' };
    next.primary = selected;
    if (selected) next.providers[selected] = { enabled: true, role: 'primary' };
    return saveAndReturn(next);
  }

  async function setOrder({ primary, backups }) {
    if (!DATA_PROVIDERS.includes(primary)) throw Object.assign(new Error('Unknown primary provider.'), { code:'UNKNOWN_PROVIDER' });
    if (!Array.isArray(backups) || backups.length !== 0) throw Object.assign(new Error('Backup providers are disabled. Select exactly one primary provider.'), { code:'BACKUPS_NOT_SUPPORTED' });
    return setProvider(primary, { enabled: true });
  }

  async function isEnabled(providerId) {
    const config = await getConfig();
    return config.providers[providerId]?.enabled === true;
  }

  return { getConfig, setProvider, setOrder, isEnabled, PROVIDERS };
}

const defaultStore = createProviderConfigStore();
module.exports = { ...defaultStore, createProviderConfigStore, defaultConfig, normalizeConfig, PROVIDERS };
