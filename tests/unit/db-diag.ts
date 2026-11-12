import { Client } from 'pg';
import fs from 'fs';
import path from 'path';

async function testConnection() {
  const envContent = fs.readFileSync('.env.production', 'utf-8');
  let dbUrl = '';
  for (const line of envContent.split('\n')) {
    if (line.startsWith('DATABASE_URL=')) {
      dbUrl = line.split('=')[1].trim().replace(/"/g, '');
      break;
    }
  }

  // Print sanitized target without credentials
  const sanitizedUrl = dbUrl.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
  console.log('Target DB:', sanitizedUrl);

  const client = new Client({ connectionString: dbUrl });
  try {
    await client.connect();
    console.log('? Connection successful');

    const res = await client.query('SELECT migration_name FROM "_prisma_migrations" ORDER BY finished_at ASC');
    const appliedMigrations = res.rows.map((r: { migration_name: string }) => r.migration_name);
    console.log('\n--- Applied Migrations in Live DB ---');
    console.log(appliedMigrations);

    const localMigrations = fs.readdirSync('prisma/migrations', { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    console.log('\n--- Local Migrations on Main ---');
    console.log(localMigrations);

    const pending = localMigrations.filter(m => !appliedMigrations.includes(m));
    console.log('\n--- Pending Migrations ---');
    console.log(pending);

  } catch (err: unknown) {
    console.error('? Connection failed:', err instanceof Error ? err.message : String(err));
  } finally {
    await client.end();
  }
}
testConnection();
