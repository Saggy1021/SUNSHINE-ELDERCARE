const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const dir = 'scratch/yoga-disconnect';
fs.mkdirSync(dir, { recursive: true });

console.log('Linking to yoga-website-design...');
const linkRes = spawnSync('npx.cmd', ['vercel', 'link', '--project', 'yoga-website-design', '--yes'], {
  cwd: dir,
  env: process.env,
  encoding: 'utf-8',
  shell: true
});
console.log('Link code:', linkRes.status);
console.log('Link stdout:', linkRes.stdout);
console.log('Link stderr:', linkRes.stderr);

console.log('Disconnecting git...');
const discRes = spawnSync('npx.cmd', ['vercel', 'git', 'disconnect', '--yes'], {
  cwd: dir,
  env: process.env,
  encoding: 'utf-8',
  shell: true
});
console.log('Disconnect code:', discRes.status);
console.log('Disconnect stdout:', discRes.stdout);
console.log('Disconnect stderr:', discRes.stderr);

