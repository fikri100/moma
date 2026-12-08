import { Injectable } from '@angular/core';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, getAuth } from 'firebase/auth';
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class FirebaseService {
  readonly app: FirebaseApp;
  readonly auth: Auth;
  readonly db: Firestore;
  readonly isConfigured: boolean;

  constructor() {
    const cfg = environment.firebase;
    this.isConfigured =
      Boolean(cfg.apiKey) &&
      !cfg.apiKey.startsWith('YOUR_') &&
      Boolean(cfg.projectId) &&
      !cfg.projectId.startsWith('YOUR_');

    this.app = getApps().length > 0 ? getApps()[0] : initializeApp(cfg);
    this.auth = getAuth(this.app);

    try {
      this.db = initializeFirestore(this.app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      this.db = getFirestore(this.app);
    }
  }
}
