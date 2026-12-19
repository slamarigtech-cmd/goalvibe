'use strict';

const sharedCache = require('../../sharedCache');

const MODULES_KEY = 'goalvibe:admin:modules:v1';
const AUDIT_KEY = 'goalvibe:admin:audit:v1';
const CATALOG = Object.freeze([
  { id: 'sports', name: 'Sports', description: 'Sports, competitions, teams and events.' },
  { id: 'providers', name: 'Data providers', description: 'Provider adapters, priority and health.' },
  { id: 'users', name: 'Users and roles', description: 'User accounts and administrative access.' },
  { id: 'applications', name: 'Applications', description: 'Registered Android, iOS, Flutter and other clients.' },
  { id: 'websites', name: 'Websites', description: 'Registered web properties and integrations.' },
  { id: 'api_clients', name: 'API clients', description: 'API credentials, quotas and access scopes.' },
  { id: 'notifications', name: 'Notifications', description: 'Push, email and event notification settings.' },
  { id: 'analytics', name: 'Analytics', description: 'Usage, performance and operational reporting.' },
  { id: 'content', name: 'Content', description: 'News, editorial and media content.' },
  { id: 'billing', name: 'Plans and billing', description: 'Plans, subscriptions and usage limits.' }
]);

function defaultConfig() {
  return {
    modules: Object.fromEntries(CATALOG.map((item) => [item.id, {
      enabled: ['sports', 'providers', 'applications', 'websites', 'api_clients', 'notifications', 'analytics'].includes(item.id),
      settings: {}
    }])),
    updatedAt: null
  };
}

function normalizeConfig(raw) {
  const defaults = defaultConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  for (const item of CATALOG) {
    const value = raw.modules?.[item.id];
    if (!value || typeof value !== 'object') continue;
    defaults.modules[item.id] = {
      enabled: value.enabled === true,
      settings: value.settings && typeof value.settings === 'object' && !Array.isArray(value.settings)
        ? value.settings : {}
    };
  }
  defaults.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : null;
  return defaults;
}

function createModuleConfigStore({ load, save, appendAudit, persistent = () => sharedCache.isSharedConfigured() } = {}) {
  const read = load || (() => sharedCache.get(MODULES_KEY));
  const write = save || ((value) => sharedCache.set(MODULES_KEY, value, 31536000, 31536000));
  const audit = appendAudit || (async (entry) => {
    const current = await sharedCache.get(AUDIT_KEY);
    const records = Array.isArray(current) ? current : [];
    records.unshift(entry);
    return sharedCache.set(AUDIT_KEY, records.slice(0, 1000), 31536000, 31536000);
  });

  async function getConfig() {
    return normalizeConfig(await read());
  }

  async function updateModule(id, patch, actor = {}) {
    const descriptor = CATALOG.find((item) => item.id === id);
    if (!descriptor) throw Object.assign(new Error('Unknown module.'), { code: 'UNKNOWN_MODULE' });
    if (!persistent()) throw Object.assign(new Error('Persistent Redis storage is required before changing module configuration.'), { code: 'PERSISTENT_STORAGE_REQUIRED' });
    if (!patch || typeof patch !== 'object' || (patch.enabled !== undefined && typeof patch.enabled !== 'boolean')) {
      throw Object.assign(new Error('A valid module configuration is required.'), { code: 'INVALID_MODULE_CONFIG' });
    }
    const config = await getConfig();
    const before = config.modules[id];
    const settings = patch.settings === undefined ? before.settings : patch.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
      throw Object.assign(new Error('Module settings must be an object.'), { code: 'INVALID_MODULE_CONFIG' });
    }
    config.modules[id] = {
      enabled: patch.enabled === undefined ? before.enabled : patch.enabled,
      settings
    };
    config.updatedAt = new Date().toISOString();
    const saved = await write(config);
    if (saved === false) throw Object.assign(new Error('Persistent storage write failed; no module change was confirmed.'), { code: 'PERSISTENT_STORAGE_FAILED' });
    const auditResult = await audit({
      action: 'module.updated',
      targetType: 'module',
      targetId: id,
      actor: String(actor.email || actor.sub || 'admin'),
      before,
      after: config.modules[id],
      createdAt: config.updatedAt
    });
    if (auditResult === false) throw Object.assign(new Error('Audit log write failed; the module change requires review.'), { code: 'AUDIT_WRITE_FAILED' });
    return config;
  }

  async function getAuditLogs(limit = 100) {
    const records = await sharedCache.get(AUDIT_KEY);
    return (Array.isArray(records) ? records : []).slice(0, Math.max(1, Math.min(500, Number(limit) || 100)));
  }

  return { getConfig, updateModule, getAuditLogs, CATALOG };
}

module.exports = { createModuleConfigStore, defaultConfig, normalizeConfig, CATALOG };
