import {createLargeBackup,verifyLargeBackup,restoreLargeBackup} from '../src/backup/large.js';
const [action,file,dest]=process.argv.slice(2);
if(action==='create')console.log(await createLargeBackup(process.env.DATA_DIR,file,dest??null));else if(action==='verify')console.log({files:(await verifyLargeBackup(file)).length});else if(action==='restore')console.log(await restoreLargeBackup(file,dest));else throw Error('INVALID_ACTION');
