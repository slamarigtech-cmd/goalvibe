/**
 * goalvibe - Optional Server-Side FCM Push Notification Watcher
 * Developer: Slamari Global Tech
 *
 * Activates automatically when FIREBASE_SERVICE_ACCOUNT_JSON is set in Render.
 * Polls live matches & upcoming fixtures every 60s and dispatches FCM topic
 * notifications for Kickoffs, Live Goals, Confirmed Lineups, and Daily AI Picks.
 */

const espnService = require('./espnService');

let messaging = null;
const knownScores = new Map();
const notifiedKeys = new Set();

function initFirebaseAdmin() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    console.log('[FCM] FIREBASE_SERVICE_ACCOUNT_JSON not set — server push watcher standing by.');
    return false;
  }

  try {
    const admin = require('firebase-admin');
    const credentialObj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(credentialObj),
      });
    }
    messaging = admin.messaging();
    console.log('✅ [FCM] Firebase Admin initialized for background topic pushes.');
    return true;
  } catch (err) {
    console.warn('[FCM] Could not initialize firebase-admin:', err.message);
    return false;
  }
}

async function sendTopicPush(topic, title, body, payload) {
  if (!messaging) return;
  try {
    await messaging.send({
      topic,
      notification: { title, body },
      data: {
        title,
        body,
        payload: payload || '',
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'live_goal_alerts',
          sound: 'default',
        },
      },
    });
  } catch (err) {
    console.warn(`[FCM] Push failed for topic ${topic}:`, err.message);
  }
}

async function pollAndDispatch() {
  if (!messaging) return;

  try {
    // 1. Live matches -> Kickoff & Goal alerts
    const liveMatches = await espnService.getLiveFixtures();
    for (const m of liveMatches) {
      const id = m.fixture?.id;
      const home = m.teams?.home;
      const away = m.teams?.away;
      if (!id || !home || !away) continue;

      const hasScore = m.goals?.home != null && m.goals?.away != null;
      const scoreStr = hasScore ? `${m.goals.home}-${m.goals.away}` : null;
      const prevScore = knownScores.get(id);
      const kickKey = `fcm_kick_${id}`;

      if (!prevScore && !notifiedKeys.has(kickKey)) {
        notifiedKeys.add(kickKey);
        const title = `Kickoff! ${home.name} vs ${away.name}`;
        const body = `${m.league?.name || 'Match'} is now LIVE. Tap to view verified match details.`;
        const payload = `match|${id}|${home.name}|${away.name}|${m.goals?.home ?? ''}|${m.goals?.away ?? ''}|1H|0`;
        await Promise.all([
          sendTopicPush(`team_${home.id}`, title, body, payload),
          sendTopicPush(`team_${away.id}`, title, body, payload),
        ]);
      } else if (prevScore && scoreStr && prevScore !== scoreStr) {
        const goalKey = `fcm_goal_${id}_${scoreStr}`;
        if (!notifiedKeys.has(goalKey)) {
          notifiedKeys.add(goalKey);
          const minute = m.fixture?.status?.elapsed;
          const minuteText = minute == null ? '' : ` (${minute}')`;
          const title = `GOAL! ${home.name} ${m.goals.home} - ${m.goals.away} ${away.name}`;
          const body = `Score updated${minuteText} in ${m.league?.name || 'match'}. Tap for verified match details.`;
          const payload = `match|${id}|${home.name}|${away.name}|${m.goals.home}|${m.goals.away}|1H|0`;
          await Promise.all([
            sendTopicPush(`team_${home.id}`, title, body, payload),
            sendTopicPush(`team_${away.id}`, title, body, payload),
          ]);
        }
      }
      if (scoreStr) knownScores.set(id, scoreStr);
    }

    // 2. Check upcoming matches within ~60 minutes for newly confirmed lineups
    const todayStr = new Date().toISOString().slice(0, 10);
    const todayMatches = await espnService.getFixturesByDate(todayStr);
    const nowMs = Date.now();
    const soonMatches = todayMatches
      .filter(m => {
        if (m.fixture?.status?.short !== 'NS') return false;
        const diffMin = (new Date(m.fixture?.date).getTime() - nowMs) / 60000;
        return diffMin >= 0 && diffMin <= 65;
      })
      .slice(0, 8);

    for (const m of soonMatches) {
      const id = m.fixture?.id;
      const lineupKey = `fcm_lineup_${id}`;
      if (notifiedKeys.has(lineupKey)) continue;

      const summary = await espnService.getMatchSummary(id);
      const lineups = espnService.extractLineups(summary);
      if (lineups.length > 0 && lineups[0]?.startXI?.length >= 11) {
        notifiedKeys.add(lineupKey);
        const home = m.teams?.home;
        const away = m.teams?.away;
        const title = `Lineups Out: ${home?.name} vs ${away?.name}`;
        const body = `Starting XIs & formations are confirmed! Tap to view tactical lineups.`;
        const payload = `match|${id}|${home?.name}|${away?.name}|0|0|NS|2`;
        await Promise.all([
          sendTopicPush(`team_${home?.id}`, title, body, payload),
          sendTopicPush(`team_${away?.id}`, title, body, payload),
        ]);
      }
    }

    // Bound memory usage
    if (notifiedKeys.size > 500) {
      notifiedKeys.clear();
    }
  } catch (err) {
    console.warn('[FCM Watcher] Poll error:', err.message);
  }
}

function startFcmMatchWatcher() {
  if (!initFirebaseAdmin()) return;
  setInterval(pollAndDispatch, 60 * 1000);
}

module.exports = { startFcmMatchWatcher, sendTopicPush };
