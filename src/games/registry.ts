import type { GameId } from '../shared/types';
import type { GameModule } from './types';
import { tambola } from './tambola/engine';
import { emoji } from './emoji/engine';
import { quiz } from './quiz/engine';
import { filmy } from './filmy/engine';
import { bust } from './bust/engine';
import { blur } from './blur/engine';
import { ludo } from './ludo/engine';

export const MODULES: Record<GameId, GameModule> = { tambola, emoji, quiz, filmy, bust, blur, ludo };

export interface SettingOption {
  key: string;
  label: string;
  choices: { value: any; label: string }[];
}

export interface GameMeta {
  id: GameId;
  title: string;
  tagline: string;
  icon: string;
  accent: string;
  rules: string[];
  options: SettingOption[];
  minutes: string;
}

export const GAME_META: Record<GameId, GameMeta> = {
  tambola: {
    id: 'tambola',
    title: 'Tambola Night',
    tagline: 'Housie on the big screen — tickets on your phone!',
    icon: '🎟️',
    accent: '#ffd23f',
    minutes: '12–15 min',
    rules: [
      'Your ticket is on your phone — tap numbers as they’re called',
      'Claim Early Five, the three Lines, Four Corners and Full House',
      'False claim = BOGEY 🚨 and 3 numbers in jail',
      'For kids: turn on “Auto-mark”',
    ],
    options: [
      {
        key: 'speed',
        label: 'Speed',
        choices: [
          { value: 'slow', label: '🐢 Relaxed' },
          { value: 'normal', label: '🚶 Normal' },
          { value: 'fast', label: '🚀 Fast' },
        ],
      },
      {
        key: 'tickets',
        label: 'Tickets',
        choices: [
          { value: 1, label: '1 ticket' },
          { value: 2, label: '2 tickets' },
        ],
      },
      {
        key: 'host',
        label: 'Host speaks',
        choices: [
          { value: 'en', label: '🗣️ English' },
          { value: 'hi', label: '🗣️ Hindi' },
        ],
      },
    ],
  },
  emoji: {
    id: 'emoji',
    title: 'Emoji Movie',
    tagline: 'Guess the film from the emojis!',
    icon: '🎬',
    accent: '#ff4d8d',
    minutes: '8–10 min',
    rules: [
      'Emojis appear on the TV one by one — guess the movie',
      'Lock in early for more points',
      'Wrong answer = zero, so think before you tap!',
      '💡 2 hints per game — but they halve your points',
    ],
    options: [
      {
        key: 'cat',
        label: 'Movies',
        choices: [
          { value: 'mix', label: '🍿 Mix' },
          { value: 'bolly', label: '🎥 Bollywood only' },
          { value: 'kids', label: '🧸 Kids & Hollywood' },
        ],
      },
      {
        key: 'rounds',
        label: 'Questions',
        choices: [
          { value: 8, label: '8' },
          { value: 12, label: '12' },
          { value: 16, label: '16' },
        ],
      },
    ],
  },
  filmy: {
    id: 'filmy',
    title: 'Filmy Dialogues',
    tagline: 'Hear the dialogue, name the film!',
    icon: '🎙️',
    accent: '#c77dff',
    minutes: '8–10 min',
    rules: [
      '🔊 The TV plays a famous film dialogue — which movie is it?',
      'Missed it? It plays once more, with subtitles',
      '🎵 Song rounds: which film is the song from?',
      'Lock in early for more points · 💡 2 hints per game',
    ],
    options: [
      {
        key: 'mode',
        label: 'Rounds',
        choices: [
          { value: 'mix', label: '🍿 Mix' },
          { value: 'dialogues', label: '🎙️ Dialogues only' },
          { value: 'songs', label: '🎵 Songs only' },
        ],
      },
      {
        key: 'rounds',
        label: 'Questions',
        choices: [
          { value: 8, label: '8' },
          { value: 12, label: '12' },
          { value: 16, label: '16' },
        ],
      },
    ],
  },
  quiz: {
    id: 'quiz',
    title: '90s Kids Quiz',
    tagline: 'From Doordarshan to dial-up',
    icon: '📼',
    accent: '#4cc9f0',
    minutes: '8–10 min',
    rules: [
      'Questions on the TV, answers on your phone',
      'Faster correct answers = more points, plus streak bonuses 🔥',
      'True or False, and Guess the Year — the closer, the more points',
      'Last 2 questions: DOUBLE POINTS 💥',
    ],
    options: [
      {
        key: 'rounds',
        label: 'Questions',
        choices: [
          { value: 8, label: '8' },
          { value: 12, label: '12' },
          { value: 16, label: '16' },
        ],
      },
    ],
  },
  bust: {
    id: 'bust',
    title: 'Bank or Bust',
    tagline: 'Flip, bank or bust — collect 7 different numbers!',
    icon: '🃏',
    accent: '#06d6a0',
    minutes: '20–40 min',
    rules: [
      'Your turn: FLIP one card or BANK your points (cards 0–12)',
      'Flip a number you already have = BUST 💥 zero for the round',
      '7 different numbers = +15 and the round ends · bonus cards +2 to +10 · ×2',
      '🔒 locks a player in · 🎯 makes someone flip 3 · 🍀 saves you from a bust',
    ],
    options: [
      {
        key: 'target',
        label: 'Play to',
        choices: [
          { value: 100, label: '100 (quick)' },
          { value: 150, label: '150' },
          { value: 200, label: '200 (classic)' },
        ],
      },
      {
        key: 'speed',
        label: 'Thinking time',
        choices: [
          { value: 'slow', label: '🐢 25 sec' },
          { value: 'normal', label: '🚶 15 sec' },
          { value: 'fast', label: '🚀 10 sec' },
        ],
      },
      {
        key: 'voice',
        label: 'Host voice',
        choices: [
          { value: 'on', label: '🎙️ On' },
          { value: 'off', label: '🔇 Off' },
        ],
      },
    ],
  },
  blur: {
    id: 'blur',
    title: 'Picture Abhi Baaki Hai',
    tagline: 'A pixelated movie still, revealed bit by bit — name the film!',
    icon: '🖼️',
    accent: '#ff9f1c',
    minutes: '15–20 min',
    rules: [
      'Teams take turns with a pixelated Bollywood movie still on the TV',
      'On your turn, tell the Quizmaster (the Captain) the film — or ask to reveal more',
      'Each reveal makes it clearer but worth less: 10, 8, 6, 4, then 2 points',
      'Guess wrong and the other team takes over the same picture',
    ],
    options: [
      {
        key: 'rounds',
        label: 'Pictures',
        choices: [
          { value: 10, label: '10' },
          { value: 15, label: '15' },
          { value: 20, label: '20' },
        ],
      },
      {
        key: 'era',
        label: 'Movies',
        choices: [
          { value: 'mix', label: '🍿 Mix' },
          { value: 'old', label: '🎞️ 90s & classics' },
          { value: 'new', label: '🎬 2000 and later' },
        ],
      },
    ],
  },
  ludo: {
    id: 'ludo',
    title: 'Ludo',
    tagline: 'The classic board game, in teams — roll the dice on your phone!',
    icon: '🎲',
    accent: '#ff4d5e',
    minutes: '15–40 min',
    rules: [
      'Colour teams take turns; your team’s roller rolls on their phone',
      'A 6 brings a token out and rolls again · three 6s in a row end the turn',
      'Land on another colour to send it back to base · ⭐ and start squares are safe',
      'Exact roll to get home · first team with every token home wins',
    ],
    options: [
      {
        key: 'tokens',
        label: 'Length',
        choices: [
          { value: 2, label: '⚡ Quick (2 tokens)' },
          { value: 4, label: '🎲 Classic (4 tokens)' },
        ],
      },
      {
        key: 'teams',
        label: 'Teams',
        choices: [
          { value: 'auto', label: 'Auto' },
          { value: 2, label: '2' },
          { value: 3, label: '3' },
          { value: 4, label: '4' },
        ],
      },
    ],
  },
};

export const GAME_ORDER: GameId[] = ['tambola', 'emoji', 'filmy', 'blur', 'quiz', 'bust', 'ludo'];
