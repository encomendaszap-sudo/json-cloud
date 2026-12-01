import {createApp} from '../server.js';
const password=process.env.ADMIN_INITIAL_PASSWORD;
if(!password)throw new Error('ADMIN_INITIAL_PASSWORD required');
const app=await createApp();
await app.locals.services.adminAuth.provision(password);
console.log('Administrador inicial criado. Remova ADMIN_INITIAL_PASSWORD do ambiente.');
