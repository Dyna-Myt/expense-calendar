/* Sample December 2026 entries (anonymized from an Obsidian spending note).
   Every spend stores paid + back; amount is the net (paid - back).
   Money back appears in green in the UI and is already deducted from spend totals.
   "received" lines are standalone income entries (green, not spend).
   Replace this file with your own rows, or remove the <script> tag in index.html.
*/
window.DECEMBER_SPENDING_DATA = [
  // 5th Dec
  { day: 5, note: 'train ticket', amount: 14.55, category: 'transport' },
  { day: 5, note: 'metro ticket', amount: 20, category: 'transport' },
  { day: 5, note: 'cafe', amount: 108.90, category: 'food', paid: 207.90, back: 99 },
  { day: 5, note: 'metro ticket', amount: 30, category: 'transport' },
  { day: 5, note: 'train ticket', amount: 14.55, category: 'transport' },
  { day: 5, note: 'cafe (pizza)', amount: 392, category: 'food' },
  // 6th Dec
  { day: 6, note: 'milk', amount: 52, category: 'food' },
  { day: 6, note: 'money credited', amount: 500, kind: 'received', category: 'other' },
  // 10 Dec
  { day: 10, note: 'auto', amount: 20, category: 'transport' },
  { day: 10, note: 'auto', amount: 50, category: 'transport' },
  { day: 10, note: 'snacks', amount: 10, category: 'food' },
  // 17 Dec
  { day: 17, note: 'auto', amount: 25, category: 'transport' },
  { day: 17, note: 'train ticket', amount: 14.55, category: 'transport' },
  { day: 17, note: 'cafe', amount: 90, category: 'food' },
  { day: 17, note: 'train ticket', amount: 9.70, category: 'transport' },
  { day: 17, note: 'income credited', amount: 3000, kind: 'received', category: 'other' },
  // 18 Dec
  { day: 18, note: 'income credited', amount: 5000, kind: 'received', category: 'other' },
  { day: 18, note: 'dessert', amount: 100, category: 'food' },
  { day: 18, note: 'auto', amount: 50, category: 'transport' },
  { day: 18, note: 'milk', amount: 26, category: 'food' },
  // 19 Dec
  { day: 19, note: 'fruit', amount: 50, category: 'food' },
  { day: 19, note: 'snacks', amount: 15, category: 'food' },
  // 20 Dec
  { day: 20, note: 'snacks', amount: 63, category: 'food' },
  // 21 Dec
  { day: 21, note: 'milk', amount: 32, category: 'food' },
  // 22 Dec
  { day: 22, note: 'auto', amount: 20, category: 'transport' },
  { day: 22, note: 'snacks', amount: 18, category: 'food' },
  // 23 Dec
  { day: 23, note: 'auto', amount: 25, category: 'transport' },
  { day: 23, note: 'milk', amount: 52, category: 'food' }
];
