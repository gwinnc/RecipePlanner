import './style.css'
import { isSupabaseConfigured, supabase } from './supabase.js'

const app = document.querySelector('#app')
const localStorageKey = 'recipe-planner-recipes'
const themeStorageKey = 'gather-theme-preference'
const systemThemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)')
let themePreference = 'system'
try {
  const storedTheme = localStorage.getItem(themeStorageKey)
  if (['system', 'light', 'dark'].includes(storedTheme)) themePreference = storedTheme
} catch (error) {
  console.error('Could not read appearance preference:', error)
}
let session = null
let household = null
let householdRole = null
let recipes = []
let activeTag = 'All recipes'
let searchTerm = ''
let ratingFilter = 'all'
let busy = false

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character])
}

function applyTheme() {
  const isDark = themePreference === 'dark' || (themePreference === 'system' && systemThemeQuery?.matches)
  const resolvedTheme = isDark ? 'dark' : 'light'
  document.documentElement.dataset.theme = resolvedTheme
  document.documentElement.style.colorScheme = resolvedTheme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', isDark ? '#1d2621' : '#f8f8f4')
}

applyTheme()
const updateSystemTheme = () => {
  if (themePreference === 'system') applyTheme()
}
if (systemThemeQuery?.addEventListener) systemThemeQuery.addEventListener('change', updateSystemTheme)
else systemThemeQuery?.addListener(updateSystemTheme)
document.addEventListener('change', (event) => {
  if (event.target.id !== 'theme-preference') return
  themePreference = event.target.value
  try {
    localStorage.setItem(themeStorageKey, themePreference)
  } catch (error) {
    console.error('Could not save appearance preference:', error)
    showMessage('Appearance changed, but this browser could not save the preference.')
  }
  applyTheme()
})

function themeControl() {
  return `<label class="theme-control"><span>Appearance</span><select id="theme-preference" aria-label="Appearance"><option value="system" ${themePreference === 'system' ? 'selected' : ''}>System</option><option value="light" ${themePreference === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${themePreference === 'dark' ? 'selected' : ''}>Dark</option></select></label>`
}

function showMessage(message, type = 'error') {
  const element = document.querySelector('#app-message')
  if (!element) {
    renderAuth(message, type)
    return
  }
  element.textContent = message
  element.className = `app-message ${type}`
  element.hidden = false
}

function setBusy(value) {
  busy = value
  document.querySelectorAll('button[type="submit"]').forEach((button) => {
    button.disabled = value
  })
}

function renderAuth(message = '', messageType = 'success') {
  app.innerHTML = `<main class="auth-page"><div class="auth-theme-control">${themeControl()}</div><a class="brand" href="#" aria-label="Gather"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a><section class="auth-card"><p class="eyebrow">A LITTLE INSPIRATION, EVERY DAY</p><h1>Your family recipe box</h1><p class="auth-description">Enter your email and we’ll send you a secure sign-in link. Open it from your email to continue.</p>${message ? `<p class="app-message ${messageType}">${escapeHtml(message)}</p>` : ''}${session ? '<button class="button button-secondary" id="sign-out" type="button">Sign out</button>' : '<form id="sign-in-form"><label class="field">Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><button class="button button-primary auth-submit" type="submit">Email me a sign-in link</button></form>'}<p class="auth-footnote">Your recipes are private to your household.</p></section></main>`
}

function renderHouseholdSetup() {
  let localCount = 0
  try {
    const localRecipes = JSON.parse(localStorage.getItem(localStorageKey) || '[]')
    localCount = Array.isArray(localRecipes) ? localRecipes.length : 0
  } catch (error) {
    console.error('Could not inspect local recipes for import:', error)
  }
  app.innerHTML = `<header class="topbar"><a class="brand" href="#"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a><div class="topbar-right">${themeControl()}<button class="button button-secondary" id="sign-out" type="button">Sign out</button></div></header><main class="setup-page"><p class="eyebrow">SET UP YOUR SHARED RECIPE BOX</p><h1>Welcome, ${escapeHtml(session.user.email || 'cook')}!</h1><p class="page-subtitle">Create a household kitchen, or join one with an invite code from a family member.</p><div id="app-message" class="app-message" hidden></div><div class="setup-grid"><form class="setup-card" id="create-household-form"><span class="setup-icon">✿</span><h2>Create a kitchen</h2><p>Start a shared space for your family’s recipes and grocery planning.</p><label class="field">Kitchen name<input name="name" maxlength="80" value="Our Kitchen" required></label><button class="button button-primary" type="submit">Create household</button></form><form class="setup-card" id="join-household-form"><span class="setup-icon">↗</span><h2>Join a kitchen</h2><p>Enter the invite code shared with you by a household member.</p><label class="field">Invite code<input name="code" autocomplete="off" required placeholder="Paste your invite code"></label><button class="button button-secondary" type="submit">Join household</button></form></div>${localCount ? `<div class="import-note"><strong>${localCount} recipe${localCount === 1 ? '' : 's'} saved in this browser</strong><span>After creating or joining a kitchen, you can import them into your shared collection.</span></div>` : ''}</main>`
}

function renderShell() {
  app.innerHTML = `<header class="topbar"><a class="brand" href="#recipes" aria-label="Gather home"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a><div class="topbar-right"><span class="household-label"><span class="online-dot"></span>${escapeHtml(household.name)}</span>${themeControl()}${householdRole === 'owner' ? '<button class="button button-secondary invite-button" id="invite-household" type="button">Invite family</button>' : ''}<span class="avatar" title="${escapeHtml(session.user.email)}">${escapeHtml((session.user.email || 'U').slice(0, 1).toUpperCase())}</span><button class="sign-out-button" id="sign-out" type="button">Sign out</button></div></header><div class="layout"><aside class="sidebar" aria-label="Main navigation"><p class="nav-heading">YOUR KITCHEN</p><button class="nav-item active" type="button"><span class="nav-icon">▤</span>Recipes<span class="nav-count" id="recipe-count">0</span></button><button class="nav-item upcoming" type="button" title="Coming soon"><span class="nav-icon">▦</span>Meal plan<span class="soon-label">SOON</span></button><button class="nav-item upcoming" type="button" title="Coming soon"><span class="nav-icon">☷</span>Grocery list<span class="soon-label">SOON</span></button><div class="sidebar-note"><span class="note-icon">✳</span><p>Recipes are shared securely with members of your kitchen.</p></div></aside><main class="main-content"><div id="app-message" class="app-message" hidden></div><div class="page-heading"><div><p class="eyebrow">A LITTLE INSPIRATION, EVERY DAY</p><h1>Your recipes</h1><p class="page-subtitle">All the good things you love to cook, in one place.</p></div><button class="button button-primary" id="add-recipe" type="button"><span aria-hidden="true">＋</span> Add a recipe</button></div><div class="toolbar"><label class="search-box"><span aria-hidden="true">⌕</span><input id="recipe-search" type="search" placeholder="Search recipes or ingredients" aria-label="Search recipes or ingredients"></label><label class="rating-filter-label">Rating<select id="rating-filter" aria-label="Filter by rating"><option value="all">Any rating</option><option value="4">4 stars & up</option><option value="3">3 stars & up</option><option value="5">5 stars</option><option value="unrated">Not rated</option></select></label><span class="result-count" id="result-count"></span></div><div class="tag-filters" id="tag-filters" aria-label="Filter by tag"></div><section class="recipe-grid" id="recipe-grid" aria-live="polite"></section><p class="save-status" id="save-status">Synced with your household</p></main></div><dialog id="recipe-dialog" class="recipe-dialog"></dialog><dialog id="detail-dialog" class="recipe-dialog detail-dialog"></dialog><dialog id="invite-dialog" class="recipe-dialog"></dialog>`
}

async function loadHousehold() {
  const { data, error } = await supabase.from('household_members').select('household_id, role, households(id, name)').eq('user_id', session.user.id)
  if (error) throw error
  const membership = data.find((item) => item.households)
  if (!membership) {
    household = null
    renderHouseholdSetup()
    return
  }
  household = membership.households
  householdRole = membership.role
  await loadRecipes()
  renderWorkspace()
}

async function loadRecipes() {
  const { data, error } = await supabase.from('recipes').select('id, title, description, prep_time, servings, tags, ingredients, instructions, image_path').eq('household_id', household.id).order('created_at', { ascending: false })
  if (error) throw error

  const recipeIds = data.map((item) => item.id)
  const ratingsByRecipe = new Map()
  if (recipeIds.length) {
    const { data: ratings, error: ratingsError } = await supabase.from('recipe_ratings').select('recipe_id, user_id, rating').in('recipe_id', recipeIds)
    if (ratingsError) throw ratingsError
    for (const rating of ratings) {
      if (!ratingsByRecipe.has(rating.recipe_id)) ratingsByRecipe.set(rating.recipe_id, [])
      ratingsByRecipe.get(rating.recipe_id).push(rating)
    }
  }

  recipes = await Promise.all(data.map(async (item) => {
    let imageUrl = ''
    if (item.image_path) {
      const { data: signedImage, error: imageError } = await supabase.storage.from('recipe-images').createSignedUrl(item.image_path, 3600)
      if (imageError) throw imageError
      imageUrl = signedImage.signedUrl
    }
    const recipeRatings = ratingsByRecipe.get(item.id) || []
    const averageRating = recipeRatings.length ? recipeRatings.reduce((sum, rating) => sum + rating.rating, 0) / recipeRatings.length : null
    const ownRating = recipeRatings.find((rating) => rating.user_id === session.user.id)?.rating || null
    return { id: item.id, title: item.title, description: item.description || '', prepTime: item.prep_time || '', servings: item.servings, tags: item.tags || [], ingredients: item.ingredients || [], instructions: item.instructions || '', imagePath: item.image_path || '', imageUrl, averageRating, ratingCount: recipeRatings.length, ownRating }
  }))
}

async function compressRecipeImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo smaller than 20 MB.')

  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = objectUrl
    await image.decode()

    const maxDimension = 1280
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(image.naturalWidth * scale)
    canvas.height = Math.round(image.naturalHeight * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Your browser could not prepare this photo.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const compressedPhoto = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Your browser could not compress this photo.'))
      }, 'image/jpeg', 0.82)
    })
    if (compressedPhoto.size > 5 * 1024 * 1024) throw new Error('The resized photo is still larger than the 5 MB upload limit.')
    return compressedPhoto
  } catch (error) {
    if (error instanceof Error && error.message) throw error
    throw new Error('This photo format could not be opened. Try choosing a JPEG or PNG image.')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function renderWorkspace() {
  renderShell()
  renderRecipes()
  document.querySelector('#add-recipe').addEventListener('click', () => openRecipeForm())
  document.querySelector('#recipe-search').addEventListener('input', (event) => {
    searchTerm = event.target.value
    renderRecipes()
    document.querySelector('#recipe-search').value = searchTerm
  })
  document.querySelector('#rating-filter').addEventListener('change', (event) => {
    ratingFilter = event.target.value
    renderRecipes()
    document.querySelector('#rating-filter').value = ratingFilter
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
  document.querySelector('#invite-household')?.addEventListener('click', openInviteDialog)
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
    const matchesRating = ratingFilter === 'all'
      || (ratingFilter === 'unrated' && recipe.averageRating === null)
      || (ratingFilter !== 'unrated' && recipe.averageRating !== null && recipe.averageRating >= Number(ratingFilter))
    return (!query || text.includes(query)) && (activeTag === 'All recipes' || (recipe.tags || []).includes(activeTag)) && matchesRating
  })
  document.querySelector('#recipe-count').textContent = recipes.length
  document.querySelector('#result-count').textContent = `${matching.length} ${matching.length === 1 ? 'recipe' : 'recipes'}`
  const grid = document.querySelector('#recipe-grid')
  if (!matching.length) {
    const hasFilter = recipes.length > 0
    grid.innerHTML = `<div class="empty-state"><span class="empty-illustration">${hasFilter ? '⌕' : '✿'}</span><h2>${hasFilter ? 'No recipes found' : 'Your recipe box is ready'}</h2><p>${hasFilter ? 'Try another search or tag.' : 'Add a favorite to get your collection started.'}</p>${hasFilter ? '' : '<button class="button button-primary" type="button" data-action="add">Add your first recipe</button>'}</div>`
    return
  }
  grid.innerHTML = matching.map((recipe, index) => `<article class="recipe-card" data-open="${escapeHtml(recipe.id)}" tabindex="0" role="button" aria-label="View ${escapeHtml(recipe.title)}"><div class="card-art art-${index % 4}">${recipe.imageUrl ? `<img class="card-photo" src="${escapeHtml(recipe.imageUrl)}" alt="${escapeHtml(recipe.title)}" loading="lazy">` : `<span class="art-sparkle">✳</span><span class="art-letter">${escapeHtml((recipe.title || '?').slice(0, 1).toUpperCase())}</span><span class="art-caption">MADE WITH LOVE</span>`}</div><div class="card-body"><div class="card-tags">${(recipe.tags || []).slice(0, 3).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div><h2>${escapeHtml(recipe.title)}</h2><p class="card-description">${escapeHtml(recipe.description || 'A family favorite waiting to be made.')}</p><div class="card-rating">${renderRatingSummary(recipe)}</div><div class="card-meta"><span>◷ ${recipe.prepTime ? `${escapeHtml(recipe.prepTime)} min` : 'Time not set'}</span><span>♧ ${escapeHtml(recipe.servings || '—')} servings</span></div></div></article>`).join('')
}

function renderRatingSummary(recipe) {
  if (recipe.averageRating === null) return '<span class="rating-empty">☆ Not rated</span>'
  const roundedRating = Math.round(recipe.averageRating)
  const stars = '★'.repeat(roundedRating) + '☆'.repeat(5 - roundedRating)
  const ratingLabel = `${recipe.ratingCount} ${recipe.ratingCount === 1 ? 'rating' : 'ratings'}`
  return `<span class="rating-stars" aria-label="Average rating ${recipe.averageRating.toFixed(1)} out of 5">${stars}</span><span class="rating-score">${recipe.averageRating.toFixed(1)} · ${ratingLabel}</span>`
}

function createIngredientId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function ingredientRow(item = {}) {
  const id = item.id || createIngredientId()
  return `<div class="ingredient-row"><input name="ingredient-id" type="hidden" value="${escapeHtml(id)}"><input name="ingredient-name" placeholder="e.g. lemon" value="${escapeHtml(item.name || '')}" required aria-label="Ingredient to buy"><input name="ingredient-amount" inputmode="decimal" placeholder="Amount" value="${escapeHtml(item.amount || '')}" aria-label="Amount"><select name="ingredient-unit" aria-label="Measurement unit">${['', 'count', 'cup', 'tbsp', 'tsp', 'ml', 'oz', 'lb', 'g', 'can', 'bunch', 'cloves', 'bag'].map((unit) => `<option value="${unit}" ${unit === (item.unit || '') ? 'selected' : ''}>${unit === '' ? 'unit' : unit === 'count' ? 'whole' : unit}</option>`).join('')}</select><input name="ingredient-prep" placeholder="Prep note (e.g. juiced)" value="${escapeHtml(item.prep || '')}" aria-label="Preparation note"><div class="ingredient-actions"><button class="move-ingredient" type="button" data-move="up" aria-label="Move ingredient up" title="Move up">↑</button><button class="move-ingredient" type="button" data-move="down" aria-label="Move ingredient down" title="Move down">↓</button><button class="remove-ingredient" type="button" aria-label="Remove ingredient">×</button></div></div>`
}

function updateIngredientMoveButtons(rows) {
  const ingredientRows = [...rows.querySelectorAll('.ingredient-row')]
  ingredientRows.forEach((row, index) => {
    row.querySelector('[data-move="up"]').disabled = index === 0
    row.querySelector('[data-move="down"]').disabled = index === ingredientRows.length - 1
    row.querySelector('.remove-ingredient').disabled = ingredientRows.length === 1
  })
}

function focusIngredientInput(input, dialog) {
  try {
    input.focus({ preventScroll: true })
  } catch {
    input.focus()
  }

  const revealInput = () => {
    if (!input.isConnected || !dialog.open) return

    const inputRect = input.getBoundingClientRect()
    const dialogRect = dialog.getBoundingClientRect()
    const visibleTop = dialogRect.top + dialog.clientTop
    const visibleBottom = visibleTop + dialog.clientHeight
    const scrollOffset = inputRect.bottom > visibleBottom
      ? inputRect.bottom - visibleBottom
      : inputRect.top < visibleTop ? inputRect.top - visibleTop : 0

    if (scrollOffset) dialog.scrollTop += scrollOffset
  }

  requestAnimationFrame(() => {
    revealInput()
    requestAnimationFrame(revealInput)
  })
  window.setTimeout(revealInput, 250)
}

function ingredientSection(sectionName = 'Ingredients', items = [{}]) {
  const safeItems = items.length ? items : [{}]
  return `<section class="ingredient-section"><div class="ingredient-section-heading"><input name="ingredient-section-name" maxlength="80" value="${escapeHtml(sectionName)}" aria-label="Ingredient group name"><button class="remove-section" type="button" aria-label="Remove ingredient group">Remove group</button></div><div class="ingredient-section-rows">${safeItems.map(ingredientRow).join('')}</div><button class="text-button add-section-ingredient" type="button">＋ Add ingredient to this group</button></section>`
}

function groupIngredients(ingredients = []) {
  const groups = new Map()
  for (const ingredient of ingredients) {
    const name = ingredient.section?.trim() || 'Ingredients'
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name).push(ingredient)
  }
  return [...groups].map(([name, items]) => ({ name, items }))
}

function parseIngredientAmount(amount) {
  const value = amount.trim()
  const mixed = value.match(/^(\d+)\s+(\d+)\/(\d+)$/)
  if (mixed && Number(mixed[3]) > 0) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const fraction = value.match(/^(\d+)\/(\d+)$/)
  if (fraction && Number(fraction[2]) > 0) return Number(fraction[1]) / Number(fraction[2])
  if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return Number(value)
  return null
}

function formatIngredientAmount(value) {
  if (Math.abs(value - Math.round(value)) < 0.01) return String(Math.round(value))
  const whole = Math.floor(value)
  const fraction = value - whole
  const commonFractions = [2, 3, 4, 5, 6, 8, 10, 12, 16]
  let closest = null
  for (const denominator of commonFractions) {
    const numerator = Math.round(fraction * denominator)
    const difference = Math.abs(fraction - numerator / denominator)
    if (!closest || difference < closest.difference) closest = { numerator, denominator, difference }
  }
  if (closest && closest.numerator > 0 && closest.difference < 0.015) {
    let numerator = closest.numerator
    let denominator = closest.denominator
    if (numerator === denominator) return String(whole + 1)
    let divisor = numerator
    let remainder = denominator
    while (remainder) {
      const next = divisor % remainder
      divisor = remainder
      remainder = next
    }
    numerator /= divisor
    denominator /= divisor
    const fractionText = `${numerator}/${denominator}`
    return whole ? `${whole} ${fractionText}` : fractionText
  }
  return String(Number(value.toFixed(2)))
}

function getScaledAmount(amount, multiplier) {
  const parsed = parseIngredientAmount(amount)
  return parsed === null ? amount : formatIngredientAmount(parsed * multiplier)
}

function formatIngredientQuantity(ingredient, multiplier = 1) {
  const scaledAmount = ingredient.amount ? getScaledAmount(ingredient.amount, multiplier) : ''
  const unit = ingredient.unit === 'count' ? 'whole' : ingredient.unit
  return [scaledAmount, unit].filter(Boolean).join(' ')
}

function renderInstructionText(text, ingredients, multiplier) {
  const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]))
  const tokenPattern = /\{\{ingredient:([^}|]+)(?:\|([^}]*))?\}\}/g
  let html = ''
  let previousIndex = 0
  let match
  while ((match = tokenPattern.exec(text))) {
    html += escapeHtml(text.slice(previousIndex, match.index))
    const ingredient = byId.get(match[1])
    if (ingredient) {
      const quantity = formatIngredientQuantity(ingredient, multiplier)
      const label = [quantity, ingredient.name, ingredient.prep].filter(Boolean).join(' ')
      html += `<strong class="instruction-ingredient">${escapeHtml(label)}</strong>`
    } else {
      let fallbackName = 'ingredient'
      if (match[2]) {
        try {
          fallbackName = decodeURIComponent(match[2])
        } catch {
          fallbackName = 'ingredient'
        }
      }
      html += `<strong class="instruction-ingredient missing">${escapeHtml(fallbackName)}</strong>`
    }
    previousIndex = tokenPattern.lastIndex
  }
  return html + escapeHtml(text.slice(previousIndex))
}

function renderInstructions(instructions, ingredients = [], multiplier = 1) {
  const steps = instructions.split(/\r?\n/)
    .map((step) => step.trim().replace(/^(?:(?:step\s*)?\d+\s*[.):\-]\s*|[-*]\s+)/i, ''))
    .filter(Boolean)

  if (!steps.length) return '<p class="instructions">No instructions added yet.</p>'
  return `<ol class="instruction-steps">${steps.map((step) => `<li>${renderInstructionText(step, ingredients, multiplier)}</li>`).join('')}</ol>`
}

function openRecipeForm(recipe) {
  const dialog = document.querySelector('#recipe-dialog')
  const editing = Boolean(recipe)
  const current = recipe
    ? { ...recipe, ingredients: (recipe.ingredients || []).map((ingredient) => ({ ...ingredient, id: ingredient.id || createIngredientId() })) }
    : { title: '', description: '', prepTime: '', servings: 4, tags: [], ingredients: [{ id: createIngredientId(), name: '', amount: '', unit: '' }], instructions: '', imagePath: '', imageUrl: '' }
  let selectedPhoto = null
  let removeExistingPhoto = false
  dialog.innerHTML = `<form class="recipe-form" id="recipe-form"><div class="dialog-heading"><div><p class="eyebrow">${editing ? 'UPDATE YOUR COLLECTION' : 'SAVE SOMETHING DELICIOUS'}</p><h2>${editing ? 'Edit recipe' : 'Add a recipe'}</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div><label class="field">Recipe name<input name="title" required maxlength="100" placeholder="e.g. Sunday tomato pasta" value="${escapeHtml(current.title)}"></label><label class="field">A little about it <span class="optional">(optional)</span><input name="description" maxlength="180" placeholder="Why your family loves it" value="${escapeHtml(current.description)}"></label><div class="field photo-field"><span class="field-label">Dish photo <span class="optional">(optional)</span></span><p class="field-hint">Photos are resized before saving. Choose a picture up to 20 MB.</p><div class="photo-preview" id="photo-preview">${current.imageUrl ? `<img src="${escapeHtml(current.imageUrl)}" alt="Current dish photo">` : '<span class="photo-placeholder">Photo preview</span>'}</div><label class="photo-picker button button-secondary" for="recipe-photo">${current.imagePath ? 'Choose a different photo' : 'Choose a photo'}</label><input class="visually-hidden" id="recipe-photo" type="file" accept="image/*"><button class="text-button photo-remove" id="remove-photo" type="button" ${current.imagePath ? '' : 'hidden'}>Remove photo</button></div><div class="form-row"><label class="field">Prep time <span class="optional">(minutes)</span><input name="prepTime" type="number" min="0" max="1440" inputmode="numeric" placeholder="30" value="${escapeHtml(current.prepTime)}"></label><label class="field">Servings<input name="servings" type="number" min="1" max="100" value="${escapeHtml(current.servings || 4)}" required></label></div><div class="field"><span class="field-label">Ingredients</span><p class="field-hint">Group ingredients by recipe part, such as “Parsley Pesto” and “Salad.” Use the prep note for “juiced,” “chopped,” and similar details.</p><div class="ingredient-list" id="ingredient-list">${(current.ingredients.length ? groupIngredients(current.ingredients).map((group) => ingredientSection(group.name, group.items)) : [ingredientSection()]).join('')}</div><div class="ingredient-undo" id="ingredient-undo" role="status" hidden><span id="ingredient-undo-label"></span><button class="text-button" type="button" id="undo-ingredient">Undo</button></div><button class="text-button" type="button" id="add-ingredient-section">＋ Add another group</button></div><label class="field">Tags <span class="optional">(separate with commas)</span><input name="tags" placeholder="Dinner, family favorite" value="${escapeHtml((current.tags || []).join(', '))}"></label><label class="field">Instructions<p class="field-hint">Write one step per line. To include a measured ingredient, choose it below and insert it where your cursor is. Ingredient references appear as markers here and as measured amounts when viewing.</p><textarea name="instructions" id="recipe-instructions" rows="5" placeholder="Preheat the oven.&#10;Mix the ingredients together.&#10;Bake until golden.">${escapeHtml(current.instructions || '')}</textarea></label><div class="instruction-reference-control"><label class="field">Insert ingredient<select id="instruction-ingredient-select" aria-label="Choose an ingredient to insert"><option value="">Choose an ingredient</option></select></label><button class="button button-secondary" id="insert-instruction-ingredient" type="button" disabled>Insert at cursor</button></div><div class="dialog-actions"><button class="button button-secondary" type="button" data-close>Cancel</button><button class="button button-primary" type="submit">${editing ? 'Save changes' : 'Save recipe'}</button></div></form>`
  dialog.oncancel = (event) => event.preventDefault()
  dialog.showModal()
  dialog.querySelector('[name="title"]').focus()
  const photoInput = dialog.querySelector('#recipe-photo')
  const photoPreview = dialog.querySelector('#photo-preview')
  const removePhotoButton = dialog.querySelector('#remove-photo')
  let photoPreviewUrl = ''
  photoInput.addEventListener('change', () => {
    selectedPhoto = photoInput.files[0] || null
    if (!selectedPhoto) return
    removeExistingPhoto = false
    removePhotoButton.hidden = false
    removePhotoButton.textContent = current.imagePath ? 'Discard new photo' : 'Remove photo'
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
    photoPreviewUrl = URL.createObjectURL(selectedPhoto)
    photoPreview.innerHTML = ''
    const previewImage = document.createElement('img')
    previewImage.src = photoPreviewUrl
    previewImage.alt = 'Selected dish photo preview'
    photoPreview.append(previewImage)
  })
  removePhotoButton.addEventListener('click', () => {
    if (selectedPhoto) {
      selectedPhoto = null
      photoInput.value = ''
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
      photoPreviewUrl = ''
      if (current.imagePath) {
        removePhotoButton.textContent = 'Remove photo'
        photoPreview.innerHTML = `<img src="${escapeHtml(current.imageUrl)}" alt="Current dish photo">`
        return
      }
      removePhotoButton.hidden = true
      photoPreview.innerHTML = '<span class="photo-placeholder">Photo preview</span>'
      return
    }

    removeExistingPhoto = Boolean(current.imagePath)
    removePhotoButton.hidden = true
    photoPreview.innerHTML = '<span class="photo-placeholder">Photo will be removed when you save</span>'
  })
  dialog.addEventListener('close', () => {
    if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl)
  }, { once: true })
  const ingredientList = dialog.querySelector('#ingredient-list')
  const instructionSelect = dialog.querySelector('#instruction-ingredient-select')
  const instructionTextarea = dialog.querySelector('#recipe-instructions')
  const insertInstructionIngredient = dialog.querySelector('#insert-instruction-ingredient')
  const updateInstructionIngredientOptions = () => {
    const selectedId = instructionSelect.value
    const options = [...ingredientList.querySelectorAll('.ingredient-row')]
      .map((row) => ({
        id: row.querySelector('[name="ingredient-id"]').value,
        name: row.querySelector('[name="ingredient-name"]').value.trim(),
        section: row.closest('.ingredient-section').querySelector('[name="ingredient-section-name"]').value.trim(),
      }))
      .filter((ingredient) => ingredient.name)
    instructionSelect.innerHTML = '<option value="">Choose an ingredient</option>' + options.map((ingredient) => `<option value="${escapeHtml(ingredient.id)}" data-name="${escapeHtml(ingredient.name)}">${escapeHtml(ingredient.section && ingredient.section !== 'Ingredients' ? `${ingredient.name} — ${ingredient.section}` : ingredient.name)}</option>`).join('')
    if (options.some((ingredient) => ingredient.id === selectedId)) instructionSelect.value = selectedId
    insertInstructionIngredient.disabled = !instructionSelect.value
  }
  updateInstructionIngredientOptions()
  instructionSelect.addEventListener('change', () => {
    insertInstructionIngredient.disabled = !instructionSelect.value
  })
  insertInstructionIngredient.addEventListener('click', () => {
    const ingredientId = instructionSelect.value
    if (!ingredientId) return
    const ingredientName = instructionSelect.options[instructionSelect.selectedIndex].dataset.name
    const token = `{{ingredient:${ingredientId}|${encodeURIComponent(ingredientName)}}}`
    if (typeof instructionTextarea.setRangeText === 'function') {
      instructionTextarea.setRangeText(token, instructionTextarea.selectionStart, instructionTextarea.selectionEnd, 'end')
    } else {
      const start = instructionTextarea.selectionStart
      const end = instructionTextarea.selectionEnd
      instructionTextarea.value = `${instructionTextarea.value.slice(0, start)}${token}${instructionTextarea.value.slice(end)}`
      instructionTextarea.selectionStart = instructionTextarea.selectionEnd = start + token.length
    }
    instructionTextarea.focus()
  })
  ingredientList.addEventListener('input', (event) => {
    if (event.target.matches('[name="ingredient-name"], [name="ingredient-section-name"]')) updateInstructionIngredientOptions()
  })
  const removedIngredients = []
  const undoIngredient = dialog.querySelector('#undo-ingredient')
  const undoIngredientLabel = dialog.querySelector('#ingredient-undo-label')
  const updateUndoIngredient = () => {
    const lastRemoved = removedIngredients[removedIngredients.length - 1]
    dialog.querySelector('#ingredient-undo').hidden = !lastRemoved
    undoIngredientLabel.textContent = lastRemoved ? `Removed ${lastRemoved.name || 'ingredient'}` : ''
    undoIngredient.textContent = removedIngredients.length > 1 ? `Undo last (${removedIngredients.length})` : 'Undo'
  }
  ingredientList.querySelectorAll('.ingredient-section-rows').forEach(updateIngredientMoveButtons)
  ingredientList.addEventListener('click', (event) => {
    const addIngredientButton = event.target.closest('.add-section-ingredient')
    if (addIngredientButton) {
      const rows = addIngredientButton.closest('.ingredient-section').querySelector('.ingredient-section-rows')
      rows.insertAdjacentHTML('beforeend', ingredientRow())
      updateIngredientMoveButtons(rows)
      updateInstructionIngredientOptions()
      focusIngredientInput(rows.lastElementChild.querySelector('[name="ingredient-name"]'), dialog)
      return
    }

    const moveButton = event.target.closest('[data-move]')
    if (moveButton) {
      const row = moveButton.closest('.ingredient-row')
      const rows = row.closest('.ingredient-section-rows')
      const neighbor = moveButton.dataset.move === 'up' ? row.previousElementSibling : row.nextElementSibling
      if (!neighbor) return
      if (moveButton.dataset.move === 'up') rows.insertBefore(row, neighbor)
      else rows.insertBefore(neighbor, row)
      updateIngredientMoveButtons(rows)
      updateInstructionIngredientOptions()
      focusIngredientInput(row.querySelector('[name="ingredient-name"]'), dialog)
      return
    }

    const removeIngredientButton = event.target.closest('.remove-ingredient')
    if (removeIngredientButton) {
      const row = removeIngredientButton.closest('.ingredient-row')
      const rows = row.closest('.ingredient-section-rows')
      if (rows.querySelectorAll('.ingredient-row').length > 1) {
        removedIngredients.push({ row, rows, nextRow: row.nextElementSibling, section: row.closest('.ingredient-section'), name: row.querySelector('[name="ingredient-name"]').value.trim() })
        row.remove()
        updateIngredientMoveButtons(rows)
        updateInstructionIngredientOptions()
        updateUndoIngredient()
      }
      return
    }

    const removeSectionButton = event.target.closest('.remove-section')
    if (removeSectionButton && ingredientList.querySelectorAll('.ingredient-section').length > 1) {
      const section = removeSectionButton.closest('.ingredient-section')
      for (let index = removedIngredients.length - 1; index >= 0; index -= 1) {
        if (removedIngredients[index].section === section) removedIngredients.splice(index, 1)
      }
      section.remove()
      updateInstructionIngredientOptions()
      updateUndoIngredient()
    }
  })
  undoIngredient.addEventListener('click', () => {
    const removed = removedIngredients.pop()
    if (!removed) return
    if (!removed.rows.isConnected) {
      updateUndoIngredient()
      showMessage('That ingredient group is no longer available, so the ingredient could not be restored.')
      return
    }
    removed.rows.insertBefore(removed.row, removed.nextRow?.parentElement === removed.rows ? removed.nextRow : null)
    updateIngredientMoveButtons(removed.rows)
    updateInstructionIngredientOptions()
    updateUndoIngredient()
    focusIngredientInput(removed.row.querySelector('[name="ingredient-name"]'), dialog)
  })
  dialog.querySelector('#add-ingredient-section').addEventListener('click', () => {
    ingredientList.insertAdjacentHTML('beforeend', ingredientSection('New section'))
    const sections = ingredientList.querySelectorAll('.ingredient-section')
    sections[sections.length - 1].querySelector('[name="ingredient-section-name"]').focus()
    sections[sections.length - 1].querySelector('[name="ingredient-section-name"]').select()
    updateInstructionIngredientOptions()
  })
  ingredientList.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return
    const currentRow = event.target.closest('.ingredient-row')
    if (!currentRow) return

    event.preventDefault()
    const currentName = currentRow.querySelector('[name="ingredient-name"]')
    if (!currentName.value.trim()) {
      currentName.focus()
      return
    }

    const rows = currentRow.closest('.ingredient-section-rows')
    const nextRow = currentRow.nextElementSibling
    if (nextRow) {
      nextRow.querySelector('[name="ingredient-name"]').focus()
      return
    }

    rows.insertAdjacentHTML('beforeend', ingredientRow())
    updateIngredientMoveButtons(rows)
    updateInstructionIngredientOptions()
    focusIngredientInput(rows.lastElementChild.querySelector('[name="ingredient-name"]'), dialog)
  })
  dialog.querySelector('#recipe-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const form = new FormData(event.currentTarget)
      const ingredientSections = [...dialog.querySelectorAll('.ingredient-section')]
      const ingredients = ingredientSections.flatMap((section) => {
        const sectionName = section.querySelector('[name="ingredient-section-name"]').value.trim() || 'Ingredients'
        return [...section.querySelectorAll('.ingredient-row')].map((row) => ({
          id: row.querySelector('[name="ingredient-id"]').value,
          name: row.querySelector('[name="ingredient-name"]').value.trim(),
          amount: row.querySelector('[name="ingredient-amount"]').value.trim(),
          unit: row.querySelector('[name="ingredient-unit"]').value,
          prep: row.querySelector('[name="ingredient-prep"]').value.trim(),
          section: sectionName,
        })).filter((ingredient) => ingredient.name)
      })
      const instructions = form.get('instructions').trim()
      const item = {
        title: form.get('title').trim(),
        description: form.get('description').trim(),
        prep_time: form.get('prepTime') ? Number(form.get('prepTime')) : null,
        servings: Number(form.get('servings')),
        tags: [...new Set(form.get('tags').split(',').map((tag) => tag.trim()).filter(Boolean))],
        ingredients,
        instructions,
        household_id: household.id,
      }
      if (editing && removeExistingPhoto) item.image_path = null
      const result = editing
        ? await supabase.from('recipes').update(item).eq('id', current.id).select('id').single()
        : await supabase.from('recipes').insert(item).select('id').single()
      if (result.error) throw result.error

      const recipeId = result.data.id
      let photoWarning = ''
      if (selectedPhoto) {
        let uploadedPath = ''
        try {
          const compressedPhoto = await compressRecipeImage(selectedPhoto)
          uploadedPath = `${household.id}/${recipeId}/${crypto.randomUUID()}.jpg`
          const { error: uploadError } = await supabase.storage.from('recipe-images').upload(uploadedPath, compressedPhoto, { contentType: 'image/jpeg', cacheControl: '3600', upsert: false })
          if (uploadError) throw uploadError
          const { error: pathError } = await supabase.from('recipes').update({ image_path: uploadedPath }).eq('id', recipeId)
          if (pathError) {
            await supabase.storage.from('recipe-images').remove([uploadedPath])
            throw pathError
          }
          if (editing && current.imagePath) {
            const { error: removeError } = await supabase.storage.from('recipe-images').remove([current.imagePath])
            if (removeError) photoWarning = `Recipe saved, but the previous photo could not be removed from storage: ${removeError.message}`
          }
        } catch (photoError) {
          console.error('Could not save recipe photo:', photoError)
          photoWarning = `Recipe details were saved, but the photo could not be saved: ${photoError.message}`
        }
      } else if (editing && removeExistingPhoto && current.imagePath) {
        const { error: removeError } = await supabase.storage.from('recipe-images').remove([current.imagePath])
        if (removeError) {
          console.error('Could not remove recipe photo:', removeError)
          photoWarning = `Recipe saved without its photo, but the stored image could not be deleted: ${removeError.message}`
        }
      }

      await loadRecipes()
      renderRecipes()
      dialog.close()
      showMessage(photoWarning || 'Recipe saved and synced with your household.', photoWarning ? 'error' : 'success')
    } catch (error) {
      console.error('Could not save recipe:', error)
      showMessage(`Could not save recipe: ${error.message}`)
    } finally {
      setBusy(false)
    }
  })
}

function openRecipeDetails(id) {
  const recipe = recipes.find((item) => item.id === id)
  if (!recipe) return
  const dialog = document.querySelector('#detail-dialog')
  const ingredients = recipe.ingredients || []
  dialog.innerHTML = `<div class="dialog-heading"><div><p class="eyebrow">FROM YOUR RECIPE BOX</p><h2>${escapeHtml(recipe.title)}</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div>${recipe.imageUrl ? `<img class="detail-photo" src="${escapeHtml(recipe.imageUrl)}" alt="${escapeHtml(recipe.title)}">` : ''}<p class="detail-description">${escapeHtml(recipe.description || 'A family favorite waiting to be made.')}</p><div class="detail-tags">${(recipe.tags || []).map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div><div class="recipe-rating-panel"><div><h3>Family rating</h3><div class="detail-rating-summary">${renderRatingSummary(recipe)}</div></div><div class="your-rating"><span>Your rating</span><div class="rating-buttons" role="group" aria-label="Rate this recipe">${[1, 2, 3, 4, 5].map((rating) => `<button class="rating-button ${recipe.ownRating >= rating ? 'chosen' : ''}" type="button" data-rate="${rating}" data-recipe-id="${escapeHtml(recipe.id)}" aria-label="Rate ${rating} out of 5 stars" aria-pressed="${recipe.ownRating === rating}">★</button>`).join('')}</div></div></div><div class="batch-control"><label for="recipe-scale">Batch size</label><select id="recipe-scale" aria-label="Recipe batch size"><option value="0.5">½×</option><option value="1" selected>1×</option><option value="1.5">1½×</option><option value="2">2×</option><option value="3">3×</option><option value="4">4×</option></select></div><div class="detail-meta"><span>◷ ${recipe.prepTime ? `${escapeHtml(recipe.prepTime)} min` : 'Time not set'}</span><span>♧ Serves <span id="scaled-servings">${escapeHtml(recipe.servings)}</span></span></div><div class="detail-section"><h3>Ingredients</h3><div id="detail-ingredients-list">${groupIngredients(ingredients).map((group) => `<section class="detail-ingredient-group"><h4>${escapeHtml(group.name)}</h4><ul class="detail-ingredients">${group.items.map((item) => `<li><span>${escapeHtml(item.name)}${item.prep ? `, ${escapeHtml(item.prep)}` : ''}</span><strong data-base-amount="${escapeHtml(item.amount || '')}" data-unit="${escapeHtml(item.unit || '')}">${escapeHtml(formatIngredientQuantity(item))}</strong></li>`).join('')}</ul></section>`).join('')}</div></div><div class="detail-section"><h3>Instructions</h3><div id="detail-instructions">${renderInstructions(recipe.instructions || '', ingredients)}</div></div><div class="dialog-actions detail-actions"><button class="button button-danger" type="button" data-delete="${escapeHtml(id)}">Delete</button><span class="action-spacer"></span><button class="button button-secondary" type="button" data-close>Close</button><button class="button button-primary" type="button" data-edit="${escapeHtml(id)}">Edit recipe</button></div>`
  dialog.querySelector('#recipe-scale').addEventListener('change', (event) => {
    const multiplier = Number(event.target.value)
    dialog.querySelectorAll('[data-base-amount]').forEach((amountElement) => {
      amountElement.textContent = formatIngredientQuantity({ amount: amountElement.dataset.baseAmount, unit: amountElement.dataset.unit }, multiplier)
    })
    const servings = Number(recipe.servings)
    dialog.querySelector('#scaled-servings').textContent = Number.isFinite(servings) ? formatIngredientAmount(servings * multiplier) : recipe.servings
    dialog.querySelector('#detail-instructions').innerHTML = renderInstructions(recipe.instructions || '', ingredients, multiplier)
  })
  if (!dialog.open) dialog.showModal()
}

async function openInviteDialog() {
  const dialog = document.querySelector('#invite-dialog')
  dialog.innerHTML = `<div class="dialog-heading"><div><p class="eyebrow">YOUR SHARED KITCHEN</p><h2>Invite family</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div><p class="detail-description">Create a private invite code. Share it only with people you want in your household; it expires in seven days.</p><div id="invite-result"></div><div class="dialog-actions"><button class="button button-secondary" type="button" data-close>Close</button><button class="button button-primary" id="create-invite" type="button">Create invite code</button></div>`
  dialog.showModal()
  dialog.querySelector('#create-invite').addEventListener('click', async (event) => {
    event.currentTarget.disabled = true
    try {
      const random = new Uint8Array(32)
      crypto.getRandomValues(random)
      const token = [...random].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
      const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
      const { error } = await supabase.rpc('create_household_invite', { p_token_hash: tokenHash, p_household_id: household.id })
      if (error) throw error
      dialog.querySelector('#invite-result').innerHTML = `<label class="field">Invite code<input id="invite-code" readonly value="${token}"></label><button class="button button-secondary" id="copy-invite" type="button">Copy invite code</button><p class="field-hint">This code is shown only once. Anyone with it can join your kitchen for seven days.</p>`
      dialog.querySelector('#copy-invite').addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(token)
          showMessage('Invite code copied.', 'success')
        } catch (error) {
          console.error('Could not copy invite code:', error)
          showMessage('Copy was blocked by the browser. Select and copy the code manually.')
        }
      })
    } catch (error) {
      console.error('Could not create household invite:', error)
      showMessage(`Could not create invite: ${error.message}`)
      event.currentTarget.disabled = false
    }
  })
}

async function importLocalRecipes() {
  try {
    const local = JSON.parse(localStorage.getItem(localStorageKey) || '[]')
    if (!Array.isArray(local) || !local.length) return
    const rows = local.map((recipe) => ({
      household_id: household.id,
      title: recipe.title,
      description: recipe.description || '',
      prep_time: recipe.prepTime ? Number(recipe.prepTime) : null,
      servings: Number(recipe.servings || 4),
      tags: recipe.tags || [],
      ingredients: recipe.ingredients || [],
      instructions: recipe.instructions || '',
    }))
    const { error } = await supabase.from('recipes').insert(rows)
    if (error) throw error
    localStorage.removeItem(localStorageKey)
    await loadRecipes()
    renderWorkspace()
    showMessage(`${rows.length} recipe${rows.length === 1 ? '' : 's'} imported from this browser.`, 'success')
  } catch (error) {
    console.error('Could not import local recipes:', error)
    showMessage(`Could not import local recipes: ${error.message}`)
  }
}

async function handleSignOut() {
  setBusy(true)
  const { error } = await supabase.auth.signOut()
  if (error) {
    console.error('Could not sign out:', error)
    showMessage(`Could not sign out: ${error.message}`)
  }
  setBusy(false)
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('#sign-out')) handleSignOut()
  const rateButton = event.target.closest('[data-rate][data-recipe-id]')
  if (rateButton) {
    rateButton.disabled = true
    try {
      const recipeId = rateButton.dataset.recipeId
      const rating = Number(rateButton.dataset.rate)
      const { error } = await supabase.from('recipe_ratings').upsert({ recipe_id: recipeId, user_id: session.user.id, rating }, { onConflict: 'recipe_id,user_id' })
      if (error) throw error
      await loadRecipes()
      renderRecipes()
      openRecipeDetails(recipeId)
      showMessage('Your rating was saved.', 'success')
    } catch (error) {
      console.error('Could not save recipe rating:', error)
      rateButton.disabled = false
      showMessage(`Could not save your rating: ${error.message}`)
    }
    return
  }
  const dialog = event.target.closest('dialog')
  if (!dialog) return
  if (event.target.closest('[data-close]')) dialog.close()
  const editButton = event.target.closest('[data-edit]')
  if (editButton) {
    const recipe = recipes.find((item) => item.id === editButton.dataset.edit)
    dialog.close()
    openRecipeForm(recipe)
  }
  const deleteButton = event.target.closest('[data-delete]')
  if (deleteButton && window.confirm('Delete this recipe? This cannot be undone.')) {
    const recipe = recipes.find((item) => item.id === deleteButton.dataset.delete)
    ;(async () => {
      if (recipe?.imagePath) {
        const { error: imageError } = await supabase.storage.from('recipe-images').remove([recipe.imagePath])
        if (imageError) throw imageError
      }
      const { error } = await supabase.from('recipes').delete().eq('id', deleteButton.dataset.delete)
      if (error) throw error
      recipes = recipes.filter((item) => item.id !== deleteButton.dataset.delete)
      renderRecipes()
      dialog.close()
      showMessage('Recipe deleted.', 'success')
    })().catch((error) => {
      console.error('Could not delete recipe:', error)
      showMessage(`Could not delete recipe: ${error.message}`)
    })
  }
})

document.addEventListener('submit', async (event) => {
  if (event.target.id === 'sign-in-form') {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const email = new FormData(event.target).get('email').trim()
      const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.origin } })
      if (error) throw error
      renderAuth('Check your email for a secure sign-in link. Open the link to continue to Gather.')
    } catch (error) {
      console.error('Could not send sign-in link:', error)
      renderAuth(`Could not send sign-in link: ${error.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }
  if (event.target.id === 'create-household-form' || event.target.id === 'join-household-form') {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      if (event.target.id === 'create-household-form') {
        const name = new FormData(event.target).get('name').trim()
        const { error } = await supabase.rpc('create_household', { p_name: name })
        if (error) throw error
      } else {
        const code = new FormData(event.target).get('code').trim().toLowerCase()
        if (!/^[a-f0-9]{64}$/.test(code)) throw new Error('That invite code does not look valid. Check that you copied the full code.')
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
        const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
        const { error } = await supabase.rpc('join_household', { p_token_hash: tokenHash })
        if (error) throw error
      }
      await loadHousehold()
      if (household && localStorage.getItem(localStorageKey)) {
        const local = JSON.parse(localStorage.getItem(localStorageKey) || '[]')
        if (Array.isArray(local) && local.length && window.confirm(`Import ${local.length} recipe${local.length === 1 ? '' : 's'} saved in this browser into the shared household?`)) await importLocalRecipes()
      }
    } catch (error) {
      console.error('Could not set up household:', error)
      showMessage(`Could not continue: ${error.message}`)
    } finally {
      setBusy(false)
    }
  }
})

async function initialize() {
  if (!isSupabaseConfigured) {
    app.innerHTML = `<main class="auth-page"><section class="auth-card"><h1>Connect Supabase</h1><p class="auth-description">Add your project URL and publishable key to the local <code>.env.local</code> file, then restart the Vite development server.</p></section></main>`
    return
  }
  renderAuth()
  const { data, error } = await supabase.auth.getSession()
  if (error) {
    console.error('Could not read sign-in session:', error)
    renderAuth(`Could not connect to Supabase: ${error.message}`, 'error')
    return
  }
  session = data.session
  if (session) {
    try {
      await loadHousehold()
    } catch (loadError) {
      console.error('Could not load household data:', loadError)
      app.innerHTML = `<main class="auth-page"><section class="auth-card"><h1>Could not load your kitchen</h1><p class="auth-description">${escapeHtml(loadError.message)}</p><p class="auth-footnote">Check that the database setup script has been run in Supabase, then reload this page.</p><button class="button button-secondary" id="sign-out" type="button">Sign out</button></section></main>`
    }
  }
  supabase.auth.onAuthStateChange((_event, nextSession) => {
    const previousUserId = session?.user?.id
    session = nextSession
    if (!session) {
      household = null
      householdRole = null
      recipes = []
      renderAuth()
      return
    }
    if (previousUserId === session.user.id && household) return
    setTimeout(() => {
      loadHousehold().catch((loadError) => {
        console.error('Could not load household data:', loadError)
        showMessage(`Could not load your kitchen: ${loadError.message}`)
      })
    }, 0)
  })
}

initialize()
