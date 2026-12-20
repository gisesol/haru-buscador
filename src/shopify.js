// Conexión de solo lectura con Shopify (client credentials).
const TIENDA = process.env.SHOPIFY_SHOP || 'ytd6ke-qm.myshopify.com';
const VERSION = '2025-10';
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pedirToken(clientId, clientSecret) {
  if (!clientId || !clientSecret) throw new Error('Faltan SHOPIFY_CLIENT_ID o SHOPIFY_CLIENT_SECRET');
  const res = await fetch(`https://${TIENDA}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
  });
  if (!res.ok) throw new Error(`No se pudo pedir el token (HTTP ${res.status})`);
  return (await res.json()).access_token;
}

export async function gql(token, query, variables = {}) {
  for (let intento = 0; intento < 6; intento++) {
    const res = await fetch(`https://${TIENDA}/admin/api/${VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429 || res.status >= 500) { await esperar(2000 * (intento + 1)); continue; }
    const j = await res.json();
    if (j.errors?.some((e) => e.extensions?.code === 'THROTTLED')) { await esperar(2000 * (intento + 1)); continue; }
    if (j.errors) throw new Error(`GraphQL: ${JSON.stringify(j.errors).slice(0, 300)}`);
    const disp = j.extensions?.cost?.throttleStatus?.currentlyAvailable;
    if (disp != null && disp < 300) await esperar(2000);
    return j.data;
  }
  throw new Error('Shopify no respondió después de varios intentos');
}

export async function consultaMasiva(token, consulta, { avisar = () => {} } = {}) {
  const inicio = await gql(token, `mutation($q: String!) { bulkOperationRunQuery(query: $q) {
    bulkOperation { id status } userErrors { field message } } }`, { q: consulta });
  const err = inicio.bulkOperationRunQuery.userErrors;
  if (err.length) throw new Error(`Consulta masiva: ${JSON.stringify(err)}`);
  const id = inicio.bulkOperationRunQuery.bulkOperation.id;
  for (let i = 0; i < 360; i++) {
    await esperar(5000);
    const d = await gql(token, `query($id: ID!) { node(id: $id) { ... on BulkOperation { status errorCode objectCount url } } }`, { id });
    const op = d.node;
    if (i % 6 === 0) avisar(`consulta masiva: ${op.status}, ${op.objectCount} objetos`);
    if (op.status === 'COMPLETED') {
      if (!op.url) return [];
      const res = await fetch(op.url);
      if (!res.ok) throw new Error(`No se pudo bajar el resultado (HTTP ${res.status})`);
      return (await res.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    }
    if (['FAILED', 'CANCELED', 'EXPIRED'].includes(op.status)) throw new Error(`Consulta masiva ${op.status} ${op.errorCode ?? ''}`);
  }
  throw new Error('La consulta masiva tardó demasiado');
}

export async function ordenMasVendidos(token, handle) {
  const pos = new Map();
  let cursor = null;
  do {
    const d = await gql(token, `query($h: String!, $c: String) { collectionByHandle(handle: $h) {
      products(first: 250, after: $c, sortKey: BEST_SELLING) { pageInfo { hasNextPage endCursor } nodes { id } } } }`, { h: handle, c: cursor });
    if (!d.collectionByHandle) throw new Error(`No existe la colección ${handle}`);
    const p = d.collectionByHandle.products;
    for (const n of p.nodes) pos.set(Number(n.id.split('/').pop()), pos.size + 1);
    cursor = p.pageInfo.hasNextPage ? p.pageInfo.endCursor : null;
  } while (cursor);
  return pos;
}

// Lee una consulta de productos página por página y devuelve líneas con el mismo formato que una
// consulta masiva (producto + variante con __parentId). No necesita permiso de consultas masivas.
export async function leerProductos(token, filtro, campos, { porPagina = 250, avisar = () => {} } = {}) {
  const lineas = [];
  let cursor = null, pagina = 0;
  do {
    const d = await gql(token, `query($q: String!, $c: String) { products(first: ${porPagina}, after: $c, query: $q) {
      pageInfo { hasNextPage endCursor } nodes { ${campos} variants(first: 1) { nodes { id price availableForSale } } } } }`, { q: filtro, c: cursor });
    for (const { variants, ...p } of d.products.nodes) {
      lineas.push(p);
      for (const v of variants.nodes) lineas.push({ ...v, __parentId: p.id });
    }
    cursor = d.products.pageInfo.hasNextPage ? d.products.pageInfo.endCursor : null;
    if (++pagina % 10 === 0) avisar(`leídos ${lineas.length / 2 | 0} productos`);
  } while (cursor);
  return lineas;
}
