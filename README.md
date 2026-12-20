# Índice de singles de Haru TCG

Arma la lista de singles que usa el buscador de harutcg.com: un archivo por juego
(`yugioh.json`, `onepiece.json`, `dragonball.json`, `riftbound.json`, `lorcana.json`) y `resumen.json`.

- Lee Shopify con la app «Haru Buscador de singles», que es **solo de lectura** (`read_products`).
- Entran solo las singles activas y publicadas en la tienda online.
- Si un juego baja a menos de la mitad de cartas que la vez anterior, no publica nada y termina con error.

## Uso

```bash
npm test                      # pruebas
SHOPIFY_CLIENT_ID=... SHOPIFY_CLIENT_SECRET=... node src/generar.js salida [resumen-anterior.json o URL]
```

Las claves nunca se escriben en el código ni en los registros. En GitHub van como secretos del repositorio.

## Formato

Cada archivo de juego trae `tablas` (expansión, rareza, tipo, arquetipo) y `columnas`, una lista por campo
(ver `CAMPOS` en `src/transformar.js`). `id` y `variante` vienen como diferencia con la carta anterior;
`desarmarColumnas()` los vuelve a armar. `-1` en una tabla significa «sin dato».
