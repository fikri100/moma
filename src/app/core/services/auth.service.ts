import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import {
  GoogleAuthProvider,
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  writeBatch,
} from 'firebase/firestore';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
  createDefaultWallets,
} from '../data/default-seed';
import { UserProfile, Workspace } from '../models/moma.models';
import {
  DEFAULT_PAYDAY_TARGET_DAY,
  resolveCycleForDate,
} from '../utils/budget-calculator';
import { formatAppError } from '../utils/error-formatter';
import { FirebaseService } from './firebase.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly fb = inject(FirebaseService);
  private readonly router = inject(Router);

  readonly firebaseUser = signal<User | null>(null);
  readonly userProfile = signal<UserProfile | null>(null);
  readonly authReady = signal<boolean>(false);
  readonly initError = signal<string | null>(null);
  readonly isAuthenticated = computed(() => Boolean(this.firebaseUser()));

  private profileUnsub: (() => void) | null = null;
  private ensureWorkspaceInFlight: Map<string, Promise<void>> = new Map();

  constructor() {
    if (!this.fb.isConfigured) {
      this.authReady.set(true);
      return;
    }

    onAuthStateChanged(this.fb.auth, async (user) => {
      this.firebaseUser.set(user);
      this.profileUnsub?.();
      this.profileUnsub = null;
      this.initError.set(null);

      if (!user) {
        this.userProfile.set(null);
        this.authReady.set(true);
        return;
      }

      try {
        await this.ensureUserAndDefaultWorkspace(user);
        this.profileUnsub = onSnapshot(
          doc(this.fb.db, 'users', user.uid),
          (snap) => {
            if (snap.exists()) {
              this.userProfile.set(snap.data() as UserProfile);
            }
            this.authReady.set(true);
          },
          (err) => {
            console.error('Profile snapshot error', err);
            this.initError.set(formatAppError(err, 'Gagal memuat profil akun.'));
            this.authReady.set(true);
          }
        );
      } catch (err) {
        console.error('Failed to initialize user profile', err);
        this.initError.set(formatAppError(err, 'Gagal inisialisasi akun.'));
        this.authReady.set(true);
      }
    });
  }

  async retryEnsureWorkspace(): Promise<void> {
    const user = this.firebaseUser();
    if (!user) return;
    this.initError.set(null);
    await this.ensureUserAndDefaultWorkspace(user);
  }

  async loginWithGoogle(): Promise<void> {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(this.fb.auth, provider);
  }

  async loginWithEmail(email: string, password: string): Promise<void> {
    await signInWithEmailAndPassword(this.fb.auth, email.trim(), password);
  }

  async sendPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(this.fb.auth, email.trim());
  }

  async registerWithEmail(email: string, password: string, displayName: string): Promise<void> {
    const cred = await createUserWithEmailAndPassword(this.fb.auth, email.trim(), password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    await this.ensureUserAndDefaultWorkspace(cred.user, displayName.trim());
  }

  async logout(): Promise<void> {
    await signOut(this.fb.auth);
    await this.router.navigate(['/login']);
  }

  private ensureUserAndDefaultWorkspace(user: User, overrideName?: string): Promise<void> {
    const existing = this.ensureWorkspaceInFlight.get(user.uid);
    if (existing) return existing;

    const promise = this.runEnsureUserAndDefaultWorkspace(user, overrideName).finally(() => {
      this.ensureWorkspaceInFlight.delete(user.uid);
    });
    this.ensureWorkspaceInFlight.set(user.uid, promise);
    return promise;
  }

  private async runEnsureUserAndDefaultWorkspace(user: User, overrideName?: string): Promise<void> {
    const userRef = doc(this.fb.db, 'users', user.uid);
    const userSnap = await getDoc(userRef);

    if (userSnap.exists()) {
      const existing = userSnap.data() as UserProfile;
      if (existing.workspaceIds && existing.workspaceIds.length > 0) {
        const wsId = existing.activeWorkspaceId || existing.workspaceIds[0];
        await this.ensureWorkspaceHasDefaults(wsId, user.uid);
        return;
      }
    }

    const now = Date.now();
    const displayName =
      overrideName || user.displayName || user.email?.split('@')[0] || 'Pengguna';
    const email = (user.email || '').toLowerCase();

    const wsRef = doc(collection(this.fb.db, 'workspaces'));
    const wsId = wsRef.id;

    const workspace: Workspace = {
      id: wsId,
      name: 'Keuangan Pribadi',
      type: 'personal',
      ownerId: user.uid,
      memberIds: [user.uid],
      members: {
        [user.uid]: {
          displayName,
          email,
          role: 'owner',
          joinedAt: now,
        },
      },
      currency: 'IDR',
      paydayTargetDay: DEFAULT_PAYDAY_TARGET_DAY,
      createdAt: now,
    };

    const profile: UserProfile = {
      uid: user.uid,
      email,
      displayName,
      ...(user.photoURL ? { photoURL: user.photoURL } : {}),
      activeWorkspaceId: wsId,
      workspaceIds: [wsId],
      createdAt: now,
    };

    // Commit workspace & user profile first so Firestore Rules get(workspace) succeeds for subcollections
    const batch1 = writeBatch(this.fb.db);
    batch1.set(wsRef, workspace);
    batch1.set(userRef, profile, { merge: true });
    await batch1.commit();

    await this.seedWorkspaceSubcollections(wsId, user.uid);
  }

  private async ensureWorkspaceHasDefaults(wsId: string, uid: string): Promise<void> {
    const wSnap = await getDocs(
      query(collection(this.fb.db, `workspaces/${wsId}/wallets`), limit(1))
    );
    if (!wSnap.empty) return;

    await this.seedWorkspaceSubcollections(wsId, uid);
  }

  private async seedWorkspaceSubcollections(wsId: string, uid: string): Promise<void> {
    const batch = writeBatch(this.fb.db);
    const template = createDefaultBudgetTemplate();
    batch.set(doc(this.fb.db, `workspaces/${wsId}/budgetTemplates`, 'default'), template);

    const cycle = resolveCycleForDate(
      new Date(),
      DEFAULT_PAYDAY_TARGET_DAY
    );
    const period = createBudgetPeriodFromTemplate(
      cycle.year,
      cycle.month,
      template,
      uid,
      cycle.start.getTime()
    );
    batch.set(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, period.id), period);

    for (const wallet of createDefaultWallets()) {
      const wRef = doc(collection(this.fb.db, `workspaces/${wsId}/wallets`));
      batch.set(wRef, { ...wallet, id: wRef.id });
    }

    await batch.commit();
  }
}
