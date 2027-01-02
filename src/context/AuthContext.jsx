import {createUserWithEmailAndPassword,onAuthStateChanged,signInWithEmailAndPassword,signOut,GoogleAuthProvider,signInWithPopup,sendEmailVerification,sendPasswordResetEmail,updateProfile,reload,getIdTokenResult} from 'firebase/auth';
import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {isFirebaseConfigured} from '../lib/config';
import {forgetPush} from '../pwa/devices.js';
import {app,auth} from '../lib/firebase';
import {createMissingStudentProfile,watchProfile} from '../services/users';
import {readSessionIdentity,profileErrorMessage,profileStageError,bootstrapSession} from '../lib/profileBootstrap.js';
const AuthContext=createContext(null);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[profile,setProfile]=useState(null),[loading,setLoading]=useState(Boolean(auth)),[error,setError]=useState(''),[verified,setVerified]=useState(false),[attempt,setAttempt]=useState(0);
  const registrationName=useRef(''),verifiedIdentity=useRef(null);
  const projectId=app?.options.projectId||'unconfigured';
  useEffect(()=>{
    if(!auth)return;
    let generation=0,stopProfile=()=>{},disposed=false;
    const stop=onAuthStateChanged(auth,next=>{
      if(disposed)return;
      const version=++generation;
      const current=()=>!disposed&&version===generation&&auth.currentUser?.uid===next?.uid;
      stopProfile();stopProfile=()=>{};
      verifiedIdentity.current=null;setUser(next);setVerified(false);setProfile(null);setError('');setLoading(Boolean(next));
      void forgetPush(auth, next?.uid).catch(() => {});
      if(!next)return;
      const name=registrationName.current||next.displayName;
      stopProfile=bootstrapSession({
        readIdentity:async()=>{
          const identity=await readSessionIdentity(next,getIdTokenResult,projectId);
          // Returning verified members take the fast path. An unverified
          // cached claim may have changed after the email-link flow.
          return identity.verified?identity:readSessionIdentity(next,getIdTokenResult,projectId,{forceRefresh:true});
        },
        watch:(ready,fail)=>watchProfile(next.uid,ready,err=>fail(profileStageError('profile-read',err))),
        create:identity=>createMissingStudentProfile({...identity,name}),
        isCurrent:current,
        onReady:(p,identity)=>{
          if(verifiedIdentity.current?.uid!==next.uid)verifiedIdentity.current=identity;
          setVerified(verifiedIdentity.current.verified);setProfile(p);setError(p?'':'Library profile unavailable.');setLoading(false);
          registrationName.current='';
        },
        onError:err=>{
          setError(profileErrorMessage(err,projectId));setProfile(null);setLoading(false);registrationName.current='';
        }
      });
    },err=>{if(!disposed){setError(profileErrorMessage(err,projectId));setLoading(false);}});
    return()=>{disposed=true;generation++;stopProfile();stop();};
  },[attempt,projectId]);
  const value=useMemo(()=>({user,profile,loading,error,verified,configured:isFirebaseConfigured(),isAdmin:['admin','secretary'].includes(profile?.role),isOwnerAdmin:profile?.role==='admin',isStudent:profile?.role==='student',
    async login(email,password){await signInWithEmailAndPassword(auth,email.trim(),password);},
    async google(){const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,p);},
    async register({name,email,password}){registrationName.current=name;try{const {user:next}=await createUserWithEmailAndPassword(auth,email.trim(),password);await updateProfile(next,{displayName:name.trim()});await sendEmailVerification(next);}catch(err){registrationName.current='';throw err;}},
    async reset(email){await sendPasswordResetEmail(auth,email.trim());},
    async resend(){await sendEmailVerification(auth.currentUser);},
    retryProfile(){setLoading(true);setError('');setProfile(null);setAttempt(n=>n+1);},
    async refreshVerification(){const next=auth.currentUser;await reload(next);const identity=await readSessionIdentity(next,getIdTokenResult,projectId,{forceRefresh:true});if(auth.currentUser?.uid===next.uid){verifiedIdentity.current=identity;setVerified(identity.verified);}},
    async logout(){
      await forgetPush(auth).catch(() => {});
      await signOut(auth);setProfile(null);
    }
  }),[user,profile,loading,error,verified,projectId]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const c=useContext(AuthContext);if(!c)throw Error('useAuth requires AuthProvider');return c;}
