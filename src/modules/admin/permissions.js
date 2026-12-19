const rolePermissions = {
  OWNER:["*"],
  ADMINISTRATOR:["dashboard.read","providers.manage","catalog.manage","events.correct","users.manage","content.manage","settings.manage","audit.read"],
  SPORTS_EDITOR:["dashboard.read","catalog.read","events.read","events.correct","content.manage"],
  DATA_OPERATOR:["dashboard.read","providers.read","events.read","events.correct"],
  SUPPORT:["dashboard.read","users.read","users.support"],
  ANALYST:["dashboard.read","metrics.read","audit.read"]
};
function hasPermission(role, permission) { const permissions = rolePermissions[role] ?? []; return permissions.includes("*") || permissions.includes(permission); }
module.exports = { hasPermission, rolePermissions };