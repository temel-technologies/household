/** A dozen fun dinners the app always has, so planning works before you've added any recipes of your own. */
import { hasMeat } from './match';
import type { Idea } from './types';

type Line = [name: string, amount: number, unit: string];
type Starter = { id: string; title: string; servings: number; minutes: number; calories: number; lines: Line[]; steps: string[] };

const STARTERS: Starter[] = [
  { id: 'bean-tacos', title: 'Crispy black bean tacos', servings: 2, minutes: 25, calories: 540, lines: [['Black beans', 250, 'g'], ['Tortillas', 6, 'each'], ['Cheddar', 100, 'g'], ['Limes', 1, 'each'], ['Cilantro', 15, 'g'], ['Cumin', 1, 'tsp']], steps: ['Mash the beans with cumin, salt and a squeeze of lime.', 'Fill the tortillas with beans and cheese and fold them over.', 'Fry in a little oil until crisp on both sides.', 'Top with cilantro and more lime.'] },
  { id: 'smash-burgers', title: 'Smash burgers', servings: 2, minutes: 25, calories: 720, lines: [['Ground beef', 450, 'g'], ['Burger buns', 2, 'each'], ['Cheddar', 60, 'g'], ['Onions', 1, 'each'], ['Pickles', 40, 'g'], ['Ketchup', 2, 'tbsp']], steps: ['Slice the onion very thinly.', 'Roll the beef into 4 balls and get a pan very hot.', 'Smash each ball flat with onion pressed in, flip after 2 minutes and add cheese.', 'Stack two per toasted bun with pickles and sauce.'] },
  { id: 'peanut-noodles', title: 'Spicy peanut noodles', servings: 2, minutes: 20, calories: 590, lines: [['Noodles', 200, 'g'], ['Peanut butter', 60, 'g'], ['Carrots', 100, 'g'], ['Green onions', 3, 'each'], ['Limes', 1, 'each'], ['Soy sauce', 3, 'tbsp'], ['Hot sauce', 1, 'tbsp']], steps: ['Boil the noodles and keep a cup of the water.', 'Whisk peanut butter, soy, lime and hot sauce with a splash of noodle water.', 'Toss everything with grated carrot and green onion.'] },
  { id: 'pepperoni-pizza', title: 'Sheet-pan pepperoni pizza', servings: 4, minutes: 35, calories: 680, lines: [['Pizza dough', 650, 'g'], ['Tomato sauce', 200, 'ml'], ['Mozzarella', 250, 'g'], ['Pepperoni', 80, 'g'], ['Oregano', 1, 'tsp']], steps: ['Heat the oven to 475°F (245°C).', 'Stretch the dough over an oiled sheet pan.', 'Top with sauce, cheese, pepperoni and oregano.', 'Bake 15 minutes until the edges are dark.'] },
  { id: 'chicken-quesadillas', title: 'Chicken quesadillas', servings: 2, minutes: 25, calories: 650, lines: [['Chicken breast', 300, 'g'], ['Tortillas', 4, 'each'], ['Cheddar', 150, 'g'], ['Bell peppers', 1, 'each'], ['Salsa', 100, 'ml'], ['Taco seasoning', 1, 'tbsp']], steps: ['Slice the chicken and pepper and fry with the seasoning.', 'Layer onto tortillas with cheese and fold.', 'Crisp in a dry pan and serve with salsa.'] },
  { id: 'loaded-nachos', title: 'Loaded beef nachos', servings: 4, minutes: 30, calories: 690, lines: [['Tortilla chips', 300, 'g'], ['Ground beef', 450, 'g'], ['Black beans', 200, 'g'], ['Cheddar', 200, 'g'], ['Tomatoes', 2, 'each'], ['Jalapeños', 1, 'each'], ['Sour cream', 100, 'ml'], ['Taco seasoning', 2, 'tbsp']], steps: ['Brown the beef with the seasoning, then stir in the beans.', 'Layer chips, beef and cheese on a tray.', 'Bake at 400°F (200°C) for 8 minutes.', 'Finish with tomato, jalapeño and sour cream.'] },
  { id: 'kimchi-fried-rice', title: 'Kimchi fried rice', servings: 2, minutes: 20, calories: 520, lines: [['Rice', 180, 'g'], ['Kimchi', 200, 'g'], ['Eggs', 2, 'each'], ['Green onions', 3, 'each'], ['Gochujang', 20, 'g'], ['Sesame oil', 1, 'tbsp']], steps: ['Cook the rice (or use cold rice from yesterday).', 'Fry the kimchi hard, then add gochujang and rice.', 'Let it crisp before stirring.', 'Top with fried eggs, green onion and sesame oil.'] },
  { id: 'butter-chickpeas', title: 'Butter chickpeas with naan', servings: 4, minutes: 35, calories: 560, lines: [['Chickpeas', 400, 'g'], ['Canned tomatoes', 400, 'g'], ['Heavy cream', 150, 'ml'], ['Onions', 1, 'each'], ['Garlic', 3, 'clove'], ['Butter', 40, 'g'], ['Pita', 4, 'each'], ['Garam masala', 1, 'tbsp']], steps: ['Soften the onion and garlic in the butter.', 'Add garam masala, then tomatoes and chickpeas, and simmer 15 minutes.', 'Stir in the cream and serve with warm naan.'] },
  { id: 'bbq-wings', title: 'Sticky BBQ wings and fries', servings: 2, minutes: 50, calories: 780, lines: [['Chicken wings', 900, 'g'], ['BBQ sauce', 120, 'ml'], ['Fries', 400, 'g'], ['Baking powder', 1, 'tbsp']], steps: ['Dry the wings and toss with salt and baking powder.', 'Bake at 425°F (220°C) for 40 minutes, turning once, with the fries alongside.', 'Toss the wings in warm BBQ sauce.'] },
  { id: 'shrimp-tacos', title: 'Lime shrimp tacos with slaw', servings: 2, minutes: 25, calories: 480, lines: [['Shrimp', 340, 'g'], ['Tortillas', 6, 'each'], ['Cabbage', 0.25, 'each'], ['Limes', 2, 'each'], ['Sour cream', 60, 'ml'], ['Cilantro', 15, 'g'], ['Chili powder', 1, 'tsp']], steps: ['Shred the cabbage and dress it with lime and salt.', 'Fry the shrimp with chili powder for 3 minutes.', 'Pile into warm tortillas with slaw, sour cream and cilantro.'] },
  { id: 'katsu-curry', title: 'Crispy chicken curry bowl', servings: 2, minutes: 40, calories: 740, lines: [['Chicken breast', 400, 'g'], ['Breadcrumbs', 80, 'g'], ['Eggs', 1, 'each'], ['Rice', 180, 'g'], ['Carrots', 140, 'g'], ['Onions', 1, 'each'], ['Coconut milk', 200, 'ml'], ['Curry powder', 2, 'tbsp']], steps: ['Simmer onion, carrot, curry powder and coconut milk for 20 minutes, then blend.', 'Flatten the chicken, dip in egg and coat in breadcrumbs.', 'Shallow-fry until golden.', 'Slice over rice with the sauce.'] },
  { id: 'black-bean-burgers', title: 'Black bean burgers', servings: 2, minutes: 30, calories: 510, lines: [['Black beans', 200, 'g'], ['Burger buns', 2, 'each'], ['Breadcrumbs', 50, 'g'], ['Eggs', 1, 'each'], ['Avocados', 1, 'each'], ['Tomatoes', 1, 'each'], ['Paprika', 1, 'tsp']], steps: ['Mash the beans with breadcrumbs, egg and paprika.', 'Shape 2 patties and chill 10 minutes.', 'Fry 4 minutes a side.', 'Serve on buns with avocado and tomato.'] },
];

export const STARTER_IDEAS: Idea[] = STARTERS.map((s) => ({
  key: `starter:${s.id}`,
  recipeId: null,
  externalId: `starter:${s.id}`,
  title: s.title,
  image: null,
  sourceUrl: null,
  sourceName: null,
  servings: s.servings,
  minutes: s.minutes,
  calories: s.calories,
  vegetarian: !hasMeat(s.lines.map((l) => l[0])),
  ingredients: s.lines.map(([name, amount, unit]) => ({ name, amount, unit, text: unit === 'each' ? `${amount} ${name.toLowerCase()}` : `${amount} ${unit} ${name.toLowerCase()}` })),
  needs: null,
  steps: s.steps,
}));
