'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createPlatformRegistry,hasPermission}=require('../../src/modules/admin/platformRegistry');

function makeStore(){
 const data=new Map(),audit=[],usage=new Map();
 const store=createPlatformRegistry({
  load:async key=>data.get(key),save:async(key,value)=>{data.set(key,value);return true;},persistent:()=>true,
  appendAudit:async entry=>{audit.push(entry);return true;},
  incrementUsage:async key=>{const n=(usage.get(key)||0)+1;usage.set(key,n);return n;}
 });
 return{store,audit,usage};
}

test('RBAC grants only explicitly assigned permissions',()=>{
 assert.equal(hasPermission('OWNER','anything'),true);
 assert.equal(hasPermission('SUPPORT','users.read'),true);
 assert.equal(hasPermission('SUPPORT','users.manage'),false);
 assert.equal(hasPermission('ANALYST','api_clients.manage'),false);
});

test('application and website registries create, update and soft-disable records with audit',async()=>{
 const{store,audit}=makeStore(),actor={email:'owner@example.com',role:'OWNER'};
 const app=await store.create('applications',{name:'GoalVibe Android',platform:'android',packageId:'com.slamari.goalvibe',version:'1.0.0'},actor);
 assert.equal(app.status,'active');
 const changed=await store.update('applications',app.id,{name:app.name,platform:app.platform,packageId:app.packageId,version:'1.1.0',status:'inactive'},actor);
 assert.equal(changed.version,'1.1.0');
 const site=await store.create('websites',{name:'GoalVibe Web',domain:'goalvibe.com.ng',environment:'production',allowedOrigins:['https://goalvibe.com.ng']},actor);
 assert.equal(site.domain,'goalvibe.com.ng');
 await store.remove('websites',site.id,actor);
 assert.equal((await store.list('websites')).items[0].status,'inactive');
 assert.equal(audit.length,3);
});

test('user records hide password hashes and owner role cannot be assigned by admins',async()=>{
 const{store}=makeStore();
 const user=await store.create('users',{email:'member@example.com',password:'very-long-password-123'}, {email:'owner@example.com',role:'OWNER'});
 assert.equal(user.email,'member@example.com');
 assert.equal('passwordHash' in user,false);
 await assert.rejects(store.update('users',user.id,{role:'OWNER',status:'active'},{role:'ADMINISTRATOR'}),{code:'OWNER_PROTECTED'});
 const suspended=await store.update('users',user.id,{role:'SUPPORT',status:'suspended'},{role:'OWNER'});
 assert.equal(suspended.role,'SUPPORT');
 assert.equal(suspended.status,'suspended');
});

test('API clients receive one-time credentials, scopes and hard daily quota enforcement',async()=>{
 const{store}=makeStore();
 const created=await store.create('api_clients',{name:'Partner integration',scopes:['sports.read'],dailyQuota:1},{role:'OWNER'});
 assert.match(created.secret,/^gv_live_/);
 assert.equal((await store.list('api_clients')).items[0].secretHash,undefined);
 const principal=await store.authenticateApiClient(created.secret);
 assert.equal(principal.role,'API_CLIENT');
 await assert.rejects(store.authenticateApiClient(created.secret),{code:'API_QUOTA_EXCEEDED'});
});

test('privileged writes fail closed when persistent storage is unavailable',async()=>{
 const store=createPlatformRegistry({load:async()=>[],save:async()=>false,persistent:()=>false});
 await assert.rejects(store.create('applications',{name:'App',platform:'android',packageId:'com.example.app'},{}),{code:'PERSISTENT_STORAGE_REQUIRED'});
});
