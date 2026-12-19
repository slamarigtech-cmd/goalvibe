'use strict';
const crypto=require('crypto');
const sharedCache=require('./sharedCache');
const USERS_KEY='goalvibe:auth:users:v1';
const SESSION_PREFIX='goalvibe:auth:session:';
const SESSION_INDEX_PREFIX='goalvibe:auth:sessions:user:';
const ACCESS_TTL=15*60;
const SESSION_TTL=8*60*60;
function base64url(v){return Buffer.from(v).toString('base64url');}
function fromBase64url(v){return Buffer.from(v,'base64url');}
function fail(code,message){throw Object.assign(new Error(message),{code});}
function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')){const iterations=310000;const hash=crypto.pbkdf2Sync(password,salt,iterations,32,'sha256').toString('hex');return ['pbkdf2',iterations,salt,hash].join('$');}
function verifyPassword(password,encoded){const parts=String(encoded||'').split('$');let iterations,salt,expected;if(parts.length===4&&parts[0]==='pbkdf2'){iterations=Number(parts[1]);salt=parts[2];expected=parts[3];}else if(parts.length===3&&parts[0]==='pbkdf2'){iterations=120000;salt=parts[1];expected=parts[2];}else return false;if(!Number.isInteger(iterations)||iterations<100000||iterations>1000000||!salt||!/^[a-f0-9]{64}$/i.test(expected))return false;const actual=crypto.pbkdf2Sync(password,salt,iterations,32,'sha256').toString('hex');return actual.length===expected.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));}
function createToken(payload,secret,expiresInSeconds=ACCESS_TTL){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const h=base64url(JSON.stringify({alg:'HS256',typ:'JWT'}));const b=base64url(JSON.stringify({...payload,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+expiresInSeconds}));const sig=crypto.createHmac('sha256',secret).update(h+'.'+b).digest('base64url');return h+'.'+b+'.'+sig;}
function verifyToken(token,secret){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const parts=String(token||'').split('.');if(parts.length!==3)fail('INVALID_TOKEN','Invalid access token.');const [h,b,s]=parts;const expected=crypto.createHmac('sha256',secret).update(h+'.'+b).digest();let actual;try{actual=Buffer.from(s,'base64url');}catch{fail('INVALID_TOKEN','Invalid access token.');}if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('INVALID_TOKEN','Invalid access token.');let payload;try{payload=JSON.parse(fromBase64url(b).toString('utf8'));}catch{fail('INVALID_TOKEN','Invalid access token.');}if(!payload.exp||payload.exp<=Math.floor(Date.now()/1000))fail('TOKEN_EXPIRED','Access token has expired.');return payload;}
function normalizeEmail(email){return String(email||'').trim().toLowerCase();}
function base32Decode(input){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',out=[];for(const c of String(input||'').replace(/=+$/,'').toUpperCase()){const v=alphabet.indexOf(c);if(v<0)fail('INVALID_MFA_SECRET','Invalid MFA secret.');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(out);}
function verifyTotp(secret,token,now=Date.now()){if(!/^\d{6}$/.test(String(token||'')))return false;let key;try{key=base32Decode(secret);}catch{return false;}const counter=Math.floor(now/30000);for(let drift=-1;drift<=1;drift++){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter+drift));const h=crypto.createHmac('sha1',key).update(buf).digest();const offset=h[h.length-1]&15;const value=(h.readUInt32BE(offset)&0x7fffffff)%1000000;if(String(value).padStart(6,'0')===String(token))return true;}return false;}
function createAuthService({secret,loadUsers,saveUsers,loadSession,saveSession,deleteSession,loadSessionIndex,saveSessionIndex,persistent=()=>sharedCache.isSharedConfigured()}={}){
 const signingSecret=secret||process.env.AUTH_SECRET;
 function assertSigningSecret(){if(!signingSecret||String(signingSecret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');}
 const load=loadUsers||(()=>sharedCache.get(USERS_KEY));
 const save=saveUsers||((users)=>sharedCache.set(USERS_KEY,users,31536000,31536000));
 const readSession=loadSession||((sid)=>sharedCache.get(SESSION_PREFIX+sid));
 const writeSession=saveSession||((sid,record)=>sharedCache.set(SESSION_PREFIX+sid,record,SESSION_TTL,SESSION_TTL));
 const removeSession=deleteSession||((sid)=>sharedCache.set(SESSION_PREFIX+sid,{revoked:true,revokedAt:new Date().toISOString()},SESSION_TTL,SESSION_TTL));
 const readSessionIndex=loadSessionIndex||((userId)=>sharedCache.get(SESSION_INDEX_PREFIX+userId));
 const writeSessionIndex=saveSessionIndex||((userId,ids)=>sharedCache.set(SESSION_INDEX_PREFIX+userId,ids,SESSION_TTL,SESSION_TTL));
 async function getUsers(){const users=await load();return users&&typeof users==='object'&&!Array.isArray(users)?users:{};}
 async function saveUserMap(users){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for account changes.');if(await save(users)===false)fail('PERSISTENT_STORAGE_FAILED','Account data could not be persisted.');}
 async function issueSession(user,role){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for secure sessions.');
  const sid=crypto.randomUUID(),now=new Date().toISOString();
  const session={sid,userId:String(user.id||'admin'),email:user.email,role,createdAt:now,lastSeenAt:now,expiresAt:new Date(Date.now()+SESSION_TTL*1000).toISOString(),mfaVerified:true};
  if(await writeSession(sid,session)===false)fail('SESSION_STORAGE_FAILED','Could not create a persistent session.');
  const indexKey=SESSION_INDEX_PREFIX+session.userId;
  const current=await sharedCache.get(indexKey);
  const sessionIds=[sid,...(Array.isArray(current)?current:[])].slice(0,30);
  if(await sharedCache.set(indexKey,sessionIds,SESSION_TTL,SESSION_TTL)===false){await removeSession(sid);fail('SESSION_STORAGE_FAILED','Could not persist the session index.');}
  const token=createToken({sub:session.userId,email:session.email,role,type:'api',sid},signingSecret,ACCESS_TTL);
  return {user:{id:session.userId,email:session.email,role},token,tokenType:'Bearer',expiresIn:ACCESS_TTL,session:{id:sid,expiresAt:session.expiresAt}};
 }
 async function register({email,password}={}){
  assertSigningSecret();
  const normalizedEmail=normalizeEmail(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))fail('INVALID_EMAIL','A valid email is required.');
  if(typeof password!=='string'||password.length<8)fail('INVALID_PASSWORD','Password must contain at least 8 characters.');
  const users=await getUsers();if(users[normalizedEmail])fail('USER_EXISTS','An account with this email already exists.');
  const user={id:crypto.randomUUID(),email:normalizedEmail,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString()};
  users[normalizedEmail]=user;await saveUserMap(users);return issueSession(user,'USER');
 }
 async function login({email,password,otp}={}){
  assertSigningSecret();
  const normalizedEmail=normalizeEmail(email),users=await getUsers(),user=users[normalizedEmail];
  if(!user||user.status&&user.status!=='active'||!verifyPassword(password,user.passwordHash))fail('INVALID_CREDENTIALS','Invalid email or password.');
  if(user.mfaEnabled&&(!user.mfaSecret||!verifyTotp(user.mfaSecret,otp)))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession(user,user.role||'USER');
 }
 async function adminLogin({email,password,otp}={}){
  assertSigningSecret();
  const adminEmail=normalizeEmail(process.env.ADMIN_EMAIL),configuredHash=process.env.ADMIN_PASSWORD_HASH,configuredPassword=process.env.ADMIN_PASSWORD,totpSecret=process.env.ADMIN_TOTP_SECRET;
  if(!adminEmail||(!configuredHash&&!configuredPassword))fail('ADMIN_NOT_CONFIGURED','Admin credentials are not configured.');
  if(!totpSecret)fail('ADMIN_MFA_NOT_CONFIGURED','Set ADMIN_TOTP_SECRET before enabling administrator sign-in.');
  if(normalizeEmail(email)!==adminEmail)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  const valid=configuredHash?verifyPassword(password,configuredHash):password===configuredPassword;
  if(!valid)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  if(!verifyTotp(totpSecret,otp))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession({id:'admin',email:adminEmail},'OWNER');
 }
 function authenticate(token){const payload=verifyToken(token,signingSecret);if(payload.type!=='api')fail('INVALID_TOKEN','Invalid API token.');return payload;}
 async function isSessionActive(sid){if(!sid)return false;const session=await readSession(sid);if(!session||session.sid!==sid||session.revoked||Date.parse(session.expiresAt)<=Date.now())return false;if(session.userId!=='admin'){const users=await getUsers();const user=Object.values(users).find(row=>row?.id===session.userId);if(!user||(user.status&&user.status!=='active')||String(user.role||'USER').toUpperCase()!==String(session.role||'USER').toUpperCase())return false;}return true;}
 async function revokeSession(sid){if(!sid)return false;if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session revocation.');const session=await readSession(sid);if(!session||session.revoked)return false;const result=await removeSession(sid);if(result===false)fail('SESSION_STORAGE_FAILED','Could not revoke session.');return true;}
 async function listSessions(userId){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session management.');const ids=await readSessionIndex(userId);const sessions=[];for(const sid of Array.isArray(ids)?ids:[]){const session=await readSession(sid);if(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now())sessions.push({id:sid,createdAt:session.createdAt,lastSeenAt:session.lastSeenAt,expiresAt:session.expiresAt,email:session.email});}return sessions;}
 async function revokeUserSessions(userId){const sessions=await listSessions(userId);let revoked=0;for(const session of sessions){if(await revokeSession(session.id))revoked++;}return{revoked};}
 return {register,login,adminLogin,authenticate,isSessionActive,revokeSession,listSessions,revokeUserSessions,createToken:(payload,ttl)=>createToken(payload,signingSecret,ttl),verifyToken:(token)=>verifyToken(token,signingSecret),verifyTotp};
}
module.exports={createAuthService,hashPassword,verifyPassword,createToken,verifyToken,verifyTotp};
+iterations+'
function createToken(payload,secret,expiresInSeconds=ACCESS_TTL){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const h=base64url(JSON.stringify({alg:'HS256',typ:'JWT'}));const b=base64url(JSON.stringify({...payload,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+expiresInSeconds}));const sig=crypto.createHmac('sha256',secret).update(h+'.'+b).digest('base64url');return h+'.'+b+'.'+sig;}
function verifyToken(token,secret){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const parts=String(token||'').split('.');if(parts.length!==3)fail('INVALID_TOKEN','Invalid access token.');const [h,b,s]=parts;const expected=crypto.createHmac('sha256',secret).update(h+'.'+b).digest();let actual;try{actual=Buffer.from(s,'base64url');}catch{fail('INVALID_TOKEN','Invalid access token.');}if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('INVALID_TOKEN','Invalid access token.');let payload;try{payload=JSON.parse(fromBase64url(b).toString('utf8'));}catch{fail('INVALID_TOKEN','Invalid access token.');}if(!payload.exp||payload.exp<=Math.floor(Date.now()/1000))fail('TOKEN_EXPIRED','Access token has expired.');return payload;}
function normalizeEmail(email){return String(email||'').trim().toLowerCase();}
function base32Decode(input){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',out=[];for(const c of String(input||'').replace(/=+$/,'').toUpperCase()){const v=alphabet.indexOf(c);if(v<0)fail('INVALID_MFA_SECRET','Invalid MFA secret.');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(out);}
function verifyTotp(secret,token,now=Date.now()){if(!/^\d{6}$/.test(String(token||'')))return false;let key;try{key=base32Decode(secret);}catch{return false;}const counter=Math.floor(now/30000);for(let drift=-1;drift<=1;drift++){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter+drift));const h=crypto.createHmac('sha1',key).update(buf).digest();const offset=h[h.length-1]&15;const value=(h.readUInt32BE(offset)&0x7fffffff)%1000000;if(String(value).padStart(6,'0')===String(token))return true;}return false;}
function createAuthService({secret,loadUsers,saveUsers,loadSession,saveSession,deleteSession,persistent=()=>sharedCache.isSharedConfigured()}={}){
 const signingSecret=secret||process.env.AUTH_SECRET;
 const load=loadUsers||(()=>sharedCache.get(USERS_KEY));
 const save=saveUsers||((users)=>sharedCache.set(USERS_KEY,users,31536000,31536000));
 const readSession=loadSession||((sid)=>sharedCache.get(SESSION_PREFIX+sid));
 const writeSession=saveSession||((sid,record)=>sharedCache.set(SESSION_PREFIX+sid,record,SESSION_TTL,SESSION_TTL));
 const removeSession=deleteSession||((sid)=>sharedCache.set(SESSION_PREFIX+sid,{revoked:true,revokedAt:new Date().toISOString()},SESSION_TTL,SESSION_TTL));
 async function getUsers(){const users=await load();return users&&typeof users==='object'&&!Array.isArray(users)?users:{};}
 async function saveUserMap(users){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for account changes.');if(await save(users)===false)fail('PERSISTENT_STORAGE_FAILED','Account data could not be persisted.');}
 async function issueSession(user,role){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for secure sessions.');
  const sid=crypto.randomUUID(),now=new Date().toISOString();
  const session={sid,userId:String(user.id||'admin'),email:user.email,role,createdAt:now,lastSeenAt:now,expiresAt:new Date(Date.now()+SESSION_TTL*1000).toISOString(),mfaVerified:true};
  if(await writeSession(sid,session)===false)fail('SESSION_STORAGE_FAILED','Could not create a persistent session.');
  const indexKey=SESSION_INDEX_PREFIX+session.userId;
  const current=await sharedCache.get(indexKey);
  const sessionIds=[sid,...(Array.isArray(current)?current:[])].slice(0,30);
  if(await sharedCache.set(indexKey,sessionIds,SESSION_TTL,SESSION_TTL)===false){await removeSession(sid);fail('SESSION_STORAGE_FAILED','Could not persist the session index.');}
  const token=createToken({sub:session.userId,email:session.email,role,type:'api',sid},signingSecret,ACCESS_TTL);
  return {user:{id:session.userId,email:session.email,role},token,tokenType:'Bearer',expiresIn:ACCESS_TTL,session:{id:sid,expiresAt:session.expiresAt}};
 }
 async function register({email,password}={}){
  const normalizedEmail=normalizeEmail(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))fail('INVALID_EMAIL','A valid email is required.');
  if(typeof password!=='string'||password.length<12)fail('INVALID_PASSWORD','Password must contain at least 12 characters.');
  const users=await getUsers();if(users[normalizedEmail])fail('USER_EXISTS','An account with this email already exists.');
  const user={id:crypto.randomUUID(),email:normalizedEmail,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString()};
  users[normalizedEmail]=user;await saveUserMap(users);return issueSession(user,'USER');
 }
 async function login({email,password,otp}={}){
  const normalizedEmail=normalizeEmail(email),users=await getUsers(),user=users[normalizedEmail];
  if(!user||user.status&&user.status!=='active'||!verifyPassword(password,user.passwordHash))fail('INVALID_CREDENTIALS','Invalid email or password.');
  if(user.mfaEnabled&&(!user.mfaSecret||!verifyTotp(user.mfaSecret,otp)))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession(user,user.role||'USER');
 }
 async function adminLogin({email,password,otp}={}){
  const adminEmail=normalizeEmail(process.env.ADMIN_EMAIL),configuredHash=process.env.ADMIN_PASSWORD_HASH,configuredPassword=process.env.ADMIN_PASSWORD,totpSecret=process.env.ADMIN_TOTP_SECRET;
  if(!adminEmail||(!configuredHash&&!configuredPassword))fail('ADMIN_NOT_CONFIGURED','Admin credentials are not configured.');
  if(!totpSecret)fail('ADMIN_MFA_NOT_CONFIGURED','Set ADMIN_TOTP_SECRET before enabling administrator sign-in.');
  if(normalizeEmail(email)!==adminEmail)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  const valid=configuredHash?verifyPassword(password,configuredHash):password===configuredPassword;
  if(!valid)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  if(!verifyTotp(totpSecret,otp))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession({id:'admin',email:adminEmail},'OWNER');
 }
 function authenticate(token){const payload=verifyToken(token,signingSecret);if(payload.type!=='api')fail('INVALID_TOKEN','Invalid API token.');return payload;}
 async function isSessionActive(sid){if(!sid)return false;const session=await readSession(sid);return Boolean(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now());}
 async function revokeSession(sid){if(!sid)return false;if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session revocation.');const session=await readSession(sid);if(!session||session.revoked)return false;const result=await removeSession(sid);if(result===false)fail('SESSION_STORAGE_FAILED','Could not revoke session.');return true;}
 async function listSessions(userId){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session management.');const ids=await sharedCache.get(SESSION_INDEX_PREFIX+userId);const sessions=[];for(const sid of Array.isArray(ids)?ids:[]){const session=await readSession(sid);if(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now())sessions.push({id:sid,createdAt:session.createdAt,lastSeenAt:session.lastSeenAt,expiresAt:session.expiresAt,email:session.email});}return sessions;}
 async function revokeUserSessions(userId){const sessions=await listSessions(userId);let revoked=0;for(const session of sessions){if(await revokeSession(session.id))revoked++;}return{revoked};}
 return {register,login,adminLogin,authenticate,isSessionActive,revokeSession,listSessions,revokeUserSessions,createToken:(payload,ttl)=>createToken(payload,signingSecret,ttl),verifyToken:(token)=>verifyToken(token,signingSecret),verifyTotp};
}
module.exports={createAuthService,hashPassword,verifyPassword,createToken,verifyToken,verifyTotp};
+salt+'
function createToken(payload,secret,expiresInSeconds=ACCESS_TTL){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const h=base64url(JSON.stringify({alg:'HS256',typ:'JWT'}));const b=base64url(JSON.stringify({...payload,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+expiresInSeconds}));const sig=crypto.createHmac('sha256',secret).update(h+'.'+b).digest('base64url');return h+'.'+b+'.'+sig;}
function verifyToken(token,secret){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const parts=String(token||'').split('.');if(parts.length!==3)fail('INVALID_TOKEN','Invalid access token.');const [h,b,s]=parts;const expected=crypto.createHmac('sha256',secret).update(h+'.'+b).digest();let actual;try{actual=Buffer.from(s,'base64url');}catch{fail('INVALID_TOKEN','Invalid access token.');}if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('INVALID_TOKEN','Invalid access token.');let payload;try{payload=JSON.parse(fromBase64url(b).toString('utf8'));}catch{fail('INVALID_TOKEN','Invalid access token.');}if(!payload.exp||payload.exp<=Math.floor(Date.now()/1000))fail('TOKEN_EXPIRED','Access token has expired.');return payload;}
function normalizeEmail(email){return String(email||'').trim().toLowerCase();}
function base32Decode(input){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',out=[];for(const c of String(input||'').replace(/=+$/,'').toUpperCase()){const v=alphabet.indexOf(c);if(v<0)fail('INVALID_MFA_SECRET','Invalid MFA secret.');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(out);}
function verifyTotp(secret,token,now=Date.now()){if(!/^\d{6}$/.test(String(token||'')))return false;let key;try{key=base32Decode(secret);}catch{return false;}const counter=Math.floor(now/30000);for(let drift=-1;drift<=1;drift++){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter+drift));const h=crypto.createHmac('sha1',key).update(buf).digest();const offset=h[h.length-1]&15;const value=(h.readUInt32BE(offset)&0x7fffffff)%1000000;if(String(value).padStart(6,'0')===String(token))return true;}return false;}
function createAuthService({secret,loadUsers,saveUsers,loadSession,saveSession,deleteSession,persistent=()=>sharedCache.isSharedConfigured()}={}){
 const signingSecret=secret||process.env.AUTH_SECRET;
 const load=loadUsers||(()=>sharedCache.get(USERS_KEY));
 const save=saveUsers||((users)=>sharedCache.set(USERS_KEY,users,31536000,31536000));
 const readSession=loadSession||((sid)=>sharedCache.get(SESSION_PREFIX+sid));
 const writeSession=saveSession||((sid,record)=>sharedCache.set(SESSION_PREFIX+sid,record,SESSION_TTL,SESSION_TTL));
 const removeSession=deleteSession||((sid)=>sharedCache.set(SESSION_PREFIX+sid,{revoked:true,revokedAt:new Date().toISOString()},SESSION_TTL,SESSION_TTL));
 async function getUsers(){const users=await load();return users&&typeof users==='object'&&!Array.isArray(users)?users:{};}
 async function saveUserMap(users){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for account changes.');if(await save(users)===false)fail('PERSISTENT_STORAGE_FAILED','Account data could not be persisted.');}
 async function issueSession(user,role){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for secure sessions.');
  const sid=crypto.randomUUID(),now=new Date().toISOString();
  const session={sid,userId:String(user.id||'admin'),email:user.email,role,createdAt:now,lastSeenAt:now,expiresAt:new Date(Date.now()+SESSION_TTL*1000).toISOString(),mfaVerified:true};
  if(await writeSession(sid,session)===false)fail('SESSION_STORAGE_FAILED','Could not create a persistent session.');
  const indexKey=SESSION_INDEX_PREFIX+session.userId;
  const current=await sharedCache.get(indexKey);
  const sessionIds=[sid,...(Array.isArray(current)?current:[])].slice(0,30);
  if(await sharedCache.set(indexKey,sessionIds,SESSION_TTL,SESSION_TTL)===false){await removeSession(sid);fail('SESSION_STORAGE_FAILED','Could not persist the session index.');}
  const token=createToken({sub:session.userId,email:session.email,role,type:'api',sid},signingSecret,ACCESS_TTL);
  return {user:{id:session.userId,email:session.email,role},token,tokenType:'Bearer',expiresIn:ACCESS_TTL,session:{id:sid,expiresAt:session.expiresAt}};
 }
 async function register({email,password}={}){
  const normalizedEmail=normalizeEmail(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))fail('INVALID_EMAIL','A valid email is required.');
  if(typeof password!=='string'||password.length<12)fail('INVALID_PASSWORD','Password must contain at least 12 characters.');
  const users=await getUsers();if(users[normalizedEmail])fail('USER_EXISTS','An account with this email already exists.');
  const user={id:crypto.randomUUID(),email:normalizedEmail,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString()};
  users[normalizedEmail]=user;await saveUserMap(users);return issueSession(user,'USER');
 }
 async function login({email,password,otp}={}){
  const normalizedEmail=normalizeEmail(email),users=await getUsers(),user=users[normalizedEmail];
  if(!user||user.status&&user.status!=='active'||!verifyPassword(password,user.passwordHash))fail('INVALID_CREDENTIALS','Invalid email or password.');
  if(user.mfaEnabled&&(!user.mfaSecret||!verifyTotp(user.mfaSecret,otp)))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession(user,user.role||'USER');
 }
 async function adminLogin({email,password,otp}={}){
  const adminEmail=normalizeEmail(process.env.ADMIN_EMAIL),configuredHash=process.env.ADMIN_PASSWORD_HASH,configuredPassword=process.env.ADMIN_PASSWORD,totpSecret=process.env.ADMIN_TOTP_SECRET;
  if(!adminEmail||(!configuredHash&&!configuredPassword))fail('ADMIN_NOT_CONFIGURED','Admin credentials are not configured.');
  if(!totpSecret)fail('ADMIN_MFA_NOT_CONFIGURED','Set ADMIN_TOTP_SECRET before enabling administrator sign-in.');
  if(normalizeEmail(email)!==adminEmail)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  const valid=configuredHash?verifyPassword(password,configuredHash):password===configuredPassword;
  if(!valid)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  if(!verifyTotp(totpSecret,otp))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession({id:'admin',email:adminEmail},'OWNER');
 }
 function authenticate(token){const payload=verifyToken(token,signingSecret);if(payload.type!=='api')fail('INVALID_TOKEN','Invalid API token.');return payload;}
 async function isSessionActive(sid){if(!sid)return false;const session=await readSession(sid);return Boolean(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now());}
 async function revokeSession(sid){if(!sid)return false;if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session revocation.');const session=await readSession(sid);if(!session||session.revoked)return false;const result=await removeSession(sid);if(result===false)fail('SESSION_STORAGE_FAILED','Could not revoke session.');return true;}
 async function listSessions(userId){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session management.');const ids=await sharedCache.get(SESSION_INDEX_PREFIX+userId);const sessions=[];for(const sid of Array.isArray(ids)?ids:[]){const session=await readSession(sid);if(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now())sessions.push({id:sid,createdAt:session.createdAt,lastSeenAt:session.lastSeenAt,expiresAt:session.expiresAt,email:session.email});}return sessions;}
 async function revokeUserSessions(userId){const sessions=await listSessions(userId);let revoked=0;for(const session of sessions){if(await revokeSession(session.id))revoked++;}return{revoked};}
 return {register,login,adminLogin,authenticate,isSessionActive,revokeSession,listSessions,revokeUserSessions,createToken:(payload,ttl)=>createToken(payload,signingSecret,ttl),verifyToken:(token)=>verifyToken(token,signingSecret),verifyTotp};
}
module.exports={createAuthService,hashPassword,verifyPassword,createToken,verifyToken,verifyTotp};
+hash;}
function verifyPassword(password,encoded){const parts=String(encoded||'').split('
function createToken(payload,secret,expiresInSeconds=ACCESS_TTL){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const h=base64url(JSON.stringify({alg:'HS256',typ:'JWT'}));const b=base64url(JSON.stringify({...payload,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+expiresInSeconds}));const sig=crypto.createHmac('sha256',secret).update(h+'.'+b).digest('base64url');return h+'.'+b+'.'+sig;}
function verifyToken(token,secret){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const parts=String(token||'').split('.');if(parts.length!==3)fail('INVALID_TOKEN','Invalid access token.');const [h,b,s]=parts;const expected=crypto.createHmac('sha256',secret).update(h+'.'+b).digest();let actual;try{actual=Buffer.from(s,'base64url');}catch{fail('INVALID_TOKEN','Invalid access token.');}if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('INVALID_TOKEN','Invalid access token.');let payload;try{payload=JSON.parse(fromBase64url(b).toString('utf8'));}catch{fail('INVALID_TOKEN','Invalid access token.');}if(!payload.exp||payload.exp<=Math.floor(Date.now()/1000))fail('TOKEN_EXPIRED','Access token has expired.');return payload;}
function normalizeEmail(email){return String(email||'').trim().toLowerCase();}
function base32Decode(input){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',out=[];for(const c of String(input||'').replace(/=+$/,'').toUpperCase()){const v=alphabet.indexOf(c);if(v<0)fail('INVALID_MFA_SECRET','Invalid MFA secret.');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(out);}
function verifyTotp(secret,token,now=Date.now()){if(!/^\d{6}$/.test(String(token||'')))return false;let key;try{key=base32Decode(secret);}catch{return false;}const counter=Math.floor(now/30000);for(let drift=-1;drift<=1;drift++){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter+drift));const h=crypto.createHmac('sha1',key).update(buf).digest();const offset=h[h.length-1]&15;const value=(h.readUInt32BE(offset)&0x7fffffff)%1000000;if(String(value).padStart(6,'0')===String(token))return true;}return false;}
function createAuthService({secret,loadUsers,saveUsers,loadSession,saveSession,deleteSession,persistent=()=>sharedCache.isSharedConfigured()}={}){
 const signingSecret=secret||process.env.AUTH_SECRET;
 const load=loadUsers||(()=>sharedCache.get(USERS_KEY));
 const save=saveUsers||((users)=>sharedCache.set(USERS_KEY,users,31536000,31536000));
 const readSession=loadSession||((sid)=>sharedCache.get(SESSION_PREFIX+sid));
 const writeSession=saveSession||((sid,record)=>sharedCache.set(SESSION_PREFIX+sid,record,SESSION_TTL,SESSION_TTL));
 const removeSession=deleteSession||((sid)=>sharedCache.set(SESSION_PREFIX+sid,{revoked:true,revokedAt:new Date().toISOString()},SESSION_TTL,SESSION_TTL));
 async function getUsers(){const users=await load();return users&&typeof users==='object'&&!Array.isArray(users)?users:{};}
 async function saveUserMap(users){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for account changes.');if(await save(users)===false)fail('PERSISTENT_STORAGE_FAILED','Account data could not be persisted.');}
 async function issueSession(user,role){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for secure sessions.');
  const sid=crypto.randomUUID(),now=new Date().toISOString();
  const session={sid,userId:String(user.id||'admin'),email:user.email,role,createdAt:now,lastSeenAt:now,expiresAt:new Date(Date.now()+SESSION_TTL*1000).toISOString(),mfaVerified:true};
  if(await writeSession(sid,session)===false)fail('SESSION_STORAGE_FAILED','Could not create a persistent session.');
  const indexKey=SESSION_INDEX_PREFIX+session.userId;
  const current=await sharedCache.get(indexKey);
  const sessionIds=[sid,...(Array.isArray(current)?current:[])].slice(0,30);
  if(await sharedCache.set(indexKey,sessionIds,SESSION_TTL,SESSION_TTL)===false){await removeSession(sid);fail('SESSION_STORAGE_FAILED','Could not persist the session index.');}
  const token=createToken({sub:session.userId,email:session.email,role,type:'api',sid},signingSecret,ACCESS_TTL);
  return {user:{id:session.userId,email:session.email,role},token,tokenType:'Bearer',expiresIn:ACCESS_TTL,session:{id:sid,expiresAt:session.expiresAt}};
 }
 async function register({email,password}={}){
  const normalizedEmail=normalizeEmail(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))fail('INVALID_EMAIL','A valid email is required.');
  if(typeof password!=='string'||password.length<12)fail('INVALID_PASSWORD','Password must contain at least 12 characters.');
  const users=await getUsers();if(users[normalizedEmail])fail('USER_EXISTS','An account with this email already exists.');
  const user={id:crypto.randomUUID(),email:normalizedEmail,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString()};
  users[normalizedEmail]=user;await saveUserMap(users);return issueSession(user,'USER');
 }
 async function login({email,password,otp}={}){
  const normalizedEmail=normalizeEmail(email),users=await getUsers(),user=users[normalizedEmail];
  if(!user||user.status&&user.status!=='active'||!verifyPassword(password,user.passwordHash))fail('INVALID_CREDENTIALS','Invalid email or password.');
  if(user.mfaEnabled&&(!user.mfaSecret||!verifyTotp(user.mfaSecret,otp)))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession(user,user.role||'USER');
 }
 async function adminLogin({email,password,otp}={}){
  const adminEmail=normalizeEmail(process.env.ADMIN_EMAIL),configuredHash=process.env.ADMIN_PASSWORD_HASH,configuredPassword=process.env.ADMIN_PASSWORD,totpSecret=process.env.ADMIN_TOTP_SECRET;
  if(!adminEmail||(!configuredHash&&!configuredPassword))fail('ADMIN_NOT_CONFIGURED','Admin credentials are not configured.');
  if(!totpSecret)fail('ADMIN_MFA_NOT_CONFIGURED','Set ADMIN_TOTP_SECRET before enabling administrator sign-in.');
  if(normalizeEmail(email)!==adminEmail)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  const valid=configuredHash?verifyPassword(password,configuredHash):password===configuredPassword;
  if(!valid)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  if(!verifyTotp(totpSecret,otp))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession({id:'admin',email:adminEmail},'OWNER');
 }
 function authenticate(token){const payload=verifyToken(token,signingSecret);if(payload.type!=='api')fail('INVALID_TOKEN','Invalid API token.');return payload;}
 async function isSessionActive(sid){if(!sid)return false;const session=await readSession(sid);return Boolean(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now());}
 async function revokeSession(sid){if(!sid)return false;if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session revocation.');const session=await readSession(sid);if(!session||session.revoked)return false;const result=await removeSession(sid);if(result===false)fail('SESSION_STORAGE_FAILED','Could not revoke session.');return true;}
 async function listSessions(userId){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session management.');const ids=await sharedCache.get(SESSION_INDEX_PREFIX+userId);const sessions=[];for(const sid of Array.isArray(ids)?ids:[]){const session=await readSession(sid);if(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now())sessions.push({id:sid,createdAt:session.createdAt,lastSeenAt:session.lastSeenAt,expiresAt:session.expiresAt,email:session.email});}return sessions;}
 async function revokeUserSessions(userId){const sessions=await listSessions(userId);let revoked=0;for(const session of sessions){if(await revokeSession(session.id))revoked++;}return{revoked};}
 return {register,login,adminLogin,authenticate,isSessionActive,revokeSession,listSessions,revokeUserSessions,createToken:(payload,ttl)=>createToken(payload,signingSecret,ttl),verifyToken:(token)=>verifyToken(token,signingSecret),verifyTotp};
}
module.exports={createAuthService,hashPassword,verifyPassword,createToken,verifyToken,verifyTotp};
);let iterations,salt,expected;if(parts.length===4&&parts[0]==='pbkdf2'){iterations=Number(parts[1]);salt=parts[2];expected=parts[3];}else if(parts.length===3&&parts[0]==='pbkdf2'){iterations=120000;salt=parts[1];expected=parts[2];}else return false;if(!Number.isInteger(iterations)||iterations<100000||iterations>1000000||!salt||!/^[a-f0-9]{64}$/i.test(expected))return false;const actual=crypto.pbkdf2Sync(password,salt,iterations,32,'sha256').toString('hex');return actual.length===expected.length&&crypto.timingSafeEqual(Buffer.from(actual),Buffer.from(expected));}
function createToken(payload,secret,expiresInSeconds=ACCESS_TTL){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const h=base64url(JSON.stringify({alg:'HS256',typ:'JWT'}));const b=base64url(JSON.stringify({...payload,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+expiresInSeconds}));const sig=crypto.createHmac('sha256',secret).update(h+'.'+b).digest('base64url');return h+'.'+b+'.'+sig;}
function verifyToken(token,secret){if(!secret||String(secret).length<32)fail('AUTH_SECRET_NOT_CONFIGURED','AUTH_SECRET must be configured with at least 32 characters.');const parts=String(token||'').split('.');if(parts.length!==3)fail('INVALID_TOKEN','Invalid access token.');const [h,b,s]=parts;const expected=crypto.createHmac('sha256',secret).update(h+'.'+b).digest();let actual;try{actual=Buffer.from(s,'base64url');}catch{fail('INVALID_TOKEN','Invalid access token.');}if(actual.length!==expected.length||!crypto.timingSafeEqual(actual,expected))fail('INVALID_TOKEN','Invalid access token.');let payload;try{payload=JSON.parse(fromBase64url(b).toString('utf8'));}catch{fail('INVALID_TOKEN','Invalid access token.');}if(!payload.exp||payload.exp<=Math.floor(Date.now()/1000))fail('TOKEN_EXPIRED','Access token has expired.');return payload;}
function normalizeEmail(email){return String(email||'').trim().toLowerCase();}
function base32Decode(input){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='',out=[];for(const c of String(input||'').replace(/=+$/,'').toUpperCase()){const v=alphabet.indexOf(c);if(v<0)fail('INVALID_MFA_SECRET','Invalid MFA secret.');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(out);}
function verifyTotp(secret,token,now=Date.now()){if(!/^\d{6}$/.test(String(token||'')))return false;let key;try{key=base32Decode(secret);}catch{return false;}const counter=Math.floor(now/30000);for(let drift=-1;drift<=1;drift++){const buf=Buffer.alloc(8);buf.writeBigUInt64BE(BigInt(counter+drift));const h=crypto.createHmac('sha1',key).update(buf).digest();const offset=h[h.length-1]&15;const value=(h.readUInt32BE(offset)&0x7fffffff)%1000000;if(String(value).padStart(6,'0')===String(token))return true;}return false;}
function createAuthService({secret,loadUsers,saveUsers,loadSession,saveSession,deleteSession,persistent=()=>sharedCache.isSharedConfigured()}={}){
 const signingSecret=secret||process.env.AUTH_SECRET;
 const load=loadUsers||(()=>sharedCache.get(USERS_KEY));
 const save=saveUsers||((users)=>sharedCache.set(USERS_KEY,users,31536000,31536000));
 const readSession=loadSession||((sid)=>sharedCache.get(SESSION_PREFIX+sid));
 const writeSession=saveSession||((sid,record)=>sharedCache.set(SESSION_PREFIX+sid,record,SESSION_TTL,SESSION_TTL));
 const removeSession=deleteSession||((sid)=>sharedCache.set(SESSION_PREFIX+sid,{revoked:true,revokedAt:new Date().toISOString()},SESSION_TTL,SESSION_TTL));
 async function getUsers(){const users=await load();return users&&typeof users==='object'&&!Array.isArray(users)?users:{};}
 async function saveUserMap(users){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for account changes.');if(await save(users)===false)fail('PERSISTENT_STORAGE_FAILED','Account data could not be persisted.');}
 async function issueSession(user,role){
  if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for secure sessions.');
  const sid=crypto.randomUUID(),now=new Date().toISOString();
  const session={sid,userId:String(user.id||'admin'),email:user.email,role,createdAt:now,lastSeenAt:now,expiresAt:new Date(Date.now()+SESSION_TTL*1000).toISOString(),mfaVerified:true};
  if(await writeSession(sid,session)===false)fail('SESSION_STORAGE_FAILED','Could not create a persistent session.');
  const indexKey=SESSION_INDEX_PREFIX+session.userId;
  const current=await sharedCache.get(indexKey);
  const sessionIds=[sid,...(Array.isArray(current)?current:[])].slice(0,30);
  if(await sharedCache.set(indexKey,sessionIds,SESSION_TTL,SESSION_TTL)===false){await removeSession(sid);fail('SESSION_STORAGE_FAILED','Could not persist the session index.');}
  const token=createToken({sub:session.userId,email:session.email,role,type:'api',sid},signingSecret,ACCESS_TTL);
  return {user:{id:session.userId,email:session.email,role},token,tokenType:'Bearer',expiresIn:ACCESS_TTL,session:{id:sid,expiresAt:session.expiresAt}};
 }
 async function register({email,password}={}){
  const normalizedEmail=normalizeEmail(email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))fail('INVALID_EMAIL','A valid email is required.');
  if(typeof password!=='string'||password.length<12)fail('INVALID_PASSWORD','Password must contain at least 12 characters.');
  const users=await getUsers();if(users[normalizedEmail])fail('USER_EXISTS','An account with this email already exists.');
  const user={id:crypto.randomUUID(),email:normalizedEmail,passwordHash:hashPassword(password),role:'USER',status:'active',createdAt:new Date().toISOString()};
  users[normalizedEmail]=user;await saveUserMap(users);return issueSession(user,'USER');
 }
 async function login({email,password,otp}={}){
  const normalizedEmail=normalizeEmail(email),users=await getUsers(),user=users[normalizedEmail];
  if(!user||user.status&&user.status!=='active'||!verifyPassword(password,user.passwordHash))fail('INVALID_CREDENTIALS','Invalid email or password.');
  if(user.mfaEnabled&&(!user.mfaSecret||!verifyTotp(user.mfaSecret,otp)))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession(user,user.role||'USER');
 }
 async function adminLogin({email,password,otp}={}){
  const adminEmail=normalizeEmail(process.env.ADMIN_EMAIL),configuredHash=process.env.ADMIN_PASSWORD_HASH,configuredPassword=process.env.ADMIN_PASSWORD,totpSecret=process.env.ADMIN_TOTP_SECRET;
  if(!adminEmail||(!configuredHash&&!configuredPassword))fail('ADMIN_NOT_CONFIGURED','Admin credentials are not configured.');
  if(!totpSecret)fail('ADMIN_MFA_NOT_CONFIGURED','Set ADMIN_TOTP_SECRET before enabling administrator sign-in.');
  if(normalizeEmail(email)!==adminEmail)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  const valid=configuredHash?verifyPassword(password,configuredHash):password===configuredPassword;
  if(!valid)fail('INVALID_CREDENTIALS','Invalid admin credentials.');
  if(!verifyTotp(totpSecret,otp))fail('MFA_REQUIRED','A valid authenticator code is required.');
  return issueSession({id:'admin',email:adminEmail},'OWNER');
 }
 function authenticate(token){const payload=verifyToken(token,signingSecret);if(payload.type!=='api')fail('INVALID_TOKEN','Invalid API token.');return payload;}
 async function isSessionActive(sid){if(!sid)return false;const session=await readSession(sid);return Boolean(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now());}
 async function revokeSession(sid){if(!sid)return false;if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session revocation.');const session=await readSession(sid);if(!session||session.revoked)return false;const result=await removeSession(sid);if(result===false)fail('SESSION_STORAGE_FAILED','Could not revoke session.');return true;}
 async function listSessions(userId){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for session management.');const ids=await sharedCache.get(SESSION_INDEX_PREFIX+userId);const sessions=[];for(const sid of Array.isArray(ids)?ids:[]){const session=await readSession(sid);if(session&&session.sid===sid&&!session.revoked&&Date.parse(session.expiresAt)>Date.now())sessions.push({id:sid,createdAt:session.createdAt,lastSeenAt:session.lastSeenAt,expiresAt:session.expiresAt,email:session.email});}return sessions;}
 async function revokeUserSessions(userId){const sessions=await listSessions(userId);let revoked=0;for(const session of sessions){if(await revokeSession(session.id))revoked++;}return{revoked};}
 return {register,login,adminLogin,authenticate,isSessionActive,revokeSession,listSessions,revokeUserSessions,createToken:(payload,ttl)=>createToken(payload,signingSecret,ttl),verifyToken:(token)=>verifyToken(token,signingSecret),verifyTotp};
}
module.exports={createAuthService,hashPassword,verifyPassword,createToken,verifyToken,verifyTotp};
