export const envKeys={apiKey:'VITE_FIREBASE_API_KEY',authDomain:'VITE_FIREBASE_AUTH_DOMAIN',projectId:'VITE_FIREBASE_PROJECT_ID',appId:'VITE_FIREBASE_APP_ID',messagingSenderId:'VITE_FIREBASE_MESSAGING_SENDER_ID',storageBucket:'VITE_FIREBASE_STORAGE_BUCKET'};
export function readFirebaseConfig(env){
  const config=Object.fromEntries(Object.entries(envKeys).map(([k,v])=>[k,String(env[v]||'').trim()]).filter(([,v])=>v));
  const missing=['apiKey','authDomain','projectId','appId'].filter(k=>!config[k]);
  if(missing.length)throw Error('Missing Firebase settings: '+missing.map(k=>envKeys[k]).join(', ')+'. Copy .env.example to .env.local for local use, or configure Cloudflare Pages build variables.');
  if(!/^[a-zA-Z0-9.-]+$/.test(config.authDomain)||!config.authDomain.includes('.'))throw Error('VITE_FIREBASE_AUTH_DOMAIN must be a hostname, without https:// or a path.');
  return config;
}
export function generatedConfig(config,demoEnabled=false){
  return '// Generated at build time. Contains only public Firebase web settings.\nexport const firebaseConfig = '+JSON.stringify(config)+';\nexport const libraryName = "BSC E-Library";\nexport const demoEnabled = '+JSON.stringify(demoEnabled)+';\n';
}
