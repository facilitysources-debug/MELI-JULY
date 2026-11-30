// La carta se carga desde el servidor (/api/menu) y la ven igual todos los visitantes.
// Los cambios del panel se guardan en el servidor; la contraseña se comprueba allí.
const API = '/api';
const TOKEN_KEY = 'mely-yuli-admin-token';
const NEW_CATEGORY = '__nueva__';

let products = [];
let categories = [];
let openCategory = null;

const grid = document.getElementById('productGrid');
const categoryFilters = document.getElementById('categoryFilters');
const searchInput = document.getElementById('searchInput');
const adminModal = document.getElementById('adminModal');
const adminLogin = document.getElementById('adminLogin');
const adminPanel = document.getElementById('adminPanel');
const adminLoginForm = document.getElementById('adminLoginForm');
const adminPassword = document.getElementById('adminPassword');
const loginError = document.getElementById('loginError');
const form = document.getElementById('productForm');
const formMessage = document.getElementById('formMessage');
const productId = document.getElementById('productId');
const productName = document.getElementById('productName');
const productDescription = document.getElementById('productDescription');
const productPrice = document.getElementById('productPrice');
const productCategory = document.getElementById('productCategory');
const newCategoryField = document.getElementById('newCategoryField');
const newCategoryName = document.getElementById('newCategoryName');
const productEmoji = document.getElementById('productEmoji');
const productIsNew = document.getElementById('productIsNew');
const productImage = document.getElementById('productImage');
const photoPreview = document.getElementById('photoPreview');
const photoPreviewImage = document.getElementById('photoPreviewImage');
const saveButton = document.getElementById('saveProduct');
let selectedPhoto = '';
let removeCurrentPhoto = false;

// ---------- Comunicación con el servidor ----------
function getToken() {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function setToken(token) {
  try { token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY); } catch { /* sin almacenamiento */ }
}

async function api(path, { method = 'GET', body, auth = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth) headers.Authorization = `Bearer ${getToken()}`;
  let response;
  try {
    response = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('No hay conexión con el servidor. Revisa tu internet.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Algo salió mal. Inténtalo de nuevo.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function loadMenu() {
  try {
    const menu = await api('/menu');
    products = menu.products;
    categories = menu.categories;
    renderAll();
  } catch (error) {
    grid.innerHTML = `<div class="empty-state">${escapeHTML(error.message)} No pudimos cargar la carta.</div>`;
  }
}

// ---------- Utilidades ----------
function money(value) {
  return new Intl.NumberFormat('es', { maximumFractionDigits: 2 }).format(Number(value) || 0);
}

function getCategories() {
  return categories.map(category => category.name);
}

function categoryEmoji(name) {
  return categories.find(category => category.name === name)?.emoji || '✳';
}

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

// ---------- Render ----------
function renderFilters() {
  categoryFilters.innerHTML = '';
  const current = productCategory.value;
  productCategory.innerHTML = getCategories().map(category => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join('')
    + `<option value="${NEW_CATEGORY}">➕ Nueva categoría…</option>`;
  if ([...productCategory.options].some(option => option.value === current)) productCategory.value = current;
  toggleNewCategory();
}

function renderProducts() {
  const query = searchInput.value.trim().toLocaleLowerCase('es');
  const names = getCategories().filter(category => products.some(product => product.category === category));
  if (openCategory && !names.includes(openCategory)) openCategory = null;

  if (!openCategory) {
    const visibleCategories = names.filter(category => {
      if (!query) return true;
      return products.some(product => product.category === category && `${product.name} ${product.description} ${product.category}`.toLocaleLowerCase('es').includes(query));
    });
    grid.innerHTML = visibleCategories.length ? visibleCategories.map(category => {
      const count = products.filter(product => product.category === category).length;
      return `<button class="category-card" type="button" data-open-category="${escapeHTML(category)}"><span class="category-card-icon" aria-hidden="true">${escapeHTML(categoryEmoji(category))}</span><span class="category-card-copy"><strong>${escapeHTML(category)}</strong><small>${count} productos</small></span><span class="category-card-arrow" aria-hidden="true">↗</span></button>`;
    }).join('') : '<div class="empty-state">No encontramos categorías o productos con esa búsqueda. Prueba con otra palabra.</div>';
    return;
  }

  const visible = products.filter(product => {
    const searchable = `${product.name} ${product.description} ${product.category}`.toLocaleLowerCase('es');
    return product.category === openCategory && searchable.includes(query);
  });
  grid.innerHTML = `<div class="category-open-heading"><button class="back-categories" type="button" data-back-categories>← Todas las categorías</button><h3>${escapeHTML(openCategory)}</h3></div>${visible.length ? visible.map(product => `
    <article class="product-card">
      <div class="card-top"><span class="product-emoji" aria-hidden="true">${escapeHTML(product.emoji || '☕')}</span><div class="card-labels"><span class="product-category">${escapeHTML(product.category)}</span>${product.isNew ? '<span class="product-badge">Nuevo ✨</span>' : ''}</div></div>
      ${product.image ? `<img class="product-photo" src="${escapeHTML(product.image)}" alt="Foto de ${escapeHTML(product.name)}" loading="lazy">` : ''}
      <h3>${escapeHTML(product.name)}</h3>
      <p>${escapeHTML(product.description)}</p>
      <div class="product-price">$${money(product.price)}</div>
    </article>
  `).join('') : '<div class="empty-state">No encontramos productos con esa búsqueda. Prueba con otra palabra.</div>'}`;
}

function renderAdminList() {
  document.getElementById('productCount').textContent = `(${products.length})`;
  const list = document.getElementById('adminProductList');
  list.innerHTML = products.length ? products.map(product => `
    <div class="admin-product-row">
      <span class="admin-product-emoji" aria-hidden="true">${escapeHTML(product.emoji || '☕')}</span>
      <div class="admin-product-info"><strong>${escapeHTML(product.name)}${product.isNew ? ' ✨' : ''}</strong><small>${escapeHTML(product.category)} · $${money(product.price)}</small></div>
      <div class="row-actions"><button type="button" data-edit="${escapeHTML(product.id)}">Editar</button><button class="delete-button" type="button" data-delete="${escapeHTML(product.id)}" aria-label="Eliminar ${escapeHTML(product.name)}">Quitar</button></div>
    </div>
  `).join('') : '<p class="admin-empty">Aún no hay productos. ¡Añade el primero!</p>';
}

function renderAll() {
  renderFilters();
  renderProducts();
  renderAdminList();
}

// ---------- Formulario ----------
function toggleNewCategory() {
  const isNewCategory = productCategory.value === NEW_CATEGORY;
  newCategoryField.hidden = !isNewCategory;
  newCategoryName.required = isNewCategory;
}

function resetForm() {
  form.reset();
  productId.value = '';
  productEmoji.value = '☕';
  productIsNew.checked = false;
  productImage.value = '';
  selectedPhoto = '';
  removeCurrentPhoto = false;
  photoPreview.hidden = true;
  photoPreviewImage.removeAttribute('src');
  document.getElementById('formHeading').textContent = 'Nuevo producto';
  saveButton.textContent = 'Añadir producto';
  document.getElementById('cancelEdit').hidden = true;
  formMessage.textContent = '';
  renderFilters();
}

function startEditing(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  renderFilters();
  productId.value = product.id;
  productName.value = product.name;
  productDescription.value = product.description;
  productPrice.value = product.price;
  productCategory.value = product.category;
  toggleNewCategory();
  productEmoji.value = product.emoji || '☕';
  productIsNew.checked = Boolean(product.isNew);
  productImage.value = '';
  selectedPhoto = '';
  removeCurrentPhoto = false;
  if (product.image) {
    photoPreviewImage.src = product.image;
    photoPreview.hidden = false;
  } else {
    photoPreview.hidden = true;
    photoPreviewImage.removeAttribute('src');
  }
  document.getElementById('formHeading').textContent = 'Editar producto';
  saveButton.textContent = 'Guardar cambios';
  document.getElementById('cancelEdit').hidden = false;
  formMessage.textContent = '';
  productName.focus();
}

// Reduce la foto en el navegador (máx. 1200 px) para que suba rápido.
function resizeImage(file, maxSize = 1200) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la foto.')); };
    img.src = url;
  });
}

// ---------- Panel de administración ----------
function showPanel() {
  adminLogin.hidden = true;
  adminPanel.hidden = false;
  resetForm();
  renderAdminList();
  productName.focus();
}

function handleAuthError(error) {
  if (error.status === 401) {
    setToken('');
    adminPanel.hidden = true;
    adminLogin.hidden = false;
    loginError.textContent = 'Tu sesión caducó. Vuelve a introducir la contraseña.';
    adminPassword.focus();
    return true;
  }
  return false;
}

grid.addEventListener('click', event => {
  const categoryButton = event.target.closest('[data-open-category]');
  if (categoryButton) {
    openCategory = categoryButton.dataset.openCategory;
    renderProducts();
    return;
  }
  if (event.target.closest('[data-back-categories]')) {
    openCategory = null;
    renderProducts();
  }
});
searchInput.addEventListener('input', renderProducts);

document.getElementById('adminOpen').addEventListener('click', async () => {
  adminModal.hidden = false;
  loginError.textContent = '';
  adminPassword.value = '';
  document.body.style.overflow = 'hidden';
  if (getToken()) {
    try {
      await api('/session', { auth: true });
      showPanel();
      return;
    } catch {
      setToken('');
    }
  }
  adminLogin.hidden = false;
  adminPanel.hidden = true;
  adminPassword.focus();
});

adminLoginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const button = adminLoginForm.querySelector('button[type="submit"]');
  button.disabled = true;
  loginError.textContent = '';
  try {
    const { token } = await api('/login', { method: 'POST', body: { password: adminPassword.value } });
    setToken(token);
    adminPassword.value = '';
    showPanel();
  } catch (error) {
    loginError.textContent = error.message;
    adminPassword.select();
  } finally {
    button.disabled = false;
  }
});

document.getElementById('loginCancel').addEventListener('click', closeAdmin);
document.getElementById('adminClose').addEventListener('click', closeAdmin);
document.getElementById('adminLogout').addEventListener('click', () => { setToken(''); closeAdmin(); });
adminModal.addEventListener('click', event => { if (event.target === adminModal) closeAdmin(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !adminModal.hidden) closeAdmin(); });
function closeAdmin() {
  adminModal.hidden = true;
  document.body.style.overflow = '';
  resetForm();
}

productCategory.addEventListener('change', () => {
  toggleNewCategory();
  if (productCategory.value === NEW_CATEGORY) newCategoryName.focus();
});
document.getElementById('cancelEdit').addEventListener('click', resetForm);
productImage.addEventListener('change', async () => {
  const file = productImage.files[0];
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    formMessage.textContent = 'Selecciona un archivo de imagen válido.';
    productImage.value = '';
    return;
  }
  try {
    selectedPhoto = await resizeImage(file);
    removeCurrentPhoto = false;
    photoPreviewImage.src = selectedPhoto;
    photoPreview.hidden = false;
    formMessage.textContent = '';
  } catch (error) {
    formMessage.textContent = 'No se pudo leer la foto. Inténtalo de nuevo.';
  }
});
document.getElementById('removePhoto').addEventListener('click', () => {
  selectedPhoto = '';
  removeCurrentPhoto = true;
  productImage.value = '';
  photoPreview.hidden = true;
  photoPreviewImage.removeAttribute('src');
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  const category = productCategory.value === NEW_CATEGORY ? newCategoryName.value.trim() : productCategory.value;
  const item = {
    name: productName.value.trim(),
    description: productDescription.value.trim(),
    price: Number(productPrice.value),
    category,
    emoji: productEmoji.value.trim() || '☕',
    isNew: productIsNew.checked
  };
  if (!item.name || !item.description || !item.category || !Number.isFinite(item.price) || item.price < 0) return;
  if (selectedPhoto) item.image = selectedPhoto;
  else if (removeCurrentPhoto) item.image = '';

  const editing = Boolean(productId.value);
  saveButton.disabled = true;
  formMessage.textContent = 'Guardando…';
  try {
    if (editing) await api(`/products/${encodeURIComponent(productId.value)}`, { method: 'PUT', body: item, auth: true });
    else await api('/products', { method: 'POST', body: item, auth: true });
    await loadMenu();
    openCategory = null;
    renderProducts();
    resetForm();
    formMessage.textContent = editing ? 'Cambios guardados.' : 'Producto añadido a la carta.';
  } catch (error) {
    if (!handleAuthError(error)) formMessage.textContent = error.message;
  } finally {
    saveButton.disabled = false;
  }
});

document.getElementById('adminProductList').addEventListener('click', async event => {
  const editButton = event.target.closest('[data-edit]');
  const deleteButton = event.target.closest('[data-delete]');
  if (editButton) startEditing(editButton.dataset.edit);
  if (deleteButton) {
    const product = products.find(item => item.id === deleteButton.dataset.delete);
    if (!product || !window.confirm(`¿Quitar «${product.name}» de la carta?`)) return;
    try {
      await api(`/products/${encodeURIComponent(product.id)}`, { method: 'DELETE', auth: true });
      if (productId.value === product.id) resetForm();
      await loadMenu();
      formMessage.textContent = 'Producto quitado de la carta.';
    } catch (error) {
      if (!handleAuthError(error)) formMessage.textContent = error.message;
    }
  }
});

loadMenu();
