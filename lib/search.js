// 搜索：菜名、食材、做法、标签、备注都能搜到；多个词用空格分开，全部命中才出现。

export function tokensOf(query) {
  return String(query || '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

const flat = (recipe) => [
  recipe.title || '',
  ...(recipe.ingredients || []).map((item) => `${item.name} ${item.amount || ''}`),
  ...(recipe.steps || []),
  ...(recipe.tags || []),
  recipe.notes || '',
  recipe.servings || '',
].join(' ');

function hintFor(recipe, tokens) {
  for (const token of tokens) {
    const ingredient = (recipe.ingredients || []).find((item) => `${item.name}${item.amount || ''}`.toLowerCase().includes(token));
    if (ingredient) return `食材里含 ${ingredient.name}`;
  }
  for (const token of tokens) {
    const step = (recipe.steps || []).find((text) => text.toLowerCase().includes(token));
    if (step) {
      const index = (recipe.steps || []).indexOf(step);
      return `第 ${index + 1} 步提到「${step.slice(0, 18)}」`;
    }
  }
  return '';
}

export function searchRecipes(recipes, query) {
  const tokens = tokensOf(query);
  if (!tokens.length) return recipes.map((recipe) => ({ recipe, hint: '', score: 0 }));

  const results = [];
  for (const recipe of recipes) {
    const haystack = flat(recipe).toLowerCase();
    if (!tokens.every((token) => haystack.includes(token))) continue;
    const title = (recipe.title || '').toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (title === token) score += 60;
      else if (title.startsWith(token)) score += 40;
      else if (title.includes(token)) score += 24;
      if ((recipe.ingredients || []).some((item) => item.name.toLowerCase().includes(token))) score += 14;
      if ((recipe.tags || []).some((tag) => tag.toLowerCase().includes(token))) score += 10;
      if ((recipe.steps || []).some((text) => text.toLowerCase().includes(token))) score += 4;
    }
    results.push({ recipe, hint: hintFor(recipe, tokens), score });
  }
  results.sort((a, b) => b.score - a.score || (b.recipe.updatedAt || 0) - (a.recipe.updatedAt || 0));
  return results;
}
