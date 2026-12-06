// The Bank or Bust host: an original, upbeat American game-show host (no impression of anyone real).
// Lines never use names (guests type those at the party), so they can be recorded ahead of time
// with scripts/gen-audio.mjs into public/audio/bust. Voice keys look like 'bb:bust'; each key is a
// pool and a random take plays (files 'bust-1', 'bust-2', …).

export const BB = 'bb:';

export const BUST_LINES: Record<string, string[]> = {
  start: [
    'Welcome to Bank or Bust! Flip cards and add them up. Bank your points before you bust, because flip the same number twice, and you lose it all! Let’s play!',
  ],
  turn: [
    'You’re up! Step into the spotlight!',
    'Next contestant, come on down! Let’s flip some cards!',
    'Your turn! How lucky are you feeling tonight?',
    'Alright, the deck is ready. Let’s see what you’ve got!',
    'Here we go! Eyes on the screen, everybody!',
    'New player, new luck! Let’s do this!',
    'Okay, hotshot, show us how it’s done!',
    'Your moment has arrived. Let’s flip!',
  ],
  n1: ['One!', 'A lonely little one.'],
  n2: ['Two!', 'It’s a two.'],
  n3: ['Three!', 'A three!'],
  n4: ['Four!', 'It’s a four.'],
  n5: ['Five!', 'High five! It’s a five.'],
  n6: ['Six!', 'It’s a six.'],
  n7: ['Seven!', 'Lucky seven!'],
  n8: ['Eight!', 'It’s an eight!'],
  n9: ['Nine!', 'Ooh, a nine!'],
  n10: ['Ten!', 'A big, beautiful ten!'],
  star: ['A star! Five bonus points!', 'Gold star for you! Plus five!'],
  charm: ['A lucky clover! That saves you from one bust.', 'Four-leaf clover! You’ve got a safety net.'],
  fire: ['Fire card! Your points are doubled!', 'You’re on fire! Double points!'],
  spare: ['Another one? We’ll make that five bonus points!'],
  saved: ['Whoa! That was a double, but the clover saved you!', 'Phew! Lucky clover to the rescue!', 'Saved! The clover takes the hit!'],
  bust: [
    'Oh no! That’s a double! Bust!',
    'Kaboom! Busted!',
    'Ouch! Same number twice. Bust!',
    'Noooo! The deck strikes again. Bust!',
    'Bust! Better luck next round.',
    'Oh, that hurts! Busted!',
  ],
  ask: ['Bank it, or flip again?', 'What’s it gonna be? Bank or flip?', 'Feeling lucky?', 'Do you dare flip another?', 'Decisions, decisions…'],
  risky: [
    'Ooh, it’s getting risky now…',
    'The pressure is on! Are you sure about this?',
    'Careful! The odds are not on your side.',
    'My palms are sweating, and I’m not even playing!',
  ],
  crowdflip: ['The crowd wants you to flip!', 'Listen to them! They’re telling you to flip!'],
  crowdbank: ['The crowd says bank it!', 'Everybody’s yelling bank! Will you listen?'],
  bank: ['Banked! Smart move.', 'Cha-ching! Those points are safe.', 'Money in the bank!', 'Playing it safe. I respect that.', 'Banked and locked in!'],
  bigbank: ['What a turn! That’s a monster bank!', 'Huge! Those points are safe and sound!', 'Now that’s how you push your luck!'],
  straight: ['And that’s a straight! Bonus points!', 'Numbers in a row! Straight bonus!'],
  timeout: ['Time’s up! We’ll bank that for you.', 'Tick tock! Too slow, so we banked it for you.'],
  round: ['That’s the end of the round! Let’s check the scoreboard.', 'Round complete! Here’s how everyone stands.'],
  nextround: ['New round! The lowest score goes first.', 'Here comes the next round! Trailing players, this is your chance!'],
  lastround: ['Final round! Lowest score goes first, and the leader goes last.', 'Last round, everybody! It’s now or never!'],
  winner: ['And the champion of Bank or Bust is… take a bow!', 'We have a winner! What a game, everybody!'],
};

/** Text of a recorded clip: 'bust-3' is the third bust line. */
export function bustClipText(file: string): string {
  const dash = file.lastIndexOf('-');
  const pool = dash > 0 ? BUST_LINES[file.slice(0, dash)] : undefined;
  return (pool && pool[Number(file.slice(dash + 1)) - 1]) || '';
}
