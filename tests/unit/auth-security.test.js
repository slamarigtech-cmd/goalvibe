'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('crypto');
const {createAuthService,hashPassword,verifyPassword,verifyTotp}=require('../../src/authService');

test('new password hashes use stronger iterations and old hashes remain verifiable',()=>{
 const encoded=hashPassword('correct horse battery staple');
 assert.equal(verifyPassword('correct horse battery staple',encoded),true);
 assert.equal(verifyPassword('wrong password',encoded),false);
 const salt=crypto.randomBytes(16).toString('hex');
 const oldHash=crypto.pbkdf2Sync('legacy-password',salt,120000,32,'sha256').toString('hex');
 assert.equal(verifyPassword('legacy-password','pbkdf2$'+salt+'$'+oldHash),true);
});

test('TOTP follows RFC 6238 six-digit SHA-1 vector',()=>{
 assert.equal(verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','287082',59000),true);
 assert.equal(verifyTotp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','000000',59000),false);
});

test('registration issues a short-lived revocable persistent session',async()=>{
 let users={};const sessions=new Map();const indexes=new Map();
 const auth=createAuthService({
  secret:'s'.repeat(48),persistent:()=>true,
  loadUsers:async()=>users,saveUsers:async value=>{users=value;return true;},
  loadSession:async id=>sessions.get(id)||null,saveSession:async(id,value)=>{sessions.set(id,value);return true;},
  deleteSession:async id=>{sessions.set(id,{sid:id,revoked:true,expiresAt:new Date(Date.now()+60000).toISOString()});return true;},
  loadSessionIndex:async id=>indexes.get(id)||[],saveSessionIndex:async(id,value)=>{indexes.set(id,value);return true;}
 });
 const result=await auth.register({email:'test@example.com',password:'long-enough-password'});
 const payload=auth.authenticate(result.token);
 assert.equal(payload.role,'USER');
 assert.equal(typeof result.refreshToken,'string');
 assert.equal(await auth.isSessionActive(payload.sid),true);
 const refreshed=await auth.refreshAccessToken(result.refreshToken);
 assert.equal(auth.authenticate(refreshed.token).sid,payload.sid);
 await assert.rejects(auth.refreshAccessToken(result.refreshToken),{code:'INVALID_REFRESH_TOKEN'});
 assert.equal(typeof refreshed.refreshToken,'string');
 assert.equal((await auth.listSessions(payload.sub)).length,1);
 assert.equal(await auth.revokeSession(payload.sid),true);
 assert.equal(await auth.isSessionActive(payload.sid),false);
});

test('verified external users receive refreshable sessions without a local password account',async()=>{
 const sessions=new Map(),indexes=new Map();
 const auth=createAuthService({
  secret:'e'.repeat(48),persistent:()=>true,
  loadUsers:async()=>({}),
  loadSession:async id=>sessions.get(id)||null,
  saveSession:async(id,value)=>{sessions.set(id,value);return true;},
  deleteSession:async id=>{sessions.set(id,{sid:id,revoked:true,expiresAt:new Date(Date.now()+60000).toISOString()});return true;},
  loadSessionIndex:async id=>indexes.get(id)||[],
  saveSessionIndex:async(id,value)=>{indexes.set(id,value);return true;}
 });
 const issued=await auth.createExternalSession({id:'firebase-user-1',email:'firebase@example.com'});
 const payload=auth.authenticate(issued.token);
 assert.equal(payload.sub,'firebase-user-1');
 assert.equal(await auth.isSessionActive(payload.sid),true);
 const renewed=await auth.refreshAccessToken(issued.refreshToken);
 assert.equal(auth.authenticate(renewed.token).sid,payload.sid);
});

test('authentication fails closed without persistent storage or a strong signing secret',async()=>{
 const noSecret=createAuthService({secret:'short',persistent:()=>true,loadUsers:async()=>({}),saveUsers:async()=>true});
 await assert.rejects(noSecret.register({email:'a@example.com',password:'long-enough-password'}),{code:'AUTH_SECRET_NOT_CONFIGURED'});
 const noRedis=createAuthService({secret:'s'.repeat(48),persistent:()=>false,loadUsers:async()=>({}),saveUsers:async()=>true});
 await assert.rejects(noRedis.register({email:'a@example.com',password:'long-enough-password'}),{code:'PERSISTENT_STORAGE_REQUIRED'});
 assert.throws(()=>noSecret.createToken({sub:'x'}),{code:'AUTH_SECRET_NOT_CONFIGURED'});
});


test('admin login validates configured credentials and a manual code before issuing OWNER session',async()=>{
 const names=['ADMIN_EMAIL','ADMIN_PASSWORD_HASH','ADMIN_LOGIN_CODE'];
 const previous=Object.fromEntries(names.map(name=>[name,process.env[name]]));
 const code='manual-owner-code-2026';
 process.env.ADMIN_EMAIL='owner@goalvibe.app';
 process.env.ADMIN_PASSWORD_HASH=hashPassword('correct-admin-password');
 process.env.ADMIN_LOGIN_CODE=code;
 try{
  const sessions=new Map(),indexes=new Map();
  const auth=createAuthService({
   secret:'s'.repeat(48),persistent:()=>true,
   loadSession:async id=>sessions.get(id)||null,saveSession:async(id,value)=>{sessions.set(id,value);return true;},
   deleteSession:async id=>{sessions.set(id,{sid:id,revoked:true,expiresAt:new Date(Date.now()+60000).toISOString()});return true;},
   loadSessionIndex:async id=>indexes.get(id)||[],saveSessionIndex:async(id,value)=>{indexes.set(id,value);return true;}
  });
  await assert.rejects(auth.adminLogin({email:'wrong@goalvibe.app',password:'correct-admin-password',code}),{code:'INVALID_CREDENTIALS'});
  await assert.rejects(auth.adminLogin({email:'owner@goalvibe.app',password:'correct-admin-password',code:'wrong-code'}),{code:'INVALID_ADMIN_CODE'});
  const result=await auth.adminLogin({email:' OWNER@GOALVIBE.APP ',password:'correct-admin-password',code});
  assert.equal(result.user.role,'OWNER');
  assert.equal(auth.authenticate(result.token).role,'OWNER');
 }finally{
  for(const name of names){if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}
 }
});
