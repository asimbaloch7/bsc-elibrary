// Cloudflare Pages Function. Secrets stay in runtime bindings, never VITE_*.
import {deleteAccount,ApiError} from '../../lib/accountDeletion.js';
import {createDeletionTiming} from '../../lib/deletionTiming.js';
export async function onRequestPost({request,env}){
 const timing=createDeletionTiming();
 const headers=()=>({'Cache-Control':'no-store','Server-Timing':timing.header()});
 try{
  if(request.headers.get('Origin')!==new URL(request.url).origin)throw new ApiError(403,'Invalid request origin.');
  const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
  if(!token)throw new ApiError(401,'Sign in as an administrator.');
  const raw=await request.text();
  if(raw.length>1024)throw new ApiError(400,'Invalid request.');
  let body;try{body=JSON.parse(raw);}catch{throw new ApiError(400,'Invalid request.');}
  await deleteAccount({env,token,uid:body?.uid,measure:timing.measure});
  return Response.json({deleted:true},{headers:headers()});
 }catch(e){
  return Response.json({error:e instanceof ApiError?e.message:'Deletion could not be completed. Retry or contact the administrator.'},{status:e instanceof ApiError?e.status:500,headers:headers()});
 }
}
