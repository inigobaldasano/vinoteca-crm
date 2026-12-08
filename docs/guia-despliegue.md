# Guía de despliegue (para Iñigo) · de la carpeta a una URL pública

Unos 30–40 minutos. Todo es gratis y no pide tarjeta. No hace falta usar la terminal.

## 0 · Lo que necesitas
- La carpeta `vinoteca-crm` descomprimida en tu ordenador. Ojo: dentro hay una carpeta oculta `.git` con el historial de commits, y no hay que borrarla.
- **GitHub Desktop** instalado (desktop.github.com).

## 1 · Cuentas (5 min)
1. Crea una cuenta en **github.com**.
2. En **vercel.com** y en **supabase.com** pulsa *Sign up* → *Continue with GitHub*. Así solo tienes una contraseña.

## 2 · Base de datos en Supabase (10 min)
1. En Supabase: **New project**. Nombre: `vinoteca-crm`. Región: *West EU (Paris)* o *Central EU (Frankfurt)*. Pon una **contraseña de base de datos solo con letras y números** (sin @, #, / ni similares, que rompen la URL) y **guárdala**.
2. Cuando el proyecto esté listo, entra en **SQL Editor** → *New query*.
3. Abre el archivo `supabase/setup_all.sql` con un editor de texto, copia **todo** y pégalo. Pulsa **Run**.
   - Al final debe salir una tabla con pasos y la última fila **«live contacts after this run · 457»**.
   - Si el editor dice que el script es demasiado grande, ejecuta los archivos uno a uno en este orden: `01_schema.sql`, `02_normalise.sql`, `03_derived.sql`, `04_resolve.sql`, `05_segments.sql`, `06_load_sources.sql`, `07_ground_truth.sql`, `08_evaluation.sql` y, por último, una consulta con `select * from run_resolution();`.
4. Comprueba en **Table Editor** que `contact` tiene filas.
5. Copia la cadena de conexión: botón **Connect** (arriba) → pestaña *Connection string* → **Transaction pooler** (puerto **6543**). Es algo como
   `postgresql://postgres.abcd1234:[YOUR-PASSWORD]@aws-0-eu-west-3.pooler.supabase.com:6543/postgres`.
   Sustituye `[YOUR-PASSWORD]` por tu contraseña (sin corchetes). Esa cadena es un secreto: **no la pegues en ningún archivo del repositorio**.

## 3 · Subir el código a GitHub con historial (5 min)
1. En GitHub Desktop, inicia sesión con tu cuenta de GitHub.
2. *File → Add local repository…* → elige la carpeta `vinoteca-crm`.
3. Pulsa **Publish repository**. **Desmarca «Keep this code private»** (el brief exige que sea público). Publish.
4. En github.com verás el repositorio con los commits del proceso.

## 4 · Publicar en Vercel (5 min)
1. En vercel.com: **Add New… → Project** → importa `vinoteca-crm`.
2. Antes de pulsar Deploy, abre **Environment Variables** y añade:
   - Name: `DATABASE_URL`
   - Value: la cadena del paso 2.5, con tu contraseña.
3. **Deploy**. En un minuto tendrás una URL `https://vinoteca-crm-xxxx.vercel.app`.
4. Si añades o cambias la variable después del deploy: *Deployments → ⋯ → Redeploy* (si no, no se aplica).

## 5 · Comprobar (5 min)
- Abre la URL en **una ventana privada del móvil**.
- Recorre: Overview, Contacts, una ficha (prueba `/contacts/151`), Segments (cambia un filtro y mira que el número cambia; exporta un CSV y comprueba que tiene tantas filas como dice el botón), Data quality, Identity rule.
- Si sale una página en blanco o un error 500, casi siempre es la variable `DATABASE_URL`: está mal copiada, lleva la contraseña con corchetes o no has hecho Redeploy.

## 6 · Últimos retoques
- En github.com abre `README.md` → icono del lápiz → cambia `https://YOUR-PROJECT.vercel.app` por tu URL → *Commit changes*. Vercel volverá a desplegar solo.
- Completa las partes ✍️ de `docs/ai-log.md` y reescribe con tus palabras el párrafo del negocio si quieres.
- Antes de grabar el vídeo, comprueba que la ficha que vas a enseñar (C-0151 en el guion) es la de Lucía Navarro. Si en tu base de datos sale otro ID, busca «lucia navarro» en Contacts y usa ese.

## Si algo falla
| Ves | Casi siempre es |
|---|---|
| Funciona y de repente sale 500 en Vercel | `DATABASE_URL` no está puesta o falta Redeploy |
| Error de contraseña o de «tenant» | Has copiado la cadena *Direct* en vez de *Transaction pooler* (6543), o la contraseña lleva símbolos |
| El SQL Editor da error a mitad | Ejecuta los archivos uno a uno (paso 2.3); todos se pueden repetir sin romper nada |
