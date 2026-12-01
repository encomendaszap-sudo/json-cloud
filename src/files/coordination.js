const queues=new Map();
export async function serialize(app,fn){const previous=queues.get(app)??Promise.resolve();const job=previous.catch(()=>{}).then(fn);queues.set(app,job);try{return await job;}finally{if(queues.get(app)===job)queues.delete(app);}}
