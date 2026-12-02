export const CATEGORY = { HIGH: 0, PAIR: 1, COLOR: 2, SEQ: 3, PURE_SEQ: 4, TRAIL: 5 };
const NAMES = ['High Card', 'Pair', 'Color', 'Sequence', 'Pure Sequence', 'Trail'];
/** Hand names, weakest first. */
export const HAND_NAMES = NAMES;

/** Sequence strength: A-K-Q highest (16), A-2-3 second (15), else top card. null if not a sequence. */
function sequenceKey(desc) {
  const [a, b, c] = desc;
  if (a === 14 && b === 3 && c === 2) return 15;
  if (a - 1 === b && b - 1 === c) return a === 14 ? 16 : a;
  return null;
}

export function evaluate(cards) {
  const desc = cards.map((c) => c.r).sort((x, y) => y - x);
  const flush = cards.every((c) => c.s === cards[0].s);
  const seq = sequenceKey(desc);
  let cat;
  let key;
  if (desc[0] === desc[2]) {
    cat = CATEGORY.TRAIL;
    key = [desc[0]];
  } else if (seq !== null) {
    cat = flush ? CATEGORY.PURE_SEQ : CATEGORY.SEQ;
    key = [seq];
  } else if (flush) {
    cat = CATEGORY.COLOR;
    key = desc;
  } else if (desc[0] === desc[1] || desc[1] === desc[2]) {
    cat = CATEGORY.PAIR;
    const pair = desc[1];
    key = [pair, desc[0] === pair ? desc[2] : desc[0]];
  } else {
    cat = CATEGORY.HIGH;
    key = desc;
  }
  return { cat, name: NAMES[cat], key };
}

export function compareHands(a, b) {
  const ea = evaluate(a);
  const eb = evaluate(b);
  if (ea.cat !== eb.cat) return ea.cat > eb.cat ? 1 : -1;
  for (let i = 0; i < ea.key.length; i++) {
    if (ea.key[i] !== eb.key[i]) return ea.key[i] > eb.key[i] ? 1 : -1;
  }
  return 0;
}
