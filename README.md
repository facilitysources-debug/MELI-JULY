# Mely & Yuli — Carta online

Web de la cafetería con la carta compartida para todos los visitantes y un panel
de administración protegido por contraseña.

- **Frontend**: `public/` (HTML, CSS y JS sin frameworks).
- **Backend**: `src/` — Node.js + Express + SQLite (`node:sqlite`, incluido en Node, sin instalar nada más).
- **Datos**: un solo directorio (`DATA_DIR`) con la base de datos `carta.db` y las fotos en `uploads/`.
  La primera vez que arranca, la base de datos se llena con la carta original (46 productos en 4 categorías).

La contraseña del panel **solo vive en el servidor** (variable de entorno `ADMIN_PASSWORD`);
ya no aparece en el JavaScript que descargan los clientes.

## Ejecutar en tu computadora

Requisitos: Node.js 22.13 o superior.

```bash
npm install
cp .env.example .env      # y edita ADMIN_PASSWORD
npm run dev               # o: ADMIN_PASSWORD=mi-clave npm start
```

Abre <http://localhost:3000>. Para probar el backend: `npm test`.

## Variables de entorno

| Variable | Para qué sirve | Por defecto |
|---|---|---|
| `ADMIN_PASSWORD` | Contraseña del panel. **Obligatoria**: sin ella el panel queda desactivado. | — |
| `SESSION_SECRET` | Cadena aleatoria para firmar las sesiones. Si no se pone, se genera al arrancar y hay que volver a entrar tras cada reinicio. | aleatoria |
| `SESSION_HOURS` | Horas que dura una sesión del panel. | `12` |
| `DATA_DIR` | Carpeta de la base de datos y las fotos. En producción debe ser un **disco persistente**. | `./data` |
| `PORT` | Puerto HTTP. | `3000` |
| `TRUST_PROXY` | `true` si hay un proxy delante (Render, Railway, Fly, Nginx). Hace que el límite de intentos de login use la IP real. | vacío |

Para generar valores seguros: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.

### Cambiar la contraseña

Cambia `ADMIN_PASSWORD` en el panel de tu hosting (o en `.env`) y reinicia el servicio.
Si además cambias `SESSION_SECRET`, se cierran todas las sesiones abiertas.

## Publicar (deploy)

El servidor sirve a la vez la web y la API, así que basta con **un solo servicio**.
Lo único importante es que `DATA_DIR` apunte a un **disco persistente**; si no, la carta
y las fotos se pierden en cada reinicio.

### Opción A: Railway (sencilla)
1. New Project → Deploy from GitHub repo → este repositorio.
2. En el servicio, añade un **Volume** montado en `/data`.
3. Variables: `ADMIN_PASSWORD`, `SESSION_SECRET`, `DATA_DIR=/data`, `TRUST_PROXY=true`.
4. Railway detecta `npm start` (o usa el `Dockerfile`). Genera un dominio en Settings → Networking.

### Opción B: Fly.io
```bash
fly launch --no-deploy            # usa el Dockerfile
fly volumes create carta_data --size 1
# en fly.toml añade:  [mounts] source = "carta_data"  destination = "/data"
fly secrets set ADMIN_PASSWORD=... SESSION_SECRET=... TRUST_PROXY=true
fly deploy
```

### Opción C: Render
Web Service desde el repo, Build `npm install`, Start `npm start`, añade un **Persistent Disk**
montado en `/data` (requiere plan de pago) y las mismas variables de entorno.

### Opción D: un VPS cualquiera
```bash
docker build -t mely-yuli .
docker run -d --restart unless-stopped -p 80:3000 -v carta_data:/data \
  -e ADMIN_PASSWORD=... -e SESSION_SECRET=... mely-yuli
```

### Copias de seguridad
Toda la información está en `DATA_DIR`: copia `carta.db` (y `carta.db-wal` si existe) y la carpeta `uploads/`.

## API

Pública:
- `GET /api/menu` → `{ categories: [{ name, emoji }], products: [{ id, name, description, price, category, emoji, image, isNew }] }`

Autenticación:
- `POST /api/login` `{ password }` → `{ token }` (máx. 10 intentos cada 15 min por IP)
- Las rutas de administración piden la cabecera `Authorization: Bearer <token>`.

Administración:
- `POST /api/products` `{ name, description, price, category, emoji, isNew, image? }` — si la categoría no existe, se crea.
- `PUT /api/products/:id` — mismos campos; `image` omitido = mantener la foto, `""` = quitarla, `data:image/...;base64,...` = reemplazarla.
- `DELETE /api/products/:id`
- `POST /api/categories` `{ name, emoji }`, `PUT /api/categories/:name` `{ name?, emoji? }`, `DELETE /api/categories/:name` (solo si está vacía).

Las fotos se reducen en el navegador a 1200 px antes de subirlas (máx. 3 MB) y se sirven desde `/uploads/`.
