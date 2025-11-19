// Paste your Firebase config here
import { initializeApp } from 'firebase/app'
import { getAuth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { getStorage } from 'firebase/storage'

const firebaseConfig = {
  apiKey: "AIzaSyB3K46VckPEKKdBTeO5ckNdOIKPpxvhQTI",
  authDomain: "olx-clone-a7038.firebaseapp.com",
  projectId: "olx-clone-a7038",
  storageBucket: "olx-clone-a7038.appspot.com",
  messagingSenderId: "82005668024",
  appId: "1:82005668024:web:f4a1096b120817d1d9844d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app)
export const db = getFirestore(app)
export const storage = getStorage(app)
