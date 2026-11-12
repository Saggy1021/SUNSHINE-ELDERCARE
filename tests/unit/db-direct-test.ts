import { Client } from 'pg';
import fs from 'fs';

async function testConnection() {
  const envContent = fs.readFileSync('.env.production', 'utf-8');
  let dbUrl = '';
  for (const line of envContent.split('\n')) {
    if (line.startsWith('DATABASE_URL=')) {
      dbUrl = line.split('=')[1].trim().replace(/"/g, '');
      break;
    }
  }

  // Convert 6543 to 5432 for session/direct pooler
  const directUrl = dbUrl.replace(':6543', ':5432');

  const sanitizedUrl = directUrl.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
  console.log('Target DB:', sanitizedUrl);

  const client = new Client({ connectionString: directUrl });
  try {
    await client.connect();
    console.log('? Connection to 5432 successful');
    const res = await client.query('SELECT current_setting(\'server_version\') as version');
    console.log('Postgres Version:', res.rows[0].version);
  } catch (err: unknown) {
    console.error('? Connection failed:', err instanceof Error ? err.message : String(err));
  } finally {
    await client.end();
  }
}
testConnection();
