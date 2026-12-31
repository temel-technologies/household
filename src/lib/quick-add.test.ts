import { describe, expect, it } from 'vitest';

import { duePresets, parseTasks, QuickContext, toTaskDraft } from './quick-add';

// a Tuesday
const TODAY = '2026-12-29';
const ctx: QuickContext = {
  today: TODAY,
  me: 'a',
  members: [
    { user_id: 'a', display_name: 'Alex' },
    { user_id: 's', display_name: 'Sam' },
  ],
};
const parse = (s: string) => parseTasks(s, ctx);
const one = (s: string) => {
  const list = parse(s);
  expect(list, s).toHaveLength(1);
  return list[0];
};
const titles = (s: string) => parse(s).map((t) => t.title);

describe('titles', () => {
  it.each([
    ['we need to get a gift for a new baby', 'Get a gift for a new baby'],
    ['need a gift for the new baby', 'Get a gift for the new baby'],
    ["don't forget to call mum", 'Call mum'],
    ['ok so we should book the dentist', 'Book the dentist'],
    ['buy sun cream', 'Buy sun cream'],
    ['fix the sat nav', 'Fix the sat nav'],
    ['gift for sam', 'Gift for sam'],
    ['needles for the xmas tree', 'Needles for the xmas tree'],
  ])('%s', (input, title) => {
    expect(one(input)).toMatchObject({ title, due: null, repeat: null, assignee: null });
  });
});

describe('dates', () => {
  it.each([
    ['gift for the new baby by saturday', 'Gift for the new baby', '2027-01-02'],
    ['gift for the new baby before Saturday', 'Gift for the new baby', '2027-01-01'],
    ['call mum tomorrow', 'Call mum', '2026-12-30'],
    ['clean car this weekend', 'Clean car', '2027-01-03'],
    ['book dentist next week', 'Book dentist', '2027-01-10'],
    ['book dentist next friday', 'Book dentist', '2027-01-08'],
    ['return shoes in 2 weeks', 'Return shoes', '2027-01-12'],
    ['pay the plumber by 15 jan', 'Pay the plumber', '2027-01-15'],
    ['pay the plumber by January 15th', 'Pay the plumber', '2027-01-15'],
    ['renew passport by the 20th', 'Renew passport', '2027-01-20'],
    ['wrap present by fri', 'Wrap present', '2027-01-01'],
    ['tomorrow buy milk', 'Buy milk', '2026-12-30'],
    ['get cake by friday for the party on saturday', 'Get cake for the party on saturday', '2027-01-01'],
    ['put bins out tonight', 'Put bins out', TODAY],
  ])('%s', (input, title, due) => {
    expect(one(input)).toMatchObject({ title, due, repeat: null });
  });

  it('ignores impossible dates', () => {
    expect(one('party 45 jan')).toMatchObject({ due: null });
  });
});

describe('repeats', () => {
  it.each([
    ['bins every tuesday', 'Bins', { frequency: 'weekly', window_kind: 'day', weekday: 2 }],
    ['bins on tuesdays', 'Bins', { frequency: 'weekly', window_kind: 'day', weekday: 2 }],
    ['water plants every 4 days', 'Water plants', { frequency: 'every_n_days', interval_days: 4 }],
    ['water plants every other day', 'Water plants', { frequency: 'every_n_days', interval_days: 2 }],
    ['mop every two weeks', 'Mop', { frequency: 'fortnightly' }],
    ['recycling every other thursday', 'Recycling', { frequency: 'fortnightly', weekday: 4 }],
    ['feed the cat every day', 'Feed the cat', { frequency: 'daily' }],
    ['change sheets every weekend', 'Change sheets', { frequency: 'weekly', window_kind: 'weekend' }],
    ['pay rent every month on the 1st', 'Pay rent', { frequency: 'monthly', window_kind: 'day', day_of_month: 1 }],
    ['clean fridge monthly', 'Clean fridge', { frequency: 'monthly', window_kind: 'month' }],
  ])('%s', (input, title, repeat) => {
    const t = one(input);
    expect(t).toMatchObject({ title, due: null });
    expect(t.repeat).toMatchObject(repeat);
  });
});

describe('who', () => {
  it.each([
    ['Sam to book the dentist', 'Book the dentist', 's'],
    ['ask sam to fix the tap', 'Fix the tap', 's'],
    ['fix the tap @sam', 'Fix the tap', 's'],
    ['fix the tap - Sam', 'Fix the tap', 's'],
    ["I'll cook dinner tonight", 'Cook dinner', 'a'],
    ['i need to call the bank', 'Call the bank', 'a'],
    ['remind me to call the bank', 'Call the bank', 'a'],
    ['we need to call the bank', 'Call the bank', null],
  ])('%s', (input, title, assignee) => {
    expect(one(input)).toMatchObject({ title, assignee });
  });
});

describe('several tasks', () => {
  it('splits a rambling sentence', () => {
    expect(parse('we need to get a gift for the new baby by saturday, call mum and sam to book the dentist next week')).toMatchObject([
      { title: 'Get a gift for the new baby', due: '2027-01-02' },
      { title: 'Call mum', due: null },
      { title: 'Book the dentist', due: '2027-01-10', assignee: 's' },
    ]);
  });
  it('splits lines, bullets and sentences', () => {
    expect(titles('- call mum\n- flowers\n3. post parcel')).toEqual(['Call mum', 'Flowers', 'Post parcel']);
    expect(titles('Call mum. Post the parcel.')).toEqual(['Call mum', 'Post the parcel']);
  });
  it('keeps one job together', () => {
    expect(titles('buy milk, eggs and bread')).toEqual(['Buy milk, eggs and bread']);
    expect(titles('wash and fold laundry')).toEqual(['Wash and fold laundry']);
    expect(titles('get a card and gift for nan')).toEqual(['Get a card and gift for nan']);
  });
  it('shares a heading', () => {
    expect(parse('This weekend: clean the car, mow the lawn')).toMatchObject([
      { title: 'Clean the car', due: '2027-01-03' },
      { title: 'Mow the lawn', due: '2027-01-03' },
    ]);
    expect(parse('Sam: clean the car')).toMatchObject([{ title: 'Clean the car', assignee: 's' }]);
  });
  it('shares a heading with the lines under it only when it stands alone', () => {
    expect(parse('This weekend:\nclean the car\nmow the lawn').map((t) => t.due)).toEqual(['2027-01-03', '2027-01-03']);
    expect(parse('This weekend: clean the car\ncall mum').map((t) => t.due)).toEqual(['2027-01-03', null]);
  });
  it('leaves abbreviations alone', () => {
    expect(titles('call dr. smith')).toEqual(['Call dr. smith']);
  });
  it('returns nothing for nothing', () => {
    expect(parse('   ')).toEqual([]);
    expect(parse('tomorrow')).toEqual([]);
  });
});

describe('saving', () => {
  it('opens a one-off a week before it is due', () => {
    expect(toTaskDraft(one('gift by saturday'), TODAY)).toMatchObject({ frequency: 'once', window_kind: 'span', start_date: TODAY, due_date: '2027-01-02' });
    expect(toTaskDraft(one('gift by 20 jan'), TODAY)).toMatchObject({ start_date: '2027-01-13', due_date: '2027-01-20' });
  });
  it('keeps a missing date missing', () => {
    expect(toTaskDraft(one('call mum'), TODAY)).toMatchObject({ start_date: TODAY, due_date: null });
  });
  it('does not repeat a preset on a Sunday', () => {
    expect(duePresets('2027-01-03').map((d) => d.label)).toEqual(['No date yet', 'Today', 'Tomorrow', 'Next week']);
  });
});
