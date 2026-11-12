const fs = require('fs');
const { spawnSync } = require('child_process');

const envPath = '.env.production';
const envContent = fs.readFileSync(envPath, 'utf-8');
let dbUrl = '';
let directUrl = '';
for (const line of envContent.split('\n')) {
  if (line.startsWith('DATABASE_URL=')) dbUrl = line.split('=')[1].trim().replace(/"/g, '');
  if (line.startsWith('DIRECT_URL=')) directUrl = line.substring(line.indexOf('=') + 1).trim().replace(/(^"|"$)/g, '');
}

console.log('Running prisma migrate deploy...');
const result = spawnSync('pnpm.cmd', ['exec', 'prisma', 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: dbUrl,
    DIRECT_URL: directUrl
  }
});

console.log('Exit code:', result.status);
if (result.status !== 0) {
  process.exit(result.status);
}
