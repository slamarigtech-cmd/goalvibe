require('dotenv').config();

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const crypto = require('crypto');
const path = require('path');
const NodeCache = require('node-cache');
const RSSParser = require('rss-parser');
const espnService = require('./espnService');
const sportApiService = require('./sportApiService');
const footballProviderAdapters = require('./footballProviderAdapters');
const { mergeSportsEvents } = require('./providerMerge');
// Keep the API bootable if a deployment omits the optional SportScore module.
// The tracked module is expected in src/sportScoreService.js; this guard prevents
// one missing provider file from taking down every backend endpoint.
let sportScoreService;
let sportScoreModuleError = null;
try {
  sportScoreService = require('./sportScoreService');
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND' || !String(error.message).includes('./sportScoreService')) throw error;
  sportScoreModuleError = error.message;
  sportScoreService = {
    SPORT_SCORE_BASE_URL: 'https://sportscore.com',
    async getFootballMatches() {
      const unavailable = new Error('SportScore module is missing from this deployment. Redeploy the latest repository commit.');
      unavailable.code = 'SPORTSCORE_MODULE_MISSING';
      throw unavailable;
    },
  };
  console.error('[provider] SportScore module unavailable:', error.message);
}
const predictionService = require('./predictionService');
const { installRateLimitFailover } = require('./providerFailover');
const sharedCache = require('./sharedCache');
const {
  normalizeScoreboardEvent,
  filterSportsEvents,
  normalizeSportsEventContract,
} = require('./sportsFeed');
const { startFcmMatchWatcher } = require('./fcmWatcher');
const { createAuthService } = require('./authService');
const providerConfig = require('./providerConfig');
const { createProviderDataRouter } = require('./providerDataRouter');
const { createAppSportsRouter, fetchSelected } = require('./appSportsRouter');
const { getData } = require('./providerDataService');
const { createApiMarketplace } = require('./apiMarketplace');
const apiMarketplace = createApiMarketplace();
const { createPlatformRegistry, hasPermission, PERMISSIONS } = require('./modules/admin/platformRegistry');
const platformRegistry = createPlatformRegistry();

const app = express();
const PORT = process.env.PORT || 3000;
const parser = new RSSParser({ timeout: 10000 });
const authService = createAuthService();
const PROTECTED_API_PREFIXES = [
  '/fixtures', '/teams', '/news', '/highlights', '/live-streams',
  '/predictions', '/polls', '/worldcup26', '/soccer', '/leagues',
  '/players', '/recommendations', '/sportscore', '/sportapi', '/sports',
];

// ─── API Keys ─────────────────────────────────────────────────────────────────
const FOOTBALL_DATA_KEY = process.env.FOOTBALL_DATA_API_KEY;
const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY;
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY;

// ─── Cache ────────────────────────────────────────────────────────────────────
const cache = new NodeCache({ stdTTL: 30, checkperiod: 10 });
const PROVIDER_COOLDOWNS = new Map();

const TTL = {
  LIVE: 15,                 // 15 seconds: fast refresh without excessive provider calls
  FIXTURES: 300,             // 5 minutes
  STANDINGS: 1800,           // 30 minutes
  LINEUPS: 300,              // 5 minutes; refresh near kickoff
  STATS: 60,                 // 60 seconds
  EVENTS: 15,                // 15 seconds for goals and match timeline
  H2H: 3600 * 24 * 7,        // 7 days
  TEAM: 3600 * 24,           // 24 hours
  SQUAD: 3600 * 24 * 7,      // 7 days
  TEAM_FIX: 300,              // 5 minutes
  NEWS: 300,                 // 5 minutes
  HIGHLIGHTS: 3600 * 6,      // 6 hours
  PREDICTIONS: 3600 * 6,     // 6 hours; non-live predictions only
  RECOMMENDATIONS: 60,       // 1 minute; trending fixtures change quickly
};

// ─── Axios clients ────────────────────────────────────────────────────────────
const footballDataClient = axios.create({
  baseURL: 'https://api.football-data.org/v4',
  headers: { 'X-Auth-Token': FOOTBALL_DATA_KEY },
  timeout: 15000,
});

const apiFootballClient = axios.create({
  baseURL: 'https://v3.football.api-sports.io',
  headers: {
    'x-apisports-key': API_FOOTBALL_KEY,
    'x-rapidapi-key': API_FOOTBALL_KEY,
    'x-rapidapi-host': 'v3.football.api-sports.io',
  },
  timeout: 15000,
});
const apiFootballFailover = installRateLimitFailover(apiFootballClient);

const THESPORTSDB_API_KEY = process.env.THESPORTSDB_API_KEY || '123';
const sportsDbClient = axios.create({
  baseURL: `https://www.thesportsdb.com/api/v1/json/${THESPORTSDB_API_KEY}`,
  timeout: 15000,
});

const youtubeClient = axios.create({
  baseURL: 'https://www.googleapis.com/youtube/v3',
  timeout: 10000,
});

// ─── Middleware ───────────────────────────────────────────────────────────────
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json());
app.use('/sports/data', requireApiToken, createProviderDataRouter(providerConfig));
app.use('/app/sports/data', createAppSportsRouter(providerConfig));

function authRateLimit(maxAttempts) {
  return async (req,res,next) => {
    const ipHash=crypto.createHash('sha256').update(String(req.ip||req.socket?.remoteAddress||'unknown')).digest('hex').slice(0,32);
    const key='goalvibe:auth-rate:'+req.path.replace(/[^a-z0-9]/gi,'_')+':'+ipHash;
    const count=await sharedCache.increment(key,900);
    if(count===null)return res.status(503).json({error:'AUTH_RATE_LIMIT_UNAVAILABLE',message:'Authentication rate limiting is unavailable. Try again later.'});
    if(count>maxAttempts)return res.status(429).json({error:'AUTH_RATE_LIMITED',message:'Too many authentication attempts. Wait 15 minutes and try again.'});
    next();
  };
}

function bearerToken(req) {
  const authorization = String(req.get('authorization') || '');
  if (authorization.toLowerCase().startsWith('bearer ')) return authorization.slice(7).trim();
  return String(req.get('x-api-key') || '').trim();
}

function requiredApiScope(pathname) {
  if (pathname.startsWith('/fixtures')) return 'fixtures.read';
  if (pathname.startsWith('/teams')) return 'teams.read';
  if (pathname.startsWith('/players')) return 'players.read';
  if (pathname.includes('/standings')) return 'standings.read';
  if (pathname.includes('/events')) return 'events.read';
  if (pathname.includes('/statistics')) return 'statistics.read';
  if (pathname.includes('/lineups')) return 'lineups.read';
  if (pathname.startsWith('/news')) return 'news.read';
  if (pathname.startsWith('/highlights')) return 'highlights.read';
  return 'sports.read';
}

async function requireApiToken(req, res, next) {
  if (req.method === 'GET' || req.path.startsWith('/polls') || req.path.startsWith('/predictions')) {
    return next();
  }
  try {
    if (!req.apiClientAuthenticated) {
      const supplied = bearerToken(req);
      try { req.auth = authService.authenticate(supplied); }
      catch (jwtError) { req.auth = await platformRegistry.authenticateApiClient(supplied); if (!req.auth) req.auth = await apiMarketplace.authenticateKey(supplied); if (!req.auth) throw jwtError; }
    }
    if (req.auth.sid && !(await authService.isSessionActive(req.auth.sid))) {
      return res.status(401).json({ error: 'session_revoked', message: 'This session is no longer active. Please sign in again.' });
    }
    if (req.auth.role === 'API_CLIENT') {
      const sport = String(req.path.split('/').filter(Boolean)[0] || '').toLowerCase();
      if (!req.path.startsWith('/capabilities') && req.auth.sports && !req.auth.sports.includes('*') && !req.auth.sports.includes(sport)) return res.status(403).json({ error:'api_sport_denied', message:'This sport is not included in the API key plan.', sport });
      const scope = requiredApiScope(req.path);
      if (!(req.auth.scopes || []).includes(scope) && !(req.auth.scopes || []).includes('sports.*')) {
        return res.status(403).json({ error:'api_scope_denied', message:'The API client does not have the required scope.', requiredScope:scope });
      }
    }
    next();
  } catch (error) {
    res.status(['API_QUOTA_EXCEEDED','API_RATE_LIMITED'] .includes(error.code) ? 429 : error.code === 'API_QUOTA_STORE_UNAVAILABLE' ? 503 : 401).json({ error: error.code || 'invalid_api_token', message: error.message });
  }
}

async function requireAdmin(req, res, next) {
  try {
    req.auth = authService.authenticate(bearerToken(req));
    if (req.auth.sid && !(await authService.isSessionActive(req.auth.sid))) return res.status(401).json({ error:'session_revoked', message:'This session is no longer active.' });
    if (!['admin','OWNER','ADMINISTRATOR'].includes(req.auth.role)) throw new Error('Admin access is required.');
    next();
  } catch (error) {
    res.status(error.message === 'Admin access is required.' ? 403 : 401).json({
      error: error.message === 'Admin access is required.' ? 'admin_required' : (error.code || 'invalid_api_token'),
      message: error.message,
    });
  }
}

function requirePermission(permission) {
  return async (req, res, next) => {
    try {
      req.auth = authService.authenticate(bearerToken(req));
      if (req.auth.sid && !(await authService.isSessionActive(req.auth.sid))) {
        return res.status(401).json({ error:'session_revoked', message:'This session is no longer active.' });
      }
      if (!hasPermission(req.auth.role, permission)) {
        return res.status(403).json({ error:'permission_denied', message:'The account does not have the required permission.', requiredPermission:permission });
      }
      next();
    } catch (error) {
      return res.status(401).json({ error:error.code || 'invalid_api_token', message:error.message });
    }
  };
}

// Shared GET-response cache protects every read-only API category, not only live scores.
// TTLs follow data volatility; Redis is optional, with process-memory fallback.
app.use(async (req, res, next) => {
  if (req.method !== 'GET' || ['/health', '/providers/status'].includes(req.path) || req.path === '/admin' || req.path.startsWith('/admin/')) return next();
  try {
    const supplied = bearerToken(req);
    if (supplied) {
      try {
        req.auth = authService.authenticate(supplied);
        if (req.auth && req.auth.sid && !(await authService.isSessionActive(req.auth.sid))) {
          req.auth = null;
        }
      } catch (_) {
        // Optional auth on public read endpoints: ignore invalid/expired tokens and allow public read
      }
    }
  } catch (_) {}
  const keyHash = crypto.createHash('sha1').update(req.originalUrl).digest('hex');
  const cacheKey = `goalvibe:http:${keyHash}`;
  const path = req.path.toLowerCase();
  const ttl = path.includes('/live') ? 15
    : path.includes('/standings') ? 1800
    : path.includes('/events') ? 15
    : path.includes('/statistics') ? 60
    : path.includes('/lineups') ? 300
    : path.startsWith('/teams/') || path.includes('/players/') ? 86400
    : path.includes('/fixtures/') || path.includes('/fixtures') ? 300
    : path.includes('/news') ? 300
    : path.includes('/highlights') ? 21600
    : 60;
  try {
    const cachedResponse = await sharedCache.get(cacheKey);
    if (cachedResponse !== null && cachedResponse !== undefined) {
      res.set('X-GoalVibe-Cache', 'HIT');
      return res.json(cachedResponse);
    }
  } catch (_) { /* Cache failure must never interrupt the API. */ }

  const sendJson = res.json.bind(res);
  res.json = function cacheJson(body) {
    if (res.statusCode >= 500) {
      sharedCache.getStale(cacheKey).then((stale) => {
        if (stale !== null && stale !== undefined) {
          res.set('X-GoalVibe-Cache', 'STALE');
          sendJson(stale);
        } else {
          sendJson(body);
        }
      }).catch(() => sendJson(body));
      return res;
    }
    if (res.statusCode < 400) {
      res.set('X-GoalVibe-Cache', 'MISS');
      sharedCache.set(cacheKey, body, ttl, Math.max(ttl, Math.min(21600, ttl * 12))).catch(() => {});
    }
    return sendJson(body);
  };
  next();
});

app.post('/auth/register', authRateLimit(5), async (req, res) => {
  try {
    const result = await authService.register(req.body || {});
    res.status(201).json({ ...result, tokenType: 'Bearer' });
  } catch (error) {
    res.status(['USER_EXISTS', 'INVALID_EMAIL', 'INVALID_PASSWORD'].includes(error.code) ? 400 : 500).json({
      error: error.code || 'registration_failed',
      message: error.message,
    });
  }
});

app.post('/auth/login', authRateLimit(10), async (req, res) => {
  try {
    const result = await authService.login(req.body || {});
    res.json({ ...result, tokenType: 'Bearer' });
  } catch (error) {
    res.status(error.code === 'INVALID_CREDENTIALS' ? 401 : 500).json({
      error: error.code || 'login_failed',
      message: error.message,
    });
  }
});

app.get(['/auth/admin/login', '/admin', '/admin/login', '/public/admin', '/public/admin.html'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
});

app.get(['/developer', '/developer.html'], (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'developer.html')));
app.get(['/admin/marketplace', '/admin/marketplace.html'], (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'marketplace-admin.html')));

app.get(['/app', '/web', '/login', '/register', '/public/user', '/public/user.html'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'user.html'));
});

app.get(['/docs', '/api-docs'], (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'docs.html'));
});

const servicePlans = [
  {
    id: 'pro',
    name: 'Pro API',
    price: '$29/mo',
    features: ['All endpoints', 'All leagues & cups', 'Live scores & fixtures', 'Match events & lineups', '1 API key'],
  },
];

app.get('/plans', (req, res) => {
  res.json({ plans: servicePlans });
});

app.post('/admin/plans', requireAdmin, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const price = String(req.body?.price || '').trim();
  const features = Array.isArray(req.body?.features)
    ? req.body.features.map((f) => String(f).trim()).filter(Boolean)
    : String(req.body?.features || '').split(',').map((f) => f.trim()).filter(Boolean);
  if (!name || !price) return res.status(400).json({ error: 'INVALID_PLAN', message: 'Name and price are required.' });
  const id = String(req.body?.id || name.toLowerCase().replace(/[^a-z0-9]+/g, '-'));
  const plan = { id, name, price, features };
  const idx = servicePlans.findIndex((p) => p.id === id);
  if (idx >= 0) servicePlans[idx] = plan;
  else servicePlans.push(plan);
  res.status(201).json({ plans: servicePlans });
});

app.delete('/admin/plans/:id', requireAdmin, (req, res) => {
  const idx = servicePlans.findIndex((p) => p.id === req.params.id);
  if (idx >= 0) servicePlans.splice(idx, 1);
  res.json({ plans: servicePlans });
});

app.get('/auth/admin/status', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    adminEmailConfigured: Boolean(String(process.env.ADMIN_EMAIL || '').trim()),
    adminPasswordConfigured: Boolean(process.env.ADMIN_PASSWORD_HASH || process.env.ADMIN_PASSWORD),
    authSecretConfigured: Boolean(String(process.env.AUTH_SECRET || '').length >= 32),
    adminCodeConfigured: Boolean(String(process.env.ADMIN_LOGIN_CODE || '').trim()),
    persistentStorageConfigured: sharedCache.isSharedConfigured(),
  });
});

app.post('/auth/admin/login', authRateLimit(5), async (req, res) => {
  try {
    const result = await authService.adminLogin(req.body || {});
    res.json(result);
  } catch (error) {
    res.status(['ADMIN_NOT_CONFIGURED','ADMIN_CODE_NOT_CONFIGURED','PERSISTENT_STORAGE_REQUIRED','SESSION_STORAGE_FAILED','AUTH_SECRET_NOT_CONFIGURED'].includes(error.code) ? 503 : 401).json({
      error: error.code || 'admin_login_failed',
      message: error.message,
    });
  }
});

app.post('/auth/logout', async (req,res) => {
  try {
    const payload=authService.authenticate(bearerToken(req));
    if(payload.sid) await authService.revokeSession(payload.sid);
    res.json({success:true});
  } catch(error) { res.status(401).json({error:error.code||'LOGOUT_FAILED',message:error.message}); }
});

app.post('/auth/refresh', authRateLimit(20), async (req, res) => {
  try {
    const refreshToken = String(req.body?.refreshToken || '').trim();
    if (!refreshToken) {
      return res.status(400).json({ error: 'INVALID_REFRESH_TOKEN', message: 'Refresh token is required.' });
    }
    const result = await authService.refreshSession(refreshToken);
    res.json(result);
  } catch (error) {
    res.status(['INVALID_REFRESH_TOKEN', 'SESSION_EXPIRED'].includes(error.code) ? 401 : 500).json({
      error: error.code || 'refresh_failed',
      message: error.message,
    });
  }
});

app.post('/auth/firebase', async (req, res) => {
  try {
    const idToken = String(req.body?.idToken || '').trim();
    if (!idToken) {
      return res.status(400).json({ error: 'INVALID_FIREBASE_TOKEN', message: 'Firebase ID token is required.' });
    }
    const rawCredential = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    if (!rawCredential) {
      return res.status(503).json({ error: 'FIREBASE_NOT_CONFIGURED', message: 'Firebase authentication is not configured.' });
    }
    const admin = require('firebase-admin');
    if (!admin.apps.length) {
      admin.initializeApp({ credential: admin.credential.cert(JSON.parse(rawCredential)) });
    }
    const decoded = await admin.auth().verifyIdToken(idToken);
    const sid = crypto.randomUUID();
    const now = new Date().toISOString();
    const session = {
      sid,
      userId: decoded.uid,
      email: decoded.email || '',
      role: 'user',
      createdAt: now,
      lastSeenAt: now,
      expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      mfaVerified: true,
    };
    try {
      await sharedCache.set(`goalvibe:auth:session:${sid}`, session, 8*60*60, 8*60*60);
    } catch (_) {}
    const token = authService.createToken({
      sub: decoded.uid,
      email: decoded.email || '',
      role: 'user',
      type: 'api',
      sid,
    });
    res.json({
      user: { id: decoded.uid, email: decoded.email || '', role: 'user' },
      token,
      refreshToken: sid,
      tokenType: 'Bearer',
      expiresIn: 15 * 60,
    });
  } catch (error) {
    const invalid = error.code === 'auth/id-token-expired' ||
      error.code === 'auth/argument-error' ||
      error.code === 'auth/invalid-argument';
    res.status(invalid ? 401 : 500).json({
      error: invalid ? 'INVALID_FIREBASE_TOKEN' : 'FIREBASE_AUTH_FAILED',
      message: invalid ? 'Firebase ID token is invalid or expired.' : error.message,
    });
  }
});


function registryError(res,error) {
 const status=['INVALID_RECORD','INVALID_ID','INVALID_ROLE','INVALID_EMAIL','INVALID_PASSWORD','USER_EXISTS'].includes(error.code)?400
  :error.code==='RECORD_NOT_FOUND'||error.code==='USER_NOT_FOUND'?404
  :['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code)?503
  :error.code==='OWNER_PROTECTED'?409:500;
 return res.status(status).json({error:error.code||'PLATFORM_MANAGEMENT_FAILED',message:error.message});
}
app.get('/admin/roles',requirePermission('roles.manage'),(req,res)=>res.json({roles:PERMISSIONS}));
for (const type of ['users','applications','websites','api_clients']) {
 const permission=type==='users'?'users.read':type+'.read';
 const manage=type==='users'?'users.manage':type+'.manage';
 app.get('/admin/'+type,requirePermission(permission),async(req,res)=>{
  try{res.json(await platformRegistry.list(type,{q:req.query.q,status:req.query.status,limit:req.query.limit,offset:req.query.offset}));}catch(e){registryError(res,e);}
 });
 app.post('/admin/'+type,requirePermission(manage),async(req,res)=>{
  try{const record=await platformRegistry.create(type,req.body||{},req.auth||{});res.status(201).json({item:record,secret:record.secret||undefined});}catch(e){registryError(res,e);}
 });
 app.patch('/admin/'+type+'/:id',requirePermission(manage),async(req,res)=>{
  try{res.json({item:await platformRegistry.update(type,req.params.id,req.body||{},req.auth||{})});}catch(e){registryError(res,e);}
 });
 app.delete('/admin/'+type+'/:id',requirePermission(manage),async(req,res)=>{
  try{res.json(await platformRegistry.remove(type,req.params.id,req.auth||{}));}catch(e){registryError(res,e);}
 });
}
app.get('/admin/users/:id/sessions',requirePermission('users.manage'),async(req,res)=>{
 try{res.json({sessions:await authService.listSessions(req.params.id)});}catch(e){registryError(res,e);}
});
app.delete('/admin/users/:id/sessions',requirePermission('users.manage'),async(req,res)=>{
 try{const result=await authService.revokeUserSessions(req.params.id);const current=await sharedCache.get('goalvibe:admin:audit:v1');const saved=await sharedCache.set('goalvibe:admin:audit:v1',[{action:'user.sessions_revoked',targetType:'user',targetId:req.params.id,actor:req.auth.email||req.auth.sub,after:result,createdAt:new Date().toISOString()},...(Array.isArray(current)?current:[])].slice(0,2000),31536000,31536000);if(saved===false)return res.status(503).json({error:'AUDIT_WRITE_FAILED',message:'Session revocation audit could not be persisted.'});res.json(result);}catch(e){registryError(res,e);}
});

app.get('/developer/plans',async(req,res)=>{try{res.json({plans:await apiMarketplace.listPlans()});}catch(e){res.status(503).json({error:e.code||'PLANS_UNAVAILABLE',message:e.message});}});
app.get('/developer/account',requirePermission('profile.read'),async(req,res)=>{try{const subscription=await apiMarketplace.getSubscription(req.auth.sub);const plan=(await apiMarketplace.listPlans({includeInactive:true})).find(p=>p.id===subscription.planId)||null;res.json({subscription,plan,aiPredictions:Boolean(plan?.aiPredictions&&plan?.aiPredictionQuota>0),aiPredictionQuota:plan?.aiPredictionQuota||0});}catch(e){res.status(503).json({error:e.code||'ACCOUNT_UNAVAILABLE',message:e.message});}});
app.get('/developer/api-keys',requirePermission('api_clients.self.read'),async(req,res)=>{try{res.json({keys:await apiMarketplace.listKeys(req.auth.sub)});}catch(e){res.status(503).json({error:e.code||'API_KEYS_UNAVAILABLE',message:e.message});}});
app.post('/developer/api-keys',requirePermission('api_clients.self.manage'),async(req,res)=>{try{const result=await apiMarketplace.createKey(req.auth.sub,{name:req.body?.name});res.status(201).json(result);}catch(e){const status=e.code==='API_KEY_LIMIT'||e.code==='SUBSCRIPTION_INACTIVE'||e.code==='PLAN_INACTIVE'?403:e.code==='PERSISTENT_STORAGE_REQUIRED'||e.code==='PERSISTENT_STORAGE_FAILED'?503:400;res.status(status).json({error:e.code||'API_KEY_CREATE_FAILED',message:e.message});}});
app.delete('/developer/api-keys/:id',requirePermission('api_clients.self.manage'),async(req,res)=>{try{res.json(await apiMarketplace.revokeKey(req.auth.sub,req.params.id));}catch(e){res.status(e.code==='API_KEY_NOT_FOUND'?404:503).json({error:e.code||'API_KEY_REVOKE_FAILED',message:e.message});}});
app.post('/developer/playground',requirePermission('profile.read'),async(req,res)=>{try{
 const sub=await apiMarketplace.getSubscription(req.auth.sub);if(sub.status!=='active')return res.status(403).json({error:'SUBSCRIPTION_INACTIVE',message:'An active subscription is required.'});
 const plan=(await apiMarketplace.listPlans()).find(p=>p.id===sub.planId);if(!plan)return res.status(403).json({error:'PLAN_INACTIVE',message:'Your plan is unavailable.'});
 const sport=String(req.body?.sport||'football').toLowerCase(),resource=String(req.body?.resource||'matches').toLowerCase();
 if(!plan.sports.includes('*')&&!plan.sports.includes(sport))return res.status(403).json({error:'SPORT_NOT_INCLUDED',message:'This sport is not included in your plan.'});
 const config=await providerConfig.getConfig(),provider=config.primary;
 if(!provider||config.providers?.[provider]?.enabled!==true)return res.status(503).json({error:'NO_PROVIDER_SELECTED',message:'No active provider is selected by the administrator.'});
 const data=await require('./providerDataService').getData(provider,sport,resource,req.body?.params||{});
 res.json({success:true,provider,sport,resource,providerMode:'single',data:data?.response??data,...(provider==='sportscore'?{attribution:{label:'Powered by SportScore',url:'https://sportscore.com/'}}:{})});
 }catch(e){const status=e.code==='UNSUPPORTED_CAPABILITY'?422:e.code==='PROVIDER_NOT_CONFIGURED'?503:e.code==='SPORT_NOT_INCLUDED'?403:502;res.status(status).json({error:e.code||'PLAYGROUND_REQUEST_FAILED',message:e.message,providerMode:'single',fallbackAttempted:false});}});
app.post('/developer/upgrade-requests',requirePermission('profile.read'),async(req,res)=>{try{const request=await apiMarketplace.createUpgradeRequest(req.auth.sub,String(req.body?.planId||''),req.body?.message||'');res.status(201).json({request});}catch(e){res.status(e.code==='PLAN_NOT_FOUND'?404:503).json({error:e.code||'UPGRADE_REQUEST_FAILED',message:e.message});}});
app.get('/developer/ai-predictions/access',requirePermission('profile.read'),async(req,res)=>{try{const subscription=await apiMarketplace.getSubscription(req.auth.sub),plan=(await apiMarketplace.listPlans()).find(p=>p.id===subscription.planId);res.json({enabled:Boolean(plan?.aiPredictions&&plan?.aiPredictionQuota>0&&subscription.status==='active'),quota:plan?.aiPredictionQuota||0,planId:subscription.planId,subscriptionStatus:subscription.status,upgradeRequired:!plan?.aiPredictions});}catch(e){res.status(503).json({error:e.code||'AI_ACCESS_UNAVAILABLE',message:e.message});}});
app.get('/admin/marketplace/plans',requireAdmin,async(req,res)=>{try{res.json({plans:await apiMarketplace.listPlans({includeInactive:true})});}catch(e){res.status(503).json({error:e.code||'PLANS_UNAVAILABLE',message:e.message});}});
app.post('/admin/marketplace/plans',requireAdmin,async(req,res)=>{try{res.status(201).json({plan:await apiMarketplace.savePlan(req.body||{})});}catch(e){res.status(400).json({error:e.code||'PLAN_SAVE_FAILED',message:e.message});}});
app.put('/admin/marketplace/plans/:id',requireAdmin,async(req,res)=>{try{res.json({plan:await apiMarketplace.savePlan({...req.body,id:req.params.id})});}catch(e){res.status(400).json({error:e.code||'PLAN_UPDATE_FAILED',message:e.message});}});
app.delete('/admin/marketplace/plans/:id',requireAdmin,async(req,res)=>{try{res.json(await apiMarketplace.deletePlan(req.params.id));}catch(e){res.status(400).json({error:e.code||'PLAN_DELETE_FAILED',message:e.message});}});
app.get('/admin/marketplace/subscriptions',requireAdmin,async(req,res)=>{try{res.json({subscriptions:await apiMarketplace.adminListSubscriptions()});}catch(e){res.status(503).json({error:e.code||'SUBSCRIPTIONS_UNAVAILABLE',message:e.message});}});
app.post('/admin/marketplace/subscriptions',requireAdmin,async(req,res)=>{try{const subscription=await apiMarketplace.assignSubscription({userId:req.body?.userId,planId:req.body?.planId,durationDays:req.body?.durationDays,startsAt:req.body?.startsAt,notes:req.body?.notes},req.auth);res.status(201).json({subscription});}catch(e){res.status(400).json({error:e.code||'SUBSCRIPTION_ASSIGN_FAILED',message:e.message});}});
app.get('/admin/marketplace/upgrade-requests',requireAdmin,async(req,res)=>{try{res.json({requests:await apiMarketplace.adminListUpgradeRequests()});}catch(e){res.status(503).json({error:e.code||'UPGRADE_REQUESTS_UNAVAILABLE',message:e.message});}});
app.post('/admin/marketplace/upgrade-requests/:id/review',requireAdmin,async(req,res)=>{try{const status=String(req.body?.status||'');if(!['approved','rejected'].includes(status))return res.status(400).json({error:'INVALID_REQUEST_STATUS',message:'Status must be approved or rejected.'});const current=(await apiMarketplace.adminListUpgradeRequests()).find(r=>r.id===req.params.id);if(!current)return res.status(404).json({error:'UPGRADE_REQUEST_NOT_FOUND',message:'Upgrade request was not found.'});if(current.status!=='pending')return res.status(409).json({error:'UPGRADE_REQUEST_ALREADY_REVIEWED',message:'This request has already been reviewed.'});let subscription=null;if(status==='approved')subscription=await apiMarketplace.assignSubscription({userId:current.userId,planId:current.planId},req.auth);const result=await apiMarketplace.adminUpdateUpgradeRequest(req.params.id,status,req.auth);res.json({request:result,subscription});}catch(e){res.status(400).json({error:e.code||'UPGRADE_REVIEW_FAILED',message:e.message});}});
app.get('/admin/marketplace/api-keys',requireAdmin,async(req,res)=>{try{res.json({keys:await apiMarketplace.adminListKeys()});}catch(e){res.status(503).json({error:e.code||'API_KEYS_UNAVAILABLE',message:e.message});}});

app.get('/me',requirePermission('profile.read'),async(req,res)=>{
 try{res.json({user:await platformRegistry.selfProfile(req.auth.sub)});}catch(e){registryError(res,e);}
});
app.patch('/me',requirePermission('profile.update'),async(req,res)=>{
 try{res.json({user:await platformRegistry.updateSelf(req.auth.sub,req.body||{})});}catch(e){registryError(res,e);}
});

app.get('/admin/providers', requirePermission('providers.read'), async (req, res) => {
  const config = await providerConfig.getConfig();
  const { capabilityCatalog } = require('./providerDataService');
  res.json({ ...config, catalog: capabilityCatalog() });
});

app.post('/admin/providers', requirePermission('providers.manage'), async (req, res) => {
  try {
    const providerId = String(req.body?.providerId || req.body?.id || '').trim();
    const config = await providerConfig.setProvider(providerId, {
      enabled: req.body?.enabled,
      role: req.body?.role,
    });
    res.json(config);
  } catch (error) {
    res.status(['UNKNOWN_PROVIDER','PROVIDER_SELECTION_LIMIT'].includes(error.code) ? 400 : ['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code) ? 503 : 500).json({ error: error.code || 'provider_update_failed', message: error.message });
  }
});

app.put('/admin/providers/order', requirePermission('providers.manage'), async (req, res) => {
  try {
    const config = await providerConfig.setOrder({
      primary: String(req.body?.primary || '').trim(),
      backups: req.body?.backups,
    });
    res.json(config);
  } catch (error) {
    res.status(['UNKNOWN_PROVIDER', 'INVALID_BACKUPS', 'BACKUPS_NOT_SUPPORTED', 'PROVIDER_SELECTION_LIMIT'].includes(error.code) ? 400 : ['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code) ? 503 : 500).json({ error: error.code || 'provider_order_failed', message: error.message });
  }
});

app.put('/admin/providers/:providerId', requirePermission('providers.manage'), async (req, res) => {
  try {
    const config = await providerConfig.setProvider(req.params.providerId, {
      enabled: req.body?.enabled,
      role: req.body?.role,
    });
    res.json(config);
  } catch (error) {
    res.status(['UNKNOWN_PROVIDER','PROVIDER_SELECTION_LIMIT'].includes(error.code) ? 400 : ['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code) ? 503 : 500).json({ error: error.code || 'provider_update_failed', message: error.message });
  }
});


const { createModuleConfigStore } = require('./modules/admin/moduleConfig');
const { createManualSportsEventsStore } = require('./modules/sports/manualSportsEvents');
const manualSportsEventsStore = createManualSportsEventsStore();
const moduleConfigStore = createModuleConfigStore();

app.get('/admin/modules', requirePermission('settings.manage'), async (req, res) => {
  try {
    const config = await moduleConfigStore.getConfig();
    res.json({ catalog: moduleConfigStore.CATALOG, ...config });
  } catch (error) {
    res.status(500).json({ error: 'MODULE_CONFIG_READ_FAILED', message: error.message });
  }
});

app.put('/admin/modules/:moduleId', requirePermission('settings.manage'), async (req, res) => {
  try {
    const config = await moduleConfigStore.updateModule(req.params.moduleId, req.body || {}, req.auth || {});
    res.json({ catalog: moduleConfigStore.CATALOG, ...config });
  } catch (error) {
    const status = error.code === 'UNKNOWN_MODULE' ? 404
      : ['PERSISTENT_STORAGE_REQUIRED', 'PERSISTENT_STORAGE_FAILED', 'AUDIT_WRITE_FAILED'].includes(error.code) ? 503
      : error.code === 'INVALID_MODULE_CONFIG' ? 400 : 500;
    res.status(status).json({ error: error.code || 'MODULE_UPDATE_FAILED', message: error.message });
  }
});

app.get('/admin/audit-logs', requirePermission('audit.read'), async (req, res) => {
  try {
    const logs = await moduleConfigStore.getAuditLogs(req.query.limit);
    res.json({ logs });
  } catch (error) {
    res.status(500).json({ error: 'AUDIT_LOG_READ_FAILED', message: error.message });
  }
});


app.get('/admin/sports/events', requirePermission('events.read'), async (req, res) => {
  try {
    const events = await manualSportsEventsStore.list({
      sport: req.query.sport, date: req.query.date, mode: req.query.mode,
    });
    res.json({ events, count: events.length, source: 'admin' });
  } catch (error) {
    res.status(503).json({ error: error.code || 'MANUAL_EVENTS_READ_FAILED', message: error.message });
  }
});

app.post('/admin/sports/events', requirePermission('events.correct'), async (req, res) => {
  try {
    const event = await manualSportsEventsStore.create(req.body || {}, req.auth || {});
    res.status(201).json({ event });
  } catch (error) {
    const status = error.code === 'INVALID_EVENT' ? 400
      : error.code === 'PERSISTENT_STORAGE_REQUIRED' || error.code === 'PERSISTENT_STORAGE_FAILED' || error.code === 'AUDIT_WRITE_FAILED' ? 503 : 500;
    res.status(status).json({ error: error.code || 'MANUAL_EVENT_CREATE_FAILED', message: error.message });
  }
});

app.put('/admin/sports/events/:eventId', requirePermission('events.correct'), async (req, res) => {
  try {
    const event = await manualSportsEventsStore.update(req.params.eventId, req.body || {}, req.auth || {});
    res.json({ event });
  } catch (error) {
    const status = error.code === 'EVENT_NOT_FOUND' ? 404 : error.code === 'INVALID_EVENT' ? 400
      : ['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code) ? 503 : 500;
    res.status(status).json({ error: error.code || 'MANUAL_EVENT_UPDATE_FAILED', message: error.message });
  }
});

app.delete('/admin/sports/events/:eventId', requirePermission('events.correct'), async (req, res) => {
  try {
    res.json(await manualSportsEventsStore.remove(req.params.eventId, req.auth || {}));
  } catch (error) {
    const status = error.code === 'EVENT_NOT_FOUND' ? 404
      : ['PERSISTENT_STORAGE_REQUIRED','PERSISTENT_STORAGE_FAILED','AUDIT_WRITE_FAILED'].includes(error.code) ? 503 : 500;
    res.status(status).json({ error: error.code || 'MANUAL_EVENT_DELETE_FAILED', message: error.message });
  }
});

app.use(PROTECTED_API_PREFIXES, requireApiToken);
app.use('/predictions', async (req,res,next) => {
  if (req.method !== 'GET' || !/^\/(today|[0-9]+)$/.test(req.path)) return next();
  try {
    if (['OWNER','ADMINISTRATOR','admin'].includes(String(req.auth?.role||''))) return next();
    const userId=req.auth?.ownerUserId||req.auth?.sub;
    if (!userId) return res.status(401).json({error:'AUTH_REQUIRED',message:'Sign in to access AI predictions.'});
    await apiMarketplace.consumeAiPrediction(userId);
    next();
  } catch(error) {
    const status=error.code==='AI_UPGRADE_REQUIRED'||error.code==='AI_PREDICTION_QUOTA_EXCEEDED'||error.code==='SUBSCRIPTION_INACTIVE'?403:error.code==='API_QUOTA_STORE_UNAVAILABLE'?503:500;
    res.status(status).json({error:error.code||'AI_PREDICTION_ACCESS_FAILED',message:error.message,upgradeRequired:error.code==='AI_UPGRADE_REQUIRED'});
  }
});

// ─── League ID Maps ───────────────────────────────────────────────────────────
// API-Football leagueId → Football-Data.org competition code
const LEAGUE_MAP_FD = {
  39: 'PL',   // Premier League
  140: 'PD',   // La Liga
  135: 'SA',   // Serie A
  78: 'BL1',  // Bundesliga
  61: 'FL1',  // Ligue 1
  2: 'CL',   // Champions League
  3: 'EL',   // Europa League
  45: 'FAC',  // FA Cup
  848: 'ECCO', // Conference League (approx)
};

// API-Football leagueId → TheSportsDB league ID
const LEAGUE_MAP_TSDB = {
  39: 4328,  // Premier League
  140: 4335,  // La Liga
  135: 4332,  // Serie A
  78: 4331,  // Bundesliga
  61: 4334,  // Ligue 1
  2: 4480,  // UEFA Champions League
};

// Football-Data.org ID and API-Football teamId → TheSportsDB teamId
const TEAM_MAP_TSDB = {
  // Premier League (Football-Data.org IDs)
  57: 133604, // Arsenal
  58: 133601, // Aston Villa
  61: 133610, // Chelsea
  62: 133605, // Everton
  63: 133617, // Fulham
  64: 133602, // Liverpool
  65: 133613, // Manchester City
  66: 133612, // Manchester United
  67: 133615, // Newcastle United
  73: 133616, // Tottenham Hotspur
  76: 133607, // Wolverhampton Wanderers
  354: 134777, // Crystal Palace
  397: 133619, // Brighton & Hove Albion
  402: 133626, // Brentford
  351: 133624, // Nottingham Forest
  563: 133618, // West Ham United
  338: 133626, // Leicester City
  340: 133623, // Southampton
  349: 133629, // Ipswich Town
  1044: 133627, // AFC Bournemouth

  // La Liga
  81: 133739, // Barcelona
  86: 133738, // Real Madrid
  78: 133729, // Atletico Madrid
  77: 133727, // Athletic Club
  90: 133734, // Real Betis
  92: 133735, // Real Sociedad
  559: 133736, // Sevilla
  558: 133744, // Celta Vigo
  263: 133742, // Alaves
  264: 133740, // Espanyol
  298: 133743, // Girona

  // Bundesliga
  5: 133664, // Bayern Munich
  4: 133663, // Borussia Dortmund
  3: 133665, // Bayer Leverkusen
  28: 133667, // RB Leipzig
  19: 133669, // Eintracht Frankfurt
  11: 133671, // VfL Wolfsburg
  18: 133673, // Borussia Monchengladbach
  15: 133674, // FSV Mainz 05
  16: 133675, // FC Augsburg

  // Serie A
  109: 133676, // Juventus
  108: 133681, // Inter Milan
  98: 133670, // AC Milan
  99: 133678, // Fiorentina
  100: 133679, // AS Roma
  110: 133680, // Lazio
  113: 133682, // Napoli
  102: 133683, // Atalanta
  103: 133684, // Bologna
  104: 133685, // Cagliari

  // Ligue 1
  524: 133707, // Paris Saint-Germain
  516: 133705, // Marseille
  523: 133706, // Lyon
  548: 133704, // Monaco
  521: 133708, // Lille
  529: 133709, // Rennes
  518: 133710, // Montpellier
  522: 133711, // Nice
  547: 133712, // Reims

  // API-Football legacy ID aliases
  33: 133612, // Manchester United
  40: 133602, // Liverpool
  42: 133613, // Manchester City
  47: 133616, // Tottenham
  49: 133610, // Chelsea
  50: 133602, // Liverpool
  51: 133619, // Brighton
  52: 134777, // Crystal Palace
  157: 133664, // Bayern
  165: 133663, // Dortmund
  496: 133676, // Juventus
  505: 133681, // Inter
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function getCached(key) { return cache.get(key); }
function setCache(key, val, ttl) {
  cache.set(key, val, ttl);
  if (/^[a-zA-Z0-9:_-]{1,150}$/.test(String(key))) {
    sharedCache.set(`goalvibe:legacy:${key}`, val, ttl, Math.max(ttl * 6, 300)).catch(error => console.warn('[cache] Shared sports cache write failed:', error.message));
  }
}

// In-memory index of all seen matches by id for instant match details lookup
const MATCH_LOOKUP = new Map();
let ALL_SEASON_FIXTURES = [];

// Normalize Football-Data.org match → unified fixture shape
function normalizeFDFixture(match) {
  const homeScore = match.score?.fullTime?.home ?? null;
  const awayScore = match.score?.fullTime?.away ?? null;
  const isLive = ['IN_PLAY', 'PAUSED', 'HALF_TIME'].includes(match.status);
  const isFinished = ['FINISHED', 'AWARDED'].includes(match.status);

  const STATUS = {
    IN_PLAY: { short: '1H', long: '1st Half' },
    PAUSED: { short: 'HT', long: 'Halftime' },
    HALF_TIME: { short: 'HT', long: 'Halftime' },
    FINISHED: { short: 'FT', long: 'Match Finished' },
    TIMED: { short: 'NS', long: 'Not Started' },
    SCHEDULED: { short: 'NS', long: 'Not Started' },
    POSTPONED: { short: 'PST', long: 'Postponed' },
    CANCELLED: { short: 'CANC', long: 'Cancelled' },
  };
  const st = STATUS[match.status] ?? { short: 'NS', long: 'Not Started' };

  const fixtureObj = {
    fixture: {
      id: match.id,
      date: match.utcDate,
      status: { short: st.short, long: st.long, elapsed: null },
      referee: match.referees?.[0]?.name ?? '',
      venue: { name: match.venue ?? '', city: '' },
    },
    league: {
      id: match.competition?.id ?? 0,
      name: match.competition?.name ?? '',
      country: match.area?.name ?? '',
      logo: match.competition?.emblem ?? '',
      flag: '',
      round: match.matchday ? `Regular Season - ${match.matchday}` : '',
    },
    teams: {
      home: {
        id: match.homeTeam?.id ?? 0,
        name: match.homeTeam?.shortName ?? match.homeTeam?.name ?? '',
        logo: match.homeTeam?.crest ?? '',
        winner: isFinished && homeScore != null && awayScore != null ? homeScore > awayScore : null,
      },
      away: {
        id: match.awayTeam?.id ?? 0,
        name: match.awayTeam?.shortName ?? match.awayTeam?.name ?? '',
        logo: match.awayTeam?.crest ?? '',
        winner: isFinished && homeScore != null && awayScore != null ? awayScore > homeScore : null,
      },
    },
    goals: { home: homeScore, away: awayScore },
    score: {
      fulltime: { home: homeScore, away: awayScore },
      halftime: { home: match.score?.halfTime?.home ?? null, away: match.score?.halfTime?.away ?? null },
    },
    isLive,
  };

  MATCH_LOOKUP.set(Number(fixtureObj.fixture.id), fixtureObj);
  return fixtureObj;
}

// Normalize TheSportsDB event → unified fixture shape
function normalizeTSDBEvent(e) {
  const isFinished = e.strStatus === 'FT' || e.strStatus === 'Match Finished';
  const isLive = ['1H', '2H', 'HT', 'LIVE', 'In Progress'].includes(e.strStatus);
  const homeScore = e.intHomeScore != null ? parseInt(e.intHomeScore) : null;
  const awayScore = e.intAwayScore != null ? parseInt(e.intAwayScore) : null;
  const eventId = Number.parseInt(e.idEvent, 10);
  if (!Number.isFinite(eventId) || !e.strHomeTeam || !e.strAwayTeam ||
      (!e.strTimestamp && (!e.dateEvent || !e.strTime))) return null;
  const eventDate = e.strTimestamp || `${e.dateEvent}T${e.strTime}Z`;

  const fixtureObj = {
    fixture: {
      id: eventId,
      date: eventDate,
      status: {
        short: isFinished ? 'FT' : (isLive ? 'LIVE' : 'NS'),
        long: e.strStatus || (isFinished ? 'Match Finished' : 'Not Started'),
        elapsed: null,
      },
      referee: e.strOfficial || '',
      venue: { name: e.strVenue || '', city: e.strCity || '' },
    },
    league: {
      id: parseInt(e.idLeague) || 0,
      name: e.strLeague || '',
      country: e.strCountry || '',
      logo: e.strLeagueBadge || '',
      flag: '',
      round: e.intRound ? `Round ${e.intRound}` : '',
    },
    teams: {
      home: {
        id: parseInt(e.idHomeTeam) || 0,
        name: e.strHomeTeam,
        logo: e.strHomeTeamBadge || '',
        winner: isFinished && homeScore != null && awayScore != null ? homeScore > awayScore : null,
      },
      away: {
        id: parseInt(e.idAwayTeam) || 0,
        name: e.strAwayTeam,
        logo: e.strAwayTeamBadge || '',
        winner: isFinished && homeScore != null && awayScore != null ? awayScore > homeScore : null,
      },
    },
    goals: { home: homeScore, away: awayScore },
    score: {
      fulltime: { home: homeScore, away: awayScore },
      halftime: { home: null, away: null },
    },
    isLive,
  };

  MATCH_LOOKUP.set(Number(fixtureObj.fixture.id), fixtureObj);
  return fixtureObj;
}

// ─── Routes ───────────────────────────────────────────────────────────────────

// Health: report both legacy process cache and the shared Redis cache.
// Redis is checked with PING so "configured" is never mistaken for "reachable".
app.get('/health', async (req, res) => {
  const sharedCacheHealth = await sharedCache.getHealth();
  const legacyMemoryCacheKeys = cache.keys().length;
  const sharedMemoryCacheKeys = sharedCacheHealth.memoryKeys;
  const healthy = !sharedCacheHealth.configured || sharedCacheHealth.redisReachable;
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    uptime: Math.floor(process.uptime()),
    cache: {
      sharedRedisConfigured: sharedCacheHealth.configured,
      redisReachable: sharedCacheHealth.redisReachable,
      redisStatus: sharedCacheHealth.redisStatus,
      sharedMemoryCacheKeys,
      legacyMemoryCacheKeys,
      redisKeyCount: null,
      note: 'Redis key count is not scanned to avoid expensive production-wide key enumeration.',
    },
    cache_keys: sharedMemoryCacheKeys + legacyMemoryCacheKeys,
    timestamp: new Date().toISOString(),
  });
});

app.get('/providers/status', async (req, res) => {
  const providerState = await providerConfig.getConfig();
  const { capabilityCatalog } = require('./providerDataService');
  res.json({
    providerPriority: ['sportscore.com', 'sportapi.ai', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'football-data.org', 'thesportsdb', 'free-football-api', 'worldcup26'],
    providerCategories: {
      live_scores: ['sportscore.com', 'sportapi.ai', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'free-football-api', 'worldcup26'],
      fixtures: ['sportscore.com', 'sportapi.ai', 'espn', 'api-football', 'highlightly', 'allsportsapi', 'football-data.org', 'thesportsdb', 'free-football-api', 'worldcup26'],
      standings: ['football-data.org', 'thesportsdb', 'api-football'],
      match_details: ['espn', 'api-football'],
      lineups: ['espn', 'api-football'],
      events: ['espn', 'api-football'],
      statistics: ['espn', 'api-football'],
      world_cup_2026: ['espn', 'api-football'],
      team_profiles: ['thesportsdb', 'football-data.org', 'api-football'],
    },
    cache: { sharedRedisConfigured: Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN), fallback: 'process-memory', staleIfError: true },
    providerRuntime: Object.fromEntries([...PROVIDER_COOLDOWNS.entries()].map(([name, until]) => [name, { coolingDown: until > Date.now(), retryAt: new Date(until).toISOString() }])),
    capabilities: capabilityCatalog(),
    providerConfig: providerState,
    providers: {
      apiFootball: {
        configured: Boolean(API_FOOTBALL_KEY),
        ...apiFootballFailover.getStatus(),
      },
      footballData: { configured: Boolean(FOOTBALL_DATA_KEY) },
      espn: { configured: true, role: 'tertiary_fallback' },
      theSportsDb: { configured: true },
      sportApi: { configured: Boolean(process.env.SPORTAPI_KEY), role: 'secondary_fallback', baseUrl: sportApiService.SPORTAPI_BASE_URL },
      ...footballProviderAdapters.getStatus(),
      sportScore: { configured: !sportScoreModuleError, available: !sportScoreModuleError, error: sportScoreModuleError, role: 'primary_football_provider', baseUrl: sportScoreService.SPORT_SCORE_BASE_URL, attributionRequired: true },
      multiSport: { provider: 'ESPN', configured: true, supportedFeeds: MULTI_SPORT_FEEDS.length },
    },
  });

});

app.get('/service-info.json', async (req, res) => {
  const providerState = await providerConfig.getConfig();
  const { capabilityCatalog } = require('./providerDataService');
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    name: 'GoalVibe Live Sports API',
    version: '2',
    baseUrl: process.env.PUBLIC_API_BASE_URL || 'https://goalvibe.onrender.com',
    access: {
      price: 'free',
      apiKeyRequired: false,
      rateLimited: true,
    },
    providerMode: providerState.mode,
    selectedProviders: [providerState.primary, ...(providerState.backups || [])].filter(Boolean),
    providers: capabilityCatalog(),
    endpoints: {
      health: '/health',
      providerStatus: '/providers/status',
      capabilities: '/sports/data/capabilities',
      fixtures: '/fixtures/date/:date',
      liveFixtures: '/fixtures/live',
      matchStatistics: '/fixtures/:fixtureId/statistics',
      matchLineups: '/fixtures/:fixtureId/lineups',
      matchEvents: '/fixtures/:fixtureId/events',
      matchH2H: '/fixtures/:fixtureId/h2h',
      recommendations: '/recommendations/trending',
      predictions: '/predictions/today',
      teams: '/teams/:teamId',
      teamSquad: '/teams/:teamId/squad',
      teamFixtures: '/teams/:teamId/fixtures',
      playerProfile: '/players/:playerId',
    },
    limitations: [
      'Provider availability and freshness vary by selected source.',
      'Missing provider data is not inferred.',
      'Recommendations are informational and not betting advice.',
    ],
  });
});

function sendApiFootballFailure(res, error, fallbackProviders = []) {
  const rateLimited = apiFootballFailover.isRateLimitError(error);
  return res.status(rateLimited ? 503 : 502).json({
    error: rateLimited ? 'provider_rate_limited' : 'provider_failure',
    provider: 'api-football',
    message: rateLimited
      ? 'API-Football is rate-limited; configured fallback providers did not return usable data.'
      : error.message,
    retryAt: rateLimited ? error.retryAt || apiFootballFailover.getStatus().retryAt : undefined,
    fallbackProvidersTried: fallbackProviders,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Season Matches Preloader & Cache
// ─────────────────────────────────────────────────────────────────────────────
async function loadLeagueFixtures(code) {
  try {
    const r = await footballDataClient.get(`/competitions/${code}/matches`);
    const matches = r.data?.matches ?? [];
    const normalized = matches.map(normalizeFDFixture);
    console.log(`[preload] Loaded ${normalized.length} fixtures for ${code}`);
    return normalized;
  } catch (e) {
    const status = e.response?.status ? `HTTP ${e.response.status}` : 'network error';
    const providerMessage = e.response?.data?.message || e.response?.data?.error || e.message;
    console.warn(`[preload] Football-Data.org ${code} failed (${status}): ${providerMessage}`);
    return [];
  }
}

async function preloadAllFixtures() {
  if (process.env.ENABLE_FOOTBALL_DATA_PRELOAD !== 'true') {
    console.log('[preload] Disabled by default. Set ENABLE_FOOTBALL_DATA_PRELOAD=true to enable optional Football-Data.org season preload.');
    return;
  }
  if (!FOOTBALL_DATA_KEY) {
    console.log('[preload] Skipped: FOOTBALL_DATA_API_KEY is not configured; other live-score providers remain available.');
    return;
  }

  // Only preload competitions used by the app's supported league map.
  // Avoid unsupported aliases such as ELC, which can return HTTP 400.
  const codes = String(process.env.FOOTBALL_DATA_PRELOAD_COMPETITIONS || 'PL').split(',').map((code) => code.trim().toUpperCase()).filter((code) => /^[A-Z0-9]{2,8}$/.test(code));
  const all = [];
  for (const code of codes) {
    const list = await loadLeagueFixtures(code);
    all.push(...list);
    // Stay within the provider's request-rate limits.
    await new Promise(resolve => setTimeout(resolve, 6000));
  }
  ALL_SEASON_FIXTURES = all;
  console.log(`✅ [preload] Total cached fixtures in memory: ${ALL_SEASON_FIXTURES.length}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/live
// Source: Open World Live Feed (Real-Time) → Football-Data.org → API-Football
// ─────────────────────────────────────────────────────────────────────────────
function normalizeSimpleFixture(event, provider) {
  const home = event.homeName || event.home || '';
  const away = event.awayName || event.away || '';
  const date = event.date || event.time || event.kickoff || event.kickoff_time || '';
  if (!home || !away || !date || !Number.isFinite(Date.parse(date))) return null;
  const status = String(
    event.statusShort || event.status_text ||
    (event.isLive ? 'LIVE' : event.isFinished ? 'FT' : event.status || 'NS')
  );
  const statusKey = String(event.status || event.status_state || '').toLowerCase();
  const isLive = Boolean(event.isLive) ||
    /live|in.?play|in.?progress|playing/.test(statusKey);
  const isFinished = Boolean(event.isFinished) ||
    /finished|full.?time|completed|ft/.test(statusKey);
  const isUpcoming = !isLive && !isFinished;
  const homeScore = event.homeScore == null
    ? (event.home_score == null ? null : Number(event.home_score))
    : Number(event.homeScore);
  const awayScore = event.awayScore == null
    ? (event.away_score == null ? null : Number(event.away_score))
    : Number(event.awayScore);
  const id = event.providerFixtureId || event.id || `${home}-${away}-${date}`;
  const matchUrl = event.matchUrl || event.url || '';
  let matchSlug = event.providerMatchSlug || event.matchSlug || event.slug || '';
  if (!matchSlug && matchUrl) {
    try {
      const urlPath = new URL(matchUrl, 'https://sportscore.com').pathname;
      const parts = urlPath.split('/').filter(Boolean);
      matchSlug = parts[parts.length - 1] || '';
    } catch (_) {}
  }
  const shortStatus = isFinished
    ? 'FT'
    : event.isLive
      ? 'LIVE'
      : (event.statusShort || event.status_text || event.status || 'NS');
  const clockParts = String(event.displayClock || '').match(/^(\d+)(?:[:+])(\d{1,2})$/);
  const elapsedSeconds = clockParts
    ? (Number(clockParts[1]) * 60) + Number(clockParts[2])
    : (event.elapsed == null ? null : Number(event.elapsed) * 60);
  return {
    fixture: {
      id,
      date: new Date(date).toISOString(),
      timestamp: Math.floor(Date.parse(date) / 1000),
      timezone: 'UTC',
      referee: '',
      status: {
        short: shortStatus,
        long: status,
        elapsed: event.elapsed == null ? null : Number(event.elapsed),
        elapsedSeconds,
      },
    },
    league: { id: 0, name: event.league || event.competition || '', country: '', logo: '', flag: '', season: new Date(date).getUTCFullYear(), round: '' },
    teams: {
      home: { id: 0, name: home, logo: event.homeLogo || event.home_logo || '', winner: null },
      away: { id: 0, name: away, logo: event.awayLogo || event.away_logo || '', winner: null },
    },
    goals: { home: Number.isFinite(homeScore) ? homeScore : null, away: Number.isFinite(awayScore) ? awayScore : null },
    score: { halftime: { home: null, away: null }, fulltime: { home: isFinished && Number.isFinite(homeScore) ? homeScore : null, away: isFinished && Number.isFinite(awayScore) ? awayScore : null } },
    isLive,
    isFinished,
    isUpcoming,
    source: provider,
    sources: [provider],
    providerIds: {
      [provider]: String(id),
      ...(['sportscore','sportscore.com'].includes(provider) && event.providerMatchId ? { sportscore: String(event.providerMatchId) } : {}),
      ...(['sportscore','sportscore.com'].includes(provider) && matchSlug ? { sportscoreSlug: String(matchSlug) } : {}),
      ...(['sportscore','sportscore.com'].includes(provider) && (event.homeSlug || event.home_slug) ? { sportscoreHomeSlug: String(event.homeSlug || event.home_slug) } : {}),
      ...(['sportscore','sportscore.com'].includes(provider) && (event.awaySlug || event.away_slug) ? { sportscoreAwaySlug: String(event.awaySlug || event.away_slug) } : {}),
    },
  };
}

function normalizeParticipantName(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findMatchingEspnFixture(espnFixtures, sportScoreFixture) {
  const targetDate = sportScoreFixture.fixture?.date?.slice(0, 10);
  const home = normalizeParticipantName(sportScoreFixture.teams?.home?.name);
  const away = normalizeParticipantName(sportScoreFixture.teams?.away?.name);
  return espnFixtures.find((fixture) => {
    if (fixture.fixture?.date?.slice(0, 10) !== targetDate) return false;
    const fixtureHome = normalizeParticipantName(fixture.teams?.home?.name);
    const fixtureAway = normalizeParticipantName(fixture.teams?.away?.name);
    return (fixtureHome === home && fixtureAway === away) ||
      (fixtureHome === away && fixtureAway === home);
  }) || null;
}

async function enrichSportScoreFixtures(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length === 0) return fixtures;
  const selectedProviders = await providerConfig.getConfig();
  if (!selectedProviders.providers.espn?.enabled) return fixtures;
  const dates = [...new Set(fixtures.map((fixture) => fixture.fixture?.date?.slice(0, 10)).filter(Boolean))];
  const espnByDate = new Map();
  await Promise.all(dates.map(async (date) => {
    try {
      espnByDate.set(date, await espnService.getFixturesByDate(date));
    } catch (_) {
      espnByDate.set(date, []);
    }
  }));

  return fixtures.map((fixture) => {
    const date = fixture.fixture?.date?.slice(0, 10);
    const espn = findMatchingEspnFixture(espnByDate.get(date) || [], fixture);
    if (!espn) return fixture;
    return {
      ...fixture,
      fixture: { ...fixture.fixture, referee: espn.fixture?.referee || fixture.fixture?.referee || '' },
      league: {
        ...fixture.league,
        id: espn.league?.id || fixture.league?.id || 0,
        name: espn.league?.name || fixture.league?.name || '',
        country: espn.league?.country || fixture.league?.country || '',
        logo: espn.league?.logo || fixture.league?.logo || '',
      },
      teams: {
        home: { ...fixture.teams?.home, id: espn.teams?.home?.id || fixture.teams?.home?.id || 0 },
        away: { ...fixture.teams?.away, id: espn.teams?.away?.id || fixture.teams?.away?.id || 0 },
      },
      providerIds: {
        ...(fixture.providerIds || {}),
        espn: String(espn.fixture?.id),
      },
    };
  });
}

app.get('/fixtures/live', async (req, res) => {
  const providerState = await providerConfig.getConfig();
  const providerOrderKey = crypto.createHash('sha1').update([providerState.primary, ...(providerState.backups || [])].join(',')).digest('hex').slice(0,12);
  const cacheKey = `goalvibe:live:football:v3:${providerOrderKey}`;
  const cached = getCached(cacheKey) || await sharedCache.get(cacheKey);
  if (cached?.response?.length) {
    for (const fixture of cached.response) {
      if (fixture.fixture?.id) {
        MATCH_LOOKUP.set(Number(fixture.fixture.id), fixture);
      }
    }
    return res.json({ response: cached.response, count: cached.response.length, sources: cached.sources || ['cache'], source: 'cache', cacheAgeSeconds: 0 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const candidates = [
    { name: 'sportscore.com', id: 'sportscore', enabled: providerState.providers.sportscore?.enabled !== false, fetch: async () => enrichSportScoreFixtures(
      (await sportScoreService.getLiveFootballMatches())
        .map((m) => normalizeSimpleFixture(m, 'sportscore.com'))
        .filter(Boolean)
    ) },
    { name: 'sportapi.ai', id: 'sportapi', enabled: providerState.providers.sportapi?.enabled !== false && Boolean(process.env.SPORTAPI_KEY), fetch: async () => (await sportApiService.getSportLiveEvents('football')).map((m) => normalizeSimpleFixture(m, 'sportapi.ai')).filter(Boolean) },
    { name: 'espn', id: 'espn', enabled: providerState.providers.espn?.enabled !== false, fetch: () => espnService.getLiveFixtures() },
    { name: 'api-football', id: 'api-football', enabled: providerState.providers['api-football']?.enabled !== false && Boolean(API_FOOTBALL_KEY), fetch: async () => (await apiFootballClient.get('/fixtures', { params: { live: 'all' } })).data?.response || [] },
    { name: 'highlightly', id: 'highlightly', enabled: providerState.providers.highlightly?.enabled !== false && Boolean(process.env.HIGHLIGHTLY_API_KEY), fetch: async () => (await footballProviderAdapters.getHighlightlyFixtures(today)).filter((m) => m.isLive) },
    { name: 'allsportsapi', id: 'allsportsapi', enabled: providerState.providers.allsportsapi?.enabled !== false && Boolean(process.env.ALLSPORTS_API_KEY), fetch: () => footballProviderAdapters.getAllSportsLive() },
    { name: 'football-data', id: 'football-data', enabled: providerState.providers['football-data']?.enabled !== false, fetch: async () => ALL_SEASON_FIXTURES.filter(f => f.isLive || ['LIVE','1H','2H','HT'].includes(f.fixture?.status?.short)) },
    { name: 'thesportsdb', id: 'thesportsdb', enabled: providerState.providers.thesportsdb?.enabled !== false, fetch: async () => {
      try {
        const tsdbRes = await sportsDbClient.get('/eventsday.php', { params: { d: today, s: 'Soccer' } });
        const events = tsdbRes.data?.events ?? [];
        return events.map(normalizeTSDBEvent).filter(Boolean).filter(f => f.isLive || ['LIVE','1H','2H','HT'].includes(f.fixture?.status?.short));
      } catch (_) { return []; }
    } },
    { name: 'free-football-api', id: 'free-football-api', enabled: providerState.providers['free-football-api']?.enabled !== false, fetch: async () => {
      try {
        const freeRes = await footballProviderAdapters.getFreeFootballFixtures(today);
        return (freeRes.response || []).filter(f => f.isLive || ['LIVE','1H','2H','HT'].includes(f.fixture?.status?.short));
      } catch (_) { return []; }
    } },
    { name: 'worldcup26', id: 'worldcup26', enabled: providerState.providers.worldcup26?.enabled !== false, fetch: async () => footballProviderAdapters.getWorldCup26Fixtures() },
  ];
  const providerOrder = [providerState.primary, ...providerState.backups];
  candidates.sort((a, b) => {
    const aIndex = providerOrder.indexOf(a.id);
    const bIndex = providerOrder.indexOf(b.id);
    return (aIndex < 0 ? 999 : aIndex) - (bIndex < 0 ? 999 : bIndex);
  });

  const { results, tried } = await sharedCache.singleFlight(`${cacheKey}:refresh`, async () => {
    const results = [];
    const tried = [];
    const hasBackups = Array.isArray(providerState.backups) && providerState.backups.length > 0;
    for (const provider of candidates) {
      if (provider.enabled === false) continue;
      const cooldownUntil = PROVIDER_COOLDOWNS.get(provider.name) || 0;
      if (cooldownUntil > Date.now()) {
        tried.push(`${provider.name}(cooldown)`);
        continue;
      }
      tried.push(provider.name);
      try {
        const items = await provider.fetch();
        if (Array.isArray(items) && items.length) {
          PROVIDER_COOLDOWNS.delete(provider.name);
          results.push(items.map((item) => item.source ? item : { ...item, source: provider.name, sources: [provider.name] }));
          if (!hasBackups) {
            break;
          }
        }
      } catch (error) {
        const status = error.response?.status;
        const retryAfter = Number(error.response?.headers?.['retry-after']);
        const cooldownMs = status === 429
          ? (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 15 * 60 * 1000)
          : [401, 403].includes(status) ? 60 * 60 * 1000
          : [400, 404].includes(status) ? 6 * 60 * 60 * 1000
          : 30 * 1000;
        PROVIDER_COOLDOWNS.set(provider.name, Date.now() + cooldownMs);
        if (![400, 401, 403, 404, 429].includes(status)) {
          console.warn(`[fixtures/live] ${provider.name} failed; switching provider:`, error.message);
        }
      }
    }
    return { results, tried };
  });

  if (!results.length) {
    const stale = await sharedCache.getStale(cacheKey);
    if (stale?.response?.length) {
      return res.json({ response: stale.response, count: stale.response.length, sources: stale.sources || ['stale-cache'], source: 'stale-cache', stale: true });
    }
    return res.json({
      response: [],
      count: 0,
      sources: [],
      source: 'empty',
      message: 'No live matches currently available from configured providers.',
      providersTried: tried,
    });
  }

  const merged = mergeSportsEvents(results);
  for (const fixture of merged) {
    if (fixture.fixture?.id) MATCH_LOOKUP.set(Number(fixture.fixture.id), fixture);
  }
  const sources = [...new Set(merged.flatMap((fixture) => fixture.sources || [fixture.source]).filter(Boolean))];
  const payload = { response: merged, sources, refreshedAt: new Date().toISOString() };
  setCache(cacheKey, payload, 15);
  await sharedCache.set(cacheKey, payload, 15, 300);
  return res.json({
    response: merged,
    count: merged.length,
    sources,
    source: 'live-provider',
    providerPriority: ['sportscore.com', 'sportapi.ai', 'espn',  'api-football', 'highlightly', 'allsportsapi'],
    failover: { enabled: true, providersTried: tried, selected: sources[0] || null },
    cache: { ttlSeconds: 15, staleFallbackSeconds: 300 },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/date/:date   (yyyy-MM-dd)
// Source: Open World Feed (Full Day) → Season Cache → TSDB → API-Football
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/date/:date', async (req, res) => {
  const { date } = req.params;
  const providerState = await providerConfig.getConfig();
  const providerOrderKey = crypto.createHash('sha1').update([providerState.primary, ...(providerState.backups || [])].join(',')).digest('hex').slice(0,12);
  const cacheKey = `fixtures_${date}_${providerOrderKey}`;
  const cached = getCached(cacheKey) || await sharedCache.get(`goalvibe:legacy:${cacheKey}`);
  if (cached?.response?.length || Array.isArray(cached) && cached.length) {
    const response = Array.isArray(cached) ? cached : cached.response;
    return res.json({ response, count:response.length, source:'cache', cache:'hit' });
  }

  const candidates = [
    {
      id: 'sportscore',
      name: 'sportscore.com',
      enabled: providerState.providers.sportscore?.enabled !== false,
      fetch: async () => {
        const matched = await sportScoreService.getFootballFixtures(date, undefined, 100);
        return enrichSportScoreFixtures(
          matched.map(m => normalizeSimpleFixture(m, 'sportscore.com')).filter(Boolean)
        );
      }
    },
    {
      id: 'sportapi',
      name: 'sportapi.ai',
      enabled: providerState.providers.sportapi?.enabled !== false && Boolean(process.env.SPORTAPI_KEY),
      fetch: async () => {
        const matches = await sportApiService.getFixturesByDate(date);
        return enrichSportScoreFixtures(
          matches.map(m => normalizeSimpleFixture(m, 'sportapi.ai')).filter(Boolean)
        );
      }
    },
    {
      id: 'espn',
      name: 'espn',
      enabled: providerState.providers.espn?.enabled !== false,
      fetch: async () => espnService.getFixturesByDate(date)
    },
    {
      id: 'api-football',
      name: 'api-football',
      enabled: providerState.providers['api-football']?.enabled !== false && Boolean(API_FOOTBALL_KEY),
      fetch: async () => {
        const r = await apiFootballClient.get('/fixtures', { params: { date } });
        return r.data?.response || [];
      }
    },
    {
      id: 'highlightly',
      name: 'highlightly',
      enabled: providerState.providers.highlightly?.enabled !== false && Boolean(process.env.HIGHLIGHTLY_API_KEY),
      fetch: async () => footballProviderAdapters.getHighlightlyFixtures(date)
    },
    {
      id: 'allsportsapi',
      name: 'allsportsapi',
      enabled: providerState.providers.allsportsapi?.enabled !== false && Boolean(process.env.ALLSPORTS_API_KEY),
      fetch: async () => footballProviderAdapters.getAllSportsLive()
    },
    {
      id: 'football-data',
      name: 'football-data',
      enabled: providerState.providers['football-data']?.enabled !== false,
      fetch: async () => {
        if (ALL_SEASON_FIXTURES.length > 0) {
          return ALL_SEASON_FIXTURES.filter(f => f.fixture?.date?.slice(0, 10) === date);
        }
        return [];
      }
    },
    {
      id: 'thesportsdb',
      name: 'thesportsdb',
      enabled: providerState.providers.thesportsdb?.enabled !== false,
      fetch: async () => {
        try {
          const tsdbRes = await sportsDbClient.get('/eventsday.php', { params: { d: date, s: 'Soccer' } });
          const events = tsdbRes.data?.events ?? [];
          return events.map(normalizeTSDBEvent).filter(Boolean);
        } catch (_) { return []; }
      }
    },
    {
      id: 'free-football-api',
      name: 'free-football-api',
      enabled: providerState.providers['free-football-api']?.enabled !== false,
      fetch: async () => {
        try {
          const freeRes = await footballProviderAdapters.getFreeFootballFixtures(date);
          return freeRes.response || [];
        } catch (_) { return []; }
      }
    },
    {
      id: 'worldcup26',
      name: 'worldcup26',
      enabled: providerState.providers.worldcup26?.enabled !== false,
      fetch: async () => footballProviderAdapters.getWorldCup26Fixtures()
    }
  ];

  try {
    const allResults = [];
    for (const provider of candidates) {
      if (provider.enabled === false) continue;
      try {
        const items = await provider.fetch();
        if (Array.isArray(items) && items.length > 0) {
          allResults.push(items.map((item) => item.source ? item : { ...item, source: provider.name, sources: [provider.name] }));
        }
      } catch (e) {
        console.warn(`[date] Provider ${provider.name} failed for ${date}:`, e.message);
      }
    }

    const merged = allResults.length > 0 ? mergeSportsEvents(allResults) : [];
    for (const f of merged) {
      if (f.fixture?.id) MATCH_LOOKUP.set(Number(f.fixture.id), f);
    }
    setCache(cacheKey, merged, TTL.FIXTURES);
    return res.json({ response: merged, source: merged.length ? 'multi-provider-merged' : 'empty', count: merged.length });
  } catch (err) {
    console.error('[date] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/range?from=yyyy-MM-dd&to=yyyy-MM-dd
// Returns fixtures for a date window.
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/range', async (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.status(400).json({ error: 'from and to query params required' });

  const cacheKey = `fixtures_range_${from}_${to}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    if (ALL_SEASON_FIXTURES.length > 0) {
      const matched = ALL_SEASON_FIXTURES.filter(f => {
        const d = f.fixture?.date?.slice(0, 10);
        return d && d >= from && d <= to;
      });
      setCache(cacheKey, matched, TTL.FIXTURES);
      return res.json({ response: matched, source: 'football-data-season-cache', count: matched.length });
    }

    // Fallback: TheSportsDB range or empty
    return res.json({ response: [], source: 'empty', count: 0 });
  } catch (err) {
    console.error('[range] Error:', err.message);
    res.status(500).json({ error: 'Failed to fetch fixture range', message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /standings/:leagueId/:season
// FIX: Primary = Football-Data.org (full table) → Fallback TheSportsDB → API-Football
// ─────────────────────────────────────────────────────────────────────────────
app.get('/standings/:leagueId/:season', async (req, res) => {
  const leagueId = parseInt(req.params.leagueId);
  const season = parseInt(req.params.season);
  const cacheKey = `standings_${leagueId}_${season}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  // 1. Football-Data.org — full table, most accurate, current season
  const fdCode = LEAGUE_MAP_FD[leagueId];
  if (fdCode) {
    try {
      const r = await footballDataClient.get(`/competitions/${fdCode}/standings`);
      const tableData = r.data?.standings?.[0]?.table ?? [];
      if (tableData.length > 0) {
        const normalized = tableData.map((entry, idx) => ({
          rank: entry.position ?? idx + 1,
          team: {
            id: entry.team?.id ?? 0,
            name: entry.team?.shortName ?? entry.team?.name ?? '',
            logo: entry.team?.crest ?? '',
          },
          points: entry.points ?? 0,
          goalsDiff: entry.goalDifference ?? 0,
          group: 'Regular Season',
          form: '',
          status: 'same',
          description: '',
          all: {
            played: entry.playedGames ?? 0,
            win: entry.won ?? 0,
            draw: entry.draw ?? 0,
            lose: entry.lost ?? 0,
            goals: {
              for: entry.goalsFor ?? 0,
              against: entry.goalsAgainst ?? 0,
            },
          },
        }));
        setCache(cacheKey, normalized, TTL.STANDINGS);
        return res.json({ response: normalized, source: 'football-data.org' });
      }
    } catch (e) { console.warn('[standings] FD failed:', e.message); }
  }

  // 2. TheSportsDB fallback
  const tsdbId = LEAGUE_MAP_TSDB[leagueId];
  if (tsdbId) {
    try {
      const seasonStr = `${season}-${season + 1}`;
      const r = await sportsDbClient.get('/lookuptable.php', { params: { l: tsdbId, s: seasonStr } });
      if (r.data?.table?.length > 0) {
        const standings = r.data.table.map(item => ({
          rank: parseInt(item.intRank ?? 0),
          team: {
            id: parseInt(item.idTeam ?? 0),
            name: item.strTeam ?? '',
            logo: item.strBadge ? `${item.strBadge}/tiny` : '',
          },
          points: parseInt(item.intPoints ?? 0),
          goalsDiff: parseInt(item.intGoalDifference ?? 0),
          group: 'Regular Season',
          form: item.strForm ?? '',
          status: 'same',
          description: '',
          all: {
            played: parseInt(item.intPlayed ?? 0),
            win: parseInt(item.intWin ?? 0),
            draw: parseInt(item.intDraw ?? 0),
            lose: parseInt(item.intLoss ?? 0),
            goals: {
              for: parseInt(item.intGoalsFor ?? 0),
              against: parseInt(item.intGoalsAgainst ?? 0),
            },
          },
        }));
        setCache(cacheKey, standings, TTL.STANDINGS);
        return res.json({ response: standings, source: 'thesportsdb' });
      }
    } catch (e) { console.warn('[standings] TSDB failed:', e.message); }
  }

  // 3. API-Football last resort
  if (!API_FOOTBALL_KEY) {
    return res.status(503).json({
      error: 'provider_unavailable',
      message: 'No configured provider returned standings.',
      providersTried: ['football-data.org', 'thesportsdb'],
    });
  }
  try {
    const r = await apiFootballClient.get('/standings', { params: { league: leagueId, season } });
    const standings = r.data?.response?.[0]?.league?.standings?.[0] ?? [];
    setCache(cacheKey, standings, TTL.STANDINGS);
    return res.json({ response: standings, source: 'api-football-fallback' });
  } catch (err) {
    console.error('[standings] All sources failed:', err.message);
    sendApiFootballFailure(res, err, ['football-data.org', 'thesportsdb']);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /teams/:teamId
// Returns team info: bio, stadium, manager, colours, formed, logo, country
// Source: TheSportsDB (free, unlimited)
// ─────────────────────────────────────────────────────────────────────────────
// GET /teams/:teamId
// Returns team info: bio, stadium, manager, colours, formed, logo, country
// Source: TheSportsDB (mapped) → Football-Data.org + TheSportsDB search
// ─────────────────────────────────────────────────────────────────────────────
app.get('/teams/:teamId', async (req, res) => {
  const teamId = parseInt(req.params.teamId);
  const cacheKey = `team_${teamId}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  // 1. Try TheSportsDB mapped ID
  const tsdbId = TEAM_MAP_TSDB[teamId];
  if (tsdbId) {
    try {
      const r = await sportsDbClient.get('/lookupteam.php', { params: { id: tsdbId } });
      const team = r.data?.teams?.[0];
      if (team) {
        const data = {
          id: teamId,
          tsdbId: tsdbId,
          name: team.strTeam ?? '',
          shortName: team.strTeamShort ?? '',
          logo: team.strTeamBadge ?? '',
          banner: team.strTeamBanner ?? '',
          jersey: team.strTeamJersey ?? '',
          stadium: team.strStadium ?? '',
          stadiumCapacity: team.intStadiumCapacity ?? '',
          stadiumLocation: team.strStadiumLocation ?? '',
          stadiumImage: team.strStadiumThumb ?? '',
          city: team.strCity ?? '',
          country: team.strCountry ?? '',
          founded: team.intFormedYear ?? '',
          manager: team.strManager ?? '',
          description: team.strDescriptionEN ?? '',
          website: team.strWebsite ?? '',
          facebook: team.strFacebook ?? '',
          twitter: team.strTwitter ?? '',
          instagram: team.strInstagram ?? '',
          youtube: team.strYoutube ?? '',
          colours: team.strColour1 ? [team.strColour1, team.strColour2, team.strColour3].filter(Boolean) : [],
        };
        setCache(cacheKey, data, TTL.TEAM);
        return res.json({ response: data, source: 'thesportsdb' });
      }
    } catch (e) { console.warn('[team] TSDB lookup failed:', e.message); }
  }

  // 2. Try Football-Data.org /teams/:teamId
  let fdTeam = null;
  try {
    const r = await footballDataClient.get(`/teams/${teamId}`);
    fdTeam = r.data;
  } catch (_) { }

  if (fdTeam) {
    let tsdbExtra = null;
    const searchName = fdTeam.shortName || fdTeam.name;
    if (searchName) {
      try {
        const cleanName = encodeURIComponent(searchName.replace(/\s+(FC|AFC|CF|Calcio|BC)\b/gi, '').trim());
        const tr = await sportsDbClient.get(`/searchteams.php?t=${cleanName}`);
        tsdbExtra = tr.data?.teams?.[0];
      } catch (_) { }
    }

    const colours = (fdTeam.clubColors ?? '')
      .split('/')
      .map(c => c.trim().toLowerCase())
      .filter(Boolean);

    const data = {
      id: teamId,
      tsdbId: tsdbExtra?.idTeam ?? null,
      name: fdTeam.name ?? '',
      shortName: fdTeam.shortName ?? '',
      logo: fdTeam.crest ?? tsdbExtra?.strTeamBadge ?? '',
      banner: tsdbExtra?.strTeamBanner ?? '',
      jersey: tsdbExtra?.strTeamJersey ?? '',
      stadium: fdTeam.venue ?? tsdbExtra?.strStadium ?? '',
      stadiumCapacity: tsdbExtra?.intStadiumCapacity ?? '',
      stadiumLocation: tsdbExtra?.strStadiumLocation ?? '',
      stadiumImage: tsdbExtra?.strStadiumThumb ?? '',
      city: tsdbExtra?.strCity ?? fdTeam.address ?? '',
      country: tsdbExtra?.strCountry ?? '',
      founded: fdTeam.founded ? `${fdTeam.founded}` : (tsdbExtra?.intFormedYear ?? ''),
      manager: fdTeam.coach?.name ?? tsdbExtra?.strManager ?? '',
      description: tsdbExtra?.strDescriptionEN ?? '',
      website: fdTeam.website ?? tsdbExtra?.strWebsite ?? '',
      facebook: tsdbExtra?.strFacebook ?? '',
      twitter: tsdbExtra?.strTwitter ?? '',
      instagram: tsdbExtra?.strInstagram ?? '',
      youtube: tsdbExtra?.strYoutube ?? '',
      colours: colours.length > 0 ? colours : (tsdbExtra?.strColour1 ? [tsdbExtra.strColour1, tsdbExtra.strColour2].filter(Boolean) : []),
    };

    setCache(cacheKey, data, TTL.TEAM);
    return res.json({ response: data, source: 'football-data+thesportsdb' });
  }

  // 3. API-Football fallback
  if (API_FOOTBALL_KEY) {
    try {
      const r = await apiFootballClient.get('/teams', { params: { id: teamId } });
      const team = r.data?.response?.[0];
      if (team) {
        const data = {
          id: teamId,
          name: team.team?.name ?? '',
          logo: team.team?.logo ?? '',
          country: team.team?.country ?? '',
          founded: team.team?.founded ?? '',
          stadium: team.venue?.name ?? '',
          city: team.venue?.city ?? '',
          description: '',
          manager: '',
          colours: [],
        };
        setCache(cacheKey, data, TTL.TEAM);
        return res.json({ response: data, source: 'api-football-fallback' });
      }
    } catch (error) {
      if (apiFootballFailover.isRateLimitError(error)) {
        return sendApiFootballFailure(res, error, ['thesportsdb', 'football-data.org']);
      }
      console.warn('[team] API-Football failed:', error.message);
    }
  }

  if (!FOOTBALL_DATA_KEY && !API_FOOTBALL_KEY) {
    return res.status(503).json({
      error: 'provider_unavailable',
      message: 'No configured provider returned team details.',
      providersTried: ['thesportsdb', 'football-data.org'],
    });
  }
  return res.status(404).json({ error: 'team_not_found', teamId });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /teams/:teamId/squad
// Returns full squad with player photos, positions, nationality, age
// Source: TheSportsDB lookup_all_players → Football-Data.org /teams/:id squad
// ─────────────────────────────────────────────────────────────────────────────
app.get('/teams/:teamId/squad', async (req, res) => {
  const teamId = parseInt(req.params.teamId);
  const cacheKey = `squad_${teamId}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  // 1. Try TheSportsDB mapped ID
  const tsdbId = TEAM_MAP_TSDB[teamId];
  if (tsdbId) {
    try {
      const r = await sportsDbClient.get('/lookup_all_players.php', { params: { id: tsdbId } });
      const players = r.data?.player ?? [];
      if (players.length > 0) {
        const data = players.map(p => {
          const photo = p.strCutout || p.strThumb || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.strPlayer ?? 'Player')}&background=1E2430&color=00E676&size=256&bold=true`;
          return {
            id: parseInt(p.idPlayer ?? 0),
            name: p.strPlayer ?? '',
            photo: photo,
            position: p.strPosition ?? '',
            nationality: p.strNationality ?? '',
            birthDate: p.dateBorn ?? '',
            number: p.strNumber ?? '',
            height: p.strHeight ?? '',
            weight: p.strWeight ?? '',
            description: p.strDescriptionEN ?? '',
          };
        });
        setCache(cacheKey, data, TTL.SQUAD);
        return res.json({ response: data, source: 'thesportsdb' });
      }
    } catch (e) { console.warn('[squad] TSDB failed:', e.message); }
  }

  // 2. Try Football-Data.org /teams/:teamId (full official squad)
  try {
    const r = await footballDataClient.get(`/teams/${teamId}`);
    const squad = r.data?.squad ?? [];
    if (squad.length > 0) {
      const data = squad.map(p => ({
        id: p.id ?? 0,
        name: p.name ?? '',
        photo: `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name ?? 'Player')}&background=1E2430&color=00E676&size=256&bold=true`,
        position: p.position ?? 'Midfield',
        nationality: p.nationality ?? '',
        birthDate: p.dateOfBirth ?? '',
        number: p.shirtNumber ? `${p.shirtNumber}` : '',
        height: '',
        weight: '',
        description: '',
      }));
      setCache(cacheKey, data, TTL.SQUAD);
      return res.json({ response: data, source: 'football-data.org' });
    }
  } catch (e) { console.warn('[squad] FD failed:', e.message); }

  // 3. ESPN roster fallback for SportScore-enriched team IDs
  try {
    const roster = await espnService.getTeamRoster(teamId);
    if (roster.length > 0) {
      setCache(cacheKey, roster, TTL.SQUAD);
      return res.json({ response: roster, source: 'espn-roster' });
    }
  } catch (e) {
    console.warn('[squad] ESPN roster failed:', e.message);
  }

  // 4. Fallback: API-Football squad
  if (!API_FOOTBALL_KEY) {
    return res.status(503).json({
      error: 'provider_unavailable',
      message: 'No configured provider returned this team squad.',
      providersTried: ['thesportsdb', 'football-data.org'],
    });
  }
  try {
    const r = await apiFootballClient.get('/players/squads', { params: { team: teamId } });
    const players = r.data?.response?.[0]?.players ?? [];
    const data = players.map(p => ({
      id: p.id ?? 0,
      name: p.name ?? '',
      photo: p.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(p.name ?? 'Player')}&background=1E2430&color=00E676&size=256&bold=true`,
      position: p.position ?? '',
      nationality: '',
      birthDate: '',
      number: p.number ? `${p.number}` : '',
      height: '',
      weight: '',
      description: '',
    }));
    setCache(cacheKey, data, TTL.SQUAD);
    return res.json({ response: data, source: 'api-football-fallback' });
  } catch (err) {
    console.error('[squad] All sources failed:', err.message);
    sendApiFootballFailure(res, err, ['thesportsdb', 'football-data.org']);
  }
});


// ─────────────────────────────────────────────────────────────────────────────
// GET /teams/:teamId/fixtures?season=2024
// Returns team's season schedule (past + upcoming)
// Source: Preloaded season cache (instant) → Football-Data.org → API-Football fallback
// ─────────────────────────────────────────────────────────────────────────────
app.get('/teams/:teamId/fixtures', async (req, res) => {
  const teamId = parseInt(req.params.teamId);
  const season = req.query.season ?? `${new Date().getFullYear()}`;
  const cacheKey = `team_fixtures_${teamId}_${season}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  // 1. Search the preloaded season fixtures cache first (fastest, no API quota)
  if (ALL_SEASON_FIXTURES.length > 0) {
    const found = ALL_SEASON_FIXTURES.filter(f =>
      f.teams?.home?.id === teamId || f.teams?.away?.id === teamId
    );
    if (found.length > 0) {
      // Sort chronologically
      found.sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date));
      setCache(cacheKey, found, TTL.TEAM_FIX);
      return res.json({ response: found, source: 'preloaded-season-cache', count: found.length });
    }
  }

  // 2. Football-Data.org /teams/:id/matches
  try {
    const r = await footballDataClient.get(`/teams/${teamId}/matches`, { params: { season } });
    const matches = r.data?.matches ?? [];
    if (matches.length > 0) {
      const data = matches.map(normalizeFDFixture);
      data.sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date));
      setCache(cacheKey, data, TTL.TEAM_FIX);
      return res.json({ response: data, source: 'football-data.org' });
    }
  } catch (e) { console.warn('[team-fixtures] FD failed:', e.message); }

  // 3. Fallback: API-Football
  if (!API_FOOTBALL_KEY) {
    return res.status(503).json({
      error: 'provider_unavailable',
      message: 'No configured provider returned this team schedule.',
      providersTried: ['preloaded-season-cache', 'football-data.org'],
    });
  }
  try {
    const r = await apiFootballClient.get('/fixtures', { params: { team: teamId, season } });
    const data = r.data?.response ?? [];
    setCache(cacheKey, data, TTL.TEAM_FIX);
    return res.json({ response: data, source: 'api-football-fallback' });
  } catch (err) {
    console.error('[team-fixtures] All sources failed:', err.message);
    sendApiFootballFailure(res, err, [
      'preloaded-season-cache',
      'football-data.org',
    ]);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /teams/:teamId/stats?season=2024
// Returns team season statistics computed from preloaded fixtures
// ─────────────────────────────────────────────────────────────────────────────
app.get('/teams/:teamId/stats', async (req, res) => {
  const teamId = parseInt(req.params.teamId);
  const season = req.query.season ?? `${new Date().getFullYear()}`;
  const cacheKey = `team_stats_${teamId}_${season}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  // Prefer existing season data and Football-Data before spending API-Football quota.
  let fixtures = [];
  if (ALL_SEASON_FIXTURES.length > 0) {
    fixtures = ALL_SEASON_FIXTURES.filter(f =>
      f.teams?.home?.id === teamId || f.teams?.away?.id === teamId
    );
  }

  if (fixtures.length === 0) {
    try {
      const r = await footballDataClient.get(`/teams/${teamId}/matches`, { params: { season } });
      fixtures = (r.data?.matches ?? []).map(normalizeFDFixture);
    } catch (e) {
      console.warn('[team-stats] Football-Data failed:', e.message);
    }
  }

  let apiFootballError;
  if (fixtures.length === 0 && API_FOOTBALL_KEY) {
    try {
      const r = await apiFootballClient.get('/fixtures', {
        params: { team: teamId, season },
      });
      fixtures = r.data?.response ?? [];
    } catch (error) {
      apiFootballError = error;
    }
  }

  // Compute stats from finished fixtures only
  if (fixtures.length === 0) {
    if (apiFootballError) {
      return sendApiFootballFailure(res, apiFootballError, [
        'preloaded-season-cache',
        'football-data.org',
      ]);
    }
    return res.status(503).json({ error: 'provider_unavailable', message: 'No verified fixtures are available to calculate team statistics.' });
  }
  const finished = fixtures.filter(f =>
    ['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short) &&
    f.goals?.home != null && f.goals?.away != null
  );
  let wins = 0, draws = 0, losses = 0, goalsFor = 0, goalsAgainst = 0, cleanSheets = 0;
  const homeFixtures = [], awayFixtures = [];

  for (const f of finished) {
    const isHome = f.teams?.home?.id === teamId;
    const gf = isHome ? (f.goals?.home ?? 0) : (f.goals?.away ?? 0);
    const ga = isHome ? (f.goals?.away ?? 0) : (f.goals?.home ?? 0);
    goalsFor += gf;
    goalsAgainst += ga;
    if (ga === 0) cleanSheets++;
    if (gf > ga) wins++;
    else if (gf === ga) draws++;
    else losses++;
    if (isHome) homeFixtures.push(f); else awayFixtures.push(f);
  }

  const played = finished.length;
  const homeWins = homeFixtures.filter(f => (f.goals?.home ?? 0) > (f.goals?.away ?? 0)).length;
  const awayWins = awayFixtures.filter(f => (f.goals?.away ?? 0) > (f.goals?.home ?? 0)).length;

  // Last 5 form
  const last5 = finished.slice(-5).map(f => {
    const isHome = f.teams?.home?.id === teamId;
    const gf = isHome ? (f.goals?.home ?? 0) : (f.goals?.away ?? 0);
    const ga = isHome ? (f.goals?.away ?? 0) : (f.goals?.home ?? 0);
    return gf > ga ? 'W' : gf === ga ? 'D' : 'L';
  });

  const stats = {
    teamId,
    season,
    played,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    cleanSheets,
    homeRecord: { played: homeFixtures.length, wins: homeWins },
    awayRecord: { played: awayFixtures.length, wins: awayWins },
    avgGoalsScored: played > 0 ? (goalsFor / played).toFixed(2) : '0.00',
    avgGoalsConceded: played > 0 ? (goalsAgainst / played).toFixed(2) : '0.00',
    winRate: played > 0 ? `${Math.round((wins / played) * 100)}%` : '0%',
    form: last5,
    totalFixtures: fixtures.length,
    upcomingCount: fixtures.filter(f => f.fixture?.status?.short === 'NS').length,
  };

  setCache(cacheKey, stats, TTL.TEAM_FIX);
  return res.json({ response: stats, source: 'computed-from-fixtures' });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /news?team=Manchester+United&limit=10
// Returns latest news articles from free RSS feeds
// Sources: BBC Sport, Sky Sports, Goal.com, The Guardian
// ─────────────────────────────────────────────────────────────────────────────
const NEWS_FEEDS = [
  { name: 'BBC Sport', url: 'https://feeds.bbci.co.uk/sport/football/rss.xml' },
  { name: 'Sky Sports', url: 'https://www.skysports.com/rss/12040' },
  { name: 'Goal.com', url: 'https://www.goal.com/feeds/en/news' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/football/rss' },
  { name: 'ESPN FC', url: 'https://www.espn.com/espn/rss/soccer/news' },
];

app.get('/news', async (req, res) => {
  const team = (req.query.team ?? '').toLowerCase().trim();
  const limit = Math.min(parseInt(req.query.limit ?? '15'), 30);
  const cacheKey = `news_${team}_${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  const allArticles = [];

  const feedResults = await Promise.allSettled(
    NEWS_FEEDS.map(feed =>
      parser.parseURL(feed.url)
        .then(parsed => ({ source: feed.name, items: parsed.items ?? [] }))
        .catch(() => ({ source: feed.name, items: [] }))
    )
  );

  for (const r of feedResults) {
    if (r.status !== 'fulfilled') continue;
    const { source, items } = r.value;
    for (const item of items) {
      const title = (item.title ?? '').toLowerCase();
      const content = (item.contentSnippet ?? item.content ?? '').toLowerCase();

      // Filter by team name(s) if provided
      if (team) {
        const teams = team.split(',').map(t => t.trim()).filter(Boolean);
        if (teams.length > 0) {
          const matches = teams.some(t => title.includes(t) || content.includes(t));
          if (!matches) continue;
        }
      }

      allArticles.push({
        title: item.title ?? '',
        description: item.contentSnippet ?? item.summary ?? '',
        url: item.link ?? '',
        image: item.enclosure?.url
          ?? item['media:content']?.['$']?.url
          ?? item['media:thumbnail']?.['$']?.url
          ?? '',
        source: source,
        publishedAt: item.pubDate ?? item.isoDate ?? new Date().toISOString(),
      });
    }
  }

  // Sort newest first, deduplicate by title
  const seen = new Set();
  const deduplicated = allArticles
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .filter(a => {
      if (seen.has(a.title)) return false;
      seen.add(a.title);
      return true;
    })
    .slice(0, limit);

  setCache(cacheKey, deduplicated, TTL.NEWS);
  res.json({ response: deduplicated, source: 'rss-aggregator', count: deduplicated.length });
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /highlights?team=Manchester+United&limit=6
// Returns YouTube video thumbnails + links for latest team highlights
// Source: YouTube Data API v3 (moved to backend to cache & protect key)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/highlights', async (req, res) => {
  const team = req.query.team ?? '';
  const match = req.query.match ?? '';
  const queryStr = match || team;
  const limit = Math.min(parseInt(req.query.limit ?? '6'), 10);
  const cacheKey = `highlights_${queryStr.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  if (!queryStr) return res.status(400).json({ error: 'team or match query param required' });

  try {
    const currentYear = new Date().getFullYear();
    const searchQuery = match ? `${match} match highlights goals` : `${team} highlights ${currentYear}`;
    if (!YOUTUBE_API_KEY) throw new Error('YouTube provider is not configured.');
    const r = await youtubeClient.get('/search', {
      params: {
        part: 'snippet',
        q: searchQuery,
        type: 'video',
        order: 'relevance',
        maxResults: limit,
        key: YOUTUBE_API_KEY,
      },
    });

    const items = r.data?.items ?? [];
    const data = items.map(item => ({
      videoId: item.id?.videoId ?? '',
      title: item.snippet?.title ?? '',
      thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url ?? item.snippet?.thumbnails?.default?.url ?? '',
      channel: item.snippet?.channelTitle ?? '',
      publishedAt: item.snippet?.publishedAt ?? '',
      url: `https://www.youtube.com/watch?v=${item.id?.videoId}`,
    }));

    setCache(cacheKey, data, TTL.HIGHLIGHTS);
    return res.json({ response: data, source: 'youtube', count: data.length });
  } catch (err) {
    console.error('[highlights] YouTube failed:', err.message);

    // Unmetered YouTube RSS fallback: Sky Sports Football Highlights
    try {
      const feed = await parser.parseURL('https://www.youtube.com/feeds/videos.xml?channel_id=UCNAf1k0yIjyGu3k9BwAg3lg');
      const items = feed.items || [];
      const qLower = queryStr.toLowerCase();
      const matched = items.filter(it => it.title && it.title.toLowerCase().includes(qLower)).slice(0, limit);
      if (matched.length > 0) {
        const data = matched.map(it => {
          const rawId = it.id ? it.id.replace('yt:video:', '') : '';
          return {
            videoId: rawId,
            title: it.title || '',
            thumbnail: rawId ? `https://i.ytimg.com/vi/${rawId}/hqdefault.jpg` : '',
            channel: feed.title || '',
            publishedAt: it.pubDate || '',
            url: it.link || '',
          };
        }).filter((item) => item.videoId && item.title && item.url);
        setCache(cacheKey, data, TTL.HIGHLIGHTS);
        return res.json({ response: data, source: 'youtube-rss-fallback', count: data.length });
      }
      return res.json({ response: [], source: 'youtube-rss-fallback', count: 0 });
    } catch (rssErr) {
      console.warn('[highlights] RSS fallback failed:', rssErr.message);
    }

    return res.status(502).json({ error: 'provider_failure', provider: 'youtube', message: err.message });
  }
});

app.get('/live-streams', async (req, res) => {
  if (!YOUTUBE_API_KEY) {
    return res.status(503).json({ error: 'provider_unavailable', message: 'Live video provider is not configured.' });
  }
  try {
    const response = await youtubeClient.get('/search', {
      params: {
        part: 'snippet',
        type: 'video',
        eventType: 'live',
        q: req.query.query || 'football live stream',
        key: YOUTUBE_API_KEY,
        maxResults: Math.min(Number.parseInt(req.query.limit, 10) || 10, 10),
      },
    });
    const items = (response.data?.items || []).map((item) => ({
      id: item.id?.videoId || '',
      snippet: item.snippet || {},
    })).filter((item) => item.id);
    return res.json({ response: items, source: 'youtube', count: items.length });
  } catch (err) {
    return res.status(502).json({ error: 'provider_failure', provider: 'youtube', message: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Match Details Helpers
// ─────────────────────────────────────────────────────────────────────────────
async function findMatch(fixtureId) {
  const numId = Number(fixtureId);
  const selected = await providerConfig.getConfig();
  const cachedMatch = MATCH_LOOKUP.get(numId);
  if (cachedMatch) {
    const source = String(cachedMatch.source || cachedMatch.provider || '').toLowerCase();
    const allowed = [selected.primary, ...(selected.backups || [])].filter(Boolean)
      .some(id => source.includes(id) || Object.prototype.hasOwnProperty.call(cachedMatch.providerIds || {}, id));
    if (allowed) return cachedMatch;
  }

  // GoalVibe uses a synthetic numeric fixture ID for SportScore matches.
  // Resolve it against the dated fixtures endpoint (which includes upcoming and
  // completed events), then retain SportScore's real match ID/slug for details.
  if (selected.providers.sportscore?.enabled) {
  const baseDate = new Date().toISOString().slice(0, 10);
  const fixtureDates = [baseDate];
  for (const offset of [-1, 1]) {
    const date = new Date(`${baseDate}T12:00:00.000Z`);
    date.setUTCDate(date.getUTCDate() + offset);
    fixtureDates.push(date.toISOString().slice(0, 10));
  }
  for (const date of fixtureDates) {
    try {
      const sportScoreMatches = await sportScoreService.getFootballFixtures(date, undefined, 100);
      const match = sportScoreMatches.find((item) => Number(item.providerFixtureId || item.id) === numId);
      if (match) {
        const normalized = normalizeSimpleFixture(match, 'sportscore.com');
        const [enriched] = await enrichSportScoreFixtures([normalized]);
        MATCH_LOOKUP.set(numId, enriched);
        return enriched;
      }
    } catch (error) {
      console.warn(`[match] SportScore fixture lookup failed for ${date}:`, error.message);
    }
  }
  }

  // Try ESPN only when it is selected as primary or backup.
  if (selected.providers.espn?.enabled) {
    try {
      const summary = await espnService.getMatchSummary(fixtureId);
      if (summary && summary.header) {
        const comp = summary.header.competitions?.[0];
        if (comp) {
          const ev = { id:fixtureId, date:comp.date, status:comp.status, competitions:[comp], season:summary.header.season };
          const f = espnService.normalizeEspnEvent(ev);
          MATCH_LOOKUP.set(numId, f);
          return f;
        }
      }
    } catch (_) { }
  }

  // Football-Data is eligible only when explicitly selected.
  if (selected.providers['football-data']?.enabled) {
    try {
      const r = await footballDataClient.get(`/matches/${fixtureId}`);
      if (r.data) return normalizeFDFixture(r.data);
    } catch (_) { }
    const inCache = ALL_SEASON_FIXTURES.find(f => Number(f.fixture?.id) === numId);
    if (inCache) return inCache;
  }

  return null;
}

async function resolveEspnProviderFixtureId(match, fallbackId) {
  if (match?.providerIds?.espn) return match.providerIds.espn;
  if (!match?.fixture?.date) return fallbackId;
  try {
    const date = match.fixture.date.slice(0, 10);
    const espnFixtures = await espnService.getFixturesByDate(date);
    const resolved = findMatchingEspnFixture(espnFixtures, match);
    return resolved?.fixture?.id || fallbackId;
  } catch (_) {
    return fallbackId;
  }

  async function resolveApiFootballFixtureId(match, fallbackId) {
    if (!match?.fixture?.date) return fallbackId;
    try {
      const date = match.fixture.date.slice(0, 10);
      const response = await apiFootballClient.get('/fixtures', { params: { date } });
      const candidates = response.data?.response || [];
      const home = normalizeParticipantName(match.teams?.home?.name);
      const away = normalizeParticipantName(match.teams?.away?.name);
      const found = candidates.find((item) => {
        const itemHome = normalizeParticipantName(item.teams?.home?.name);
        const itemAway = normalizeParticipantName(item.teams?.away?.name);
        return (itemHome === home && itemAway === away) ||
          (itemHome === away && itemAway === home);
      });
      return found?.fixture?.id || fallbackId;
    } catch (_) {
      return fallbackId;
    }
  }
}

async function getSportScoreMatchDetail(match) {
  const providerId = match?.providerIds?.sportscore || match?.providerIds?.['sportscore.com'];
  const slug = match?.providerIds?.sportscoreSlug;
  if (!providerId && !slug) return null;
  // SportScore's widget API accepts the match ID slug through the `id` parameter.
  // The synthetic fixture ID is only used for GoalVibe routing and is not a widget ID.
  return sportScoreService.getMatch('football', slug || providerId, false);
}

function sportScoreDetailList(payload, keys) {
  const roots = [payload, payload?.match, payload?.data, payload?.response].filter(Boolean);
  for (const root of roots) {
    for (const key of keys) {
      const value = root?.[key];
      if (Array.isArray(value) && value.length) return value;
      if (value && typeof value === 'object') {
        if (Array.isArray(value.response)) return value.response;
        if (Array.isArray(value.items)) return value.items;
      }
    }
  }
  return [];
}

app.get('/fixtures/:fixtureId', async (req, res) => {
  const { fixtureId } = req.params;
  const cachedMatch = await findMatch(fixtureId);
  if (cachedMatch) return res.json({ response: cachedMatch, source: 'match-lookup' });
  const selected = await providerConfig.getConfig();
  if (!selected.providers['api-football']?.enabled || !API_FOOTBALL_KEY) {
    return res.status(503).json({ error:'provider_unavailable', message:'The selected provider set could not resolve this match detail.' });
  }
  try {
    const result = await apiFootballClient.get('/fixtures', { params: { id: fixtureId } });
    const match = result.data?.response?.[0];
    if (!match) return res.status(404).json({ error: 'fixture_not_found', fixtureId });
    MATCH_LOOKUP.set(Number(match.fixture.id), match);
    return res.json({ response: match, source: 'api-football' });
  } catch (err) {
    return sendApiFootballFailure(res, err);
  }
});

app.get('/fixtures/:fixtureId/statistics', async (req, res) => {
  const { fixtureId } = req.params;
  const providerState = await providerConfig.getConfig();
  const providerOrderKey = crypto.createHash('sha1').update([providerState.primary, ...(providerState.backups || [])].join(',')).digest('hex').slice(0,12);
  const cacheKey = `stats_${fixtureId}_${providerOrderKey}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    let match = null;
    try { match = await findMatch(fixtureId); } catch (_) {}
    const providerFixtureId = await resolveEspnProviderFixtureId(match, fixtureId);
    const sportScoreReference =
      match?.providerIds?.sportscoreSlug ||
      match?.providerIds?.sportscore ||
      fixtureId;
    try {
      const compatibleStats = await getData('sportscore', 'football', 'statistics', {
        id: sportScoreReference,
        slug: match?.providerIds?.sportscoreSlug || undefined,
        date: match?.fixture?.date?.slice(0, 10),
      });
      const rows = compatibleStats?.response;
      if (Array.isArray(rows) && rows.length) {
        setCache(cacheKey, rows, TTL.STATS);
        return res.json({ response:rows, source:'sportscore-compatible-fallback' });
      }
    } catch (e) {
      console.warn(`[stats] SportScore compatibility fallback failed for ${fixtureId}:`, e.message);
    }
    // SportScore's stable match ID is different from GoalVibe's synthetic numeric fixture ID.
    // Resolve and request the original provider match before querying unrelated provider IDs.
    if (match && providerState.providers.sportscore?.enabled) {
    try {
      const detail = await getSportScoreMatchDetail(match);
      const sportScoreStats = sportScoreDetailList(detail, ['statistics','stats','team_statistics','teamStats']);
      if (sportScoreStats.length) {
        setCache(cacheKey, sportScoreStats, TTL.STATS);
        return res.json({ response:sportScoreStats, source:'sportscore', provider:'sportscore' });
      }
    } catch (e) {
      console.warn(`[stats] SportScore detail failed for ${fixtureId}:`, e.message);
    }    }


    // 1. Try real ESPN boxscore statistics first
    if (providerState.providers.espn?.enabled) {
    try {
      const summary = await espnService.getMatchSummary(providerFixtureId);
      if (summary) {
        const realStats = espnService.extractStatistics(summary);
        if (realStats && realStats.length > 0) {
          setCache(cacheKey, realStats, TTL.STATS);
          return res.json({ response: realStats, source: 'open-live-boxscore' });
        }
      }
    } catch (e) {
      console.warn(`[stats] ESPN summary stats failed for ${fixtureId}:`, e.message);
    }    }


    // Compatibility fallback: ESPN and API-Football remain usable even when
    // they are not the configured primary or backup provider.
    if (providerState.providers.espn?.enabled !== true) {
      try {
        const fallbackSummary = await espnService.getMatchSummary(providerFixtureId);
        const fallbackStats = fallbackSummary
          ? espnService.extractStatistics(fallbackSummary)
          : [];
        if (fallbackStats?.length) {
          setCache(cacheKey, fallbackStats, TTL.STATS);
          return res.json({ response:fallbackStats, source:'espn-compatible-fallback' });
        }
      } catch (e) {
        console.warn(`[stats] ESPN compatibility fallback failed for ${fixtureId}:`, e.message);
      }
    }

    // Fallback: API-Football (flattened if returned)
    if (!API_FOOTBALL_KEY) {
      return res.status(503).json({ error: 'provider_unavailable', message: 'Match statistics provider is not configured.' });
    }
    const apiFootballFixtureId = await resolveApiFootballFixtureId(match, fixtureId);
    const r = await apiFootballClient.get('/fixtures/statistics', {
      params: { fixture: apiFootballFixtureId },
    });
    const raw = r.data?.response ?? [];
    const flattened = [];
    for (const entry of raw) {
      if (entry.team && Array.isArray(entry.statistics)) {
        for (const s of entry.statistics) {
          if (s.type && s.value != null) {
            flattened.push({ team: entry.team, type: s.type, value: s.value });
          }
        }
      }
    }
    setCache(cacheKey, flattened, TTL.STATS);
    return res.json({ response: flattened, source: 'api-football' });
  } catch (err) {
    console.error('[stats] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/:fixtureId/lineups
// Returns full tactical lineup with starters, substitutes, coach, formations
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/:fixtureId/lineups', async (req, res) => {
  const { fixtureId } = req.params;
  const providerState = await providerConfig.getConfig();
  const providerOrderKey = crypto.createHash('sha1').update([providerState.primary, ...(providerState.backups || [])].join(',')).digest('hex').slice(0,12);
  const cacheKey = `lineups_${fixtureId}_${providerOrderKey}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    let match = null;
    try { match = await findMatch(fixtureId); } catch (_) {}
    const providerFixtureId = await resolveEspnProviderFixtureId(match, fixtureId);
    const sportScoreReference =
      match?.providerIds?.sportscoreSlug ||
      match?.providerIds?.sportscore ||
      fixtureId;
    try {
      const compatibleLineups = await getData('sportscore', 'football', 'lineups', {
        id: sportScoreReference,
        slug: match?.providerIds?.sportscoreSlug || undefined,
        date: match?.fixture?.date?.slice(0, 10),
      });
      const rows = compatibleLineups?.response;
      if (Array.isArray(rows) && rows.length) {
        setCache(cacheKey, rows, TTL.LINEUPS);
        return res.json({ response:rows, source:'sportscore-compatible-fallback' });
      }
    } catch (e) {
      console.warn(`[lineups] SportScore compatibility fallback failed for ${fixtureId}:`, e.message);
    }
    if (match && providerState.providers.sportscore?.enabled) {
    try {
      const detail = await getSportScoreMatchDetail(match);
      const sportScoreLineups = sportScoreDetailList(detail, ['lineups','formations','rosters']);
      if (sportScoreLineups.length) {
        setCache(cacheKey, sportScoreLineups, TTL.LINEUPS);
        return res.json({ response:sportScoreLineups, source:'sportscore', provider:'sportscore' });
      }
    } catch (e) {
      console.warn(`[lineups] SportScore detail failed for ${fixtureId}:`, e.message);
    }    }


    // 1. Try real ESPN rosters first
    if (providerState.providers.espn?.enabled) {
    try {
      const summary = await espnService.getMatchSummary(providerFixtureId);
      if (summary) {
        const realLineups = espnService.extractLineups(summary);
        if (realLineups && realLineups.length > 0 && (realLineups[0]?.startXI?.length > 0 || realLineups[1]?.startXI?.length > 0)) {
          setCache(cacheKey, realLineups, TTL.LINEUPS);
          return res.json({ response: realLineups, source: 'open-live-rosters' });
        }
      }
    } catch (e) {
      console.warn(`[lineups] ESPN summary lineups failed for ${fixtureId}:`, e.message);
    }    }


    // Compatibility fallback: ESPN and API-Football can still supply a
    // lineup when the selected provider does not expose one.
    if (providerState.providers.espn?.enabled !== true) {
      try {
        const fallbackSummary = await espnService.getMatchSummary(providerFixtureId);
        const fallbackLineups = fallbackSummary
          ? espnService.extractLineups(fallbackSummary)
          : [];
        if (fallbackLineups?.length &&
            (fallbackLineups[0]?.startXI?.length || fallbackLineups[1]?.startXI?.length)) {
          setCache(cacheKey, fallbackLineups, TTL.LINEUPS);
          return res.json({ response:fallbackLineups, source:'espn-compatible-fallback' });
        }
      } catch (e) {
        console.warn(`[lineups] ESPN compatibility fallback failed for ${fixtureId}:`, e.message);
      }
    }

    // Fallback: API-Football
    if (!API_FOOTBALL_KEY) {
      return res.status(503).json({ error: 'provider_unavailable', message: 'Lineup provider is not configured.' });
    }
    const apiFootballFixtureId = await resolveApiFootballFixtureId(match, fixtureId);
    const r = await apiFootballClient.get('/fixtures/lineups', {
      params: { fixture: apiFootballFixtureId },
    });
    const data = r.data?.response ?? [];
    setCache(cacheKey, data, TTL.LINEUPS);
    return res.json({ response: data, source: 'api-football' });
  } catch (err) {
    console.error('[lineups] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/:fixtureId/events
// Returns match timeline events (Goals, Cards, Substitutions)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/:fixtureId/events', async (req, res) => {
  const { fixtureId } = req.params;
  const providerState = await providerConfig.getConfig();
  const providerOrderKey = crypto.createHash('sha1').update([providerState.primary, ...(providerState.backups || [])].join(',')).digest('hex').slice(0,12);
  const cacheKey = `events_${fixtureId}_${providerOrderKey}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    const match = await findMatch(fixtureId);
    const providerFixtureId = match?.providerIds?.espn || fixtureId;
    if (providerState.providers.sportscore?.enabled) {
    try {
      const detail = await getSportScoreMatchDetail(match);
      const sportScoreEvents = sportScoreDetailList(detail, ['events','timeline','incidents','match_events']);
      if (sportScoreEvents.length) {
        setCache(cacheKey, sportScoreEvents, TTL.EVENTS);
        return res.json({ response:sportScoreEvents, source:'sportscore', provider:'sportscore' });
      }
    } catch (e) {
      console.warn(`[events] SportScore detail failed for ${fixtureId}:`, e.message);
    }    }


    // 1. Try real ESPN match events/timeline
    if (providerState.providers.espn?.enabled) {
    try {
      const summary = await espnService.getMatchSummary(providerFixtureId);
      if (summary) {
        const realEvents = espnService.extractEvents(summary);
        if (realEvents && realEvents.length > 0) {
          setCache(cacheKey, realEvents, TTL.EVENTS);
          return res.json({ response: realEvents, source: 'open-live-timeline' });
        }
      }
    } catch (e) {
      console.warn(`[events] ESPN summary events failed for ${fixtureId}:`, e.message);
    }    }


    // Fallback: API-Football
    if (!providerState.providers['api-football']?.enabled || !API_FOOTBALL_KEY) {
      return res.status(503).json({ error: 'provider_unavailable', message: 'Match events provider is not configured.' });
    }
    const r = await apiFootballClient.get('/fixtures/events', { params: { fixture: fixtureId } });
    const data = r.data?.response ?? [];
    setCache(cacheKey, data, TTL.EVENTS);
    return res.json({ response: data, source: 'api-football' });
  } catch (err) {
    console.error('[events] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/:fixtureId/h2h
// Fixture-scoped H2H supports SportScore matches whose teams have no numeric IDs.
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/:fixtureId/h2h', async (req, res) => {
  const { fixtureId } = req.params;
  const cacheKey = `h2h_fixture_${fixtureId}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    const match = await findMatch(fixtureId);
    if (!match) {
      return res.status(404).json({
        error: 'fixture_not_found',
        message: 'The requested fixture could not be resolved.',
      });
    }

    const source = String(match.source || '').toLowerCase();
    if (source.includes('sportscore')) {
      const homeSlug = match.providerIds?.sportscoreHomeSlug;
      const awaySlug = match.providerIds?.sportscoreAwaySlug;
      if (!homeSlug || !awaySlug) {
        return res.status(503).json({
          error: 'provider_unavailable',
          message: 'Head-to-head team identifiers are unavailable.',
        });
      }

      const teamData = await sportScoreService.getTeam('football', homeSlug, 30);
      const matches = Array.isArray(teamData?.matches) ? teamData.matches : [];
      const encounters = matches
        .filter((item) =>
          item?.home_slug === awaySlug ||
          item?.away_slug === awaySlug ||
          item?.home === match.teams?.away?.name ||
          item?.away === match.teams?.away?.name
        )
        .map((item) => normalizeSimpleFixture(item, 'sportscore.com'))
        .filter(Boolean)
        .sort((a, b) => Date.parse(b.fixture.date) - Date.parse(a.fixture.date));

      setCache(cacheKey, encounters, TTL.H2H);
      return res.json({ response: encounters, source: 'sportscore', count: encounters.length });
    }

    const homeId = match.teams?.home?.id;
    const awayId = match.teams?.away?.id;
    if (!API_FOOTBALL_KEY || !homeId || !awayId) {
      return res.status(503).json({
        error: 'provider_unavailable',
        message: 'Head-to-head provider is not configured.',
      });
    }
    const r = await apiFootballClient.get('/fixtures/headtohead', {
      params: { h2h: `${homeId}-${awayId}`, last: 10 },
    });
    const encounters = r.data?.response ?? [];
    setCache(cacheKey, encounters, TTL.H2H);
    return res.json({ response: encounters, source: 'api-football', count: encounters.length });
  } catch (err) {
    console.error('[h2h] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /fixtures/h2h/:homeId/:awayId
// Returns full Head-to-Head history of meetings between the two clubs
// ─────────────────────────────────────────────────────────────────────────────
app.get('/fixtures/h2h/:homeId/:awayId', async (req, res) => {
  const { homeId, awayId } = req.params;
  const hId = parseInt(homeId);
  const aId = parseInt(awayId);
  const cacheKey = `h2h_${homeId}_${awayId}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache' });

  try {
    if (API_FOOTBALL_KEY) {
      const r = await apiFootballClient.get('/fixtures/headtohead', {
        params: { h2h: `${hId}-${aId}`, last: 10 },
      });
      const pastEncounters = r.data?.response ?? [];
      setCache(cacheKey, pastEncounters, TTL.H2H);
      return res.json({ response: pastEncounters, source: 'api-football', count: pastEncounters.length });
    }

    // Free fallback: resolve the ESPN team IDs from the match lookup, search
    // TheSportsDB by team name, then filter the team's recent events by opponent.
    const knownFixtures = [...MATCH_LOOKUP.values()];
    const homeName = knownFixtures.find((fixture) =>
      fixture.teams?.home?.id === hId || fixture.teams?.away?.id === hId
    );
    const awayName = knownFixtures.find((fixture) =>
      fixture.teams?.home?.id === aId || fixture.teams?.away?.id === aId
    );
    const homeTeamName = homeName?.teams?.home?.id === hId
      ? homeName.teams.home.name
      : homeName?.teams?.away?.name;
    const awayTeamName = awayName?.teams?.home?.id === aId
      ? awayName.teams.home.name
      : awayName?.teams?.away?.name;

    if (!homeTeamName || !awayTeamName) {
      return res.status(503).json({
        error: 'provider_unavailable',
        message: 'Match history provider could not resolve the requested teams.',
      });
    }

    const [homeSearch, awaySearch] = await Promise.all([
      sportsDbClient.get('/searchteams.php', { params: { t: homeTeamName } }),
      sportsDbClient.get('/searchteams.php', { params: { t: awayTeamName } }),
    ]);
    const homeTsdbId = homeSearch.data?.teams?.[0]?.idTeam;
    const awayTsdbId = awaySearch.data?.teams?.[0]?.idTeam;
    if (!homeTsdbId || !awayTsdbId) {
      return res.json({ response: [], source: 'thesportsdb', count: 0 });
    }
    const recent = await sportsDbClient.get('/eventslast.php', {
      params: { id: homeTsdbId },
    });
    const normalized = (recent.data?.results || [])
      .map(normalizeTSDBEvent)
      .filter(Boolean)
      .filter((fixture) => {
        const names = [fixture.teams.home.name, fixture.teams.away.name].map(normalizeParticipantName);
        return names.includes(normalizeParticipantName(homeTeamName)) &&
          names.includes(normalizeParticipantName(awayTeamName));
      });
    setCache(cacheKey, normalized, TTL.H2H);
    return res.json({ response: normalized, source: 'thesportsdb', count: normalized.length });
  } catch (err) {
    console.error('[h2h] Error:', err.message);
    sendApiFootballFailure(res, err);
  }
});

// ─── AI Predictions Helpers (Real Stats, Form, Standings, H2H, Boxscore) ────
function computeTeamStatsByIdOrName(teamId, teamName) {
  if (ALL_SEASON_FIXTURES.length === 0) return {};
  const cleanName = (teamName || '').toLowerCase().trim();
  const finished = ALL_SEASON_FIXTURES.filter(f => {
    const isFinished = ['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short);
    if (!isFinished || f.goals?.home == null || f.goals?.away == null) return false;
    const hId = f.teams?.home?.id;
    const aId = f.teams?.away?.id;
    if (teamId && (hId === teamId || aId === teamId)) return true;
    if (cleanName) {
      const hN = (f.teams?.home?.name || '').toLowerCase();
      const aN = (f.teams?.away?.name || '').toLowerCase();
      return (hN && (hN.includes(cleanName) || cleanName.includes(hN))) ||
        (aN && (aN.includes(cleanName) || cleanName.includes(aN)));
    }
    return false;
  });

  if (finished.length === 0) return {};
  finished.sort((a, b) => new Date(a.fixture?.date) - new Date(b.fixture?.date));

  let wins = 0, draws = 0, losses = 0, gfTotal = 0, gaTotal = 0;
  for (const f of finished) {
    const hId = f.teams?.home?.id;
    const hN = (f.teams?.home?.name || '').toLowerCase();
    const isHome = (teamId && hId === teamId) || (cleanName && (hN.includes(cleanName) || cleanName.includes(hN)));
    const gf = isHome ? f.goals.home : f.goals.away;
    const ga = isHome ? f.goals.away : f.goals.home;
    gfTotal += gf;
    gaTotal += ga;
    if (gf > ga) wins++;
    else if (gf === ga) draws++;
    else losses++;
  }
  const last5 = finished.slice(-5).map(f => {
    const hId = f.teams?.home?.id;
    const hN = (f.teams?.home?.name || '').toLowerCase();
    const isHome = (teamId && hId === teamId) || (cleanName && (hN.includes(cleanName) || cleanName.includes(hN)));
    const gf = isHome ? f.goals.home : f.goals.away;
    const ga = isHome ? f.goals.away : f.goals.home;
    return gf > ga ? 'W' : gf === ga ? 'D' : 'L';
  });
  const played = finished.length;
  return {
    played,
    wins,
    draws,
    losses,
    avgGoalsScored: (gfTotal / played).toFixed(2),
    avgGoalsConceded: (gaTotal / played).toFixed(2),
    form: last5,
  };
}

function findLeagueRanks(leagueId, homeName, awayName) {
  let homeRank = null;
  let awayRank = null;
  const keys = cache.keys().filter(k => k.startsWith('standings_'));
  for (const k of keys) {
    if (leagueId && !k.startsWith(`standings_${leagueId}_`)) continue;
    const table = getCached(k);
    if (!Array.isArray(table)) continue;
    const hClean = (homeName || '').toLowerCase();
    const aClean = (awayName || '').toLowerCase();
    for (const row of table) {
      const tName = (row.team?.name || '').toLowerCase();
      if (!homeRank && tName && (tName.includes(hClean) || hClean.includes(tName))) homeRank = row.rank;
      if (!awayRank && tName && (tName.includes(aClean) || aClean.includes(tName))) awayRank = row.rank;
    }
    if (homeRank || awayRank) break;
  }
  return { homeRank, awayRank };
}

function findH2HMatches(homeId, awayId, homeName, awayName) {
  if (ALL_SEASON_FIXTURES.length === 0) return [];
  const hClean = (homeName || '').toLowerCase();
  const aClean = (awayName || '').toLowerCase();
  return ALL_SEASON_FIXTURES.filter(f => {
    const isFin = ['FT', 'AET', 'PEN'].includes(f.fixture?.status?.short) &&
      f.goals?.home != null && f.goals?.away != null;
    if (!isFin) return false;
    const fidH = f.teams?.home?.id;
    const fidA = f.teams?.away?.id;
    if (homeId && awayId && ((fidH === homeId && fidA === awayId) || (fidH === awayId && fidA === homeId))) {
      return true;
    }
    const fnH = (f.teams?.home?.name || '').toLowerCase();
    const fnA = (f.teams?.away?.name || '').toLowerCase();
    return hClean && aClean && (
      ((fnH.includes(hClean) || hClean.includes(fnH)) && (fnA.includes(aClean) || aClean.includes(fnA))) ||
      ((fnH.includes(aClean) || aClean.includes(fnH)) && (fnA.includes(hClean) || hClean.includes(fnA)))
    );
  });
}

// ─── Trending Match Recommendations ──────────────────────────────────────────
// GET /recommendations/trending
// Returns live and upcoming fixtures ranked by live status, coverage and
// competition popularity. This is a recommendation feed, not a betting tip.
app.get('/recommendations/trending', async (req, res) => {
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 10, 1), 20);
  const cacheKey = `recommendations_trending_${limit}`;
  const isRefresh = req.query.refresh === 'true' || req.query.fresh === 'true';
  const cached = isRefresh ? null : getCached(cacheKey);
  if (cached) {
    return res.json({
      response: cached,
      source: 'cache',
      count: cached.length,
      disclaimer: 'Recommendations are for informational and entertainment use.',
    });
  }

  try {
    const providerState = await providerConfig.getConfig();
    let rawMatches = [];

    if (providerState.providers.sportscore?.enabled) {
      const payload = await sportScoreService.getMatches('football', 50);
      rawMatches = Array.isArray(payload?.matches)
        ? payload.matches
        : Array.isArray(payload?.data?.matches)
          ? payload.data.matches
          : Array.isArray(payload?.response)
            ? payload.response
            : [];
    }

    // Keep the endpoint useful if the primary provider changes or the widget
    // temporarily returns no records.
    if (rawMatches.length === 0) {
      rawMatches = [...MATCH_LOOKUP.values()]
        .filter((match) =>
          String(match?.source || '').toLowerCase().includes('sportscore')
        )
        .map((match) => ({
          home: match.teams?.home?.name,
          away: match.teams?.away?.name,
          time: match.fixture?.date,
          status: match.isLive ? 'live' : match.fixture?.status?.short,
          home_score: match.goals?.home,
          away_score: match.goals?.away,
          competition: match.league?.name,
          home_slug: match.providerIds?.sportscoreHomeSlug,
          away_slug: match.providerIds?.sportscoreAwaySlug,
          url: match.providerIds?.sportscoreSlug
            ? `/football/match/${match.providerIds.sportscoreSlug}`
            : '',
        }));
    }

    const now = Date.now();
    const ranked = rawMatches
      .map((raw) => {
        const fixture = normalizeSimpleFixture(raw, 'sportscore.com');
        if (!fixture || (!fixture.isLive && !fixture.isUpcoming)) return null;

        const kickoff = Date.parse(fixture.fixture.date);
        const hoursUntilKickoff = Math.max(0, (kickoff - now) / 3600000);
        const coverage = raw.coverage_mlive === true;
        const popularCompetition = raw.competition_popular === true;
        let trendScore = 0;
        let reason = 'Upcoming fixture';

        if (fixture.isLive) {
          trendScore += 1000;
          reason = coverage ? 'Live match with live coverage' : 'Live now';
        } else {
          trendScore += 400;
          trendScore += Math.max(0, 120 - hoursUntilKickoff * 2);
        }
        if (coverage) trendScore += 300;
        if (popularCompetition) {
          trendScore += 150;
          if (!fixture.isLive) reason = 'Popular competition';
        }

        return {
          ...fixture,
          recommendation: {
            trendScore,
            reason,
            live: fixture.isLive,
            coverage,
            popularCompetition,
          },
        };
      })
      .filter(Boolean)
      .sort((a, b) =>
        b.recommendation.trendScore - a.recommendation.trendScore ||
        Date.parse(a.fixture.date) - Date.parse(b.fixture.date)
      )
      .slice(0, limit);

    if (ranked.length === 0) {
      return res.status(503).json({
        error: 'recommendations_unavailable',
        message: 'No trending fixtures are currently available.',
      });
    }

    setCache(cacheKey, ranked, TTL.RECOMMENDATIONS);
    return res.json({
      response: ranked,
      source: 'sportscore-trending',
      count: ranked.length,
      disclaimer: 'Recommendations are for informational and entertainment use.',
    });
  } catch (err) {
    console.error('[recommendations/trending] Error:', err.message);
    return res.status(502).json({
      error: 'recommendation_provider_failure',
      message: err.message,
    });
  }
});

// ─── AI Predictions Endpoints ─────────────────────────────────────────────────
// GET /predictions/today
// Returns AI predictions for top matches taking place today and upcoming fixtures
app.get('/predictions/today', async (req, res) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const cacheKey = `predictions_today_${todayStr}`;
  const isRefresh = req.query.refresh === 'true' || req.query.fresh === 'true';
  const cached = isRefresh ? null : getCached(cacheKey);
  if (cached) return res.json({ response: cached, source: 'cache', count: cached.length });

  try {
    let fixtures = [];

    // 1. Try daily matches from ESPN service for today
    try {
      const espnMatches = await espnService.getFixturesByDate(todayStr);
      if (espnMatches && espnMatches.length > 0) {
        fixtures.push(...espnMatches);
        for (const f of espnMatches) {
          MATCH_LOOKUP.set(Number(f.fixture.id), f);
        }
      }
    } catch (e) {
      console.warn('[predictions/today] ESPN error for today:', e.message);
    }

    // If fewer than 10 matches today, append tomorrow's marquee games
    if (fixtures.length < 10) {
      try {
        const tomorrowMatches = await espnService.getFixturesByDate(tomorrow);
        if (tomorrowMatches && tomorrowMatches.length > 0) {
          fixtures.push(...tomorrowMatches);
          for (const f of tomorrowMatches) {
            MATCH_LOOKUP.set(Number(f.fixture.id), f);
          }
        }
      } catch (e) {
        console.warn('[predictions/today] ESPN error for tomorrow:', e.message);
      }
    }

    // 2. Fallback to season fixtures
    if (fixtures.length === 0 && ALL_SEASON_FIXTURES.length > 0) {
      fixtures = ALL_SEASON_FIXTURES.filter(f => {
        const d = f.fixture?.date?.slice(0, 10);
        return d === todayStr || d === tomorrow;
      });
    }

    // 3. Fallback to any available upcoming fixtures if still empty
    if (fixtures.length === 0 && ALL_SEASON_FIXTURES.length > 0) {
      fixtures = ALL_SEASON_FIXTURES.slice(0, 15);
    }

    const topFixtures = fixtures.slice(0, 16);
    const predictions = await Promise.all(
      topFixtures.map(async (match) => {
        try {
          const homeTeam = match.teams?.home;
          const awayTeam = match.teams?.away;
          const homeStats = computeTeamStatsByIdOrName(homeTeam?.id, homeTeam?.name);
          const awayStats = computeTeamStatsByIdOrName(awayTeam?.id, awayTeam?.name);
          const h2h = findH2HMatches(homeTeam?.id, awayTeam?.id, homeTeam?.name, awayTeam?.name);
          const { homeRank, awayRank } = findLeagueRanks(match.league?.id, homeTeam?.name, awayTeam?.name);
          return await predictionService.generatePrediction(match, homeStats, awayStats, h2h, { homeRank, awayRank });
        } catch (err) {
          console.warn(`[predictions/today] Error for fixture ${match.fixture?.id}:`, err.message);
          return null;
        }
      })
    );

    const validPredictions = predictions.filter(Boolean);
    validPredictions.sort((a, b) => b.confidence - a.confidence);

    setCache(cacheKey, validPredictions, TTL.PREDICTIONS);
    return res.json({ response: validPredictions, source: 'ai-prediction-engine', count: validPredictions.length });
  } catch (err) {
    console.error('[predictions/today] Error:', err.message);
    res.status(500).json({ error: 'Failed to generate predictions for today', message: err.message });
  }
});

// GET /predictions/:fixtureId
// Returns detailed AI prediction and tactical breakdown for a specific fixture
app.get('/predictions/:fixtureId', async (req, res) => {
  const { fixtureId } = req.params;
  const fid = Number(fixtureId);
  const cacheKey = `prediction_${fixtureId}`;
  const isRefresh = req.query.refresh === 'true' || req.query.fresh === 'true';
  const cached = isRefresh ? null : getCached(cacheKey);
  if (cached && !req.query.live) return res.json({ response: cached, source: 'cache' });

  try {
    let match = MATCH_LOOKUP.get(fid);
    if (!match && ALL_SEASON_FIXTURES.length > 0) {
      match = ALL_SEASON_FIXTURES.find(f => Number(f.fixture?.id) === fid);
    }

    if (!match) {
      const todayStr = new Date().toISOString().slice(0, 10);
      try {
        const espnMatches = await espnService.getFixturesByDate(todayStr);
        if (espnMatches && espnMatches.length > 0) {
          for (const f of espnMatches) {
            MATCH_LOOKUP.set(Number(f.fixture.id), f);
          }
          match = MATCH_LOOKUP.get(fid);
        }
      } catch (e) { }
    }

    if (!match) return res.status(404).json({ error: 'fixture_not_found', fixtureId });

    const homeTeam = match.teams?.home;
    const awayTeam = match.teams?.away;
    const homeStats = computeTeamStatsByIdOrName(homeTeam?.id, homeTeam?.name);
    const awayStats = computeTeamStatsByIdOrName(awayTeam?.id, awayTeam?.name);
    const h2h = findH2HMatches(homeTeam?.id, awayTeam?.id, homeTeam?.name, awayTeam?.name);
    const { homeRank, awayRank } = findLeagueRanks(match.league?.id, homeTeam?.name, awayTeam?.name);

    // Enrich with ESPN live boxscore / lineups summary when available
    let liveStats = null;
    let lineupSummary = '';
    try {
      const summary = await espnService.getMatchSummary(fixtureId);
      if (summary) {
        const rosters = espnService.extractLineups(summary);
        if (rosters.length > 0) {
          lineupSummary = rosters
            .map(r => `${r.team.name} (${r.formation}): ${(r.startXI || []).slice(0, 4).map(p => p.player.name).join(', ')}`)
            .join(' | ');
        }
        const box = espnService.extractStatistics(summary);
        if (box.length > 0) {
          const getStatVal = (tId, label) => {
            const row = box.find(s => s.team.id === tId && (s.type || '').toLowerCase().includes(label));
            return parseInt(row?.value) || 0;
          };
          liveStats = {
            homeShotsOnTarget: getStatVal(homeTeam?.id, 'on target') || getStatVal(homeTeam?.id, 'on goal'),
            awayShotsOnTarget: getStatVal(awayTeam?.id, 'on target') || getStatVal(awayTeam?.id, 'on goal'),
            homeRedCards: getStatVal(homeTeam?.id, 'red'),
            awayRedCards: getStatVal(awayTeam?.id, 'red'),
          };
        }
      }
    } catch (_) {}

    const prediction = await predictionService.generatePrediction(match, homeStats, awayStats, h2h, {
      homeRank,
      awayRank,
      liveStats,
      lineupSummary,
    });

    if (!match.isLive) {
      setCache(cacheKey, prediction, TTL.PREDICTIONS);
    }
    return res.json({ response: prediction, source: 'ai-prediction-engine' });
  } catch (err) {
    console.error(`[prediction] Error generating prediction for ${fixtureId}:`, err.message);
    res.status(500).json({ error: 'Failed to generate prediction', message: err.message });
  }
});

// ─── Fan Match Polls (Compatible with MatchFanPollWidget) ──────────────────────
const fanPollsStore = new Map();

function getOrCreatePoll(fixtureId) {
  const key = String(fixtureId);
  if (!fanPollsStore.has(key)) {
    const seed = parseInt(key, 10) || 42;
    const home = 35 + (seed % 25);
    const draw = 18 + (seed % 14);
    const away = 100 - home - draw;
    fanPollsStore.set(key, { home, draw, away, totalVotes: home + draw + away });
  }
  return fanPollsStore.get(key);
}

app.get('/polls/:fixtureId', (req, res) => {
  const poll = getOrCreatePoll(req.params.fixtureId);
  res.json({ response: poll });
});

app.post('/polls/:fixtureId', (req, res) => {
  const { choice } = req.body || {};
  if (!['home', 'draw', 'away'].includes(choice)) {
    return res.status(400).json({ error: 'Invalid choice. Must be home, draw, or away.' });
  }
  const poll = getOrCreatePoll(req.params.fixtureId);
  poll[choice] += 1;
  poll.totalVotes += 1;
  res.json({ response: poll });
});

// ─── FIFA World Cup 2026 & ESPN Soccer Hub ────────────────────────────────────
app.get('/worldcup26', async (req, res) => {
  try {
    const [wcResp, newsResp] = await Promise.all([
      axios.get('https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/scoreboard', { timeout: 6000 }),
      axios.get('https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world/news', { timeout: 6000 }),
    ]);

    const events = (wcResp.data?.events || []).map((ev) => {
      const comp = ev.competitions?.[0];
      const competitors = comp?.competitors || [];
      const home = competitors.find((c) => c.homeAway === 'home') || {};
      const away = competitors.find((c) => c.homeAway === 'away') || {};
      if (!ev.id || !home.team?.displayName || !away.team?.displayName) return null;
      const status = comp?.status?.type || {};
      return {
        id: ev.id,
        name: ev.shortName || ev.name || '',
        date: ev.date || '',
        venue: comp?.venue?.fullName || '',
        statusShort: status.shortDetail || status.state || 'NS',
        isLive: status.state === 'in',
        homeName: home.team.displayName,
        homeLogo: home.team?.logo || '',
        homeScore: home.score == null ? null : Number(home.score),
        awayName: away.team.displayName,
        awayLogo: away.team?.logo || '',
        awayScore: away.score == null ? null : Number(away.score),
      };
    }).filter(Boolean);

    const articles = (newsResp.data?.articles || []).slice(0, 10).map((a) => ({
      headline: a.headline || '',
      description: a.description || '',
      published: a.published || '',
      image: a.images?.[0]?.url || '',
      url: a.links?.web?.href || '',
    }));

    res.json({
      response: {
        tournament: 'FIFA World Cup 2026',
        hosts: 'USA • Canada • Mexico',
        matches: events,
        news: articles,
      },
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load World Cup 2026 data', message: err.message });
  }
});

app.get('/soccer/espn/:slug/:resource', async (req, res) => {
  const { slug, resource } = req.params;
  if (!['scoreboard', 'news', 'teams', 'leaders'].includes(resource)) {
    return res.status(400).json({ error: 'Unsupported resource' });
  }
  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/${resource}`;
    const resp = await axios.get(url, { timeout: 6000 });
    res.json({ response: resp.data });
  } catch (err) {
    res.status(500).json({ error: 'ESPN fetch failed', message: err.message });
  }
});

app.get('/leagues/:leagueId/fixtures', async (req, res) => {
  const { leagueId } = req.params;
  const season = Number.parseInt(req.query.season, 10) || new Date().getFullYear();
  if (!API_FOOTBALL_KEY) {
    return res.status(503).json({ error: 'provider_unavailable', message: 'Competition fixtures provider is not configured.' });
  }
  try {
    const result = await apiFootballClient.get('/fixtures', {
      params: { league: leagueId, season },
    });
    const fixtures = result.data?.response ?? [];
    for (const fixture of fixtures) {
      if (fixture.fixture?.id) MATCH_LOOKUP.set(Number(fixture.fixture.id), fixture);
    }
    return res.json({ response: fixtures, source: 'api-football', count: fixtures.length });
  } catch (err) {
    return sendApiFootballFailure(res, err, ['espn']);
  }
});

app.get('/players/:playerId', async (req, res) => {
  const playerRef = String(req.params.playerId || '').trim();
  const season = Number.parseInt(req.query.season, 10) || new Date().getFullYear();
  if (!playerRef || playerRef.length > 160) return res.status(400).json({ error:'INVALID_PLAYER_REFERENCE' });

  const selected = await providerConfig.getConfig();
  const order = [selected.primary, ...(selected.backups || [])].filter(Boolean).slice(0, 3);
  const cacheKey = `goalvibe:player-profile:${crypto.createHash('sha256').update(JSON.stringify({order,playerRef,season})).digest('hex')}`;
  const cached = await sharedCache.get(cacheKey);
  if (cached?.response) return res.json({ ...cached, cache:'hit' });

  const routes = {
    sportscore:{ resource:'player', params:{slug:playerRef} },
    sportapi:{ resource:'players', params:{id:playerRef,slug:playerRef} },
    'api-football':{ resource:'players', params:{id:Number.parseInt(playerRef,10),season} },
    thesportsdb:{ resource:'players', params:{id:playerRef} },
  };
  const failures = [];
  for (const provider of order) {
    const route = routes[provider];
    if (!route || (provider === 'api-football' && (!Number.isInteger(route.params.id) || route.params.id <= 0))) {
      failures.push({provider,error:'PLAYER_RESOURCE_UNSUPPORTED'});
      continue;
    }
    try {
      const { getData } = require('./providerDataService');
      const data = await getData(provider,'football',route.resource,route.params);
      const response = data?.response ?? data?.data ?? data;
      const usable = Array.isArray(response) ? response.length > 0 : response && typeof response === 'object' && Object.keys(response).length > 0;
      if (!usable) { failures.push({provider,error:'EMPTY_PROVIDER_RESPONSE'}); continue; }
      const payload = { response, provider, source:provider, selectedProviders:order, providerMode:order.length > 1 ? 'multi' : 'single', fallbackAttempted:failures.length > 0 };
      await sharedCache.set(cacheKey,payload,21600,86400);
      return res.json({ ...payload, cache:'miss' });
    } catch (error) {
      failures.push({provider,error:error.code || error.message || 'PROVIDER_FAILURE'});
    }
  }
  return res.status(502).json({ error:'PLAYER_DATA_UNAVAILABLE', message:'No selected provider returned this player profile. Check the player reference and selected provider capabilities.', failures, selectedProviders:order });
});

// ─── Top Scorers, Assists, Tournament Brackets & Global League Catalog ───────
app.get('/leagues/:leagueId/scorers', async (req, res) => {
  const { leagueId } = req.params;
  const season = Number.parseInt(req.query.season, 10) || new Date().getFullYear();
  let apiFootballError;
  if (API_FOOTBALL_KEY) {
    try {
      const [scorersResponse, assistsResponse] = await Promise.all([
        apiFootballClient.get('/players/topscorers', { params: { league: leagueId, season } }),
        apiFootballClient.get('/players/topassists', { params: { league: leagueId, season } }),
      ]);
      const mapLeaders = (items, stat) => (items || []).map((item, index) => {
        const stats = item.statistics?.[0] || {};
        return {
          rank: index + 1,
          playerId: item.player?.id || null,
          name: item.player?.name || '',
          photo: item.player?.photo || '',
          team: stats.team?.name || '',
          teamLogo: stats.team?.logo || '',
          value: stats.goals?.[stat] ?? null,
        };
      }).filter((item) => item.playerId && item.name && item.value != null);
      return res.json({
        response: {
          scorers: mapLeaders(scorersResponse.data?.response, 'total'),
          assists: mapLeaders(assistsResponse.data?.response, 'assists'),
        },
        source: 'api-football',
      });
    } catch (error) {
      if (!apiFootballFailover.isRateLimitError(error)) {
        return sendApiFootballFailure(res, error);
      }
      apiFootballError = error;
    }
  }

  try {
    const data = await espnService.getLeagueLeaders(leagueId);
    return res.json({
      response: data,
      source: apiFootballError ? 'espn-rate-limit-fallback' : 'espn',
      ...(apiFootballError ? {
        providerFailover: {
          from: 'api-football',
          to: 'espn',
          retryAt: apiFootballError.retryAt || apiFootballFailover.getStatus().retryAt,
        },
      } : {}),
    });
  } catch (error) {
    if (apiFootballError) {
      return sendApiFootballFailure(res, apiFootballError, ['espn']);
    }
    return res.status(502).json({
      error: 'provider_failure',
      provider: 'espn',
      message: error.message,
    });
  }
});

app.get('/leagues/:leagueId/brackets', async (req, res) => {
  const { leagueId } = req.params;
  const season = Number.parseInt(req.query.season, 10) || new Date().getFullYear();
  let apiFootballError;
  if (API_FOOTBALL_KEY) {
    try {
      const result = await apiFootballClient.get('/fixtures', {
        params: { league: leagueId, season },
      });
      const rounds = {};
      for (const fixture of result.data?.response || []) {
        const home = fixture.teams?.home?.name;
        const away = fixture.teams?.away?.name;
        if (!home || !away) continue;
        const round = fixture.league?.round || 'Round';
        (rounds[round] ||= []).push({
          id: fixture.fixture?.id,
          home,
          homeScore: fixture.goals?.home,
          away,
          awayScore: fixture.goals?.away,
          status: fixture.fixture?.status?.short || '',
        });
      }
      return res.json({ response: rounds, source: 'api-football' });
    } catch (error) {
      if (!apiFootballFailover.isRateLimitError(error)) {
        return sendApiFootballFailure(res, error);
      }
      apiFootballError = error;
    }
  }

  try {
    const rounds = await espnService.getLeagueBracket(leagueId);
    return res.json({
      response: rounds,
      source: apiFootballError ? 'espn-rate-limit-fallback' : 'espn',
      ...(apiFootballError ? {
        providerFailover: {
          from: 'api-football',
          to: 'espn',
          retryAt: apiFootballError.retryAt || apiFootballFailover.getStatus().retryAt,
        },
      } : {}),
    });
  } catch (error) {
    if (apiFootballError) {
      return sendApiFootballFailure(res, apiFootballError, ['espn']);
    }
    return res.status(502).json({
      error: 'provider_failure',
      provider: 'espn',
      message: error.message,
    });
  }
});

app.get('/leagues/catalog', async (req, res) => {
  const season = Number.parseInt(req.query.season, 10) || new Date().getFullYear();
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  let apiFootballError;
  if (API_FOOTBALL_KEY) {
    try {
      const result = await apiFootballClient.get('/leagues', {
        params: { season, page, ...(req.query.country ? { country: req.query.country } : {}) },
      });
      const leagues = (result.data?.response || []).map((item) => ({
        id: item.league?.id,
        name: item.league?.name || '',
        country: item.country?.name || '',
        logo: item.league?.logo || '',
        flag: item.country?.flag || '',
        season,
        type: item.league?.type || '',
      })).filter((item) => item.id && item.name);
      if (leagues.length) {
        const countries = [...new Set(leagues.map((item) => item.country).filter(Boolean))];
        return res.json({
          response: leagues,
          paging: result.data?.paging || { current: page, total: page },
          countries,
          season,
          source: 'api-football',
        });
      }
    } catch (error) {
      if (!apiFootballFailover.isRateLimitError(error)) {
        apiFootballError = error;
      } else {
        apiFootballError = error;
      }
      apiFootballError = error;
    }
  }

  const leagues = espnService.MAJOR_LEAGUES.map((league) => ({
      id: league.id,
      name: league.name,
      country: league.country,
      logo: league.logo,
      flag: '',
      season,
      type: 'league',
    }));
  return res.json({
    response: leagues,
    paging: { current: 1, total: 1 },
    countries: [...new Set(leagues.map((league) => league.country))],
    season,
    source: apiFootballError ? 'espn-rate-limit-fallback' : 'espn',
    providerStatus: apiFootballError
      ? {
          apiFootball: 'rate_limited',
          retryAt: apiFootballError.retryAt || apiFootballFailover.getStatus().retryAt,
        }
      : { apiFootball: API_FOOTBALL_KEY ? 'unavailable' : 'not_configured' },
  });
});

// ─── SportScore Football API ─────────────────────────────────────────────────
app.get('/sportscore/football/matches', async (req, res) => {
  if (!(await providerConfig.isEnabled('sportscore'))) {
    return res.status(503).json({ error: 'provider_disabled', provider: 'sportscore.com', message: 'This provider is disabled by the administrator.' });
  }
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 50);
  const cacheKey = `sportscore_football_${limit}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json({ ...cached, source: 'cache' });
  try {
    const matches = await sportScoreService.getFootballMatches(limit);
    const payload = {
      response: matches,
      count: matches.length,
      source: 'sportscore.com',
      attribution: { text: 'Powered by SportScore', url: 'https://sportscore.com/' },
    };
    setCache(cacheKey, payload, 60);
    return res.json(payload);
  } catch (error) {
    return res.status(502).json({
      error: 'provider_failure',
      provider: 'sportscore.com',
      message: 'SportScore football data is temporarily unavailable.',
    });
  }
});

// ─── SportAPI.ai Multi-Sport Proxy ────────────────────────────────────────────
app.get('/sportapi/:sport/live', async (req, res) => {
  if (!(await providerConfig.isEnabled('sportapi'))) {
    return res.status(503).json({ error: 'provider_disabled', provider: 'sportapi.ai', message: 'This provider is disabled by the administrator.' });
  }
  try {
    const data = await sportApiService.getSportLiveEvents(req.params.sport);
    res.json({ response: data, count: data.length, source: 'sportapi.ai' });
  } catch (err) {
    res.status(process.env.SPORTAPI_KEY ? 502 : 503).json({
      error: process.env.SPORTAPI_KEY ? 'provider_failure' : 'provider_unavailable',
      provider: 'sportapi.ai',
      message: err.message,
    });
  }
});

app.get('/sportapi/:sport/fixtures', async (req, res) => {
  if (!(await providerConfig.isEnabled('sportapi'))) {
    return res.status(503).json({ error: 'provider_disabled', provider: 'sportapi.ai', message: 'This provider is disabled by the administrator.' });
  }
  try {
    const data = await sportApiService.getSportFixtures(req.params.sport, req.query.date);
    res.json({ response: data, count: data.length, source: 'sportapi.ai' });
  } catch (err) {
    res.status(process.env.SPORTAPI_KEY ? 502 : 503).json({
      error: process.env.SPORTAPI_KEY ? 'provider_failure' : 'provider_unavailable',
      provider: 'sportapi.ai',
      message: err.message,
    });
  }
});

app.get('/sportapi/:sport/leagues/:leagueId/standings', async (req, res) => {
  if (!(await providerConfig.isEnabled('sportapi'))) {
    return res.status(503).json({ error: 'provider_disabled', provider: 'sportapi.ai', message: 'This provider is disabled by the administrator.' });
  }
  try {
    const data = await sportApiService.getSportStandings(req.params.sport, req.params.leagueId);
    res.json({ response: data, source: 'sportapi.ai' });
  } catch (err) {
    res.status(process.env.SPORTAPI_KEY ? 502 : 503).json({
      error: process.env.SPORTAPI_KEY ? 'provider_failure' : 'provider_unavailable',
      provider: 'sportapi.ai',
      message: err.message,
    });
  }
});

// ─── Multi-Sport Real-Time Live Scores ────────────────────────────────────────
const MULTI_SPORT_FEEDS = [
  // Football (Soccer)
  { sport: 'Football', league: 'Premier League', path: 'soccer/eng.1' },
  { sport: 'Football', league: 'Champions League', path: 'soccer/uefa.champions' },
  { sport: 'Football', league: 'La Liga', path: 'soccer/esp.1' },
  // Basketball
  { sport: 'Basketball', league: 'NBA', path: 'basketball/nba' },
  { sport: 'Basketball', league: 'WNBA', path: 'basketball/wnba' },
  { sport: 'Basketball', league: 'NCAA', path: 'basketball/mens-college-basketball' },
  // Tennis
  { sport: 'Tennis', league: 'ATP', path: 'tennis/atp' },
  { sport: 'Tennis', league: 'WTA', path: 'tennis/wta' },
  // Cricket
  { sport: 'Cricket', league: 'International / IPL', path: 'cricket/icc.odi' },
  { sport: 'Cricket', league: 'T20', path: 'cricket/icc.t20' },
  // Rugby
  { sport: 'Rugby', league: 'Rugby Union', path: 'rugby/rugby-union' },
  { sport: 'Rugby', league: 'Rugby League', path: 'rugby-league/nrl' },
  // Baseball
  { sport: 'Baseball', league: 'MLB', path: 'baseball/mlb' },
  { sport: 'Baseball', league: 'NCAA', path: 'baseball/college-baseball' },
  // Ice Hockey
  { sport: 'Ice Hockey', league: 'NHL', path: 'hockey/nhl' },
  // American Football
  { sport: 'American Football', league: 'NFL', path: 'football/nfl' },
  { sport: 'American Football', league: 'NCAA', path: 'football/college-football' },
  // Volleyball, Handball, Badminton, Table Tennis
  { sport: 'Volleyball', league: 'International', path: 'volleyball/mens-college-volleyball' },
  { sport: 'Handball', league: 'International', path: 'handball/ihf' },
  { sport: 'Badminton', league: 'BWF', path: 'badminton/bwf' },
  { sport: 'Table Tennis', league: 'ITTF', path: 'table-tennis/ittf' },
  // Motorsport
  { sport: 'Motorsport', league: 'Formula 1', path: 'racing/f1' },
  { sport: 'Motorsport', league: 'NASCAR', path: 'racing/nascar-premier' },
  // Boxing / MMA
  { sport: 'Boxing/MMA', league: 'UFC / MMA', path: 'mma/ufc' },
  { sport: 'Boxing/MMA', league: 'Boxing', path: 'boxing/boxing' },
];

async function handleSportsLive(req, res) {
  const mode = String(req.query.mode || 'all').toLowerCase();
  const requestedDate = typeof req.query.date === 'string' ? req.query.date : undefined;
  if (!['all', 'live', 'upcoming', 'results'].includes(mode)) return res.status(400).json({ error:'invalid_mode', allowed:['all','live','upcoming','results'] });
  if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) return res.status(400).json({ error:'invalid_date', message:'date must use YYYY-MM-DD.' });
  const state = await providerConfig.getConfig();
  const providerId = state.primary;
  if (!providerId || state.providers?.[providerId]?.enabled !== true) {
    return res.status(503).json({ error:'NO_PROVIDER_SELECTED', message:'Enable exactly one sports data provider in Admin > Providers.', response:[], count:0, counts:{live:0,upcoming:0,results:0}, sources:[], providerMode:'single' });
  }
  const providerNames = { sportscore:'sportscore.com', sportapi:'sportapi.ai', espn:'espn', 'api-football':'api-football', highlightly:'highlightly', allsportsapi:'allsportsapi', 'football-data':'football-data.org', thesportsdb:'thesportsdb', 'free-football-api':'free-football-api', worldcup26:'worldcup26' };
  const source = providerNames[providerId] || providerId;
  const todayUtc = new Date().toISOString().slice(0,10);
  const dates = requestedDate ? [requestedDate] : providerId === 'allsportsapi' ? [todayUtc] : Array.from({length:8},(_,offset)=>new Date(Date.UTC(new Date().getUTCFullYear(),new Date().getUTCMonth(),new Date().getUTCDate()+offset-1)).toISOString().slice(0,10));
  const cacheKey = 'sports_single_' + providerId + '_' + mode + '_' + (requestedDate || 'rolling-8-days');
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);
  try {
    const attemptedProviders = [];
    const providerFailures = [];
    const resolvedSources = [];
    const byDate = await Promise.all(dates.map(async (day) => {
      try {
        const selected = await fetchSelected(state, 'football', 'matches', {
          date:day,
          mode,
          limit:100,
        });
        const records = selected.result?.response ?? [];
        attemptedProviders.push(...selected.attempted);
        providerFailures.push(...selected.failures);
        const resolvedName = providerNames[selected.provider] || selected.provider;
        if (!resolvedSources.includes(resolvedName)) resolvedSources.push(resolvedName);
        return (Array.isArray(records) ? records : []).map((event) => {
          const fixtureDate = event.date || event.fixture?.date || event.utcDate || null;
          const statusShort = event.statusShort || event.fixture?.status?.short || event.fixture?.status?.long || event.status || '';
          const homeName = event.homeName || event.teams?.home?.name || event.homeTeam?.name || '';
          const awayName = event.awayName || event.teams?.away?.name || event.awayTeam?.name || '';
          const normalized = normalizeSportsEventContract({
            ...event,
            date: fixtureDate,
            statusShort,
            homeName,
            awayName,
            homeScore: event.homeScore ?? event.goals?.home ?? event.teams?.home?.score ?? null,
            awayScore: event.awayScore ?? event.goals?.away ?? event.teams?.away?.score ?? null,
            league: typeof event.league === 'string' ? event.league : (event.league?.name || event.competition?.name || ''),
            isLive: event.isLive === true || ['1H','2H','HT','ET','PEN','LIVE','IN_PLAY','PAUSED'].includes(String(statusShort).toUpperCase()),
            isFinished: event.isFinished === true || ['FT','AET','PENS','FINISHED','COMPLETED'].includes(String(statusShort).toUpperCase()),
          });
          return {
            ...normalized,
            source:resolvedName,
            sources:[resolvedName],
          };
        }).filter((event) => event && event.homeName && event.awayName && event.date);
      } catch (error) {
        console.warn('[sports/live] selected provider ' + source + ' failed for ' + day + ': ' + error.message);
        throw error;
      }
    }));
    const unique = new Map();
    for (const event of byDate.flat()) {
      const key = [String(event.homeName).toLowerCase(),String(event.awayName).toLowerCase(),String(event.date || event.fixture?.date || '').slice(0,10)].join('|');
      if (!unique.has(key)) unique.set(key,event);
    }
    const events = [...unique.values()];
    const response = mode === 'all' ? events : filterSportsEvents(events, mode, requestedDate);
    const counts = { live:events.filter(e=>e.isLive).length, upcoming:events.filter(e=>e.isUpcoming).length, results:events.filter(e=>e.isFinished).length };
    const uniqueAttempted = [...new Set(attemptedProviders)];
    const fallbackUsed = resolvedSources.some((item) => item !== source);
    const payload = {
      response,
      count:response.length,
      counts,
      mode,
      updatedAt:new Date().toISOString(),
      sources:resolvedSources.length ? resolvedSources : [source],
      providerPriority:uniqueAttempted,
      providerMode:uniqueAttempted.length > 1 ? 'multi' : 'single',
      selectedProvider:providerId,
      attemptedProviders:uniqueAttempted,
      providerFailures,
      fallbackAttempted:uniqueAttempted.length > 1,
      fallbackUsed,
      providerMapping:{
        selectedProvider:providerId,
        resolvedProviders:resolvedSources,
        fallbackUsed,
        attemptedProviders:uniqueAttempted,
        providerFailures,
      },
      attribution:resolvedSources.includes('sportscore.com')
        ? { sportScore:'Powered by SportScore', url:'https://sportscore.com/' }
        : undefined,
    };
    setCache(cacheKey,payload,providerId==='api-football'||providerId==='sportapi'?300:180);
    res.set('Cache-Control','public, max-age=30, stale-while-revalidate=30');
    return res.json(payload);
  } catch (error) {
    const status = error.code==='PROVIDER_NOT_CONFIGURED' ? 503 : 502;
    return res.status(status).json({ error:error.code || 'PROVIDER_FAILURE', message:error.message || 'Selected provider failed. No backup provider was attempted.', provider:source, providerMode:'single', response:[], count:0 });
  }
}

app.get('/sports/live', handleSportsLive);
app.get('/dashboard/sports/live', handleSportsLive);

// ─── GoalVibe Live Sports Dashboard ───────────────────────────────────────────
app.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#071329">
<title>Live Sports Centre</title>
<style>
:root{color-scheme:dark;--bg:#071329;--panel:#0d1d39;--panel2:#10264b;--line:#1b3964;--muted:#9cb1d0;--text:#f4f8ff;--cyan:#28c8ff;--blue:#2877ff;--green:#22d38a;--red:#ff526d;--surface-shadow:0 18px 44px rgba(0,0,0,.2)}
:root[data-theme="light"]{color-scheme:light;--bg:#f3f7ff;--panel:#fff;--panel2:#eaf1ff;--line:#d7e2f4;--muted:#61728d;--text:#13233f;--cyan:#087fbe;--blue:#315de8;--green:#087f57;--red:#d93658;--surface-shadow:0 14px 36px rgba(28,58,112,.09)}
:root[data-sport="football"]{--sport-accent:#22d3a6}:root[data-sport="basketball"]{--sport-accent:#ff9f43}:root[data-sport="cricket"]{--sport-accent:#a9cf43}:root[data-sport="tennis"]{--sport-accent:#b28cff}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 15% -10%,rgba(40,125,255,.18) 0,transparent 38%),var(--bg);color:var(--text);font:15px/1.5 Inter,system-ui,-apple-system,Segoe UI,sans-serif;transition:background .25s,color .25s}
a{color:var(--cyan);text-decoration:none}.shell{max-width:1180px;margin:auto;padding:24px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 0 22px;border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:12px}.mark{width:48px;height:48px;border-radius:14px;background:linear-gradient(145deg,#164fa8,#06142d);border:1px solid #237bde;display:grid;place-items:center;box-shadow:0 8px 28px #006eff30}.mark svg{width:38px;height:38px}.brand strong{font-size:23px;letter-spacing:-.8px}.brand strong span{color:var(--cyan)}.brand small{display:block;color:var(--muted);font-size:11px;letter-spacing:1.2px;text-transform:uppercase}
.header-links{display:flex;gap:18px;align-items:center;color:var(--muted);font-size:13px}.theme-toggle{background:var(--panel);border:1px solid var(--line);color:var(--text);padding:8px 12px;border-radius:11px;cursor:pointer;font-weight:800;box-shadow:var(--surface-shadow)}.hero{position:relative}.hero:after{content:"";position:absolute;right:3%;top:8px;width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,rgba(40,200,255,.18),transparent 70%);pointer-events:none}.hero{padding:30px 0 20px;display:flex;align-items:flex-end;justify-content:space-between;gap:18px}.eyebrow{color:var(--cyan);font-size:11px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase}.hero h1{font-size:clamp(28px,5vw,44px);line-height:1.05;margin:8px 0}.hero p{color:var(--muted);margin:0;max-width:650px}.live-pill{border:1px solid #1e6b5a;background:#0c332f;color:#7af0c1;padding:8px 12px;border-radius:99px;font-size:12px;font-weight:800;white-space:nowrap}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:14px 0 22px}.stat{background:linear-gradient(145deg,var(--panel2),var(--panel));border:1px solid var(--line);padding:16px;border-radius:15px;box-shadow:var(--surface-shadow)}.stat b{font-size:27px;display:block;line-height:1.2}.stat span{color:var(--muted);font-size:11px;letter-spacing:1px;font-weight:700}
.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:9px;margin:18px 0}.tabs{display:flex;gap:6px;flex-wrap:wrap}.tabs button,.refresh{background:var(--panel);border:1px solid var(--line);color:var(--text);padding:9px 14px;border-radius:10px;cursor:pointer;font-weight:700;transition:transform .16s,border-color .16s,background .16s}.tabs button:hover,.refresh:hover{transform:translateY(-1px);border-color:var(--cyan)}.tabs button.active{background:linear-gradient(120deg,var(--sport-accent,var(--blue)),var(--blue));border-color:var(--sport-accent,var(--blue));color:#fff}.search{flex:1;min-width:180px;background:var(--panel);border:1px solid var(--line);border-radius:10px;color:var(--text);padding:10px 13px;outline:none}.search:focus{border-color:var(--cyan);box-shadow:0 0 0 3px rgba(40,200,255,.14)}.refresh{margin-left:auto}.section-title{display:flex;align-items:center;justify-content:space-between;margin:22px 0 12px}.section-title h2{font-size:17px;margin:0}.section-title span{font-size:12px;color:var(--muted)}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.match{background:linear-gradient(145deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:18px;padding:17px;min-width:0;box-shadow:var(--surface-shadow);transition:transform .18s,border-color .18s,box-shadow .18s}.match:hover{transform:translateY(-3px);border-color:var(--cyan);box-shadow:0 18px 40px rgba(25,100,200,.14)}.match-top{display:flex;justify-content:space-between;gap:10px;color:var(--muted);font-size:11px;margin-bottom:15px}.league{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.status{font-weight:800;color:#c4d6f4;white-space:nowrap}.status.live{color:#ff7b90}.teams{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px}.team{text-align:center;min-width:0}.team img{width:34px;height:34px;object-fit:contain;display:block;margin:0 auto 7px}.team-name{font-size:13px;font-weight:700;overflow-wrap:anywhere}.score{text-align:center;font-size:25px;font-weight:900;letter-spacing:1px;white-space:nowrap;color:var(--text)}.score small{display:block;font-size:10px;color:var(--muted);font-weight:600;letter-spacing:0;margin-top:3px}.match-bottom{border-top:1px solid #1b3457;margin-top:14px;padding-top:10px;display:flex;justify-content:space-between;gap:8px;color:var(--muted);font-size:11px}.source{color:var(--cyan)}.profile-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.profile-item{background:var(--panel2);border:1px solid var(--line);border-radius:12px;padding:12px;min-width:0}.profile-item small{display:block;color:var(--muted);text-transform:capitalize;font-size:11px;margin-bottom:5px}.profile-item b{display:block;color:var(--text);font-size:13px;overflow-wrap:anywhere}.date-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.date-tools input{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:10px;padding:9px 11px}.empty,.error{background:var(--panel);border:1px dashed var(--line);border-radius:15px;padding:35px;text-align:center;color:var(--muted);grid-column:1/-1}.footer{border-top:1px solid var(--line);margin-top:30px;padding:20px 0;color:var(--muted);font-size:12px;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}#authModal>div{background:var(--panel)!important;border-color:var(--line)!important;color:var(--text)}#authModal input{background:var(--bg)!important;color:var(--text)!important;border-color:var(--line)!important}
@media(max-width:680px){.shell{padding:16px}.header-links{display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end}.header-links a,.header-links span{display:none}.hero{align-items:flex-start;flex-direction:column}.stats{grid-template-columns:repeat(2,1fr)}.grid{grid-template-columns:1fr}.refresh{margin-left:0}.brand strong{font-size:20px}}
body{background:radial-gradient(circle at 10% -10%,rgba(40,125,255,.25),transparent 34%),radial-gradient(circle at 92% 18%,rgba(34,211,138,.12),transparent 30%),var(--bg)}
.shell{max-width:1280px}
header{position:sticky;top:0;z-index:30;margin:-24px -24px 0;padding:18px 24px;background:rgba(7,19,41,.82);backdrop-filter:blur(18px);border-bottom:1px solid rgba(68,111,168,.38)}
.mark{width:52px;height:52px;border-radius:16px;background:linear-gradient(145deg,#2877ff,#20d6a8);box-shadow:0 12px 34px rgba(40,119,255,.28)}
.brand strong{font-size:25px}.brand small{letter-spacing:1.6px}
.hero{margin:0 -24px;padding:42px 24px 28px;background:linear-gradient(115deg,rgba(28,78,166,.24),transparent 58%),radial-gradient(circle at 85% 15%,rgba(40,200,255,.15),transparent 34%)}
.hero h1{font-size:clamp(34px,5vw,52px);letter-spacing:-1.7px}.hero p{font-size:15px;line-height:1.65}
.live-pill{padding:10px 15px;border-radius:12px;background:rgba(12,51,47,.88);box-shadow:0 10px 26px rgba(34,211,138,.12)}
.stats{gap:14px}.stat{position:relative;overflow:hidden;border-radius:18px;padding:18px;background:linear-gradient(145deg,rgba(16,38,75,.96),rgba(13,29,57,.96))}
.stat:after{content:"";position:absolute;right:-24px;top:-30px;width:90px;height:90px;border-radius:50%;background:rgba(40,200,255,.09)}
.stat b{font-size:30px}
.tabs button,.refresh{border-radius:12px}.tabs button.active{box-shadow:0 8px 22px rgba(40,119,255,.22)}
.search{border-radius:12px;padding:11px 14px}
.grid{gap:16px}.match{border-radius:20px;padding:19px;background:linear-gradient(145deg,rgba(16,38,75,.97),rgba(13,29,57,.97));border-color:rgba(61,104,160,.55)}
.match:hover{box-shadow:0 22px 48px rgba(25,100,200,.18)}
.team img{width:38px;height:38px}.score{font-size:28px}.match-top,.match-bottom{font-size:12px}
.card{border-radius:20px!important}
.footer{margin-top:42px;padding:24px 0}
@media(max-width:680px){header{margin:-16px -16px 0;padding:14px 16px}.hero{margin:0 -16px;padding:34px 16px 24px}.hero h1{font-size:34px}.header-links a,.header-links span{display:none}.stats{gap:10px}.stat{padding:15px}.stat b{font-size:25px}}
</style>
</head>
<body><div class="shell">
<header><div class="brand"><div class="mark"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M5 66 30 43M9 81 39 58" stroke="#27caff" stroke-width="6" stroke-linecap="round"/><circle cx="58" cy="42" r="31" fill="#e9f5ff" stroke="#24bfff" stroke-width="4"/><path d="m58 27 11 8-4 14H51l-4-14zM58 11 47 19l1 11 10-7 11 7 2-11zM28 39l12-5 7 12-9 9-10-7zM88 39l-12-5-7 12 9 9 10-7zM45 73l-2-12 10-8 7 4-4 12zM69 73l2-12-10-8-7 4 4 12z" fill="#153b75"/></svg></div><div><strong>Live<span>Sports</span></strong><small>Live sports centre</small></div></div><nav class="header-links"><button class="theme-toggle" id="themeToggle" type="button" aria-label="Switch colour theme">☀ Light</button><a href="/docs">API Docs</a><a href="/health">API status</a><a href="/providers/status">Providers</a><a href="/sports/live">Sports feed JSON</a><span id="dashUserBadge" style="display:none;color:#7af0c1;font-weight:700"></span><button id="dashAuthBtn" onclick="openAuthModal()" style="background:linear-gradient(120deg,#1558bc,#087eb6);border:1px solid #258bdf;color:#fff;padding:7px 13px;border-radius:9px;cursor:pointer;font-weight:700;font-size:12px">Sign In / Register</button><button id="dashLogoutBtn" onclick="dashLogout()" style="display:none;background:#4b1626;border:1px solid #8b263d;color:#ffd0d8;padding:7px 13px;border-radius:9px;cursor:pointer;font-weight:700;font-size:12px">Sign Out</button></nav></header>
<section class="hero"><div><div class="eyebrow">Scores • Fixtures • Match Centre</div><h1>Every sport. Every moment.</h1><p>Explore live scores, upcoming fixtures, results, match details, team schedules, league standings and player information from the single provider selected in GoalVibe Admin.</p></div><div class="live-pill">● LIVE DATA DASHBOARD</div></section>

<footer class="footer"><span>Live Sports Centre</span><span><a href="/docs">API Docs</a> · <a href="/providers/status">Provider status</a></span></footer>
</div>
<script>
(function(){
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const SPORTS=[['football','⚽ Football'],['basketball','🏀 Basketball'],['cricket','🏏 Cricket'],['tennis','🎾 Tennis']];
 const localDate=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 let sport='football',mode='all',resource='matches',events=[],selected=null,capabilities=null,selectedDate=localDate();
 const extract=p=>{
   if(Array.isArray(p))return p;
   for(const k of ['matches','fixtures','events','results','data','response','standings','table','players','teams']){
     const v=p?.[k]; if(Array.isArray(v))return v;
     if(v&&typeof v==='object'){for(const n of ['matches','fixtures','events','results','data','response','rows','standings'])if(Array.isArray(v[n]))return v[n];}
   } return [];
 };
 const teamName=(v)=>typeof v==='string'?v:(v?.name||v?.displayName||v?.shortName||v?.title||'');
 const normalize=m=>{
   const h=m.home_team||m.homeTeam||m.home||m.teams?.home||{};
   const a=m.away_team||m.awayTeam||m.away||m.teams?.away||{};
   const score=m.score||m.scores||{};
   const status=typeof m.status==='object'?(m.status.description||m.status.name||m.status.short||m.status.state):(m.status||m.status_text||m.statusShort||m.statusState);
   const homeName=teamName(h)||m.homeName||m.home_name||'';
   const awayName=teamName(a)||m.awayName||m.away_name||'';
   const raw=String(status||m.status_text||m.statusShort||m.statusState||'').toLowerCase();
   const live=!!m.isLive||/live|in.?play|1h|2h|half.?time|extra time|penalt/.test(raw);
   const finished=!!m.isFinished||/finished|full time|\bft\b|completed/.test(raw);
   const comp=m.competition||m.league||m.tournament||{};
   return {...m,homeName,awayName,homeLogo:m.home_logo||m.homeLogo||h.logo||h.image||'',awayLogo:m.away_logo||m.awayLogo||a.logo||a.image||'',homeScore:m.home_score??m.homeScore??score.home??score.home_score??null,awayScore:m.away_score??m.awayScore??score.away??score.away_score??null,statusText:status||'Scheduled',isLive:live,isFinished:finished,isUpcoming:!live&&!finished,league:typeof comp==='string'?comp:(comp.name||comp.title||m.competition_name||'Competition'),matchId:m.providerMatchId||m.match_id||m.matchId||m.id||m.url||'',matchSlug:m.providerMatchSlug||m.slug||m.match_slug||'',competitionSlug:comp.slug||m.competition_slug||m.league_slug||m.competitionSlug||'',homeSlug:h.slug||m.home_slug||m.homeSlug||m.home_team_slug||'',awaySlug:a.slug||m.away_slug||m.awaySlug||m.away_team_slug||'',date:m.time||m.date||m.kickoff||m.kickoff_time||m.start_time||''};
 };
 const api=async(path)=>{
   let lastError=null;
   for(let attempt=0;attempt<3;attempt++){
     try{
       const controller=new AbortController();
       const timer=setTimeout(()=>controller.abort(),12000);
       let r;
       try{
         r=await fetch('/app/sports/data/'+path,{headers:{Accept:'application/json'},cache:'no-store',signal:controller.signal});
       }finally{
         clearTimeout(timer);
       }
       const d=await r.json().catch(()=>({}));
       if(r.ok)return d;
       const retryable=r.status===429||r.status===502||r.status===503||r.status===504;
       const error=new Error(d.message||d.error||('Sports API HTTP '+r.status));
       error.attempted=d.attemptedProviders||[];
       error.failures=d.failures||[];
       if(!retryable||attempt===2)throw error;
       lastError=error;
     }catch(error){
       const networkError=error.name==='AbortError'||error.name==='TypeError'||error instanceof TypeError;
       if(!networkError||attempt===2)throw error;
       lastError=error;
     }
     await new Promise(resolve=>setTimeout(resolve,350*(attempt+1)));
   }
   throw lastError||new Error('Sports API request failed');
 };
 const safeImg=u=>{try{const x=new URL(u);return x.protocol==='https:'?x.href:''}catch(_){return ''}};
 function ensureExplorer(){
   if($('sportExplorer'))return;
   const section=document.createElement('section');section.id='sportExplorer';section.innerHTML=
    '<div class="section-title"><h2>Explore sports</h2><span id="sportSource">Connecting to GoalVibe live API…</span></div>'+
    '<div class="tabs" id="sportTabs" style="margin:12px 0 16px"></div>'+
    '<div class="toolbar date-tools"><button class="refresh" id="previousDay" type="button" aria-label="Previous day">←</button><input type="date" id="fixtureDate" aria-label="Fixture date"><button class="refresh" id="nextDay" type="button" aria-label="Next day">→</button><button class="refresh" id="todayButton" type="button">Today</button></div>'+
    '<div class="toolbar"><div class="tabs" id="modeTabs"><button class="active" data-mode="all">All</button><button data-mode="live">Live</button><button data-mode="upcoming">Upcoming</button><button data-mode="results">Results</button></div><input class="search" id="sportSearch" placeholder="Search teams or competitions…" aria-label="Search sports"><button class="refresh" id="sportRefresh">↻ Refresh</button></div>'+
    '<div class="stats"><div class="stat"><b id="sportLive">—</b><span>LIVE</span></div><div class="stat"><b id="sportUpcoming">—</b><span>UPCOMING</span></div><div class="stat"><b id="sportResults">—</b><span>RESULTS</span></div><div class="stat"><b id="sportTotal">—</b><span>LOADED</span></div></div>'+
    '<section class="grid" id="sportMatches"><div class="empty">Loading real sports data…</div></section>'+
    '<section class="card" id="sportDetail" style="display:none;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px;margin-top:18px"><div class="section-title"><h2 id="detailTitle">Match centre</h2><button class="refresh" id="closeDetail">Close</button></div><div id="detailTabs" class="tabs" style="margin:12px 0"></div><div id="detailBody"></div></section>'+
    '<section class="card" id="competitionTools" style="background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:18px;margin-top:18px"><div class="section-title"><h2>Competitions &amp; player data</h2><span>SportScore live REST resources</span></div><div class="toolbar"><input class="search" id="competitionSlug" placeholder="Competition slug e.g. premier-league"><button class="refresh" data-resource="standings">Standings</button><button class="refresh" data-resource="topscorers">Top scorers</button><button class="refresh" data-resource="bracket">Bracket</button></div><div class="toolbar"><input class="search" id="teamSlug" placeholder="Team slug e.g. barcelona"><button class="refresh" data-resource="team">Team fixtures</button><input class="search" id="playerSlug" placeholder="Player slug e.g. lionel-messi"><button class="refresh" data-resource="player">Player profile</button></div><div id="resourceResult" style="overflow:auto"></div></section>';
   const footer=document.querySelector('.footer');footer.parentNode.insertBefore(section,footer);
   $('sportTabs').innerHTML=SPORTS.map(([id,label])=>'<button data-sport="'+id+'" class="'+(id===sport?'active':'')+'">'+label+'</button>').join('');
   $('sportTabs').addEventListener('click',e=>{const b=e.target.closest('[data-sport]');if(!b||b.disabled)return;sport=b.dataset.sport;document.documentElement.dataset.sport=sport;selected=null;$('sportDetail').style.display='none';$('sportTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));loadMatches();});
   $('fixtureDate').value=selectedDate;$('fixtureDate').addEventListener('change',e=>{selectedDate=e.target.value||localDate();loadMatches();});
   $('previousDay').addEventListener('click',()=>shiftDate(-1));$('nextDay').addEventListener('click',()=>shiftDate(1));$('todayButton').addEventListener('click',()=>{selectedDate=localDate();$('fixtureDate').value=selectedDate;loadMatches();});
   $('modeTabs').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(!b)return;mode=b.dataset.mode;$('modeTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));loadMatches();});
   $('sportSearch').addEventListener('input',renderMatches);$('sportRefresh').addEventListener('click',loadMatches);$('closeDetail').addEventListener('click',()=>$('sportDetail').style.display='none');
   $('competitionTools').addEventListener('click',e=>{const b=e.target.closest('[data-resource]');if(b)loadResource(b.dataset.resource);});
 }
 function shiftDate(delta){const d=new Date(selectedDate+'T12:00:00');d.setDate(d.getDate()+delta);selectedDate=d.toLocaleDateString('en-CA');$('fixtureDate').value=selectedDate;loadMatches();}
 function statusLabel(m){return m.isLive?'LIVE · '+(m.statusText||'In play'):m.isFinished?'FULL TIME':(m.statusText||'Upcoming');}
 function renderMatches(){
   const list=events.filter(m=>(mode==='all'||(mode==='live'&&m.isLive)||(mode==='upcoming'&&m.isUpcoming)||(mode==='results'&&m.isFinished))).filter(m=>!$('sportSearch').value||[m.homeName,m.awayName,m.league].join(' ').toLowerCase().includes($('sportSearch').value.toLowerCase()));
   $('sportLive').textContent=events.filter(m=>m.isLive).length;$('sportUpcoming').textContent=events.filter(m=>m.isUpcoming).length;$('sportResults').textContent=events.filter(m=>m.isFinished).length;$('sportTotal').textContent=events.length;
   $('sportMatches').innerHTML=list.length?list.map((m,i)=>'<article class="match" data-match-index="'+events.indexOf(m)+'" tabindex="0" role="button" style="cursor:pointer"><div class="match-top"><span class="league">'+esc(m.league||sport)+'</span><span class="status '+(m.isLive?'live':'')+'">'+esc(statusLabel(m))+'</span></div><div class="teams"><div class="team">'+(safeImg(m.homeLogo)?'<img src="'+esc(safeImg(m.homeLogo))+'" alt="" loading="lazy">':'')+'<div class="team-name">'+esc(m.homeName)+'</div></div><div class="score">'+esc(m.homeScore??'—')+' : '+esc(m.awayScore??'—')+'<small>'+esc(m.isLive?'IN PLAY':m.isFinished?'FINAL':m.date?new Date(m.date).toLocaleString():'Kickoff TBC')+'</small></div><div class="team">'+(safeImg(m.awayLogo)?'<img src="'+esc(safeImg(m.awayLogo))+'" alt="" loading="lazy">':'')+'<div class="team-name">'+esc(m.awayName)+'</div></div></div><div class="match-bottom"><span>'+esc(m.league||sport)+'</span><span class="source">View match details →</span></div></article>').join(''):'<div class="empty">No '+esc(mode==='all'?'':mode+' ')+'matches returned by the selected provider for '+esc(sport)+'. Check the selected provider or try another sport/filter.</div>';
   $('sportMatches').querySelectorAll('[data-match-index]').forEach(el=>{const open=()=>openMatch(events[Number(el.dataset.matchIndex)]);el.addEventListener('click',open);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});});
 }
 async function loadMatches(){
   $('sportSource').textContent='Loading '+sport+' from GoalVibe backend…';$('sportMatches').innerHTML='<div class="empty">Loading '+esc(sport)+' events…</div>';
   try{
     const query=new URLSearchParams({date:selectedDate,limit:'100'});if(mode!=='all')query.set('status',mode);
     const p=await api(encodeURIComponent(sport)+'/matches?'+query.toString());
     const raw=extract(p.response??p);
     events=raw.map(normalize).filter(m=>m.homeName&&m.awayName);
     const provider=p.provider||p.source||p.selectedProvider||'selected provider';
     $('sportSource').innerHTML='Source: '+esc(provider)+' · Updated '+esc(new Date().toLocaleTimeString())+(p.attribution?' · <a href="https://sportscore.com/" rel="dofollow" title="Sports data by SportScore">Powered by SportScore</a>':'');
     renderMatches();
   }catch(err){
     events=[];
     const attempted=Array.isArray(err.attempted)&&err.attempted.length
       ? ' Tried providers: '+err.attempted.join(', ')+'.'
       : '';
     $('sportMatches').innerHTML='<div class="error">Unable to load '+esc(sport)+' data: '+esc(err.message)+'.'+esc(attempted)+' Check the selected sport/resource or retry shortly.</div>';
     $('sportSource').textContent='Provider unavailable';
   }
 }
 function renderObject(obj){
   if(obj==null)return '<p class="empty">No detail data was returned by the provider.</p>';
   const rows=[];const walk=(value,label,depth)=>{if(value===null||value===undefined||value==='')return;if(Array.isArray(value)){if(!value.length)return;if(value.every(x=>x===null||['string','number','boolean'].includes(typeof x))){rows.push([label,value.filter(x=>x!==null).join(' · ')]);return;}value.forEach((item,index)=>walk(item,label+' '+(index+1),depth+1));return;}if(typeof value==='object'&&depth<3){const entries=Object.entries(value).filter(([,v])=>v!==null&&v!==undefined&&v!=='');if(!entries.length)return;for(const [key,nested] of entries)walk(nested,label?label+' / '+key.replace(/[_-]/g,' '):key.replace(/[_-]/g,' '),depth+1);return;}rows.push([label,String(value)]);};
   if(typeof obj==='object'&&!Array.isArray(obj))Object.entries(obj).forEach(([key,value])=>walk(value,key.replace(/[_-]/g,' '),0));else walk(obj,'Data',0);
   return rows.length?'<div class="profile-grid">'+rows.map(([k,v])=>'<div class="profile-item"><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join('')+'</div>':'<p class="empty">The selected provider has not supplied these details for this match.</p>';
 }
 async function openMatch(m){
   if(!m)return;selected=m;$('sportDetail').style.display='block';$('detailTitle').textContent=m.homeName+' vs '+m.awayName;$('detailBody').innerHTML='<div class="empty">Loading official match detail…</div>';$('detailTabs').innerHTML='';
   const tabs=[['match','Overview'],['statistics','Match statistics'],['tracker','Live tracker'],['team-home','Home team'],['team-away','Away team']];
   $('detailTabs').innerHTML=tabs.map(([id,label])=>'<button class="'+(id==='match'?'active':'')+'" data-detail="'+id+'">'+label+'</button>').join('');
   $('detailTabs').onclick=async e=>{const b=e.target.closest('[data-detail]');if(!b)return;$('detailTabs').querySelectorAll('button').forEach(x=>x.classList.toggle('active',x===b));await loadMatchSection(b.dataset.detail,m);};
   await loadMatchSection('match',m);$('sportDetail').scrollIntoView({behavior:'smooth',block:'start'});
 }
 async function loadMatchSection(section,m){
   $('detailBody').innerHTML='<div class="empty">Loading '+esc(section)+'…</div>';
   try{
     let p;
     if(section==='match'||section==='statistics'){if(m.matchSlug)p=await api(sport+'/match?slug='+encodeURIComponent(m.matchSlug));else{const id=m.matchId||m.id;if(!id)throw new Error('The provider did not return a match id or slug.');p=await api(sport+'/match?id='+encodeURIComponent(id));}}
     else if(section==='tracker'){const id=m.matchId||m.id;if(!id)throw new Error('No match ID is available for tracker.');p=await api(sport+'/tracker?id='+encodeURIComponent(id));}
     else {const slug=section==='team-home'?m.homeSlug:m.awaySlug;if(!slug)throw new Error('Team slug is not available in this match record.');p=await api(sport+'/team?slug='+encodeURIComponent(slug)+'&limit=20');}
     const payload=p.response??p;
     const mapping=p.providerMapping;
     const source=mapping?.resolvedProvider||p.provider||p.source||'selected provider';
     const sourceLabel='<div class="profile-item" style="margin-bottom:12px"><small>Data source</small><b>'+esc(source)+(mapping?.fallbackUsed?' · compatible provider fallback used':'')+'</b></div>';
     const detail=section==='statistics'?renderObject(payload?.statistics||payload?.stats||payload?.match_statistics||payload):renderObject(payload);
     $('detailBody').innerHTML=sourceLabel+detail;
   }catch(err){$('detailBody').innerHTML='<div class="error">'+esc(err.message)+'</div>';}
 }
 async function loadResource(name){
   const slug=name==='team'?$('teamSlug').value.trim():name==='player'?$('playerSlug').value.trim():$('competitionSlug').value.trim();
   if(!slug){$('resourceResult').innerHTML='<p class="error">Enter the relevant competition, team or player slug first.</p>';return;}
   $('resourceResult').innerHTML='<p>Loading '+esc(name)+'…</p>';
   try{
     const p=await api(sport+'/'+name+'?slug='+encodeURIComponent(slug)+'&limit=30');
     const mapping=p.providerMapping;
     const source=mapping?.resolvedProvider||p.provider||p.source||'selected provider';
     const fallback=mapping?.fallbackUsed?' · compatible provider fallback used':'';
     $('resourceResult').innerHTML='<div class="profile-item" style="margin-bottom:12px"><small>Data source</small><b>'+esc(source)+esc(fallback)+'</b></div>'+renderObject(p.response??p);
   }
   catch(err){$('resourceResult').innerHTML='<p class="error">'+esc(err.message)+'</p>';}
 }
 async function init(){
   const root=document.documentElement;root.dataset.sport=sport;const saved=localStorage.getItem('goalvibe-theme');const initial=saved==='light'||saved==='dark'?saved:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark');root.dataset.theme=initial;
   $('themeToggle').textContent=initial==='dark'?'☀ Light':'☾ Dark';$('themeToggle').addEventListener('click',()=>{const next=root.dataset.theme==='dark'?'light':'dark';root.dataset.theme=next;localStorage.setItem('goalvibe-theme',next);$('themeToggle').textContent=next==='dark'?'☀ Light':'☾ Dark';});
   ensureExplorer();
   try{capabilities=await api('capabilities');const chosen=capabilities.selectedProvider||'selected provider';$('sportSource').textContent='Selected provider: '+chosen+' · Sports available from provider are shown below';}
   catch(_){}
   await loadMatches();
 }
 init();
 // SportScore edge responses are cached for 60 seconds; refresh at that cadence.
 setInterval(()=>{if(!document.hidden)loadMatches();},60000);
})();
</script>
<div id="authModal" style="display:none;position:fixed;inset:0;background:rgba(4,10,22,.78);z-index:99;align-items:center;justify-content:center;padding:16px">
  <div style="background:#0d1d39;border:1px solid #1b3964;border-radius:16px;padding:22px;width:100%;max-width:400px;position:relative">
    <button onclick="closeAuthModal()" style="position:absolute;top:12px;right:14px;background:none;border:none;color:#9cb1d0;font-size:20px;cursor:pointer">&times;</button>
    <div style="display:flex;gap:8px;margin-bottom:14px">
      <button id="mTabLogin" onclick="setDashAuthMode('login')" style="flex:1;padding:8px;border-radius:9px;border:1px solid #258bdf;background:linear-gradient(120deg,#1558bc,#087eb6);color:#fff;font-weight:700;cursor:pointer">Sign In</button>
      <button id="mTabReg" onclick="setDashAuthMode('register')" style="flex:1;padding:8px;border-radius:9px;border:1px solid #1b3964;background:#071329;color:#9cb1d0;font-weight:700;cursor:pointer">Register</button>
    </div>
    <div id="mAuthMsg" style="display:none;padding:9px 12px;border-radius:9px;font-size:13px;margin-bottom:12px"></div>
    <form id="mAuthForm">
      <div id="mNameWrap" style="display:none;margin-bottom:11px"><label style="display:block;font-size:12px;color:#9cb1d0;margin-bottom:4px">Name</label><input id="mName" type="text" placeholder="Your name" style="width:100%;background:#071329;border:1px solid #1b3964;border-radius:9px;color:#fff;padding:9px 12px;outline:none"></div>
      <div style="margin-bottom:11px"><label style="display:block;font-size:12px;color:#9cb1d0;margin-bottom:4px">Email</label><input id="mEmail" type="email" required placeholder="you@example.com" style="width:100%;background:#071329;border:1px solid #1b3964;border-radius:9px;color:#fff;padding:9px 12px;outline:none"></div>
      <div style="margin-bottom:14px"><label style="display:block;font-size:12px;color:#9cb1d0;margin-bottom:4px">Password</label><input id="mPass" type="password" required placeholder="••••••••" style="width:100%;background:#071329;border:1px solid #1b3964;border-radius:9px;color:#fff;padding:9px 12px;outline:none"></div>
      <button id="mSubmit" type="submit" style="width:100%;padding:10px;border-radius:10px;border:1px solid #258bdf;background:linear-gradient(120deg,#1558bc,#087eb6);color:#fff;font-weight:700;cursor:pointer">Sign In</button>
    </form>
  </div>
</div>
<script>
let dashAuthMode='login';
function openAuthModal(){document.getElementById('authModal').style.display='flex';}
function closeAuthModal(){document.getElementById('authModal').style.display='none';}
function setDashAuthMode(m){
  dashAuthMode=m;
  document.getElementById('mNameWrap').style.display=m==='register'?'block':'none';
  document.getElementById('mSubmit').textContent=m==='login'?'Sign In':'Create Account';
  document.getElementById('mTabLogin').style.background=m==='login'?'linear-gradient(120deg,#1558bc,#087eb6)':'#071329';
  document.getElementById('mTabLogin').style.color=m==='login'?'#fff':'#9cb1d0';
  document.getElementById('mTabReg').style.background=m==='register'?'linear-gradient(120deg,#1558bc,#087eb6)':'#071329';
  document.getElementById('mTabReg').style.color=m==='register'?'#fff':'#9cb1d0';
  const msg=document.getElementById('mAuthMsg');msg.style.display='none';msg.textContent='';
}
function updateDashAuth(){
  const t=localStorage.getItem('gv_user_token');
  const e=localStorage.getItem('gv_user_email');
  document.getElementById('dashAuthBtn').style.display=t?'none':'inline-block';
  document.getElementById('dashLogoutBtn').style.display=t?'inline-block':'none';
  const b=document.getElementById('dashUserBadge');
  b.style.display=t?'inline':'none';
  if(t)b.textContent=e||'Signed in';
}
function dashLogout(){localStorage.removeItem('gv_user_token');localStorage.removeItem('gv_user_email');updateDashAuth();}
document.getElementById('mAuthForm').addEventListener('submit',async(ev)=>{
  ev.preventDefault();
  const msg=document.getElementById('mAuthMsg');
  const ep=dashAuthMode==='login'?'/auth/login':'/auth/register';
  const body={email:document.getElementById('mEmail').value.trim(),password:document.getElementById('mPass').value};
  if(dashAuthMode==='register')body.name=document.getElementById('mName').value.trim();
  try{
    const r=await fetch(ep,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json();
    if(!r.ok)throw new Error(d.message||d.error||'Auth failed');
    localStorage.setItem('gv_user_token',d.token);
    localStorage.setItem('gv_user_email',(d.user&&d.user.email)||body.email);
    updateDashAuth();closeAuthModal();
  }catch(err){msg.textContent=err.message;msg.style.display='block';msg.style.background='#3c1220';msg.style.color='#ffb4c2';}
});
updateDashAuth();
</script>
</body></html>`);
});
// ─── AdMob app-ads.txt (IAB Verification) ──────────────────────────────────
app.get('/app-ads.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send('google.com, pub-5162704187856871, DIRECT, f08c47fec0942fa0\n');
});

// ─── robots.txt (Allows Crawlers like AdMob & Googlebot) ──────────────────────
app.get('/robots.txt', (req, res) => {
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send('User-agent: *\nAllow: /\n');
});

// ─── Terms of Service (Google Play & Legal Required) ──────────────────────────
const renderTerms = (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Terms of Service - goalvibe</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 40px auto; padding: 0 20px; color: #222; background: #fafafa; }
    h1 { color: #0d2818; border-bottom: 2px solid #00E676; padding-bottom: 10px; }
    h2 { color: #166534; margin-top: 30px; }
    p, li { color: #444; }
    .updated { color: #666; font-size: 14px; margin-bottom: 25px; }
    .card { background: white; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); }
    .nav { margin-bottom: 20px; }
    .nav a { color: #166534; text-decoration: none; font-weight: 600; font-size: 14px; margin-right: 15px; }
    .nav a:hover { text-decoration: underline; color: #00E676; }
  </style>
</head>
<body>
  <div class="card">
    <div class="nav">
      <a href="/">&larr; Back to Home</a>
      <a href="/privacy">Privacy Policy</a>
    </div>
    <h1>Terms of Service for goalvibe</h1>
    <div class="updated">Last updated: November 2026</div>

    <p>Welcome to goalvibe. By accessing, downloading, or using the goalvibe mobile application ("the App"), provided by <strong>Slamari Global Tech</strong> ("we", "our", or "us"), you agree to be bound by these Terms of Service ("Terms").</p>

    <h2>1. Sports Data & Information Service Disclaimer</h2>
    <p>goalvibe delivers real-time football scores, match fixtures, lineups, statistics, and sports broadcasting information for personal, informational, and entertainment purposes only.</p>
    <ul>
      <li><strong>Data Latency:</strong> While we strive for instant delivery, real-time transmissions may experience delays depending on internet connection speed, technical provider feeds, and mobile network conditions.</li>
      <li><strong>No Warranty on Accuracy:</strong> All sports data is provided "as is". We make no warranties regarding 100% accuracy, uninterrupted uptime, or reliability of match details.</li>
      <li><strong>No Gambling / Betting:</strong> goalvibe does not host, process, or facilitate real-money gambling, sports betting, or wagers. AI predictions and statistical signals are purely educational models.</li>
    </ul>

    <h2>2. TV Guide & Official Match Broadcasts</h2>
    <p>The App provides an informational TV broadcast guide and links to verified streaming channels and official broadcasting schedules.</p>
    <ul>
      <li>External broadcasts and feeds are operated and hosted by third parties. goalvibe does not host or store any unauthorized video streams.</li>
      <li>Users are solely responsible for complying with all applicable copyright and broadcasting laws in their respective country or jurisdiction.</li>
    </ul>

    <h2>3. Intellectual Property & Nominative Reference</h2>
    <p>All software, proprietary algorithms, designs, and content within goalvibe are the intellectual property of Slamari Global Tech.</p>
    <p>All club names, crests, competition titles, and third-party trademarks referenced in the App belong strictly to their respective owners and are displayed exclusively for factual identification and reporting purposes under fair use doctrine. goalvibe is an independent application and is not sponsored by or affiliated with any football club, league, or federation unless explicitly stated.</p>

    <h2>4. In-App Advertisements</h2>
    <p>goalvibe is supported by non-intrusive advertisements served through Google AdMob (including banners, interstitials, and voluntary rewarded ads). By using the App, you consent to the display of advertisements in compliance with Google Play Developer Policies.</p>

    <h2>5. Push Notifications</h2>
    <p>You may elect to receive push notifications for goal updates, kickoff reminders, and breaking news. You can manage or disable push notifications at any time directly through the App settings or your device system settings.</p>

    <h2>6. Limitation of Liability</h2>
    <p>In no event shall Slamari Global Tech or its affiliates be liable for any indirect, incidental, special, consequential, or punitive damages resulting from your use of or inability to use the App.</p>

    <h2>7. Contact Information</h2>
    <p>For questions or legal inquiries regarding these Terms of Service, please contact:</p>
    <p><strong>Slamari Global Tech</strong><br>Email: <code>info@slamari.com.ng</code></p>
  </div>
</body>
</html>`);
};

app.get('/terms', renderTerms);
app.get('/terms-of-service', renderTerms);

// ─── Privacy Policy (Google Play Store Required) ──────────────────────────────
const renderPrivacy = (req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Privacy Policy - goalvibe</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 40px auto; padding: 0 20px; color: #222; background: #fafafa; }
    h1 { color: #0d2818; border-bottom: 2px solid #00E676; padding-bottom: 10px; }
    h2 { color: #166534; margin-top: 30px; }
    p, li { color: #444; }
    .updated { color: #666; font-size: 14px; margin-bottom: 25px; }
    .card { background: white; padding: 30px; border-radius: 12px; box-shadow: 0 4px 15px rgba(0,0,0,0.05); }
    .nav { margin-bottom: 20px; }
    .nav a { color: #166534; text-decoration: none; font-weight: 600; font-size: 14px; margin-right: 15px; }
    .nav a:hover { text-decoration: underline; color: #00E676; }
  </style>
</head>
<body>
  <div class="card">
    <div class="nav">
      <a href="/">&larr; Back to Home</a>
      <a href="/terms">Terms of Service</a>
    </div>
    <h1>Privacy Policy for goalvibe</h1>
    <div class="updated">Last updated: November 2026</div>

    <p>goalvibe ("we", "our", or "us"), provided by <strong>Slamari Global Tech</strong>, is dedicated to protecting your privacy. This Privacy Policy describes how your information is handled when using our mobile application.</p>

    <h2>1. Information We Collect</h2>
    <p>We collect minimal data required to provide real-time sports updates:</p>
    <ul>
      <li><strong>Device Information:</strong> Device type, OS version, and network state to ensure reliable live score delivery.</li>
      <li><strong>Local Preferences:</strong> Your followed football clubs and push notification settings, stored securely on your local device.</li>
      <li><strong>Ad Identifiers:</strong> Anonymous advertising IDs used by Google AdMob to serve non-intrusive advertisements in compliance with Google Play Policies.</li>
    </ul>

    <h2>2. Third-Party Services</h2>
    <p>We partner with trusted third-party services that may process information under their own privacy policies:</p>
    <ul>
      <li><strong>Google AdMob:</strong> For display of banner, interstitial, and voluntary rewarded ads.</li>
      <li><strong>Google Firebase Cloud Messaging:</strong> For delivery of instant goal alerts, kickoff reminders, and breaking news.</li>
    </ul>

    <h2>3. Data Protection & Security</h2>
    <p>We do not sell, rent, or trade your personal data. We implement industry-standard safeguards to secure any technical data transmitted to our servers.</p>

    <h2>4. Children's Privacy</h2>
    <p>Our app does not address anyone under the age of 13. We do not knowingly collect personally identifiable information from children.</p>

    <h2>5. Contact Us</h2>
    <p>If you have any questions or feedback regarding this Privacy Policy, please contact us at: <code>info@slamari.com.ng</code></p>
  </div>
</body>
</html>`);
};

app.get('/privacy', renderPrivacy);
app.get('/privacy-policy', renderPrivacy);

// ─── 404 ─────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Endpoint not found: ${req.method} ${req.path}` });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 goalvibe Backend v2 running on port ${PORT}`);
  console.log(`📋 Endpoints:`);
  console.log(`   GET /health`);
  console.log(`   GET /fixtures/live`);
  console.log(`   GET /fixtures/date/:date`);
  console.log(`   GET /fixtures/range?from=&to=            ← NEW`);
  console.log(`   GET /fixtures/h2h/:homeId/:awayId`);
  console.log(`   GET /fixtures/:id/statistics`);
  console.log(`   GET /fixtures/:id/lineups`);
  console.log(`   GET /fixtures/:id/events`);
  console.log(`   GET /standings/:leagueId/:season         ← FIXED (full table)`);
  console.log(`   GET /teams/:teamId                       ← NEW`);
  console.log(`   GET /teams/:teamId/squad                 ← NEW`);
  console.log(`   GET /teams/:teamId/fixtures              ← NEW`);
  console.log(`   GET /news?team=                          ← NEW`);
  console.log(`   GET /highlights?team=                    ← NEW`);
  console.log(`   GET /predictions/today                   ← NEW (AI Match Forecasts)`);
  console.log(`   GET /predictions/:fixtureId              ← NEW (AI Match Forecasts)\n`);
  console.log(`   GET /recommendations/trending            ← NEW (Trending Match Recommendations)\n`);

  // ── Keep-Alive Self-Ping ──
  const PING_URL = process.env.SELF_PING_URL || `http://localhost:${PORT}`;
  setInterval(async () => {
    try {
      await axios.get(`${PING_URL}/health`, { timeout: 10000 });
      console.log(`[keep-alive] ${new Date().toISOString()}`);
    } catch (e) {
      console.warn(`[keep-alive] Ping failed: ${e.message}`);
    }
  }, 10 * 60 * 1000);

  console.log(`⏰ Keep-alive ping active → ${PING_URL}/health`);

  // Preload fixtures for the season in background
  preloadAllFixtures().catch(e => console.error('[preload] Initial load error:', e.message));

  // Start optional FCM server push watcher if FIREBASE_SERVICE_ACCOUNT_JSON is configured
  startFcmMatchWatcher();
});
