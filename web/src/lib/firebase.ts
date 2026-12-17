import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const PRODUCTION_HOST = 'getcampusmate.app';

const firebaseConfig = {
  apiKey: 'AIzaSyACPwvYOrzMDgNYUK4hXxSenVmnaaVPXqs',
  authDomain:
    typeof window !== 'undefined' && window.location.hostname === PRODUCTION_HOST
      ? PRODUCTION_HOST
      : 'campusmate-7f1ab.firebaseapp.com',
  projectId: 'campusmate-7f1ab',
  messagingSenderId: '865275661439',
  appId: '1:865275661439:web:a8b550238c9115a1c9c34a',
  measurementId: 'G-L9V90P7FW1',
};

export const auth = getAuth(initializeApp(firebaseConfig));
