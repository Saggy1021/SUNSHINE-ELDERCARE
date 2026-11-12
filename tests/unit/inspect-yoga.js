const { spawnSync } = require('child_process');
const fs = require('fs');

fs.mkdirSync('scratch/yoga-inspect', { recursive: true });
fs.writeFileSync('scratch/yoga-inspect/package.json', '{}');
fs.mkdirSync('scratch/yoga-inspect/.vercel', { recursive: true });
fs.writeFileSync('scratch/yoga-inspect/.vercel/project.json', JSON.stringify({
  orgId: 'team_AqyoNHUH20BQGV5lDf65IUQB',
  projectId: 'prj_TrcY85k2h2P2w1H4jO0C4A' // wait, I don't know the projectId for yoga-website-design!
}));
