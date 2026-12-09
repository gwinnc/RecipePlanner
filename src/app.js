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
let authView = 'signin'
let passwordRecoveryMode = false
let authInitialized = false
let household = null
let householdRole = null
let recipes = []
let activeTag = 'All recipes'
let searchTerm = ''
let ratingFilter = 'all'
let busy = false
let currentPage = 'recipes'
let plannedMeals = []
let manualGroceryItems = []
let groceryChecks = new Set()
let groceryStaples = new Set()
let groceryItemStores = new Map()
let groceryBuyAsNotes = new Map()
let showUsuallyHave = false
let planStartDate = getPlanStartDate()
const defaultGroceryStore = 'Whole Foods'
const groceryStores = [defaultGroceryStore, 'Kroger', "BJ's", 'Publix', 'Target', 'Trader Joe’s', 'Ellwood Thompson’s', 'Glen Allen Market', 'Good Foods', 'Wal-Mart', 'Amazon']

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

function showDialogMessage(dialog, message, type = 'error') {
  const element = dialog.querySelector('.dialog-message')
  if (!element) {
    showMessage(message, type)
    return
  }
  element.textContent = message
  element.className = `dialog-message app-message ${type}`
  element.hidden = false
}

function setBusy(value) {
  busy = value
  document.querySelectorAll('button[type="submit"]').forEach((button) => {
    button.disabled = value
  })
}

function renderAuth(message = '', messageType = 'success') {
  let content = ''
  if (passwordRecoveryMode) {
    content = `<p class="auth-description">Choose a password for your Gather account. You can use it to sign in on this phone without requesting another email link.</p><form id="update-password-form"><label class="field">New password<input name="password" type="password" autocomplete="new-password" minlength="8" required></label><label class="field">Confirm new password<input name="confirm_password" type="password" autocomplete="new-password" minlength="8" required></label><button class="button button-primary auth-submit" type="submit">Save password</button></form>`
  } else if (session) {
    content = '<button class="button button-secondary" id="sign-out" type="button">Sign out</button>'
  } else if (authView === 'recovery') {
    content = `<p class="auth-description">Enter your account email and we’ll send a one-time password reset link.</p><form id="reset-password-form"><label class="field">Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><button class="button button-primary auth-submit" type="submit">Send password reset link</button></form><button class="text-button auth-mode-button" type="button" data-auth-view="signin">Back to sign in</button>`
  } else {
    content = `<p class="auth-description">Sign in with your password. Your session stays on this device so you can return to your list without requesting email each time.</p><form id="sign-in-form"><label class="field">Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required minlength="8"></label><button class="button button-primary auth-submit" type="submit">Sign in</button></form><div class="auth-alternatives"><button class="text-button" type="button" data-auth-view="recovery">Forgot password?</button><button class="text-button" type="button" data-auth-view="email">Use an email sign-in link</button></div>`
  }
  if (authView === 'email' && !passwordRecoveryMode && !session) {
    content = `<p class="auth-description">Enter your email and we’ll send you a secure sign-in link. Open it from this device to continue.</p><form id="sign-in-form"><label class="field">Email address<input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="you@example.com"></label><button class="button button-primary auth-submit" type="submit">Email me a sign-in link</button></form><button class="text-button auth-mode-button" type="button" data-auth-view="signin">Sign in with password</button>`
  }
  app.innerHTML = `<main class="auth-page"><div class="auth-theme-control">${themeControl()}</div><a class="brand" href="#" aria-label="Gather"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a><section class="auth-card"><p class="eyebrow">A LITTLE INSPIRATION, EVERY DAY</p><h1>${passwordRecoveryMode ? 'Set your password' : 'Your family recipe box'}</h1>${message ? `<p class="app-message ${messageType}" role="status">${escapeHtml(message)}</p>` : ''}${content}<p class="auth-footnote">Your recipes are private to your household.</p></section></main>`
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
  app.innerHTML = `<header class="topbar"><a class="brand" href="#recipes" aria-label="Gather home"><span class="brand-mark">g</span><span>gather<span class="brand-period">.</span></span></a><div class="topbar-right"><span class="household-label"><span class="online-dot"></span>${escapeHtml(household.name)}</span>${themeControl()}${householdRole === 'owner' ? '<button class="button button-secondary invite-button" id="invite-household" type="button">Invite family</button>' : ''}<span class="avatar" title="${escapeHtml(session.user.email)}">${escapeHtml((session.user.email || 'U').slice(0, 1).toUpperCase())}</span><button class="sign-out-button" id="sign-out" type="button">Sign out</button></div></header><nav class="mobile-navigation" aria-label="Main navigation"><button class="mobile-nav-item active" type="button" data-page="recipes">Recipes</button><button class="mobile-nav-item" type="button" data-page="planner">Meal plan</button><button class="mobile-nav-item" type="button" data-page="grocery">Grocery list</button></nav><div class="layout"><aside class="sidebar" aria-label="Main navigation"><p class="nav-heading">YOUR KITCHEN</p><button class="nav-item active" type="button" data-page="recipes"><span class="nav-icon">▤</span>Recipes<span class="nav-count" id="recipe-count">${recipes.length}</span></button><button class="nav-item" type="button" data-page="planner"><span class="nav-icon">▦</span>Meal plan</button><button class="nav-item" type="button" data-page="grocery"><span class="nav-icon">☷</span>Grocery list</button><div class="sidebar-note"><span class="note-icon">✳</span><p>Recipes are shared securely with members of your kitchen.</p></div></aside><main class="main-content" id="main-content"></main></div><dialog id="recipe-dialog" class="recipe-dialog"></dialog><dialog id="detail-dialog" class="recipe-dialog detail-dialog"></dialog><dialog id="invite-dialog" class="recipe-dialog"></dialog><dialog id="plan-dialog" class="recipe-dialog"></dialog><dialog id="prep-task-dialog" class="recipe-dialog"></dialog>`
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
  currentPage = 'recipes'
  renderShell()
  document.querySelectorAll('[data-page]').forEach((button) => {
    button.addEventListener('click', () => showPage(button.dataset.page))
  })
  document.querySelector('#invite-household')?.addEventListener('click', openInviteDialog)
  renderRecipePage()
}

function renderRecipePage() {
  document.querySelector('#main-content').innerHTML = `<div id="app-message" class="app-message" hidden></div><div class="page-heading"><div><p class="eyebrow">A LITTLE INSPIRATION, EVERY DAY</p><h1>Your recipes</h1><p class="page-subtitle">All the good things you love to cook, in one place.</p></div><button class="button button-primary" id="add-recipe" type="button"><span aria-hidden="true">＋</span> Add a recipe</button></div><div class="toolbar"><label class="search-box"><span aria-hidden="true">⌕</span><input id="recipe-search" type="search" placeholder="Search recipes or ingredients" aria-label="Search recipes or ingredients"></label><label class="rating-filter-label">Rating<select id="rating-filter" aria-label="Filter by rating"><option value="all">Any rating</option><option value="4">4 stars & up</option><option value="3">3 stars & up</option><option value="5">5 stars</option><option value="unrated">Not rated</option></select></label><span class="result-count" id="result-count"></span></div><div class="tag-filters" id="tag-filters" aria-label="Filter by tag"></div><section class="recipe-grid" id="recipe-grid" aria-live="polite"></section><p class="save-status" id="save-status">Synced with your household</p>`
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
}

function getPlanStartDate(date = new Date()) {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  return toDateKey(monday)
}

function toDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00`)
  date.setDate(date.getDate() + days)
  return toDateKey(date)
}

function getRepeatDates(startDate, endDate, repeatMode, weekdays = []) {
  if (repeatMode === 'once') return [startDate]
  const dates = []
  for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
    const weekday = new Date(`${date}T12:00:00`).getDay()
    if (repeatMode === 'once' || repeatMode === 'daily' || weekdays.includes(weekday)) dates.push(date)
  }
  return dates
}

function formatPlanDate(dateKey, options = { weekday: 'long', month: 'short', day: 'numeric' }) {
  return new Intl.DateTimeFormat(undefined, options).format(new Date(`${dateKey}T12:00:00`))
}

async function showPage(page) {
  currentPage = page
  document.querySelectorAll('[data-page]').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === page)
  })
  if (page === 'recipes') {
    renderRecipePage()
    return
  }
  try {
    await loadPlannedMeals()
    if (page === 'planner') renderMealPlanner()
    else {
      await loadGroceryState()
      renderGroceryList()
    }
  } catch (error) {
    console.error(`Could not load ${page === 'planner' ? 'meal plan' : 'grocery list'}:`, error)
    document.querySelector('#main-content').innerHTML = `<div id="app-message" class="app-message" role="alert">Could not load the ${page === 'planner' ? 'meal plan' : 'grocery list'}: ${escapeHtml(error.message)}. Confirm that the required Supabase migrations have been applied.</div>`
  }
}

async function loadPlannedMeals() {
  const endDate = addDays(planStartDate, 13)
  const { data, error } = await supabase.from('meal_plan_entries').select('*').eq('household_id', household.id).gte('planned_date', planStartDate).lte('planned_date', endDate).order('planned_date').order('meal_type')
  if (error) throw error
  plannedMeals = data
}

function escapeIcsText(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
}

function foldIcsLine(line) {
  const encoder = new TextEncoder()
  const lines = []
  let current = ''
  let byteLength = 0
  for (const character of line) {
    const characterLength = encoder.encode(character).length
    if (byteLength + characterLength > 75) {
      lines.push(current)
      current = ` ${character}`
      byteLength = characterLength + 1
    } else {
      current += character
      byteLength += characterLength
    }
  }
  lines.push(current)
  return lines.join('\r\n')
}

function downloadPrepCalendar() {
  const events = plannedMeals.flatMap((meal) => {
    const recipe = recipes.find((item) => item.id === meal.recipe_id)
    return (meal.prep_tasks || [])
      .filter((task) => !task.completed && !Number.isNaN(new Date(task.due_at).getTime()))
      .map((task) => ({ meal, task, recipeTitle: recipe?.title || 'Planned meal' }))
  })
  if (!events.length) {
    showMessage('There are no outstanding prep steps to add to your calendar.', 'success')
    return
  }
  const formatCalendarDate = (date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
  const calendarLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gather//Meal Planner//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  for (const { meal, task, recipeTitle } of events) {
    const dueAt = new Date(task.due_at)
    const endsAt = new Date(dueAt.getTime() + 15 * 60 * 1000)
    calendarLines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(task.id)}@gather.local`,
      `DTSTAMP:${formatCalendarDate(new Date())}`,
      `DTSTART:${formatCalendarDate(dueAt)}`,
      `DTEND:${formatCalendarDate(endsAt)}`,
      `SUMMARY:${escapeIcsText(`Prep: ${task.title}`)}`,
      `DESCRIPTION:${escapeIcsText(`For ${recipeTitle} (${meal.meal_type}) planned on ${meal.planned_date}.`)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Upcoming recipe prep step',
      'TRIGGER:-PT30M',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  calendarLines.push('END:VCALENDAR')
  const calendar = `${calendarLines.map(foldIcsLine).join('\r\n')}\r\n`
  const url = URL.createObjectURL(new Blob([calendar], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `gather-prep-reminders-${planStartDate}.ics`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  showMessage('Calendar file downloaded with a 30-minute alert for each prep step. Open or import it in your calendar app; available alert options depend on that app.', 'success')
}

function renderMealPlanner() {
  const endDate = addDays(planStartDate, 13)
  document.querySelector('#main-content').innerHTML = `<div id="app-message" class="app-message" hidden></div><div class="page-heading planner-heading"><div><p class="eyebrow">MAKE THE NEXT TWO WEEKS EASIER</p><h1>Meal plan</h1><p class="page-subtitle">Plan the meals you want, then add prep steps like soaking beans the night before.</p></div><div class="planner-heading-actions"><button class="button button-secondary" type="button" id="export-prep-calendar">Add prep to calendar</button><button class="button button-primary" type="button" data-add-meal="${planStartDate}">＋ Add a meal</button></div></div><div class="planner-period"><button class="button button-secondary" type="button" data-period-shift="-14" aria-label="Previous two weeks">← Previous</button><strong>${escapeHtml(formatPlanDate(planStartDate, { month: 'short', day: 'numeric' }))} – ${escapeHtml(formatPlanDate(endDate, { month: 'short', day: 'numeric', year: 'numeric' }))}</strong><button class="button button-secondary" type="button" data-period-shift="14" aria-label="Next two weeks">Next →</button></div><div class="meal-plan-grid">${Array.from({ length: 14 }, (_, index) => renderPlanDay(addDays(planStartDate, index))).join('')}</div><p class="save-status">Your plan is shared with your household.</p>`
  const main = document.querySelector('#main-content')
  main.querySelector('#export-prep-calendar').addEventListener('click', downloadPrepCalendar)
  main.querySelectorAll('[data-period-shift]').forEach((button) => {
    button.addEventListener('click', async () => {
      planStartDate = addDays(planStartDate, Number(button.dataset.periodShift))
      await showPage('planner')
    })
  })
  main.onclick = handlePlannerClick
  main.onchange = handlePlannerChange
}

function renderPlanDay(dateKey) {
  const mealOrder = { breakfast: 0, lunch: 1, dinner: 2 }
  const meals = plannedMeals.filter((meal) => meal.planned_date === dateKey).sort((a, b) => mealOrder[a.meal_type] - mealOrder[b.meal_type])
  return `<section class="plan-day"><header><h2>${escapeHtml(formatPlanDate(dateKey))}</h2><span>${meals.length} ${meals.length === 1 ? 'meal' : 'meals'}</span></header>${meals.length ? meals.map(renderPlannedMeal).join('') : '<p class="plan-day-empty">No meals planned</p>'}<button class="text-button plan-add-meal" type="button" data-add-meal="${dateKey}">＋ Add a meal</button></section>`
}

function renderPlannedMeal(meal) {
  const recipe = recipes.find((item) => item.id === meal.recipe_id)
  const tasks = [...(meal.prep_tasks || [])].sort((a, b) => new Date(a.due_at) - new Date(b.due_at))
  return `<article class="planned-meal"><div class="planned-meal-heading"><div><span class="meal-type-label">${escapeHtml(meal.meal_type)}</span><h3>${escapeHtml(recipe?.title || 'Recipe unavailable')}</h3></div><button class="icon-button small-icon-button" type="button" data-edit-meal="${escapeHtml(meal.id)}" aria-label="Edit planned meal">⋯</button></div><p class="planned-meal-meta">${meal.multiplier}×${recipe?.servings ? ` · Serves ${escapeHtml(formatIngredientAmount(recipe.servings * Number(meal.multiplier)))}` : ''}</p>${tasks.length ? `<ul class="planned-prep-list">${tasks.map((task) => `<li class="${task.completed ? 'completed' : ''}"><label><input type="checkbox" data-toggle-prep="${escapeHtml(meal.id)}" data-task-id="${escapeHtml(task.id)}" ${task.completed ? 'checked' : ''}><span>${escapeHtml(task.title)}<small>${escapeHtml(formatPrepDue(task.due_at))}</small></span></label><button type="button" data-delete-prep="${escapeHtml(meal.id)}" data-task-id="${escapeHtml(task.id)}" aria-label="Remove prep task">×</button></li>`).join('')}</ul>` : ''}<div class="planned-meal-actions"><button class="text-button" type="button" data-add-prep="${escapeHtml(meal.id)}">＋ Prep step</button><button class="text-button remove-planned-meal" type="button" data-delete-meal="${escapeHtml(meal.id)}">Remove</button></div></article>`
}

function formatPrepDue(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Scheduled prep' : new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

function openPlanMealDialog(dateKey, existingMeal = null) {
  const dialog = document.querySelector('#plan-dialog')
  const selectedRecipeId = existingMeal?.recipe_id || recipes[0]?.id || ''
  const options = recipes.map((recipe) => `<option value="${escapeHtml(recipe.id)}" ${recipe.id === selectedRecipeId ? 'selected' : ''}>${escapeHtml(recipe.title)}</option>`).join('')
  const existingSeries = existingMeal?.repeat_group_id
    ? plannedMeals.filter((meal) => meal.repeat_group_id === existingMeal.repeat_group_id)
    : existingMeal ? [existingMeal] : []
  const selectedDate = existingSeries.length ? existingSeries.map((meal) => meal.planned_date).sort()[0] : existingMeal?.planned_date || dateKey
  const endDate = addDays(planStartDate, 13)
  const selectedWeekday = new Date(`${selectedDate}T12:00:00`).getDay()
  const repeatModeValue = existingMeal?.repeat_mode || 'once'
  const repeatUntil = existingMeal?.repeat_until || (existingSeries.length ? existingSeries.map((meal) => meal.planned_date).sort().at(-1) : selectedDate)
  const repeatWeekdays = existingMeal?.repeat_weekdays?.length ? existingMeal.repeat_weekdays : [selectedWeekday]
  let repeatUntilTouched = false
  const hasSavedRepeatSchedule = Boolean(existingMeal?.repeat_group_id || existingMeal?.repeat_until)
  const repeatControls = `<label class="field">Repeat<select name="repeat_mode"><option value="once" ${repeatModeValue === 'once' ? 'selected' : ''}>Just this day</option><option value="daily" ${repeatModeValue === 'daily' ? 'selected' : ''}>Every day</option><option value="weekdays" ${repeatModeValue === 'weekdays' ? 'selected' : ''}>Choose weekdays</option></select></label><div class="repeat-range" ${repeatModeValue === 'once' ? 'hidden' : ''}><label class="field">Repeat through<input name="repeat_until" type="date" value="${escapeHtml(repeatUntil)}" min="${escapeHtml(planStartDate)}" max="${escapeHtml(endDate)}"></label><p class="field-hint">Choose dates within the displayed two-week period.</p><fieldset class="weekday-picker" ${repeatModeValue !== 'weekdays' ? 'hidden' : ''}><legend>Repeat on</legend>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((day, index) => `<label><input type="checkbox" name="repeat_weekday" value="${index}" ${repeatWeekdays.includes(index) ? 'checked' : ''}><span>${day.slice(0, 3)}</span></label>`).join('')}</fieldset></div>`
  dialog.innerHTML = `<form id="plan-meal-form" data-meal-id="${escapeHtml(existingMeal?.id || '')}"><div class="dialog-heading"><div><p class="eyebrow">YOUR TWO-WEEK PLAN</p><h2>${existingMeal ? 'Edit planned meal' : 'Add a meal'}</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div>${existingMeal?.repeat_group_id ? '<p class="field-hint">Repeat changes apply to all dates in this series. Prep steps stay with their existing dates.</p>' : ''}${recipes.length ? `<label class="field">Recipe<select name="recipe_id" required>${options}</select></label>` : '<p class="field-hint">Add a recipe before planning a meal.</p>'}<label class="field">Start date<input name="planned_date" type="date" value="${escapeHtml(selectedDate)}" min="${escapeHtml(planStartDate)}" max="${escapeHtml(endDate)}" required></label>${repeatControls}<label class="field">Meal type<select name="meal_type" required>${['breakfast', 'lunch', 'dinner'].map((type) => `<option value="${type}" ${type === (existingMeal?.meal_type || 'dinner') ? 'selected' : ''}>${type[0].toUpperCase()}${type.slice(1)}</option>`).join('')}</select></label><label class="field">Batch size<select name="multiplier">${[0.5, 1, 1.5, 2, 3, 4].map((value) => `<option value="${value}" ${Number(existingMeal?.multiplier || 1) === value ? 'selected' : ''}>${value}×</option>`).join('')}</select></label><div class="dialog-actions"><button class="button button-secondary" type="button" data-close>Cancel</button><button class="button button-primary" type="submit" ${recipes.length ? '' : 'disabled'}>Save meal</button></div></form>`
  dialog.querySelector('.dialog-heading').insertAdjacentHTML('afterend', '<div class="dialog-message app-message" hidden></div>')
  const repeatMode = dialog.querySelector('[name="repeat_mode"]')
  const repeatUntilInput = dialog.querySelector('[name="repeat_until"]')
  repeatUntilInput.addEventListener('input', () => {
    repeatUntilTouched = true
  })
  repeatMode.addEventListener('change', () => {
    const repeatRange = dialog.querySelector('.repeat-range')
    repeatRange.hidden = repeatMode.value === 'once'
    dialog.querySelector('.weekday-picker').hidden = repeatMode.value !== 'weekdays'
    if (repeatMode.value !== 'once' && !repeatUntilTouched && !hasSavedRepeatSchedule) repeatUntilInput.value = endDate
  })
  dialog.querySelector('[name="planned_date"]').addEventListener('change', (event) => {
    if (repeatMode.value === 'once') {
      const weekday = new Date(`${event.target.value}T12:00:00`).getDay()
      dialog.querySelectorAll('[name="repeat_weekday"]').forEach((checkbox) => {
        checkbox.checked = Number(checkbox.value) === weekday
      })
    }
    const repeatUntil = dialog.querySelector('[name="repeat_until"]')
    if (repeatUntil && repeatUntil.value < event.target.value) repeatUntil.value = event.target.value
  })
  dialog.querySelector('#plan-meal-form').addEventListener('submit', handlePlannerSubmit)
  dialog.showModal()
}

function openPrepTaskDialog(mealId) {
  const meal = plannedMeals.find((item) => item.id === mealId)
  if (!meal) return
  const dialog = document.querySelector('#prep-task-dialog')
  dialog.innerHTML = `<form id="prep-task-form" data-meal-id="${escapeHtml(meal.id)}"><div class="dialog-heading"><div><p class="eyebrow">GET AHEAD ON PREP</p><h2>Add prep step</h2></div><button class="icon-button" type="button" data-close aria-label="Close">×</button></div><p class="field-hint">For dried beans, choose “Night before” to schedule soaking the evening before this meal.</p><label class="field">Prep task<input name="title" maxlength="120" required placeholder="e.g. Soak the beans"></label><label class="field">When<select name="timing"><option value="night-before">Night before (7:00 PM)</option><option value="same-day">Same day (8:00 AM)</option><option value="custom">Choose date and time</option></select></label><label class="field custom-prep-time" hidden>Date and time<input name="custom_due" type="datetime-local"></label><div class="dialog-actions"><button class="button button-secondary" type="button" data-close>Cancel</button><button class="button button-primary" type="submit">Save prep step</button></div></form>`
  dialog.querySelector('.dialog-heading').insertAdjacentHTML('afterend', '<div class="dialog-message app-message" hidden></div>')
  dialog.querySelector('[name="timing"]').addEventListener('change', (event) => {
    const customTime = dialog.querySelector('.custom-prep-time')
    customTime.hidden = event.target.value !== 'custom'
    dialog.querySelector('[name="custom_due"]').required = event.target.value === 'custom'
  })
  dialog.querySelector('#prep-task-form').addEventListener('submit', handlePlannerSubmit)
  dialog.showModal()
}

async function handlePlannerClick(event) {
  const addMeal = event.target.closest('[data-add-meal]')
  if (addMeal) return openPlanMealDialog(addMeal.dataset.addMeal)
  const editMeal = event.target.closest('[data-edit-meal]')
  if (editMeal) return openPlanMealDialog('', plannedMeals.find((meal) => meal.id === editMeal.dataset.editMeal))
  const addPrep = event.target.closest('[data-add-prep]')
  if (addPrep) return openPrepTaskDialog(addPrep.dataset.addPrep)
  const deleteMeal = event.target.closest('[data-delete-meal]')
  if (deleteMeal && window.confirm('Remove this meal from the plan? Its prep steps will also be removed.')) {
    try {
      const { error } = await supabase.from('meal_plan_entries').delete().eq('id', deleteMeal.dataset.deleteMeal).eq('household_id', household.id)
      if (error) throw error
    } catch (error) {
      console.error('Could not remove planned meal:', error)
      showMessage(`Could not remove planned meal: ${error.message}`)
      return
    }
    try {
      await refreshPlanner()
    } catch (error) {
      console.error('Meal removed, but the planner could not be refreshed:', error)
      showMessage(`Meal removed, but the planner could not be refreshed: ${error.message}`)
    }
    return
  }
  const deletePrep = event.target.closest('[data-delete-prep]')
  if (deletePrep) {
    const meal = plannedMeals.find((item) => item.id === deletePrep.dataset.deletePrep)
    if (meal) await savePrepTasks(meal, meal.prep_tasks.filter((task) => task.id !== deletePrep.dataset.taskId))
  }
}

async function handlePlannerChange(event) {
  const checkbox = event.target.closest('[data-toggle-prep]')
  if (!checkbox) return
  const meal = plannedMeals.find((item) => item.id === checkbox.dataset.togglePrep)
  if (!meal) return
  const tasks = meal.prep_tasks.map((task) => task.id === checkbox.dataset.taskId ? { ...task, completed: checkbox.checked } : task)
  await savePrepTasks(meal, tasks)
}

async function handlePlannerSubmit(event) {
  if (event.target.id === 'plan-meal-form') {
    event.preventDefault()
    const form = new FormData(event.target)
    const mealId = event.target.dataset.mealId
    const existing = plannedMeals.find((meal) => meal.id === mealId)
    const entry = {
      household_id: household.id,
      recipe_id: form.get('recipe_id'),
      planned_date: form.get('planned_date'),
      meal_type: form.get('meal_type'),
      multiplier: Number(form.get('multiplier')),
      updated_at: new Date().toISOString(),
    }
    const repeatMode = form.get('repeat_mode')
    const repeatUntil = repeatMode === 'once' ? entry.planned_date : form.get('repeat_until')
    const weekdays = form.getAll('repeat_weekday').map(Number)
    try {
      if (repeatUntil < entry.planned_date || repeatUntil > addDays(planStartDate, 13)) {
        throw new Error('Choose an end date between the start date and the end of this two-week plan.')
      }
      if (repeatMode === 'weekdays' && !weekdays.length) throw new Error('Select at least one weekday to repeat this meal.')
      const dates = getRepeatDates(entry.planned_date, repeatUntil, repeatMode, weekdays)
      const series = existing?.repeat_group_id
        ? plannedMeals.filter((meal) => meal.repeat_group_id === existing.repeat_group_id)
        : existing ? [existing] : []
      const repeatGroupId = repeatMode === 'once' ? null : existing?.repeat_group_id || createIngredientId()
      const seriesByDate = new Map(series.map((meal) => [meal.planned_date, meal]))
      const entries = dates.map((date) => {
        const previous = seriesByDate.get(date)
        return {
          ...entry,
          id: previous?.id || createIngredientId(),
          planned_date: date,
          prep_tasks: previous?.prep_tasks || [],
          created_by: previous?.created_by || session.user.id,
          repeat_group_id: repeatGroupId,
          repeat_mode: repeatMode,
          repeat_until: repeatMode === 'once' ? null : repeatUntil,
          repeat_weekdays: repeatMode === 'weekdays' ? weekdays : [],
        }
      })
      const { error } = await supabase.from('meal_plan_entries').upsert(entries, { onConflict: 'id' })
      if (error) throw error
      const retainedIds = new Set(entries.map((item) => item.id))
      const removedIds = series.filter((meal) => !retainedIds.has(meal.id)).map((meal) => meal.id)
      if (removedIds.length) {
        const { error: deleteError } = await supabase.from('meal_plan_entries').delete().in('id', removedIds).eq('household_id', household.id)
        if (deleteError) throw deleteError
      }
    } catch (error) {
      console.error('Could not save planned meal:', error)
      showDialogMessage(document.querySelector('#plan-dialog'), `Could not save planned meal: ${error.message}`)
      return
    }
    document.querySelector('#plan-dialog').close()
    try {
      await refreshPlanner()
    } catch (error) {
      console.error('Meal saved, but the planner could not be refreshed:', error)
      showMessage(`Meal saved, but the planner could not be refreshed: ${error.message}`)
    }
  }
  if (event.target.id === 'prep-task-form') {
    event.preventDefault()
    const formElement = event.target
    const form = new FormData(formElement)
    const title = form.get('title').trim()
    if (!title) {
      showDialogMessage(document.querySelector('#prep-task-dialog'), 'Enter a prep step before saving.')
      return
    }
    const meal = plannedMeals.find((item) => item.id === formElement.dataset.mealId)
    if (!meal) return
    let dueAt
    if (form.get('timing') === 'custom') dueAt = new Date(form.get('custom_due'))
    else {
      const taskDate = form.get('timing') === 'night-before' ? addDays(meal.planned_date, -1) : meal.planned_date
      const hour = form.get('timing') === 'night-before' ? 19 : 8
      dueAt = new Date(`${taskDate}T${String(hour).padStart(2, '0')}:00`)
    }
    if (Number.isNaN(dueAt.getTime())) {
      showDialogMessage(document.querySelector('#prep-task-dialog'), 'Choose a valid date and time for this prep step.')
      return
    }
    const task = { id: createIngredientId(), title, due_at: dueAt.toISOString(), completed: false }
    const saved = await savePrepTasks(meal, [...meal.prep_tasks, task])
    if (saved) document.querySelector('#prep-task-dialog').close()
  }
}

async function savePrepTasks(meal, tasks) {
  try {
    const { error } = await supabase.from('meal_plan_entries').update({ prep_tasks: tasks, updated_at: new Date().toISOString() }).eq('id', meal.id).eq('household_id', household.id)
    if (error) throw error
  } catch (error) {
    console.error('Could not save prep step:', error)
    if (currentPage === 'planner') renderMealPlanner()
    const prepDialog = document.querySelector('#prep-task-dialog')
    if (prepDialog.open) showDialogMessage(prepDialog, `Could not save prep step: ${error.message}`)
    else showMessage(`Could not save prep step: ${error.message}`)
    return false
  }

  try {
    await refreshPlanner()
  } catch (error) {
    console.error('Prep step saved, but the meal plan could not be refreshed:', error)
    showMessage(`Prep step saved, but the meal plan could not be refreshed: ${error.message}`)
  }
  return true
}

async function refreshPlanner() {
  await loadPlannedMeals()
  renderMealPlanner()
}

async function loadGroceryState() {
  const [checksResult, staplesResult, manualItemsResult, storesResult, notesResult] = await Promise.all([
    supabase.from('grocery_list_checks').select('item_key').eq('household_id', household.id).eq('plan_start', planStartDate),
    supabase.from('household_grocery_staples').select('ingredient_key').eq('household_id', household.id),
    supabase.from('grocery_list_manual_items').select('id, name, quantity').eq('household_id', household.id).eq('plan_start', planStartDate).order('created_at'),
    supabase.from('grocery_list_item_stores').select('item_key, store_name').eq('household_id', household.id).eq('plan_start', planStartDate),
    supabase.from('grocery_list_item_notes').select('item_key, buy_as').eq('household_id', household.id).eq('plan_start', planStartDate),
  ])
  if (checksResult.error) throw checksResult.error
  if (staplesResult.error) throw staplesResult.error
  if (manualItemsResult.error) throw manualItemsResult.error
  if (storesResult.error) throw storesResult.error
  if (notesResult.error) throw notesResult.error
  groceryChecks = new Set(checksResult.data.map((item) => item.item_key))
  groceryStaples = new Set(staplesResult.data.map((item) => item.ingredient_key))
  manualGroceryItems = manualItemsResult.data
  groceryItemStores = new Map(storesResult.data.filter((item) => item.store_name).map((item) => [item.item_key, item.store_name]))
  groceryBuyAsNotes = new Map(notesResult.data.filter((item) => item.buy_as).map((item) => [item.item_key, item.buy_as]))
}

function getGroceryItems() {
  const items = new Map()
  for (const meal of plannedMeals) {
    const recipe = recipes.find((item) => item.id === meal.recipe_id)
    if (!recipe) continue
    for (const ingredient of recipe.ingredients || []) {
      const name = (ingredient.name || '').trim().replace(/\\s+/g, ' ')
      if (!name) continue
      const amount = (ingredient.amount || '').trim()
      const unit = (ingredient.unit || '').trim()
      const prep = (ingredient.prep || '').trim()
      const parsedAmount = parseIngredientAmount(amount)
      const numericAmount = parsedAmount !== null && unit !== 'to taste'
      const keyParts = [name.toLocaleLowerCase(), unit.toLocaleLowerCase(), prep.toLocaleLowerCase(), numericAmount ? '' : amount.toLocaleLowerCase()]
      const itemKey = JSON.stringify(keyParts)
      if (!items.has(itemKey)) {
        items.set(itemKey, { key: itemKey, name, unit, prep, numeric: numericAmount, quantity: 0, amountText: amount, recipes: new Set() })
      }
      const item = items.get(itemKey)
      if (numericAmount) item.quantity += parsedAmount * Number(meal.multiplier)
      item.recipes.add(recipe.title)
    }
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name) || a.unit.localeCompare(b.unit))
}

function formatGroceryQuantity(item) {
  if (item.unit === 'to taste') return 'to taste'
  const amount = item.numeric ? formatIngredientAmount(item.quantity) : item.amountText
  const unit = item.unit === 'count' ? 'whole' : item.unit
  return [amount, unit].filter(Boolean).join(' ')
}

function renderGroceryItem(item, isStaple = false) {
  const checked = groceryChecks.has(item.key)
  const stapleKey = item.name.toLocaleLowerCase()
  const source = item.manual ? 'Added manually' : [...item.recipes].join(', ')
  const selectedStore = groceryItemStores.get(item.key) || defaultGroceryStore
  const storeOptions = groceryStores.map((store) => [store, store]).concat([['Any store', 'Any store']])
    .map(([value, label]) => `<option value="${escapeHtml(value)}" ${selectedStore === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')
  const buyAs = groceryBuyAsNotes.get(item.key) || ''
  return `<li class="grocery-item ${checked ? 'checked' : ''}"><div class="grocery-item-main"><label class="grocery-bought"><input type="checkbox" data-grocery-check="${escapeHtml(item.key)}" ${checked ? 'checked' : ''}><span class="grocery-item-copy"><strong>${escapeHtml(item.name)}${item.prep ? `, ${escapeHtml(item.prep)}` : ''}</strong><small>${escapeHtml(source)}</small></span></label><label class="grocery-buy-as">Buy as<input type="text" data-grocery-buy-as="${escapeHtml(item.key)}" maxlength="120" value="${escapeHtml(buyAs)}" placeholder="e.g. 1 container"></label></div><span class="grocery-quantity">${escapeHtml(formatGroceryQuantity(item))}</span><select class="grocery-store-select" data-grocery-store="${escapeHtml(item.key)}" aria-label="Store for ${escapeHtml(item.name)}">${storeOptions}</select><label class="grocery-staple"><input type="checkbox" data-grocery-staple="${escapeHtml(stapleKey)}" ${isStaple ? 'checked' : ''}><span>Usually have</span></label>${item.manual ? `<button class="grocery-remove" type="button" data-grocery-remove="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">Remove</button>` : ''}</li>`
}

function getGroceryGroups(items) {
  const groups = new Map()
  for (const item of items) {
    const store = groceryItemStores.get(item.key) || defaultGroceryStore
    if (!groups.has(store)) groups.set(store, [])
    groups.get(store).push(item)
  }
  const storeOrder = [...groceryStores, 'Any store']
  return [...groups.entries()].sort(([a], [b]) => storeOrder.indexOf(a) - storeOrder.indexOf(b))
}

function renderGrocerySections(items) {
  return getGroceryGroups(items).map(([store, storeItems]) => `<section class="grocery-store-group"><h2>${escapeHtml(store)}<span>${storeItems.length}</span></h2><ul class="grocery-items">${storeItems.map((item) => renderGroceryItem(item, groceryStaples.has(item.name.toLocaleLowerCase()))).join('')}</ul></section>`).join('')
}

function renderGroceryPrintSections(items) {
  return getGroceryGroups(items).map(([store, storeItems]) => `<section class="grocery-print-group"><h2>${escapeHtml(store)}</h2><ul>${storeItems.map((item) => `<li><span class="print-checkbox"></span><span>${escapeHtml(item.name)}${item.prep ? `, ${escapeHtml(item.prep)}` : ''}${groceryBuyAsNotes.has(item.key) ? `<small class="print-buy-as">Buy as: ${escapeHtml(groceryBuyAsNotes.get(item.key))}</small>` : ''}</span><span class="grocery-print-quantity">${escapeHtml(formatGroceryQuantity(item))}</span></li>`).join('')}</ul></section>`).join('')
}

function getGroceryShareText(items) {
  const start = formatPlanDate(planStartDate, { month: 'short', day: 'numeric' })
  const end = formatPlanDate(addDays(planStartDate, 13), { month: 'short', day: 'numeric', year: 'numeric' })
  const sections = getGroceryGroups(items).map(([store, storeItems]) => `${store}\n${storeItems.map((item) => `${groceryChecks.has(item.key) ? '[x]' : '[ ]'} ${item.name}${formatGroceryQuantity(item) ? ` — ${formatGroceryQuantity(item)}` : ''}${groceryBuyAsNotes.has(item.key) ? ` (Buy as: ${groceryBuyAsNotes.get(item.key)})` : ''}`).join('\n')}`)
  return `Gather grocery list (${start} – ${end})\n\n${sections.join('\n\n')}`
}

function downloadGroceryCsv(items) {
  const escapeCsv = (value) => `"${String(value).replace(/"/g, '""')}"`
  const rows = [['Item', 'Quantity', 'Buy as', 'Store', 'Status', 'Source'], ...items.map((item) => [item.name, formatGroceryQuantity(item), groceryBuyAsNotes.get(item.key) || '', groceryItemStores.get(item.key) || defaultGroceryStore, groceryChecks.has(item.key) ? 'Bought' : 'To buy', item.manual ? 'Added manually' : [...item.recipes].join(', ')])]
  const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(',')).join('\r\n')}`
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `gather-grocery-${planStartDate}.csv`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function renderGroceryList() {
  const endDate = addDays(planStartDate, 13)
  const items = [...getGroceryItems(), ...manualGroceryItems.map((item) => ({
    id: item.id,
    key: `manual:${item.id}`,
    name: item.name,
    unit: '',
    prep: '',
    numeric: false,
    quantity: 0,
    amountText: item.quantity,
    recipes: new Set(),
    manual: true,
  }))].sort((a, b) => a.name.localeCompare(b.name))
  const usuallyHaveItems = items.filter((item) => groceryStaples.has(item.name.toLocaleLowerCase()))
  const shoppingItems = showUsuallyHave ? items : items.filter((item) => !groceryStaples.has(item.name.toLocaleLowerCase()))
  const remainingItems = shoppingItems.filter((item) => !groceryChecks.has(item.key))
  const remainingCount = remainingItems.length
  const shareText = getGroceryShareText(shoppingItems)
  const periodLabel = `${formatPlanDate(planStartDate, { month: 'short', day: 'numeric' })} – ${formatPlanDate(endDate, { month: 'short', day: 'numeric', year: 'numeric' })}`
  document.querySelector('#main-content').innerHTML = `<div id="app-message" class="app-message" hidden></div><div class="page-heading planner-heading"><div><p class="eyebrow">A SIMPLE LIST FROM YOUR PLAN</p><h1>Grocery list</h1><p class="page-subtitle">Planned recipe ingredients and your own items, shared with your household.</p></div><button class="button button-secondary" type="button" id="refresh-grocery-list">Refresh list</button></div><div class="planner-period"><button class="button button-secondary" type="button" data-period-shift="-14" aria-label="Previous two weeks">← Previous</button><strong>${escapeHtml(periodLabel)}</strong><button class="button button-secondary" type="button" data-period-shift="14" aria-label="Next two weeks">Next →</button></div><form class="grocery-entry-form" id="add-manual-grocery-form"><label class="field">Item<input name="name" maxlength="120" required placeholder="e.g. Crackers"></label><label class="field">Quantity (optional)<input name="quantity" maxlength="80" placeholder="e.g. 1 box"></label><button class="button button-primary" type="submit">Add item</button></form><div class="grocery-share-actions" aria-label="Share or export grocery list"><button class="button button-secondary" type="button" id="share-grocery-list">Share…</button><button class="button button-secondary" type="button" id="email-grocery-list">Email</button><button class="button button-secondary" type="button" id="text-grocery-list">Text</button><button class="button button-secondary" type="button" id="download-grocery-csv">Download CSV</button><button class="button button-secondary" type="button" id="print-grocery-list">Print</button></div>${items.length ? `<div class="grocery-list-summary"><strong>${remainingCount} ${remainingCount === 1 ? 'item' : 'items'} to get</strong><label><input id="show-usually-have" type="checkbox" ${showUsuallyHave ? 'checked' : ''}> Show usually-have items (${usuallyHaveItems.length})</label></div>${shoppingItems.length ? `<div class="grocery-screen-list">${renderGrocerySections(shoppingItems)}</div>` : '<div class="empty-state grocery-empty"><h2>Your shopping list is clear</h2><p>All items are marked as usually have. Use the option above to show them.</p></div>'}` : `<div class="empty-state grocery-empty"><h2>Your list is empty</h2><p>Add an item above or plan recipes to build your shopping list.</p>${!plannedMeals.length ? '<button class="button button-primary" type="button" data-page="planner">Go to meal plan</button>' : ''}</div>`}<section class="grocery-print-view"><h1>Groceries</h1><p>${escapeHtml(periodLabel)}</p>${remainingItems.length ? `<div class="grocery-print-grid">${renderGroceryPrintSections(remainingItems)}</div>` : '<p>No items left to get.</p>'}</section><p class="save-status">Bought items, manual items, and usually-have settings are shared with your household.</p>`
  const main = document.querySelector('#main-content')
  main.querySelectorAll('[data-period-shift]').forEach((button) => {
    button.addEventListener('click', async () => {
      planStartDate = addDays(planStartDate, Number(button.dataset.periodShift))
      await showPage('grocery')
    })
  })
  main.querySelector('[data-page="planner"]')?.addEventListener('click', () => showPage('planner'))
  main.querySelector('#refresh-grocery-list')?.addEventListener('click', async () => {
    try {
      await loadPlannedMeals()
      await loadGroceryState()
      renderGroceryList()
    } catch (error) {
      console.error('Could not refresh grocery list:', error)
      showMessage(`Could not refresh grocery list: ${error.message}`)
    }
  })
  main.querySelector('#add-manual-grocery-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const submitButton = form.querySelector('[type="submit"]')
    const formData = new FormData(form)
    submitButton.disabled = true
    try {
      const { data, error } = await supabase.from('grocery_list_manual_items').insert({
        household_id: household.id,
        plan_start: planStartDate,
        name: String(formData.get('name')).trim(),
        quantity: String(formData.get('quantity') || '').trim(),
      }).select('id, name, quantity').single()
      if (error) throw error
      manualGroceryItems.push(data)
      renderGroceryList()
      showMessage(`${data.name} added to the grocery list.`, 'success')
    } catch (error) {
      console.error('Could not add manual grocery item:', error)
      showMessage(`Could not add item: ${error.message}`)
      submitButton.disabled = false
    }
  })
  main.querySelectorAll('[data-grocery-remove]').forEach((button) => {
    button.addEventListener('click', async () => {
      const itemId = button.dataset.groceryRemove
      const itemKey = `manual:${itemId}`
      button.disabled = true
      try {
        const { error: checkError } = await supabase.from('grocery_list_checks').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('item_key', itemKey)
        if (checkError) throw checkError
        const { error: storeError } = await supabase.from('grocery_list_item_stores').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('item_key', itemKey)
        if (storeError) throw storeError
        const { error: noteError } = await supabase.from('grocery_list_item_notes').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('item_key', itemKey)
        if (noteError) throw noteError
        const { error } = await supabase.from('grocery_list_manual_items').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('id', itemId)
        if (error) throw error
        groceryChecks.delete(itemKey)
        manualGroceryItems = manualGroceryItems.filter((item) => item.id !== itemId)
        renderGroceryList()
        showMessage('Manual item removed.', 'success')
      } catch (error) {
        console.error('Could not remove manual grocery item:', error)
        showMessage(`Could not remove item: ${error.message}`)
        button.disabled = false
      }
    })
  })
  main.querySelector('#show-usually-have')?.addEventListener('change', (event) => {
    showUsuallyHave = event.target.checked
    renderGroceryList()
  })
  main.querySelector('#share-grocery-list').addEventListener('click', async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'Gather grocery list', text: shareText })
      else {
        await navigator.clipboard.writeText(shareText)
        showMessage('Grocery list copied to clipboard.', 'success')
      }
    } catch (error) {
      if (error.name === 'AbortError') return
      console.error('Could not share grocery list:', error)
      showMessage(`Could not share list: ${error.message}`)
    }
  })
  main.querySelector('#email-grocery-list').addEventListener('click', () => {
    window.location.href = `mailto:?subject=${encodeURIComponent('Gather grocery list')}&body=${encodeURIComponent(shareText)}`
  })
  main.querySelector('#text-grocery-list').addEventListener('click', () => {
    window.location.href = `sms:?body=${encodeURIComponent(shareText)}`
  })
  main.querySelector('#download-grocery-csv').addEventListener('click', () => downloadGroceryCsv(shoppingItems))
  main.querySelector('#print-grocery-list').addEventListener('click', () => window.print())
  main.onchange = handleGroceryChange
}

async function handleGroceryChange(event) {
  const check = event.target.closest('[data-grocery-check]')
  const staple = event.target.closest('[data-grocery-staple]')
  const storeSelect = event.target.closest('[data-grocery-store]')
  const buyAsInput = event.target.closest('[data-grocery-buy-as]')
  if (!check && !staple && !storeSelect && !buyAsInput) return
  try {
    if (buyAsInput) {
      const itemKey = buyAsInput.dataset.groceryBuyAs
      const buyAs = buyAsInput.value.trim()
      if (buyAs) {
        const { error } = await supabase.from('grocery_list_item_notes').upsert({
          household_id: household.id,
          plan_start: planStartDate,
          item_key: itemKey,
          buy_as: buyAs,
        }, { onConflict: 'household_id,plan_start,item_key' })
        if (error) throw error
        groceryBuyAsNotes.set(itemKey, buyAs)
      } else {
        const { error } = await supabase.from('grocery_list_item_notes').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('item_key', itemKey)
        if (error) throw error
        groceryBuyAsNotes.delete(itemKey)
      }
      renderGroceryList()
      return
    }
    if (storeSelect) {
      const itemKey = storeSelect.dataset.groceryStore
      const { error } = await supabase.from('grocery_list_item_stores').upsert({
        household_id: household.id,
        plan_start: planStartDate,
        item_key: itemKey,
        store_name: storeSelect.value || null,
      }, { onConflict: 'household_id,plan_start,item_key' })
      if (error) throw error
      if (storeSelect.value) groceryItemStores.set(itemKey, storeSelect.value)
      else groceryItemStores.delete(itemKey)
      renderGroceryList()
      return
    }
    if (check) {
      const itemKey = check.dataset.groceryCheck
      if (check.checked) {
        const { error } = await supabase.from('grocery_list_checks').upsert({ household_id: household.id, plan_start: planStartDate, item_key: itemKey }, { onConflict: 'household_id,plan_start,item_key' })
        if (error) throw error
        groceryChecks.add(itemKey)
      } else {
        const { error } = await supabase.from('grocery_list_checks').delete().eq('household_id', household.id).eq('plan_start', planStartDate).eq('item_key', itemKey)
        if (error) throw error
        groceryChecks.delete(itemKey)
      }
    }
    if (staple) {
      const ingredientKey = staple.dataset.groceryStaple
      if (staple.checked) {
        const { error } = await supabase.from('household_grocery_staples').upsert({ household_id: household.id, ingredient_key: ingredientKey }, { onConflict: 'household_id,ingredient_key' })
        if (error) throw error
        groceryStaples.add(ingredientKey)
      } else {
        const { error } = await supabase.from('household_grocery_staples').delete().eq('household_id', household.id).eq('ingredient_key', ingredientKey)
        if (error) throw error
        groceryStaples.delete(ingredientKey)
      }
    }
    renderGroceryList()
  } catch (error) {
    console.error('Could not update grocery list:', error)
    showMessage(`Could not update grocery list: ${error.message}`)
    try {
      await loadGroceryState()
      renderGroceryList()
    } catch (reloadError) {
      console.error('Could not reload grocery list state:', reloadError)
    }
  }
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
  return `<div class="ingredient-row"><input name="ingredient-id" type="hidden" value="${escapeHtml(id)}"><input name="ingredient-name" placeholder="e.g. lemon" value="${escapeHtml(item.name || '')}" required aria-label="Ingredient to buy"><input name="ingredient-amount" inputmode="text" placeholder="Amount" value="${escapeHtml(item.amount || '')}" aria-label="Amount"><select name="ingredient-unit" aria-label="Measurement unit">${['', 'count', 'slice', 'cup', 'tbsp', 'tsp', 'ml', 'oz', 'lb', 'g', 'can', 'bunch', 'cloves', 'bag', 'to taste'].map((unit) => `<option value="${unit}" ${unit === (item.unit || '') ? 'selected' : ''}>${unit === '' ? 'unit' : unit === 'count' ? 'whole' : unit}</option>`).join('')}</select><input name="ingredient-prep" placeholder="Prep note (e.g. juiced)" value="${escapeHtml(item.prep || '')}" aria-label="Preparation note"><div class="ingredient-actions"><button class="move-ingredient" type="button" data-move="up" aria-label="Move ingredient up" title="Move up">↑</button><button class="move-ingredient" type="button" data-move="down" aria-label="Move ingredient down" title="Move down">↓</button><button class="remove-ingredient" type="button" aria-label="Remove ingredient">×</button></div></div>`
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
  if (ingredient.unit === 'to taste') return 'to taste'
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
  const authViewButton = event.target.closest('[data-auth-view]')
  if (authViewButton) {
    authView = authViewButton.dataset.authView
    renderAuth()
    return
  }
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
      const form = new FormData(event.target)
      const email = String(form.get('email')).trim()
      if (authView === 'email') {
        const redirectUrl = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectUrl } })
        if (error) throw error
        renderAuth('Check your email for a sign-in link. Open it on this device to continue.')
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: String(form.get('password')) })
        if (error) throw error
      }
    } catch (error) {
      console.error(authView === 'email' ? 'Could not send sign-in link:' : 'Could not sign in:', error)
      renderAuth(authView === 'email' ? `Could not send sign-in link: ${error.message}` : `Could not sign in: ${error.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }
  if (event.target.id === 'reset-password-form') {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const email = String(new FormData(event.target).get('email')).trim()
      const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
      if (error) throw error
      renderAuth('If an account exists for that address, a password reset email has been sent. Open it on this device to set your password.')
    } catch (error) {
      console.error('Could not send password reset email:', error)
      renderAuth(`Could not send password reset email: ${error.message}`, 'error')
    } finally {
      setBusy(false)
    }
  }
  if (event.target.id === 'update-password-form') {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      const form = new FormData(event.target)
      const password = String(form.get('password'))
      if (password !== String(form.get('confirm_password'))) throw new Error('The passwords do not match.')
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      passwordRecoveryMode = false
      authView = 'signin'
      await loadHousehold()
    } catch (error) {
      console.error('Could not update password:', error)
      renderAuth(`Could not update password: ${error.message}`, 'error')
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
  supabase.auth.onAuthStateChange((event, nextSession) => {
    const previousUserId = session?.user?.id
    session = nextSession
    if (event === 'PASSWORD_RECOVERY') {
      passwordRecoveryMode = true
      renderAuth('Choose a password for your account.')
      return
    }
    if (!authInitialized) return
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
  const { data, error } = await supabase.auth.getSession()
  if (error) {
    console.error('Could not read sign-in session:', error)
    renderAuth(`Could not connect to Supabase: ${error.message}`, 'error')
    return
  }
  session = data.session
  authInitialized = true
  if (passwordRecoveryMode) {
    renderAuth('Choose a password for your account.')
    return
  }
  if (session) {
    try {
      await loadHousehold()
    } catch (loadError) {
      console.error('Could not load household data:', loadError)
      app.innerHTML = `<main class="auth-page"><section class="auth-card"><h1>Could not load your kitchen</h1><p class="auth-description">${escapeHtml(loadError.message)}</p><p class="auth-footnote">Check that the database setup script has been run in Supabase, then reload this page.</p><button class="button button-secondary" id="sign-out" type="button">Sign out</button></section></main>`
    }
  }
}

initialize()
