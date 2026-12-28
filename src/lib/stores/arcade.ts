import { writable } from 'svelte/store';
import type { PlayerId } from './session';

export type ArcadeGameId =
  | 'kaptain'
  | 'lo-hi'
  | 'mastermind'
  | 'chopsticks'
  | 'firewall-auction'
  | 'drone-relay';

export type ArcadeState = {
  game: ArcadeGameId;
  status: 'menu' | 'waiting' | 'playing' | 'finished';
  participants: Record<PlayerId, boolean>;
  participantCount: number;
  players: Record<string, Record<string, any> & { name: string }>;
  winner: string | null;
  log: Array<{ id: string; message: string }>;
  [key: string]: any;
};

export const arcadeStates = writable<Partial<Record<ArcadeGameId, ArcadeState>>>({});
export const storyArcadeStates = writable<Partial<Record<ArcadeGameId, ArcadeState>>>({});
