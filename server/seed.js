import { openDatabase, seed } from './infrastructure/database.js';
const db = openDatabase();
seed(db);
db.close();
console.log('Migrações e dados iniciais aplicados.');
