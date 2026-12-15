import {loadEnv} from 'vite';
import {validateDeployEnv} from './deploy-env.mjs';
const env={...loadEnv('production',process.cwd(),''),...process.env};
const errors=validateDeployEnv(env);
if(errors.length){for(const e of errors)console.error(e);process.exit(1);}
console.log('Deployment configuration validated without printing credentials.');
