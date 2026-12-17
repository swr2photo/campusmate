#!/usr/bin/env node
// Cross-platform zero-BOM secret synchronizer for CampusMate Signed Media CDN (`cm-cdn-v1`).
// Generates a 256-bit MEDIA_SIGNING_KEY in memory (or reads from stdin with --stdin) and pipes
// raw UTF-8 (no BOM) bytes directly into Wrangler, Fly.io, Firebase Secret Manager, and live verifier.
// Never prints key material or passes secrets in argv / env / disk files.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    generate: false,
    stdin: false,
    cloudflare: false,
    fly: false,
    stageFly: false,
    firebase: false,
    verifyLive: false,
    flyApp: 'campusmate-backend-502731779521',
    firebaseProject: 'campusmate-7f1ab',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--generate') opts.generate = true;
    else if (arg === '--stdin') opts.stdin = true;
    else if (arg === '--cloudflare') opts.cloudflare = true;
    else if (arg === '--fly') opts.fly = true;
    else if (arg === '--stage-fly') opts.stageFly = true;
    else if (arg === '--firebase') opts.firebase = true;
    else if (arg === '--verify-live') opts.verifyLive = true;
    else if (arg === '--fly-app' && argv[i + 1]) opts.flyApp = argv[++i];
    else if (arg === '--firebase-project' && argv[i + 1]) opts.firebaseProject = argv[++i];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function readStdinTrimmed() {
  const raw = fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, '').trim();
  if (raw.length < 32) {
    throw new Error('MEDIA_SIGNING_KEY on stdin must be at least 32 characters.');
  }
  return raw;
}

function runWithRawStdin(command, args, stdinString, { useShell = false, env } = {}) {
  const result = spawnSync(command, args, {
    input: Buffer.from(stdinString, 'utf8'),
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: useShell,
    env: env || process.env,
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`);
  }
}

function resolveFlyBinary() {
  if (process.platform === 'win32' && fs.existsSync('D:\\Tools\\Fly\\fly.exe')) {
    return 'D:\\Tools\\Fly\\fly.exe';
  }
  return 'fly';
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.generate && !opts.stdin) {
    throw new Error('Specify --generate or --stdin.');
  }

  const secret = opts.generate
    ? crypto.randomBytes(32).toString('hex')
    : readStdinTrimmed();

  if (opts.generate) {
    console.log('Generated fresh 256-bit MEDIA_SIGNING_KEY in memory (not printed).');
  }

  const isWin = process.platform === 'win32';

  if (opts.cloudflare) {
    const cfEnv = { ...process.env, WRANGLER_HIDE_BANNER: 'true' };
    for (const worker of ['campusmate-images-guard', 'campusmate-media', 'campusmate-place-photos']) {
      console.log(`Uploading MEDIA_SIGNING_KEY secret to Cloudflare Worker: ${worker}`);
      if (isWin) {
        runWithRawStdin(
          process.env.ComSpec || 'cmd.exe',
          ['/d', '/c', 'npx.cmd', '--yes', 'wrangler', 'secret', 'put', 'MEDIA_SIGNING_KEY', '--name', worker],
          secret,
          { useShell: false, env: cfEnv }
        );
      } else {
        runWithRawStdin('npx', ['--yes', 'wrangler', 'secret', 'put', 'MEDIA_SIGNING_KEY', '--name', worker], secret, {
          useShell: false,
          env: cfEnv,
        });
      }
    }
  }

  if (opts.fly) {
    const flyBin = resolveFlyBinary();
    const flyArgs = ['secrets', 'import', '--app', opts.flyApp];
    if (opts.stageFly) flyArgs.push('--stage');
    console.log(`Importing MEDIA_SIGNING_KEY into Fly.io app: ${opts.flyApp}${opts.stageFly ? ' (staged)' : ''}`);
    runWithRawStdin(flyBin, flyArgs, `MEDIA_SIGNING_KEY=${secret}\n`, { useShell: false });
  }

  if (opts.firebase) {
    console.log(`Updating MEDIA_SIGNING_KEY in Firebase Secret Manager: ${opts.firebaseProject}`);
    if (isWin) {
      runWithRawStdin(
        process.env.ComSpec || 'cmd.exe',
        ['/d', '/c', 'firebase.cmd', 'functions:secrets:set', 'MEDIA_SIGNING_KEY', '--project', opts.firebaseProject, '--data-file', '-'],
        secret,
        { useShell: false }
      );
    } else {
      runWithRawStdin(
        'firebase',
        ['functions:secrets:set', 'MEDIA_SIGNING_KEY', '--project', opts.firebaseProject, '--data-file', '-'],
        secret,
        { useShell: false }
      );
    }
  }

  if (opts.verifyLive) {
    if (opts.cloudflare) {
      console.log('Waiting 10 seconds for Cloudflare Worker secret propagation...');
      await sleep(10000);
    }
    console.log('Running live end-to-end CDN signature, image transform, and edge cache verification...');
    const verifyScript = path.join(REPO_ROOT, 'scripts', 'verify-live-cdn.mjs');
    runWithRawStdin(process.execPath, [verifyScript], secret, { useShell: false });
  }

  console.log('Done. Secret synchronization completed without printing key material.');
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
