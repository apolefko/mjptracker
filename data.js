/* ============================================================
   MJP Tracker — data
   Edit this file to update the checklist or dates.
   ============================================================ */

window.MJP = {
  // Due date: midnight US Eastern on Jan 29, 2027 (40w0d).
  due: '2027-01-29T00:00:00-05:00',

  // Checklist. Set done: true to check an item off.
  // `note` shows as a small pill next to the item.
  checklist: [
    { text: 'Baby shower',              done: true,  note: 'Thank you! 💙' },
    { text: 'Wash baby clothes',        done: true },
    { text: 'Prepare go bag',           done: false },
    { text: 'Install car seat',         done: false },
    { text: 'Assemble crib',            done: false },
    { text: 'Pick a pediatrician',      done: false },
    { text: 'Pre-register at hospital', done: false },
    { text: 'Stock freezer meals',      done: false }
  ],

  /* Average size by week of pregnancy.
     len = inches (crown-to-rump through wk 19, head-to-heel from wk 20)
     oz  = weight in ounces
     Figures are the commonly published averages (BabyCenter / Hadlock-based tables). */
  sizes: [
    { wk: 4,  name: 'Poppy seed',        emoji: '',    len: 0.04,  oz: 0 },
    { wk: 5,  name: 'Sesame seed',       emoji: '',    len: 0.08,  oz: 0 },
    { wk: 6,  name: 'Lentil',            emoji: '',    len: 0.25,  oz: 0 },
    { wk: 7,  name: 'Blueberry',         emoji: '🫐',  len: 0.51,  oz: 0 },
    { wk: 8,  name: 'Raspberry',         emoji: '',    len: 0.63,  oz: 0.04 },
    { wk: 9,  name: 'Cherry',            emoji: '🍒',  len: 0.90,  oz: 0.07 },
    { wk: 10, name: 'Strawberry',        emoji: '🍓',  len: 1.22,  oz: 0.14 },
    { wk: 11, name: 'Fig',               emoji: '',    len: 1.61,  oz: 0.25 },
    { wk: 12, name: 'Lime',              emoji: '',    len: 2.13,  oz: 0.49 },
    { wk: 13, name: 'Lemon',             emoji: '🍋',  len: 2.91,  oz: 0.81 },
    { wk: 14, name: 'Peach',             emoji: '🍑',  len: 3.42,  oz: 1.52 },
    { wk: 15, name: 'Apple',             emoji: '🍎',  len: 3.98,  oz: 2.47 },
    { wk: 16, name: 'Avocado',           emoji: '🥑',  len: 4.57,  oz: 3.53 },
    { wk: 17, name: 'Pear',              emoji: '🍐',  len: 5.12,  oz: 4.94 },
    { wk: 18, name: 'Bell pepper',       emoji: '🫑',  len: 5.59,  oz: 6.70 },
    { wk: 19, name: 'Mango',             emoji: '🥭',  len: 6.02,  oz: 8.47 },
    { wk: 20, name: 'Banana',            emoji: '🍌',  len: 10.08, oz: 10.58 },
    { wk: 21, name: 'Carrot',            emoji: '🥕',  len: 10.51, oz: 12.70 },
    { wk: 22, name: 'Papaya',            emoji: '',    len: 10.94, oz: 15.17 },
    { wk: 23, name: 'Grapefruit',        emoji: '',    len: 11.38, oz: 17.64 },
    { wk: 24, name: 'Ear of corn',       emoji: '🌽',  len: 11.81, oz: 21.16 },
    { wk: 25, name: 'Cauliflower',       emoji: '',    len: 13.62, oz: 23.37 },
    { wk: 26, name: 'Head of lettuce',   emoji: '🥬',  len: 14.02, oz: 26.90 },
    { wk: 27, name: 'Broccoli',          emoji: '🥦',  len: 14.41, oz: 30.86 },
    { wk: 28, name: 'Eggplant',          emoji: '🍆',  len: 14.80, oz: 35.49 },
    { wk: 29, name: 'Butternut squash',  emoji: '',    len: 15.20, oz: 40.57 },
    { wk: 30, name: 'Cabbage',           emoji: '',    len: 15.71, oz: 46.56 },
    { wk: 31, name: 'Coconut',           emoji: '🥥',  len: 16.18, oz: 52.91 },
    { wk: 32, name: 'Jicama',            emoji: '',    len: 16.69, oz: 59.96 },
    { wk: 33, name: 'Pineapple',         emoji: '🍍',  len: 17.20, oz: 67.69 },
    { wk: 34, name: 'Cantaloupe',        emoji: '🍈',  len: 17.72, oz: 75.71 },
    { wk: 35, name: 'Honeydew melon',    emoji: '🍈',  len: 18.19, oz: 84.00 },
    { wk: 36, name: 'Romaine lettuce',   emoji: '🥬',  len: 18.66, oz: 92.45 },
    { wk: 37, name: 'Swiss chard',       emoji: '',    len: 19.13, oz: 100.75 },
    { wk: 38, name: 'Leek',              emoji: '',    len: 19.61, oz: 108.78 },
    { wk: 39, name: 'Mini watermelon',   emoji: '🍉',  len: 19.96, oz: 116.05 },
    { wk: 40, name: 'Small pumpkin',     emoji: '🎃',  len: 20.16, oz: 122.08 },
    { wk: 41, name: 'Watermelon',        emoji: '🍉',  len: 20.35, oz: 129.95 },
    { wk: 42, name: 'Jackfruit',         emoji: '',    len: 20.28, oz: 129.98 }
  ]
};
