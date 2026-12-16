export function validateDeployEnv(env){
 const errors=[];
 for(const key of ['VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_APP_ID','VITE_FIREBASE_MESSAGING_SENDER_ID']){
  if(!String(env[key]||'').trim()||/^(your[_ -]|replace[_ -]|placeholder)/i.test(env[key]))errors.push('Missing or placeholder build variable: '+key);
 }
 const branch=env.WORKERS_CI==='1'?env.WORKERS_CI_BRANCH:env.CF_PAGES_BRANCH;
 if(branch==='main'&&env.VITE_FIREBASE_PROJECT_ID!=='bsc-library-d2786')errors.push('Production branch must use bsc-library-d2786. Review the release configuration before changing this guard.');
 if((env.CF_PAGES==='1'||env.WORKERS_CI==='1')&&branch&&branch!=='main'&&env.VITE_FIREBASE_PROJECT_ID==='bsc-library-d2786')errors.push('Preview deployments must not connect to production Firestore. Configure a separate staging project or disable preview builds.');
 for(const key of Object.keys(env))if(key.startsWith('VITE_')&&/(PRIVATE_KEY|SERVICE_ACCOUNT|CLIENT_SECRET|ADMIN_TOKEN|ACCESS_TOKEN)/i.test(key))errors.push('Privileged configuration must never be exposed through '+key);
 return errors;
}
