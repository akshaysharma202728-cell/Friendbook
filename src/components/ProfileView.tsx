import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  Ban,
  Briefcase,
  Camera,
  Flag,
  GraduationCap,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  Pencil,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import { ASSETS } from '../lib/constants';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { getOrCreateDirectConversation, removeFriend, sendFriendRequest } from '../lib/socialApi';
import { Avatar } from './ui/Avatar';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import { ReportModal } from './ui/ReportModal';
import type { FriendEdge, Post, UserProfile } from '../types/social';

interface ProfileViewProps {
  profileUid: string;
  currentUser: UserProfile;
  isAdmin?: boolean;
  onOpenProfile: (uid: string) => void;
  onOpenChat: (convoId: string) => void;
  onToast: (msg: string) => void;
}

export function ProfileView({
  profileUid,
  currentUser,
  isAdmin,
  onOpenProfile,
  onOpenChat,
  onToast,
}: ProfileViewProps) {
  const [targetUser, setTargetUser] = useState<UserProfile | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [friends, setFriends] = useState<FriendEdge[]>([]);
  const [tab, setTab] = useState<'timeline' | 'about' | 'friends' | 'media'>('timeline');
  const [isFriend, setIsFriend] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // Edit state
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [education, setEducation] = useState('');
  const [work, setWork] = useState('');
  const [relationshipStatus, setRelationshipStatus] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);

  const isSelf = profileUid === currentUser.uid;

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'users', profileUid), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as UserProfile;
        setTargetUser(data);
        setDisplayName(data.displayName || '');
        setBio(data.bio || '');
        setLocation(data.location || '');
        setEducation(data.education || '');
        setWork(data.work || '');
        setRelationshipStatus(data.relationshipStatus || '');
        setIsPrivate(Boolean(data.isPrivate));
      }
    });
    return unsub;
  }, [profileUid]);

  useEffect(() => {
    const q = isSelf || isAdmin
      ? query(collection(db, 'posts'), where('authorId', '==', profileUid), orderBy('createdAt', 'desc'), limit(30))
      : query(
          collection(db, 'posts'),
          where('authorId', '==', profileUid),
          where('visibility', '==', 'public'),
          orderBy('createdAt', 'desc'),
          limit(30),
        );
    const unsub = onSnapshot(
      q,
      (snap) => setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post)),
      (err) => console.warn('Profile posts error:', err.message),
    );
    return unsub;
  }, [profileUid, isSelf, isAdmin]);

  useEffect(() => {
    if (isSelf || isAdmin) {
      const q = query(collection(db, 'users', profileUid, 'friends'), limit(50));
      const unsub = onSnapshot(q, (snap) => {
        setFriends(snap.docs.map((d) => d.data() as FriendEdge));
      });
      return unsub;
    }
    return undefined;
  }, [profileUid, isSelf, isAdmin]);

  useEffect(() => {
    if (isSelf) return;
    getDoc(doc(db, 'users', currentUser.uid, 'friends', profileUid))
      .then((s) => setIsFriend(s.exists()))
      .catch(() => {});
    getDoc(doc(db, 'users', currentUser.uid, 'blocked', profileUid))
      .then((s) => setIsBlocked(s.exists()))
      .catch(() => {});
  }, [profileUid, currentUser.uid, isSelf]);

  const handlePhotoUpload = async (field: 'avatarUrl' | 'coverUrl', file: File) => {
    try {
      const dataUrl = await compressImageFile(
        file,
        field === 'avatarUrl' ? 400 : 1200,
        field === 'avatarUrl' ? 400 : 500,
        0.74,
        field === 'avatarUrl' ? 160000 : 220000,
      );
      await updateDoc(doc(db, 'users', currentUser.uid), {
        [field]: dataUrl,
        updatedAt: serverTimestamp(),
      });
      onToast(field === 'avatarUrl' ? 'Profile photo updated.' : 'Cover photo updated.');
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', currentUser.uid), {
        displayName: displayName.trim().slice(0, 80) || currentUser.displayName,
        bio: bio.trim().slice(0, 300),
        location: location.trim().slice(0, 100),
        education: education.trim().slice(0, 120),
        work: work.trim().slice(0, 120),
        relationshipStatus: relationshipStatus.trim().slice(0, 40),
        isPrivate,
        updatedAt: serverTimestamp(),
      });
      setEditOpen(false);
      onToast('Profile saved.');
    } catch (err) {
      onToast(formatReadableError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBlock = async () => {
    if (!targetUser) return;
    try {
      const ref = doc(db, 'users', currentUser.uid, 'blocked', targetUser.uid);
      if (isBlocked) {
        await deleteDoc(ref);
        setIsBlocked(false);
        onToast(`Unblocked ${targetUser.displayName}.`);
      } else {
        await setDoc(ref, {
          blockedUid: targetUser.uid,
          displayName: targetUser.displayName,
          createdAt: serverTimestamp(),
        });
        setIsBlocked(true);
        onToast(`Blocked ${targetUser.displayName}.`);
      }
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const handleMessageUser = async () => {
    if (!targetUser) return;
    try {
      const convoId = await getOrCreateDirectConversation(currentUser, targetUser);
      onOpenChat(convoId);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  if (!targetUser) {
    return (
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center text-sm text-[#65676B]">
        Loading profile...
      </div>
    );
  }

  const mediaPosts = posts.filter((p) => p.mediaType !== 'none' && isSafeUrl(p.mediaUrl));

  return (
    <div className="space-y-4">
      {/* Cover & Header card */}
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden">
        <div className="relative h-52 sm:h-64 bg-gradient-to-br from-[#1877F2]/25 to-[#0B4A9E]/35">
          <img
            src={isSafeUrl(targetUser.coverUrl) ? targetUser.coverUrl! : ASSETS.coverHeroSunset}
            alt={`${targetUser.displayName} cover`}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          {isSelf && (
            <label className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-black/60 hover:bg-black/75 text-white text-xs font-semibold cursor-pointer">
              <Camera className="w-4 h-4" />
              Edit cover
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handlePhotoUpload('coverUrl', f);
                }}
              />
            </label>
          )}
        </div>

        <div className="px-5 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="relative w-fit">
                <div className="ring-4 ring-white dark:ring-[#242526] rounded-full">
                  <Avatar
                    name={targetUser.displayName}
                    src={targetUser.avatarUrl}
                    size="xl"
                    online={targetUser.isOnline}
                  />
                </div>
                {isSelf && (
                  <label
                    aria-label="Upload profile photo"
                    className="absolute bottom-1 right-1 p-2 rounded-full bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#050505] dark:text-white cursor-pointer border-2 border-white dark:border-[#242526] hover:bg-slate-300"
                  >
                    <Camera className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handlePhotoUpload('avatarUrl', f);
                      }}
                    />
                  </label>
                )}
              </div>

              <div className="pb-1">
                <h1 className="font-display text-2xl font-bold text-[#050505] dark:text-[#E4E6EB] flex items-center gap-2">
                  {targetUser.displayName}
                  {targetUser.isPrivate && <Lock className="w-4 h-4 text-[#65676B]" />}
                </h1>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] mt-0.5 tabular-nums">
                  @{targetUser.username} · {targetUser.friendsCount || 0} friends · {targetUser.followersCount || 0} followers · {targetUser.followingCount || 0} following
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pb-1">
              {isSelf ? (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] hover:bg-slate-300 dark:hover:bg-[#4E4F50] text-[#050505] dark:text-[#E4E6EB] text-xs font-semibold whitespace-nowrap"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit profile
                </button>
              ) : (
                <>
                  {isFriend ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await removeFriend(currentUser.uid, targetUser.uid);
                        setIsFriend(false);
                        onToast(`Removed ${targetUser.displayName} from friends.`);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#1877F2]" />
                      Friends
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await sendFriendRequest(currentUser, targetUser);
                          onToast(`Friend request sent to ${targetUser.displayName}.`);
                        } catch (err) {
                          onToast(formatReadableError(err));
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold whitespace-nowrap"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add friend
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleMessageUser}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold whitespace-nowrap"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Message
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleBlock}
                    aria-label={isBlocked ? 'Unblock user' : 'Block user'}
                    title={isBlocked ? 'Unblock user' : 'Block user'}
                    className="p-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#65676B] hover:text-[#E11D48]"
                  >
                    <Ban className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportOpen(true)}
                    aria-label="Report user"
                    title="Report user"
                    className="p-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#65676B] hover:text-[#E11D48]"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>
          </div>

          {targetUser.bio && (
            <p className="mt-4 text-sm text-[#050505] dark:text-[#E4E6EB] max-w-2xl">
              {targetUser.bio}
            </p>
          )}

          {/* Profile tabs */}
          <div className="mt-4 pt-2 border-t border-slate-100 dark:border-[#3A3B3C] flex gap-1 overflow-x-auto">
            {([
              { id: 'timeline', label: 'Timeline' },
              { id: 'about', label: 'About' },
              { id: 'friends', label: 'Friends' },
              { id: 'media', label: `Photos & Videos (${mediaPosts.length})` },
            ] as const).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'border-[#1877F2] text-[#1877F2]'
                    : 'border-transparent text-[#65676B] dark:text-[#B0B3B8] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] rounded-t-lg'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Tab content */}
      {tab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">Intro</h3>
              {targetUser.work && (
                <div className="flex items-center gap-2.5 text-xs text-[#050505] dark:text-[#E4E6EB]">
                  <Briefcase className="w-4 h-4 text-[#65676B] shrink-0" />
                  <span>Works at <span className="font-semibold">{targetUser.work}</span></span>
                </div>
              )}
              {targetUser.education && (
                <div className="flex items-center gap-2.5 text-xs text-[#050505] dark:text-[#E4E6EB]">
                  <GraduationCap className="w-4 h-4 text-[#65676B] shrink-0" />
                  <span>Studied at <span className="font-semibold">{targetUser.education}</span></span>
                </div>
              )}
              {targetUser.location && (
                <div className="flex items-center gap-2.5 text-xs text-[#050505] dark:text-[#E4E6EB]">
                  <MapPin className="w-4 h-4 text-[#65676B] shrink-0" />
                  <span>Lives in <span className="font-semibold">{targetUser.location}</span></span>
                </div>
              )}
              {targetUser.relationshipStatus && (
                <div className="flex items-center gap-2.5 text-xs text-[#050505] dark:text-[#E4E6EB]">
                  <Heart className="w-4 h-4 text-[#65676B] shrink-0" />
                  <span>{targetUser.relationshipStatus}</span>
                </div>
              )}
              {!targetUser.work && !targetUser.education && !targetUser.location && !targetUser.relationshipStatus && (
                <p className="text-xs text-[#65676B]">No intro details added yet.</p>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {isSelf && <PostComposer currentUser={currentUser} onToast={onToast} />}
            {targetUser.isPrivate && !isSelf && !isFriend ? (
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center">
                <Lock className="w-7 h-7 text-[#65676B] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">This profile is private</p>
                <p className="text-xs text-[#65676B] mt-1">Send a friend request to connect.</p>
              </div>
            ) : posts.length === 0 ? (
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center text-sm text-[#65676B]">
                No posts shared yet.
              </div>
            ) : (
              posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  currentUser={currentUser}
                  isAdmin={isAdmin}
                  onOpenProfile={onOpenProfile}
                  onToast={onToast}
                />
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'about' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-[#050505] dark:text-[#E4E6EB]">About {targetUser.displayName}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div><p className="text-xs text-[#65676B]">Work</p><p className="font-medium">{targetUser.work || 'Not specified'}</p></div>
            <div><p className="text-xs text-[#65676B]">Education</p><p className="font-medium">{targetUser.education || 'Not specified'}</p></div>
            <div><p className="text-xs text-[#65676B]">Location</p><p className="font-medium">{targetUser.location || 'Not specified'}</p></div>
            <div><p className="text-xs text-[#65676B]">Relationship</p><p className="font-medium">{targetUser.relationshipStatus || 'Not specified'}</p></div>
            <div><p className="text-xs text-[#65676B]">Profile Visibility</p><p className="font-medium">{targetUser.isPrivate ? 'Private' : 'Public'}</p></div>
          </div>
        </div>
      )}

      {tab === 'friends' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
          <h3 className="text-base font-bold mb-4">Friends</h3>
          {friends.length === 0 ? (
            <p className="text-sm text-[#65676B]">No friends to display yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {friends.map((f) => (
                <button
                  key={f.friendUid}
                  type="button"
                  onClick={() => onOpenProfile(f.friendUid)}
                  className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-[#3A3B3C] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-left"
                >
                  <Avatar name={f.displayName} src={f.avatarUrl} size="md" />
                  <span className="text-sm font-semibold truncate">{f.displayName}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'media' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
          <h3 className="text-base font-bold mb-4">Photos & Videos</h3>
          {mediaPosts.length === 0 ? (
            <p className="text-sm text-[#65676B]">No photos or videos shared yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {mediaPosts.map((m) => (
                <div key={m.id} className="aspect-square rounded-lg overflow-hidden bg-slate-100 dark:bg-[#18191A]">
                  {m.mediaType === 'image' ? (
                    <img src={m.mediaUrl} alt="Gallery item" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  ) : (
                    <video src={m.mediaUrl} controls className="w-full h-full object-cover" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white dark:bg-[#242526] rounded-xl border border-slate-200 dark:border-[#3A3B3C] overflow-hidden animate-pop-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C]">
              <h3 className="text-base font-bold">Edit profile</h3>
              <button type="button" onClick={() => setEditOpen(false)} aria-label="Close"><X className="w-5 h-5 text-[#65676B]" /></button>
            </div>
            <form onSubmit={handleSaveProfile} className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-[#65676B] mb-1">Display name</label>
                <input type="text" required maxLength={80} value={displayName} onChange={(e) => setDisplayName(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#65676B] mb-1">Bio</label>
                <textarea rows={3} maxLength={300} value={bio} onChange={(e) => setBio(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm resize-none" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#65676B] mb-1">Work</label>
                  <input type="text" maxLength={120} value={work} onChange={(e) => setWork(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#65676B] mb-1">Education</label>
                  <input type="text" maxLength={120} value={education} onChange={(e) => setEducation(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#65676B] mb-1">Location</label>
                  <input type="text" maxLength={100} value={location} onChange={(e) => setLocation(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#65676B] mb-1">Relationship status</label>
                  <select value={relationshipStatus} onChange={(e) => setRelationshipStatus(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm">
                    <option value="">Not specified</option>
                    <option value="Single">Single</option>
                    <option value="In a relationship">In a relationship</option>
                    <option value="Engaged">Engaged</option>
                    <option value="Married">Married</option>
                    <option value="It's complicated">It's complicated</option>
                  </select>
                </div>
              </div>
              <label className="flex items-center justify-between pt-2 cursor-pointer">
                <span className="text-sm font-medium">Private profile</span>
                <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="w-4 h-4 accent-[#1877F2]" />
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-[#3A3B3C]">
                <button type="button" onClick={() => setEditOpen(false)} className="px-4 py-2 rounded-lg text-sm font-semibold text-[#65676B]">Cancel</button>
                <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold disabled:opacity-60">
                  {saving ? 'Saving...' : 'Save profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        reporter={currentUser}
        targetType="user"
        targetId={targetUser.uid}
        targetLabel={targetUser.displayName}
        onSuccess={onToast}
      />
    </div>
  );
}
