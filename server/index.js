import { openDatabase, seed } from './infrastructure/database.js';
import { createApi } from './api/http.js';
const db = openDatabase();
seed(db);
const server = createApi(db);
server.listen(Number(process.env.PORT || 3001), '127.0.0.1', () => console.log('API local disponível em http://127.0.0.1:' + server.address().port));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));
