import {createUserWithEmailAndPassword,onAuthStateChanged,signInWithEmailAndPassword,signOut,GoogleAuthProvider,signInWithPopup,sendEmailVerification,sendPasswordResetEmail,updateProfile,reload,getIdToken} from 'firebase/auth';
import {createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {isFirebaseConfigured} from '../lib/config';
import {auth} from '../lib/firebase';
import {createStudentProfile,watchProfile} from '../services/users';
const AuthContext=createContext(null);
export function AuthProvider({children}){
 const [user,setUser]=useState(null),[profile,setProfile]=useState(null),[loading,setLoading]=useState(Boolean(auth)),[error,setError]=useState(''),[verified,setVerified]=useState(false);
 const registrationName=useRef('');
 useEffect(()=>{if(!auth)return;let generation=0,stopProfile=()=>{};const stop=onAuthStateChanged(auth,async next=>{const version=++generation;stopProfile();stopProfile=()=>{};setUser(next);setVerified(Boolean(next?.emailVerified));setProfile(null);setError('');setLoading(Boolean(next));if(!next)return;
 try{await createStudentProfile({uid:next.uid,name:registrationName.current||next.displayName,email:next.email});if(version!==generation)return;stopProfile=watchProfile(next.uid,p=>{if(version!==generation)return;setProfile(p);setError(p?'':'Library profile unavailable.');setLoading(false);},err=>{if(version!==generation)return;setError(err.message);setProfile(null);setLoading(false);});}catch(err){if(version===generation){setError(err.message||'Could not load profile.');setLoading(false);}}finally{if(version===generation)registrationName.current='';}},err=>{setError(err.message);setLoading(false);});return()=>{generation++;stopProfile();stop();};},[]);
 const value=useMemo(()=>({user,profile,loading,error,verified,configured:isFirebaseConfigured(),isAdmin:['admin','secretary'].includes(profile?.role),isOwnerAdmin:profile?.role==='admin',isStudent:profile?.role==='student',
 async login(email,password){await signInWithEmailAndPassword(auth,email.trim(),password);},
 async google(){const p=new GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await signInWithPopup(auth,p);},
 async register({name,email,password}){registrationName.current=name;try{const {user:next}=await createUserWithEmailAndPassword(auth,email.trim(),password);await updateProfile(next,{displayName:name.trim()});await sendEmailVerification(next);}catch(err){registrationName.current='';throw err;}},
 async reset(email){await sendPasswordResetEmail(auth,email.trim());},
 async resend(){await sendEmailVerification(auth.currentUser);},
 async refreshVerification(){await reload(auth.currentUser);await getIdToken(auth.currentUser,true);setVerified(auth.currentUser.emailVerified);},
 async logout(){await signOut(auth);setProfile(null);}
 }),[user,profile,loading,error,verified]);
 return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const c=useContext(AuthContext);if(!c)throw Error('useAuth requires AuthProvider');return c;}
