'use strict';

const crypto = require('crypto');
const sharedCache = require('./sharedCache');

const PLANS_KEY = 'goalvibe:marketplace:plans:v1';
const SUBSCRIPTIONS_KEY = 'goalvibe:marketplace:subscriptions:v1';
const KEYS_KEY = 'goalvibe:marketplace:api-keys:v1';
const UPGRADE_REQUESTS_KEY = 'goalvibe:marketplace:upgrade-requests:v1';
const DEFAULT_PLANS = [
  { id:'free', name:'Free Developer', price:0, currency:'USD', interval:'lifetime', durationDays:0, dailyQuota:250, requestsPerMinute:10, maxApiKeys:1, scopes:['sports.read','fixtures.read','teams.read','players.read','standings.read','events.read','statistics.read','lineups.read'], sports:['*'], aiPredictions:false, aiPredictionQuota:0, active:true, features:['One API key','250 requests per day','Multi-sport API playground','Community support'] },
  { id:'pro-monthly', name:'Developer Pro', price:19, currency:'USD', interval:'monthly', durationDays:30, dailyQuota:25000, requestsPerMinute:120, maxApiKeys:5, scopes:['sports.*'], sports:['*'], aiPredictions:true, aiPredictionQuota:100, active:true, features:['All available sports and endpoints','25,000 requests per day','100 AI predictions per month','5 API keys'] },
  { id:'pro-yearly', name:'Developer Pro Yearly', price:190, currency:'USD', interval:'yearly', durationDays:365, dailyQuota:25000, requestsPerMinute:120, maxApiKeys:5, scopes:['sports.*'], sports:['*'], aiPredictions:true, aiPredictionQuota:1200, active:true, features:['All available sports and endpoints','25,000 requests per day','1,200 AI predictions per year','5 API keys'] }
];
function fail(code,message){throw Object.assign(new Error(message),{code});}
function cleanPlan(input, existing={}) {
  const name=String(input.name??existing.name??'').trim();
  if(!name||name.length>80) fail('INVALID_PLAN','Plan name is required (maximum 80 characters).');
  const id=String(input.id??existing.id??name.toLowerCase().replace(/[^a-z0-9]+/g,'-')).toLowerCase();
  if(!/^[a-z0-9][a-z0-9-]{1,49}$/.test(id)) fail('INVALID_PLAN','Plan ID must be 2–50 lowercase letters, numbers or hyphens.');
  const price=Number(input.price??existing.price??0),dailyQuota=Number(input.dailyQuota??existing.dailyQuota??250);
  const requestsPerMinute=Number(input.requestsPerMinute??existing.requestsPerMinute??10);
  const maxApiKeys=Number(input.maxApiKeys??existing.maxApiKeys??1);
  const aiPredictionQuota=Number(input.aiPredictionQuota??existing.aiPredictionQuota??0);
  const durationDays=Number(input.durationDays??existing.durationDays??0);
  if(!Number.isFinite(price)||price<0||!Number.isInteger(dailyQuota)||dailyQuota<1||dailyQuota>10000000||!Number.isInteger(requestsPerMinute)||requestsPerMinute<1||requestsPerMinute>10000||!Number.isInteger(maxApiKeys)||maxApiKeys<1||maxApiKeys>100||!Number.isInteger(aiPredictionQuota)||aiPredictionQuota<0||aiPredictionQuota>1000000||!Number.isInteger(durationDays)||durationDays<0||durationDays>3650) fail('INVALID_PLAN','Plan price, limits or duration are invalid.');
  const interval=String(input.interval??existing.interval??'monthly').toLowerCase();
  if(!['lifetime','live','monthly','yearly','custom'].includes(interval)) fail('INVALID_PLAN','Interval must be lifetime, monthly, yearly, custom or live (legacy lifetime alias).');
  const scopes=Array.isArray(input.scopes??existing.scopes)?[...new Set((input.scopes??existing.scopes).map(String))]:['sports.read'];
  const sports=Array.isArray(input.sports??existing.sports)?[...new Set((input.sports??existing.sports).map(s=>String(s).toLowerCase()))]:['football'];
  const features=Array.isArray(input.features??existing.features)?(input.features??existing.features).map(String).slice(0,30):[];
  return {id,name,description:String(input.description??existing.description??'').slice(0,400),price,currency:String(input.currency??existing.currency??'USD').toUpperCase(),interval,durationDays,dailyQuota,requestsPerMinute,maxApiKeys,scopes,sports,aiPredictions:Boolean(input.aiPredictions??existing.aiPredictions),aiPredictionQuota,features,active:Boolean(input.active??existing.active??true),updatedAt:new Date().toISOString()};
}
function createApiMarketplace({load=key=>sharedCache.get(key),save=(key,value)=>sharedCache.set(key,value,31536000,31536000),persistent=()=>sharedCache.isSharedConfigured(),increment=(key,ttl)=>sharedCache.increment(key,ttl)}={}) {
  async function read(key, fallback){const value=await load(key);return value??fallback;}
  async function write(key,value){if(!persistent())fail('PERSISTENT_STORAGE_REQUIRED','Redis-backed persistent storage is required for API marketplace changes.');if(await save(key,value)===false)fail('PERSISTENT_STORAGE_FAILED','Marketplace data could not be persisted.');}
  async function plans(){const rows=await read(PLANS_KEY,null);return Array.isArray(rows)?rows:DEFAULT_PLANS;}
  async function listPlans({includeInactive=false}={}){return (await plans()).filter(p=>includeInactive||p.active);}
  async function savePlan(input){const rows=await plans(),plan=cleanPlan(input,rows.find(p=>p.id===input.id));const idx=rows.findIndex(p=>p.id===plan.id);if(idx>=0)rows[idx]=plan;else rows.push(plan);await write(PLANS_KEY,rows);return plan;}
  async function deletePlan(id){if(id==='free')fail('DEFAULT_PLAN_PROTECTED','The Free plan cannot be deleted.');const rows=await plans(),next=rows.filter(p=>p.id!==id);if(next.length===rows.length)fail('PLAN_NOT_FOUND','Plan was not found.');await write(PLANS_KEY,next);return{id,deleted:true};}
  async function subscriptions(){return await read(SUBSCRIPTIONS_KEY,{});}
  async function getSubscription(userId){const all=await subscriptions(),sub=all[userId]||{userId,planId:'free',status:'active',startsAt:new Date(0).toISOString(),expiresAt:null,source:'default'};if(sub.expiresAt&&Date.parse(sub.expiresAt)<=Date.now())return{...sub,status:'expired'};return sub;}
  async function assignSubscription({userId,planId,durationDays,startsAt,notes},actor={}) {
    if(!userId||!planId)fail('INVALID_SUBSCRIPTION','userId and planId are required.');
    const plan=(await plans()).find(p=>p.id===planId&&p.active);if(!plan)fail('PLAN_NOT_FOUND','An active plan with that ID was not found.');
    const start=startsAt?new Date(startsAt):new Date();if(!Number.isFinite(start.getTime()))fail('INVALID_SUBSCRIPTION','Start date is invalid.');
    const lifetime=['lifetime','live'].includes(plan.interval)&&durationDays===undefined;
    const days=durationDays===undefined?(lifetime?0:plan.durationDays):Number(durationDays);
    if(!Number.isInteger(days)||days<0||days>3650||(days===0&&!lifetime))fail('INVALID_SUBSCRIPTION','Access duration must be 1–3650 days, or lifetime for a lifetime plan.');
    const expires=days?new Date(start.getTime()+days*86400000):null;
    const all=await subscriptions(),sub={userId,planId,status:'active',startsAt:start.toISOString(),expiresAt:expires?expires.toISOString():null,durationDays:days,notes:String(notes||'').slice(0,500),assignedBy:String(actor.email||actor.sub||'admin'),updatedAt:new Date().toISOString()};
    all[userId]=sub;await write(SUBSCRIPTIONS_KEY,all);return sub;
  }
  async function createKey(userId,{name='My API key'}={}) {
    const sub=await getSubscription(userId);if(sub.status!=='active')fail('SUBSCRIPTION_INACTIVE','Your subscription is not active.');
    const plan=(await plans()).find(p=>p.id===sub.planId);if(!plan||!plan.active)fail('PLAN_INACTIVE','Your plan is unavailable.');
    const rows=await read(KEYS_KEY,[]),owned=rows.filter(k=>k.userId===userId&&k.status==='active');
    if(owned.length>=plan.maxApiKeys)fail('API_KEY_LIMIT','Your plan has reached its active API key limit.');
    const secret='gv_live_'+crypto.randomBytes(32).toString('base64url'),id=crypto.randomUUID();
    const record={id,userId,name:String(name).trim().slice(0,80)||'My API key',secretHash:crypto.createHash('sha256').update(secret).digest('hex'),lastFour:secret.slice(-4),status:'active',planId:plan.id,scopes:plan.scopes,dailyQuota:plan.dailyQuota,requestsPerMinute:plan.requestsPerMinute,sports:plan.sports,createdAt:new Date().toISOString(),expiresAt:sub.expiresAt||null};
    rows.push(record);await write(KEYS_KEY,rows);return{key:{id,name:record.name,lastFour:record.lastFour,status:record.status,planId:record.planId,createdAt:record.createdAt,expiresAt:record.expiresAt},secret};
  }
  async function listKeys(userId){const sub=await getSubscription(userId);return(await read(KEYS_KEY,[])).filter(k=>k.userId===userId).map(({secretHash,...k})=>({...k,planId:sub.planId,expiresAt:sub.expiresAt}));}
  async function revokeKey(userId,id){const rows=await read(KEYS_KEY,[]),idx=rows.findIndex(k=>k.id===id&&k.userId===userId);if(idx<0)fail('API_KEY_NOT_FOUND','API key was not found.');rows[idx]={...rows[idx],status:'revoked',revokedAt:new Date().toISOString()};await write(KEYS_KEY,rows);return{id,revoked:true};}
  async function authenticateKey(secret){
    if(!secret||typeof secret!=='string')return null;
    const hash=crypto.createHash('sha256').update(secret).digest('hex'),rows=await read(KEYS_KEY,[]);
    const key=rows.find(k=>k.secretHash&&k.status==='active'&&k.secretHash.length===hash.length&&crypto.timingSafeEqual(Buffer.from(k.secretHash),Buffer.from(hash)));
    if(!key)return null;
    const sub=await getSubscription(key.userId);if(sub.status!=='active')return null;
    if(sub.expiresAt&&Date.parse(sub.expiresAt)<=Date.now())return null;
    const plan=(await plans()).find(p=>p.id===sub.planId&&p.active);if(!plan)return null;
    const day=new Date().toISOString().slice(0,10),count=await increment('goalvibe:marketplace:usage:'+key.id+':'+day,86400);
    if(count===null)fail('API_QUOTA_STORE_UNAVAILABLE','API quota storage is unavailable.');
    if(count>plan.dailyQuota)fail('API_QUOTA_EXCEEDED','Daily API request quota exceeded.');
    const minuteKey='goalvibe:marketplace:rate:'+key.id+':'+Math.floor(Date.now()/60000),minuteCount=await increment(minuteKey,60);
    if(minuteCount===null)fail('API_QUOTA_STORE_UNAVAILABLE','API rate-limit storage is unavailable.');
    if(minuteCount>plan.requestsPerMinute)fail('API_RATE_LIMITED','API requests per minute limit exceeded.');
    return{sub:key.id,clientId:key.id,ownerUserId:key.userId,role:'API_CLIENT',type:'marketplace_api_key',scopes:plan.scopes||[],email:key.name,sports:plan.sports||['football']};
  }
  async function consumeAiPrediction(userId) {
    const sub=await getSubscription(userId);
    if(sub.status!=='active')fail('SUBSCRIPTION_INACTIVE','An active subscription is required for AI predictions.');
    const plan=(await plans()).find(p=>p.id===sub.planId);
    if(!plan||!plan.active||!plan.aiPredictions)fail('AI_UPGRADE_REQUIRED','AI predictions require an upgraded subscription plan.');
    if(!plan.aiPredictionQuota)fail('AI_PREDICTION_QUOTA_EXCEEDED','This plan has no AI prediction allowance configured.');
    const period=plan.interval==='yearly'?String(new Date().getUTCFullYear()):['lifetime','live'].includes(plan.interval)?'lifetime':new Date().toISOString().slice(0,7);
    const ttl=plan.interval==='yearly'?366*86400:['lifetime','live'].includes(plan.interval)?315360000:32*86400;
    const count=await increment('goalvibe:marketplace:ai-usage:'+userId+':'+period,ttl);
    if(count===null)fail('API_QUOTA_STORE_UNAVAILABLE','AI prediction quota storage is unavailable.');
    if(count>plan.aiPredictionQuota)fail('AI_PREDICTION_QUOTA_EXCEEDED','AI prediction allowance for this plan period has been used.');
    return true;
  }
  async function assignUserPlan(userId,planId,durationDays,actor){return assignSubscription({userId,planId,durationDays},actor);}
  async function createUpgradeRequest(userId,planId,message='') {
    const plan=(await plans()).find(p=>p.id===planId&&p.active);
    if(!plan)fail('PLAN_NOT_FOUND','An active plan with that ID was not found.');
    const rows=await read(UPGRADE_REQUESTS_KEY,[]);
    const pending=rows.find(r=>r.userId===userId&&r.planId===planId&&r.status==='pending');
    if(pending)return pending;
    const request={id:crypto.randomUUID(),userId,planId,status:'pending',message:String(message).slice(0,500),createdAt:new Date().toISOString()};
    rows.unshift(request);await write(UPGRADE_REQUESTS_KEY,rows.slice(0,2000));return request;
  }
  async function adminListUpgradeRequests(){return await read(UPGRADE_REQUESTS_KEY,[]);}
  async function adminUpdateUpgradeRequest(id,status,actor={}) {
    const rows=await read(UPGRADE_REQUESTS_KEY,[]),idx=rows.findIndex(r=>r.id===id);
    if(idx<0)fail('UPGRADE_REQUEST_NOT_FOUND','Upgrade request was not found.');
    if(!['approved','rejected'].includes(status))fail('INVALID_REQUEST_STATUS','Status must be approved or rejected.');
    rows[idx]={...rows[idx],status,reviewedAt:new Date().toISOString(),reviewedBy:String(actor.email||actor.sub||'admin')};
    await write(UPGRADE_REQUESTS_KEY,rows);return rows[idx];
  }
  async function adminListSubscriptions(){const all=await subscriptions();return Object.values(all);}
  async function adminListKeys(){return(await read(KEYS_KEY,[])).map(({secretHash,...k})=>k);}
  return{listPlans,savePlan,deletePlan,getSubscription,assignSubscription,assignUserPlan,adminListSubscriptions,adminListKeys,createKey,listKeys,revokeKey,authenticateKey,consumeAiPrediction,createUpgradeRequest,adminListUpgradeRequests,adminUpdateUpgradeRequest};
}
module.exports={createApiMarketplace,DEFAULT_PLANS};
