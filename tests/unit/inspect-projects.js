const { spawnSync } = require('child_process');

console.log('Inspecting yoga-website-design...');
const yogaRes = spawnSync('npx.cmd', ['vercel', 'project', 'inspect', 'yoga-website-design'], { encoding: 'utf-8', shell: true });
if (yogaRes.stdout) console.log(yogaRes.stdout);
if (yogaRes.stderr) console.error(yogaRes.stderr);

console.log('-----------------------------------');
console.log('Inspecting sunshine-eldercare...');
const sunshineRes = spawnSync('npx.cmd', ['vercel', 'project', 'inspect', 'sunshine-eldercare'], { encoding: 'utf-8', shell: true });
if (sunshineRes.stdout) console.log(sunshineRes.stdout);
if (sunshineRes.stderr) console.error(sunshineRes.stderr);
