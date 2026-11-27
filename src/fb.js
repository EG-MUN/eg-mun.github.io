import {initializeApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,signInWithPopup,GoogleAuthProvider,signOut,sendPasswordResetEmail,updateProfile} from 'firebase/auth';
import {initializeFirestore,connectFirestoreEmulator,doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,onSnapshot,query,where,orderBy,limit,serverTimestamp,arrayUnion,writeBatch,deleteField} from 'firebase/firestore';
import {firebaseConfig} from './config.js';

const app=initializeApp(firebaseConfig);
export const auth=getAuth(app);
export const db=initializeFirestore(app,{ignoreUndefinedProperties:true});
if(firebaseConfig.projectId.startsWith('demo-')){
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  connectFirestoreEmulator(db,'127.0.0.1',8080);
}
export const D=p=>doc(db,p);
export const C=p=>collection(db,p);
export const newId=p=>doc(collection(db,p)).id;
export {onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,signInWithPopup,GoogleAuthProvider,signOut,sendPasswordResetEmail,updateProfile,
  getDoc,getDocs,setDoc,updateDoc,deleteDoc,onSnapshot,query,where,orderBy,limit,serverTimestamp,arrayUnion,writeBatch,deleteField};
