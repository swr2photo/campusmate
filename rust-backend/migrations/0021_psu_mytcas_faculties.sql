-- PSU faculties on its Pattani, Phuket and Surat Thani campuses, as PSU lists
-- them on myTCAS (course.mytcas.com/universities/010, checked 2026-10-30).
INSERT INTO education_sources(id,content) VALUES ('mytcas-psu-2026-10-30','https://course.mytcas.com/universities/010');
INSERT INTO education_faculties(institution_id,name,source_id)
SELECT 'psu', name, 'mytcas-psu-2026-10-30'
FROM unnest(ARRAY['คณะวิทยาศาสตร์และเทคโนโลยี','คณะวิทยาการอิสลาม','คณะวิเทศศึกษา','วิทยาลัยการคอมพิวเตอร์','คณะศิลปศาสตร์และวิทยาการจัดการ','คณะนวัตกรรมการเกษตร ประมง และอาหาร','คณะสถาปัตยกรรมศาสตร์']) AS name
ON CONFLICT (institution_id,name) DO NOTHING;
