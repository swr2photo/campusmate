-- User-supplied reference material; no generic faculty template is assigned to a university.
CREATE TABLE education_sources (id text PRIMARY KEY, content text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE education_institutions (id text PRIMARY KEY, name text NOT NULL, domains text[] NOT NULL);
CREATE TABLE education_faculties (institution_id text NOT NULL REFERENCES education_institutions(id), name text NOT NULL, source_id text NOT NULL REFERENCES education_sources(id), PRIMARY KEY(institution_id,name));
INSERT INTO education_sources(id,content) VALUES ('user-education-2026-10-30','สถาบันอุดมศึกษาในประเทศไทยภายใต้สังกัดกระทรวงการอุดมศึกษา วิทยาศาสตร์ วิจัยและนวัตกรรม (อว.) มีจำนวนมากกว่า 150 แห่ง และมีคณะรวมกันมากกว่า 1,500 คณะทั่วประเทศ เพื่อให้เห็นภาพรวมทั้งหมดอย่างครบถ้วน สามารถแบ่งออกเป็น โครงสร้างคณะมาตรฐานตามกลุ่มสาขาวิชา รายชื่อคณะทั้งหมดของมหาวิทยาลัยหลักในแต่ละภูมิภาค และ โครงสร้างคณะตามกลุ่มมหาวิทยาลัยประเภทต่างๆ ดังนี้

1. โครงสร้างคณะมาตรฐานที่เปิดสอนในประเทศไทย (แบ่งตาม 8 กลุ่มสาขาหลัก)
ไม่ว่าจะเป็นมหาวิทยาลัยรัฐหรือเอกชน คณะที่เปิดสอนทั่วประเทศจะจัดอยู่ใน 8 กลุ่มสาขาวิชาหลัก ได้แก่

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะสัตวแพทยศาสตร์, คณะพยาบาลศาสตร์, คณะสหเวชศาสตร์ / เทคนิคการแพทย์, คณะกายภาพบำบัด, คณะสาธารณสุขศาสตร์, คณะการแพทย์แผนไทยและการแพทย์ทางเลือก, คณะวิทยาศาสตร์การกีฬา

กลุ่มวิศวกรรมศาสตร์และสถาปัตยกรรมศาสตร์: คณะวิศวกรรมศาสตร์, คณะสถาปัตยกรรมศาสตร์และการผังเมือง, คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี

กลุ่มวิทยาศาสตร์และเทคโนโลยีดิจิทัล: คณะวิทยาศาสตร์, คณะเทคโนโลยีสารสนเทศและการสื่อสาร (IT/ICT), วิทยาลัยการคอมพิวเตอร์ / ปัญญาประดิษฐ์, คณะสิ่งแวดล้อมและทรัพยากรศาสตร์

กลุ่มเกษตรศาสตร์และอุตสาหกรรมเกษตร: คณะเกษตรศาสตร์ / ทรัพยากรธรรมชาติ, คณะอุตสาหกรรมเกษตร / อุตสาหกรรมอาหาร, คณะประมง, คณะวนศาสตร์

กลุ่มบริหารธุรกิจและเศรษฐศาสตร์: คณะพาณิชยศาสตร์และการบัญชี, คณะบริหารธุรกิจ / วิทยาการจัดการ, คณะเศรษฐศาสตร์, คณะการท่องเที่ยวและการบริการ, วิทยาลัยโลจิสติกส์และซัพพลายเชน

กลุ่มสังคมศาสตร์และกฎหมาย: คณะนิติศาสตร์, คณะรัฐศาสตร์ / รัฐประศาสนศาสตร์, คณะสังคมศาสตร์, คณะสังคมสงเคราะห์ศาสตร์, คณะสังคมวิทยาและมานุษยวิทยา, คณะจิตวิทยา

กลุ่มมนุษยศาสตร์และศึกษาศาสตร์: คณะอักษรศาสตร์ / ศิลปศาสตร์ / มนุษยศาสตร์, คณะครุศาสตร์ / ศึกษาศาสตร์

กลุ่มศิลปกรรมและการสื่อสาร: คณะนิเทศศาสตร์ / วารสารศาสตร์และสื่อสารมวลชน, คณะศิลปกรรมศาสตร์ / วิจิตรศิลป์ / มัณฑนศิลป์, คณะดุริยางคศาสตร์

2. รายชื่อคณะทั้งหมดในมหาวิทยาลัยหลักระดับแนวหน้าของไทย


จุฬาลงกรณ์มหาวิทยาลัย
4.7 stars rating4.7

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:00 AM

จุฬาลงกรณ์มหาวิทยาลัย เป็นมหาวิทยาลัยแห่งแรกของไทยที่เปิดสอนครอบคลุมทั้ง 3 สายวิชาหลัก รวม 19 คณะ 1 สำนักวิชา และสถาบันบูรณาการระดับปริญญาตรี

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะสัตวแพทยศาสตร์, คณะเภสัชศาสตร์, คณะพยาบาลศาสตร์, คณะสหเวชศาสตร์, คณะจิตวิทยา, คณะวิทยาศาสตร์การกีฬา

กลุ่มวิทยาศาสตร์และเทคโนโลยี: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะสถาปัตยกรรมศาสตร์, สำนักวิชาทรัพยากรการเกษตร, สถาบันนวัตกรรมบูรณาการ (BAScii)

กลุ่มมนุษยศาสตร์และสังคมศาสตร์: คณะอักษรศาสตร์, คณะครุศาสตร์, คณะนิติศาสตร์, คณะรัฐศาสตร์, คณะพาณิชยศาสตร์และการบัญชี, คณะเศรษฐศาสตร์, คณะนิเทศศาสตร์, คณะศิลปกรรมศาสตร์



มหาวิทยาลัยธรรมศาสตร์ ศูนย์รังสิต
4.7 stars rating4.7

🎓 มหาวิทยาลัยรัฐ

มหาวิทยาลัยธรรมศาสตร์ ศูนย์รังสิต เป็นศูนย์กลางการเรียนการสอนระดับปริญญาตรีหลักของธรรมศาสตร์ที่รวมคณะทั้งสายสังคมศาสตร์ วิทยาศาสตร์ วิศวกรรมศาสตร์ และวิทยาศาสตร์สุขภาพไว้ครบวงจร

กลุ่มสังคมศาสตร์และมนุษยศาสตร์: คณะนิติศาสตร์, คณะพาณิชยศาสตร์และการบัญชี, คณะรัฐศาสตร์, คณะเศรษฐศาสตร์, คณะสังคมสงเคราะห์ศาสตร์, คณะศิลปศาสตร์, คณะวารสารศาสตร์และสื่อสารมวลชน, คณะสังคมวิทยาและมานุษยวิทยา, คณะศิลปกรรมศาสตร์, คณะวิทยาการเรียนรู้และศึกษาศาสตร์

กลุ่มวิทยาศาสตร์และวิศวกรรมศาสตร์: คณะวิทยาศาสตร์และเทคโนโลยี, คณะวิศวกรรมศาสตร์, คณะสถาปัตยกรรมศาสตร์และการผังเมือง, สถาบันเทคโนโลยีนานาชาติสิรินธร (SIIT)

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะสหเวชศาสตร์, คณะพยาบาลศาสตร์, คณะสาธารณสุขศาสตร์, วิทยาลัยแพทยศาสตร์นานาชาติจุฬาภรณ์



มหาวิทยาลัยธรรมศาสตร์ ท่าพระจันทร์
4.6 stars rating4.6

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

มหาวิทยาลัยธรรมศาสตร์ ท่าพระจันทร์ เป็นพื้นที่ประวัติศาสตร์ที่ปัจจุบันเน้นการเรียนการสอนหลักสูตรนานาชาติ วิทยาลัยเฉพาะทาง และระดับบัณฑิตศึกษา

วิทยาลัยเฉพาะทางและนานาชาติ: วิทยาลัยนานาชาติปรีดี พนมยงค์ (PBIC), วิทยาลัยพัฒนศาสตร์ ป๋วย อึ๊งภากรณ์, วิทยาลัยนวัตกรรม (CITU), วิทยาลัยโลกคดีศึกษา (GSSE)

หลักสูตรนานาชาติของคณะหลัก: เปิดสอนหลักสูตรนานาชาติของคณะนิติศาสตร์ (LL.B.), คณะพาณิชยศาสตร์และการบัญชี (BBA), คณะเศรษฐศาสตร์ (B.E.), คณะรัฐศาสตร์ (BMIR), คณะศิลปศาสตร์ (BEC/BALAC) และคณะวารสารศาสตร์ฯ (BJM)



มหาวิทยาลัยมหิดล
4.7 stars rating4.7

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 9:00 AM

มหาวิทยาลัยมหิดล มีความโดดเด่นด้านการแพทย์ วิทยาศาสตร์สุขภาพ ดนตรี และหลักสูตรนานาชาติ โดยแบ่งส่วนงานระดับคณะและวิทยาลัยดังนี้

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์ศิริราชพยาบาล, คณะแพทยศาสตร์โรงพยาบาลรามาธิบดี, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะพยาบาลศาสตร์, คณะเทคนิคการแพทย์, คณะกายภาพบำบัด, คณะสาธารณสุขศาสตร์, คณะเวชศาสตร์เขตร้อน, คณะสัตวแพทยศาสตร์

กลุ่มวิทยาศาสตร์และเทคโนโลยี: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะเทคโนโลยีสารสนเทศและการสื่อสาร (ICT), คณะสิ่งแวดล้อมและทรัพยากรศาสตร์

กลุ่มมนุษยศาสตร์ สังคมศาสตร์ และวิทยาลัย: คณะศิลปศาสตร์, คณะสังคมศาสตร์และมนุษยศาสตร์, วิทยาลัยนานาชาติ (MUIC), วิทยาลัยดุริยางคศิลป์, วิทยาลัยวิทยาศาสตร์และเทคโนโลยีการกีฬา, วิทยาลัยศาสนศึกษา, วิทยาลัยการจัดการ (CMMU)



มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตบางเขน
4.6 stars rating4.6

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตบางเขน เป็นศูนย์กลางด้านการเกษตร อาหาร ป่าไม้ วิศวกรรมศาสตร์ และขยายสู่วิทยาศาสตร์สุขภาพอย่างครบถ้วน

กลุ่มเกษตรและทรัพยากร: คณะเกษตร, คณะประมง, คณะวนศาสตร์, คณะอุตสาหกรรมเกษตร, คณะสิ่งแวดล้อม

กลุ่มวิทยาศาสตร์ วิศวกรรม และสุขภาพ: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะสถาปัตยกรรมศาสตร์, คณะสัตวแพทยศาสตร์, คณะเทคนิคการสัตวแพทย์, คณะแพทยศาสตร์, คณะพยาบาลศาสตร์, คณะเภสัชศาสตร์

กลุ่มสังคมศาสตร์และบริหาร: คณะบริหารธุรกิจ, คณะเศรษฐศาสตร์, คณะสังคมศาสตร์, คณะมนุษยศาสตร์, คณะศึกษาศาสตร์, วิทยาลัยบูรณาการศาสตร์



สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง
4.7 stars rating4.7

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง เป็นสถาบันชั้นนำด้านวิศวกรรมศาสตร์ เทคโนโลยี สถาปัตยกรรม และนวัตกรรมสมัยใหม่ (เป็นหนึ่งในกลุ่ม 3 พระจอมเกล้า ร่วมกับ มจธ. และ มจพ.)

กลุ่มวิศวกรรมและเทคโนโลยี: คณะวิศวกรรมศาสตร์, คณะเทคโนโลยีสารสนเทศ (IT), คณะวิทยาศาสตร์, คณะสถาปัตยกรรมศาสตร์ ศิลปะและการออกแบบ, วิทยาลัยวิศวกรรมสังคีต, วิทยาลัยอุตสาหกรรมการบินนานาชาติ, วิทยาลัยนวัตกรรมการผลิตขั้นสูง

กลุ่มเกษตร อุตสาหกรรม และบริหาร: คณะเทคโนโลยีการเกษตร, คณะอุตสาหกรรมอาหาร, คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี, คณะบริหารธุรกิจ (KBS), คณะศิลปศาสตร์

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะพยาบาลศาสตร์



มหาวิทยาลัยเชียงใหม่
4.6 stars rating4.6

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

มหาวิทยาลัยเชียงใหม่ เป็นมหาวิทยาลัยหลักของภาคเหนือที่เปิดสอนครบทุกสาขาวิชา รวม 21 คณะ และ 3 วิทยาลัย

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะพยาบาลศาสตร์, คณะเทคนิคการแพทย์, คณะสัตวแพทยศาสตร์, คณะสาธารณสุขศาสตร์

กลุ่มวิทยาศาสตร์และเทคโนโลยี: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะเกษตรศาสตร์, คณะอุตสาหกรรมเกษตร, คณะสถาปัตยกรรมศาสตร์, วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT), วิทยาลัยพหุวิทยาการและสหวิทยาการ

กลุ่มมนุษยศาสตร์และสังคมศาสตร์: คณะมนุษยศาสตร์, คณะศึกษาศาสตร์, คณะวิจิตรศิลป์, คณะสังคมศาสตร์, คณะบริหารธุรกิจ, คณะเศรษฐศาสตร์, คณะรัฐศาสตร์และรัฐประศาสนศาสตร์, คณะการสื่อสารมวลชน, คณะนิติศาสตร์, วิทยาลัยนานาชาตินวัตกรรมดิจิทัล



มหาวิทยาลัยขอนแก่น
4.7 stars rating4.7

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

มหาวิทยาลัยขอนแก่น เป็นศูนย์กลางการศึกษาระดับอุดมศึกษาของภาคตะวันออกเฉียงเหนือ ประกอบด้วยคณะและวิทยาลัยครอบคลุมทุกศาสตร์

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะพยาบาลศาสตร์, คณะเทคนิคการแพทย์, คณะสาธารณสุขศาสตร์, คณะสัตวแพทยศาสตร์

กลุ่มวิทยาศาสตร์และเทคโนโลยี: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะเกษตรศาสตร์, คณะเทคโนโลยี, คณะสถาปัตยกรรมศาสตร์, วิทยาลัยการคอมพิวเตอร์

กลุ่มมนุษยศาสตร์และสังคมศาสตร์: คณะศึกษาศาสตร์, คณะมนุษยศาสตร์และสังคมศาสตร์, คณะบริหารธุรกิจและการบัญชี, คณะศิลปกรรมศาสตร์, คณะเศรษฐศาสตร์, คณะนิติศาสตร์, วิทยาลัยการปกครองท้องถิ่น (COLA), วิทยาลัยนานาชาติ, คณะสหวิทยาการ



มหาวิทยาลัยสงขลานครินทร์
4.6 stars rating4.6

🎓 มหาวิทยาลัยรัฐ
Closed
· Opens 8:30 AM

มหาวิทยาลัยสงขลานครินทร์ เป็นมหาวิทยาลัยหลักของภาคใต้ที่มีคณะครอบคลุมทั้ง 5 วิทยาเขต ดังนี้

กลุ่มวิทยาศาสตร์สุขภาพ: คณะแพทยศาสตร์, คณะทันตแพทยศาสตร์, คณะเภสัชศาสตร์, คณะพยาบาลศาสตร์, คณะการแพทย์แผนไทย, คณะเทคนิคการแพทย์, คณะสัตวแพทยศาสตร์

กลุ่มวิทยาศาสตร์ เทคโนโลยี และทรัพยากร: คณะวิทยาศาสตร์, คณะวิศวกรรมศาสตร์, คณะทรัพยากรธรรมชาติ, คณะอุตสาหกรรมเกษตร, คณะการจัดการสิ่งแวดล้อม, คณะวิทยาศาสตร์และเทคโนโลยีอุตสาหกรรม, คณะเทคโนโลยีและสิ่งแวดล้อม

กลุ่มมนุษยศาสตร์ สังคมศาสตร์ และบริหาร: คณะวิทยาการจัดการ, คณะศิลปศาสตร์, คณะนิติศาสตร์, คณะเศรษฐศาสตร์, คณะศึกษาศาสตร์, คณะมนุษยศาสตร์และสังคมศาสตร์, คณะรัฐศาสตร์, คณะศิลปกรรมศาสตร์, คณะพาณิชยศาสตร์และการจัดการ, คณะวิทยาการสื่อสาร, คณะการบริการและการท่องเที่ยว, วิทยาลัยนานาชาติ

3. โครงสร้างคณะของกลุ่มมหาวิทยาลัยอื่นๆ ทั่วประเทศ
นอกจากมหาวิทยาลัยหลักข้างต้น สถาบันอุดมศึกษาทั่วประเทศแบ่งโครงสร้างคณะตามกลุ่มสถาบันได้ดังนี้

กลุ่มมหาวิทยาลัยในกำกับของรัฐและมหาวิทยาลัยรัฐประจำภูมิภาค (เช่น มศว, ม.บูรพา, ม.นเรศวร, ม.แม่ฟ้าหลวง, ม.วลัยลักษณ์, ม.ทักษิณ, ม.พะเยา, ม.มหาสารคาม, ม.อุบลราชธานี, ม.ศิลปากร, ม.แม่โจ้):

ส่วนใหญ่มีโครงสร้างคณะครบทั้งสายสุขภาพ (แพทย์/พยาบาล/เภสัช/สหเวชฯ) สายวิทย์-วิศวะ และสายสังคม-บริหารธุรกิจ โดยบางแห่งใช้ระบบ "สำนักวิชา" แทนคำว่าคณะ (เช่น ม.แม่ฟ้าหลวง, ม.วลัยลักษณ์, ม.เทคโนโลยีสุรนารี)

กลุ่มมหาวิทยาลัยราชภัฏ (38 แห่งทั่วประเทศ):

โครงสร้างคณะหลักในเกือบทุกแห่งประกอบด้วย คณะครุศาสตร์, คณะมนุษยศาสตร์และสังคมศาสตร์, คณะวิทยาศาสตร์และเทคโนโลยี, คณะวิทยาการจัดการ, และคณะเทคโนโลยีการเกษตร / เทคโนโลยีอุตสาหกรรม (บางแห่งมีคณะพยาบาลศาสตร์และสาธารณสุขศาสตร์เพิ่มเติม)

กลุ่มมหาวิทยาลัยเทคโนโลยีราชมงคล (9 แห่งทั่วประเทศ):

เน้นสายวิชาชีพและปฏิบัติการ ประกอบด้วย คณะวิศวกรรมศาสตร์, คณะบริหารธุรกิจ, คณะเทคโนโลยีคหกรรมศาสตร์, คณะศิลปกรรมศาสตร์, คณะสถาปัตยกรรมศาสตร์, คณะวิทยาศาสตร์และเทคโนโลยี, คณะครุศาสตร์อุตสาหกรรม, และคณะอุตสาหกรรมการโรงแรมและการท่องเที่ยว

กลุ่มมหาวิทยาลัยเปิด (ม.รามคำแหง และ มสธ.):

เน้นคณะสายสังคมศาสตร์และวิชาชีพ เช่น คณะนิติศาสตร์, คณะบริหารธุรกิจ, คณะมนุษยศาสตร์, คณะศึกษาศาสตร์, คณะรัฐศาสตร์, คณะเศรษฐศาสตร์, คณะสื่อสารมวลชน, และคณะวิทยาศาสตร์

กลุ่มมหาวิทยาลัยเอกชน (กว่า 40 แห่ง):

เน้นคณะที่ตอบโจทย์ตลาดแรงงานสมัยใหม่ เช่น คณะดิจิทัลมีเดียและศิลปะภาพยนตร์, คณะนิเทศศาสตร์, คณะบริหารธุรกิจ, คณะการท่องเที่ยวและการบิน, คณะวิศวกรรมศาสตร์, คณะบัญชี, คณะนิติศาสตร์ รวมถึงคณะสายสุขภาพในมหาวิทยาลัยเอกชนบางแห่ง (เช่น แพทย์ ทันตแพทย์ เภสัช พยาบาล กายภาพบำบัด)

4. ช่องทางตรวจสอบรายชื่อคณะและหลักสูตรครบทุกแห่งแบบเรียลไทม์
หากต้องการค้นหาชื่อคณะและสาขาวิชาที่เปิดรับสมัครจริงของทุกมหาวิทยาลัยทั่วประเทศ สามารถค้นหาได้โดยตรงที่ฐานข้อมูลกลางของที่ประชุมอธิการบดีแห่งประเทศไทย (ทปอ.) ที่เว็บไซต์ course.mytcas.com ซึ่งรวบรวมรายชื่อคณะและหลักสูตรปริญญาตรีไว้มากกว่า 4,000 หลักสูตร');
INSERT INTO education_institutions(id,name,domains) VALUES ('psu','มหาวิทยาลัยสงขลานครินทร์',ARRAY['psu.ac.th','email.psu.ac.th','phuket.psu.ac.th','pn.psu.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะการแพทย์แผนไทย','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะเทคนิคการแพทย์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะทรัพยากรธรรมชาติ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะอุตสาหกรรมเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะการจัดการสิ่งแวดล้อม','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะวิทยาศาสตร์และเทคโนโลยีอุตสาหกรรม','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะเทคโนโลยีและสิ่งแวดล้อม','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะวิทยาการจัดการ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะศิลปศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะนิติศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะศึกษาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะมนุษยศาสตร์และสังคมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะรัฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะศิลปกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะพาณิชยศาสตร์และการจัดการ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะวิทยาการสื่อสาร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','คณะการบริการและการท่องเที่ยว','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('psu','วิทยาลัยนานาชาติ','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('cu','จุฬาลงกรณ์มหาวิทยาลัย',ARRAY['chula.ac.th','student.chula.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะสหเวชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะจิตวิทยา','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะวิทยาศาสตร์การกีฬา','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะสถาปัตยกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','สำนักวิชาทรัพยากรการเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','สถาบันนวัตกรรมบูรณาการ (BAScii)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะอักษรศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะครุศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะนิติศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะรัฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะพาณิชยศาสตร์และการบัญชี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะนิเทศศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cu','คณะศิลปกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('tu','มหาวิทยาลัยธรรมศาสตร์',ARRAY['dome.tu.ac.th','tu.ac.th','tbs.tu.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะนิติศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะพาณิชยศาสตร์และการบัญชี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะรัฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะสังคมสงเคราะห์ศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะศิลปศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะวารสารศาสตร์และสื่อสารมวลชน','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะสังคมวิทยาและมานุษยวิทยา','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะศิลปกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะวิทยาการเรียนรู้และศึกษาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะวิทยาศาสตร์และเทคโนโลยี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะสถาปัตยกรรมศาสตร์และการผังเมือง','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','สถาบันเทคโนโลยีนานาชาติสิรินธร (SIIT)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะสหเวชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','คณะสาธารณสุขศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','วิทยาลัยแพทยศาสตร์นานาชาติจุฬาภรณ์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','วิทยาลัยนานาชาติปรีดี พนมยงค์ (PBIC)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','วิทยาลัยพัฒนศาสตร์ ป๋วย อึ๊งภากรณ์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','วิทยาลัยนวัตกรรม (CITU)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('tu','วิทยาลัยโลกคดีศึกษา (GSSE)','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('ku','มหาวิทยาลัยเกษตรศาสตร์',ARRAY['ku.th','ku.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะประมง','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะวนศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะอุตสาหกรรมเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะสิ่งแวดล้อม','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะสถาปัตยกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะเทคนิคการสัตวแพทย์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะบริหารธุรกิจ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะสังคมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะมนุษยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','คณะศึกษาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('ku','วิทยาลัยบูรณาการศาสตร์','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('mu','มหาวิทยาลัยมหิดล',ARRAY['student.mahidol.ac.th','mahidol.ac.th','mahidol.edu']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะแพทยศาสตร์ศิริราชพยาบาล','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะแพทยศาสตร์โรงพยาบาลรามาธิบดี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะเทคนิคการแพทย์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะกายภาพบำบัด','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะสาธารณสุขศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะเวชศาสตร์เขตร้อน','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะเทคโนโลยีสารสนเทศและการสื่อสาร (ICT)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะสิ่งแวดล้อมและทรัพยากรศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะศิลปศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','คณะสังคมศาสตร์และมนุษยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','วิทยาลัยนานาชาติ (MUIC)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','วิทยาลัยดุริยางคศิลป์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','วิทยาลัยวิทยาศาสตร์และเทคโนโลยีการกีฬา','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','วิทยาลัยศาสนศึกษา','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('mu','วิทยาลัยการจัดการ (CMMU)','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('kmitl','สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง',ARRAY['kmitl.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะเทคโนโลยีสารสนเทศ (IT)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะสถาปัตยกรรมศาสตร์ ศิลปะและการออกแบบ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','วิทยาลัยวิศวกรรมสังคีต','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','วิทยาลัยอุตสาหกรรมการบินนานาชาติ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','วิทยาลัยนวัตกรรมการผลิตขั้นสูง','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะเทคโนโลยีการเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะอุตสาหกรรมอาหาร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะครุศาสตร์อุตสาหกรรมและเทคโนโลยี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะบริหารธุรกิจ (KBS)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะศิลปศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kmitl','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('kmutt','มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี',ARRAY['mail.kmutt.ac.th','kmutt.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('kmutnb','มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ',ARRAY['email.kmutnb.ac.th','kmutnb.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('swu','มหาวิทยาลัยศรีนครินทรวิโรฒ',ARRAY['g.swu.ac.th','swu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('bu','มหาวิทยาลัยกรุงเทพ',ARRAY['bumail.net','bu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('cmu','มหาวิทยาลัยเชียงใหม่',ARRAY['cmu.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะเทคนิคการแพทย์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะสาธารณสุขศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะเกษตรศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะอุตสาหกรรมเกษตร','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะสถาปัตยกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','วิทยาลัยพหุวิทยาการและสหวิทยาการ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะมนุษยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะศึกษาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะวิจิตรศิลป์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะสังคมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะบริหารธุรกิจ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะรัฐศาสตร์และรัฐประศาสนศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะการสื่อสารมวลชน','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','คณะนิติศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('cmu','วิทยาลัยนานาชาตินวัตกรรมดิจิทัล','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('mfu','มหาวิทยาลัยแม่ฟ้าหลวง',ARRAY['lamduan.mfu.ac.th','mfu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('nu','มหาวิทยาลัยนเรศวร',ARRAY['nu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('up','มหาวิทยาลัยพะเยา',ARRAY['up.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('kku','มหาวิทยาลัยขอนแก่น',ARRAY['kkumail.com','kku.ac.th']);
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะทันตแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะเภสัชศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะพยาบาลศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะเทคนิคการแพทย์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะสาธารณสุขศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะสัตวแพทยศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะวิทยาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะวิศวกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะเกษตรศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะเทคโนโลยี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะสถาปัตยกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','วิทยาลัยการคอมพิวเตอร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะศึกษาศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะมนุษยศาสตร์และสังคมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะบริหารธุรกิจและการบัญชี','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะศิลปกรรมศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะเศรษฐศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะนิติศาสตร์','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','วิทยาลัยการปกครองท้องถิ่น (COLA)','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','วิทยาลัยนานาชาติ','user-education-2026-10-30');
INSERT INTO education_faculties(institution_id,name,source_id) VALUES ('kku','คณะสหวิทยาการ','user-education-2026-10-30');
INSERT INTO education_institutions(id,name,domains) VALUES ('sut','มหาวิทยาลัยเทคโนโลยีสุรนารี',ARRAY['g.sut.ac.th','sut.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('msu','มหาวิทยาลัยมหาสารคาม',ARRAY['msu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('ubu','มหาวิทยาลัยอุบลราชธานี',ARRAY['ubu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('buu','มหาวิทยาลัยบูรพา',ARRAY['go.buu.ac.th','buu.ac.th']);
INSERT INTO education_institutions(id,name,domains) VALUES ('su','มหาวิทยาลัยศิลปากร',ARRAY['su.ac.th','silpakorn.edu']);
INSERT INTO education_institutions(id,name,domains) VALUES ('wu','มหาวิทยาลัยวลัยลักษณ์',ARRAY['wu.ac.th','mail.wu.ac.th']);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='campusmate_api') THEN GRANT SELECT ON education_institutions,education_faculties TO campusmate_api; END IF; END $$;
