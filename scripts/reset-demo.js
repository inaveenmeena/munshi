// Wipes the shop's book and fills it with the demo shop (server/demoData.js). Settings > Demo data
// does the same from the app.
// Run:  node scripts/reset-demo.js --yes            (a copy of the old book is saved first)
//       node scripts/reset-demo.js --yes --seed 3   (another shop)
//       node scripts/reset-demo.js --yes --empty    (just clear it)
import { openDb } from '../server/db.js';
import { clearBook, fillDemo } from '../server/demoData.js';

if (!process.argv.includes('--yes')) {
  console.log('This deletes every entry in the book. Run again with --yes to go ahead.');
  process.exit(1);
}
const file = process.env.MUNSHI_DB_PATH || './data/munshi.db';
const db = openDb(file, { seed: false });
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
const backup = file.replace(/\.db$/, '') + `.backup-${stamp}.db`;
db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
console.log(`old book saved to ${backup}`);
clearBook(db);
if (process.argv.includes('--empty')) { console.log('book cleared'); process.exit(0); }
const seedArg = process.argv.indexOf('--seed');
const r = fillDemo(db, seedArg > 0 ? { seed: Number(process.argv[seedArg + 1]) || 1 } : {});
console.log(`${r.days} days up to ${r.today}: ${r.entries} entries, ${r.sales} sales; ${r.customers} customers, ${r.items} items, ${r.suppliers} suppliers`);
