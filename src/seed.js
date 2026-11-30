// Carta inicial de Mely & Yuli. Se carga en la base de datos solo la primera vez
// (cuando la base de datos está vacía).
const catalog = {
  'Cafés': [
    ['Espresso', 400], ['Cortadito', 500], ['Bombón', 700], ['Capuccino', 650],
    ['Capuccino extra canela', 800], ['Capuccino Moka', 800], ['Capuccino Vainilla', 800],
    ['Capuccino Nutella', 800], ['Dalgona', 1700], ['Dalgona-vainilla', 1800],
    ['Dalgona Maní', 2000], ['Café español', 1700]
  ],
  'Lattes': [
    ['Coffe-latte', 1900], ['Latte nutella', 1700], ['Latte moka', 1650],
    ['Latte vainilla', 1600], ['Latte frutos del bosque', 1700], ['Latte banana', 1550],
    ['Latte avellana', 1700], ['Latte caramelo', 1650], ['Latte canela', 1700]
  ],
  'Batidos': [
    ['Banana', 2200], ['Avellana', 2300], ['Frutos del bosque', 2450],
    ['Choco-nutella', 2400], ['Choco-canela', 2300], ['Fresa-banana', 2450],
    ['Fresa', 2300], ['Maní', 2600], ['Choco-maní', 2600], ['Vainilla', 2250],
    ['Choco-avellana', 2450], ['Naranja piña', 2300], ['Almendra', 2300],
    ['Choco-Almendra', 2450], ['Mantecado', 2300, true], ['Pistacho', 2300, true]
  ],
  'Frapuccinos': [
    ['Frapuccino simple', 2400], ['Frapu. Nutella', 2400],
    ['Frapu. Frutos del bosque', 2400], ['Frapu. Avellana-moka', 2400],
    ['Frapu. Canela', 2400], ['Frapu. Banana', 2400], ['Frapu. Caramelo', 2400],
    ['Frapu. Moka', 2400], ['Frapu. Vainilla', 2400]
  ]
};

const categoryDetails = {
  'Cafés': { description: 'Preparado al momento para disfrutar cada sorbo.', emoji: '☕', id: 'cafe' },
  'Lattes': { description: 'Una mezcla cremosa con sabores para elegir.', emoji: '🥛', id: 'latte' },
  'Batidos': { description: 'Cremosos, frescos y llenos de sabor.', emoji: '🥤', id: 'batido' },
  'Frapuccinos': { description: 'Una bebida fría y cremosa para darte un gusto.', emoji: '🧋', id: 'frapuccino' }
};

export const seedCategories = Object.entries(categoryDetails).map(([name, details], index) => ({
  name,
  emoji: details.emoji,
  position: index
}));

export const seedProducts = Object.entries(catalog).flatMap(([category, items]) =>
  items.map(([name, price, isNew], index) => ({
    id: `${categoryDetails[category].id}-${index + 1}`,
    name,
    description: categoryDetails[category].description,
    price,
    category,
    emoji: categoryDetails[category].emoji,
    image: '',
    isNew: Boolean(isNew),
    position: index
  }))
);
