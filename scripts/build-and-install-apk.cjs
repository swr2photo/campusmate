const fs = require('node:fs');
const path = require('node:path');
const { spawn, execSync } = require('node:child_process');

const env = { ...process.env, JAVA_TOOL_OPTIONS: '-Duser.language=en -Duser.country=US -Dfile.encoding=UTF-8 -Xmx1024m', EXPO_USE_WATCHMAN: '0' };

for (const key of ['CAMPUSMATE_ANDROID_MAPS_SDK_KEY', 'CAMPUSMATE_IOS_MAPS_SDK_KEY']) {
  const match = fs.readFileSync('.env', 'utf8').match(new RegExp('^' + key + '=(.*)$', 'm'));
  if (key.includes('ANDROID') && !match?.[1].trim()) throw new Error('Configure the restricted Android Maps SDK key');
  if (match) env[key] = match[1].trim();
}

const folder = path.resolve('artifacts/android');
fs.mkdirSync(folder, { recursive: true });
const logFile = path.join(folder, 'build-release-apk.log');
const output = fs.createWriteStream(logFile);

const command = 'gradlew.bat :app:assembleRelease --console=plain --max-workers=2';
console.log('Starting Release APK build (v3.2.5 / 124)...');
console.log('Logging detailed output to:', logFile);

const child = spawn('cmd.exe', ['/d', '/s', '/c', command], { cwd: path.resolve('android'), env });

child.stdout.on('data', (bytes) => {
  output.write(bytes);
  const text = bytes.toString();
  const matched = text.split(/\r?\n/).filter((l) => /BUILD SUCCESSFUL|BUILD FAILED|^> Task :app:|Bundled|error:/.test(l));
  for (const m of matched) console.log(m.slice(0, 300));
});

child.stderr.on('data', (bytes) => {
  output.write(bytes);
  const text = bytes.toString();
  const matched = text.split(/\r?\n/).filter((l) => /error:|FAILED/.test(l));
  for (const m of matched) console.error(m.slice(0, 300));
});

child.on('close', (code) => {
  output.end();
  console.log(`Gradle finished with exit code: ${code}`);
  if (code === 0) {
    const apkPath = path.resolve('android/app/build/outputs/apk/release/app-release.apk');
    if (fs.existsSync(apkPath)) {
      const stats = fs.statSync(apkPath);
      console.log(`[SUCCESS] APK generated successfully: ${apkPath} (${(stats.size / 1024 / 1024).toFixed(2)} MB)`);
      try {
        console.log('Installing APK to device RF8T401XMVP...');
        execSync(`adb -s RF8T401XMVP install -r "${apkPath}"`, { stdio: 'inherit' });
        console.log('Launching app...');
        execSync('adb -s RF8T401XMVP shell am start -n com.campusmate.app/.MainActivity', { stdio: 'inherit' });
        console.log('[COMPLETE] Updated and launched on SM-M325FV successfully!');
      } catch (e) {
        console.error('Install failed:', e.message);
      }
    }
  }
  process.exitCode = code;
});
