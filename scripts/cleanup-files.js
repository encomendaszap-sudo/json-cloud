import {cleanupProject} from '../src/files/cleanup.js';
const [app,flag]=process.argv.slice(2);
console.log(JSON.stringify(await cleanupProject(process.env.DATA_DIR,app,{apply:flag==='--apply'}),null,2));
