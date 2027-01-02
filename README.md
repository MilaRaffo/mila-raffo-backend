# Mila Raffo — Backend API

NestJS + PostgreSQL + TypeORM. API REST con prefijo global `/api/v1`.

Swagger disponible en `http://localhost:3000/api/docs` cuando el servidor está corriendo.

También hay archivos generados para herramientas de API:
`docs/openapi.generated.json` para OpenAPI/Swagger y
`docs/insomnia.generated.json` para importar una colección de requests en
Insomnia.

---

## Levantar el proyecto (primera vez)

### 1. Variables de entorno

El archivo `.env` ya está en la raíz. No hay que copiarlo.

### 2. Base de datos y servidor con Podman Compose

```bash
podman-compose -f podman-compose.yml up -d --build
```

Levanta PostgreSQL en `localhost:5432` y el backend en `localhost:3000`. El schema se crea automáticamente al arrancar el backend (`synchronize: true` en desarrollo).

### 3. Dependencias

```bash
npm install
```

### 4. Seed (solo la primera vez)

Crea los roles y el superadmin inicial:

```bash
npm run seed
```

### 5. Servidor

```bash
npm run start:dev
```

El servidor queda en `http://localhost:3000` con hot-reload.

---

## Arranque diario

```bash
podman-compose -f podman-compose.yml up -d   # si el contenedor no está corriendo
npm run start:dev
```

---

## CI/CD de Railway

El workflow [ci-cd.yml](.github/workflows/ci-cd.yml) ejecuta pruebas, compila la API y
construye la imagen Docker en cada PR y push a `main`. El servicio `backend` de
`MilaRaffoStore` está conectado a este repositorio y su trigger de Railway tiene
**Wait for CI** activado: un push a `main` solo se despliega cuando GitHub Actions
termina correctamente. No se requiere un token de Railway en GitHub.

La sincronización de TypeORM debe permanecer desactivada en producción.
`migrations/20261206-initial-schema.sql` ya se aplicó a la base inicial; no debe
ejecutarse de nuevo. Los cambios futuros de esquema requieren migraciones SQL
revisadas antes del despliegue de código que dependa de ellas.

El lint no bloquea el pipeline hasta resolver los errores existentes de formato y
reglas. Tras cada despliegue, comprueba la API pública y el catálogo en Railway.

---

## Base de datos y schema

**No hay archivos de migración.** TypeORM sincroniza el schema automáticamente en desarrollo: cada vez que se modifica una entidad `.entity.ts`, los cambios se aplican al arrancar el servidor.

Las entidades están en cada módulo bajo `src/<modulo>/**/*.entity.ts`.

En producción, cambiar `DB_SYNCHRONIZE=false` en `.env` y generar migraciones con TypeORM CLI antes de deployar.

---

## Scripts disponibles

| Comando              | Descripción                                 |
| -------------------- | ------------------------------------------- |
| `npm run start:dev`  | Dev con hot-reload                          |
| `npm run start:prod` | Producción (requiere `npm run build` antes) |
| `npm run build`      | Compila TypeScript a `dist/`                |
| `npm run seed`       | Crea roles y superadmin (solo primera vez)  |

---

## Importar en Insomnia

1. Abrir Insomnia.
2. Ir a `Create > Import from File`.
3. Seleccionar `docs/insomnia.generated.json`.
4. Configurar la variable `base_url` con la URL base del backend, por ejemplo `http://localhost:3000`.
5. Si vas a probar endpoints protegidos, configurar `access_token` con el JWT.

Las rutas del archivo ya incluyen el prefijo global `/api/v1`.

---

## Variables de entorno clave (`.env`)

```env
NODE_ENV=development
PORT=3000
API_PREFIX=api/v1

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=mila_raffo_store
DB_SYNCHRONIZE=true        # false en producción

JWT_SECRET=...
JWT_REFRESH_SECRET=...

CULQI_SECRET_KEY=sk_test_...
# Optional; defaults to https://api.culqi.com/v2
CULQI_API_URL=https://api.culqi.com/v2

SUPERADMIN_EMAIL=superadmin@milaraffo.com
SUPERADMIN_PASSWORD=SuperAdmin123!
```

---

## Estructura de módulos

```
src/
├── auth/          # JWT, refresh tokens, blacklist
├── users/         # Usuarios y perfiles
├── roles/         # CLIENT / ADMIN / SUPERADMIN
├── products/      # Catálogo de productos
├── variants/      # Variantes con SKU
├── categories/    # Árbol de categorías
├── characteristics/
├── leathers/
├── images/        # Subida a AWS S3
├── promotions/
├── coupons/
├── addresses/
├── orders/
├── payments/
└── common/        # Guards, filtros, logger, decorators
```

---

## App mobile

El cliente mobile (Expo) vive en `../mila-raffo-app/`. Se conecta a `http://localhost:3000/api/v1`.

## Correo transaccional con Resend

Configura estas variables solo en el backend:

```env
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=Mila Raffo <notificaciones@milaraffo.com>
CLAIMS_EMAIL=reclamaciones@milaraffo.com
ORDERS_EMAIL=pedidos@milaraffo.com
SITE_URL=https://milaraffo.com
```

Verifica `milaraffo.com` en Resend y añade los registros DNS que indique su panel antes de usar la dirección remitente. El formulario público `POST /api/v1/claims` envía el reclamo al buzón y una copia al consumidor. Sin configuración de Resend devuelve 503 y la interfaz no anuncia un envío exitoso.

`ORDERS_EMAIL` recibe un aviso por cada pedido nuevo. Si falta, el pedido se registra igual y queda una advertencia en los logs.

El diseño de los correos está en `src/mail/email-content.ts`: cada correo se describe por bloques y se convierte en texto y HTML al enviarlo. El nombre del remitente es siempre `MilaRaffo`; de `RESEND_FROM_EMAIL` solo se usa la dirección. Las imágenes se sirven desde la tienda (`SITE_URL/correo/`).

Las reclamaciones, solicitudes de pedido, confirmaciones de pago y enlaces de recuperación se encolan en `outbound_emails`. El worker intenta enviar cada 30 segundos y reintenta los fallos con espera creciente. Aplica `migrations/20261206-mail-queue-and-claims.sql` antes de desplegar con `DB_SYNCHRONIZE=false`. Los correos que lleguen a estado `failed` tras diez intentos requieren revisión operativa. El reset de contraseña vence a los 30 minutos e invalida las sesiones anteriores.
