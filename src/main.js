import './style.css'

const storageKey = 'recipe-planner-recipes'
const app = document.querySelector('#app')
let recipes = loadRecipes()
let activeTag = 'All recipes'
let searchTerm = ''

function loadRecipes() {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? JSON.parse(saved) : []
  } catch (error) {
    console.error('Could not load saved recipes:', error)
    return []
  }
}

function saveRecipes() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(recipes))
    const status = document.querySelector('#save-status')
    if (status) status.textContent = 'Saved on this device'
  } catch (error) {
    console.error('Could not save recipes:', error)
    const status = document.querySelector('#save-status')
    if (status) status.textContent = 'Could not save. Check this browser’s storage settings.'
  }
}

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function renderShell() {
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="#recipes" aria-label="Gather home"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a>
      <div class="topbar-right"><span class="household-label"><span class="online-dot"></span> My kitchen</span><span class="avatar" aria-label="Your account">C</span></div>
    </header>
    <div class="layout">
      <aside class="sidebar" aria-label="Main navigation">
        <p class="nav-heading">YOUR KITCHEN</p>
        <button class="nav-item active" type="button"><span class="nav-icon">▤</span>Recipes<span class="nav-count" id="recipe-count">0</span></button>
        <button class="nav-item upcoming" type="button" title="Coming soon"><span class="nav-icon">▦</span>Meal plan<span class="soon-label">SOON</span></button>
        <button class="nav-item upcoming" type="button" title="Coming soon"><span class="nav-icon">☷</span>Grocery list<span class="soon-label">SOON</span></button>
        <div class="sidebar-note"><span class="note-icon">✳</span><p>Your recipes are saved in this browser for now. Household sync comes next.</p></div>
      </aside>
      <main class="main-content">
        <div class="page-heading"><div><p class="eyebrow">A LITTLE INSPIRATION, EVERY DAY</p><h1>Your recipes</h1><p class="page-subtitle">All the good things you love to cook, in one place.</p></div><button class="button button-primary" id="add-recipe" type="button"><span aria-hidden="true">＋</span> Add a recipe</button></div>
        <div class="toolbar"><label class="search-box"><span aria-hidden="true">⌕</span><input id="recipe-search" type="search" placeholder="Search recipes or ingredients" aria-label="Search recipes or ingredients"></label><span class="result-count" id="result-count"></span></div>
        <div class="tag-filters" id="tag-filters" aria-label="Filter by tag"></div>
        <section class="recipe-grid" id="recipe-grid" aria-live="polite"></section>
        <p class="save-status" id="save-status">Saved on this device</p>
      </main>
    </div>
    <dialog id="recipe-dialog" class="recipe-dialog"></dialog>
    <dialog id="detail-dialog" class="recipe-dialog detail-dialog"></dialog>
  `
}

function getAllTags() {
  return [...new Set(recipes.flatMap((recipe) => recipe.tags || []))].sort((a, b) => a.localeCompare(b))
}

function renderRecipes() {
  const filter = document.querySelector('#tag-filters')
  const tags = ['All recipes', ...getAllTags()]
  if (!tags.includes(activeTag)) activeTag = 'All recipes'
  filter.innerHTML = tags.map((tag) => `<button class="filter-chip ${tag === activeTag ? 'selected' : ''}" type="button" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}${tag === 'All recipes' ? `<span>${recipes.length}</span>` : ''}</button>`).join('')

  const query = searchTerm.trim().toLocaleLowerCase()
  const matching = recipes.filter((recipe) => {
    const text = [recipe.title, recipe.description, ...(recipe.tags || []), ...(recipe.ingredients || []).map((item) => item.name)].join(' ').toLocaleLowerCase()
    return (!query || text.includes(query)) && (activeTag === 'All recipes' || (recipe.tags || []).includes(activeTag))
  })
  document.querySelector('#recipe-count').textContent = recipes.length
  document.querySelector('#result-count').textContent = `${matching.length} ${matching.length === 1 ? 'recipe' : 'recipes'}`
  const grid = document.querySelector('#recipe-grid')
  if (matching.length === 0) {
    const hasFilter = recipes.length > 0
    grid.innerHTML = `<div class="empty-state"><span class="empty-illustration">${hasFilter ? '⌕' : '✿'}</span><h2>${hasFilter ? 'No recipes found' : 'Your recipe box is ready'}</h2><p>${hasFilter ? 'Try another search or tag.' : 'Add a favorite to get your collection started.'}</p>${hasFilter ? '' : '<button class="button button-primary" type="button" data-action="add">Add your first recipe</button>'}</div>`
    return
  }
  grid.innerHTML = matching.map((recipe, index) => `
    <article class="recipe-card" data-open="${escapeHtml(recipe.id)}" tabindex="0" role="button" aria-label="View ${escapeHtml(recipe.title)}">
      <div class="card-art art-${index % 4}"><span class="art-sparkle">✳</span><span class="art-letter">${escapeHtml((recipe.title || '?').slice(0, 1).toUpperCase())}</span><span class="art-caption">MADE WITH LOVE</span></div>
      <div class="card-body"><div class="card-tags">${(recipe.tags || []).slice(0, 3).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div><h2>${escapeHtml(recipe.title)}</h2><p class="card-description">${escapeHtml(recipe.description || 'A family favorite waiting to be made.')}</p><div class="card-meta"><span>◷ ${recipe.prepTime ? `${escapeHtml(recipe.prepTime)} min` : 'Time not set'}</span><span>♧ ${escapeHtml(recipe.servings || '—')} servings</span></div></div>
    </article>`).join('')
}

function ingredientRow(item = {}) {
  return `<div class="ingredient-row"><input name="ingredient-name" placeholder="e.g. ripe tomatoes" value="${escapeHtml(item.name || '')}" required aria-label="Ingredient"><input name="ingredient-amount" inputmode="decimal" placeholder="Amount" value="${escapeHtml(item.amount || '')}" aria-label="Amount"><select name="ingredient-unit" aria-label="Measurement unit">${['', 'count', 'cup', 'tbsp', 'tsp', 'ml', 'oz', 'lb', 'g'].map((unit) => `<option value="${unit}" ${unit === (item.unit || '') ? 'selected' : ''}>${unit === '' ? 'unit' : unit === 'count' ? 'whole' : unit}</option>`).join('')}</select><button class="remove-ingredient" type="button" aria-label="Remove ingredient">×</button></div>`
}

function openRecipeForm(recipe) {
  const dialog = document.querySelector('#recipe-dialog')
  const editing = Boolean(recipe)
  const current = recipe || { title: '', description: '', prepTime: '', servings: 4, tags: [], ingredients: [{ name: '', amount: '', unit: '' }], instructions: '' }
  dialog.innerHTML = `<form class="recipe-form" id="recipe-form"><div class="dialog-heading"><div><p class="eyebrow">${editing ? 'UPDATE YOUR COLLECTION' : 'SAVE SOMETHING DELICIOUS'}</p><h2>${editing ? 'Edit recipe' : 'Add a recipe'}</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div><label class="field">Recipe name<input name="title" required maxlength="100" placeholder="e.g. Sunday tomato pasta" value="${escapeHtml(current.title)}"></label><label class="field">A little about it <span class="optional">(optional)</span><input name="description" maxlength="180" placeholder="Why your family loves it" value="${escapeHtml(current.description)}"></label><div class="form-row"><label class="field">Prep time <span class="optional">(minutes)</span><input name="prepTime" type="number" min="0" max="1440" inputmode="numeric" placeholder="30" value="${escapeHtml(current.prepTime)}"></label><label class="field">Servings<input name="servings" type="number" min="1" max="100" value="${escapeHtml(current.servings || 4)}" required></label></div><div class="field"><span class="field-label">Ingredients</span><p class="field-hint">Keep amounts and units separate for grocery-list math later.</p><div class="ingredient-list" id="ingredient-list">${(current.ingredients.length ? current.ingredients : [{}]).map(ingredientRow).join('')}</div><button class="text-button" type="button" id="add-ingredient">＋ Add ingredient</button></div><label class="field">Tags <span class="optional">(separate with commas)</span><input name="tags" placeholder="Dinner, family favorite" value="${escapeHtml((current.tags || []).join(', '))}"></label><label class="field">Instructions<textarea name="instructions" rows="4" placeholder="Add each step on a new line">${escapeHtml(current.instructions || '')}</textarea></label><div class="dialog-actions"><button class="button button-secondary" type="button" data-close>Cancel</button><button class="button button-primary" type="submit">${editing ? 'Save changes' : 'Save recipe'}</button></div></form>`
  dialog.showModal()
  dialog.querySelector('[name="title"]').focus()
  dialog.querySelector('#add-ingredient').addEventListener('click', () => {
    dialog.querySelector('#ingredient-list').insertAdjacentHTML('beforeend', ingredientRow())
    dialog.querySelector('#ingredient-list').lastElementChild.querySelector('[name="ingredient-name"]').focus()
  })
  dialog.querySelector('#ingredient-list').addEventListener('click', (event) => {
    const button = event.target.closest('.remove-ingredient')
    if (button && dialog.querySelectorAll('.ingredient-row').length > 1) button.closest('.ingredient-row').remove()
  })
  dialog.querySelector('#recipe-form').addEventListener('submit', (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const ingredientRows = [...dialog.querySelectorAll('.ingredient-row')]
    const nextRecipe = {
      id: current.id || crypto.randomUUID(),
      title: form.get('title').trim(),
      description: form.get('description').trim(),
      prepTime: form.get('prepTime'),
      servings: Number(form.get('servings')),
      tags: [...new Set(form.get('tags').split(',').map((tag) => tag.trim()).filter(Boolean))],
      ingredients: ingredientRows.map((row) => ({ name: row.querySelector('[name="ingredient-name"]').value.trim(), amount: row.querySelector('[name="ingredient-amount"]').value.trim(), unit: row.querySelector('[name="ingredient-unit"]').value })).filter((item) => item.name),
      instructions: form.get('instructions').trim(),
    }
    if (editing) recipes = recipes.map((item) => item.id === current.id ? nextRecipe : item)
    else recipes.unshift(nextRecipe)
    saveRecipes()
    renderRecipes()
    dialog.close()
  })
}

function openRecipeDetails(id) {
  const recipe = recipes.find((item) => item.id === id)
  if (!recipe) return
  const dialog = document.querySelector('#detail-dialog')
  dialog.innerHTML = `<div class="dialog-heading"><div><p class="eyebrow">FROM YOUR RECIPE BOX</p><h2>${escapeHtml(recipe.title)}</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div><p class="detail-description">${escapeHtml(recipe.description || 'A family favorite waiting to be made.')}</p><div class="detail-tags">${(recipe.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div><div class="detail-meta"><span>◷ ${recipe.prepTime ? `${escapeHtml(recipe.prepTime)} min` : 'Time not set'}</span><span>♧ Serves ${escapeHtml(recipe.servings)}</span></div><div class="detail-section"><h3>Ingredients</h3><ul class="detail-ingredients">${(recipe.ingredients || []).map((item) => `<li><span>${escapeHtml(item.name)}</span><strong>${escapeHtml([item.amount, item.unit === 'count' ? '' : item.unit].filter(Boolean).join(' '))}${item.unit === 'count' ? ' whole' : ''}</strong></li>`).join('')}</ul></div><div class="detail-section"><h3>Instructions</h3><p class="instructions">${escapeHtml(recipe.instructions || 'No instructions added yet.')}</p></div><div class="dialog-actions detail-actions"><button class="button button-danger" type="button" data-delete="${escapeHtml(id)}">Delete</button><span class="action-spacer"></span><button class="button button-secondary" type="button" data-close>Close</button><button class="button button-primary" type="button" data-edit="${escapeHtml(id)}">Edit recipe</button></div>`
  dialog.showModal()
}

renderShell()
renderRecipes()

document.querySelector('#add-recipe').addEventListener('click', () => openRecipeForm())
document.querySelector('#recipe-search').addEventListener('input', (event) => {
  searchTerm = event.target.value
  renderRecipes()
  document.querySelector('#recipe-search').value = searchTerm
})
document.querySelector('#tag-filters').addEventListener('click', (event) => {
  const button = event.target.closest('[data-tag]')
  if (!button) return
  activeTag = button.dataset.tag
  renderRecipes()
})
document.querySelector('#recipe-grid').addEventListener('click', (event) => {
  if (event.target.closest('[data-action="add"]')) return openRecipeForm()
  const card = event.target.closest('[data-open]')
  if (card) openRecipeDetails(card.dataset.open)
})
document.querySelector('#recipe-grid').addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('[data-open]')) {
    event.preventDefault()
    openRecipeDetails(event.target.dataset.open)
  }
})

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog || event.target.closest('[data-close]')) dialog.close()
    const editButton = event.target.closest('[data-edit]')
    if (editButton) {
      const recipe = recipes.find((item) => item.id === editButton.dataset.edit)
      dialog.close()
      openRecipeForm(recipe)
    }
    const deleteButton = event.target.closest('[data-delete]')
    if (deleteButton && window.confirm('Delete this recipe? This cannot be undone.')) {
      recipes = recipes.filter((item) => item.id !== deleteButton.dataset.delete)
      saveRecipes()
      renderRecipes()
      dialog.close()
    }
  })
}
