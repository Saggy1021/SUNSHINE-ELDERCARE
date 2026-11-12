import { Client } from 'pg';
import fs from 'fs';

async function verifySchema() {
  const envContent = fs.readFileSync('.env.production', 'utf-8');
  let directUrl = '';
  for (const line of envContent.split('\n')) {
    if (line.startsWith('DIRECT_URL=')) directUrl = line.substring(line.indexOf('=') + 1).trim().replace(/(^"|"$)/g, '');
  }

  const client = new Client({ connectionString: directUrl });
  try {
    await client.connect();

    // Check Table
    const tableRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_name = 'AdminInvitation'
    `);
    console.log('Table AdminInvitation exists:', tableRes.rows.length > 0);

    // Check Indexes
    const indexRes = await client.query(`
      SELECT indexname, indexdef 
      FROM pg_indexes 
      WHERE tablename = 'AdminInvitation'
    `);
    console.log('Indexes on AdminInvitation:');
    indexRes.rows.forEach((r: { indexname: string }) => console.log(' -', r.indexname));

    // Check Foreign Keys
    const fkRes = await client.query(`
      SELECT 
        tc.constraint_name, 
        kcu.column_name, 
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name 
      FROM information_schema.table_constraints AS tc 
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY' 
      AND tc.table_name = 'AdminInvitation'
    `);
    console.log('Foreign Keys on AdminInvitation:');
    fkRes.rows.forEach((r: { constraint_name: string, column_name: string, foreign_table_name: string, foreign_column_name: string }) => console.log(` - ${r.constraint_name}: ${r.column_name} -> ${r.foreign_table_name}(${r.foreign_column_name})`));

  } catch (err: unknown) {
    console.error('? Connection or query failed:', err instanceof Error ? err.message : String(err));
  } finally {
    await client.end();
  }
}
verifySchema();
