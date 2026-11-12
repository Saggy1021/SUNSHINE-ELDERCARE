const { spawnSync } = require('child_process');

function checkDeployment() {
  const result = spawnSync('npx.cmd', ['vercel', 'ls', '--prod'], { encoding: 'utf-8' });
  const lines = result.stdout.split('\n');
  for (const line of lines) {
    if (line.includes('https://sunshine-eldercare-etlqnh85q')) {
      return line.includes('Ready') ? 'Ready' : (line.includes('Error') || line.includes('Canceled') ? 'Failed' : 'Building');
    }
  }
  return 'Unknown';
}

let attempts = 0;
const interval = setInterval(() => {
  attempts++;
  const status = checkDeployment();
  console.log('Attempt', attempts, 'Status:', status);
  if (status === 'Ready' || status === 'Failed') {
    clearInterval(interval);
  }
  if (attempts >= 15) {
    console.log('Timeout waiting for deployment.');
    clearInterval(interval);
  }
}, 10000);
