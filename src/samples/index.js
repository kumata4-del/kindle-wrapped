import { makeLibrary } from './library.js';
import night from './night.js';
import think from './think.js';
import slow from './slow.js';

export const SAMPLES = [
  { id: 'night', name: ['深夜の', 'ミステリー＆', 'SF偏愛家'], books: 420, years: 4, load: () => makeLibrary(night) },
  { id: 'think', name: ['ビジネス×哲学の', '知的好奇心', 'モンスター'], books: 1280, years: 6, load: () => makeLibrary(think) },
  { id: 'slow', name: ['のんびり', '小説・', 'エッセイ派'], books: 185, years: 3, load: () => makeLibrary(slow) },
];
