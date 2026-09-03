# ML Auto-Publisher — Backend de tienda de coleccionables con publicación automática por IA de visión

Backend de una tienda de coleccionables que automatiza la publicación de productos en MercadoLibre Argentina a partir de una foto. El vendedor sube la imagen desde un panel web, un modelo de visión la analiza, y el sistema genera y publica la ficha completa contra la API de MercadoLibre. Incluye además un asistente de atención al cliente con IA, grounded en el stock real de la base de datos.

---

## El problema

Un catálogo de coleccionables (figuras de acción, comics, libros) tiene cientos de artículos únicos. Publicar cada uno a mano en MercadoLibre implica, por producto: identificar qué es, elegir la categoría correcta dentro del árbol de categorías de ML (MLA), completar los atributos obligatorios de esa categoría y armar la ficha. No escala: es el cuello de botella que deja stock sin publicar.

Este sistema convierte ese proceso manual en un flujo automático que arranca con una sola cosa: **la foto del producto**.

---

## Qué hace: tres capas

El sistema tiene tres capas que trabajan sobre la misma base de datos de productos:

1. **Panel de carga** (`/panel`) — interfaz web desde donde el vendedor sube las fotos y dispara las publicaciones. Es el punto de entrada humano al sistema.
2. **Motor de visión y publicación** — analiza cada foto con IA, deduce tipo, categoría MLA y atributos, y publica automáticamente en MercadoLibre.
3. **Asistente de atención al cliente** (`/chat`) — chatbot que responde consultas de compradores usando el stock real: detecta la intención del mensaje, consulta la base de datos y contesta con productos, precios y links verdaderos, con reglas anti-alucinación para no inventar nada.

---

## Cómo funciona

```mermaid
flowchart TD
    subgraph Publicación
        A[Panel web /panel<br/>vendedor sube foto] --> B[Router vision]
        B --> C[Análisis con IA de visión]
        C --> D{Tipo y categoría MLA}
        D --> E[Construcción de atributos<br/>por categoría]
        E --> F[Publicación vía API de MercadoLibre]
        F --> G[(PostgreSQL<br/>ml_products)]
        H[Router batch<br/>carga masiva] --> C
    end
    subgraph Atención
        I[Comprador escribe] --> J[Router chat]
        J --> K[Detección de intención<br/>con IA]
        K --> G
        G --> L[Respuesta con stock,<br/>precios y links reales]
    end
```

**Flujo de publicación:** el vendedor sube una foto desde el panel → el módulo de visión la analiza y devuelve tipo, categoría (MLA) y atributos → se construyen los atributos obligatorios de esa categoría → se crea el anuncio en MercadoLibre → el producto queda persistido en PostgreSQL. Para volumen, el módulo de carga masiva procesa varias imágenes sobre el mismo pipeline.

**Flujo de atención:** un comprador escribe → se detecta la intención con IA → se consulta el stock real en la base → se responde mencionando productos, precios y links verdaderos, nunca inventados.

---

## Stack

- **Runtime:** Node.js + Express (ES Modules)
- **Base de datos:** PostgreSQL
- **IA:** Anthropic — visión para análisis de productos, modelo liviano (Haiku) para el chatbot
- **Deploy:** Railway
- **Integración externa:** API de MercadoLibre (OAuth)

---

## Endpoints principales

| Ruta base        | Módulo             | Función                                          |
|------------------|--------------------|--------------------------------------------------|
| `/panel`         | estático           | Interfaz web de carga de fotos                   |
| `/api/publish`   | vision / batch     | Análisis de foto y publicación (individual y masiva) |
| `/mercadolibre`  | mercadolibre       | Operaciones contra la API de ML                  |
| `/auth`          | mercadolibre       | OAuth con MercadoLibre                            |
| `/products`      | products           | Consulta y persistencia de productos             |
| `/chat`          | chat               | Asistente de atención al cliente                 |
| `/api/debug`     | debug              | Endpoints de diagnóstico (desarrollo)            |

---

## Estructura del proyecto

```
src/
├── app.js            # Punto de entrada (Express)
├── db.js             # Conexión a PostgreSQL
├── routes/           # Routers (ver tabla de endpoints)
├── controllers/
├── services/         # Lógica de visión y construcción de atributos ML
├── models/
├── middlewares/
└── data/
public/
└── panel/
    └── index.html    # Interfaz de carga
```

---

## Decisiones de ingeniería destacadas

Lo que definió la calidad del sistema más allá de "que funcione":

- **Optimización de costos con prompt caching.** Las llamadas al modelo de visión reutilizan la porción estable del prompt vía caching, lo que redujo aproximadamente un **69% el costo de entrada** en las llamadas cacheadas. En un sistema que hace una llamada por producto sobre un catálogo de cientos, esto es la diferencia entre viable e inviable.
- **Reducción del prompt del sistema.** El `SYSTEM_PROMPT` se optimizó de ~5.272 a ~3.913 tokens (~26% menos) sin perder precisión de clasificación.
- **Constructores de atributos por categoría.** Cada categoría de ML exige atributos distintos. Se usan constructores dedicados por tipo de producto en lugar de un constructor genérico lleno de condicionales, que es fuente de bugs difíciles de rastrear.
- **Chatbot con grounding y anti-alucinación.** El asistente no responde de memoria: primero consulta la base de datos y solo puede mencionar productos, precios y links que existen realmente en el stock, con instrucciones explícitas de no inventar. Es el patrón correcto para un chatbot de e-commerce.
- **Reintento condicional en la publicación.** Se maneja el rechazo de ciertas publicaciones por parte de ML (validaciones de GTIN) con un reintento acotado, en lugar de fallar la carga entera.

---

## Estado y alcance

Fase 1 cerrada (tag `v1.0-fase1`). El sistema publica de forma automática **figuras de acción, comics y libros**.

Este repositorio se presenta en **modo portafolio**: el foco está en el diseño del sistema y en el pipeline de automatización funcionando de punta a punta, no en la operación multi-usuario.

---

## Roadmap → SaaS

El siguiente paso de producto —convertir esto en una herramienta que otros vendedores puedan usar— está mapeado:

- **OAuth multi-tenant.** Hoy el sistema opera sobre una única cuenta de MercadoLibre. Ofrecerlo como servicio requiere que cada vendedor conecte su propia cuenta vía OAuth, con aislamiento de tokens y datos por usuario. Es el principal trabajo de arquitectura pendiente para el salto a SaaS.
- Ampliación del catálogo de categorías soportadas.
- Panel de administración por vendedor.

---

## Cómo correrlo localmente

```bash
npm install
npm start        # arranca src/app.js
```

Requiere variables de entorno para la conexión a PostgreSQL, las credenciales de la API de MercadoLibre (OAuth) y la API key de Anthropic. El deploy productivo corre en Railway.

---

## Autor

Mario Blanco — [github.com/godcodegris](https://github.com/godcodegris)
