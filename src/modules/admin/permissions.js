'use strict';
const rolePermissions = {
 OWNER:['*'],
 ADMINISTRATOR:['dashboard.read','providers.read','providers.manage','catalog.manage','events.correct','users.read','users.manage','roles.manage','applications.read','applications.manage','websites.read','websites.manage','api_clients.read','api_clients.manage','audit.read','settings.manage','content.manage'],
 SPORTS_EDITOR:['dashboard.read','catalog.read','events.read','events.correct','content.manage'],
 DATA_OPERATOR:['dashboard.read','providers.read','events.read','events.correct'],
 SUPPORT:['dashboard.read','users.read','users.support'],
 ANALYST:['dashboard.read','metrics.read','audit.read','applications.read','websites.read','api_clients.read'],
 USER:['profile.read','profile.update','preferences.read','preferences.update','teams.manage','matches.manage','api_clients.self.read','api_clients.self.manage']
};
function normalizeRole(role){const value=String(role||'').toUpperCase();return value==='ADMIN'?'OWNER':value==='USER'?'USER':value;}
function hasPermission(role,permission){const permissions=rolePermissions[normalizeRole(role)]||[];return permissions.includes('*')||permissions.includes(permission);}
module.exports={hasPermission,rolePermissions,normalizeRole};
