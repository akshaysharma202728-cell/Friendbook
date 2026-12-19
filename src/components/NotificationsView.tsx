import React from 'react';
import { deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { formatDistanceToNow } from 'date-fns';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { db } from '../lib/firebase';
import { Avatar } from './ui/Avatar';
import type { AppNotification } from '../types/social';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onOpenTarget: (n: AppNotification) => void;
  onToast: (msg: string) => void;
}

export function NotificationsView({ notifications, onOpenTarget, onToast }: NotificationsViewProps) {
  const unread = notifications.filter((n) => !n.read);

  const handleMarkAllRead = async () => {
    try {
      await Promise.all(
        unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true })),
      );
      onToast('All notifications marked as read.');
    } catch {
      onToast('Could not mark notifications as read.');
    }
  };

  return (
    <div className="bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 dark:border-[#3A3B3C] flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">Notifications</h2>
          <p className="text-xs text-[#65676B] tabular-nums">
            {unread.length} unread · {notifications.length} total
          </p>
        </div>
        {unread.length > 0 && (
          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-slate-200 text-xs font-semibold text-[#1877F2] whitespace-nowrap"
          >
            <CheckCheck className="w-4 h-4" />
            Mark all read
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="p-10 text-center">
          <Bell className="w-9 h-9 text-[#65676B] mx-auto mb-2.5" />
          <p className="text-sm font-semibold">You are all caught up</p>
          <p className="text-xs text-[#65676B] mt-1">
            Friend requests, reactions, comments, mentions, and messages appear here in real time.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-[#3A3B3C]">
          {notifications.map((n) => (
            <div
              key={n.id}
              className={`flex items-start justify-between gap-3 px-5 py-3.5 transition-colors ${
                n.read ? '' : 'bg-[#1877F2]/5 dark:bg-[#1877F2]/10'
              }`}
            >
              <button
                type="button"
                onClick={async () => {
                  if (!n.read) {
                    updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {});
                  }
                  onOpenTarget(n);
                }}
                className="flex items-start gap-3 flex-1 min-w-0 text-left"
              >
                <Avatar name={n.senderName} src={n.senderAvatar} size="md" />
                <div className="min-w-0">
                  <p className="text-sm text-[#050505] dark:text-[#E4E6EB] leading-snug">
                    {n.message}
                  </p>
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] mt-1">
                    {n.createdAt
                      ? formatDistanceToNow(n.createdAt.toDate(), { addSuffix: true })
                      : 'Just now'}{' '}
                    · {n.type.replace('_', ' ')}
                  </p>
                </div>
              </button>
              <button
                type="button"
                aria-label="Delete notification"
                onClick={async () => {
                  await deleteDoc(doc(db, 'notifications', n.id));
                  onToast('Notification deleted.');
                }}
                className="p-2 rounded-full text-[#65676B] hover:text-[#E11D48] hover:bg-[#F0F2F5] dark:hover:bg-[#3A3B3C]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
