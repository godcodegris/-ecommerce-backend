// src/services/simple-publish.service.js
//
// Flujo ÚNICO de publicación para los tipos de src/config/simple-types.js.
// No modifica ni reemplaza los flujos de figuras, cómics, tarjetas,
// die-cast ni decorativos.

import { SIMPLE_TYPES } from "../config/simple-types.js";
import { getValidToken, uploadPictureToML } from "./mercadolibre.service.js";

const ML_BASE = "https://api.mercadolibre.com";
const FAMILY_NAME_MAX = 60;

/**
 * Arma el payload para ML. No llama a ninguna API: recibe datos y devuelve
 * un objeto, así se puede probar sin publicar.
 */
export const buildSimpleItem = (productData, visionResult, pictureIds, uniqueId) => {
  const type = visionResult?.item_type;
  const ficha = SIMPLE_TYPES[type];
  if (!ficha) throw new Error(`No hay ficha para el tipo "${type}"`);

  const price = Number(productData.price);
  if (!(price >= ficha.minPrice)) {
    throw new Error(
      `${ficha.nombre}: el precio mínimo de la categoría es $${ficha.minPrice} (recibido: $${productData.price})`
    );
  }

  const common = visionResult.common || {};
  const data = visionResult[type] || {};
  const brand = productData.brand || data.brand;
  const design = data.character || data.design;
  const units = Number.isInteger(data.units_per_pack) && data.units_per_pack > 1 ? data.units_per_pack : 1;

  // === Obligatorios ===
  const attributes = [
    { id: "BRAND", value_name: brand || "Genérica" },
    { id: "MODEL", value_name: design || ficha.nombre },
    { id: "UNITS_PER_PACK", value_name: String(units) },
    { id: "SALE_FORMAT", value_id: units > 1 ? "1359392" : "1359391" }, // Pack : Unidad
    // Código de barras: el real si lo cargaste; si no, se declara que no tiene.
    productData.gtin
      ? { id: "GTIN", value_name: String(productData.gtin) }
      : { id: "EMPTY_GTIN_REASON", value_id: "17055160" },
    { id: "VALUE_ADDED_TAX", value_id: "48405909" }, // 21 % (igual que figuras)
    { id: "IMPORT_DUTY", value_id: "49553239" },     // 0 %
    { id: "SELLER_PACKAGE_HEIGHT", value_name: ficha.paquete.height },
    { id: "SELLER_PACKAGE_WIDTH", value_name: ficha.paquete.width },
    { id: "SELLER_PACKAGE_LENGTH", value_name: ficha.paquete.length },
    { id: "SELLER_PACKAGE_WEIGHT", value_name: ficha.paquete.weight },
  ];

  // === Opcionales: solo si hay dato ===
  const material = productData.material || common.material;
  if (design) attributes.push({ id: "PATTERN_NAME", value_name: design });
  if (material) attributes.push({ id: "MATERIAL", value_name: material });
  if (data.color) attributes.push({ id: "COLOR", value_name: data.color });

  // === family_name (máx. 60, conservando el sufijo único) ===
  const suffix = ` #${uniqueId}`;
  const base = [ficha.nombre, design, brand].filter(Boolean).join(" ");
  const familyName = base.slice(0, FAMILY_NAME_MAX - suffix.length).trim() + suffix;

  return {
    family_name: familyName,
    category_id: ficha.categoryId,
    price,
    currency_id: "ARS",
    available_quantity: productData.stock || 1,
    buying_mode: "buy_it_now",
    listing_type_id: "gold_pro",
    condition: productData.condition || "new",
    pictures: pictureIds.map((id) => ({ id })),
    attributes,
    shipping: {
      mode: "me2",
      local_pick_up: true,
      free_shipping: false,
      tags: ["self_service_in"],
    },
  };
};

const buildDescription = (visionResult) => {
  const common = visionResult.common || {};
  const ficha = SIMPLE_TYPES[visionResult.item_type];
  const parts = [common.description || `${ficha.nombre} coleccionable.`];
  if (common.condition === "used" || common.condition === "damaged") {
    parts.push(
      "--- IMPORTANTE ---\nLas fotos forman parte de la descripción y reflejan el estado real. Ante cualquier duda, consultá antes de comprar."
    );
  }
  return parts.join("\n\n");
};

/** Misma firma que los demás flujos: (productData, images, visionResult). */
export const publishSimpleItemAsFreeListing = async (productData, images, visionResult) => {
  if (!Array.isArray(images) || images.length === 0) {
    throw new Error("publishSimpleItemAsFreeListing requiere al menos 1 imagen");
  }
  const tag = `[publishSimpleItem:${visionResult?.item_type}]`;
  const uniqueId = Date.now().toString().slice(-5);

  // 1. Armar el payload ANTES de subir fotos: si falta algo, corta acá.
  const item = buildSimpleItem(productData, visionResult, [], uniqueId);

  // 2. Subir fotos (tolera fallas parciales)
  const token = await getValidToken();
  const uploads = await Promise.allSettled(
    images.map((img) => uploadPictureToML(img.buffer, img.mimeType))
  );
  const pictureIds = uploads.filter((r) => r.status === "fulfilled" && r.value).map((r) => r.value);
  if (pictureIds.length === 0) {
    throw new Error(`Todas las ${images.length} fotos fallaron al subirse a ML`);
  }
  item.pictures = pictureIds.map((id) => ({ id }));
  console.log(`${tag} ${pictureIds.length}/${images.length} fotos subidas. PAYLOAD:`, JSON.stringify(item, null, 2));

  // 3. Publicar
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const postItem = async () => {
    const resp = await fetch(`${ML_BASE}/items`, {
      method: "POST",
      headers,
      body: JSON.stringify(item),
    });
    return { response: resp, data: await resp.json() };
  };
  let { response, data } = await postItem();

  // Mismo criterio que figuras: si ML exige GTIN por la marca (7810), reintenta
  // con "Genérica" y deja avisado que hay que corregir la marca en la revisión.
  let brandToFix = null;
  const brandAttr = item.attributes.find((a) => a.id === "BRAND");
  const has7810 = Array.isArray(data?.cause) && data.cause.some((c) => c.cause_id === 7810);
  if (has7810 && brandAttr.value_name !== "Genérica") {
    brandToFix = brandAttr.value_name;
    console.warn(`${tag} ⚠️ ML exige GTIN por la marca "${brandToFix}". Reintentando con "Genérica"...`);
    brandAttr.value_name = "Genérica";
    ({ response, data } = await postItem());
  }
  if (!response.ok || data.error) {
    console.error(`${tag} ❌ ML rechazó:`, JSON.stringify(data, null, 2));
    throw new Error(
      `ML rechazó publicación de ${SIMPLE_TYPES[visionResult.item_type].nombre}: ${data.message || data.error} — ${JSON.stringify(data.cause || data)}`
    );
  }
  console.log(`${tag} ✅ Publicado: ${data.id}`);

  // 4. Descripción en llamada aparte. Si falla, el item ya está publicado.
  try {
    const descResp = await fetch(`${ML_BASE}/items/${data.id}/description`, {
      method: "POST",
      headers,
      body: JSON.stringify({ plain_text: buildDescription(visionResult) }),
    });
    if (!descResp.ok) console.error(`${tag} ⚠️ Descripción falló:`, await descResp.text());
  } catch (err) {
    console.error(`${tag} ⚠️ Excepción seteando descripción:`, err.message);
  }

  return {
    ...data,
    publication_type: "free_listing",
    brand_to_fix: brandToFix,
    category_id: item.category_id,
    item_type: visionResult.item_type,
  };
};
