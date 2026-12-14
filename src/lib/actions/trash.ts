'use server';

import { createServerClient } from '@/lib/supabase/server';
import {
  invalidateProductCatalog,
  invalidateProductCatalogs,
  invalidateStoreCatalog,
} from '@/lib/catalog-cache';
import { deleteFile, getPrivateKey, purgeCache } from '@/lib/imagekit-admin';
import { imageKitUrl } from '@/lib/imagekit';
import { mapLimit } from '@/lib/dam-cleanup';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Presupuesto para borrar archivos del DAM desde una acción del usuario. */
const DAM_BUDGET_MS = 15_000;

type DamFile = { fileId: string; filePath: string };

type TrashedProduct = { id: string; images?: string[] | null };

async function storeIdOf(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  table: 'products' | 'categories' | 'tags',
  id: string,
): Promise<string | null> {
  const { data } = await supabase.from(table).select('store_id').eq('id', id).maybeSingle();
  return (data as { store_id?: string } | null)?.store_id ?? null;
}

/**
 * Archivos del DAM de unos productos, resueltos ANTES de purgarlos: tras la
 * purga las filas de store_files ya no existen y sin el file_id no se puede
 * borrar el archivo de ImageKit. Las rutas sin registro se omiten (las barre
 * el cron de huérfanos). Mismo criterio que el endpoint de upload-delete.
 */
async function captureDamFiles(
  supabase: Awaited<ReturnType<typeof createServerClient>>,
  storeId: string,
  productIds: string[],
): Promise<DamFile[]> {
  if (productIds.length === 0) return [];

  const [{ data: products }, { data: variants }] = await Promise.all([
    supabase.from('products').select('images').in('id', productIds),
    supabase.from('variants').select('image_file_id').in('product_id', productIds),
  ]);

  const paths = new Set<string>();
  for (const p of (products ?? []) as Array<{ images?: string[] | null }>) {
    for (const path of p.images ?? []) {
      if (path) paths.add(path);
    }
  }
  for (const v of (variants ?? []) as Array<{ image_file_id?: string | null }>) {
    if (v.image_file_id) paths.add(v.image_file_id);
  }

  const files: DamFile[] = [];
  for (const filePath of paths) {
    const { data: registro } = await supabase.rpc('get_store_file', {
      p_store_id: storeId,
      p_file_path: filePath,
    });
    const fileId = (registro as { file_id?: string } | null)?.file_id ?? '';
    if (fileId) files.push({ fileId, filePath });
  }
  return files;
}

/**
 * Borra los archivos capturados del DAM sin bloquear la respuesta: la fila
 * ya se purgó en la base (cuota liberada); si ImageKit falla, el archivo
 * queda sin registrar y lo elimina el cron de huérfanos. Pasado el
 * presupuesto de tiempo no se empiezan borrados nuevos.
 */
async function cleanDamFiles(files: DamFile[]): Promise<void> {
  if (files.length === 0) return;
  const privateKey = getPrivateKey();
  if (!privateKey) return;

  const started = Date.now();
  await mapLimit(files, 2, async (file) => {
    if (Date.now() - started > DAM_BUDGET_MS) return;
    try {
      await deleteFile(file.fileId, privateKey);
      await purgeCache(imageKitUrl(file.filePath), privateKey);
    } catch {
      // Best-effort: huérfano para el barrido del cron.
    }
  });
}

export async function restoreProduct(productId: string) {
  if (!UUID_RE.test(productId)) return { error: 'Identificador de producto no válido.' };

  const supabase = await createServerClient();
  const storeId = await storeIdOf(supabase, 'products', productId);

  const { error } = await supabase.rpc('restore_product', { p_product_id: productId });
  if (error) return { error: error.message ?? 'No se pudo restaurar el producto.' };

  await invalidateProductCatalog(supabase, productId);
  if (storeId) await invalidateStoreCatalog(supabase, storeId);
  return {};
}

export async function restoreCategory(categoryId: string) {
  if (!UUID_RE.test(categoryId)) return { error: 'Identificador de categoría no válido.' };

  const supabase = await createServerClient();
  const storeId = await storeIdOf(supabase, 'categories', categoryId);

  const { error } = await supabase.rpc('restore_category', { p_category_id: categoryId });
  if (error) return { error: error.message ?? 'No se pudo restaurar la categoría.' };

  if (storeId) await invalidateStoreCatalog(supabase, storeId);
  return {};
}

export async function restoreTag(tagId: string) {
  if (!UUID_RE.test(tagId)) return { error: 'Identificador de etiqueta no válido.' };

  const supabase = await createServerClient();
  const storeId = await storeIdOf(supabase, 'tags', tagId);

  const { error } = await supabase.rpc('restore_tag', { p_tag_id: tagId });
  if (error) return { error: error.message ?? 'No se pudo restaurar la etiqueta.' };

  if (storeId) await invalidateStoreCatalog(supabase, storeId);
  return {};
}

export async function purgeProduct(productId: string) {
  if (!UUID_RE.test(productId)) return { error: 'Identificador de producto no válido.' };

  const supabase = await createServerClient();
  const { data: product } = await supabase
    .from('products')
    .select('store_id')
    .eq('id', productId)
    .maybeSingle();
  const storeId = (product as { store_id?: string } | null)?.store_id ?? null;
  if (!storeId) return { error: 'El producto no existe.' };

  const damFiles = await captureDamFiles(supabase, storeId, [productId]);

  // La invalidación por producto necesita la fila: va antes de purgar.
  await invalidateProductCatalog(supabase, productId);

  const { error } = await supabase.rpc('purge_product', { p_product_id: productId });
  if (error) return { error: error.message ?? 'No se pudo borrar el producto definitivamente.' };

  await invalidateStoreCatalog(supabase, storeId);
  await cleanDamFiles(damFiles);
  return {};
}

export async function purgeCategory(categoryId: string) {
  if (!UUID_RE.test(categoryId)) return { error: 'Identificador de categoría no válido.' };

  const supabase = await createServerClient();
  const storeId = await storeIdOf(supabase, 'categories', categoryId);

  const { error } = await supabase.rpc('purge_category', { p_category_id: categoryId });
  if (error) {
    return { error: error.message ?? 'No se pudo borrar la categoría definitivamente.' };
  }

  if (storeId) await invalidateStoreCatalog(supabase, storeId);
  return {};
}

export async function purgeTag(tagId: string) {
  if (!UUID_RE.test(tagId)) return { error: 'Identificador de etiqueta no válido.' };

  const supabase = await createServerClient();
  const storeId = await storeIdOf(supabase, 'tags', tagId);

  const { error } = await supabase.rpc('purge_tag', { p_tag_id: tagId });
  if (error) return { error: error.message ?? 'No se pudo borrar la etiqueta definitivamente.' };

  if (storeId) await invalidateStoreCatalog(supabase, storeId);
  return {};
}

export async function emptyTrash(storeId: string) {
  if (!UUID_RE.test(storeId)) return { error: 'Identificador de tienda no válido.' };

  const supabase = await createServerClient();

  const { data: trashed } = await supabase
    .from('products')
    .select('id, images')
    .eq('store_id', storeId)
    .not('deleted_at', 'is', null);
  const trashedProducts = (trashed ?? []) as TrashedProduct[];
  const productIds = trashedProducts.map((p) => p.id);

  const damFiles = await captureDamFiles(supabase, storeId, productIds);
  if (productIds.length > 0) {
    await invalidateProductCatalogs(supabase, productIds);
  }

  // '0 seconds' = todo lo que está en papelera, sin importar la antigüedad.
  // La RPC exige rol owner en esta tienda para usuarios autenticados.
  const { data, error } = await supabase.rpc('purge_trash', {
    p_older_than: '0 seconds',
    p_store_id: storeId,
  });
  if (error) return { error: error.message ?? 'No se pudo vaciar la papelera.' };

  await invalidateStoreCatalog(supabase, storeId);
  await cleanDamFiles(damFiles);

  const counts = (data ?? {}) as { products?: number; categories?: number; tags?: number };
  return {
    products: Number(counts.products ?? 0),
    categories: Number(counts.categories ?? 0),
    tags: Number(counts.tags ?? 0),
  };
}
