# 🎄 Intercambio Navideño

Aplicación web interactiva, responsiva y accesible para organizar un intercambio navideño con **HTML, CSS y JavaScript puro (ES Modules, sin frameworks ni proceso de build)**, respaldada por **Firebase Authentication** y **Cloud Firestore** en el **plan gratuito Spark** (sin Firebase Storage).

---

## 📁 Estructura de carpetas

```text
intercambio-navideño/
├── index.html                      # Estructura semántica y accesible (rutas relativas ./css y ./js)
├── .nojekyll                       # Desactiva Jekyll en GitHub Pages
├── firebase.json                   # Configuración opcional para Firebase CLI / Firestore Rules
├── .firebaserc                     # Proyecto Firebase vinculado (intercambio-jafet)
├── firestore.rules                 # Reglas de seguridad estrictas en Cloud Firestore
├── README.md                       # Guía de configuración, despliegue y pruebas
├── css/
│   └── styles.css                  # Diseño navideño mobile-first + prefers-reduced-motion
└── js/
    ├── firebase-config.js          # Credenciales de Firebase y UID/correo de Jafet
    ├── firebase-service.js         # Capa de Auth, Firestore (CDN ES modules) y batches atómicos
    ├── utils.js                    # Normalización de nombres, validación de PIN/URLs y errores
    ├── image-compressor.js         # Redimensionado (≤800 px) y compresión (≤200 KB) con canvas
    ├── draw-engine.js              # Fisher-Yates con crypto.getRandomValues + ciclo único
    ├── ui-helpers.js               # Nieve, toasts, modal de confirmación y tarjetas con textContent
    ├── wishlist-ui.js              # Gestión de lista de deseos (máx. 5) y vista previa de imagen
    ├── admin-ui.js                 # Panel de administrador (sin mostrar asignaciones)
    └── app.js                      # Orquestador principal y animación de caja de regalo
```

---

## 🗄️ Modelo de datos en Cloud Firestore

| Ruta | Descripción | Acceso |
| --- | --- | --- |
| `meta/draw` | Estado del sorteo (`status`: `'open' \| 'drawn'`, `drawId`, `participantCount`, `drawnAt`, `updatedAt`) | Lectura `get` pública (sin datos personales); escritura solo admin (`Jafet` por UID) |
| `nameIndex/{slug}` | Índice único de nombres normalizados (`uid`, `createdAt`) para evitar duplicados y reservar `"jafet"` | Creación solo con sorteo abierto; borrado solo admin antes del sorteo |
| `participants/{uid}` | Perfil del participante (`name`, `normalizedName`, `slug`, `wishCount`, `isAdmin`, `createdAt`, `updatedAt`) | Lectura para usuarios autenticados; cada usuario solo actualiza su `wishCount` (`0..5`) |
| `participants/{uid}/wishes/{1..5}` | Un documento por deseo con IDs fijos `'1'` a `'5'` (`slot`, `name`, `description`, `imageUrl`, `imageBase64`, `productUrl`, fechas) | Lectura solo dueño o quien tiene asignado regalarle; edición solo dueño |
| `assignments/{giverUid}` | Asignación privada (`giverUid`, `receiverUid`, `receiverName`, `drawId`, `assignedAt`) | `get` únicamente por el propio `giverUid` (`list: false`); creación/borrado solo admin |

---

## ⚙️ Paso 1: Configurar Firebase (Plan gratuito Spark)

1. Ingresa a [Firebase Console](https://console.firebase.google.com/) y haz clic en **Agregar proyecto**.
2. Asigna un nombre (por ejemplo, `intercambio-navideno`) y crea el proyecto en el **plan Spark (gratuito)**.
3. **Activar Authentication**:
   - En el menú izquierdo ve a **Compilación → Authentication → Comenzar**.
   - En **Sign-in method**, activa **Correo electrónico/contraseña** (solo el primer interruptor; no necesitas vínculo por correo) y guarda.
4. **Activar Cloud Firestore**:
   - Ve a **Compilación → Firestore Database → Crear base de datos**.
   - Elige la ubicación más cercana y selecciona **Comenzar en modo de producción**.
5. **Registrar app web**:
   - Ve a **Configuración del proyecto** (ícono de engranaje) → **Tus apps** → ícono web `</>`.
   - Registra la app (puedes marcar Hosting después) y copia el objeto `firebaseConfig`.
6. Abre `js/firebase-config.js` y verifica que `firebaseConfig` tenga las credenciales de tu proyecto (`intercambio-jafet`).

---

## 👤 Paso 2: Cuenta de administrador ("Jafet")

El administrador **no se registra desde la página web**; su cuenta se crea manualmente en Firebase Console y sus permisos se validan por **UID** en `firestore.rules`.

1. En Firebase Console ve a **Authentication → Users → Agregar usuario** (ya configurada con `bahenagonzalezjafet@gmail.com` y UID `yN1zc3mOGGcYGNt8oxTgniTNpql2`).
2. Verifica que el UID coincida en **ambos archivos**:
   - `firestore.rules` → `adminUid()`
   - `js/firebase-config.js` → `ADMIN_UID` (y `ADMIN_AUTH_EMAIL`)
3. Al iniciar sesión en la web escribiendo **`Jafet`** (o `bahenagonzalezjafet@gmail.com`) junto con su contraseña/PIN, la aplicación inscribirá automáticamente a Jafet como participante y habilitará su pestaña **Administrador**.

---

## 🚀 Paso 3: Publicar reglas de Firestore y desplegar en GitHub Pages

### A. Publicar las reglas de Firestore
- **Opción rápida (sin CLI):** abre Firebase Console → **Firestore Database → Reglas**, pega el contenido completo de `firestore.rules` y haz clic en **Publicar**.
- **Opción con Firebase CLI:**
  ```bash
  firebase login
  firebase deploy --only firestore:rules
  ```

### B. Desplegar en GitHub Pages (subruta del repositorio, sin build)
1. Sube esta carpeta a un repositorio en GitHub (por ejemplo, `intercambio-navideno`).
2. En tu repositorio de GitHub ve a **Settings → Pages**.
3. En **Build and deployment**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` y carpeta **`/ (root)`** → **Save**.
4. En **Firebase Console → Authentication → Settings → Authorized domains**, agrega el dominio de tu GitHub Pages (`<tu-usuario>.github.io`).
5. En ~1 minuto tu sitio quedará publicado en `https://jafetvu.github.io/intercambio-familia-bahena/`. Todas las rutas (`./css/styles.css`, `./js/app.js` y los módulos ES) son relativas y Firebase se importa directamente desde su CDN oficial sin proceso de build ni variables de entorno.

### C. Seguridad de la API Key web de Firebase y alerta de GitHub Secret Scanning
En aplicaciones web estáticas de Firebase, la `apiKey` (`AIza...`) es un identificador público de cliente (cualquier navegador la recibe al cargar la página). La protección real proviene de `firestore.rules` y de restringir esa clave en Google Cloud:

1. Abre **Google Cloud Console → APIs y servicios → Credenciales** para el proyecto `intercambio-jafet`.
2. Edita la clave de API web (`Browser key (auto created by Firebase)`):
   - **Restricciones de aplicación → Sitios web (referrers HTTP)** y agrega:
     - `https://jafetvu.github.io/*`
     - `https://intercambio-jafet.firebaseapp.com/*`
     - `http://localhost:*/*` *(opcional, solo si pruebas en local)*
   - **Restricciones de API → Restringir clave** y selecciona únicamente:
     - `Identity Toolkit API`
     - `Token Service API`
     - `Cloud Firestore API`
   - Haz clic en **Guardar**.
3. En **Firebase Console → Authentication → Settings → Authorized domains**, agrega `jafetvu.github.io`.
4. En tu repositorio de GitHub (**Security → Secret scanning alerts**), abre la alerta de `Google API Key` en `js/firebase-config.js` y ciérrala como **Won't fix** (clave pública de cliente de Firebase, protegida por restricciones de dominio y `firestore.rules`).

> **Prueba local rápida:** ejecuta `npx serve .` en la raíz del repositorio y abre la URL local en tu navegador.

> **Despliegue alternativo en Firebase Hosting:** también puedes ejecutar `firebase deploy --only firestore:rules,hosting` si deseas alojarlo en Firebase.

---

## ✅ Lista de pruebas recomendadas

### 1. Registro duplicado (mayúsculas, acentos y espacios)
- **Pasos:**
  1. Registra un participante con nombre `María José` y PIN `123456`.
  2. Cierra sesión e intenta registrar `  maria   jose  ` o `MARÍA JOSÉ` con otro PIN (`654321`).
  3. También intenta registrar el nombre `Jafet` o `jáfet`.
- **Resultado esperado:**
  - El segundo registro es rechazado con un mensaje claro indicando que el nombre ya existe.
  - Registrar `Jafet` es rechazado tanto en el frontend como en `firestore.rules`.

### 2. Límite del sexto deseo (frontend + reglas Firestore)
- **Pasos:**
  1. Inicia sesión con un participante y agrega 5 deseos en **Mis deseos** (probando enlace de imagen, imagen subida comprimida desde dispositivo y enlace de producto).
  2. Verifica que el contador muestre `5/5 deseos`, aparezca el aviso de límite y el botón **+ Agregar deseo** quede deshabilitado.
  3. **Prueba directa de reglas (DevTools / Consola o Rules Playground):** intenta escribir un documento en `participants/{uid}/wishes/6` autenticado como el mismo usuario.
- **Resultado esperado:**
  - En la interfaz no se permite agregar un sexto deseo.
  - En Firestore Rules, el intento de crear `wishes/6` devuelve `PERMISSION_DENIED` porque solo se aceptan los IDs fijos `'1'` a `'5'`.

### 3. Sorteo con menos de 3 participantes
- **Pasos:**
  1. Inicia sesión como **Jafet** con solo 1 o 2 participantes inscritos (por ejemplo, Jafet y María).
  2. Abre la pestaña **Administrador**.
- **Resultado esperado:**
  - El botón **Iniciar sorteo** está deshabilitado y muestra cuántos participantes faltan para llegar al mínimo de 3.
  - Si se intenta forzar `meta/draw` con `status: 'drawn'` y `participantCount: 2`, `firestore.rules` lo rechaza (`participantCount >= 3`).
  - Al inscribirse un tercer participante, el botón se habilita automáticamente en tiempo real.

### 4. Intento de leer una asignación ajena y lista de deseos ajena
- **Pasos:**
  1. Con 3 o más participantes, ejecuta el sorteo como **Jafet**.
  2. En **Firebase Console → Firestore → Rules Playground** (o desde código autenticado como Usuario A):
     - Intenta hacer `get` en `/assignments/{uidDeUsuarioB}` y `list` en `/assignments`.
     - Intenta hacer `get` en `/participants/{uidDeUsuarioNoAsignado}/wishes/1`.
     - Intenta hacer `get` en `/participants/{uidDeUsuarioAsignado}/wishes/1`.
- **Resultado esperado:**
  - Leer `/assignments/{uidDeUsuarioB}` y listar `/assignments` falla con **Permiso denegado** (incluso para el UID de Jafet).
  - Leer deseos de alguien a quien **no** le regalas falla con **Permiso denegado**.
  - Leer deseos de la persona a la que **sí** le regalas (o tus propios deseos) es **Permitido**.

### 5. Vista en celular, accesibilidad y movimiento reducido
- **Pasos:**
  1. Abre la aplicación en un celular real o en el emulador móvil de Chrome DevTools (`360×740` y `390×844`).
  2. Recorre registro, inicio de sesión, creación de deseo con foto del dispositivo, apertura de caja de regalo y panel de administrador.
  3. Navega usando solo teclado (`Tab`, `Shift+Tab`, `Enter`, `Escape`, flechas en las pestañas).
  4. Activa **Reducir movimiento** (`prefers-reduced-motion: reduce` en DevTools → Rendering).
- **Resultado esperado:**
  - Sin desbordamiento horizontal; botones y campos cómodos para pantalla táctil (≥44 px).
  - Las imágenes externas rotas muestran el marcador de posición en la vista previa y en las tarjetas.
  - Con `prefers-reduced-motion: reduce`, desaparece la nieve animada y se desactivan parpadeos y transiciones bruscas, revelando la asignación directamente de forma accesible.
