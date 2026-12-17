import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const babel = require('@babel/core');

function read(path) {
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

function extractMemo(file, varName, mocks) {
  const source = read(file);
  const ast = babel.parseSync(source, {
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ['jsx'] },
  });
  let fnNode = null;
  babel.traverse(ast, {
    VariableDeclarator(path) {
      if (path.node.id?.name === varName) {
        fnNode = path.node.init?.type === 'CallExpression'
          ? path.node.init.arguments[0]
          : path.node.init;
      }
    },
  });
  assert.ok(fnNode, `missing ${varName} in ${file}`);
  return vm.runInNewContext(`(${source.slice(fnNode.start, fnNode.end)})`, {
    Array,
    Boolean,
    Map,
    Number,
    Object,
    Set,
    String,
    ...mocks,
  });
}

for (const file of ['src/screens/HomeScreen.js', 'src/screens/HomeScreen.ios.js']) {
  test(`${file}: respects backend ranking order directly and skips redundant client preference filters`, () => {
    const serverRanked = [
      { id: 'boosted-1', activity: 'study', activities: ['study'] }, // privacy-masked: no faculty/age/gender
      { id: 'score-95', activity: 'gym', activities: ['gym'] },
      { id: 'score-80', activity: 'study', activities: ['study'] },
    ];
    const run = (overrides = {}) => extractMemo(file, 'filteredProfiles', {
      secureDiscoveryConfigured: () => true,
      availableProfiles: serverRanked,
      selectedCategory: 'all',
      activeFacultyFilter: 'คณะวิศวกรรมศาสตร์',
      sameFacultyOnly: true,
      profile: { id: 'viewer', faculty: 'คณะวิศวกรรมศาสตร์' },
      ageMin: 20,
      ageMax: 22,
      years: {},
      genders: {},
      activities: {},
      paces: {},
      activityDetailFilters: {},
      savedDetailFilters: {},
      requirePhoto: true,
      maxDistance: 5,
      MATCHING_YEAR_OPTIONS: [],
      MATCHING_GENDER_OPTIONS: [],
      MATCHING_ACTIVITY_OPTIONS: [],
      MATCHING_PACE_OPTIONS: [],
      getSelectedMatchingValues: () => ['filtered'],
      matchesActivityDetailFilters: () => { throw new Error('must not re-run owner detail filters when serverFiltered'); },
      profileHasPhoto: () => { throw new Error('must not re-run photo filter when serverFiltered'); },
      ...overrides,
    })();

    // Exact server order preserved (no client dailyPick hash override, not truncated to 1 card)
    assert.deepEqual(Array.from(run(), (p) => p.id), ['boosted-1', 'score-95', 'score-80']);

    // Quick category pill still filters interactively
    assert.deepEqual(Array.from(run({ selectedCategory: 'study' }), (p) => p.id), ['boosted-1', 'score-80']);

    // Rewound cards stay ahead of server-ranked cards by descending rewindPriority
    const withRewind = [
      serverRanked[0],
      { ...serverRanked[1], rewindPriority: 10 },
      { ...serverRanked[2], rewindPriority: 20 },
    ];
    assert.deepEqual(Array.from(run({ availableProfiles: withRewind }), (p) => p.id), ['score-80', 'score-95', 'boosted-1']);
  });
}

for (const file of ['src/screens/DiscoverProfileScreen.js', 'src/screens/DiscoverProfileScreen.ios.js']) {
  test(`${file}: view-only direct lookup skips discovery pool and renders directProfile straight from backend`, () => {
    const direct = { id: 'target-1', name: 'Direct User', isFaceVerified: true, universityId: 'psu', distance: 1.2 };
    const poolFn = extractMemo(file, 'candidatePool', {
      isViewOnly: true,
      availableProfiles: [{ id: 'other-1', isFaceVerified: true }],
      pendingIncomingLikes: [{ id: 'other-2', isFaceVerified: true }],
      decidedIds: new Set(),
      mergeCandidateProfiles: () => { throw new Error('must not merge discovery pool in view-only mode'); },
      isProfileReadyForDiscovery: () => true,
      secureDiscoveryConfigured: () => true,
    });
    assert.deepEqual(Array.from(poolFn()), []);

    const directCandidate = extractMemo(file, 'candidate', {
      isViewOnly: false,
      profileId: 'target-1',
      candidatePool: [],
      decidedIds: new Set(),
      directProfile: direct,
      processing: false,
      decisionInFlight: { current: false },
      decisionCandidateId: { current: null },
      candidateCache: { current: new Map() },
      mergeCandidateProfiles: () => { throw new Error('must not merge when candidatePool has no entry'); },
    })();
    assert.equal(directCandidate, direct);

    const source = read(file);
    assert.match(source, /useProfileImagePrefetch\(\s*isViewOnly\s*\?\s*\[\]/);
  });
}

test('AppContext skips legacy fetchPeerDistances on RUST_BACKEND and Rust getVisibleProfiles enriches direct profiles', () => {
  const appCtx = read('src/context/AppContext.js');
  assert.match(appCtx, /if \(RUST_BACKEND\)\s*\{[\s\S]*?clearDistancePending\(current\)/);
  assert.match(appCtx, /await updateUserLocation\(user\.id, nextLat, nextLng\);[\s\S]*?if \(RUST_BACKEND\) void refreshSecureDiscovery\(\);/);

  const discoveryRs = read('rust-backend/src/discovery.rs');
  assert.match(discoveryRs, /fn enrich_discovery_profile\(/);
  assert.match(discoveryRs, /pub async fn resolve_visible_profiles[\s\S]*?enrich_discovery_profile\(/);
  assert.match(discoveryRs, /profile\["universityId"\]/);
  assert.match(discoveryRs, /profile\["campusName"\]/);
  assert.match(discoveryRs, /profile\["distance"\]/);
  assert.match(discoveryRs, /profile\["compatibility"\]/);
});
