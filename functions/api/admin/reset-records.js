import {ApiError} from '../../lib/accountDeletion.js';
import {resetRecords} from '../../lib/recordReset.js';

export async function onRequestPost({request,env}){
 const headers={'Cache-Control':'no-store'};
 try{
  if(request.headers.get('Origin')!==new URL(request.url).origin)throw new ApiError(403,'Invalid request origin.');
  const token=request.headers.get('Authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
  if(!token)throw new ApiError(401,'Sign in as an administrator.');
  const raw=await request.text();
  if(raw.length>1024)throw new ApiError(400,'Invalid request.');
  let body;try{body=JSON.parse(raw);}catch{throw new ApiError(400,'Invalid request.');}
  return Response.json(await resetRecords({env,token,body}),{headers});
 }catch(error){
  return Response.json({error:error instanceof ApiError?error.message:'Reset was not confirmed. Refresh your records before retrying.'},{status:error instanceof ApiError?error.status:500,headers});
 }
}
