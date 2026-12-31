/**
 * What the app knows about common foods without being told: how they're sold, how long they keep
 * sealed and opened, and a rough price. It's only a starting point: each household gets its own
 * copy of a food the first time it's used, and receipts correct the prices.
 */
import type { FoodSpec, Storage, Unit } from './types';

type Extra = {
  /** other names */
  a?: string[];
  staple?: boolean;
  gml?: number;
  each?: number;
  /** odd kitchen units, as a share of the food's own unit */
  units?: Record<string, number>;
  meat?: boolean;
};
type Row = [name: string, unit: Unit, pack: number, label: string, aisle: string, storage: Storage, sealed: number | null, open: number, price: number, extra?: Extra];

const PRODUCE = 'Produce';
const MEAT = 'Meat & fish';
const DAIRY = 'Dairy & eggs';
const CANS = 'Cans & jars';
const DRY = 'Pasta, rice & grains';
const BAKERY = 'Bakery';
const FROZEN = 'Frozen';
const SAUCE = 'Sauces & spices';

const ROWS: Row[] = [
  // produce
  ['Onions', 'each', 1, 'onion', PRODUCE, 'cupboard', 30, 4, 70, { a: ['onion', 'yellow onion', 'white onion', 'brown onion', 'spanish onion'], each: 150, gml: 0.65 }],
  ['Red onions', 'each', 1, 'onion', PRODUCE, 'cupboard', 30, 4, 90, { a: ['red onion'], each: 150, gml: 0.65 }],
  ['Green onions', 'each', 6, 'bunch', PRODUCE, 'fridge', 8, 5, 130, { a: ['green onion', 'scallion', 'spring onion'], each: 15, gml: 0.4, units: { bunch: 6 } }],
  ['Garlic', 'each', 1, 'bulb', PRODUCE, 'cupboard', 40, 12, 80, { a: ['garlic clove', 'clove garlic', 'clove of garlic'], each: 50, gml: 0.6, units: { clove: 0.1, tsp: 0.1, tbsp: 0.3, each: 0.1 } }],
  ['Ginger', 'g', 100, 'piece', PRODUCE, 'fridge', 21, 14, 120, { a: ['ginger root', 'root ginger'], gml: 0.5, each: 30, units: { inch: 15, piece: 15 } }],
  ['Tomatoes', 'each', 1, 'tomato', PRODUCE, 'cupboard', 7, 3, 90, { a: ['tomato', 'roma tomato', 'plum tomato', 'vine tomato'], each: 120, gml: 0.75 }],
  ['Cherry tomatoes', 'g', 280, 'punnet', PRODUCE, 'fridge', 8, 5, 400, { a: ['cherry tomato', 'grape tomato'], each: 15, gml: 0.6 }],
  ['Bell peppers', 'each', 1, 'pepper', PRODUCE, 'fridge', 10, 4, 170, { a: ['bell pepper', 'red bell pepper', 'green bell pepper', 'yellow bell pepper', 'red pepper', 'green pepper', 'capsicum', 'sweet pepper'], each: 150, gml: 0.6 }],
  ['Jalapeños', 'each', 1, 'jalapeño', PRODUCE, 'fridge', 12, 5, 40, { a: ['jalapeno', 'jalapeno pepper', 'chili', 'chilli', 'chili pepper', 'red chili'], each: 15, gml: 0.5 }],
  ['Avocados', 'each', 1, 'avocado', PRODUCE, 'cupboard', 4, 1, 160, { a: ['avocado'], each: 150, gml: 0.9 }],
  ['Limes', 'each', 1, 'lime', PRODUCE, 'fridge', 20, 4, 60, { a: ['lime', 'lime juice', 'juice of lime', 'lime zest', 'lime wedge'], each: 30, gml: 1, units: { wedge: 0.125 } }],
  ['Lemons', 'each', 1, 'lemon', PRODUCE, 'fridge', 20, 4, 80, { a: ['lemon', 'lemon juice', 'juice of lemon', 'lemon zest', 'lemon wedge'], each: 45, gml: 1, units: { wedge: 0.125 } }],
  ['Cilantro', 'g', 50, 'bunch', PRODUCE, 'fridge', 6, 5, 150, { a: ['coriander', 'coriander leaf', 'cilantro leaf'], gml: 0.1 }],
  ['Parsley', 'g', 50, 'bunch', PRODUCE, 'fridge', 8, 6, 180, { a: ['flat leaf parsley', 'parsley leaf'], gml: 0.15 }],
  ['Basil', 'g', 30, 'pack', PRODUCE, 'fridge', 5, 4, 300, { a: ['basil leaf'], gml: 0.1, each: 0.5 }],
  ['Lettuce', 'each', 1, 'head', PRODUCE, 'fridge', 8, 5, 300, { a: ['romaine lettuce', 'iceberg lettuce', 'romaine', 'shredded lettuce', 'lettuce leaf'], each: 450, gml: 0.2, units: { leaf: 0.05 } }],
  ['Spinach', 'g', 300, 'bag', PRODUCE, 'fridge', 6, 4, 400, { a: ['baby spinach', 'spinach leaf'], gml: 0.13 }],
  ['Cabbage', 'each', 1, 'cabbage', PRODUCE, 'fridge', 28, 10, 350, { a: ['green cabbage', 'red cabbage', 'shredded cabbage'], each: 900, gml: 0.37 }],
  ['Carrots', 'g', 900, 'bag', PRODUCE, 'fridge', 28, 21, 250, { a: ['carrot'], each: 70, gml: 0.5 }],
  ['Celery', 'g', 500, 'bunch', PRODUCE, 'fridge', 14, 10, 300, { a: ['celery stalk', 'celery rib', 'celery stick'], each: 45, gml: 0.45, units: { stalk: 45, rib: 45 } }],
  ['Cucumber', 'each', 1, 'cucumber', PRODUCE, 'fridge', 8, 4, 150, { a: ['english cucumber'], each: 300, gml: 0.55 }],
  ['Zucchini', 'each', 1, 'zucchini', PRODUCE, 'fridge', 8, 4, 150, { a: ['courgette'], each: 200, gml: 0.5 }],
  ['Broccoli', 'g', 400, 'head', PRODUCE, 'fridge', 7, 4, 350, { a: ['broccoli floret'], each: 400, gml: 0.35 }],
  ['Mushrooms', 'g', 227, 'pack', PRODUCE, 'fridge', 7, 4, 300, { a: ['mushroom', 'cremini mushroom', 'button mushroom', 'white mushroom'], each: 18, gml: 0.35 }],
  ['Potatoes', 'g', 2270, 'bag', PRODUCE, 'cupboard', 30, 30, 500, { a: ['potato', 'russet potato', 'yukon gold potato', 'baking potato'], each: 200, gml: 0.65 }],
  ['Sweet potatoes', 'g', 300, 'potato', PRODUCE, 'cupboard', 21, 4, 170, { a: ['sweet potato', 'yam'], each: 300, gml: 0.6 }],
  ['Snap peas', 'g', 227, 'bag', PRODUCE, 'fridge', 6, 4, 350, { a: ['sugar snap pea', 'snow pea', 'snap pea'], gml: 0.4, each: 4 }],
  ['Bean sprouts', 'g', 300, 'bag', PRODUCE, 'fridge', 4, 2, 200, { a: ['bean sprout'], gml: 0.4 }],
  // meat & fish
  ['Ground beef', 'g', 450, 'pack', MEAT, 'fridge', 3, 2, 750, { a: ['beef mince', 'minced beef', 'lean ground beef', 'hamburger meat', 'ground chuck'], gml: 0.95, meat: true }],
  ['Ground pork', 'g', 450, 'pack', MEAT, 'fridge', 3, 2, 600, { a: ['pork mince', 'minced pork'], gml: 0.95, meat: true }],
  ['Ground turkey', 'g', 450, 'pack', MEAT, 'fridge', 3, 2, 750, { a: ['turkey mince'], gml: 0.95, meat: true }],
  ['Chicken breast', 'g', 600, 'pack', MEAT, 'fridge', 3, 2, 1200, { a: ['chicken', 'chicken breast half', 'chicken breast fillet', 'cooked chicken', 'chicken meat', 'shredded chicken'], each: 200, gml: 0.6, meat: true }],
  ['Chicken thighs', 'g', 600, 'pack', MEAT, 'fridge', 3, 2, 1000, { a: ['chicken thigh', 'chicken thigh fillet'], each: 110, gml: 0.6, meat: true }],
  ['Chicken wings', 'g', 900, 'pack', MEAT, 'fridge', 3, 2, 1300, { a: ['chicken wing'], each: 90, meat: true }],
  ['Sausages', 'g', 500, 'pack', MEAT, 'fridge', 5, 3, 700, { a: ['sausage', 'italian sausage', 'pork sausage', 'hot italian sausage'], each: 100, meat: true }],
  ['Bacon', 'g', 375, 'pack', MEAT, 'fridge', 14, 7, 700, { a: ['bacon slice', 'streaky bacon', 'slice bacon'], each: 25, units: { slice: 25, strip: 25 }, meat: true }],
  ['Pepperoni', 'g', 175, 'pack', MEAT, 'fridge', 30, 7, 500, { a: ['pepperoni slice'], each: 2, units: { slice: 2 }, gml: 0.5, meat: true }],
  ['Shrimp', 'g', 340, 'bag', FROZEN, 'freezer', 180, 90, 1100, { a: ['prawn', 'large shrimp', 'raw shrimp', 'frozen shrimp'], each: 15, meat: true }],
  ['Salmon', 'g', 300, 'pack', MEAT, 'fridge', 2, 1, 1300, { a: ['salmon fillet'], each: 150, meat: true }],
  ['White fish', 'g', 400, 'pack', MEAT, 'fridge', 2, 1, 1100, { a: ['cod', 'tilapia', 'cod fillet', 'tilapia fillet', 'haddock', 'halibut', 'white fish fillet'], each: 150, meat: true }],
  ['Steak', 'g', 500, 'pack', MEAT, 'fridge', 3, 2, 1600, { a: ['flank steak', 'sirloin steak', 'skirt steak', 'beef sirloin', 'beef'], each: 250, meat: true }],
  // dairy & eggs
  ['Eggs', 'each', 12, 'dozen', DAIRY, 'fridge', 28, 28, 400, { a: ['egg', 'large egg', 'egg yolk', 'egg white'], each: 50, gml: 1 }],
  ['Milk', 'ml', 2000, 'carton', DAIRY, 'fridge', 12, 7, 450, { a: ['whole milk', 'skim milk', '2% milk', 'semi skimmed milk'], gml: 1.03 }],
  ['Butter', 'g', 454, 'block', DAIRY, 'fridge', 90, 45, 650, { a: ['unsalted butter', 'salted butter'], gml: 0.95, units: { stick: 113 } }],
  ['Cheddar', 'g', 400, 'block', DAIRY, 'fridge', 45, 14, 700, { a: ['cheddar cheese', 'sharp cheddar', 'cheese', 'sharp cheddar cheese', 'monterey jack', 'monterey jack cheese', 'mexican cheese', 'mexican blend cheese'], gml: 0.45, each: 20, units: { slice: 20 } }],
  ['Mozzarella', 'g', 340, 'block', DAIRY, 'fridge', 30, 7, 650, { a: ['mozzarella cheese'], gml: 0.45, units: { slice: 20 } }],
  ['Parmesan', 'g', 250, 'wedge', DAIRY, 'fridge', 90, 40, 900, { a: ['parmesan cheese', 'parmigiano reggiano'], gml: 0.4 }],
  ['Feta', 'g', 200, 'pack', DAIRY, 'fridge', 45, 6, 550, { a: ['feta cheese'], gml: 0.6 }],
  ['Cream cheese', 'g', 250, 'tub', DAIRY, 'fridge', 45, 10, 450, { gml: 0.97 }],
  ['Sour cream', 'ml', 250, 'tub', DAIRY, 'fridge', 21, 10, 250, { gml: 0.97 }],
  ['Greek yogurt', 'g', 500, 'tub', DAIRY, 'fridge', 21, 7, 500, { a: ['yogurt', 'plain yogurt', 'plain greek yogurt', 'natural yogurt'], gml: 1.03 }],
  ['Heavy cream', 'ml', 473, 'carton', DAIRY, 'fridge', 14, 5, 450, { a: ['whipping cream', 'cream', 'heavy whipping cream', 'double cream', 'half and half'], gml: 1 }],
  ['Tofu', 'g', 350, 'block', PRODUCE, 'fridge', 30, 4, 350, { a: ['firm tofu', 'extra firm tofu'], gml: 0.9 }],
  // cans & jars
  ['Black beans', 'g', 200, 'can', CANS, 'cupboard', null, 4, 130, { a: ['black bean'], gml: 0.72 }],
  ['Kidney beans', 'g', 200, 'can', CANS, 'cupboard', null, 4, 130, { a: ['kidney bean', 'red kidney bean', 'bean'], gml: 0.72 }],
  ['Chickpeas', 'g', 200, 'can', CANS, 'cupboard', null, 4, 130, { a: ['chickpea', 'garbanzo bean'], gml: 0.68 }],
  ['Refried beans', 'g', 400, 'can', CANS, 'cupboard', null, 4, 250, { a: ['refried bean'], gml: 1 }],
  ['Corn', 'g', 200, 'can', CANS, 'cupboard', null, 4, 130, { a: ['corn kernel', 'sweetcorn', 'sweet corn', 'frozen corn', 'whole kernel corn'], gml: 0.65 }],
  ['Canned tomatoes', 'g', 796, 'can', CANS, 'cupboard', null, 5, 200, { a: ['canned tomato', 'diced tomato', 'crushed tomato', 'tomato diced', 'whole tomato', 'tomato passata', 'passata'], gml: 1 }],
  ['Tomato paste', 'g', 156, 'can', CANS, 'cupboard', null, 7, 120, { a: ['tomato puree'], gml: 1.1 }],
  ['Tomato sauce', 'ml', 680, 'jar', CANS, 'cupboard', null, 5, 250, { a: ['marinara', 'marinara sauce', 'pasta sauce', 'spaghetti sauce', 'pizza sauce'], gml: 1 }],
  ['Coconut milk', 'ml', 400, 'can', CANS, 'cupboard', null, 4, 250, { a: ['full fat coconut milk', 'light coconut milk'], gml: 1 }],
  ['Salsa', 'ml', 430, 'jar', CANS, 'cupboard', null, 10, 400, { gml: 1.05 }],
  ['Pickles', 'g', 500, 'jar', CANS, 'cupboard', null, 60, 450, { a: ['pickle', 'dill pickle', 'pickle slice'], each: 35, units: { slice: 7 } }],
  ['Olives', 'g', 200, 'jar', CANS, 'cupboard', null, 14, 400, { a: ['olive', 'black olive', 'kalamata olive'], each: 4, gml: 0.6 }],
  ['Kimchi', 'g', 400, 'jar', PRODUCE, 'fridge', 60, 45, 700, { gml: 0.7 }],
  ['Chicken broth', 'ml', 900, 'carton', CANS, 'cupboard', null, 5, 300, { a: ['chicken stock', 'vegetable broth', 'vegetable stock', 'beef broth', 'beef stock', 'broth', 'stock'], gml: 1 }],
  ['Peanut butter', 'g', 500, 'jar', CANS, 'cupboard', null, 90, 500, { a: ['smooth peanut butter', 'creamy peanut butter'], gml: 1.05 }],
  // dry
  ['Rice', 'g', 2000, 'bag', DRY, 'cupboard', null, 365, 700, { a: ['white rice', 'basmati rice', 'jasmine rice', 'long grain rice', 'cooked rice', 'long grain white rice'], gml: 0.8 }],
  ['Spaghetti', 'g', 450, 'pack', DRY, 'cupboard', null, 365, 250, { a: ['linguine', 'fettuccine', 'angel hair pasta'] }],
  ['Pasta', 'g', 450, 'pack', DRY, 'cupboard', null, 365, 250, { a: ['penne', 'rigatoni', 'fusilli', 'macaroni', 'elbow macaroni', 'penne pasta', 'pasta shell'], gml: 0.42 }],
  ['Noodles', 'g', 400, 'pack', DRY, 'cupboard', null, 365, 350, { a: ['egg noodle', 'udon', 'udon noodle', 'ramen noodle', 'rice noodle', 'lo mein noodle', 'chow mein noodle', 'soba noodle'], gml: 0.3 }],
  ['Breadcrumbs', 'g', 350, 'pack', DRY, 'cupboard', null, 120, 350, { a: ['breadcrumb', 'panko', 'panko breadcrumb', 'bread crumb', 'panko bread crumb'], gml: 0.4 }],
  ['Peanuts', 'g', 300, 'bag', DRY, 'cupboard', 180, 60, 400, { a: ['peanut', 'roasted peanut'], gml: 0.6 }],
  ['Tortilla chips', 'g', 300, 'bag', DRY, 'cupboard', 60, 7, 400, { a: ['tortilla chip', 'corn chip', 'nacho chip'], gml: 0.12, each: 3 }],
  // bakery
  ['Tortillas', 'each', 10, 'pack', BAKERY, 'cupboard', 21, 7, 350, { a: ['tortilla', 'flour tortilla', 'corn tortilla', 'small flour tortilla', 'large flour tortilla', 'soft taco shell'], each: 40 }],
  ['Taco shells', 'each', 12, 'box', BAKERY, 'cupboard', 180, 14, 350, { a: ['taco shell', 'hard taco shell'], each: 12 }],
  ['Burger buns', 'each', 8, 'pack', BAKERY, 'cupboard', 6, 5, 350, { a: ['burger bun', 'hamburger bun', 'brioche bun', 'bun', 'slider bun'], each: 55 }],
  ['Hot dog buns', 'each', 8, 'pack', BAKERY, 'cupboard', 6, 5, 350, { a: ['hot dog bun', 'sub roll', 'hoagie roll'], each: 45 }],
  ['Bread', 'each', 20, 'loaf', BAKERY, 'cupboard', 6, 5, 350, { a: ['bread slice', 'white bread', 'slice bread', 'sourdough bread', 'whole wheat bread'], each: 35, units: { slice: 1, loaf: 20 } }],
  ['Pizza dough', 'g', 650, 'ball', BAKERY, 'fridge', 5, 2, 400, { a: ['store bought pizza dough', 'refrigerated pizza dough'], each: 650, units: { ball: 650 } }],
  ['Pita', 'each', 6, 'pack', BAKERY, 'cupboard', 7, 5, 350, { a: ['pita bread', 'naan', 'naan bread', 'flatbread'], each: 70 }],
  // frozen
  ['Peas', 'g', 750, 'bag', FROZEN, 'freezer', 365, 180, 350, { a: ['pea', 'frozen pea', 'green pea'], gml: 0.6 }],
  ['Fries', 'g', 800, 'bag', FROZEN, 'freezer', 365, 180, 400, { a: ['french fry', 'frozen fry', 'french fries'] }],
  // sauces: bought when missing, but they last
  ['BBQ sauce', 'ml', 455, 'bottle', SAUCE, 'cupboard', null, 120, 350, { a: ['barbecue sauce', 'barbeque sauce'], gml: 1.1 }],
  ['Teriyaki sauce', 'ml', 350, 'bottle', SAUCE, 'cupboard', null, 90, 400, { gml: 1.1 }],
  ['Gochujang', 'g', 500, 'tub', SAUCE, 'cupboard', null, 180, 700, { gml: 1.1 }],
  ['Curry paste', 'g', 114, 'jar', SAUCE, 'cupboard', null, 45, 350, { a: ['red curry paste', 'thai red curry paste', 'green curry paste'], gml: 1.05 }],
  ['Oyster sauce', 'ml', 255, 'bottle', SAUCE, 'cupboard', null, 120, 400, { gml: 1.15 }],
  // staples: assumed to be in the house
  ...(
    [
      ['Salt', ['kosher salt', 'sea salt', 'table salt', 'salt and pepper']],
      ['Black pepper', ['pepper', 'ground pepper', 'ground black pepper', 'peppercorn']],
      ['Olive oil', ['extra virgin olive oil', 'oil']],
      ['Vegetable oil', ['canola oil', 'cooking oil', 'sunflower oil', 'neutral oil', 'peanut oil', 'cooking spray']],
      ['Sesame oil', ['toasted sesame oil']],
      ['Sesame seeds', ['sesame seed']],
      ['Sugar', ['white sugar', 'granulated sugar', 'caster sugar']],
      ['Brown sugar', ['light brown sugar', 'dark brown sugar']],
      ['Honey', []],
      ['Maple syrup', []],
      ['Flour', ['all purpose flour', 'plain flour', 'white flour']],
      ['Cornstarch', ['corn starch', 'cornflour']],
      ['Baking powder', []],
      ['Baking soda', []],
      ['Soy sauce', ['low sodium soy sauce', 'light soy sauce', 'dark soy sauce', 'tamari']],
      ['Fish sauce', []],
      ['Rice vinegar', ['rice wine vinegar']],
      ['Vinegar', ['white vinegar', 'apple cider vinegar', 'red wine vinegar', 'cider vinegar', 'balsamic vinegar', 'white wine vinegar']],
      ['Ketchup', ['tomato ketchup']],
      ['Mustard', ['dijon mustard', 'yellow mustard']],
      ['Mayonnaise', ['mayo']],
      ['Hot sauce', ['sriracha', 'sriracha sauce', 'tabasco']],
      ['Worcestershire sauce', []],
      ['Cumin', ['ground cumin', 'cumin powder', 'cumin seed']],
      ['Chili powder', ['chilli powder', 'cayenne pepper', 'cayenne', 'chipotle powder']],
      ['Chili flakes', ['red pepper flake', 'chili flake', 'chilli flake', 'crushed red pepper', 'crushed red pepper flake']],
      ['Paprika', ['smoked paprika', 'sweet paprika']],
      ['Oregano', ['dried oregano']],
      ['Dried basil', []],
      ['Thyme', ['dried thyme', 'thyme leaf']],
      ['Italian seasoning', []],
      ['Taco seasoning', ['fajita seasoning', 'taco seasoning mix']],
      ['Garlic powder', ['granulated garlic', 'garlic salt']],
      ['Onion powder', []],
      ['Curry powder', []],
      ['Garam masala', []],
      ['Turmeric', ['ground turmeric']],
      ['Cinnamon', ['ground cinnamon']],
      ['Ground ginger', ['ginger powder']],
      ['Ground coriander', ['coriander powder']],
      ['Bay leaves', ['bay leaf']],
      ['Water', ['warm water', 'cold water', 'hot water', 'boiling water', 'ice water', 'ice']],
    ] as [string, string[]][]
  ).map(([name, a]): Row => [name, 'g', 100, 'pack', SAUCE, 'cupboard', null, 365, 400, { a, staple: true, gml: 1 }]),
];

/** Words that describe an ingredient without changing what you'd buy. */
const NOISE = new Set(
  ('a an the of fresh freshly chopped finely roughly coarsely thinly thickly sliced diced minced grated shredded crushed peeled ' +
    'seeded deseeded cubed cooked uncooked raw large medium small extra ripe organic boneless skinless bone in skin on lean low fat ' +
    'reduced sodium drained rinsed canned can cans tin tins jar optional softened melted room temperature to taste for serving garnish ' +
    'packed heaping about plus more as needed good quality store bought dried dry ground whole halved quartered trimmed divided and')
    .split(' '),
);

const singular = (w: string) =>
  /(ss|us|is)$/.test(w) || w.length < 4
    ? w
    : w.endsWith('ies')
      ? `${w.slice(0, -3)}y`
      : /(tomato|potato|jalapeno|avocado|mango)es$/.test(w)
        ? w.slice(0, -2)
        : /(ch|sh|x)es$/.test(w)
          ? w.slice(0, -2)
          : /(leaves|loaves|halves)$/.test(w)
            ? `${w.slice(0, -3)}f`
            : w.endsWith('s')
              ? w.slice(0, -1)
              : w;

const words = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/,.*$/, ' ')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map(singular);

/** "Fresh Jalapeños, chopped" → "jalapeno" */
export const foodKey = (name: string) => words(name).join(' ');
/** the same with describing words dropped: "large ripe tomatoes" → "tomato" */
export const looseKey = (name: string) => words(name).filter((w) => !NOISE.has(w)).join(' ') || foodKey(name);

export type CatalogEntry = { spec: FoodSpec; units: Record<string, number>; meat: boolean };

const INDEX = new Map<string, CatalogEntry>();
for (const [name, unit, pack_size, pack_label, aisle, storage, sealed_days, open_days, price_cents, x = {}] of ROWS) {
  const entry: CatalogEntry = {
    spec: {
      name,
      unit,
      pack_size,
      pack_label,
      aisle,
      storage,
      sealed_days,
      open_days,
      staple: !!x.staple,
      price_cents,
      g_per_ml: x.gml ?? null,
      each_amount: x.each ?? null,
    },
    units: x.units ?? {},
    meat: !!x.meat,
  };
  for (const n of [name, ...(x.a ?? [])]) if (!INDEX.has(foodKey(n))) INDEX.set(foodKey(n), entry);
}

/** Look a food up by any of its names. Never guesses: "almond butter" is not butter. */
export function lookup(name: string): CatalogEntry | undefined {
  return INDEX.get(foodKey(name)) ?? INDEX.get(looseKey(name));
}

/** A sensible starting point for a food nobody has described, going by its aisle. */
export function genericSpec(name: string, unit: Unit, aisle?: string | null): FoodSpec {
  const a = (aisle ?? '').toLowerCase();
  const fresh = /produce|meat|seafood|milk|dairy|egg|cheese|refrigerat/.test(a);
  const spice = /spice|oil|vinegar|condiment/.test(a);
  const clean = looseKey(name) || name.trim();
  return {
    name: clean.charAt(0).toUpperCase() + clean.slice(1, 80),
    unit,
    pack_size: unit === 'each' ? 1 : spice ? 100 : 300,
    pack_label: 'pack',
    aisle: /produce/.test(a) ? PRODUCE : /meat|seafood/.test(a) ? MEAT : /milk|dairy|egg|cheese/.test(a) ? DAIRY : /bak|bread/.test(a) ? BAKERY : /frozen/.test(a) ? FROZEN : spice ? SAUCE : 'Other',
    storage: /frozen/.test(a) ? 'freezer' : fresh ? 'fridge' : 'cupboard',
    sealed_days: /meat|seafood/.test(a) ? 3 : fresh ? 7 : null,
    open_days: spice ? 180 : 4,
    staple: /spice/.test(a),
    price_cents: null,
    g_per_ml: null,
    each_amount: null,
  };
}

export const CATALOG_NAMES = ROWS.map((r) => r[0]);
