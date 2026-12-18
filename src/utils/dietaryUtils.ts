export type DietaryType = 'veg' | 'non_veg' | 'egg' | 'beverage';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesKeyword(text: string, kw: string): boolean {
  // Use strict word boundaries for ASCII/Latin keywords so e.g. 'latte' doesn't match 'platter' or 'egg' doesn't match 'veggie'
  if (/^[a-z0-9\s\-]+$/i.test(kw)) {
    const pattern = new RegExp(`\\b${escapeRegExp(kw)}\\b`, 'i');
    return pattern.test(text);
  }
  return text.includes(kw.toLowerCase());
}

export function inferDietaryType(name: string): DietaryType {
  if (!name || typeof name !== 'string') return 'veg';
  const q = name.toLowerCase().trim();

  // Explicit vegetarian overrides when dish contains meat-style preparation words
  const vegGuards = [
    'paneer', 'veg', 'vegetable', 'soya', 'mushroom', 'gobi', 'aloo', 'palak',
    'dal', 'chana', 'rajma', 'tofu', 'mix veg', 'व्हेज', 'पनीर', 'शाकाहारी'
  ];

  // 1. Non-Veg keywords (English, Marathi, Hindi, Indian Seafood/Meat)
  const nonVegKeywords = [
    'chicken', 'mutton', 'fish', 'prawn', 'prawns', 'lamb', 'beef', 'crab',
    'pork', 'bacon', 'ham', 'keema', 'kheema', 'salmon', 'tuna', 'shrimp',
    'meat', 'pomfret', 'surmai', 'rawas', 'bangda', 'bombil', 'rohu', 'katla',
    'murgh', 'murg', 'gosht', 'tandoori chicken', 'butter chicken', 'biryani chicken',
    'non veg', 'non-veg', 'nonveg', 'seafood', 'kallu',
    'चिकन', 'मटण', 'मासा', 'मासे', 'झिंगा', 'झिंगे', 'सुरमई', 'पापलेट',
    'बोंबील', 'प्रॉन्स', 'खेपडा', 'खेकडा', 'खिमा', 'बिरयानी चिकन',
    'चिकन बिर्याणी', 'मटण बिर्याणी', 'मांसाहारी', 'नॉनव्हेज', 'नॉन व्हेज', 'अंडी मटण'
  ];

  if (nonVegKeywords.some(kw => matchesKeyword(q, kw))) {
    // Unless explicitly marked veg (e.g. "Veg Chicken Mock") while not actually naming a meat variant alongside
    const hasExplicitVegMock = vegGuards.some(vg => matchesKeyword(q, vg)) && !matchesKeyword(q, 'chicken') && !matchesKeyword(q, 'mutton') && !matchesKeyword(q, 'fish');
    if (hasExplicitVegMock) return 'veg';
    return 'non_veg';
  }

  // 2. Egg keywords
  const eggKeywords = [
    'egg', 'eggs', 'omelette', 'omlette', 'bhurji', 'boiled egg', 'poached egg',
    'frittata', 'sunny side', 'half fry', 'scrambled egg', 'anda', 'ande',
    'eggless' /* handled below */,
    'अंडा', 'अंडे', 'अंडी', 'भुर्जी', 'ऑमलेट', 'बॉइल्ड एग'
  ];
  if (matchesKeyword(q, 'eggless')) {
    return 'veg';
  }
  if (eggKeywords.filter(k => k !== 'eggless').some(kw => matchesKeyword(q, kw))) {
    // E.g. Paneer Bhurji is veg, Egg Bhurji is egg
    if (matchesKeyword(q, 'bhurji') && !matchesKeyword(q, 'egg') && !matchesKeyword(q, 'anda') && !matchesKeyword(q, 'अंडा') && vegGuards.some(vg => matchesKeyword(q, vg))) {
      return 'veg';
    }
    return 'egg';
  }

  // 3. Beverage / Drink keywords
  const beverageKeywords = [
    'coffee', 'tea', 'chai', 'latte', 'cappuccino', 'espresso', 'americano',
    'mocha', 'mojito', 'shake', 'milkshake', 'smoothie', 'juice', 'soda', 'cola',
    'beer', 'wine', 'cocktail', 'mocktail', 'water', 'mineral water', 'bisleri',
    'beverage', 'drinks', 'lassi', 'chaas', 'buttermilk', 'taak', 'solkadhi',
    'lemonade', 'nimbu pani', 'cold drink', 'soft drink', 'pepsi', 'sprite',
    'coke', 'thums up', 'fanta', 'maaza', 'red bull', 'ice tea', 'iced tea',
    'cold coffee', 'falooda',
    'चहा', 'कॉफी', 'लस्सी', 'ताक', 'मसाला ताक', 'सोलकढी', 'लिंबू सरबत', 'सरबत',
    'ज्यूस', 'शेक', 'मिल्कशेक', 'पाणी', 'सोडा', 'पेय', 'कोल्ड ड्रिंक'
  ];
  if (beverageKeywords.some(kw => matchesKeyword(q, kw))) {
    return 'beverage';
  }

  return 'veg';
}
