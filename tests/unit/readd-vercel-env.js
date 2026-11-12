const { spawnSync } = require('child_process');
const fs = require('fs');

const envContent = fs.readFileSync('.env.production', 'utf-8');
let directUrl = '';
for (const line of envContent.split('\n')) {
  if (line.startsWith('DIRECT_URL=')) directUrl = line.substring(line.indexOf('=') + 1).trim().replace(/(^"|"$)/g, '');
}

console.log('Removing existing DIRECT_URL from vercel...');
const rmChild = spawnSync('npx.cmd', ['vercel', 'env', 'rm', 'DIRECT_URL', 'production', '-y'], {
  env: process.env,
  encoding: 'utf-8',
  shell: true
});
console.log('Remove Exit Code:', rmChild.status);

console.log('Adding DIRECT_URL to vercel production environment...');
const child = spawnSync('npx.cmd', ['vercel', 'env', 'add', 'DIRECT_URL', 'production'], {
  input: directUrl,
  env: process.env,
  encoding: 'utf-8',
  shell: true
});

console.log('Vercel Add Exit Code:', child.status);
if (child.stdout) console.log(child.stdout.replace(directUrl, '[REDACTED]'));
if (child.stderr) console.error(child.stderr.replace(directUrl, '[REDACTED]'));

if (child.status !== 0) {
  process.exit(1);
}
