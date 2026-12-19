import React, { useEffect, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  Globe,
  Lock,
  Plus,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import { ASSETS, GROUP_CATEGORIES } from '../lib/constants';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { Avatar } from './ui/Avatar';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import type { Group, GroupMember, Post, UserProfile } from '../types/social';

interface GroupsViewProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  onOpenProfile: (uid: string) => void;
  onToast: (msg: string) => void;
}

export function GroupsView({ currentUser, isAdmin, onOpenProfile, onToast }: GroupsViewProps) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [myMembership, setMyMembership] = useState<GroupMember | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(GROUP_CATEGORIES[0]);
  const [privacy, setPrivacy] = useState<'public' | 'private'>('public');
  const [coverUrl, setCoverUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const qPub = query(collection(db, 'groups'), where('privacy', '==', 'public'), limit(30));
    const qMine = query(collection(db, 'groups'), where('creatorId', '==', currentUser.uid), limit(20));

    let pubList: Group[] = [];
    let mineList: Group[] = [];
    const merge = () => {
      const map = new Map<string, Group>();
      [...pubList, ...mineList].forEach((g) => map.set(g.id, g));
      setGroups(Array.from(map.values()));
    };

    const unsubPub = onSnapshot(qPub, (s) => {
      pubList = s.docs.map((d) => ({ id: d.id, ...d.data() }) as Group);
      merge();
    });
    const unsubMine = onSnapshot(qMine, (s) => {
      mineList = s.docs.map((d) => ({ id: d.id, ...d.data() }) as Group);
      merge();
    });

    return () => {
      unsubPub();
      unsubMine();
    };
  }, [currentUser.uid]);

  useEffect(() => {
    if (!selectedGroup) return;
    getDoc(doc(db, 'groups', selectedGroup.id, 'members', currentUser.uid))
      .then((s) => setMyMembership(s.exists() ? (s.data() as GroupMember) : null))
      .catch(() => setMyMembership(null));

    const unsubMembers = onSnapshot(
      query(collection(db, 'groups', selectedGroup.id, 'members'), limit(60)),
      (snap) => setMembers(snap.docs.map((d) => d.data() as GroupMember)),
    );

    const unsubPosts = onSnapshot(
      query(
        collection(db, 'posts'),
        where('groupId', '==', selectedGroup.id),
        where('visibility', '==', 'public'),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post)),
      (err) => console.warn('Group posts error:', err.message),
    );

    return () => {
      unsubMembers();
      unsubPosts();
    };
  }, [selectedGroup, currentUser.uid]);

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 1000, 480, 0.72, 220000);
      setCoverUrl(dataUrl);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const ref = await addDoc(collection(db, 'groups'), {
        name: name.trim().slice(0, 80),
        description: description.trim().slice(0, 600),
        category,
        coverUrl: coverUrl || ASSETS.pageDesignStudio,
        privacy,
        creatorId: currentUser.uid,
        membersCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'groups', ref.id, 'members', currentUser.uid), {
        userId: currentUser.uid,
        userName: currentUser.displayName.slice(0, 80),
        userAvatar: currentUser.avatarUrl || '',
        role: 'admin',
        status: 'approved',
        joinedAt: serverTimestamp(),
      });
      setName('');
      setDescription('');
      setCoverUrl('');
      setCreateOpen(false);
      onToast('Group created!');
    } catch (err) {
      onToast(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (g: Group) => {
    try {
      const status = g.privacy === 'private' ? 'pending' : 'approved';
      await setDoc(doc(db, 'groups', g.id, 'members', currentUser.uid), {
        userId: currentUser.uid,
        userName: currentUser.displayName.slice(0, 80),
        userAvatar: currentUser.avatarUrl || '',
        role: 'member',
        status,
        joinedAt: serverTimestamp(),
      });
      if (status === 'approved') {
        await updateDoc(doc(db, 'groups', g.id), {
          membersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      setMyMembership({
        userId: currentUser.uid,
        userName: currentUser.displayName,
        role: 'member',
        status,
      });
      onToast(status === 'approved' ? `Joined ${g.name}.` : 'Membership request submitted.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleLeave = async (g: Group) => {
    try {
      await deleteDoc(doc(db, 'groups', g.id, 'members', currentUser.uid));
      await updateDoc(doc(db, 'groups', g.id), {
        membersCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      setMyMembership(null);
      onToast(`Left ${g.name}.`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleApproveMember = async (member: GroupMember) => {
    if (!selectedGroup) return;
    try {
      await updateDoc(doc(db, 'groups', selectedGroup.id, 'members', member.userId), {
        status: 'approved',
      });
      await updateDoc(doc(db, 'groups', selectedGroup.id), {
        membersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      onToast(`${member.userName} approved.`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleToggleModerator = async (member: GroupMember) => {
    if (!selectedGroup) return;
    const nextRole = member.role === 'moderator' ? 'member' : 'moderator';
    try {
      await updateDoc(doc(db, 'groups', selectedGroup.id, 'members', member.userId), {
        role: nextRole,
      });
      onToast(`${member.userName} is now a ${nextRole}.`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  if (selectedGroup) {
    const canManage =
      selectedGroup.creatorId === currentUser.uid ||
      myMembership?.role === 'admin' ||
      myMembership?.role === 'moderator' ||
      Boolean(isAdmin);
    const pendingMembers = members.filter((m) => m.status === 'pending');
    const approvedMembers = members.filter((m) => m.status === 'approved');

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden">
          <div className="relative h-48 bg-slate-200 dark:bg-[#18191A]">
            <img
              src={isSafeUrl(selectedGroup.coverUrl) ? selectedGroup.coverUrl! : ASSETS.pageDesignStudio}
              alt={selectedGroup.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => setSelectedGroup(null)}
              className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/60 text-white text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" /> All groups
            </button>
          </div>

          <div className="p-5 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold">{selectedGroup.name}</h2>
              <p className="text-xs text-[#65676B] mt-1 flex items-center gap-2 tabular-nums">
                {selectedGroup.privacy === 'public' ? <Globe className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span className="capitalize">{selectedGroup.privacy} group</span>
                <span>·</span>
                <span>{selectedGroup.category}</span>
                <span>·</span>
                <span>{selectedGroup.membersCount} members</span>
              </p>
              <p className="text-sm text-[#050505] dark:text-[#E4E6EB] mt-2 max-w-2xl">
                {selectedGroup.description}
              </p>
            </div>

            {myMembership ? (
              myMembership.status === 'pending' ? (
                <span className="text-xs font-semibold text-amber-600 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20">
                  Approval pending
                </span>
              ) : selectedGroup.creatorId !== currentUser.uid ? (
                <button
                  type="button"
                  onClick={() => handleLeave(selectedGroup)}
                  className="px-4 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                >
                  Leave group
                </button>
              ) : null
            ) : (
              <button
                type="button"
                onClick={() => handleJoin(selectedGroup)}
                className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold"
              >
                {selectedGroup.privacy === 'private' ? 'Request to join' : 'Join group'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-4">
            {myMembership?.status === 'approved' && (
              <PostComposer
                currentUser={currentUser}
                groupId={selectedGroup.id}
                groupName={selectedGroup.name}
                canAnnounce={canManage}
                placeholder={`Write something to ${selectedGroup.name}...`}
                onToast={onToast}
              />
            )}
            {posts.length === 0 ? (
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center text-sm text-[#65676B]">
                No discussions yet. Start the first group post.
              </div>
            ) : (
              posts.map((p) => (
                <PostCard
                  key={p.id}
                  post={p}
                  currentUser={currentUser}
                  isAdmin={canManage}
                  onOpenProfile={onOpenProfile}
                  onToast={onToast}
                />
              ))
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            {canManage && pendingMembers.length > 0 && (
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3">
                <h3 className="text-sm font-bold">Membership requests ({pendingMembers.length})</h3>
                {pendingMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar name={m.userName} src={m.userAvatar} size="xs" />
                      <span className="text-xs font-semibold truncate">{m.userName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleApproveMember(m)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1877F2] text-white text-xs font-semibold"
                    >
                      <Check className="w-3 h-3" /> Approve
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold">Members ({approvedMembers.length})</h3>
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {approvedMembers.map((m) => (
                  <div key={m.userId} className="flex items-center justify-between gap-2">
                    <button type="button" onClick={() => onOpenProfile(m.userId)} className="flex items-center gap-2.5 min-w-0 text-left">
                      <Avatar name={m.userName} src={m.userAvatar} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{m.userName}</p>
                        <p className="text-[11px] text-[#65676B] capitalize">{m.role}</p>
                      </div>
                    </button>
                    {canManage && m.role !== 'admin' && m.userId !== currentUser.uid && (
                      <button
                        type="button"
                        onClick={() => handleToggleModerator(m)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F0F2F5] dark:bg-[#3A3B3C] text-[11px] font-semibold"
                      >
                        <Shield className="w-3 h-3" />
                        {m.role === 'moderator' ? 'Demote' : 'Make mod'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Groups</h2>
          <p className="text-xs text-[#65676B]">Discover public and private communities or start your own.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create group
        </button>
      </div>

      {groups.length === 0 ? (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center">
          <Users className="w-9 h-9 text-[#65676B] mx-auto mb-2.5" />
          <p className="text-sm font-semibold">No groups yet</p>
          <p className="text-xs text-[#65676B] mt-1">Create a group for your team, hobby, or local neighborhood.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroup(g)}
              className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden text-left hover:border-[#1877F2] transition-colors flex flex-col"
            >
              <div className="h-36 w-full bg-slate-200 dark:bg-[#18191A] overflow-hidden">
                <img
                  src={isSafeUrl(g.coverUrl) ? g.coverUrl! : ASSETS.pageDesignStudio}
                  alt={g.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">{g.name}</h3>
                  <p className="text-xs text-[#65676B] mt-0.5 tabular-nums">
                    {g.privacy === 'public' ? 'Public' : 'Private'} · {g.category} · {g.membersCount} members
                  </p>
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] mt-2 line-clamp-2">{g.description}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold">Create group</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close"><X className="w-5 h-5 text-[#65676B]" /></button>
            </div>
            <form onSubmit={handleCreateGroup} className="p-5 space-y-3.5">
              <input type="text" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
              <textarea rows={3} required maxLength={600} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this group about?" className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm resize-none" />
              <div className="grid grid-cols-2 gap-3">
                <select value={category} onChange={(e) => setCategory(e.target.value)} className="px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs font-semibold">
                  {GROUP_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={privacy} onChange={(e) => setPrivacy(e.target.value as 'public' | 'private')} className="px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs font-semibold">
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                </select>
              </div>
              <label className="block text-center py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-[#3A3B3C] text-xs font-semibold text-[#1877F2] cursor-pointer">
                Upload cover image
                <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-semibold text-[#65676B]">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold disabled:opacity-60">
                  {submitting ? 'Creating...' : 'Create group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
