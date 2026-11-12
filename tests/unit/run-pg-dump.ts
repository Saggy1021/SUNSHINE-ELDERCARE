import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

async function runBackup() {
  const envPath = '.env.production';
  const envContent = fs.readFileSync(envPath, 'utf-8');
  let dbUrl = '';
  for (const line of envContent.split('\n')) {
    if (line.startsWith('DATABASE_URL=')) {
      dbUrl = line.split('=')[1].trim().replace(/"/g, '');
      break;
    }
  }

  // Convert to port 5432
  const directUrl = dbUrl.replace(':6543', ':5432');
  const urlObj = new URL(directUrl);

  const pg_dump = 'C:\\Users\\sagni\\.gemini\\antigravity-ide\\brain\\71e82f3e-43ee-4efa-80a2-c105bdf39481\\scratch\\pgsql\\pgsql\\bin\\pg_dump.exe';
  const pg_restore = 'C:\\Users\\sagni\\.gemini\\antigravity-ide\\brain\\71e82f3e-43ee-4efa-80a2-c105bdf39481\\scratch\\pgsql\\pgsql\\bin\\pg_restore.exe';
  const backupPath = 'C:\\Users\\sagni\\.gemini\\antigravity-ide\\brain\\71e82f3e-43ee-4efa-80a2-c105bdf39481\\scratch\\prod-backup.dump';

  console.log('Starting pg_dump to', backupPath);
  
  const env = {
    ...process.env,
    PGPASSWORD: decodeURIComponent(urlObj.password)
  };

  const args = [
    '-h', urlObj.hostname,
    '-p', urlObj.port,
    '-U', decodeURIComponent(urlObj.username),
    '-d', urlObj.pathname.slice(1),
    '-Fc', // custom format
    '-f', backupPath
  ];

  const dumpProcess = spawn(pg_dump, args, { env });
  
  dumpProcess.on('close', (code) => {
    console.log('pg_dump exited with code', code);
    if (code === 0) {
      const stats = fs.statSync(backupPath);
      console.log('Backup size:', stats.size, 'bytes');

      console.log('Running pg_restore --list to verify...');
      const restoreProcess = spawn(pg_restore, ['--list', backupPath]);
      
      let restoreOutput = '';
      restoreProcess.stdout.on('data', d => restoreOutput += d);
      
      restoreProcess.on('close', (restoreCode) => {
        console.log('pg_restore exited with code', restoreCode);
        const lines = restoreOutput.split('\n').length;
        console.log('Archive entries found:', lines);
      });
    }
  });
}
runBackup();
