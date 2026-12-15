/**
 * goalvibe - Advanced AI Match Prediction & Dixon-Coles Statistical Engine
 * Developer: Slamari Global Tech
 *
 * Uses real team form, league standings, goals for/against, H2H records,
 * and live match stats inside a Dixon-Coles Bivariate Poisson model,
 * enriched with Groq (Llama 3.3 70B) or Google Gemini 2.5 Flash tactical analysis.
 */

const axios = require('axios');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const DISCLAIMER =
  'Predictions are AI-generated statistical estimates for informational and entertainment purposes only. goalvibe does not offer gambling services, betting tips, or facilitate wagers.';

const CLUB_RATINGS = {
  'manchester city': 93, 'man city': 93, 'liverpool': 93, 'arsenal': 92,
  'chelsea': 87, 'tottenham': 83, 'tottenham hotspur': 83, 'aston villa': 84,
  'newcastle': 83, 'newcastle united': 83, 'manchester united': 82, 'man utd': 82,
  'brighton': 79, 'brighton & hove albion': 79, 'fulham': 78, 'brentford': 77,
  'nottingham forest': 79, 'crystal palace': 76, 'west ham': 75, 'west ham united': 75,
  'bournemouth': 77, 'everton': 73, 'wolverhampton': 72, 'wolves': 72,
  'leicester': 71, 'ipswich': 68, 'southampton': 66, 'leeds': 74, 'sunderland': 72,
  'real madrid': 94, 'barcelona': 93, 'fc barcelona': 93, 'atletico madrid': 88,
  'athletic club': 83, 'athletic bilbao': 83, 'real sociedad': 80, 'villarreal': 82,
  'real betis': 79, 'girona': 77, 'sevilla': 76, 'celta vigo': 75, 'osasuna': 74,
  'mallorca': 74, 'rayo vallecano': 73, 'getafe': 71, 'valencia': 73, 'espanyol': 70,
  'inter': 92, 'inter milan': 92, 'juventus': 86, 'ac milan': 85, 'milan': 85,
  'atalanta': 87, 'napoli': 88, 'lazio': 82, 'roma': 81, 'as roma': 81,
  'fiorentina': 81, 'bologna': 79, 'torino': 75, 'udinese': 74, 'como': 73,
  'bayern munich': 94, 'bayern münchen': 94, 'bayer leverkusen': 89, 'leverkusen': 89,
  'borussia dortmund': 85, 'dortmund': 85, 'rb leipzig': 84, 'leipzig': 84,
  'eintracht frankfurt': 82, 'frankfurt': 82, 'stuttgart': 80, 'vfb stuttgart': 80,
  'sc freiburg': 78, 'freiburg': 78, 'werder bremen': 75, 'wolfsburg': 75,
  'paris saint-germain': 93, 'psg': 93, 'monaco': 83, 'as monaco': 83,
  'marseille': 83, 'olympique marseille': 83, 'lille': 82, 'lyon': 81,
  'nice': 79, 'ogc nice': 79, 'lens': 78, 'rennes': 76, 'strasbourg': 76,
  'sporting cp': 85, 'benfica': 84, 'porto': 83, 'psv': 83, 'feyenoord': 80,
  'ajax': 81, 'celtic': 78, 'rangers': 76, 'galatasaray': 81, 'fenerbahce': 80,
  'inter miami': 78, 'al hilal': 82, 'al nassr': 81, 'flamengo': 80, 'palmeiras': 80,
};

function strHash(s) {
  let h = 0;
  const str = String(s || '').toLowerCase();
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) & 0x7fffffff;
  }
  return h;
}

function getClubRating(name) {
  if (!name) return 70;
  const clean = name.toLowerCase().trim();
  if (CLUB_RATINGS[clean]) return CLUB_RATINGS[clean];
  for (const [k, v] of Object.entries(CLUB_RATINGS)) {
    if (clean.includes(k) || k.includes(clean)) return v;
  }
  return 68 + (strHash(name) % 7);
}

function poissonPmf(k, lambda) {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let fact = 1;
  for (let i = 2; i <= k; i++) fact *= i;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / fact;
}

/**
 * Dixon-Coles Bivariate Poisson Scoreline Matrix (0..5 x 0..5)
 */
function computePoissonMatrix(lambdaHome, lambdaAway) {
  const maxG = 5;
  const rho = -0.075; // low-score correlation adjustment
  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let btts = 0;
  let over15 = 0;
  let over25 = 0;

  let bestH = 1;
  let bestA = 0;
  let bestP = -1;
  let totalP = 0;

  for (let i = 0; i <= maxG; i++) {
    const pi = poissonPmf(i, lambdaHome);
    for (let j = 0; j <= maxG; j++) {
      const pj = poissonPmf(j, lambdaAway);
      let tau = 1.0;
      if (i === 0 && j === 0) tau = 1 - lambdaHome * lambdaAway * rho;
      else if (i === 0 && j === 1) tau = 1 + lambdaHome * rho;
      else if (i === 1 && j === 0) tau = 1 + lambdaAway * rho;
      else if (i === 1 && j === 1) tau = 1 - rho;

      const p = Math.max(0, pi * pj * Math.max(0.5, tau));
      totalP += p;

      if (i > j) homeWin += p;
      else if (i === j) draw += p;
      else awayWin += p;

      if (i > 0 && j > 0) btts += p;
      if (i + j >= 2) over15 += p;
      if (i + j >= 3) over25 += p;

      if (p > bestP) {
        bestP = p;
        bestH = i;
        bestA = j;
      }
    }
  }

  if (totalP <= 0) totalP = 1;
  let hw = Math.round((homeWin / totalP) * 100);
  let dr = Math.round((draw / totalP) * 100);
  let aw = 100 - hw - dr;
  if (aw < 4) {
    const diff = 4 - aw;
    aw = 4;
    if (hw > dr) hw -= diff;
    else dr -= diff;
  }

  return {
    homeWinProb: hw,
    drawProb: dr,
    awayWinProb: aw,
    predictedHome: bestH,
    predictedAway: bestA,
    bttsProb: Math.min(92, Math.max(12, Math.round((btts / totalP) * 100))),
    over15Prob: Math.min(95, Math.max(25, Math.round((over15 / totalP) * 100))),
    over25Prob: Math.min(90, Math.max(15, Math.round((over25 / totalP) * 100))),
  };
}

function formScore(formArray = []) {
  if (!Array.isArray(formArray) || formArray.length === 0) return 0;
  let score = 0;
  formArray.forEach((res, idx) => {
    const weight = idx + 1; // more recent matches carry higher weight
    if (res === 'W') score += 3 * weight;
    else if (res === 'D') score += 1 * weight;
  });
  const maxPossible = formArray.reduce((acc, _, idx) => acc + 3 * (idx + 1), 0);
  return maxPossible > 0 ? score / maxPossible : 0.5; // 0.0 to 1.0
}

/**
 * Generates an accurate data-driven statistical forecast
 */
function generateStatisticalModel(match, context = {}) {
  const fixtureId = Number(match.fixture?.id || match.id || 1000);
  const homeName = match.teams?.home?.name || match.homeName || 'Home Team';
  const awayName = match.teams?.away?.name || match.awayName || 'Away Team';
  const leagueName = match.league?.name || match.leagueName || 'League';

  const homeStats = context.homeStats || {};
  const awayStats = context.awayStats || {};
  const h2h = Array.isArray(context.h2h) ? context.h2h : [];
  const homeRank = context.homeRank || null;
  const awayRank = context.awayRank || null;
  const liveStats = context.liveStats || null;

  const dataSources = ['Dixon-Coles xG'];
  const baseHomeRating = getClubRating(homeName);
  const baseAwayRating = getClubRating(awayName);

  // Compute expected goals starting from league avg (1.38 home, 1.12 away)
  let homeAttack = 1.38 + ((baseHomeRating - 75) * 0.032);
  let awayAttack = 1.12 + ((baseAwayRating - 75) * 0.028);

  // Blend with REAL season goal averages when available
  if (homeStats.played >= 3 && awayStats.played >= 3) {
    dataSources.push('Season Stats');
    const hAvgFor = parseFloat(homeStats.avgGoalsScored) || 1.35;
    const hAvgAg = parseFloat(homeStats.avgGoalsConceded) || 1.15;
    const aAvgFor = parseFloat(awayStats.avgGoalsScored) || 1.15;
    const aAvgAg = parseFloat(awayStats.avgGoalsConceded) || 1.25;

    const realHomeXg = (hAvgFor * 0.55 + aAvgAg * 0.45) * 1.08; // home turf boost
    const realAwayXg = (aAvgFor * 0.55 + hAvgAg * 0.45) * 0.94;

    homeAttack = homeAttack * 0.25 + realHomeXg * 0.75;
    awayAttack = awayAttack * 0.25 + realAwayXg * 0.75;
  }

  // Blend Last 5 Form momentum
  const homeFormArr = Array.isArray(homeStats.form) ? homeStats.form : [];
  const awayFormArr = Array.isArray(awayStats.form) ? awayStats.form : [];
  if (homeFormArr.length > 0 && awayFormArr.length > 0) {
    dataSources.push('Last 5 Form');
    const hf = formScore(homeFormArr);
    const af = formScore(awayFormArr);
    homeAttack *= 0.88 + hf * 0.26;
    awayAttack *= 0.88 + af * 0.26;
  }

  // Blend Standings Rank gap
  if (homeRank && awayRank) {
    dataSources.push('League Standings');
    const rankEdge = (awayRank - homeRank) * 0.015;
    homeAttack += Math.max(-0.25, Math.min(0.35, rankEdge));
    awayAttack -= Math.max(-0.25, Math.min(0.30, rankEdge * 0.75));
  }

  // Blend H2H dominance
  if (h2h.length > 0) {
    dataSources.push(`H2H (${h2h.length} games)`);
    let hWins = 0;
    let aWins = 0;
    const homeId = match.teams?.home?.id;
    for (const m of h2h) {
      const gh = m.goals?.home ?? 0;
      const ga = m.goals?.away ?? 0;
      const isSameHome = m.teams?.home?.id === homeId;
      if (isSameHome) {
        if (gh > ga) hWins++;
        else if (ga > gh) aWins++;
      } else {
        if (ga > gh) hWins++;
        else if (gh > ga) aWins++;
      }
    }
    const h2hEdge = (hWins - aWins) * 0.06;
    homeAttack += Math.max(-0.18, Math.min(0.18, h2hEdge));
    awayAttack -= Math.max(-0.18, Math.min(0.18, h2hEdge * 0.7));
  }

  // Clamp pre-match lambdas cleanly
  const lambdaHome = Math.max(0.45, Math.min(3.60, Math.round(homeAttack * 100) / 100));
  const lambdaAway = Math.max(0.35, Math.min(3.20, Math.round(awayAttack * 100) / 100));

  // Check if LIVE match adjustments apply
  const isLive = Boolean(match.isLive || ['1H', 'HT', '2H', 'ET'].includes(match.fixture?.status?.short));
  const isFinished = ['FT', 'AET', 'PEN'].includes(match.fixture?.status?.short);

  if (isFinished) {
    const h = match.goals?.home ?? 0;
    const a = match.goals?.away ?? 0;
    return {
      fixtureId,
      homeTeam: homeName,
      awayTeam: awayName,
      predictedScore: { home: h, away: a },
      probabilities: {
        homeWin: h > a ? 100 : 0,
        draw: h === a ? 100 : 0,
        awayWin: a > h ? 100 : 0,
      },
      xG: { home: lambdaHome, away: lambdaAway },
      confidence: 99,
      keyFactors: [
        `Final Result: ${homeName} ${h} - ${a} ${awayName}`,
        `Pre-match xG: ${homeName} ${lambdaHome.toFixed(2)} vs ${awayName} ${lambdaAway.toFixed(2)}`,
        'Match officially concluded.',
      ],
      tacticalInsight: `Match Final in ${leagueName}: ${homeName} ${h} - ${a} ${awayName}.`,
      btts: h > 0 && a > 0,
      over25Goals: h + a >= 3,
      homeForm: homeFormArr.join('-'),
      awayForm: awayFormArr.join('-'),
      homeRank,
      awayRank,
      bttsProb: (h > 0 && a > 0) ? 100 : 0,
      over15Prob: (h + a >= 2) ? 100 : 0,
      over25Prob: (h + a >= 3) ? 100 : 0,
      keyMatchup: 'Full-Time Match Summary',
      playerToWatch: 'Result Verified',
      dataSources: ['Official Result', ...dataSources],
      model: 'post-match-final-engine',
      disclaimer: DISCLAIMER,
      generatedAt: new Date().toISOString(),
    };
  }

  if (isLive) {
    dataSources.push('Live Match Feed');
    const hLive = match.goals?.home ?? 0;
    const aLive = match.goals?.away ?? 0;
    const minute = Math.max(1, Math.min(95, Number(match.fixture?.status?.elapsed || 45)));
    const remFrac = Math.max(0.06, (90 - minute) / 90);

    let remH = lambdaHome * remFrac;
    let remA = lambdaAway * remFrac;

    if (liveStats) {
      dataSources.push('Live Boxscore');
      if (liveStats.homeShotsOnTarget > liveStats.awayShotsOnTarget + 2) remH *= 1.18;
      if (liveStats.awayShotsOnTarget > liveStats.homeShotsOnTarget + 2) remA *= 1.18;
      if (liveStats.homeRedCards > 0) remH *= 0.65;
      if (liveStats.awayRedCards > 0) remA *= 0.65;
    }

    const remMatrix = computePoissonMatrix(remH, remA);
    // Shift matrix outcomes by current live goal diff
    const totalMatrix = computePoissonMatrix(Math.max(0.2, remH), Math.max(0.2, remA));
    const goalDiff = hLive - aLive;

    let hw, dr, aw;
    if (goalDiff >= 2) {
      hw = Math.min(98, Math.max(85, Math.round(86 + minute * 0.12)));
      dr = Math.round((100 - hw) * 0.72);
      aw = 100 - hw - dr;
    } else if (goalDiff === 1) {
      hw = Math.min(96, Math.max(58, Math.round(56 + minute * 0.38)));
      dr = Math.round((100 - hw) * 0.68);
      aw = 100 - hw - dr;
    } else if (goalDiff === -1) {
      aw = Math.min(96, Math.max(58, Math.round(56 + minute * 0.38)));
      dr = Math.round((100 - aw) * 0.68);
      hw = 100 - aw - dr;
    } else if (goalDiff <= -2) {
      aw = Math.min(98, Math.max(85, Math.round(86 + minute * 0.12)));
      dr = Math.round((100 - aw) * 0.72);
      hw = 100 - aw - dr;
    } else {
      hw = totalMatrix.homeWinProb;
      dr = Math.min(78, Math.max(totalMatrix.drawProb, Math.round(30 + minute * 0.42)));
      const rem = 100 - dr;
      hw = Math.round((hw / Math.max(1, hw + totalMatrix.awayWinProb)) * rem);
      aw = 100 - dr - hw;
    }

    const projH = hLive + (remH >= 1.25 ? 2 : remH >= 0.48 ? 1 : 0);
    const projA = aLive + (remA >= 1.25 ? 2 : remA >= 0.48 ? 1 : 0);

    return {
      fixtureId,
      homeTeam: homeName,
      awayTeam: awayName,
      predictedScore: { home: projH, away: projA },
      probabilities: { homeWin: hw, draw: dr, awayWin: aw },
      xG: {
        home: Math.round((hLive + remH) * 100) / 100,
        away: Math.round((aLive + remA) * 100) / 100,
      },
      confidence: Math.min(96, Math.max(70, Math.round(68 + minute * 0.25))),
      keyFactors: [
        `Live (${minute}'): ${homeName} ${hLive} - ${aLive} ${awayName}`,
        `Remaining xG projection: ${homeName} ${remH.toFixed(2)} • ${awayName} ${remA.toFixed(2)}`,
        `Projected Full-Time Score: ${projH} - ${projA}`,
      ],
      tacticalInsight: `🔴 In-Play Model (${minute}'): ${homeName} and ${awayName} stand at ${hLive} - ${aLive}. Based on remaining match tempo and xG, full-time projects to ${projH} - ${projA}.`,
      btts: (hLive > 0 && aLive > 0) || remMatrix.bttsProb >= 55,
      over25Goals: hLive + aLive >= 3 || projH + projA >= 3,
      homeForm: homeFormArr.join('-'),
      awayForm: awayFormArr.join('-'),
      homeRank,
      awayRank,
      bttsProb: (hLive > 0 && aLive > 0) ? 100 : (hLive > 0 ? Math.min(90, Math.round(100 * (1 - poissonPmf(0, remA)))) : totalMatrix.bttsProb),
      over15Prob: (hLive + aLive >= 2) ? 100 : totalMatrix.over15Prob,
      over25Prob: (hLive + aLive >= 3) ? 100 : totalMatrix.over25Prob,
      keyMatchup: liveStats ? `Live Shots on Target: ${liveStats.homeShotsOnTarget} vs ${liveStats.awayShotsOnTarget}` : 'In-Play Momentum Battle',
      playerToWatch: 'Key Substitutions & Late Pressing',
      dataSources,
      model: 'live-in-play-ai-engine',
      disclaimer: DISCLAIMER,
      generatedAt: new Date().toISOString(),
    };
  }

  const matrix = computePoissonMatrix(lambdaHome, lambdaAway);
  const maxProb = Math.max(matrix.homeWinProb, matrix.drawProb, matrix.awayWinProb);
  const dataBoost = (homeStats.played >= 3 ? 4 : 0) + (homeRank && awayRank ? 3 : 0);
  const confidence = Math.min(92, Math.max(60, Math.round(48 + maxProb * 0.42 + dataBoost)));

  const factors = [];
  if (homeFormArr.length > 0 && awayFormArr.length > 0) {
    factors.push(`Recent Form: ${homeName} (${homeFormArr.join('-')}) vs ${awayName} (${awayFormArr.join('-')})`);
  }
  if (homeStats.played >= 3 && awayStats.played >= 3) {
    factors.push(`Scoring Rate: ${homeName} ${homeStats.avgGoalsScored} GF / ${homeStats.avgGoalsConceded} GA vs ${awayName} ${awayStats.avgGoalsScored} GF / ${awayStats.avgGoalsConceded} GA`);
  }
  if (homeRank && awayRank) {
    factors.push(`Table Standing Edge: #${homeRank} ${homeName} vs #${awayRank} ${awayName}`);
  }
  if (factors.length < 3) {
    factors.push(
      matrix.homeWinProb >= matrix.awayWinProb
        ? `${homeName} hold a ${matrix.homeWinProb}% win probability with ${lambdaHome.toFixed(2)} projected xG`
        : `${awayName} enter as favorites (${matrix.awayWinProb}%) with ${lambdaAway.toFixed(2)} projected xG`
    );
    factors.push(`Scoring markets signal ${matrix.over25Prob}% Over 2.5 Goals & ${matrix.bttsProb}% Both Teams to Score`);
  }

  return {
    fixtureId,
    homeTeam: homeName,
    awayTeam: awayName,
    predictedScore: { home: matrix.predictedHome, away: matrix.predictedAway },
    probabilities: {
      homeWin: matrix.homeWinProb,
      draw: matrix.drawProb,
      awayWin: matrix.awayWinProb,
    },
    xG: { home: lambdaHome, away: lambdaAway },
    confidence,
    keyFactors: factors.slice(0, 4),
    tacticalInsight:
      matrix.homeWinProb >= 55
        ? `${homeName} (${lambdaHome.toFixed(2)} xG) are modeled to control central progression and pin ${awayName} into a compact defensive block. Sustained territorial pressure favors a ${matrix.predictedHome}-${matrix.predictedAway} home result.`
        : matrix.awayWinProb >= 50
          ? `${awayName} (${lambdaAway.toFixed(2)} xG) carry superior attacking efficiency and transition threat. ${homeName} must stay compact defensively to limit high-value chances.`
          : `Finely balanced tactical contest in ${leagueName}. Expected goals (${lambdaHome.toFixed(2)} vs ${lambdaAway.toFixed(2)}) point to tight midfield margins where set-pieces and transition moments decide the result.`,
    btts: matrix.bttsProb >= 52,
    over25Goals: matrix.over25Prob >= 52,
    homeForm: homeFormArr.join('-'),
    awayForm: awayFormArr.join('-'),
    homeRank,
    awayRank,
    bttsProb: matrix.bttsProb,
    over15Prob: matrix.over15Prob,
    over25Prob: matrix.over25Prob,
    keyMatchup:
      lambdaHome > lambdaAway + 0.5
        ? `${homeName} Attack vs ${awayName} Low Block`
        : 'Midfield Pressing & Transition Control',
    playerToWatch: context.keyPlayer || `${lambdaHome >= lambdaAway ? homeName : awayName} Primary Forward`,
    dataSources,
    model: 'dixon-coles-poisson',
    disclaimer: DISCLAIMER,
    generatedAt: new Date().toISOString(),
  };
}

function buildGroundedPrompt(match, baseline, context) {
  const homeName = match.teams?.home?.name || 'Home Team';
  const awayName = match.teams?.away?.name || 'Away Team';
  const leagueName = match.league?.name || 'League';

  return `You are an elite Opta-grade football tactical analyst and data scientist.
Analyze this fixture using the REAL statistical context and mathematical Poisson baseline below:

Competition: ${leagueName}
Match: ${homeName} (Home) vs ${awayName} (Away)
League Ranks: ${homeName} #${context.homeRank ?? 'N/A'} | ${awayName} #${context.awayRank ?? 'N/A'}
Last 5 Form: ${homeName} [${(context.homeStats?.form || []).join('-') || 'N/A'}] | ${awayName} [${(context.awayStats?.form || []).join('-') || 'N/A'}]
Season Avg Goals (GF / GA): ${homeName} (${context.homeStats?.avgGoalsScored ?? 'N/A'} / ${context.homeStats?.avgGoalsConceded ?? 'N/A'}) | ${awayName} (${context.awayStats?.avgGoalsScored ?? 'N/A'} / ${context.awayStats?.avgGoalsConceded ?? 'N/A'})
H2H Meetings Checked: ${context.h2h?.length ?? 0}
Poisson Baseline xG: ${homeName} ${baseline.xG.home} vs ${awayName} ${baseline.xG.away}
Baseline Probs: Home ${baseline.probabilities.homeWin}% | Draw ${baseline.probabilities.draw}% | Away ${baseline.probabilities.awayWin}%
Baseline Score: ${baseline.predictedScore.home} - ${baseline.predictedScore.away}
Confirmed Lineups / Squad Key Players: ${context.lineupSummary || 'Projected starters'}

Return ONLY a valid JSON object matching this exact schema (probabilities MUST sum to 100; do NOT use gambling/betting language):
{
  "predictedScore": { "home": <int 0-5>, "away": <int 0-5> },
  "probabilities": { "homeWin": <int 4-88>, "draw": <int 6-45>, "awayWin": <int 4-88> },
  "xG": { "home": <number>, "away": <number> },
  "confidence": <int 60-92>,
  "keyFactors": ["<specific data-backed signal 1>", "<signal 2>", "<signal 3>", "<signal 4>"],
  "tacticalInsight": "<3 detailed sentences explaining formation clash, pressing zones, and scoring patterns>",
  "keyMatchup": "<short 4-7 word tactical duel title>",
  "playerToWatch": "<player name + 1 short phrase why>"
}`;
}

async function generatePrediction(match, homeStats = {}, awayStats = {}, h2h = [], extraContext = {}) {
  const context = {
    homeStats,
    awayStats,
    h2h,
    homeRank: extraContext.homeRank || null,
    awayRank: extraContext.awayRank || null,
    liveStats: extraContext.liveStats || null,
    lineupSummary: extraContext.lineupSummary || '',
    keyPlayer: extraContext.keyPlayer || '',
  };

  const baseline = generateStatisticalModel(match, context);

  // Skip LLM override for concluded or live matches (in-play math + live boxscore is immediate & authoritative)
  if (baseline.model === 'post-match-final-engine' || baseline.model === 'live-in-play-ai-engine') {
    return baseline;
  }

  const groqKey = process.env.GROQ_API_KEY || '';
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const prompt = buildGroundedPrompt(match, baseline, context);

  let parsed = null;
  let aiModelLabel = null;

  // 1. Try Groq Llama 3.3 70B (Ultra-fast, grounded JSON synthesis)
  if (groqKey) {
    try {
      const resp = await axios.post(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You output strict JSON football tactical analysis. Never include betting advice.' },
            { role: 'user', content: prompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.25,
          max_tokens: 600,
        },
        {
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 12000,
        }
      );
      const rawContent = resp.data?.choices?.[0]?.message?.content;
      if (rawContent) {
        parsed = JSON.parse(rawContent);
        aiModelLabel = 'groq-llama-3.3-70b';
      }
    } catch (err) {
      console.warn(`[predictionService] Groq failed (${err.message})`);
    }
  }

  // 2. Fallback to Google Gemini 2.5 Flash if key available
  if (!parsed && geminiKey) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      const model = genAI.getGenerativeModel({
        model: 'gemini-2.5-flash',
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
        },
      });
      const result = await model.generateContent(prompt);
      parsed = JSON.parse(result.response.text());
      aiModelLabel = 'gemini-2.5-flash';
    } catch (err) {
      console.warn(`[predictionService] Gemini failed (${err.message})`);
    }
  }

  if (parsed) {
    // Reconcile LLM probabilities with Poisson baseline so outputs remain statistically sound
    let hw = Math.round((Number(parsed.probabilities?.homeWin ?? baseline.probabilities.homeWin) * 0.5) + (baseline.probabilities.homeWin * 0.5));
    let dr = Math.round((Number(parsed.probabilities?.draw ?? baseline.probabilities.draw) * 0.5) + (baseline.probabilities.draw * 0.5));
    hw = Math.max(4, Math.min(88, hw));
    dr = Math.max(6, Math.min(45, dr));
    let aw = 100 - hw - dr;
    if (aw < 4) {
      aw = 4;
      if (hw > dr) hw = 100 - dr - aw;
      else dr = 100 - hw - aw;
    }

    const xgH = Math.max(0.4, Math.min(3.8, Number(parsed.xG?.home ?? baseline.xG.home)));
    const xgA = Math.max(0.3, Math.min(3.4, Number(parsed.xG?.away ?? baseline.xG.away)));
    const matrix = computePoissonMatrix(xgH, xgA);

    return {
      ...baseline,
      predictedScore: {
        home: Math.max(0, Math.min(5, Math.round(Number(parsed.predictedScore?.home ?? baseline.predictedScore.home)))),
        away: Math.max(0, Math.min(5, Math.round(Number(parsed.predictedScore?.away ?? baseline.predictedScore.away)))),
      },
      probabilities: { homeWin: hw, draw: dr, awayWin: aw },
      xG: { home: Math.round(xgH * 100) / 100, away: Math.round(xgA * 100) / 100 },
      confidence: Math.min(92, Math.max(60, Math.round(Number(parsed.confidence ?? baseline.confidence)))),
      keyFactors: Array.isArray(parsed.keyFactors) && parsed.keyFactors.length > 0
        ? parsed.keyFactors.slice(0, 4)
        : baseline.keyFactors,
      tacticalInsight: parsed.tacticalInsight || baseline.tacticalInsight,
      keyMatchup: parsed.keyMatchup || baseline.keyMatchup,
      playerToWatch: parsed.playerToWatch || baseline.playerToWatch,
      bttsProb: matrix.bttsProb,
      over15Prob: matrix.over15Prob,
      over25Prob: matrix.over25Prob,
      btts: matrix.bttsProb >= 52,
      over25Goals: matrix.over25Prob >= 52,
      dataSources: [...baseline.dataSources, aiModelLabel === 'groq-llama-3.3-70b' ? 'Groq Llama 3.3 70B' : 'Gemini 2.5 AI'],
      model: aiModelLabel,
    };
  }

  return baseline;
}

module.exports = {
  generatePrediction,
  generateStatisticalModel,
  generateStatisticalFallback: generateStatisticalModel,
  DISCLAIMER,
  getClubRating,
};
