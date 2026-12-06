// Access checks here are UX guards; Firestore rules remain the security boundary.
export function accessState(user,profile,mode='live'){
  if(!user||!profile||profile.id!==user.uid)return 'signed-out';
  if(mode!=='demo'&&user.emailVerified!==true)return 'verify';
  if(profile.status!=='active'||!['student','secretary','admin'].includes(profile.role))return 'inactive';
  return 'allowed';
}
export function isLocalDemo(enabled,hostname){
  return enabled===true&&['localhost','127.0.0.1','[::1]'].includes(hostname);
}
export async function ensureProfile(db,user,name=''){
  if(!user?.uid||!user.email)throw Error('A valid email account is required.');
  // Create only if absent. A repeat Google/password sign-in must never reset an administrator's role.
  let profile=await db.get('users',user.uid);
  if(!profile){
    await db.transaction(async tx=>{
      if(await tx.get('users',user.uid))return;
      const display=String(name||user.displayName||'').trim()||'New student';
      tx.set('users',user.uid,{name:display.slice(0,100),email:user.email,role:'student',status:'active',createdAt:new Date().toISOString(),university:'',department:'',phone:''});
    });
    profile=await db.get('users',user.uid);
  }
  if(!profile||profile.id!==user.uid)throw Error('Your library profile could not be loaded. Please retry.');
  return profile;
}
export function authErrorMessage(err){
  const messages={
    'auth/popup-closed-by-user':'Google sign-in was cancelled. Select Continue with Google to try again.',
    'auth/popup-blocked':'Your browser blocked Google sign-in. Allow pop-ups for this site or use email and password.',
    'auth/unauthorized-domain':'This website is not authorized in Firebase Authentication. Contact the administrator.',
    'auth/operation-not-allowed':'This sign-in method has not been enabled. Contact the administrator.',
    'auth/account-exists-with-different-credential':'Sign in using the method already associated with this email address.',
    'auth/invalid-credential':'The email or password is incorrect.',
    'auth/email-already-in-use':'An account already uses this email. Sign in or reset your password.',
    'auth/weak-password':'Choose a stronger password.',
    'auth/network-request-failed':'Network connection failed. Check your internet connection and try again.',
    'auth/too-many-requests':'Too many attempts. Try again later.',
    'permission-denied':'The database denied access. Verify your email and contact the library administrator if this continues.'
  };
  return messages[err?.code]||err?.message||String(err);
}
