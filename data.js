/* ============================================================
   MJP Tracker — data
   Edit this file to update the checklist, dates or scan results.
   ============================================================ */

(function () {
  // Hadlock 1991 sonographic fetal-weight standard (Radiology 181:129-133):
  //   ln(EFW g) = 0.578 + 0.332·GA − 0.00354·GA²   (50th percentile)
  //   SD ≈ 12.7% of the mean, so a percentile p sits at mean × (1 + z(p) × 0.127).
  // Ultrasound percentiles (like MJP's 20-week scan) are usually reported on this standard.
  function hadlockGrams(wk) { return Math.exp(0.578 + 0.332 * wk - 0.00354 * wk * wk); }
  var G_PER_OZ = 28.3495;

  /* Size by week.
     len = average length in inches: crown-to-rump through wk 19, head-to-heel from wk 20.
     oz  = average weight in ounces (weeks 4–19 from the standard week-by-week charts;
           weeks 20–42 computed from the Hadlock 50th percentile below).
     by  = what the comparison matches: 'long' (length) or 'heavy' (weight).
     ref = the comparison object's own typical size, for the "why" line. */
  var sizes = [
    { wk: 4,  len: 0.04,  oz: 0,    by: 'long',  name: 'Poppy seed',          emoji: '',   ref: '~1 mm' },
    { wk: 5,  len: 0.08,  oz: 0,    by: 'long',  name: 'Sesame seed',         emoji: '',   ref: '~2–3 mm' },
    { wk: 6,  len: 0.25,  oz: 0,    by: 'long',  name: 'Lentil',              emoji: '',   ref: '~5–6 mm' },
    { wk: 7,  len: 0.51,  oz: 0,    by: 'long',  name: 'Blueberry',           emoji: '🫐', ref: '~1.3 cm' },
    { wk: 8,  len: 0.63,  oz: 0.04, by: 'long',  name: 'Kidney bean',         emoji: '🫘', ref: '~1.5 cm' },
    { wk: 9,  len: 0.90,  oz: 0.07, by: 'long',  name: 'Grape',               emoji: '🍇', ref: '~2.3 cm' },
    { wk: 10, len: 1.22,  oz: 0.14, by: 'long',  name: 'Strawberry',          emoji: '🍓', ref: '~3 cm' },
    { wk: 11, len: 1.61,  oz: 0.25, by: 'long',  name: 'Golf ball',           emoji: '⛳', ref: '4.3 cm across' },
    { wk: 12, len: 2.13,  oz: 0.49, by: 'long',  name: 'Lime',                emoji: '',   ref: '~5–6 cm' },
    { wk: 13, len: 2.91,  oz: 0.81, by: 'long',  name: 'Baseball',            emoji: '⚾', ref: '7.4 cm across' },
    { wk: 14, len: 3.42,  oz: 1.52, by: 'long',  name: 'Deck of cards',       emoji: '🃏', ref: '8.9 cm tall' },
    { wk: 15, len: 3.98,  oz: 2.47, by: 'long',  name: 'Softball',            emoji: '🥎', ref: '9.7 cm across' },
    { wk: 16, len: 4.57,  oz: 3.53, by: 'long',  name: 'Avocado',             emoji: '🥑', ref: '~11 cm' },
    { wk: 17, len: 5.12,  oz: 4.94, by: 'long',  name: 'Pear',                emoji: '🍐', ref: '~13 cm' },
    { wk: 18, len: 5.59,  oz: 6.70, by: 'long',  name: 'Sweet potato',        emoji: '🍠', ref: '~13–15 cm' },
    { wk: 19, len: 6.02,  oz: 8.47, by: 'long',  name: 'Smartphone',          emoji: '📱', ref: '~15 cm tall' },
    { wk: 20, len: 10.08, by: 'heavy', name: 'Can of soup',           emoji: '🥫', ref: '10.75 oz' },
    { wk: 21, len: 10.51, by: 'heavy', name: 'Football',              emoji: '🏈', ref: '14–15 oz' },
    { wk: 22, len: 10.94, by: 'heavy', name: 'Pound of butter',       emoji: '🧈', ref: '1 lb' },
    { wk: 23, len: 11.38, by: 'heavy', name: 'Basketball',            emoji: '🏀', ref: '1.25–1.4 lb' },
    { wk: 24, len: 11.81, by: 'heavy', name: 'Loaf of bread',         emoji: '🍞', ref: '1.5 lb' },
    { wk: 25, len: 13.62, by: 'heavy', name: 'Head of cauliflower',   emoji: '',   ref: '~1.5–2 lb' },
    { wk: 26, len: 14.02, by: 'heavy', name: 'Bag of rice',           emoji: '🍚', ref: '2 lb' },
    { wk: 27, len: 14.41, by: 'heavy', name: 'Liter of water',        emoji: '💧', ref: '2.2 lb' },
    { wk: 28, len: 14.80, by: 'heavy', name: 'F1 driver’s helmet',    emoji: '🏁', ref: '~1.25 kg / 2.75 lb' },
    { wk: 29, len: 15.20, by: 'heavy', name: 'Butternut squash',      emoji: '',   ref: '~2–4 lb' },
    { wk: 30, len: 15.71, by: 'heavy', name: 'Pineapple',             emoji: '🍍', ref: '~2–4 lb' },
    { wk: 31, len: 16.18, by: 'heavy', name: 'Bag of sugar',          emoji: '',   ref: '4 lb' },
    { wk: 32, len: 16.69, by: 'heavy', name: 'Chihuahua',             emoji: '🐕', ref: '~3–6 lb' },
    { wk: 33, len: 17.20, by: 'heavy', name: 'Bag of flour',          emoji: '',   ref: '5 lb' },
    { wk: 34, len: 17.72, by: 'heavy', name: 'Honeydew melon',        emoji: '🍈', ref: '~4–7 lb' },
    { wk: 35, len: 18.19, by: 'heavy', name: 'Mini watermelon',       emoji: '🍉', ref: '~4–7 lb' },
    { wk: 36, len: 18.66, by: 'heavy', name: 'Bowling ball',         emoji: '🎳', ref: '6 lb (youth ball)' },
    { wk: 37, len: 19.13, by: 'heavy', name: 'Pie pumpkin',           emoji: '🎃', ref: '~4–8 lb' },
    { wk: 38, len: 19.61, by: 'heavy', name: 'Seven-month-old kitten', emoji: '🐈', ref: '~7 lb' },
    { wk: 39, len: 19.96, by: 'heavy', name: '12″ cast-iron skillet', emoji: '🍳', ref: '~7.5–8 lb' },
    { wk: 40, len: 20.16, by: 'heavy', name: 'Small watermelon',      emoji: '🍉', ref: '~8 lb' },
    { wk: 41, len: 20.35, by: 'heavy', name: 'Gallon of water',       emoji: '💧', ref: '8.3 lb' },
    { wk: 42, len: 20.28, by: 'heavy', name: 'Gallon of milk',        emoji: '🥛', ref: '8.6 lb' }
  ];
  sizes.forEach(function (s) {
    if (s.wk >= 20) s.oz = hadlockGrams(s.wk) / G_PER_OZ;
  });

  window.MJP = {
    // Due date: midnight US Eastern on Jan 29, 2027 (40w0d).
    due: '2027-01-29T00:00:00-05:00',

    // 20-week anatomy scan: estimated fetal weight at the 67th percentile.
    // z for the 67th percentile = 0.4399 (standard normal).
    scan: { wk: 20, pct: 67, z: 0.4399, sd: 0.127 },

    // Latest scan (Dec 30, 2026 = 35w5d): 7 lb 15 oz, LGA (large for gestational age).
    // days = gestational age in days; oz = estimated weight; like = a comparison object of that weight.
    latest: {
      days: 250, date: 'Dec 30', oz: 7 * 16 + 15, pct: '>99th', flag: 'LGA',
      like: { by: 'heavy', name: 'Small watermelon', emoji: '🍉', ref: '~8 lb' }
    },

    hadlockGrams: hadlockGrams,

    // Checklist. Set done: true to check an item off.
    // `note` shows as a small pill next to the item.
    checklist: [
      { text: 'Baby shower',              done: true,  note: 'Thank you! 💙' },
      { text: 'Wash baby clothes',        done: true },
      { text: 'Prepare nursery',          done: true },
      { text: 'Assemble crib',            done: true },
      { text: 'Pick a pediatrician',      done: true },
      { text: 'Prepare go bag',           done: false },
      { text: 'Install car seat',         done: true },
      { text: 'Pre-register at hospital', done: false }
    ],

    sizes: sizes
  };
})();
