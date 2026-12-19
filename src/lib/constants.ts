import type { ReactionType } from '../types/social';

export const ADMIN_EMAIL = 'akshaysharma202728@gmail.com';

// Generated photorealistic assets from this session
export const ASSETS = {
  coverHeroSunset: '/src/assets/images/cover_hero_sunset_1797675072505.jpg',
  postCoffeeStudio: '/src/assets/images/post_coffee_studio_1797675073889.jpg',
  postMountainTrail: '/src/assets/images/post_mountain_trail_1797675074832.jpg',
  storyTokyoStreet: '/src/assets/images/story_tokyo_street_1797675073355.jpg',
  storyCoastalMorning: '/src/assets/images/story_coastal_morning_1797675072525.jpg',
  pageDesignStudio: '/src/assets/images/page_design_studio_1797675073773.jpg',
} as const;

export const REACTION_META: Record<
  ReactionType,
  { label: string; emoji: string; colorClass: string; bgClass: string }
> = {
  like: { label: 'Like', emoji: '👍', colorClass: 'text-[#1877F2]', bgClass: 'bg-[#1877F2]' },
  love: { label: 'Love', emoji: '❤️', colorClass: 'text-[#E11D48]', bgClass: 'bg-[#E11D48]' },
  haha: { label: 'Haha', emoji: '😂', colorClass: 'text-[#D97706]', bgClass: 'bg-[#D97706]' },
  wow: { label: 'Wow', emoji: '😮', colorClass: 'text-[#D97706]', bgClass: 'bg-[#D97706]' },
  sad: { label: 'Sad', emoji: '😢', colorClass: 'text-[#D97706]', bgClass: 'bg-[#D97706]' },
  angry: { label: 'Angry', emoji: '😡', colorClass: 'text-[#EA580C]', bgClass: 'bg-[#EA580C]' },
};

export const REACTION_ORDER: ReactionType[] = ['like', 'love', 'haha', 'wow', 'sad', 'angry'];

export const QUICK_EMOJIS = ['😊', '😂', '❤️', '🔥', '👏', '🎉', '😍', '🙏', '✨', '👍', '🥳', '💯', '🚀', '☕', '📸', '💡'];

export const STICKERS = [
  { id: 'wave', emoji: '👋', label: 'Say hi!' },
  { id: 'cheers', emoji: '🥂', label: 'Cheers!' },
  { id: 'bravo', emoji: '👏', label: 'Well done' },
  { id: 'love', emoji: '💖', label: 'Sending love' },
  { id: 'coffee', emoji: '☕', label: 'Coffee break' },
  { id: 'rocket', emoji: '🚀', label: 'Let’s go!' },
];

export const STORY_BG_COLORS = [
  'linear-gradient(135deg, #1877F2 0%, #0B4A9E 100%)',
  'linear-gradient(135deg, #0F172A 0%, #334155 100%)',
  'linear-gradient(135deg, #059669 0%, #0D9488 100%)',
  'linear-gradient(135deg, #DC2626 0%, #EA580C 100%)',
  'linear-gradient(135deg, #1D4ED8 0%, #4F46E5 100%)',
];

export const GROUP_CATEGORIES = [
  'Technology',
  'Design & Art',
  'Travel & Outdoors',
  'Photography',
  'Food & Coffee',
  'Fitness & Wellness',
  'Music & Culture',
  'Community',
];

export const PAGE_CATEGORIES = [
  'Design Studio',
  'Local Business',
  'Media & News',
  'Community Org',
  'Creator',
  'Technology',
  'Hospitality',
  'Education',
];

export const REPORT_REASONS = [
  'Spam or misleading',
  'Harassment or bullying',
  'Hate speech or violence',
  'Inappropriate content',
  'Impersonation or fake account',
  'Privacy violation',
];

// Blueprint validation bounds (synchronized with firebase-blueprint.json)
export const LIMITS = {
  displayName: 80,
  username: 40,
  bio: 300,
  location: 100,
  education: 120,
  work: 120,
  relationshipStatus: 40,
  postContent: 5000,
  commentContent: 2000,
  storyCaption: 300,
  reelCaption: 500,
  groupName: 80,
  groupDescription: 600,
  pageName: 80,
  pageDescription: 600,
  messageContent: 3000,
  reportDetails: 1000,
  avatarDataUrl: 170000,
  coverDataUrl: 230000,
};
