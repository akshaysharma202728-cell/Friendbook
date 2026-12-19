import type { Timestamp } from 'firebase/firestore';

export type ReactionType = 'like' | 'love' | 'haha' | 'wow' | 'sad' | 'angry';
export type VisibilityType = 'public' | 'friends' | 'private';
export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'suspended' | 'banned';
export type NavSection =
  | 'feed'
  | 'friends'
  | 'messenger'
  | 'reels'
  | 'groups'
  | 'pages'
  | 'saved'
  | 'notifications'
  | 'search'
  | 'profile'
  | 'settings'
  | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  username: string;
  bio?: string;
  location?: string;
  education?: string;
  work?: string;
  relationshipStatus?: string;
  avatarUrl?: string;
  coverUrl?: string;
  isPrivate: boolean;
  isOnline?: boolean;
  twoFactorEnabled?: boolean;
  role: UserRole;
  status: UserStatus;
  friendsCount?: number;
  followersCount?: number;
  followingCount?: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface UserPrivateInfo {
  uid: string;
  email?: string;
  phone?: string;
  privacyFeedDefault?: VisibilityType;
  storyPrivacy?: 'public' | 'friends';
  updatedAt?: Timestamp;
}

export interface FriendEdge {
  friendUid: string;
  displayName: string;
  avatarUrl?: string;
  createdAt?: Timestamp;
}

export interface BlockedUser {
  blockedUid: string;
  displayName: string;
  createdAt?: Timestamp;
}

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  fromName: string;
  fromAvatar?: string;
  toName: string;
  toAvatar?: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  mediaUrl?: string;
  mediaType: 'none' | 'image' | 'video';
  visibility: VisibilityType;
  groupId?: string;
  groupName?: string;
  pageId?: string;
  pageName?: string;
  isAnnouncement?: boolean;
  hashtags?: string[];
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  sharedFromPostId?: string;
  sharedFromAuthorName?: string;
  sharedFromContent?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PostReaction {
  userId: string;
  userName: string;
  type: ReactionType;
  createdAt?: Timestamp;
}

export interface CommentItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  parentCommentId?: string;
  likesCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Story {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  mediaUrl?: string;
  mediaType: 'image' | 'video' | 'text';
  caption?: string;
  bgColor?: string;
  visibility: 'public' | 'friends';
  reactionsCount: number;
  createdAt?: Timestamp;
  expiresAt?: Timestamp;
}

export interface StoryReply {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt?: Timestamp;
}

export interface Reel {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  caption: string;
  hashtags?: string[];
  visibility: 'public' | 'friends';
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  savesCount: number;
  createdAt?: Timestamp;
}

export interface ReelComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  content: string;
  createdAt?: Timestamp;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  category: string;
  coverUrl?: string;
  privacy: 'public' | 'private';
  creatorId: string;
  membersCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GroupMember {
  userId: string;
  userName: string;
  userAvatar?: string;
  role: 'admin' | 'moderator' | 'member';
  status: 'approved' | 'pending';
  joinedAt?: Timestamp;
}

export interface SocialPage {
  id: string;
  name: string;
  category: string;
  description: string;
  avatarUrl?: string;
  coverUrl?: string;
  ownerId: string;
  status: 'active' | 'suspended';
  followersCount: number;
  viewsCount: number;
  engagementCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Conversation {
  id: string;
  type: 'direct' | 'group';
  name?: string;
  participantIds: string[];
  participantLabels?: Record<string, string>;
  lastMessage?: string;
  lastSenderId?: string;
  typingUserIds?: string[];
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  type: 'text' | 'image' | 'video' | 'document' | 'voice' | 'sticker';
  content: string;
  mediaUrl?: string;
  fileName?: string;
  durationSec?: number;
  reactionEmoji?: string;
  readByIds: string[];
  deleted: boolean;
  createdAt?: Timestamp;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  senderAvatar?: string;
  type:
    | 'friend_request'
    | 'friend_accept'
    | 'reaction'
    | 'comment'
    | 'reply'
    | 'message'
    | 'mention'
    | 'group'
    | 'page'
    | 'share'
    | 'story_reply';
  message: string;
  targetId?: string;
  targetType?: string;
  read: boolean;
  createdAt?: Timestamp;
}

export interface ModerationReport {
  id: string;
  reporterId: string;
  reporterName: string;
  targetType: 'user' | 'post' | 'comment' | 'group' | 'page' | 'reel';
  targetId: string;
  reason: string;
  details?: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}
