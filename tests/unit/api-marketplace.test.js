'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createApiMarketplace}=require('../../src/apiMarketplace');

function fixture(){
 const store=new Map(),usage=new Map();
 const marketplace=createApiMarketplace({
  load:async key=>store.has(key)?store.get(key):null,
  save:async(key,value)=>{store.set(key,value);return true;},
  persistent:()=>true,
  increment:async(key)=>{const n=(usage.get(key)||0)+1;usage.set(key,n);return n;}
 });
 return{marketplace,store,usage};
}

test('free plan can generate an API key with a one-time secret',async()=>{
 const {marketplace}=fixture();
 const created=await marketplace.createKey('user-1',{name:'Test key'});
 assert.match(created.secret,/^gv_live_/);
 assert.equal(created.key.planId,'free');
 assert.equal((await marketplace.listKeys('user-1')).length,1);
 assert.equal((await marketplace.listKeys('user-1'))[0].secret,undefined);
});

test('free plan API key authenticates only for its included sport and quota',async()=>{
 const {marketplace}=fixture();
 const created=await marketplace.createKey('user-1');
 const auth=await marketplace.authenticateKey(created.secret);
 assert.equal(auth.role,'API_CLIENT');
 assert.deepEqual(auth.sports,['football']);
 assert.equal(await marketplace.authenticateKey('invalid'),null);
});

test('admin can create paid plans and assign a fixed-duration subscription',async()=>{
 const {marketplace}=fixture();
 await marketplace.savePlan({id:'team-monthly',name:'Team Monthly',price:25,currency:'USD',interval:'monthly',durationDays:30,dailyQuota:10000,requestsPerMinute:60,maxApiKeys:3,scopes:['sports.*'],sports:['*'],aiPredictions:true,aiPredictionQuota:50});
 const sub=await marketplace.assignSubscription({userId:'user-2',planId:'team-monthly'});
 assert.equal(sub.planId,'team-monthly');
 assert.equal(sub.durationDays,30);
 assert.equal((await marketplace.getSubscription('user-2')).status,'active');
});

test('AI prediction access is denied on free and quota is enforced on paid plan',async()=>{
 const {marketplace}=fixture();
 await assert.rejects(()=>marketplace.consumeAiPrediction('free-user'),{code:'AI_UPGRADE_REQUIRED'});
 await marketplace.savePlan({id:'ai-monthly',name:'AI Monthly',price:30,interval:'monthly',durationDays:30,dailyQuota:1000,requestsPerMinute:30,maxApiKeys:2,scopes:['sports.*'],sports:['*'],aiPredictions:true,aiPredictionQuota:1});
 await marketplace.assignSubscription({userId:'paid-user',planId:'ai-monthly'});
 assert.equal(await marketplace.consumeAiPrediction('paid-user'),true);
 await assert.rejects(()=>marketplace.consumeAiPrediction('paid-user'),{code:'AI_PREDICTION_QUOTA_EXCEEDED'});
});

test('lifetime plan grants access without an expiry date',async()=>{
 const {marketplace}=fixture();
 await marketplace.savePlan({id:'lifetime',name:'Lifetime',price:299,interval:'lifetime',durationDays:0,dailyQuota:50000,requestsPerMinute:120,maxApiKeys:10,scopes:['sports.*'],sports:['*'],aiPredictions:true,aiPredictionQuota:500});
 const sub=await marketplace.assignSubscription({userId:'lifetime-user',planId:'lifetime'});
 assert.equal(sub.expiresAt,null);
 assert.equal(sub.durationDays,0);
 assert.equal((await marketplace.getSubscription('lifetime-user')).status,'active');
});

test('revoked API keys stop authenticating',async()=>{
 const {marketplace}=fixture();
 const created=await marketplace.createKey('user-3');
 await marketplace.revokeKey('user-3',created.key.id);
 assert.equal(await marketplace.authenticateKey(created.secret),null);
});
