import { Client } from 'pg';
import fs from 'fs';

async function verifyEnv() {
  const envContent = fs.readFileSync('.env.production', 'utf-8');
  let dbUrl = '';
  let directUrl = '';
  for (const line of envContent.split('\n')) {
    if (line.startsWith('DATABASE_URL=')) dbUrl = line.split('=')[1].trim().replace(/"/g, '');
    if (line.startsWith('DIRECT_URL=')) directUrl = line.substring(line.indexOf('=') + 1).trim().replace(/(^"|"$)/g, '');
  }

  if (dbUrl && directUrl) {
    console.log('? DATABASE_URL is present.');
    console.log('? DIRECT_URL is present.');
  } else {
    console.error('? Missing environment variables!');
    process.exit(1);
  }

  const client = new Client({ connectionString: directUrl });
  try {
    await client.connect();
    const res = await client.query('SELECT 1 as result');
    if (res.rows[0].result === 1) {
      console.log('? Read-only connection check passed using DIRECT_URL.');
    }
  } catch (err: unknown) {
    console.error('? Connection failed:', err instanceof Error ? err.message : String(err));
    process.exit(1);
  } finally {
    await client.end();
  }
}
verifyEnv();
