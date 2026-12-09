import { Injectable, computed, effect, inject, signal } from '@angular/core';
import {
  arrayRemove,
  collection,
  collectionGroup,
  doc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  createBudgetPeriodFromTemplate,
  createDefaultBudgetTemplate,
  createDefaultWallets,
} from '../data/default-seed';
import { Workspace, WorkspaceInvite, WorkspaceRole } from '../models/moma.models';
import {
  DEFAULT_PAYDAY_TARGET_DAY,
  resolveCycleForDate,
} from '../utils/budget-calculator';
import { AuthService } from './auth.service';
import { FirebaseService } from './firebase.service';

@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly fb = inject(FirebaseService);
  private readonly auth = inject(AuthService);

  readonly workspaces = signal<Workspace[]>([]);
  readonly pendingInvites = signal<WorkspaceInvite[]>([]);
  readonly workspaceInvites = signal<WorkspaceInvite[]>([]);

  readonly activeWorkspaceId = computed(() => {
    const profile = this.auth.userProfile();
    const list = this.workspaces();
    if (profile?.activeWorkspaceId && list.some((w) => w.id === profile.activeWorkspaceId)) {
      return profile.activeWorkspaceId;
    }
    return list[0]?.id ?? null;
  });

  readonly activeWorkspace = computed(() => {
    const id = this.activeWorkspaceId();
    return this.workspaces().find((w) => w.id === id) ?? null;
  });

  readonly currentUserRole = computed<WorkspaceRole>(() => {
    const ws = this.activeWorkspace();
    const uid = this.auth.firebaseUser()?.uid;
    if (!ws || !uid) return 'viewer';
    return ws.members[uid]?.role ?? 'viewer';
  });

  readonly canEdit = computed(() => {
    const role = this.currentUserRole();
    return role === 'owner' || role === 'editor';
  });

  readonly isOwner = computed(() => this.currentUserRole() === 'owner');

  readonly paydayTargetDay = computed(
    () => this.activeWorkspace()?.paydayTargetDay ?? DEFAULT_PAYDAY_TARGET_DAY
  );

  private wsUnsub: (() => void) | null = null;
  private incomingInvitesUnsub: (() => void) | null = null;
  private wsInvitesUnsub: (() => void) | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.firebaseUser();
      this.wsUnsub?.();
      this.incomingInvitesUnsub?.();
      this.wsUnsub = null;
      this.incomingInvitesUnsub = null;

      if (!user || !this.fb.isConfigured) {
        this.workspaces.set([]);
        this.pendingInvites.set([]);
        return;
      }

      const wsQuery = query(
        collection(this.fb.db, 'workspaces'),
        where('memberIds', 'array-contains', user.uid)
      );
      this.wsUnsub = onSnapshot(wsQuery, (snap) => {
        const items = snap.docs.map((d) => ({ ...(d.data() as Workspace), id: d.id }));
        items.sort((a, b) => a.createdAt - b.createdAt);
        this.workspaces.set(items);
      });

      const email = (user.email || '').toLowerCase();
      if (email) {
        const invQuery = query(
          collectionGroup(this.fb.db, 'invites'),
          where('inviteeEmail', '==', email),
          where('status', '==', 'pending')
        );
        this.incomingInvitesUnsub = onSnapshot(invQuery, (snap) => {
          this.pendingInvites.set(
            snap.docs.map((d) => ({ ...(d.data() as WorkspaceInvite), id: d.id }))
          );
        });
      }
    });

    effect(() => {
      const wsId = this.activeWorkspaceId();
      this.wsInvitesUnsub?.();
      this.wsInvitesUnsub = null;

      if (!wsId || !this.fb.isConfigured) {
        this.workspaceInvites.set([]);
        return;
      }

      this.wsInvitesUnsub = onSnapshot(
        collection(this.fb.db, `workspaces/${wsId}/invites`),
        (snap) => {
          this.workspaceInvites.set(
            snap.docs.map((d) => ({ ...(d.data() as WorkspaceInvite), id: d.id }))
          );
        }
      );
    });
  }

  async switchWorkspace(workspaceId: string): Promise<void> {
    const uid = this.auth.firebaseUser()?.uid;
    if (!uid) return;
    await updateDoc(doc(this.fb.db, 'users', uid), { activeWorkspaceId: workspaceId });
  }

  async createSharedWorkspace(name: string): Promise<string> {
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    if (!user) throw new Error('Pengguna belum login.');

    const now = Date.now();
    const wsRef = doc(collection(this.fb.db, 'workspaces'));
    const wsId = wsRef.id;
    const displayName = profile?.displayName || user.displayName || 'Owner';
    const email = (user.email || '').toLowerCase();

    const workspace: Workspace = {
      id: wsId,
      name: name.trim(),
      type: 'shared',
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

    // Commit workspace & user update first so Firestore Rules get(workspace) succeeds for subcollections
    const batch1 = writeBatch(this.fb.db);
    batch1.set(wsRef, workspace);
    batch1.update(doc(this.fb.db, 'users', user.uid), {
      activeWorkspaceId: wsId,
      workspaceIds: [...(profile?.workspaceIds ?? []), wsId],
    });
    await batch1.commit();

    const batch2 = writeBatch(this.fb.db);
    const template = createDefaultBudgetTemplate();
    batch2.set(doc(this.fb.db, `workspaces/${wsId}/budgetTemplates`, 'default'), template);

    const cycle = resolveCycleForDate(
      new Date(),
      DEFAULT_PAYDAY_TARGET_DAY
    );
    const period = createBudgetPeriodFromTemplate(
      cycle.year,
      cycle.month,
      template,
      user.uid,
      cycle.start.getTime()
    );
    batch2.set(doc(this.fb.db, `workspaces/${wsId}/budgetPeriods`, period.id), period);

    for (const wallet of createDefaultWallets()) {
      const wRef = doc(collection(this.fb.db, `workspaces/${wsId}/wallets`));
      batch2.set(wRef, { ...wallet, id: wRef.id });
    }

    await batch2.commit();
    return wsId;
  }

  async inviteMember(email: string, role: 'editor' | 'viewer'): Promise<void> {
    const ws = this.activeWorkspace();
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    if (!ws || !user) throw new Error('Workspace belum aktif.');

    const cleanEmail = email.trim().toLowerCase();
    const invite: WorkspaceInvite = {
      id: cleanEmail,
      workspaceId: ws.id,
      workspaceName: ws.name,
      inviteeEmail: cleanEmail,
      role,
      status: 'pending',
      invitedBy: user.uid,
      invitedByName: profile?.displayName || user.displayName || user.email || 'Owner',
      createdAt: Date.now(),
    };

    await setDoc(doc(this.fb.db, `workspaces/${ws.id}/invites`, cleanEmail), invite);
  }

  async acceptInvite(invite: WorkspaceInvite): Promise<void> {
    const user = this.auth.firebaseUser();
    const profile = this.auth.userProfile();
    if (!user) throw new Error('Pengguna belum login.');

    const wsRef = doc(this.fb.db, 'workspaces', invite.workspaceId);
    const invRef = doc(this.fb.db, `workspaces/${invite.workspaceId}/invites`, invite.id);
    const userRef = doc(this.fb.db, 'users', user.uid);

    await runTransaction(this.fb.db, async (tx) => {
      const [wsSnap, userSnap] = await Promise.all([tx.get(wsRef), tx.get(userRef)]);
      if (!wsSnap.exists()) throw new Error('Workspace tidak ditemukan.');
      const wsData = wsSnap.data() as Workspace;
      const existingWsIds = userSnap.exists()
        ? ((userSnap.data() as { workspaceIds?: string[] }).workspaceIds ?? [])
        : (profile?.workspaceIds ?? []);

      const updatedMemberIds = wsData.memberIds.includes(user.uid)
        ? wsData.memberIds
        : [...wsData.memberIds, user.uid];

      const updatedMembers = {
        ...wsData.members,
        [user.uid]: {
          displayName: profile?.displayName || user.displayName || user.email || 'Anggota',
          email: (user.email || '').toLowerCase(),
          role: invite.role,
          joinedAt: Date.now(),
        },
      };

      tx.update(wsRef, {
        memberIds: updatedMemberIds,
        members: updatedMembers,
      });
      tx.update(invRef, { status: 'accepted' });
      tx.set(
        userRef,
        {
          activeWorkspaceId: invite.workspaceId,
          workspaceIds: Array.from(new Set([...existingWsIds, invite.workspaceId])),
        },
        { merge: true }
      );
    });
  }

  async revokeInvite(inviteId: string): Promise<void> {
    const wsId = this.activeWorkspaceId();
    if (!wsId) return;
    await updateDoc(doc(this.fb.db, `workspaces/${wsId}/invites`, inviteId), {
      status: 'revoked',
    });
  }

  async updateMemberRole(memberUid: string, role: WorkspaceRole): Promise<void> {
    const ws = this.activeWorkspace();
    if (!ws || memberUid === ws.ownerId) return;
    const updatedMembers = {
      ...ws.members,
      [memberUid]: {
        ...ws.members[memberUid],
        role,
      },
    };
    await updateDoc(doc(this.fb.db, 'workspaces', ws.id), { members: updatedMembers });
  }

  async updatePaydaySettings(targetDay: number): Promise<void> {
    const ws = this.activeWorkspace();
    if (!ws) throw new Error('Workspace belum aktif.');
    const clamped = Math.min(31, Math.max(1, Math.round(Number(targetDay) || DEFAULT_PAYDAY_TARGET_DAY)));
    await updateDoc(doc(this.fb.db, 'workspaces', ws.id), {
      paydayTargetDay: clamped,
    });
  }

  async removeMember(memberUid: string): Promise<void> {
    const ws = this.activeWorkspace();
    if (!ws || memberUid === ws.ownerId) return;
    const { [memberUid]: _removed, ...rest } = ws.members;
    await updateDoc(doc(this.fb.db, 'workspaces', ws.id), {
      memberIds: ws.memberIds.filter((id) => id !== memberUid),
      members: rest,
    });
  }

  private async deleteCollectionDocs(path: string): Promise<void> {
    const snap = await getDocs(collection(this.fb.db, path));
    if (snap.empty) return;

    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 450) {
      const batch = writeBatch(this.fb.db);
      for (const d of docs.slice(i, i + 450)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  }

  async deleteWorkspace(wsId: string): Promise<void> {
    const user = this.auth.firebaseUser();
    if (!user) throw new Error('Pengguna belum login.');

    const target = this.workspaces().find((w) => w.id === wsId);
    if (!target) throw new Error('Workspace tidak ditemukan.');
    if (target.ownerId !== user.uid) {
      throw new Error('Hanya Owner yang dapat menghapus workspace ini.');
    }

    const remaining = this.workspaces().filter((w) => w.id !== wsId);
    if (remaining.length === 0) {
      throw new Error('Minimal harus memiliki 1 workspace aktif.');
    }

    if (this.activeWorkspaceId() === wsId) {
      await this.switchWorkspace(remaining[0].id);
    }

    const subcollections = [
      'transactions',
      'budgetPeriods',
      'budgetTemplates',
      'wallets',
      'investments',
      'invites',
    ];
    for (const sub of subcollections) {
      await this.deleteCollectionDocs(`workspaces/${wsId}/${sub}`);
    }

    const batch = writeBatch(this.fb.db);
    batch.delete(doc(this.fb.db, 'workspaces', wsId));
    batch.update(doc(this.fb.db, 'users', user.uid), {
      workspaceIds: arrayRemove(wsId),
    });
    await batch.commit();
  }
}
