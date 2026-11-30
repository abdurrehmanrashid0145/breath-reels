#!/usr/bin/env node
// What the "Make Reel" desktop shortcut runs: asks for the script in a window,
// then makes the reel(s) and opens the folder they were saved in.
//   node src/prompt.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawnSync } = require('child_process');
const { parseScript, estimateSpeech } = require('./config');
const { reelsFolder } = require('./paths');

const ROOT = path.join(__dirname, '..');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const lines = [];
let stage = 'script';

function finish(code) {
  rl.question('\nPress Enter to close this window.', () => process.exit(code));
}

console.log(`
  ===  MAKE A HOLD-YOUR-BREATH REEL  ===

  Type or paste your voiceover, one line per spoken line.
  When you're done, press Enter on an empty line.

  Or use a script file: drag a .txt file into this window and press Enter
  (or drop the file onto the Make Reel icon).

  Optional extras:
    TITLE: HOLD YOUR BREATH / LUNG TEST     sets the big heading ("/" = new line)
    0:05 Tap like if you're still holding.  starts that line at 0:05
  Lines without a time are spaced out for you; the last one lands on the last lung.
  Every reel is 60 seconds. The ball reaches the lungs at about 0:12, 0:27, 0:42 and 0:56.
  The voice says about 4 words a second, so nonstop talking for the whole minute is about 220 words.
  The original viral reel uses about 10 short lines (around 60 words) with pauses between.
`);

// a dragged-in file arrives as its path, sometimes in quotes or with "\ " for spaces (Mac Terminal)
function asFile(text) {
  const p = text.trim().replace(/^["']|["']$/g, '').replace(/\\ /g, ' ');
  try { return p && fs.statSync(p).isFile() ? p : null; } catch { return null; }
}

function useScript() {
  let parsed;
  try { parsed = parseScript(lines.join('\n')); } catch (e) { console.log('\n' + e.message); return finish(1); }
  console.log('\nYour reel will say:');
  if (parsed.title) console.log('  Title:  ' + parsed.title.join(' / '));
  const est = estimateSpeech(parsed.script);
  est.lines.forEach(l => console.log(`  ${fmt(l.start)}-${fmt(l.end)}  ${l.say}`));
  const words = parsed.script.reduce((a, l) => a + l.say.split(/\s+/).length, 0);
  console.log(`\n  ${words} words, about ${Math.round(est.talk)}s of talking in the 60s reel.`);
  if (est.warnings.length) {
    console.log('\n  Heads-up:');
    est.warnings.forEach(w => console.log('  - ' + w));
    console.log('  To fix it, close this window and start again with a shorter script. Or carry on as is.');
  }
  stage = 'count';
  process.stdout.write('\nHow many reels with this script? (each gets a different look) [1]: ');
}

function loadFile(file) {
  lines.length = 0;
  lines.push(...fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(l => l.trim()));
  console.log(`\nUsing the script in ${file}`);
  useScript();
}

const given = process.argv[2] && asFile(process.argv[2]);
if (given) loadFile(given);
else process.stdout.write('> ');

rl.on('line', line => {
  if (stage === 'script') {
    const file = !lines.length && asFile(line);
    if (file) return loadFile(file);
    if (line.trim() || !lines.length) {
      if (line.trim()) lines.push(line);
      process.stdout.write('> ');
      return;
    }
    return useScript();
  }
  if (stage === 'count') {
    stage = 'busy';
    const n = Math.max(1, Math.min(20, parseInt(line, 10) || 1));
    rl.pause();
    make(n);
  }
});
rl.on('close', () => { if (stage === 'script') process.exit(0); });

function fmt(t) {
  const s = Math.round(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function make(n) {
  // stay up to date if this is a git checkout (quietly skipped if offline or not git)
  spawnSync('git', ['pull', '--quiet'], { cwd: ROOT, stdio: 'ignore' });
  const file = path.join(os.tmpdir(), `breath-reel-script-${Date.now()}.txt`);
  fs.writeFileSync(file, lines.join('\n'));
  console.log(`\nMaking ${n} reel${n > 1 ? 's' : ''}. This takes about 3 to 5 minutes each, keep this window open...\n`);
  const r = spawnSync(process.execPath, [path.join(__dirname, 'make.js'), '--script', file, '--count', String(n)], { cwd: ROOT, stdio: 'inherit' });
  fs.rmSync(file, { force: true });
  if (r.status !== 0) {
    console.log('\nSomething went wrong (see above). Send a screenshot of this window to Abdur.');
    return finish(1);
  }
  const dir = path.join(reelsFolder(), new Date().toISOString().slice(0, 10));
  console.log(`\nDone! Your reel${n > 1 ? 's are' : ' is'} in ${dir}`);
  const opener = process.platform === 'win32' ? ['explorer', [dir]] : process.platform === 'darwin' ? ['open', [dir]] : ['xdg-open', [dir]];
  spawnSync(opener[0], opener[1], { stdio: 'ignore' });
  finish(0);
}
