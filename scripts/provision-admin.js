import {acquireWriter} from '../src/storage/writer-lock.js';
import {createApp} from '../server.js';
const password=process.env.ADMIN_INITIAL_PASSWORD;
if(!password)throw new Error('ADMIN_INITIAL_PASSWORD required');
const app=await createApp();
const release=await acquireWriter(app.locals.services.storage.root);
try{await app.locals.services.adminAuth.provision(password);}finally{await release();}
console.log('Administrador inicial criado. Remova ADMIN_INITIAL_PASSWORD do ambiente.');
