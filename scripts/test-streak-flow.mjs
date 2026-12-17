import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  getStreakTier,
  isStreakExpiringSoon,
  canRestoreStreak,
  getBangkokDateString,
  STREAK_TIERS,
  STREAK_PALETTES,
} from '../src/utils/chatStreak.js';

try {
  initializeApp({ projectId: 'campusmate-7f1ab' });
} catch {
  // already initialized
}

const db = getFirestore();
const CONV_ID = 'c-A4Ve2Eh61fUW2amm6MdmcOhHeP13-qKOFaSyhuKOmljCyHKUAAIzENpE3';
const GAME_UID = 'A4Ve2Eh61fUW2amm6MdmcOhHeP13';
const CHAMP_UID = 'qKOFaSyhuKOmljCyHKUAAIzENpE3';

async function setTestStreak(scenarioName, streakData) {
  console.log(`\n========================================`);
  console.log(`Testing Scenario: ${scenarioName}`);
  console.log(`========================================`);

  await db.collection('conversations').doc(CONV_ID).update({
    streak: streakData,
  });

  const tier = getStreakTier(streakData.count);
  const palette = STREAK_PALETTES[tier];
  const isExpiring = isStreakExpiringSoon(streakData);
  const restorable = canRestoreStreak(streakData, false);

  console.log('Streak Count:', streakData.count);
  console.log('Tier:', tier, `(${palette?.label})`);
  console.log('Badge Icon / Color:', palette?.icon, palette?.color);
  console.log('Is Expiring Soon (⏳):', isExpiring);
  console.log('Is Restorable within 48h:', restorable);
  console.log('Conversation Document updated in Firestore!');
}

async function run() {
  const today = getBangkokDateString();
  const yesterday = getBangkokDateString(new Date(Date.now() - 24 * 3600 * 1000));

  console.log('Bangkok Wall Clock Date:', today);

  // Scenario 1: Initial Ignition (🔥 3 - Orange Tier)
  await setTestStreak('1. ไฟจุดติดแล้ว 3 วัน (Orange Tier 🔥 3)', {
    count: 3,
    longest: 3,
    lastCompletedDate: today,
    userALastDate: today,
    userBLastDate: today,
    brokenCount: 0,
    brokenAt: null,
    restoresUsedThisMonth: 0,
  });

  // Verify readback
  const doc = await db.collection('conversations').doc(CONV_ID).get();
  const data = doc.data();
  console.log('\nVerified Conversation participants:', data.participantProfiles[GAME_UID].name, '⚡', data.participantProfiles[CHAMP_UID].name);
  console.log('Active Streak in Room:', data.streak);
}

run().catch(console.error);
