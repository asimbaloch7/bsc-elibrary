import {execFileSync,spawnSync} from 'node:child_process';
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim();
const current=spawnSync('git',['config','--get','core.hooksPath'],{cwd:root,encoding:'utf8'});
if(current.error)throw current.error;
if(current.status!==0&&current.status!==1)throw Error('Cannot read Git hooks configuration.');
const previous=current.stdout.trim();
if(previous&&previous!=='.githooks'){
 console.error('Existing hooksPath: '+previous+'. Integrate the library pre-push hook manually rather than replacing existing hooks.');
 process.exit(1);
}
if(!previous){
 const active=execFileSync('git',['rev-parse','--git-path','hooks/pre-push'],{cwd:root,encoding:'utf8'}).trim();
 const {existsSync}=await import('node:fs');
 const {resolve}=await import('node:path');
 if(existsSync(resolve(root,active))){console.error('An existing pre-push hook was found. Integrate it manually before changing hooksPath.');process.exit(1);}
}
execFileSync('git',['config','--local','core.hooksPath','.githooks'],{cwd:root,stdio:'inherit'});
console.log('Library pre-push checks installed for this clone.');
