-- Songkhla Rajabhat University (SKRU): its faculties as SKRU lists them on myTCAS
-- (course.mytcas.com/universities/164) and places inside its campus boundary on
-- OpenStreetMap (© OpenStreetMap contributors), checked 2026-10-30. Places next
-- door that belong to Thaksin University are left out.
INSERT INTO education_sources(id,content) VALUES ('mytcas-skru-2026-10-30','https://course.mytcas.com/universities/164') ON CONFLICT (id) DO NOTHING;
INSERT INTO education_institutions(id,name,domains) VALUES ('skru','มหาวิทยาลัยราชภัฏสงขลา',ARRAY['skru.ac.th']) ON CONFLICT (id) DO NOTHING;
INSERT INTO education_faculties(institution_id,name,source_id)
SELECT 'skru', name, 'mytcas-skru-2026-10-30'
FROM unnest(ARRAY['คณะครุศาสตร์','คณะมนุษยศาสตร์และสังคมศาสตร์','คณะวิทยาศาสตร์และเทคโนโลยี','คณะวิทยาการจัดการ','คณะเทคโนโลยีการเกษตร','คณะศิลปกรรมศาสตร์','คณะเทคโนโลยีอุตสาหกรรม']) AS name
ON CONFLICT (institution_id,name) DO NOTHING;
INSERT INTO spots(id,data) VALUES
  ('spot-skru-running-track','{"id":"spot-skru-running-track","name":"ลู่วิ่งสนามกีฬา มรภ.สงขลา","description":"ลู่วิ่งในสนามกีฬาของมหาวิทยาลัย เหมาะกับนัดวิ่งหรือออกกำลังกายตอนเย็น","category":"sport","categoryLabel":"ลู่วิ่ง","group":"กีฬาและฟิตเนส","emoji":"🏃","latitude":7.164992,"longitude":100.610218,"universityId":"skru","universityName":"มหาวิทยาลัยราชภัฏสงขลา","campusId":"skru-songkhla","campusName":"วิทยาเขตสงขลา (เขารูปช้าง)","province":"สงขลา","region":"ภาคใต้"}'::jsonb),
  ('spot-skru-swimming-pool','{"id":"spot-skru-swimming-pool","name":"สระว่ายน้ำ มรภ.สงขลา","description":"สระว่ายน้ำในมหาวิทยาลัย","category":"sport","categoryLabel":"สระว่ายน้ำ","group":"กีฬาและฟิตเนส","emoji":"🏊","latitude":7.164217,"longitude":100.612865,"universityId":"skru","universityName":"มหาวิทยาลัยราชภัฏสงขลา","campusId":"skru-songkhla","campusName":"วิทยาเขตสงขลา (เขารูปช้าง)","province":"สงขลา","region":"ภาคใต้"}'::jsonb),
  ('spot-skru-basketball','{"id":"spot-skru-basketball","name":"สนามบาสเกตบอล มรภ.สงขลา","description":"สนามบาสเกตบอลกลางแจ้งในมหาวิทยาลัย","category":"sport","categoryLabel":"สนามบาสเกตบอล","group":"กีฬาและฟิตเนส","emoji":"🏀","latitude":7.165529,"longitude":100.61099,"universityId":"skru","universityName":"มหาวิทยาลัยราชภัฏสงขลา","campusId":"skru-songkhla","campusName":"วิทยาเขตสงขลา (เขารูปช้าง)","province":"สงขลา","region":"ภาคใต้"}'::jsonb),
  ('spot-skru-7eleven','{"id":"spot-skru-7eleven","name":"เซเว่นอีเลฟเว่น ใน มรภ.สงขลา","description":"ร้านสะดวกซื้อในมหาวิทยาลัย จุดนัดเจอที่หาง่าย","category":"canteen_and_market","categoryLabel":"ร้านสะดวกซื้อ","group":"ศูนย์อาหารและตลาดนัด","emoji":"🏪","latitude":7.170025,"longitude":100.61351,"universityId":"skru","universityName":"มหาวิทยาลัยราชภัฏสงขลา","campusId":"skru-songkhla","campusName":"วิทยาเขตสงขลา (เขารูปช้าง)","province":"สงขลา","region":"ภาคใต้"}'::jsonb),
  ('spot-skru-halal-food-court','{"id":"spot-skru-halal-food-court","name":"ศูนย์อาหารฮาลาล (Food Court Muslim Halal)","description":"ศูนย์อาหารฮาลาลติดรั้วมหาวิทยาลัยด้านเหนือ","category":"canteen_and_market","categoryLabel":"ศูนย์อาหาร","group":"ศูนย์อาหารและตลาดนัด","emoji":"🍛","latitude":7.172499,"longitude":100.612651,"universityId":"skru","universityName":"มหาวิทยาลัยราชภัฏสงขลา","campusId":"skru-songkhla","campusName":"วิทยาเขตสงขลา (เขารูปช้าง)","province":"สงขลา","region":"ภาคใต้"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Stored places move to the six place categories the app uses (src/data/campusSpots.js).
UPDATE spots SET data = data || jsonb_build_object('category', CASE data->>'category'
  WHEN 'sports' THEN 'sport' WHEN 'gym' THEN 'sport' WHEN 'running' THEN 'sport'
  WHEN 'study' THEN 'coworking_and_study' WHEN 'chill' THEN 'recreation_and_park'
  WHEN 'cafe' THEN 'canteen_and_market' WHEN 'dining' THEN 'canteen_and_market'
  ELSE data->>'category' END)
WHERE data->>'category' IN ('sports','gym','running','study','chill','cafe','dining');
UPDATE spots s SET data = s.data || jsonb_build_object('category', v.category, 'group', v.grp)
FROM (VALUES
  ('spot-gym-complex','sport','กีฬาและฟิตเนส'),
  ('spot-indoor-stadium','sport','กีฬาและฟิตเนส'),
  ('spot-tennis-courts','sport','กีฬาและฟิตเนส'),
  ('spot-swimming-pool','sport','กีฬาและฟิตเนส'),
  ('spot-fitness-center','sport','กีฬาและฟิตเนส'),
  ('spot-psu-stadium','sport','กีฬาและฟิตเนส'),
  ('spot-dorm-sports','sport','กีฬาและฟิตเนส'),
  ('spot-beach-volleyball-petanque','sport','กีฬาและฟิตเนส'),
  ('spot-reservoir-heart','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-plaza-dorm','club_and_union','ชมรมและกิจกรรมนักศึกษา'),
  ('spot-rong-chang','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-lan-sai-sci','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-eng-plaza','club_and_union','ชมรมและกิจกรรมนักศึกษา'),
  ('spot-med-garden','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-nursing-pavilion','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-icc-hatyai','auditorium_and_hall','หอประชุมและงานพิธีการ'),
  ('spot-natural-museum','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-upstairs-cafe','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-peaberries-pharm','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-chadpedmini-sci','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-black-canyon-hospital','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-cafe-rongchang','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-econ-cafe','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-lib-the-forest-24h','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-lib-the-space-24h','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-lib-red-square','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-lib-board-game','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-lrc-learning-center','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-med-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-eng-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-fms-coworking','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-cu-centenary-park','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-cu-central-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-cu-samyan-mitrtown','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-cu-chub-stadium','sport','กีฬาและฟิตเนส'),
  ('spot-tu-puey-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-tu-puey-park','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-tu-chiangrak-cafe','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-ku-main-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-ku-bar-mai','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-mu-lake-salaya','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-mu-library-salaya','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-cmu-angkaew','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-cmu-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-cmu-lang-mor','canteen_and_market','ศูนย์อาหารและตลาดนัด'),
  ('spot-kku-sithan-lake','recreation_and_park','พักผ่อนและสันทนาการ'),
  ('spot-kku-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-kmitl-central-library','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม'),
  ('spot-buu-library-bangsaen','coworking_and_study','อ่านหนังสือและทำงานกลุ่ม')
) AS v(id, category, grp)
WHERE s.id = v.id;

-- The tennis courts and fitness centre had the sports complex pin (OpenStreetMap).
UPDATE spots SET data = data || jsonb_build_object('latitude', 7.009461, 'longitude', 100.501364) WHERE id = 'spot-tennis-courts';
UPDATE spots SET data = data || jsonb_build_object('latitude', 7.009948, 'longitude', 100.50093) WHERE id = 'spot-fitness-center';
