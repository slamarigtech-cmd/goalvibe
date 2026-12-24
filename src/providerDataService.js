'use strict';

const axios = require('axios');
const sportScore = require('./sportScoreService');
const sportApi = require('./sportApiService');
const espn = require('./espnService');
const footballAdapters = require('./footballProviderAdapters');

const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY || '';
const FOOTBALL_DATA_KEY = process.env.FOOTBALL_DATA_API_KEY || '';
const apiFootball = axios.create({
  baseURL:'https://v3.football.api-sports.io',
  timeout:15000,
  headers:{'x-apisports-key':API_FOOTBALL_KEY},
});
const footballData = axios.create({
  baseURL:'https://api.football-data.org/v4',
  timeout:15000,
  headers:{'X-Auth-Token':FOOTBALL_DATA_KEY},
});
const THESPORTSDB_KEY = process.env.THESPORTSDB_API_KEY || '123';
const sportsDb = axios.create({baseURL:`https://www.thesportsdb.com/api/v1/json/${THESPORTSDB_KEY}`,timeout:12000});

const CAPABILITIES = Object.freeze({
  sportscore:{sports:['football','basketball','cricket','tennis'],resources:['matches','match','events','lineups','statistics','team','standings','topscorers','player','bracket','tracker','leaders','team-leaders'],resourcesBySport:{football:['matches','match','events','lineups','statistics','team','standings','topscorers','player','bracket','tracker'],basketball:['matches','match','events','lineups','statistics','team','standings','topscorers','player','leaders','team-leaders','bracket','tracker'],cricket:['matches','match','events','lineups','statistics','team','standings','topscorers','player','bracket','tracker'],tennis:['matches','match','events','lineups','statistics','team','standings','topscorers','player','bracket','tracker']},credentialRequired:false},
  sportapi:{sports:['football','basketball','hockey'],resources:['matches','match','events','lineups','statistics','standings','leagues','topscorers','teams','squads','players','head-to-head','plays'],resourcesBySport:{football:['matches','match','events','lineups','statistics','standings','leagues','topscorers','teams','squads','players','head-to-head'],basketball:['matches','match','statistics','standings','leagues','teams','players','head-to-head'],hockey:['matches','match','events','plays','statistics','standings','leagues','teams','players','head-to-head']},credentialRequired:true},
  espn:{sports:['football','basketball','tennis','cricket','rugby','baseball','hockey','american-football','volleyball','handball','motorsport','mma'],resources:['matches','match','events','lineups','statistics','squads','leaders','bracket'],resourcesBySport:{football:['matches','match','events','lineups','statistics','squads','leaders','bracket'],basketball:['matches','match'],tennis:['matches','match'],cricket:['matches','match'],rugby:['matches','match'],baseball:['matches','match'],hockey:['matches','match'],'american-football':['matches','match'],volleyball:['matches','match'],handball:['matches','match'],motorsport:['matches','match'],mma:['matches','match']},credentialRequired:false},
  'api-football':{sports:['football'],resources:['matches','match','events','lineups','statistics','standings','leagues','topscorers','teams','players','head-to-head'],credentialRequired:true},
  highlightly:{sports:['football'],resources:['matches','match','events','lineups','statistics','standings','leagues','teams','players','highlights','head-to-head'],credentialRequired:true},
  allsportsapi:{sports:['football'],resources:['matches','match','events','lineups','statistics','standings','leagues','topscorers','teams','players','head-to-head'],credentialRequired:true},
  'football-data':{sports:['football'],resources:['matches','match','standings','competitions','teams','scorers'],credentialRequired:true},
  thesportsdb:{sports:['football','basketball','cricket','tennis','hockey'],resources:['matches','match','events','lineups','statistics','standings','teams','players','leagues'],credentialRequired:false},
  'free-football-api':{sports:['football'],resources:['matches','leagues'],resourcesBySport:{football:['matches','leagues']},credentialRequired:false,publicApi:true},
  worldcup26:{sports:['football'],resources:['matches','standings','teams','news'],resourcesBySport:{football:['matches','standings','teams','news']},credentialRequired:false,publicApi:true},
});

function capabilityCatalog() {
  return Object.entries(CAPABILITIES).map(([id,value])=>({id,...value,configured: id==='sportscore'||id==='espn'||id==='thesportsdb'||id==='free-football-api'||id==='worldcup26' ? true : id==='sportapi'?Boolean(process.env.SPORTAPI_KEY):id==='api-football'?Boolean(API_FOOTBALL_KEY):id==='highlightly'?Boolean(process.env.HIGHLIGHTLY_API_KEY):id==='allsportsapi'?Boolean(process.env.ALLSPORTS_API_KEY):Boolean(FOOTBALL_DATA_KEY)}));
}
function findSportScoreMatchReference(fixtures, requestedId) {
  const requested = String(requestedId || '');
  const match = (Array.isArray(fixtures) ? fixtures : []).find(item =>
    String(item.providerFixtureId || item.id || '') === requested ||
    String(item.providerMatchId || '') === requested ||
    String(item.providerMatchSlug || '') === requested
  );
  if (!match) return null;
  return {
    id:match.providerMatchId ? String(match.providerMatchId) : null,
    slug:match.providerMatchSlug ? String(match.providerMatchSlug) : null
  };
}

async function getSportScoreMatchByFixtureId(sport, requestedId, date, bySlug = false) {
  const requested = String(requestedId || '').trim();
  if (!requested) throw Object.assign(new Error('A match id or slug is required.'), { code:'INVALID_ARGUMENT' });
  if (sport !== 'football' || !/^\d+$/.test(requested)) {
    try {
      return await sportScore.getMatch(sport, requested, bySlug);
    } catch (error) {
      // Some SportScore match feeds resolve the same identifier as a slug.
      if (error.code !== 'PROVIDER_RESOURCE_NOT_FOUND' || bySlug) throw error;
      return sportScore.getMatch(sport, requested, true);
    }
  }
  const baseDate = date || new Date().toISOString().slice(0,10);
  const candidates = [baseDate];
  for (const offset of [-1, 1]) {
    const d = new Date(`${baseDate}T12:00:00.000Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    candidates.push(d.toISOString().slice(0,10));
  }
  for (const fixtureDate of candidates) {
    try {
      const fixtures = await sportScore.getFootballFixtures(fixtureDate, undefined, 100);
      const reference = findSportScoreMatchReference(fixtures, requested);
      if (reference?.id) return sportScore.getMatch(sport, reference.id, false);
      if (reference?.slug) return sportScore.getMatch(sport, reference.slug, true);
    } catch (error) {
      if (error.response?.status !== 404) throw error;
    }
  }
  try {
    const widgetMatches = await sportScore.getFootballMatches(50);
    const reference = findSportScoreMatchReference(widgetMatches, requested);
    if (reference?.id) return sportScore.getMatch(sport, reference.id, false);
    if (reference?.slug) return sportScore.getMatch(sport, reference.slug, true);
  } catch (error) {
    if (error.response?.status !== 404) throw error;
  }
  try {
    const liveMatches = await sportScore.getLiveFootballMatches();
    const reference = findSportScoreMatchReference(liveMatches, requested);
    if (reference?.id) return sportScore.getMatch(sport, reference.id, false);
    if (reference?.slug) return sportScore.getMatch(sport, reference.slug, true);
  } catch (error) {
    if (error.response?.status !== 404) throw error;
  }
  throw Object.assign(new Error('SportScore could not resolve this GoalVibe fixture ID to a provider match ID. Refresh the fixtures list and try again.'), { code:'PROVIDER_MATCH_NOT_FOUND' });
}

function sportScoreDetailResource(payload, keys) {
  const roots = [payload, payload?.match, payload?.data, payload?.response].filter(Boolean);
  for (const root of roots) {
    for (const key of keys) {
      const value = root?.[key];
      if (Array.isArray(value)) return value;
      if (value && typeof value === 'object') {
        if (Array.isArray(value.items)) return value.items;
        if (Array.isArray(value.response)) return value.response;
        return value;
      }
    }
  }
  return [];
}

function unsupported(provider,sport,resource) {
  const error=new Error(`Selected provider "${provider}" does not support ${resource} for ${sport}. No other provider was queried.`);
  error.code='UNSUPPORTED_CAPABILITY'; error.provider=provider; error.sport=sport; error.resource=resource; return error;
}
async function getData(provider,sport,resource,params={}) {
  const id=String(provider||'').toLowerCase();
  const sp=String(sport||'football').toLowerCase();
  const cap=CAPABILITIES[id];
  if(!cap) throw Object.assign(new Error('Unknown selected provider.'),{code:'UNKNOWN_PROVIDER'});
  if(!cap.sports.includes(sp)||!(cap.resourcesBySport?.[sp]||cap.resources).includes(resource)) throw unsupported(id,sp,resource);
  if(id==='sportscore') {
    const slug=params.slug, matchId=params.id;
    switch(resource) {
      case 'matches': {
        // SportScore's daily fixtures endpoint carries the full live/upcoming/finished slate.
        // The widget matches endpoint is live + recent only, so use it only for non-football sports.
        if (sp === 'football') {
          const date = params.date || new Date().toISOString().slice(0,10);
          const requestedStatus = params.status === 'results' || params.mode === 'results' ? 'finished' : (params.status || params.mode);
          const status = ['live','upcoming','finished'].includes(requestedStatus) ? requestedStatus : undefined;
          return sportScore.getFootballFixtures(date, status, params.limit || 100);
        }
        return sportScore.getMatches(sp,params.limit);
      }
      case 'match': return matchId ? getSportScoreMatchByFixtureId(sp, matchId, params.date, Boolean(slug && slug === matchId && String(matchId).includes('-'))) : sportScore.getMatch(sp, slug, true);
      case 'events': {
        const detail = await getSportScoreMatchByFixtureId(sp, matchId||slug, params.date, Boolean(slug && slug === matchId && String(matchId).includes('-')));
        return { response:sportScoreDetailResource(detail, ['events','timeline','incidents','match_events']) };
      }
      case 'lineups': {
        const detail = await getSportScoreMatchByFixtureId(sp, matchId||slug, params.date);
        return { response:sportScoreDetailResource(detail, ['lineups','formations','rosters']) };
      }
      case 'statistics': {
        const detail = await getSportScoreMatchByFixtureId(sp, matchId||slug, params.date);
        return { response:sportScoreDetailResource(detail, ['statistics','stats','team_statistics','teamStats']) };
      }
      case 'team': return sportScore.getTeam(sp,slug,params.limit);
      case 'standings': return sportScore.getStandings(sp,slug || params.id || params.leagueId);
      case 'topscorers': return sportScore.getTopScorers(sp,slug,params.stat,params.limit);
      case 'player': return sportScore.getPlayer(sp,slug);
      case 'leaders': return sportScore.getLeaders(sp,slug,params.limit);
      case 'team-leaders': return sportScore.getTeamLeaders(sp,slug,params.limit);
      case 'bracket': return sportScore.getBracket(sp,slug);
      case 'tracker': { const detail = await getSportScoreMatchByFixtureId(sp, matchId||slug, params.date, Boolean(slug && slug === matchId && String(matchId).includes('-'))); const providerId = detail?.match?.id || detail?.id || matchId; return sportScore.getTracker(sp, providerId); }
    }
  }
  if(id==='sportapi') {
    if(resource==='matches') {
      if(sp==='football') return {response:params.mode==='live'?await sportApi.getSportLiveEvents(sp):await sportApi.getFixturesByDate(params.date||new Date().toISOString().slice(0,10))};
      const prefix=sp==='basketball'?'basketball':'hockey';
      const path=params.mode==='live'?'/'+prefix+'/games/live':'/'+prefix+'/games/date/'+encodeURIComponent(params.date||new Date().toISOString().slice(0,10));
      return await sportApi.requestSportApi(path,{...(params.league?{league:params.league}:{}),...(params.tz?{tz:params.tz}:{})});
    }
    if(resource==='standings') {
      if(sp==='football') return {response:await sportApi.getSportStandings(sp,params.id||params.slug)};
      const prefix=sp==='basketball'?'basketball':'hockey';
      return sportApi.requestSportApi('/'+prefix+'/standings/'+encodeURIComponent(params.id||params.slug),{});
    }
    if(sp==='basketball'||sp==='hockey') {
      const prefix=sp;
      const routes={
        match:'/'+prefix+'/games/'+encodeURIComponent(params.id),
        statistics:'/'+prefix+'/games/'+encodeURIComponent(params.id)+'/stats',
        events:'/'+prefix+'/games/'+encodeURIComponent(params.id)+'/events',
        players:'/'+prefix+'/games/'+encodeURIComponent(params.id)+'/players',
        plays:'/'+prefix+'/games/'+encodeURIComponent(params.id)+'/plays',
        teams:'/'+prefix+'/teams/'+encodeURIComponent(params.id),
        leagues:'/'+prefix+'/leagues',
        'head-to-head':'/'+prefix+'/games/h2h/'+encodeURIComponent(params.homeId)+'/'+encodeURIComponent(params.awayId)
      };
      const path=routes[resource];
      if(!path) throw unsupported(id,sp,resource);
      return sportApi.requestSportApi(path,params);
    }
    const base='https://sportapi.ai/api';
    const paths={match:`/fixtures/${encodeURIComponent(params.id)}`,events:`/fixtures/${encodeURIComponent(params.id)}/events`,lineups:`/fixtures/${encodeURIComponent(params.id)}/lineups`,statistics:`/fixtures/${encodeURIComponent(params.id)}/stats`,leagues:'/leagues',topscorers:`/leagues/${encodeURIComponent(params.id)}/topscorers`,teams:`/teams/${encodeURIComponent(params.id)}`,squads:`/teams/${encodeURIComponent(params.id)}/squad`,players:`/players/${encodeURIComponent(params.slug||params.id)}`,'head-to-head':`/fixtures/h2h/${encodeURIComponent(params.homeId)}/${encodeURIComponent(params.awayId)}`};
    if(!process.env.SPORTAPI_KEY) throw Object.assign(new Error('SPORTAPI_KEY is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
    const response=await axios.get(base+paths[resource],{headers:{'X-Api-Key':process.env.SPORTAPI_KEY},timeout:12000});
    return response.data;
  }
  if(id==='espn') {
    if(resource==='matches') return {response:params.league?await espn.getSportScoreboard(sp,params.league,params.date):sp==='football'?(params.date?await espn.getFixturesByDate(params.date):await espn.getLiveFixtures()):[]};
    if(resource==='match'||resource==='events'||resource==='lineups'||resource==='statistics') {
      const summary=params.league?await espn.getSportMatchSummary(sp,params.league,params.id):await espn.getMatchSummary(params.id);
      if(!summary) throw Object.assign(new Error('ESPN match summary is unavailable.'),{code:'PROVIDER_DATA_UNAVAILABLE'});
      if(resource==='match') return summary;
      if(resource==='events') return {response:espn.extractEvents(summary)};
      if(resource==='lineups') return {response:espn.extractLineups(summary)};
      return {response:espn.extractStatistics(summary)};
    }
    if(resource==='squads') return {response:await espn.getTeamRoster(params.id)};
    if(resource==='leaders') return {response:await espn.getLeagueLeaders(params.id)};
    if(resource==='bracket') return {response:await espn.getLeagueBracket(params.id)};
  }
  if(id==='api-football') {
    if(!API_FOOTBALL_KEY) throw Object.assign(new Error('API_FOOTBALL_KEY is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
    const routes={matches:'/fixtures',match:'/fixtures',events:'/fixtures/events',lineups:'/fixtures/lineups',statistics:'/fixtures/statistics',standings:'/standings',leagues:'/leagues',topscorers:'/players/topscorers',teams:'/teams',players:'/players', 'head-to-head':'/fixtures/headtohead'};
    const route=routes[resource]; const q={};
    if(resource==='matches'&&params.date)q.date=params.date;
    if(resource==='match'&&params.id)q.id=params.id;
    if(['events','lineups','statistics'].includes(resource)&&params.id)q.fixture=params.id;
    if(resource==='standings'){q.league=params.id;q.season=params.season||new Date().getFullYear();}
    if(resource==='leagues'){q.season=params.season||new Date().getFullYear();}
    if(resource==='topscorers'){q.league=params.id;q.season=params.season||new Date().getFullYear();}
    if(resource==='teams')q.id=params.id;
    if(resource==='players'){q.id=params.id;q.team=params.team;q.season=params.season||new Date().getFullYear();}
    if(resource==='head-to-head')q.h2h=`${params.homeId}-${params.awayId}`;
    const response=await apiFootball.get(route,{params:q});
    if(response.data?.errors&&Object.keys(response.data.errors).length) throw Object.assign(new Error('API-Football rejected the request.'),{code:'PROVIDER_REQUEST_REJECTED',details:response.data.errors});
    return response.data;
  }
  if(id==='football-data') {
    if(!FOOTBALL_DATA_KEY) throw Object.assign(new Error('FOOTBALL_DATA_API_KEY is not configured.'),{code:'PROVIDER_NOT_CONFIGURED'});
    const routes={matches:'/matches',match:`/matches/${encodeURIComponent(params.id)}`,standings:`/competitions/${encodeURIComponent(params.id)}/standings`,competitions:'/competitions',teams:`/teams/${encodeURIComponent(params.id)}`,scorers:`/competitions/${encodeURIComponent(params.id)}/scorers`};
    const response=await footballData.get(routes[resource],{params:resource==='matches'&&params.date?{dateFrom:params.date,dateTo:params.date}:{}});
    return response.data;
  }
  if(id==='thesportsdb') {
    const routes={matches:'/eventsday.php',teams:'/lookupteam.php',players:'/lookupplayer.php',leagues:'/all_leagues.php'};
    const paramsByResource={matches:{d:params.date||new Date().toISOString().slice(0,10),s:'Soccer'},teams:{id:params.id},players:{id:params.id},leagues:{}};
    const response=await sportsDb.get(routes[resource],{params:paramsByResource[resource]});
    if (resource === 'matches') {
      const events = Array.isArray(response.data?.events) ? response.data.events : [];
      return {
        response: events.map((ev) => {
          const homeScore = ev.intHomeScore != null && ev.intHomeScore !== '' ? Number(ev.intHomeScore) : null;
          const awayScore = ev.intAwayScore != null && ev.intAwayScore !== '' ? Number(ev.intAwayScore) : null;
          const statusRaw = String(ev.strStatus || '').trim();
          const isFinished = /finished|ft|aet|pen/i.test(statusRaw);
          const isLive = !isFinished && /live|in play|1h|2h|ht|half/i.test(statusRaw);
          const dateStr = ev.dateEvent && ev.strTime ? `${ev.dateEvent}T${ev.strTime}Z` : (ev.strTimestamp || ev.dateEvent || new Date().toISOString());
          return {
            fixture: {
              id: Number(ev.idEvent) || 0,
              date: dateStr,
              timestamp: Math.floor(Date.parse(dateStr) / 1000) || 0,
              status: {
                long: statusRaw || (isFinished ? 'Match Finished' : isLive ? 'In Play' : 'Not Started'),
                short: isFinished ? 'FT' : isLive ? (statusRaw || 'LIVE') : 'NS',
                elapsed: null,
              },
            },
            league: {
              id: Number(ev.idLeague) || 0,
              name: ev.strLeague || 'Football',
              country: ev.strCountry || '',
              logo: ev.strLeagueBadge || '',
            },
            teams: {
              home: { id: Number(ev.idHomeTeam) || 0, name: ev.strHomeTeam || '', logo: ev.strHomeTeamBadge || '' },
              away: { id: Number(ev.idAwayTeam) || 0, name: ev.strAwayTeam || '', logo: ev.strAwayTeamBadge || '' },
            },
            goals: { home: homeScore, away: awayScore },
            source: 'thesportsdb',
          };
        }),
      };
    }
    return response.data;
  }
  if(id==='highlightly'&&resource==='matches') return {response:await footballAdapters.getHighlightlyFixtures(params.date||new Date().toISOString().slice(0,10))};
  if(id==='free-football-api'&&resource==='matches') return footballAdapters.getFreeFootballFixtures(params.date, { league:params.league });
  if(id==='free-football-api'&&resource==='leagues') return {response:await footballAdapters.getFreeFootballLeagues()};
  if(id==='worldcup26'&&resource==='matches') return {response:await footballAdapters.getWorldCup26Fixtures()};
  if(id==='allsportsapi'&&resource==='matches') {
    if(params.mode&&params.mode!=='live') throw unsupported(id,sp,resource);
    return {response:await footballAdapters.getAllSportsLive()};
  }
  throw unsupported(id,sp,resource);
}

module.exports={CAPABILITIES,capabilityCatalog,getData,findSportScoreMatchReference,getSportScoreMatchByFixtureId};
