const fs = require('node:fs');
const sourcePath = process.argv[2];
if (!sourcePath) throw Error('Pass the supplied education source text path');
const source = fs.readFileSync(sourcePath, 'utf8');
const institutions = JSON.parse(fs.readFileSync('rust-backend/src/institutions.json', 'utf8'));
let current = null;
const byId = new Map(institutions.map(row => [row.id, { ...row, faculties: [] }]));
let inDetails = false;
for (const line of source.split(/\r?\n/).map(x => x.trim())) {
  if (line.startsWith('2. ')) inDetails = true;
  if (line.startsWith('3. ')) inDetails = false;
  if (!inDetails) continue;
  const match = institutions.find(row => line === row.name || line.startsWith(row.name + ' '));
  // Institution headings have no descriptive sentence or colon.
  if (match && line.length < match.name.length + 28 && !line.includes('เป็น')) current = byId.get(match.id);
  if (current && /^(กลุ่ม|วิทยาลัยเฉพาะทาง)/.test(line) && line.includes(':')) {
    const names = line.slice(line.indexOf(':') + 1).split(',').map(x => x.trim()).filter(x => /^(คณะ|วิทยาลัย|สำนักวิชา|สถาบัน)/.test(x));
    current.faculties.push(...names);
  }
}
const directory = [...byId.values()].map(row => ({ ...row, faculties: [...new Set(row.faculties)], sourceStatus: 'user-supplied' }));
fs.writeFileSync('src/data/educationDirectory.json', JSON.stringify(directory, null, 2) + '\n');
fs.copyFileSync('src/data/educationDirectory.json', 'rust-backend/src/education-directory.json');
const quote = value => "'" + String(value).replaceAll("'", "''") + "'";
let sql = `-- User-supplied reference material; no generic faculty template is assigned to a university.
CREATE TABLE education_sources (id text PRIMARY KEY, content text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE education_institutions (id text PRIMARY KEY, name text NOT NULL, domains text[] NOT NULL);
CREATE TABLE education_faculties (institution_id text NOT NULL REFERENCES education_institutions(id), name text NOT NULL, source_id text NOT NULL REFERENCES education_sources(id), PRIMARY KEY(institution_id,name));
INSERT INTO education_sources(id,content) VALUES ('user-education-2026-10-30',${quote(source)});
`;
for (const row of directory) {
  sql += `INSERT INTO education_institutions(id,name,domains) VALUES (${quote(row.id)},${quote(row.name)},ARRAY[${row.domains.map(quote).join(',')}]);\n`;
  for (const name of row.faculties) sql += `INSERT INTO education_faculties(institution_id,name,source_id) VALUES (${quote(row.id)},${quote(name)},'user-education-2026-10-30');\n`;
}
sql += `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='campusmate_api') THEN GRANT SELECT ON education_institutions,education_faculties TO campusmate_api; END IF; END $$;\n`;
fs.writeFileSync('rust-backend/migrations/0019_education_directory.sql', sql);
console.log(JSON.stringify({ institutions: directory.length, withFaculties: directory.filter(x => x.faculties.length).length, faculties: directory.reduce((n,x) => n+x.faculties.length,0) }));
