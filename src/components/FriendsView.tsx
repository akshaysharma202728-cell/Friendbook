import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { Ban, MessageCircle, Search, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';
import { db, formatReadableError } from '../lib/firebase';
import {
  getOrCreateDirectConversation,
  removeFriend,
  respondFriendRequest,
  sendFriendRequest,
} from '../lib/socialApi';
import { Avatar } from './ui/Avatar';
import type { BlockedUser, FriendEdge, FriendRequest, UserProfile } from '../types/social';

interface FriendsViewProps {
  currentUser: UserProfile;
  allUsers: UserProfile[];
  onOpenProfile: (uid: string) => void;
  onOpenChat: (convoId: string) => void;
  onToast: (msg: string) => void;
}

export function FriendsView({
  currentUser,
  allUsers,
  onOpenProfile,
  onOpenChat,
  onToast,
}: FriendsViewProps) {
  const [tab, setTab] = useState<'requests' | 'all' | 'suggestions' | 'blocked'>('requests');
  const [incoming, setIncoming] = useState<FriendRequest[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<FriendEdge[]>([]);
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [searchText, setSearchText] = useState('');

  useEffect(() => {
    const qIn = query(
      collection(db, 'friendRequests'),
      where('toUid', '==', currentUser.uid),
      where('status', '==', 'pending'),
      limit(50),
    );
    const unsubIn = onSnapshot(qIn, (snap) => {
      setIncoming(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FriendRequest));
    });

    const qOut = query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', currentUser.uid),
      where('status', '==', 'pending'),
      limit(50),
    );
    const unsubOut = onSnapshot(qOut, (snap) => {
      setOutgoing(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as FriendRequest));
    });

    const unsubFriends = onSnapshot(
      query(collection(db, 'users', currentUser.uid, 'friends'), limit(100)),
      (snap) => setFriends(snap.docs.map((d) => d.data() as FriendEdge)),
    );

    const unsubBlocked = onSnapshot(
      query(collection(db, 'users', currentUser.uid, 'blocked'), limit(100)),
      (snap) => setBlocked(snap.docs.map((d) => d.data() as BlockedUser)),
    );

    return () => {
      unsubIn();
      unsubOut();
      unsubFriends();
      unsubBlocked();
    };
  }, [currentUser.uid]);

  const friendUids = new Set(friends.map((f) => f.friendUid));
  const blockedUids = new Set(blocked.map((b) => b.blockedUid));
  const outgoingUids = new Set(outgoing.map((r) => r.toUid));
  const incomingUids = new Set(incoming.map((r) => r.fromUid));

  const suggestions = allUsers.filter(
    (u) =>
      u.uid !== currentUser.uid &&
      !friendUids.has(u.uid) &&
      !blockedUids.has(u.uid) &&
      !incomingUids.has(u.uid) &&
      u.displayName.toLowerCase().includes(searchText.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold">Friends</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#65676B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search people by name..."
              className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
            />
          </div>
        </div>

        <div className="flex gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A] overflow-x-auto">
          {([
            { id: 'requests', label: `Requests (${incoming.length})` },
            { id: 'all', label: `All friends (${friends.length})` },
            { id: 'suggestions', label: 'People you may know' },
            { id: 'blocked', label: `Blocked (${blocked.length})` },
          ] as const).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap ${
                tab === item.id ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm' : 'text-[#65676B]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Incoming + Sent Requests */}
      {tab === 'requests' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
            <h3 className="text-sm font-bold mb-3">Incoming requests ({incoming.length})</h3>
            {incoming.length === 0 ? (
              <p className="text-xs text-[#65676B]">No pending friend requests right now.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {incoming.map((req) => (
                  <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between gap-3">
                    <button type="button" onClick={() => onOpenProfile(req.fromUid)} className="flex items-center gap-3 min-w-0 text-left">
                      <Avatar name={req.fromName} src={req.fromAvatar} size="md" />
                      <span className="text-sm font-semibold truncate">{req.fromName}</span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await respondFriendRequest({
                              requestId: req.id,
                              fromUid: req.fromUid,
                              fromName: req.fromName,
                              fromAvatar: req.fromAvatar,
                              currentUser,
                              accept: true,
                            });
                            onToast(`You are now friends with ${req.fromName}.`);
                          } catch (err) {
                            onToast(formatReadableError(err));
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#1877F2] text-white text-xs font-semibold"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await respondFriendRequest({
                              requestId: req.id,
                              fromUid: req.fromUid,
                              fromName: req.fromName,
                              currentUser,
                              accept: false,
                            });
                            onToast('Request declined.');
                          } catch (err) {
                            onToast(formatReadableError(err));
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {outgoing.length > 0 && (
            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
              <h3 className="text-sm font-bold mb-3">Sent requests ({outgoing.length})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {outgoing.map((req) => (
                  <div key={req.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={req.toName} src={req.toAvatar} size="md" />
                      <span className="text-sm font-semibold truncate">{req.toName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDoc(doc(db, 'friendRequests', req.id));
                        onToast('Friend request cancelled.');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Friends list */}
      {tab === 'all' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
          {friends.length === 0 ? (
            <p className="text-sm text-[#65676B] text-center py-6">
              You have not added any friends yet. Check "People you may know" to connect.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {friends
                .filter((f) => f.displayName.toLowerCase().includes(searchText.toLowerCase()))
                .map((f) => {
                  const full = allUsers.find((u) => u.uid === f.friendUid);
                  return (
                    <div key={f.friendUid} className="p-3.5 rounded-xl border border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between gap-3">
                      <button type="button" onClick={() => onOpenProfile(f.friendUid)} className="flex items-center gap-3 min-w-0 text-left">
                        <Avatar name={f.displayName} src={f.avatarUrl} size="md" online={full?.isOnline} />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate">{f.displayName}</p>
                          <p className="text-[11px] text-[#65676B]">{full?.isOnline ? 'Online' : 'Friend'}</p>
                        </div>
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            if (!full) return;
                            const id = await getOrCreateDirectConversation(currentUser, full);
                            onOpenChat(id);
                          }}
                          className="p-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-[#1877F2]"
                          aria-label="Message"
                        >
                          <MessageCircle className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await removeFriend(currentUser.uid, f.friendUid);
                            onToast(`Removed ${f.displayName}.`);
                          }}
                          className="p-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-[#E11D48]"
                          aria-label="Remove friend"
                        >
                          <UserMinus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* Suggestions */}
      {tab === 'suggestions' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
          {suggestions.length === 0 ? (
            <p className="text-sm text-[#65676B] text-center py-6">
              No matching people to suggest right now.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {suggestions.map((u) => {
                const pending = outgoingUids.has(u.uid);
                return (
                  <div key={u.uid} className="p-4 rounded-xl border border-slate-200 dark:border-[#3A3B3C] flex flex-col gap-3">
                    <button type="button" onClick={() => onOpenProfile(u.uid)} className="flex items-center gap-3 text-left">
                      <Avatar name={u.displayName} src={u.avatarUrl} size="lg" online={u.isOnline} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{u.displayName}</p>
                        <p className="text-xs text-[#65676B] truncate">{u.location || `@${u.username}`}</p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={async () => {
                        try {
                          await sendFriendRequest(currentUser, u);
                          onToast(`Friend request sent to ${u.displayName}.`);
                        } catch (err) {
                          onToast(formatReadableError(err));
                        }
                      }}
                      className={`w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold ${
                        pending
                          ? 'bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#65676B]'
                          : 'bg-[#1877F2] hover:bg-[#0866FF] text-white'
                      }`}
                    >
                      {pending ? <><UserCheck className="w-3.5 h-3.5" /> Request sent</> : <><UserPlus className="w-3.5 h-3.5" /> Add friend</>}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Blocked */}
      {tab === 'blocked' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5">
          {blocked.length === 0 ? (
            <p className="text-sm text-[#65676B] text-center py-6">You have not blocked any accounts.</p>
          ) : (
            <div className="space-y-2.5">
              {blocked.map((b) => (
                <div key={b.blockedUid} className="p-3.5 rounded-xl border border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Ban className="w-4 h-4 text-[#E11D48]" />
                    <span className="text-sm font-semibold">{b.displayName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'users', currentUser.uid, 'blocked', b.blockedUid));
                      onToast(`Unblocked ${b.displayName}.`);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
