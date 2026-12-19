import React, { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { Ban, CheckCircle2, Flag, ShieldAlert, Trash2 } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { db, formatReadableError } from '../lib/firebase';
import { Avatar } from './ui/Avatar';
import type { Group, ModerationReport, Post, SocialPage, UserProfile } from '../types/social';

interface AdminDashboardProps {
  onToast: (msg: string) => void;
}

export function AdminDashboard({ onToast }: AdminDashboardProps) {
  const [tab, setTab] = useState<'overview' | 'users' | 'posts' | 'reports' | 'communities'>('overview');
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<Post[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [pages, setPages] = useState<SocialPage[]>([]);

  useEffect(() => {
    const unsubUsers = onSnapshot(query(collection(db, 'users'), limit(100)), (s) =>
      setUsers(s.docs.map((d) => d.data() as UserProfile)),
    );
    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(60)),
      (s) => setPosts(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Post)),
    );
    const unsubReports = onSnapshot(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(60)),
      (s) => setReports(s.docs.map((d) => ({ id: d.id, ...d.data() }) as ModerationReport)),
    );
    const unsubGroups = onSnapshot(query(collection(db, 'groups'), limit(50)), (s) =>
      setGroups(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Group)),
    );
    const unsubPages = onSnapshot(query(collection(db, 'pages'), limit(50)), (s) =>
      setPages(s.docs.map((d) => ({ id: d.id, ...d.data() }) as SocialPage)),
    );

    return () => {
      unsubUsers();
      unsubPosts();
      unsubReports();
      unsubGroups();
      unsubPages();
    };
  }, []);

  const chartData = [
    { name: 'Users', count: users.length },
    { name: 'Posts', count: posts.length },
    { name: 'Groups', count: groups.length },
    { name: 'Pages', count: pages.length },
    { name: 'Reports', count: reports.filter((r) => r.status === 'pending').length },
  ];

  const setUserStatus = async (uid: string, status: UserProfile['status']) => {
    try {
      await updateDoc(doc(db, 'users', uid), { status, updatedAt: serverTimestamp() });
      onToast(`Account updated to ${status}.`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  const setReportStatus = async (reportId: string, status: ModerationReport['status']) => {
    try {
      await updateDoc(doc(db, 'reports', reportId), { status, updatedAt: serverTimestamp() });
      onToast(`Report marked ${status}.`);
    } catch (err) {
      onToast(formatReadableError(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-[#1877F2]" />
          <div>
            <h2 className="font-display text-lg font-bold">Admin Dashboard</h2>
            <p className="text-xs text-[#65676B]">Moderate users, posts, communities, and review safety reports.</p>
          </div>
        </div>

        <div className="flex gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#18191A] overflow-x-auto">
          {([
            { id: 'overview', label: 'Analytics' },
            { id: 'users', label: `Users (${users.length})` },
            { id: 'posts', label: `Posts (${posts.length})` },
            { id: 'reports', label: `Reports (${reports.filter((r) => r.status === 'pending').length})` },
            { id: 'communities', label: `Groups & Pages` },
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

      {tab === 'overview' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
            {chartData.map((d) => (
              <div key={d.name} className="p-4 rounded-xl bg-[#F0F2F5] dark:bg-[#18191A]">
                <p className="text-xs text-[#65676B]">{d.name}</p>
                <p className="text-2xl font-bold font-mono mt-1">{d.count}</p>
              </div>
            ))}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#1877F2" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#3A3B3C] text-[#65676B]">
              <tr>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#3A3B3C]">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-[#F0F2F5]/50 dark:hover:bg-[#3A3B3C]/30">
                  <td className="px-4 py-3 flex items-center gap-2.5">
                    <Avatar name={u.displayName} src={u.avatarUrl} size="xs" />
                    <div>
                      <p className="font-semibold">{u.displayName}</p>
                      <p className="text-[11px] text-[#65676B]">@{u.username}</p>
                    </div>
                  </td>
                  <td className="px-4 py-3 capitalize">{u.role}</td>
                  <td className="px-4 py-3 capitalize font-medium">{u.status}</td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    {u.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => setUserStatus(u.uid, 'active')}
                        className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-semibold"
                      >
                        Restore
                      </button>
                    )}
                    {u.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => setUserStatus(u.uid, 'suspended')}
                        className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-semibold"
                      >
                        Suspend
                      </button>
                    )}
                    {u.status !== 'banned' && (
                      <button
                        type="button"
                        onClick={() => setUserStatus(u.uid, 'banned')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-100 text-red-700 font-semibold"
                      >
                        <Ban className="w-3 h-3" /> Ban
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'posts' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl divide-y divide-slate-100 dark:divide-[#3A3B3C]">
          {posts.map((p) => (
            <div key={p.id} className="p-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-bold">{p.authorName} · {p.visibility}</p>
                <p className="text-xs text-[#65676B] mt-1 line-clamp-2">{p.content || '(media post)'}</p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await deleteDoc(doc(db, 'posts', p.id));
                  onToast('Post removed by moderator.');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-[#E11D48] text-xs font-semibold shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && (
        <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl divide-y divide-slate-100 dark:divide-[#3A3B3C]">
          {reports.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#65676B]">
              <Flag className="w-7 h-7 mx-auto mb-2 opacity-60" />
              No moderation reports submitted.
            </div>
          ) : (
            reports.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold">
                    {r.targetType.toUpperCase()} report · {r.reason} · <span className="capitalize text-[#1877F2]">{r.status}</span>
                  </p>
                  <p className="text-xs text-[#65676B] mt-0.5">
                    By {r.reporterName}{r.details ? ` — ${r.details}` : ''}
                  </p>
                </div>
                {r.status === 'pending' && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setReportStatus(r.id, 'resolved')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => setReportStatus(r.id, 'dismissed')}
                      className="px-3 py-1.5 rounded-lg bg-[#E4E6EB] dark:bg-[#3A3B3C] text-xs font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'communities' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Groups ({groups.length})</h3>
            {groups.map((g) => (
              <div key={g.id} className="flex items-center justify-between text-xs py-1.5">
                <span className="font-medium truncate">{g.name} ({g.membersCount})</span>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, 'groups', g.id));
                    onToast('Group deleted.');
                  }}
                  className="text-[#E11D48] font-semibold hover:underline"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
          <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-4 space-y-2.5">
            <h3 className="text-sm font-bold">Pages ({pages.length})</h3>
            {pages.map((p) => (
              <div key={p.id} className="flex items-center justify-between text-xs py-1.5">
                <span className="font-medium truncate">{p.name} ({p.followersCount} followers)</span>
                <button
                  type="button"
                  onClick={async () => {
                    await updateDoc(doc(db, 'pages', p.id), {
                      status: p.status === 'active' ? 'suspended' : 'active',
                      updatedAt: serverTimestamp(),
                    });
                    onToast('Page status updated.');
                  }}
                  className="text-[#1877F2] font-semibold hover:underline"
                >
                  {p.status === 'active' ? 'Suspend' : 'Restore'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
