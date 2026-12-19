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
import { ArrowLeft, BarChart3, Flag, Plus, X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db, formatReadableError } from '../lib/firebase';
import { ASSETS, PAGE_CATEGORIES } from '../lib/constants';
import { compressImageFile, isSafeUrl } from '../lib/media';
import { Avatar } from './ui/Avatar';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';
import type { Post, SocialPage, UserProfile } from '../types/social';

interface PagesViewProps {
  currentUser: UserProfile;
  isAdmin?: boolean;
  onOpenProfile: (uid: string) => void;
  onToast: (msg: string) => void;
}

export function PagesView({ currentUser, isAdmin, onOpenProfile, onToast }: PagesViewProps) {
  const [pages, setPages] = useState<SocialPage[]>([]);
  const [selectedPage, setSelectedPage] = useState<SocialPage | null>(null);
  const [isFollowing, setIsFollowing] = useState(false);
  const [posts, setPosts] = useState<Post[]>([]);
  const [showInsights, setShowInsights] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState(PAGE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'pages'), where('status', '==', 'active'), limit(30));
    const unsub = onSnapshot(q, (snap) => {
      setPages(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as SocialPage));
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!selectedPage) return;
    setShowInsights(false);
    // Increment page view count
    updateDoc(doc(db, 'pages', selectedPage.id), {
      viewsCount: increment(1),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    getDoc(doc(db, 'pages', selectedPage.id, 'followers', currentUser.uid))
      .then((s) => setIsFollowing(s.exists()))
      .catch(() => setIsFollowing(false));

    const unsubPosts = onSnapshot(
      query(
        collection(db, 'posts'),
        where('pageId', '==', selectedPage.id),
        where('visibility', '==', 'public'),
        orderBy('createdAt', 'desc'),
        limit(30),
      ),
      (snap) => setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post)),
      (err) => console.warn('Page posts error:', err.message),
    );
    return unsubPosts;
  }, [selectedPage, currentUser.uid]);

  const handleCreatePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'pages'), {
        name: name.trim().slice(0, 80),
        category,
        description: description.trim().slice(0, 600),
        avatarUrl: '',
        coverUrl: coverUrl || ASSETS.coverHeroSunset,
        ownerId: currentUser.uid,
        status: 'active',
        followersCount: 0,
        viewsCount: 0,
        engagementCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setName('');
      setDescription('');
      setCoverUrl('');
      setCreateOpen(false);
      onToast('Page created!');
    } catch (err) {
      onToast(formatReadableError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleFollow = async (page: SocialPage) => {
    try {
      const ref = doc(db, 'pages', page.id, 'followers', currentUser.uid);
      if (isFollowing) {
        await deleteDoc(ref);
        await updateDoc(doc(db, 'pages', page.id), {
          followersCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
        setIsFollowing(false);
        onToast(`Unfollowed ${page.name}.`);
      } else {
        await setDoc(ref, {
          userId: currentUser.uid,
          userName: currentUser.displayName.slice(0, 80),
          followedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'pages', page.id), {
          followersCount: increment(1),
          engagementCount: increment(1),
          updatedAt: serverTimestamp(),
        });
        setIsFollowing(true);
        onToast(`Following ${page.name}.`);
      }
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  if (selectedPage) {
    const canManage = selectedPage.ownerId === currentUser.uid || Boolean(isAdmin);
    const chartData = [
      { metric: 'Followers', value: selectedPage.followersCount || 0 },
      { metric: 'Views', value: selectedPage.viewsCount || 0 },
      { metric: 'Engagement', value: selectedPage.engagementCount || 0 },
      { metric: 'Posts', value: posts.length },
    ];

    return (
      <div className="space-y-4">
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden">
          <div className="relative h-48 bg-slate-200 dark:bg-[#18191A]">
            <img
              src={isSafeUrl(selectedPage.coverUrl) ? selectedPage.coverUrl! : ASSETS.coverHeroSunset}
              alt={selectedPage.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <button
              type="button"
              onClick={() => setSelectedPage(null)}
              className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/60 text-white text-xs font-semibold"
            >
              <ArrowLeft className="w-4 h-4" /> All pages
            </button>
          </div>
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <Avatar name={selectedPage.name} src={selectedPage.avatarUrl} size="lg" />
              <div>
                <h2 className="font-display text-2xl font-bold">{selectedPage.name}</h2>
                <p className="text-xs text-[#65676B] tabular-nums">
                  {selectedPage.category} · {selectedPage.followersCount} followers · {selectedPage.viewsCount} views
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {canManage && (
                <button
                  type="button"
                  onClick={() => setShowInsights((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                >
                  <BarChart3 className="w-4 h-4 text-[#1877F2]" />
                  {showInsights ? 'Hide insights' : 'Insights'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleToggleFollow(selectedPage)}
                className={`px-5 py-2 rounded-lg text-xs font-semibold ${
                  isFollowing
                    ? 'bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#050505] dark:text-[#E4E6EB]'
                    : 'bg-[#1877F2] hover:bg-[#0866FF] text-white'
                }`}
              >
                {isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>
          </div>
          {selectedPage.description && (
            <p className="px-5 pb-5 text-sm text-[#65676B] dark:text-[#B0B3B8]">
              {selectedPage.description}
            </p>
          )}
        </div>

        {showInsights && canManage && (
          <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5 space-y-4">
            <h3 className="text-base font-bold">Page Insights</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
              {chartData.map((d) => (
                <div key={d.metric} className="p-3.5 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A]">
                  <p className="text-xs text-[#65676B]">{d.metric}</p>
                  <p className="text-xl font-bold font-mono mt-1">{d.value}</p>
                </div>
              ))}
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#1877F2" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {canManage && (
          <PostComposer
            currentUser={currentUser}
            pageId={selectedPage.id}
            pageName={selectedPage.name}
            placeholder={`Publish an update on ${selectedPage.name}...`}
            onToast={onToast}
          />
        )}

        <div className="space-y-4">
          {posts.length === 0 ? (
            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center text-sm text-[#65676B]">
              No page updates yet.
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
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Pages</h2>
          <p className="text-xs text-[#65676B]">Follow creators, local businesses, and community pages.</p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold whitespace-nowrap"
        >
          <Plus className="w-4 h-4" /> Create page
        </button>
      </div>

      {pages.length === 0 ? (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center">
          <Flag className="w-9 h-9 text-[#65676B] mx-auto mb-2.5" />
          <p className="text-sm font-semibold">No pages created yet</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {pages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPage(p)}
              className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden text-left hover:border-[#1877F2] transition-colors"
            >
              <div className="h-32 w-full bg-slate-200 dark:bg-[#18191A] overflow-hidden">
                <img
                  src={isSafeUrl(p.coverUrl) ? p.coverUrl! : ASSETS.coverHeroSunset}
                  alt={p.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex items-start gap-3">
                <Avatar name={p.name} src={p.avatarUrl} size="md" />
                <div className="min-w-0">
                  <h3 className="text-sm font-bold truncate">{p.name}</h3>
                  <p className="text-xs text-[#65676B] tabular-nums">
                    {p.category} · {p.followersCount} followers
                  </p>
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] mt-1.5 line-clamp-2">{p.description}</p>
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
              <h3 className="text-base font-bold">Create page</h3>
              <button type="button" onClick={() => setCreateOpen(false)} aria-label="Close"><X className="w-5 h-5 text-[#65676B]" /></button>
            </div>
            <form onSubmit={handleCreatePage} className="p-5 space-y-3.5">
              <input type="text" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Page name" className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm" />
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs font-semibold">
                {PAGE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <textarea rows={3} required maxLength={600} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe your business or community..." className="w-full px-3 py-2 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-sm resize-none" />
              <label className="block text-center py-2.5 px-3 rounded-lg border border-dashed border-slate-300 dark:border-[#3A3B3C] text-xs font-semibold text-[#1877F2] cursor-pointer">
                Upload cover image
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const dataUrl = await compressImageFile(f, 1000, 480, 0.72, 220000);
                      setCoverUrl(dataUrl);
                    }
                  }}
                />
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-xs font-semibold text-[#65676B]">Cancel</button>
                <button type="submit" disabled={submitting} className="px-5 py-2 rounded-lg bg-[#1877F2] text-white text-xs font-semibold disabled:opacity-60">
                  {submitting ? 'Creating...' : 'Create page'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
