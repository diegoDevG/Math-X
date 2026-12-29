# Math-X — Tablas de Multiplicar

Aplicación web interactiva para que los niños aprendan y dominen las tablas de multiplicar mediante **repetición progresiva**, **propiedad conmutativa** (normal y al revés) y **refuerzo con voz en español**.

## Novedades de la versión 2.0

- **Modo Aprender con repetición progresiva y voz:** avanza por bloques acumulativos (`0–2`, `0–5`, `0–8`, `0–10`) y luego repite la tabla invertida en paralelo para reforzar la propiedad conmutativa (`3 × 4 = 4 × 3`).
- **Controles completos de aprendizaje:** pausar/continuar, velocidad (`Lento`, `Normal`, `Rápido`), repetir línea, paso anterior/siguiente, selector de voz en español y silencio rápido.
- **Modo ¿Cuánto sé? con 3 niveles:**
  - **Aprendiz:** tablas del 1, 2, 3, 4 y 10.
  - **Medio:** tablas del 5, 6, 7, 8 y 9 (y 11–12 si se activan en ajustes).
  - **Experto:** 20 multiplicaciones aleatorias de todas las tablas.
- **Voces neurales naturales en Español Colombia (sin API keys):** incluye packs de audio pre-generados de **Salomé** (`es-CO-SalomeNeural`) y **Gonzalo** (`es-CO-GonzaloNeural`) con precarga automática del siguiente paso, más efectos de sonido musicales sintetizados (`Web Audio API`) y respaldo de `Web Speech API` priorizando `es-CO`.
- **Estrellas y progreso local:** guarda el avance y las estrellas por tabla en `localStorage`, con resumen de multiplicaciones para repasar.
- **Teclado táctil y físico:** funciona en celular, tablet y escritorio (números, `Backspace`, `Enter`, `Espacio`, `R`).

## Desarrollo local

```bash
npm install
npm run dev
```

## Compilación para producción

```bash
npm run build
npm run preview
```

## Despliegue en GitHub Pages

El repositorio incluye el workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). Para activarlo en GitHub:

1. Sube los cambios a `master` (o `main`).
2. En el repositorio ve a **Settings → Pages → Build and deployment → Source** y elige **GitHub Actions**.
3. Al completarse el workflow, la app quedará publicada en `https://diegodevg.github.io/Math-X/`.
