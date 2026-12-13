const fs = require('fs'), path = require('path'), crypto = require('crypto');
const F = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'db.json');
let db = { users: {}, otps: {}, rides: {}, bookings: {}, ledger: [], searches: [], sos: [], seq: 1000, secret: crypto.randomBytes(32).toString('hex') };
try { db = { ...db, ...JSON.parse(fs.readFileSync(F, 'utf8')) }; } catch (e) {}
let t = null;
const flush = () => { try { fs.mkdirSync(path.dirname(F), { recursive: true }); fs.writeFileSync(F + '.tmp', JSON.stringify(db)); fs.renameSync(F + '.tmp', F); } catch (e) { console.error('save failed', e.message); } };
const save = () => { clearTimeout(t); t = setTimeout(flush, 500); };
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });
module.exports = { db, save, flush };
