const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const Module = require('node:module'), babel = require('@babel/core');
const source = path.resolve('src/data/education.js');
const code = babel.transformFileSync(source, { babelrc: false, configFile: false, presets: ['babel-preset-expo'] }).code;
const mod = new Module(source); mod.filename = source; mod.paths = Module._nodeModulePaths(path.dirname(source)); mod._compile(code, source);
const { EDUCATION_INSTITUTIONS: rows, educationFaculties, resolveEducationInstitution, canonicalEducationFaculty } = mod.exports;
assert.equal(rows.length, 37);
assert.equal(rows.reduce((count, row) => count + row.faculties.length, 0), 277);
assert.equal(rows.filter(row => row.faculties.length).length, 20);
assert.equal(resolveEducationInstitution({ email: 'student@PSU.AC.TH' }).id, 'psu');
assert.equal(resolveEducationInstitution({ email: 'student@psu.ac.th.evil.test' }), undefined);
assert(educationFaculties({ email: 'student@chula.ac.th' }).includes('คณะอักษรศาสตร์'));
assert(!educationFaculties({ email: 'student@psu.ac.th' }).includes('คณะอักษรศาสตร์'));
assert(educationFaculties({}, 'cu').includes('คณะอักษรศาสตร์'));
assert.equal(canonicalEducationFaculty({ email: 'student@psu.ac.th' }, 'คณะอักษรศาสตร์'), '');
assert.deepEqual(JSON.parse(fs.readFileSync('rust-backend/src/education-directory.json', 'utf8')), rows);
assert(!rows.find(row => row.id === 'bu')?.faculties.length, 'Generic private-university templates cannot be assigned as actual faculties');
console.log('Education catalog, email domains, university/faculty linkage and source parity: PASS');
for (const file of ['src/screens/MatchingFiltersScreen.js', 'src/screens/ProfileSetupScreen.js', 'src/screens/ProfileScreen.js', 'src/services/secureDiscoveryService.js']) {
  babel.transformFileSync(file, { presets: ['babel-preset-expo'] });
  console.log(file + ': Babel PASS');
}
