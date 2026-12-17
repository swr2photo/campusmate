import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

test('PlacePhoto: does not bundle hardcoded campus camera stock images (DSC_)', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/PlacePhoto.js'), 'utf8');
  assert.equal(
    content.includes('DSC_'),
    false,
    'PlacePhoto.js should not import DSC_ camera stock photos'
  );
  assert.equal(
    content.includes('DEFAULT_PLACE_PHOTOS'),
    false,
    'PlacePhoto.js should not have DEFAULT_PLACE_PHOTOS'
  );
  assert.equal(
    content.includes('CAMPUS_FALLBACK_PHOTO'),
    false,
    'PlacePhoto.js should not have CAMPUS_FALLBACK_PHOTO'
  );
});

test('PlacePhoto: uses categoryMeta and FeatureIcon for fallback', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/PlacePhoto.js'), 'utf8');
  assert.match(content, /import FeatureIcon from '\.\/FeatureIcon'/);
  assert.match(content, /import \{ categoryMeta \} from '\.\/activities\/categories'/);
  assert.match(content, /const meta = categoryMeta\(current\?\.category\)/);
  assert.match(content, /<FeatureIcon/);
});

test('PlacePhoto: displays university/campus badge when dimension is large', () => {
  const content = fs.readFileSync(path.join(root, 'src/components/PlacePhoto.js'), 'utf8');
  assert.match(content, /import \{ getSpotCampusLabel \} from '\.\.\/utils\/placeDetails'/);
  assert.match(content, /const campusLabel = getSpotCampusLabel\(current\)/);
  assert.match(content, /styles\.uniBadge/);
});

test('placeDetails: resolves university and campus names accurately', async () => {
  const {
    getSpotUniversityName,
    getSpotCampusLabel,
    getSpotUniversityFull,
    placeDetailRows,
  } = await import('../src/utils/placeDetails.js');

  const psuSpot = { id: 'spot-gym-complex', name: 'อาคารกีฬา', campusId: 'psu-hatyai' };
  assert.equal(getSpotUniversityName(psuSpot), 'มหาวิทยาลัยสงขลานครินทร์');
  assert.equal(getSpotCampusLabel(psuSpot), 'ม.อ. หาดใหญ่');
  assert.equal(getSpotUniversityFull(psuSpot), 'มหาวิทยาลัยสงขลานครินทร์ (ม.อ. หาดใหญ่)');

  const rows = placeDetailRows(psuSpot);
  const uniRow = rows.find((r) => r.icon === 'building.columns.fill');
  assert.ok(uniRow, 'Must include university row in place details');
  assert.equal(uniRow.label, 'มหาวิทยาลัย');
  assert.equal(uniRow.value, 'มหาวิทยาลัยสงขลานครินทร์ (ม.อ. หาดใหญ่)');
});

test('PlaceListRow, NearbySpotsCarousel, PlacePreviewCard: indicate university on cards and rows', () => {
  const listRow = fs.readFileSync(path.join(root, 'src/components/activities/PlaceListRow.js'), 'utf8');
  assert.match(listRow, /getSpotCampusLabel/);
  assert.match(listRow, /campusLabel \? `\$\{campusLabel\} · ` : ''/);

  const carousel = fs.readFileSync(path.join(root, 'src/components/activities/NearbySpotsCarousel.js'), 'utf8');
  assert.match(carousel, /getSpotCampusLabel/);
  assert.match(carousel, /campusLabel \? `\$\{campusLabel\} · ` : ''/);
  assert.match(carousel, /building\.columns\.fill/);

  const preview = fs.readFileSync(path.join(root, 'src/components/PlacePreviewCard.js'), 'utf8');
  assert.match(preview, /getSpotCampusLabel/);
  assert.match(preview, /campusLabel \? `\$\{campusLabel\} · ` : ''/);
});

test('PlacePhoto: categoryMeta maps standard and legacy categories to icons and colors', async () => {
  const { categoryMeta } = await import('../src/components/activities/categories.js');
  
  const sportMeta = categoryMeta('sport');
  assert.equal(sportMeta.icon, 'sportscourt.fill');
  assert.equal(sportMeta.color, '#FF7A45');

  const studyMeta = categoryMeta('coworking_and_study');
  assert.equal(studyMeta.icon, 'book.closed.fill');
  assert.equal(studyMeta.color, '#2E86DE');

  const parkMeta = categoryMeta('recreation_and_park');
  assert.equal(parkMeta.icon, 'leaf.fill');
  assert.equal(parkMeta.color, '#10AC84');

  const foodMeta = categoryMeta('canteen_and_market');
  assert.equal(foodMeta.icon, 'cup.and.saucer.fill');
  assert.equal(foodMeta.color, '#F39C12');

  const legacyGym = categoryMeta('gym');
  assert.equal(legacyGym.icon, 'dumbbell.fill');

  const fallback = categoryMeta(null);
  assert.equal(fallback.icon, 'mappin.circle.fill');
  assert.equal(fallback.color, '#5B5CE2');
});
