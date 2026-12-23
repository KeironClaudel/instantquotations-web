# InstantQuotations Web

Frontend de InstantQuotations construido con React, TypeScript y Vite. Consume la API desplegada en Render y se despliega en Vercel.

## Features

- Login, registro de empresa y onboarding
- Configuración de branding, impuestos y datos de empresa
- Carga y reemplazo de logo de empresa
- Dashboard y gestión de cotizaciones
- Descarga, envío por correo y enlaces compartidos de cotizaciones
- Soporte PWA con service worker y cola offline para requests soportados

## Tech Stack

- React 19
- TypeScript
- Vite
- React Router
- Axios
- Tailwind CSS
- Workbox / Vite PWA

## Environment

Desarrollo local contra backend local:

```env
VITE_API_BASE_URL=https://localhost:7210
```

Producción en Vercel usando rewrites hacia Render:

```env
VITE_API_BASE_URL=/
VITE_API_PUBLIC_ORIGIN=https://instantproformsapi.onrender.com
```

`vercel.json` reescribe `/api/:path*` hacia el backend en Render. Esto permite que las cookies de sesión y las imágenes de empresa se consuman desde el mismo origen de Vercel.

## Logos

El frontend no debe construir URLs directas a Supabase Storage. El flujo correcto es:

1. `GET /api/company-settings` devuelve `logoUrl`.
2. `logoUrl` apunta a `/api/company-settings/logo?v=...`.
3. El backend lee el archivo desde Supabase con credenciales de servidor.
4. El navegador recibe una respuestá `image/*` desde el backend.

Si ves una request del navegador a `/storage/v1/object/public/...`, el frontend está usando una URL vieja o una respuestá cacheada. Refresca `GET /api/company-settings` y verifica que `logoUrl` empiece por `/api/company-settings/logo` o por el origen del backend.

El service worker cachea imágenes, pero `getCompanySettings(true)` agrega un parámetro `refresh` para forzar una lectura fresca de la configuración luego de actualizar el logo.

## Local Development

```bash
npm install
npm run dev
```

La app corre por defecto en:

```text
http://localhost:5173
```

## Build

```bash
npm run build
```

## Preview

```bash
npm run preview
```

## Scripts

- `npm run dev`: servidor local de Vite
- `npm run build`: typecheck y build de producción
- `npm run lint`: ESLint
- `npm run preview`: servir el build localmente

- `npm run test:drafts` compila la PWA en un directorio temporal y ejecuta la prueba de recuperación con una API local simulada. Usa Edge instalado o el canal indicado en `TEST_BROWSER`.

## Borradores locales

La aplicación conserva una cotización nueva y una copia por cada cotización en edición para cada usuario y empresa. En Resumen se pueden retomar desde el mismo perfil de navegador o instalación de la PWA. Al escribir, la aplicación guarda los datos en IndexedDB en intervalos de hasta 250 ms y solicita un guardado inmediato al ocultarse o salir del editor. Un cierre abrupto antes de confirmar la escritura puede perder los últimos cambios.

El contenido se cifra con AES-GCM y una clave no exportable por cuenta guardada en IndexedDB. Esto evita almacenar el formulario como texto plano. Un script con acceso al mismo origen podría usar la clave. El navegador puede eliminar el almacenamiento del sitio y las copias no se sincronizan entre dispositivos. El inicio de una sesión requiere conexión.

El autoguardado no envía solicitudes. Al guardar manualmente, la copia se elimina si la API confirma la operación o si la creación queda en la cola de envíos existente. El cifrado de borradores no se aplica a esa cola. Las ediciones requieren confirmación de la API. Si la versión del servidor cambió, la copia queda en modo de lectura hasta descartarla.

## Anexos de imágenes

En una cotización editable cualquier usuario de la empresa puede agregar imágenes. El creador puede modificar las páginas existentes. Para cotizaciones sin creador registrado esa gestión corresponde al propietario. La pestaña Adjuntos permite consultar las imágenes con la sesión activa. Los enlaces públicos al PDF incluyen las páginas anexas.

Cada sección comparte título, descripción y modo de resolución. Las fotos se acomodan en el PDF con 14 puntos de separación. Activa **Mantener resolución original y ajustar la orientación de cada página** antes de elegir los planos. Cada plano tendrá una página horizontal si es más ancho que alto, o vertical si es cuadrado o más alto que ancho. Para cambiar el modo de una sección con imágenes, quítalas y selecciona los originales otra vez. Se admiten hasta 10 secciones y 20 imágenes por cotización, con 10 MiB por imagen y 25 MiB en total.

La PWA prepara las fotografías en JPEG y los planos en PNG sin reducción de dimensiones. Conserva cada imagen nueva cifrada en IndexedDB hasta guardar o descartar. El borrador incluye los textos aunque estén incompletos. Para guardar una cotización con fotos nuevas hace falta conexión. La cola JSON no recibe imágenes. Las vistas previas de fotos ya guardadas se solicitan a la API y no se incluyen en la caché pública.

La barra de preparación avanza al validar el formato y las dimensiones, decodificar, comprimir y generar la vista previa. El 100 % de esta barra indica que la imagen está lista en el dispositivo. Al guardar, la barra de subida usa los bytes enviados para calcular del 0 al 90 %. El 100 % requiere una respuesta satisfactoria de la API. La comprobación del formato en el navegador es independiente del antivirus opcional del servidor.

## Usuarios y permisos

Desde **Configuración → Usuarios y permisos**, el propietario y los administradores invitan a administradores o empleados, consultan usuarios e invitaciones, cambian roles y desactivan o reactivan cuentas. No pueden modificar su propia cuenta ni la del propietario. Los enlaces de un solo uso vencen en 48 horas. Reenviar invalida el enlace anterior. Si falla el envío comprueba el correo de la empresa y revisa la lista antes de reintentar.

Los administradores pueden editar el perfil y el logo de la empresa. Los empleados trabajan con clientes y cotizaciones. El correo de envío sigue reservado al propietario. Las invitaciones pendientes de quien pierda el rol de administrador o sea desactivado caducan y se pueden reenviar. Los cambios de rol y acceso invalidan las sesiones. La gestión del equipo requiere conexión y queda fuera de la cola de sincronización.

La página pública `/accept-invitation` toma el token del fragmento y lo retira de la barra de direcciones. La persona invitada elige su nombre y contraseña y después inicia sesión con el correo invitado. Si cierra la página antes de terminar puede volver a abrir el enlace del correo.

Ejecuta `npm run test:team` para probar los tres perfiles y la aceptación en navegador con una API simulada.

## Revisión de archivos huérfanos

En **Menú de cuenta → Archivos huérfanos**, cualquier miembro activo puede consultar los archivos de su empresa (`/app/attachments`) y abrir una vista previa individual con **Ver imagen**. Los casos protegidos o sin empresa identificable se reservan para la revisión global.

El propietario y los administradores pueden **Autorizar eliminación** para imágenes de su empresa que lleven siete días en revisión. Deben confirmar cada archivo. Los demás miembros tienen acceso de lectura. Solo los administradores de plataforma pueden buscar archivos en todas las empresas, conservarlos o reabrirlos.

Los administradores de plataforma acceden a la revisión global (`/app/admin/attachments`) y pueden seleccionar **Mi empresa** para ver las imágenes de su propia empresa. Se requiere conexión. La PWA no guarda la lista ni encola decisiones para enviarlas sin supervisión.

**Buscar archivos** actualiza la lista sin borrar nada. Un objeto sin solicitud de borrado puede conservarse y reabrirse. Tras siete días desde su detección puede autorizarse la eliminación definitiva con confirmación individual. Los objetos protegidos quedan bloqueados. Los objetos en cola se verifican de nuevo al ejecutar la tarea diaria de Supabase.

## Deployment

Vercel despliega el contenido generado por Vite. Mantener sincronizados:

- `VITE_API_BASE_URL=/`
- `VITE_API_PUBLIC_ORIGIN=https://instantproformsapi.onrender.com`
- rewrites de `/api/:path*` en `vercel.json`
