import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { sendEmailVerification } from 'firebase/auth';
import {
  Bell,
  Bookmark,
  Film,
  Flag,
  Home,
  LogOut,
  MessageCircle,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Sun,
  TrendingUp,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { auth, db, formatReadableError } from './lib/firebase';
import { seedStarterCommunity, getOrCreateDirectConversation, sendFriendRequest } from './lib/socialApi';
import { AuthView } from './components/AuthView';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { Avatar } from './components/ui/Avatar';
import { StoriesBar } from './components/StoriesBar';
import { PostComposer } from './components/PostComposer';
import { PostCard } from './components/PostCard';
import { ReelsView } from './components/ReelsView';
import { ProfileView } from './components/ProfileView';
import { MessengerView } from './components/MessengerView';
import { FriendsView } from './components/FriendsView';
import { NotificationsView } from './components/NotificationsView';
import { GroupsView } from './components/GroupsView';
import { PagesView } from './components/PagesView';
import { SearchView } from './components/SearchView';
import { SettingsView } from './components/SettingsView';
import { AdminDashboard } from './components/AdminDashboard';
import type { AppNotification, NavSection, Post, UserProfile } from './types/social';

function SocialConnectShell() {
  const { firebaseUser, profile, authReady, isAdmin, darkMode, toggleDarkMode, logOutUser, refreshProfile } = useAuth();
  const [activeNav, setActiveNav] = useState<NavSection>('feed');
  const [selectedProfileUid, setSelectedProfileUid] = useState<string>('');
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [feedMode, setFeedMode] = useState<'latest' | 'trending' | 'mine'>('latest');
  const [posts, setPosts] = useState<Post[]>([]);
  const [savedPostIds, setSavedPostIds] = useState<Set<string>>(new Set());
  const [savedPosts, setSavedPosts] = useState<Post[]>([]);
  const [lastDoc, setLastDoc] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [seedAvailable, setSeedAvailable] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Check if sample community can be initialized once
  useEffect(() => {
    if (!profile) return;
    getDoc(doc(db, 'appMeta', 'communitySeed'))
      .then((s) => setSeedAvailable(!s.exists()))
      .catch(() => {});
  }, [profile]);

  // Real-time public users list for contacts, suggestions, search
  useEffect(() => {
    if (!profile) return;
    const q = query(collection(db, 'users'), where('status', '==', 'active'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => setAllUsers(snap.docs.map((d) => d.data() as UserProfile)),
      (err) => console.warn('Users list listener:', err.message),
    );
    return unsub;
  }, [profile]);

  // Real-time notifications listener
  useEffect(() => {
    if (!profile) return;
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', profile.uid),
      orderBy('createdAt', 'desc'),
      limit(40),
    );
    const unsub = onSnapshot(
      q,
      (snap) => setNotifications(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AppNotification)),
      (err) => console.warn('Notifications listener:', err.message),
    );
    return unsub;
  }, [profile]);

  // Real-time saved post IDs
  useEffect(() => {
    if (!profile) return;
    const unsub = onSnapshot(
      query(collection(db, 'users', profile.uid, 'savedPosts'), limit(60)),
      (snap) => {
        const ids = new Set(snap.docs.map((d) => d.id));
        setSavedPostIds(ids);
      },
    );
    return unsub;
  }, [profile]);

  // Load saved post docs when Saved tab opened
  useEffect(() => {
    if (activeNav !== 'saved' || savedPostIds.size === 0) {
      if (activeNav === 'saved') setSavedPosts([]);
      return;
    }
    Promise.all(
      Array.from(savedPostIds)
        .slice(0, 20)
        .map((id) => getDoc(doc(db, 'posts', id)).catch(() => null)),
    ).then((snaps) => {
      const list: Post[] = [];
      snaps.forEach((s) => {
        if (s && s.exists()) list.push({ id: s.id, ...s.data() } as Post);
      });
      setSavedPosts(list);
    });
  }, [activeNav, savedPostIds]);

  // Live first page of News Feed
  useEffect(() => {
    if (!profile) return;
    const pageSize = 10;
    const q =
      feedMode === 'mine'
        ? query(
            collection(db, 'posts'),
            where('authorId', '==', profile.uid),
            orderBy('createdAt', 'desc'),
            limit(pageSize),
          )
        : query(
            collection(db, 'posts'),
            where('visibility', '==', 'public'),
            orderBy(feedMode === 'trending' ? 'likesCount' : 'createdAt', 'desc'),
            limit(pageSize),
          );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post));
        setLastDoc(snap.docs[snap.docs.length - 1] || null);
        setHasMore(snap.docs.length === pageSize);
      },
      (err) => console.warn('Feed listener:', err.message),
    );
    return unsub;
  }, [profile, feedMode]);

  const loadMorePosts = useCallback(async () => {
    if (!profile || !lastDoc || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const q =
        feedMode === 'mine'
          ? query(
              collection(db, 'posts'),
              where('authorId', '==', profile.uid),
              orderBy('createdAt', 'desc'),
              startAfter(lastDoc),
              limit(10),
            )
          : query(
              collection(db, 'posts'),
              where('visibility', '==', 'public'),
              orderBy(feedMode === 'trending' ? 'likesCount' : 'createdAt', 'desc'),
              startAfter(lastDoc),
              limit(10),
            );
      const snap = await getDocs(q);
      const nextRows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Post);
      setPosts((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...nextRows.filter((p) => !seen.has(p.id))];
      });
      setLastDoc(snap.docs[snap.docs.length - 1] || null);
      setHasMore(snap.docs.length === 10);
    } catch (err) {
      console.warn('Load more error:', err);
    } finally {
      setLoadingMore(false);
    }
  }, [profile, lastDoc, hasMore, loadingMore, feedMode]);

  // Infinite scroll observer
  useEffect(() => {
    if (activeNav !== 'feed' || !hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) loadMorePosts();
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeNav, hasMore, loadMorePosts]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F0F2F5] dark:bg-[#18191A]">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#1877F2] text-white font-display font-extrabold text-2xl flex items-center justify-center mx-auto">
            S
          </div>
          <p className="text-sm font-medium text-[#65676B] dark:text-[#B0B3B8]">Loading SocialConnect...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return <AuthView />;
  }

  if (profile.status === 'banned') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F0F2F5] dark:bg-[#18191A] p-6">
        <div className="max-w-md bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#E11D48] mx-auto" />
          <h2 className="text-lg font-bold">Account suspended</h2>
          <p className="text-sm text-[#65676B]">
            This account has been restricted by community moderators.
          </p>
          <button type="button" onClick={logOutUser} className="px-5 py-2 rounded-lg bg-[#1877F2] text-white text-sm font-semibold">
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;
  const openProfile = (uid: string) => {
    setSelectedProfileUid(uid);
    setActiveNav('profile');
  };
  const openChat = (convoId: string) => {
    setActiveChatId(convoId);
    setActiveNav('messenger');
  };
  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
    setActiveNav('search');
  };
  const handleSearchTag = (tag: string) => {
    setSearchInput(tag);
    setSearchQuery(tag);
    setActiveNav('search');
  };

  const handleLoadSampleCommunity = async () => {
    setSeeding(true);
    try {
      const ran = await seedStarterCommunity(profile);
      setSeedAvailable(false);
      showToast(ran ? 'Sample posts, stories, reel, group, and page loaded!' : 'Sample community already exists.');
    } catch (err) {
      showToast(formatReadableError(err));
    } finally {
      setSeeding(false);
    }
  };

  const contacts = allUsers.filter((u) => u.uid !== profile.uid);

  const navItems: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'feed', label: 'Home', icon: Home },
    { id: 'friends', label: 'Friends', icon: Users },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'groups', label: 'Groups', icon: Users },
    { id: 'pages', label: 'Pages', icon: Flag },
  ];

  return (
    <div className="min-h-screen bg-[#F0F2F5] dark:bg-[#18191A] text-[#050505] dark:text-[#E4E6EB] pb-16 md:pb-0">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-14 bg-white dark:bg-[#242526] border-b border-slate-200 dark:border-[#3A3B3C] px-3 sm:px-4 flex items-center justify-between gap-4">
        {/* Left: Brand + Search */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setActiveNav('feed')}
            className="flex items-center gap-2 shrink-0 whitespace-nowrap"
          >
            <div className="w-9 h-9 rounded-full bg-[#1877F2] text-white font-display font-extrabold text-lg flex items-center justify-center">
              S
            </div>
            <span className="hidden lg:inline font-display font-extrabold text-lg tracking-tight text-[#1877F2]">
              SocialConnect
            </span>
          </button>

          <form onSubmit={handleGlobalSearch} className="relative w-40 sm:w-56 lg:w-64">
            <Search className="w-4 h-4 text-[#65676B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search SocialConnect"
              className="w-full pl-9 pr-3 py-2 rounded-full bg-[#F0F2F5] dark:bg-[#3A3B3C] text-xs text-[#050505] dark:text-[#E4E6EB] placeholder-[#65676B] focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
            />
          </form>
        </div>

        {/* Center: Primary Navigation Links */}
        <nav className="hidden md:flex items-center gap-1 h-full">
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveNav(id)}
                className={`h-full px-4 lg:px-6 flex items-center gap-1.5 text-xs font-semibold border-b-[3px] transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#1877F2] text-[#1877F2]'
                    : 'border-transparent text-[#65676B] dark:text-[#B0B3B8] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden xl:inline">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Utilities & Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveNav('messenger')}
            aria-label="Messenger"
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              activeNav === 'messenger'
                ? 'bg-[#1877F2]/15 text-[#1877F2]'
                : 'bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#050505] dark:text-[#E4E6EB] hover:bg-slate-300 dark:hover:bg-[#4E4F50]'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveNav('notifications')}
            aria-label="Notifications"
            className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
              activeNav === 'notifications'
                ? 'bg-[#1877F2]/15 text-[#1877F2]'
                : 'bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#050505] dark:text-[#E4E6EB] hover:bg-slate-300 dark:hover:bg-[#4E4F50]'
            }`}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E11D48] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={toggleDarkMode}
            aria-label="Toggle dark mode"
            className="w-9 h-9 rounded-full bg-[#E4E6EB] dark:bg-[#3A3B3C] text-[#050505] dark:text-[#E4E6EB] hover:bg-slate-300 dark:hover:bg-[#4E4F50] flex items-center justify-center"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setProfileMenuOpen((p) => !p)}
              aria-label="Account menu"
              className="rounded-full focus:outline-none focus:ring-2 focus:ring-[#1877F2]"
            >
              <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" />
            </button>

            {profileMenuOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl shadow-lg py-1.5 z-50">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    openProfile(profile.uid);
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                >
                  <Avatar name={profile.displayName} src={profile.avatarUrl} size="xs" />
                  <span className="truncate">{profile.displayName}</span>
                </button>
                <div className="h-px bg-slate-100 dark:bg-[#3A3B3C] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setActiveNav('settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                >
                  <Settings className="w-4 h-4" /> Privacy & settings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setActiveNav('saved');
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                >
                  <Bookmark className="w-4 h-4" /> Saved posts
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setActiveNav('admin');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#1877F2] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                  >
                    <ShieldAlert className="w-4 h-4" /> Admin dashboard
                  </button>
                )}
                <div className="h-px bg-slate-100 dark:bg-[#3A3B3C] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    logOutUser();
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-[#E11D48] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
                >
                  <LogOut className="w-4 h-4" /> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Responsive 3-Column Shell */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Navigation Sidebar (Desktop) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-[76px] space-y-1">
          <button
            type="button"
            onClick={() => openProfile(profile.uid)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#E4E6EB]/70 dark:hover:bg-[#3A3B3C]/60 text-left"
          >
            <Avatar name={profile.displayName} src={profile.avatarUrl} size="sm" online />
            <span className="text-sm font-semibold truncate">{profile.displayName}</span>
          </button>

          {([
            { id: 'feed', label: 'News Feed', icon: Home },
            { id: 'friends', label: 'Friends', icon: Users },
            { id: 'messenger', label: 'Messenger', icon: MessageCircle },
            { id: 'reels', label: 'Reels', icon: Film },
            { id: 'groups', label: 'Groups', icon: Users },
            { id: 'pages', label: 'Pages', icon: Flag },
            { id: 'saved', label: 'Saved Posts', icon: Bookmark },
            { id: 'notifications', label: `Notifications${unreadCount ? ` (${unreadCount})` : ''}`, icon: Bell },
            { id: 'settings', label: 'Privacy & Security', icon: Settings },
          ] as { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[]).map(
            ({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveNav(id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  activeNav === id
                    ? 'bg-[#1877F2]/10 text-[#1877F2] font-semibold'
                    : 'hover:bg-[#E4E6EB]/70 dark:hover:bg-[#3A3B3C]/60 text-[#050505] dark:text-[#E4E6EB]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            ),
          )}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveNav('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                activeNav === 'admin'
                  ? 'bg-[#1877F2]/15 text-[#1877F2]'
                  : 'text-[#1877F2] hover:bg-[#1877F2]/10'
              }`}
            >
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <span>Admin Dashboard</span>
            </button>
          )}
        </aside>

        {/* Center Main Viewport */}
        <main
          className={`min-w-0 space-y-4 ${
            activeNav === 'messenger' || activeNav === 'admin' ? 'lg:col-span-9' : 'lg:col-span-6'
          }`}
        >
          {/* Email verification notice for unverified email/password signups */}
          {!firebaseUser.emailVerified && firebaseUser.email && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
              <span>Verify your email ({firebaseUser.email}) to unlock posting, reacting, and messaging.</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await sendEmailVerification(firebaseUser).catch(() => {});
                    showToast('Verification email sent.');
                  }}
                  className="font-semibold underline"
                >
                  Resend
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await refreshProfile();
                    showToast('Status refreshed.');
                  }}
                  className="font-semibold underline"
                >
                  Refresh
                </button>
              </div>
            </div>
          )}

          {activeNav === 'feed' && (
            <>
              <StoriesBar currentUser={profile} onToast={showToast} onOpenProfile={openProfile} />
              <PostComposer currentUser={profile} onToast={showToast} />

              {/* Feed mode segmented bar */}
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-1.5 flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  {([
                    { id: 'latest', label: 'Latest' },
                    { id: 'trending', label: 'Trending' },
                    { id: 'mine', label: 'My Posts' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFeedMode(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                        feedMode === tab.id
                          ? 'bg-[#1877F2]/10 text-[#1877F2]'
                          : 'text-[#65676B] dark:text-[#B0B3B8] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]'
                      }`}
                    >
                      {tab.id === 'trending' && <TrendingUp className="w-3.5 h-3.5" />}
                      {tab.label}
                    </button>
                  ))}
                </div>

                {seedAvailable && (
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleLoadSampleCommunity}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {seeding ? 'Loading...' : 'Load sample feed'}
                  </button>
                )}
              </div>

              {posts.length === 0 ? (
                <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center space-y-3">
                  <Home className="w-9 h-9 text-[#65676B] mx-auto" />
                  <h3 className="text-base font-bold">Your news feed is ready</h3>
                  <p className="text-sm text-[#65676B] max-w-sm mx-auto">
                    Publish your first post above{seedAvailable ? ' or load sample posts, stories, reels, a group, and a page to explore right away.' : '.'}
                  </p>
                  {seedAvailable && (
                    <button
                      type="button"
                      disabled={seeding}
                      onClick={handleLoadSampleCommunity}
                      className="px-5 py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-xs font-semibold"
                    >
                      {seeding ? 'Loading sample content...' : 'Load sample feed'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {posts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      currentUser={profile}
                      isAdmin={isAdmin}
                      isSavedInitial={savedPostIds.has(post.id)}
                      onOpenProfile={openProfile}
                      onSearchTag={handleSearchTag}
                      onToast={showToast}
                    />
                  ))}
                  <div ref={sentinelRef} className="h-4" />
                  {hasMore && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={loadMorePosts}
                      className="w-full py-2.5 rounded-xl bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] text-xs font-semibold text-[#1877F2] hover:bg-slate-50"
                    >
                      {loadingMore ? 'Loading more posts...' : 'Load more posts'}
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {activeNav === 'saved' && (
            <div className="space-y-4">
              <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4">
                <h2 className="font-display text-lg font-bold">Saved Posts</h2>
                <p className="text-xs text-[#65676B]">Posts you bookmarked for later reading.</p>
              </div>
              {savedPosts.length === 0 ? (
                <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-10 text-center text-sm text-[#65676B]">
                  No saved posts yet. Click Save on any post in your feed.
                </div>
              ) : (
                savedPosts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    currentUser={profile}
                    isAdmin={isAdmin}
                    isSavedInitial
                    onOpenProfile={openProfile}
                    onSearchTag={handleSearchTag}
                    onToast={showToast}
                  />
                ))
              )}
            </div>
          )}

          {activeNav === 'friends' && (
            <FriendsView
              currentUser={profile}
              allUsers={allUsers}
              onOpenProfile={openProfile}
              onOpenChat={openChat}
              onToast={showToast}
            />
          )}

          {activeNav === 'messenger' && (
            <MessengerView
              currentUser={profile}
              initialConversationId={activeChatId}
              allUsers={allUsers}
              onToast={showToast}
            />
          )}

          {activeNav === 'reels' && (
            <ReelsView
              currentUser={profile}
              isAdmin={isAdmin}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}

          {activeNav === 'groups' && (
            <GroupsView
              currentUser={profile}
              isAdmin={isAdmin}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}

          {activeNav === 'pages' && (
            <PagesView
              currentUser={profile}
              isAdmin={isAdmin}
              onOpenProfile={openProfile}
              onToast={showToast}
            />
          )}

          {activeNav === 'notifications' && (
            <NotificationsView
              notifications={notifications}
              onToast={showToast}
              onOpenTarget={(n) => {
                if (n.targetType === 'profile' && n.targetId) openProfile(n.targetId);
                else if (n.targetType === 'conversation' && n.targetId) openChat(n.targetId);
                else setActiveNav('feed');
              }}
            />
          )}

          {activeNav === 'search' && (
            <SearchView
              initialQuery={searchQuery}
              currentUser={profile}
              allUsers={allUsers}
              onOpenProfile={openProfile}
              onNavigateTab={(t) => setActiveNav(t)}
              onToast={showToast}
            />
          )}

          {activeNav === 'profile' && (
            <ProfileView
              profileUid={selectedProfileUid || profile.uid}
              currentUser={profile}
              isAdmin={isAdmin}
              onOpenProfile={openProfile}
              onOpenChat={openChat}
              onToast={showToast}
            />
          )}

          {activeNav === 'settings' && <SettingsView onToast={showToast} />}

          {activeNav === 'admin' && isAdmin && <AdminDashboard onToast={showToast} />}
        </main>

        {/* Right Sidebar: Contacts & Suggestions (Desktop) */}
        {activeNav !== 'messenger' && activeNav !== 'admin' && (
          <aside className="hidden lg:block lg:col-span-3 sticky top-[76px] space-y-4">
            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-[#65676B] dark:text-[#B0B3B8]">
                Contacts
              </h3>
              {contacts.length === 0 ? (
                <p className="text-xs text-[#65676B]">
                  Invite others to sign in to chat and connect here.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {contacts.slice(0, 8).map((u) => (
                    <div key={u.uid} className="flex items-center justify-between gap-2 p-1.5 rounded-lg hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]">
                      <button
                        type="button"
                        onClick={async () => {
                          const id = await getOrCreateDirectConversation(profile, u);
                          openChat(id);
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        <Avatar name={u.displayName} src={u.avatarUrl} size="sm" online={u.isOnline} />
                        <span className="text-xs font-semibold truncate">{u.displayName}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Add ${u.displayName}`}
                        onClick={async () => {
                          try {
                            await sendFriendRequest(profile, u);
                            showToast(`Friend request sent to ${u.displayName}.`);
                          } catch (err) {
                            showToast(formatReadableError(err));
                          }
                        }}
                        className="p-1.5 rounded-full text-[#1877F2] hover:bg-[#1877F2]/10"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-[#65676B] dark:text-[#B0B3B8]">
                Trending topics
              </h3>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                {['#design', '#morningcoffee', '#hiking', '#travel', '#photography'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleSearchTag(tag)}
                    className="font-semibold text-[#1877F2] hover:underline"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white dark:bg-[#242526] border-t border-slate-200 dark:border-[#3A3B3C] grid grid-cols-5">
        {([
          { id: 'feed', label: 'Feed', icon: Home },
          { id: 'friends', label: 'Friends', icon: Users },
          { id: 'reels', label: 'Reels', icon: Film },
          { id: 'messenger', label: 'Chat', icon: MessageCircle },
          { id: 'profile', label: 'Profile', icon: User },
        ] as { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[]).map(
          ({ id, label, icon: Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'profile') openProfile(profile.uid);
                  else setActiveNav(id);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                  active ? 'text-[#1877F2]' : 'text-[#65676B] dark:text-[#B0B3B8]'
                }`}
              >
                <Icon className="w-5 h-5" />
                {label}
              </button>
            );
          },
        )}
      </nav>

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-18 md:bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-[#050505] dark:bg-white text-white dark:text-[#050505] text-xs font-semibold shadow-lg animate-pop-in max-w-[90vw] text-center"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SocialConnectShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
