'use strict';

const express=require('express');
const {capabilityCatalog,getData}=require('./providerDataService');

function createProviderDataRouter(providerConfig) {
  const router=express.Router();
  router.get('/capabilities',async(req,res)=>{
    const config=await providerConfig.getConfig();
    res.json({mode:'single',selectedProvider:config.primary,providers:capabilityCatalog().map(item=>({...item,selected:item.id===config.primary,enabled:item.id===config.primary}))});
  });
  router.get('/:sport/:resource',async(req,res)=>{
    const {sport,resource}=req.params;
    const config=await providerConfig.getConfig();
    const provider=config.primary;
    if(!provider||config.providers?.[provider]?.enabled!==true) return res.status(503).json({error:'NO_PROVIDER_SELECTED',response:[],providerMode:'single'});
    try{
      const data=await getData(provider,sport,resource,{...req.query});
      res.json({response:data?.response??data,data: data?.response!==undefined?undefined:data,provider,source:provider,sport,resource,providerMode:'single',coverage: {supported:true},...(provider==='sportscore'?{attribution:{label:'Powered by SportScore',url:'https://sportscore.com/',rel:'dofollow'}}:{})});
    }catch(error){
      const status=error.code==='PROVIDER_NOT_CONFIGURED'?503:error.code==='UNSUPPORTED_CAPABILITY'?422:error.code==='INVALID_ARGUMENT'?400:502;
      res.status(status).json({error:error.code||'PROVIDER_FAILURE',message:error.message,provider,sport,resource,providerMode:'single',fallbackAttempted:false});
    }
  });
  router.get('/:sport/:resource/:id',async(req,res)=>{
    const {sport,resource,id}=req.params;
    const config=await providerConfig.getConfig();
    const provider=config.primary;
    if(!provider||config.providers?.[provider]?.enabled!==true) return res.status(503).json({error:'NO_PROVIDER_SELECTED',providerMode:'single'});
    try{
      const data=await getData(provider,sport,resource,{...req.query,id,slug:req.query.slug||id});
      res.json({response:data?.response??data,data:data?.response!==undefined?undefined:data,provider,source:provider,sport,resource,providerMode:'single',coverage:{supported:true},...(provider==='sportscore'?{attribution:{label:'Powered by SportScore',url:'https://sportscore.com/',rel:'dofollow'}}:{})});
    }catch(error){
      const status=error.code==='PROVIDER_NOT_CONFIGURED'?503:error.code==='UNSUPPORTED_CAPABILITY'?422:error.code==='INVALID_ARGUMENT'?400:502;
      res.status(status).json({error:error.code||'PROVIDER_FAILURE',message:error.message,provider,sport,resource,providerMode:'single',fallbackAttempted:false});
    }
  });
  return router;
}
module.exports={createProviderDataRouter};
