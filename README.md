# KeoH Game Suite — Catálogo Remoto

Repositorio independiente encargado de generar, firmar con **Ed25519** y publicar en **GitHub Pages** (`https://keoh.github.io/keoh-game-suite-catalog/`) el catálogo consumido por **KeoH Game Suite Launcher**.

## Estructura

- `apps-registry.json`: fuente editorial (metadatos de apps, enlaces `funding` y patrones regex de artefactos).
- `public/catalog.json` + `public/catalog.json.sig`: artefactos firmados publicados para el launcher.
- `public/icons/`: iconos PNG cacheados y verificados mediante SHA-256.
- `scripts/keygen.mjs`: generador Ed25519 (sin dependencias externas).
- `scripts/sync-catalog.mjs`: consulta `/releases/latest`, usa el campo `digest` nativo de GitHub Releases, bloquea releases incompletos y firma cambios.
- `scripts/build-dev-catalog.mjs`: genera un catálogo local firmado para probar el launcher antes del primer release en GitHub.
- `scripts/serve-dev.mjs`: servidor HTTP local (`http://127.0.0.1:4321`) con soporte real de `ETag` / `304 Not Modified`.
- `scripts/verify-catalog.mjs`: verifica `public/catalog.json` frente a `public/catalog.json.sig`.

## Uso local (desarrollo)

```bash
# 1. Generar clave Ed25519 de desarrollo (guardada en .keys/, ignorada por git)
npm run keygen:dev

# 2. Generar y verificar catálogo firmado de desarrollo
npm run build:dev
npm run verify

# 3. Servir con ETag en http://127.0.0.1:4321
npm run serve:dev
```

## Publicación en GitHub Pages (producción)

1. Crea el repositorio `KeoH/keoh-game-suite-catalog` y activa **Settings → Pages → Source: GitHub Actions**.
2. Genera un par de claves **de producción**:
   ```bash
   npm run keygen
   ```
3. Guarda el bloque PEM en **Settings → Secrets and variables → Actions → `CATALOG_SIGNING_PRIVATE_KEY`**.
4. Actualiza `CATALOG_PUBLIC_KEY` en `../launcher/src-tauri/src/catalog.rs` con el array de 32 bytes impreso.
5. *(Opcional)* Cuando tengas listas tus cuentas de donaciones, añade los enlaces en `funding` dentro de `apps-registry.json` (y añade el dominio al allowlist en `../launcher/src-tauri/capabilities/default.json` si usas un proveedor nuevo).
6. El workflow unificado `.github/workflows/sync-catalog.yml` sincroniza, firma y despliega `public/` en GitHub Pages automáticamente en cada cambio de `apps-registry.json` / `public/icons/**`, en cada `cron` horario con cambios, vía `repository_dispatch` o al lanzarlo manualmente.
7. Cuando `divyr` tenga repositorio y releases en GitHub, rellena su campo `repo` en `apps-registry.json`.

## Tests

```bash
npm test
```
