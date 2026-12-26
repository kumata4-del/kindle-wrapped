import { makeLibrary } from './library.js';
import night from './night.js';
import think from './think.js';
import slow from './slow.js';

export const SAMPLES = [
  { id: 'night', name: ['深夜の', 'ミステリー＆', 'SF偏愛家'], load: () => makeLibrary(night) },
  { id: 'think', name: ['ビジネス×哲学の', '知的好奇心', 'モンスター'], load: () => makeLibrary(think) },
  { id: 'slow', name: ['のんびり', '小説・', 'エッセイ派'], load: () => makeLibrary(slow) },
];
