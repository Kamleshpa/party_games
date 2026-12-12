// The Bank or Bust host: an original, upbeat American game-show host (no impression of anyone real).
// Lines never use names (guests type those at the party), so they can be recorded ahead of time
// with scripts/gen-audio.mjs into public/audio/bust. Voice keys look like 'bb:bust'; each key is a
// pool and a random take plays (files 'bust-1', 'bust-2', …).

export const BB = 'bb:';

export const BUST_LINES: Record<string, string[]> = {
  start: [
    'Welcome to Bank or Bust! On your turn, flip a card or bank your points. Flip a number you already have, and you bust! Collect seven different numbers for a fifteen point bonus. Let’s play!',
  ],
  deal: ['Shuffle up and deal! Everybody gets a card.', 'Here we go! Let’s deal everyone in.'],
  nextround: ['New round! Fresh deck, fresh luck. Let’s deal!', 'Here comes another round! Anyone can still catch up!'],
  n0: ['Zero!', 'A big fat zero!'],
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
  n11: ['Eleven!', 'It’s an eleven!'],
  n12: ['Twelve!', 'A whole dozen! Twelve!'],
  p2: ['Plus two! A little bonus.'],
  p4: ['Plus four! Nice bonus!'],
  p6: ['Plus six! I like it!'],
  p8: ['Plus eight! Big bonus!'],
  p10: ['Plus ten! What a bonus card!'],
  x2: ['Times two! Your numbers are doubled!', 'Double trouble! Times two!'],
  charm: ['A lucky clover! That saves you from one bust.', 'Four-leaf clover! You’ve got a safety net.'],
  saved: ['Whoa! That was a double, but the clover saved you!', 'Phew! Lucky clover to the rescue!', 'Saved! The clover takes the hit!'],
  bust: [
    'Oh no! That’s a double! Bust!',
    'Kaboom! Busted!',
    'Ouch! Same number twice. Bust!',
    'Noooo! The deck strikes again. Bust!',
    'Bust! Better luck next round.',
    'Oh, that hurts! Busted!',
  ],
  seven: [
    'Seven different numbers! That’s a Lucky Seven! Fifteen bonus points, and the round is over!',
    'Lucky Seven! Unbelievable! Fifteen bonus points, and that ends the round!',
  ],
  lock: ['A Lock-In card! Pick a player to lock in.', 'Ooh, a Lock-In! Who’s getting locked?'],
  locked: ['Locked in! Those points are safe, but that’s the end of the round for you.', 'And just like that, you’re locked in!'],
  dare: ['A Triple Dare! Pick someone to flip three cards in a row!', 'It’s a Triple Dare! Who’s the lucky victim?'],
  dared: ['Three cards, no backing out! Here we go!', 'Brace yourself! Three cards coming right up!'],
  held: ['Hold that card! It gets played after the three cards are done.'],
  cloverpass: ['Another clover? You can only hold one, so pass it to a friend!'],
  cloverlost: ['Nobody can take that clover, so it goes on the discard pile.'],
  lastone: ['You’re the last one standing! Keep flipping, or bank it?', 'Everyone else is out. It’s all you now!'],
  ask: ['Bank it, or flip again?', 'What’s it gonna be? Bank or flip?', 'Feeling lucky?', 'Do you dare flip another?', 'Decisions, decisions…'],
  risky: [
    'Ooh, it’s getting risky now…',
    'The pressure is on! Are you sure about this?',
    'Careful! The odds are not on your side.',
    'My palms are sweating, and I’m not even playing!',
  ],
  crowdflip: ['The crowd wants you to flip!', 'Listen to them! They’re telling you to flip!'],
  crowdbank: ['The crowd says bank it!', 'Everybody’s yelling bank! Will you listen?'],
  bank: ['Banked! Smart move.', 'Cha-ching! Those points are safe.', 'Money in the bank!', 'Playing it safe. I respect that.', 'Banked! Nice and safe.'],
  bigbank: ['What a round! That’s a monster bank!', 'Huge! Those points are safe and sound!', 'Now that’s how you push your luck!'],
  timeout: ['Time’s up! We’ll bank that for you.', 'Tick tock! Too slow, so we banked it for you.'],
  round: ['That’s the end of the round! Let’s check the scores.', 'Round over! Here’s how everyone stands.'],
  close: ['Somebody is getting close to the finish line!', 'We’re almost there, folks! One big round could win it!'],
  winner: ['And the champion of Bank or Bust is… take a bow!', 'We have a winner! What a game, everybody!'],
};

/** Text of a recorded clip: 'bust-3' is the third bust line. */
export function bustClipText(file: string): string {
  const dash = file.lastIndexOf('-');
  const pool = dash > 0 ? BUST_LINES[file.slice(0, dash)] : undefined;
  return (pool && pool[Number(file.slice(dash + 1)) - 1]) || '';
}
