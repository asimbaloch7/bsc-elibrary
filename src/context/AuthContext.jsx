import {createUserWithEmailAndPassword,onAuthStateChanged,signInWithEmailAndPassword,signOut,GoogleAuthProvider,signInWithPopup,sendEmailVerification,sendPasswordResetEmail,updateProfile,reload,getIdTokenResult} from 'firebase/auth';
import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {isFirebaseConfigured} from '../lib/config';
import {app,auth} from '../lib/firebase';
import {createStudentProfile,watchProfile} from '../services/users';
import {readSessionIdentity,profileErrorMessage,profileStageError} from '../lib/profileBootstrap.js';
const AuthContext=createContext(null);
export function AuthProvider({children}){
  const [user,setUser]=useState(null),[profile,setProfile]=useState(null),[loading,setLoading]=useState(Boolean(auth)),[error,setError]=useState(''),[verified,setVerified]=useState(false),[attempt,setAttempt]=useState(0);
  const registrationName=useRef('');
  const projectId=app?.options.projectId||'unconfigured';
  useEffect(()=>{
    if(!auth)return;
    let generation=0,stopProfile=()=>{},disposed=false;
    const stop=onAuthStateChanged(auth,async next=>{
      if(disposed)return;
      const version=++generation;
      const current=()=>!disposed&&version===generation&&auth.currentUser?.uid===next?.uid;
      stopProfile();stopProfile=()=>{};
      setUser(next);setVerified(false);setProfile(null);setError('');setLoading(Boolean(next));
      if(!next)return;
      try{
        const identity=await readSessionIdentity(next,getIdTokenResult,projectId);
        if(!current())return;
        setVerified(identity.verified);
        await createStudentProfile({...identity,name:registrationName.current||next.displayName});
        if(!current())return;
        stopProfile=watchProfile(next.uid,p=>{
          if(!current())return;
          setProfile(p);setError(p?'':'Library profile unavailable.');setLoading(false);
        },err=>{
          if(!current())return;
          setError(profileErrorMessage(profileStageError('profile-read',err),projectId));
          setProfile(null);setLoading(false);
        });
      }catch(err){
        if(current()){setError(profileErrorMessage(err,projectId));setProfile(null);setLoading(false);}
      }finally{if(current())registrationName.current='';}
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
    async refreshVerification(){const next=auth.currentUser;await reload(next);const identity=await readSessionIdentity(next,getIdTokenResult,projectId);if(auth.currentUser?.uid===next.uid)setVerified(identity.verified);},
    async logout(){await signOut(auth);setProfile(null);}
  }),[user,profile,loading,error,verified,projectId]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const c=useContext(AuthContext);if(!c)throw Error('useAuth requires AuthProvider');return c;}
