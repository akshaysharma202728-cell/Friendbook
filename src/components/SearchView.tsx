import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Search } from 'lucide-react';
import { db } from '../lib/firebase';
import { Avatar } from './ui/Avatar';
import { PostCard } from './PostCard';
import type { Group, Post, Reel, SocialPage, UserProfile } from '../types/social';

interface SearchViewProps {
  initialQuery: string;
  currentUser: UserProfile;
  allUsers: UserProfile[];
  onOpenProfile: (uid: string) => void;
  onNavigateTab: (tab: 'groups' | 'pages' | 'reels') => void;
  onToast: (msg: string) => void;
}

export function SearchView({
  initialQuery,
  currentUser,
  allUsers,
  onOpenProfile,
  onNavigateTab,
  onToast,
}: SearchViewProps) {
  const [term, setTerm] = useState(initialQuery);
  const [category, setCategory] = useState<'all' | 'people' | 'posts' | 'groups' | 'pages' | 'reels'>('all');
  const [posts, setPosts] = useState<Post[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [pages, setPages] = useState<SocialPage[]>([]);
  const [reels, setReels] = useState<Reel[]>([]);

  useEffect(() => {
    setTerm(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    getDocs(query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(40)))
      .then((s) => setPosts(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Post)))
      .catch(() => {});
    getDocs(query(collection(db, 'groups'), where('privacy', '==', 'public'), limit(30)))
      .then((s) => setGroups(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Group)))
      .catch(() => {});
    getDocs(query(collection(db, 'pages'), where('status', '==', 'active'), limit(30)))
      .then((s) => setPages(s.docs.map((d) => ({ id: d.id, ...d.data() }) as SocialPage)))
      .catch(() => {});
    getDocs(query(collection(db, 'reels'), where('visibility', '==', 'public'), limit(25)))
      .then((s) => setReels(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Reel)))
      .catch(() => {});
  }, []);

  const needle = term.trim().toLowerCase();
  const matchUsers = allUsers.filter(
    (u) => !needle || u.displayName.toLowerCase().includes(needle) || u.username.toLowerCase().includes(needle),
  );
  const matchPosts = posts.filter(
    (p) =>
      !needle ||
      p.content.toLowerCase().includes(needle) ||
      p.authorName.toLowerCase().includes(needle) ||
      (p.hashtags || []).some((t) => t.toLowerCase().includes(needle)),
  );
  const matchGroups = groups.filter(
    (g) => !needle || g.name.toLowerCase().includes(needle) || g.category.toLowerCase().includes(needle),
  );
  const matchPages = pages.filter(
    (p) => !needle || p.name.toLowerCase().includes(needle) || p.category.toLowerCase().includes(needle),
  );
  const matchReels = reels.filter(
    (r) =>
      !needle ||
      r.caption.toLowerCase().includes(needle) ||
      (r.hashtags || []).some((t) => t.toLowerCase().includes(needle)),
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#65676B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Search people, posts, #hashtags, groups, pages, or reels..."
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
          />
        </div>
        <div className="flex gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A] overflow-x-auto">
          {([
            { id: 'all', label: 'All' },
            { id: 'people', label: `People (${matchUsers.length})` },
            { id: 'posts', label: `Posts (${matchPosts.length})` },
            { id: 'groups', label: `Groups (${matchGroups.length})` },
            { id: 'pages', label: `Pages (${matchPages.length})` },
            { id: 'reels', label: `Reels (${matchReels.length})` },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap ${
                category === tab.id ? 'bg-white dark:bg-[#242526] text-[#1877F2] shadow-sm' : 'text-[#65676B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {(category === 'all' || category === 'people') && matchUsers.length > 0 && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2.5">
          <h3 className="text-sm font-bold">People</h3>
          {matchUsers.slice(0, category === 'all' ? 4 : 25).map((u) => (
            <button
              key={u.uid}
              type="button"
              onClick={() => onOpenProfile(u.uid)}
              className="w-full flex items-center gap-3 p-2.5 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C] text-left"
            >
              <Avatar name={u.displayName} src={u.avatarUrl} size="sm" online={u.isOnline} />
              <div>
                <p className="text-sm font-semibold">{u.displayName}</p>
                <p className="text-xs text-[#65676B]">@{u.username}</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {(category === 'all' || category === 'groups') && matchGroups.length > 0 && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Groups</h3>
            <button type="button" onClick={() => onNavigateTab('groups')} className="text-xs font-semibold text-[#1877F2] hover:underline">Open groups</button>
          </div>
          {matchGroups.slice(0, 6).map((g) => (
            <button key={g.id} type="button" onClick={() => onNavigateTab('groups')} className="w-full text-left p-2.5 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]">
              <p className="text-sm font-semibold">{g.name}</p>
              <p className="text-xs text-[#65676B]">{g.category} · {g.membersCount} members</p>
            </button>
          ))}
        </div>
      )}

      {(category === 'all' || category === 'pages') && matchPages.length > 0 && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Pages</h3>
            <button type="button" onClick={() => onNavigateTab('pages')} className="text-xs font-semibold text-[#1877F2] hover:underline">Open pages</button>
          </div>
          {matchPages.slice(0, 6).map((p) => (
            <button key={p.id} type="button" onClick={() => onNavigateTab('pages')} className="w-full text-left p-2.5 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]">
              <p className="text-sm font-semibold">{p.name}</p>
              <p className="text-xs text-[#65676B]">{p.category} · {p.followersCount} followers</p>
            </button>
          ))}
        </div>
      )}

      {(category === 'all' || category === 'reels') && matchReels.length > 0 && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Reels</h3>
            <button type="button" onClick={() => onNavigateTab('reels')} className="text-xs font-semibold text-[#1877F2] hover:underline">Watch reels</button>
          </div>
          {matchReels.slice(0, 5).map((r) => (
            <button key={r.id} type="button" onClick={() => onNavigateTab('reels')} className="w-full text-left p-2.5 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]">
              <p className="text-sm font-medium line-clamp-1">{r.caption}</p>
              <p className="text-xs text-[#65676B]">by {r.authorName} · {r.likesCount} likes</p>
            </button>
          ))}
        </div>
      )}

      {(category === 'all' || category === 'posts') && matchPosts.length > 0 && (
        <div className="space-y-4">
          {matchPosts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              currentUser={currentUser}
              onOpenProfile={onOpenProfile}
              onSearchTag={(tag) => setTerm(tag)}
              onToast={onToast}
            />
          ))}
        </div>
      )}
    </div>
  );
}
