import { Flame, Heart, Laugh, Music2, ThumbsUp } from 'lucide-react';

export const REACTIONS = [
  { id: 'heart', label: 'Love', Icon: Heart, color: '#E50914' },
  { id: 'flame', label: 'Fire', Icon: Flame, color: '#f97316' },
  { id: 'laugh', label: 'Haha', Icon: Laugh, color: '#f5c518' },
  { id: 'music', label: 'Vibe', Icon: Music2, color: '#38bdf8' },
  { id: 'thumbsup', label: 'Like', Icon: ThumbsUp, color: '#46d369' },
];

export const REACTION_MAP = Object.fromEntries(REACTIONS.map((item) => [item.id, item]));
export const EMPTY_REACTION_COUNTS = { heart: 0, flame: 0, laugh: 0, music: 0, thumbsup: 0 };
