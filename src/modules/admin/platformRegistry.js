'use strict';

const crypto = require('crypto');
const sharedCache = require('../../sharedCache');
const REGISTRY_KEYS = { applications:'goalvibe:platform:applications:v1', websites:'goalvibe:platform:websites:v1', api_clients:'goalvibe:platform:api-clients:v1', users:'goalvibe:auth:users:v1' };
const PERMISSIONS = Object.freeze({
 OWNER:['*'],
 ADMINISTRATOR:['dashboard.read','providers.read','providers.manage','catalog.manage','events.correct','users.read','users.manage','roles.manage','applications.read','applications.manage','websites.read','websites.manage','api_clients.read','api_clients.manage','audit.read','settings.manage','content.manage'],
 SPORTS_EDITOR:['dashboard.read','catalog.read','events.read','events.correct'],
 DATA_OPERATOR:['dashboard.read','providers.read','events.read','events.correct'],
 SUPPORT:['dashboard.read','users.read','users.support'],
 ANALYST:['dashboard.read','metrics.read','audit.read','applications.read','websites.read','api_clients.read'],
 USER:['profile.read','profile.update','preferences.read','preferences.update','teams.manage','matches.manage','api_clients.self.read','api_clients.self.manage']
});
const ROLE_NAMES = new Set(Object.keys(PERMISSIONS));
const PLATFORM_TYPES = new Set(['applications','websites','api_clients']);
const allowedScopes = new Set(['sports.read','sports.*','fixtures.read','teams.read','players.read','standings.read','events.read','statistics.read','lineups.read','news.read','highlights.read']);
function fail(code,message){throw Object.assign(new Error(message),{code});}
function safeRecord(record){const {secretHash,passwordHash,mfaSecret,recoveryCodes,...rest}=record;return rest;}
function normalizeRole(role){const r=String(role||'').trim().toUpperCase();if(!ROLE_NAMES.has(r))fail('INVALID_ROLE','Role is not recognised.');return r;}
function hasPermission(role,permission){const p=PERMISSIONS[String(role||'').toUpperCase()]||[];return p.includes('*')||p.includes(permission);}
function validateEntity(type,input,existing={}){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('INVALID_RECORD','A record object is required.');
 const name=String(input.name??existing.name??'').trim();if(!name||name.length>120)fail('INVALID_RECORD','Name is required and must be no longer than 120 characters.');
 const record={...existing,name,description:String(input.description??existing.description??'').trim().slice(0,500),status:String(input.status??existing.status??'active').toLowerCase()};
 if(!['active','inactive','suspended'].includes(record.status))fail('INVALID_RECORD','Status must be active, inactive or suspended.');
 if(type==='applications'){
  const platform=String(input.platform??existing.platform??'').toLowerCase(),packageId=String(input.packageId??existing.packageId??'').trim();
  if(!['android','ios','web','desktop','pwa'].includes(platform))fail('INVALID_RECORD','Application platform is invalid.');
  if(!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/.test(packageId))fail('INVALID_RECORD','A valid package or bundle ID is required.');
  Object.assign(record,{platform,packageId,version:String(input.version??existing.version??'').trim().slice(0,40),minimumVersion:String(input.minimumVersion??existing.minimumVersion??'').trim().slice(0,40)});
 }else if(type==='websites'){
  const domain=String(input.domain??existing.domain??'').trim().toLowerCase();let parsed;
  try{parsed=new URL(domain.includes('://')?domain:'https://'+domain);}catch{fail('INVALID_RECORD','A valid website domain is required.');}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password)fail('INVALID_RECORD','Website origins must use HTTPS.');
  const origins=Array.isArray(input.allowedOrigins??existing.allowedOrigins)?(input.allowedOrigins??existing.allowedOrigins).map(x=>String(x).trim()).filter(Boolean).slice(0,30):[];
  for(const origin of origins){let u;try{u=new URL(origin);}catch{fail('INVALID_RECORD','An allowed origin is invalid.');}if(u.protocol!=='https:'||u.origin!==origin)fail('INVALID_RECORD','Allowed origins must be HTTPS origins without paths.');}
  Object.assign(record,{domain:parsed.host,environment:String(input.environment??existing.environment??'production').toLowerCase(),allowedOrigins:origins});
  if(!['production','staging','development'].includes(record.environment))fail('INVALID_RECORD','Website environment is invalid.');
 }else if(type==='api_clients'){
  const scopes=Array.isArray(input.scopes??existing.scopes)?[...new Set((input.scopes??existing.scopes).map(x=>String(x).trim()).filter(Boolean))].slice(0,50):[];
  if(scopes.some(x=>!allowedScopes.has(x)))fail('INVALID_RECORD','API client scopes contain unsupported values.');
  const quota=Number(input.dailyQuota??existing.dailyQuota??1000);if(!Number.isInteger(quota)||quota<1||quota>10000000)fail('INVALID_RECORD','Daily quota must be between 1 and 10,000,000.');
  Object.assign(record,{scopes,dailyQuota:quota,expiresAt:input.expiresAt??existing.expiresAt??null});
  if(record.expiresAt!==null&&(!Number.isFinite(Date.parse(record.expiresAt))||Date.parse(record.expiresAt)<=Date.now()))fail('INVALID_RECORD','API client expiry must be a future date.');
 }
 return record;
}
function createPlatformRegistry({load=key=>sharedCache.get(key),save=(key,value)=>sharedCache.set(key,value,31536000,31536000),persistent=()=>sharedCache.isSharedConfigured(),incrementUsage=(key,ttl)=>sharedCache.increment(key,ttl),appendAudit=async entry=>{
 const current=await sharedCache.get('goalvibe:admin:audit:v1');return sharedCache.set('goalvibe:admin:audit:v1',[entry,...(Array.isArray(current)?current:[])].slice(0,2000),31536000,31536000);
}}={}){
 async function read(type){if(!REGISTRY_KEYS[type])fail('UNKNOWN_REGISTRY','Unknown management registry.');const raw=await load(REGISTRY_KEYS[type]);if(type==='users')return raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};return Array.isArray(raw)?raw:[];}
 async function write(type,value,action,targetId,actor,before,after){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for administrative changes.');
  if(await save(REGISTRY_KEYS[type],value)===false)fail('PERSISTENT_STORAGE_FAILED','The registry update was not persisted.');
  if(await appendAudit({action,targetType:type,targetId,actor:String(actor?.email||actor?.sub||'admin'),before:before?safeRecord(before):null,after:after?safeRecord(after):null,createdAt:new Date().toISOString()})===false)fail('AUDIT_WRITE_FAILED','The audit record was not persisted.');
 }
 async function list(type,{q,status,limit=100,offset=0}={}){
  if(type==='users'){const rows=Object.values(await read(type)).filter(u=>u&&(!q||String(u.email).toLowerCase().includes(String(q).toLowerCase()))&&(!status||String(u.status||'active')===status));return{items:rows.slice(Math.max(0,offset),Math.max(0,offset)+Math.min(200,Math.max(1,Number(limit)||100))).map(safeRecord),total:rows.length};}
  if(!PLATFORM_TYPES.has(type))fail('UNKNOWN_REGISTRY','Unknown management registry.');
  const rows=(await read(type)).filter(r=>(!q||[r.name,r.domain,r.packageId].some(v=>String(v||'').toLowerCase().includes(String(q).toLowerCase())))&&(!status||r.status===status));
  return{items:rows.slice(Math.max(0,offset),Math.max(0,offset)+Math.min(200,Math.max(1,Number(limit)||100))).map(safeRecord),total:rows.length};
 }
 async function authenticateApiClient(secret){
  if(!secret||typeof secret!=='string')return null;
  const hash=crypto.createHash('sha256').update(secret).digest('hex');
  const clients=await read('api_clients');
  const client=clients.find(row=>row.secretHash&&row.status==='active'&&row.secretHash.length===hash.length&&crypto.timingSafeEqual(Buffer.from(row.secretHash),Buffer.from(hash)));
  if(!client)return null;
  if(client.expiresAt&&Date.parse(client.expiresAt)<=Date.now())return null;
  const day=new Date().toISOString().slice(0,10);
  const count=await incrementUsage('goalvibe:api-usage:'+client.id+':'+day,86400);
  if(count===null)fail('API_QUOTA_STORE_UNAVAILABLE','API usage quota storage is unavailable.');
  if(count>client.dailyQuota)fail('API_QUOTA_EXCEEDED','This API client has exceeded its daily request quota.');
  return {sub:client.id,clientId:client.id,role:'API_CLIENT',type:'api_client',scopes:client.scopes||[],email:client.name};
}
 async function create(type,input,actor){
  if(type==='users'){
   const email=String(input?.email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('INVALID_EMAIL','A valid email is required.');
   const users=await read('users');if(users[email])fail('USER_EXISTS','An account with this email already exists.');
   const password=String(input?.password||'');if(password.length<12)fail('INVALID_PASSWORD','Admin-created user passwords must contain at least 12 characters.');
   const {hashPassword}=require('../../authService');const user={id:crypto.randomUUID(),email,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString(),createdBy:String(actor?.email||actor?.sub||'admin')};
   users[email]=user;await write('users',users,'user.created',user.id,actor,null,user);return safeRecord(user);
  }
  if(!PLATFORM_TYPES.has(type))fail('UNKNOWN_REGISTRY','Unknown management registry.');
  const rows=await read(type),now=new Date().toISOString(),id=crypto.randomUUID();const record={id,...validateEntity(type,input),createdAt:now,updatedAt:now,createdBy:String(actor?.email||actor?.sub||'admin')};
  if(type==='api_clients'){const secret='gv_live_'+crypto.randomBytes(32).toString('base64url');record.secretHash=crypto.createHash('sha256').update(secret).digest('hex');record.lastFour=secret.slice(-4);rows.push(record);await write(type,rows,'api_client.created',id,actor,null,record);return{...safeRecord(record),secret};}
  rows.push(record);await write(type,rows,type+'.created',id,actor,null,record);return record;
 }
 async function update(type,id,input,actor){
  if(type==='users'){
   const users=await read('users'),key=Object.keys(users).find(k=>users[k]?.id===id);if(!key)fail('RECORD_NOT_FOUND','User was not found.');
   const before=users[key],role=input.role===undefined?before.role:normalizeRole(input.role);if(before.role==='OWNER'&&actor?.role!=='OWNER')fail('OWNER_PROTECTED','Only the owner can modify the owner account.');if(role==='OWNER'&&actor?.role!=='OWNER')fail('OWNER_PROTECTED','Only the owner can assign the owner role.');
   const status=String(input.status??before.status??'active').toLowerCase();if(!['active','suspended','disabled'].includes(status))fail('INVALID_RECORD','User status is invalid.');
   const after={...before,role,status,updatedAt:new Date().toISOString()};users[key]=after;await write('users',users,'user.updated',id,actor,before,after);return safeRecord(after);
  }
  if(!PLATFORM_TYPES.has(type))fail('UNKNOWN_REGISTRY','Unknown management registry.');
  const rows=await read(type),index=rows.findIndex(r=>r.id===id);if(index<0)fail('RECORD_NOT_FOUND','Record was not found.');
  const before=rows[index],after={...validateEntity(type,input,before),id,createdAt:before.createdAt,createdBy:before.createdBy,updatedAt:new Date().toISOString()};
  if(type==='api_clients'){after.secretHash=before.secretHash;after.lastFour=before.lastFour;}
  rows[index]=after;await write(type,rows,type+'.updated',id,actor,before,after);return safeRecord(after);
 }
 async function remove(type,id,actor){
  if(type==='users'){const users=await read('users'),key=Object.keys(users).find(k=>users[k]?.id===id);if(!key)fail('RECORD_NOT_FOUND','User was not found.');if(users[key].role==='OWNER')fail('OWNER_PROTECTED','The owner account cannot be disabled.');const before=users[key],after={...before,status:'disabled',deletedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};users[key]=after;await write('users',users,'user.disabled',id,actor,before,after);return{id,disabled:true};}
  if(!PLATFORM_TYPES.has(type))fail('UNKNOWN_REGISTRY','Unknown management registry.');
  const rows=await read(type),index=rows.findIndex(r=>r.id===id);if(index<0)fail('RECORD_NOT_FOUND','Record was not found.');
  const before=rows[index],after={...before,status:'inactive',deletedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};rows[index]=after;await write(type,rows,type+'.disabled',id,actor,before,after);return{id,disabled:true};
 }
 async function selfProfile(userId){const user=Object.values(await read('users')).find(u=>u?.id===userId);if(!user)fail('USER_NOT_FOUND','User account was not found.');return safeRecord(user);}
 async function updateSelf(userId,patch){const users=await read('users'),key=Object.keys(users).find(k=>users[k]?.id===userId);if(!key)fail('USER_NOT_FOUND','User account was not found.');const before=users[key],after={...before,displayName:String(patch.displayName??before.displayName??'').trim().slice(0,80),preferences:{...(before.preferences||{}),...(patch.preferences||{})},updatedAt:new Date().toISOString()};users[key]=after;await write('users',users,'user.profile_updated',userId,{sub:userId},before,after);return safeRecord(after);}
 return{list,create,update,remove,selfProfile,updateSelf,authenticateApiClient};
}
module.exports={createPlatformRegistry,hasPermission,PERMISSIONS,ROLE_NAMES};
