// src/config/simple-types.js
//
// FICHAS de productos simples. Cada ficha dice QUÉ se publica;
// el CÓMO está en src/services/simple-publish.service.js.
//
// Para sumar un tipo: agregar una ficha acá, verificar su categoría y sus
// atributos obligatorios en MercadoLibre, y probarlo antes de usarlo.

export const SIMPLE_TYPES = {
  keychain: {
    nombre: "Llavero",

    // Ropa y Accesorios > Accesorios de Moda > Llaveros (verificada 19/12/2026).
    // NO usar MLA31738: se llama igual, pero es Antigüedades > Llaveros.
    categoryId: "MLA412060",
    minPrice: 1000,

    // Texto que lee Vision para clasificar
    reconocer:
      "llaveros. Tienen argolla, cadena o mosquetón para colgar llaves, o dicen \"llavero\" / \"keychain\" en el empaque.",
    prioridad:
      "Si el producto es un llavero (argolla, cadena o mosquetón para llaves, o lo dice el empaque) → \"keychain\", AUNQUE tenga un personaje o forma de vehículo. Esta excepción gana a todas las demás. Si no ves ninguna de esas señales, NO es keychain.",
    titulo: "Llavero [Personaje o diseño] [Marca] [Material]",
    reglas: `REGLAS ESPECÍFICAS DE LLAVEROS (keychain):
- brand: SIEMPRE que puedas, completalo. La marca que se ve en el producto o el empaque (ej: John Deere, Tomy, Funko). Si no hay ninguna visible, inferila por la licencia o franquicia de lo que representa (ej: Porky → "Looney Tunes", Batman → "DC Comics"). null SOLO si es un diseño genérico sin marca ni licencia reconocible.
- character: personaje, si lo hay. Si no → null.
- design: qué representa, en 5 palabras como máximo, con la licencia si se ve (ej: "Tractor John Deere").
- color: color principal.
- units_per_pack: 1 default, N si es un pack.`,

    // Estimación para un llavero chico embalado
    paquete: { height: "5 cm", width: "10 cm", length: "15 cm", weight: "100 g" },
  },
};

export const SIMPLE_TYPE_NAMES = Object.keys(SIMPLE_TYPES);

// ---- Fragmentos que vision.routes.js inserta en el prompt ----
const entries = Object.entries(SIMPLE_TYPES);

export const SIMPLE_PROMPT = {
  clasificacion: entries.map(([t, f]) => `- "${t}": ${f.reconocer}`).join("\n\n"),
  prioridad: entries.map(([, f]) => `- ${f.prioridad}`).join("\n"),
  titulos: entries.map(([t, f]) => `- ${t}: "${f.titulo}"`).join("\n"),
  reglas: entries.map(([, f]) => f.reglas).join("\n\n"),
  itemTypes: SIMPLE_TYPE_NAMES.map((t) => `"${t}"`).join(" | "),
  nombres: SIMPLE_TYPE_NAMES.join(", "),
  schema: SIMPLE_TYPE_NAMES.map(
    (t) => `  "${t}": {
    "brand": <string o null>,
    "character": <string o null>,
    "design": <string o null>,
    "color": <string o null>,
    "units_per_pack": <entero, default 1>
  }`
  ).join(",\n"),
};
