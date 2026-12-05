# Tramo 0 · Fase 7 — Precios, inventario de endpoints y cuenta de coste

Fecha: 04/12/2026. Plan: `plans/261130-1939-atalaya-v1/phase-07-seo-avanzado.md`. Sin cuenta de DataForSEO (P1
abierta): todo lo de precios e inventario procede de las páginas oficiales públicas consultadas hoy; los **esquemas
de respuesta** quedan pendientes de verificación real.

## Corrección de una premisa del plan

El sondeo del 04/12 contra `api.dataforseo.com`(devuelto 401 en todos los endpoints, **incluido uno inventado**
(`/v3/xyzzy_no_existe/task_post`)): la barrera de autenticación responde antes del enrutado, así que el 401 **no
confirma que un endpoint exista**. La afirmación del plan de que «el 401 confirma que el endpoint existe» es falsa y
se corrige. Lo que sí confirma la existencia de los endpoints es la **navegación de la documentación oficial**
(`docs.dataforseo.com`, páginas que devuelven 200) y las **páginas de precios oficiales** (`dataforseo.com/pricing/*`).

## Inventario de endpoints (documentación oficial, 04/12/2026)

### Investigación de palabras clave

| Endpoint | Familia | Uso en Atalaya |
|---|---|---|
| `/v3/dataforseo_labs/google/keyword_suggestions/live` | Labs | Sugerencias desde una semilla |
| `/v3/dataforseo_labs/google/keywords_for_keywords/live` | Labs | Palabras relacionadas |
| `/v3/keywords_data/google_ads/search_volume/live` | Keywords Data | Volumen, competencia y CPC (hasta 1.000 palabras por tarea) |
| `/v3/keywords_data/google_ads/keywords_for_keywords/live` | Keywords Data | Alternativa de ideas (respaldo) |

### Competidores

| Endpoint | Familia | Uso en Atalaya |
|---|---|---|
| `/v3/dataforseo_labs/google/ranked_keywords/live` | Labs | Palabras mejor posicionadas de un dominio (tope 100) |
| `/v3/dataforseo_labs/google/competitors_domain/live` | Labs | Dominios competidores (opcional; no se usa en 0.9.0: la web gestiona sus competidores a mano) |

### GEO · visibilidad en IA — familia real: `ai_optimization`, no `llm_tracking`

El plan hablaba de `llm_tracking`; esa familia **no aparece en la documentación oficial**. La familia real es
**AI Optimization API**:

| Endpoint | Uso en Atalaya |
|---|---|
| `/v3/ai_optimization/{chat_gpt,claude,gemini,perplexity}/llm_responses/task_post` | Enviar cada pregunta confirmada al modelo (cola estándar) |
| `/v3/ai_optimization/{chat_gpt,claude,gemini,perplexity}/llm_responses/tasks_ready` + `task_get/{id}` | Sondeo y recogida (como las auditorías de la fase 2) |
| `/v3/ai_optimization/{chat_gpt,claude,gemini,perplexity}/llm_responses/models` | Modelos disponibles por familia |
| `/v3/ai_optimization/llm_mentions/*` | Base de datos de menciones de DataForSEO: **fuera de 0.9.0** (otra fuente de dato;Candidate for a future phase) |
| `/v3/ai_optimization/ai_keyword_data/keywords_search_volume/live` | Volumen de búsqueda orientado a IA: fuera de 0.9.0 |

Hay cuatro familias de modelo disponibles (ChatGPT, Claude, Gemini, Perplexity); D-e acota a **3 por web**.

## Precios oficiales (dataforseo.com/pricing/*, consultados el 04/12/2026)

| Producto | Unidad | Precio | Fuente |
|---|---|---|---|
| Labs Google (`/dataforseo_labs/google/*/live`, salvo excepciones) | por tarea + por ítem | **$0,012 + $0,00012** | /pricing/dataforseo-labs/dataforseo-google-api |
| Labs: excepciones (`historical_rank_overview`, `domain_metrics_by_categories`) | por tarea + por ítem | $0,12 + $0,0012 | ídem |
| Labs: `include_clickstream_data=true` | — | duplica el coste | ídem (se evita el parámetro) |
| Keywords Data Google Ads (cola estándar, 1–3 h) | por tarea (hasta 1.000 palabras) | **$0,06** | /pricing/keywords-data/google-ads |
| Keywords Data Google Ads (live, ≤7 s) | por tarea | $0,09 | ídem |
| AI Optimization · LLM Responses (cola estándar) | por tarea + prepago | **$0,0002 + $0,01 de prepago** (la tarifa del LLM va aparte; si es menor que $0,01, se devuelve la diferencia; si la tarea no termina en 72 h, se devuelve el prepago) | /pricing/ai-optimization/llm-responses |
| AI Optimization · LLM Responses (live) | por tarea + tarifa del LLM | $0,0006 + tarifa del LLM | ídem |
| AI Optimization · LLM Mentions (live) | por tarea + por fila | $0,1 + $0,001 | /pricing/ai-optimization/llm-mentions |
| SERP orgánico (ya en uso) | por SERP | $0,0006 (profundidad 20 = 2 SERP = $0,004/palabra, verificado en `prices.ts`) | /pricing |

**Tráfico estimado de competidores (R6)**: existen endpoints de estimación de tráfico (`historical_bulk_traffic_estimation`,
`domain_metrics_by_categories`, $0,12 + $0,0012 por dominio, con carácter histórico/mayorista). **Queda fuera de
0.9.0** conforme a la recomendación aprobada; si se quiere en una fase futura, tiene precio y endpoints propios.

## Cuenta de coste mensual (web seguida al tope, topes de D-e)

Reserva con el margen del 20 % que ya usa `prices.ts`; coste real confirmado entre paréntesis donde la lista es exacta.

| Función | Volumen mensual | Reserva/mes | Notas |
|---|---|---|---|
| Posiciones (ya existe) | 100 palabras × diario | **$14,40–14,88** | Lo que ya compromete el defecto actual de 15 USD (96–99 %) |
| Investigación | ~10 pasadas × (2 tareas Labs + 1 de volumen) | 10 × (2 × ($0,012 + 100 × $0,00012) × 1,2 + $0,09 × 1,2) ≈ **$2,04** | Las pasadas son a demanda; 10/mes es ilustrativo |
| Competidores | 5 competidores × semanal, tope 100 palabras | 5 × 4,33 × ($0,012 + 100 × $0,00012) × 1,2 ≈ **$0,62** | Muy barato con el precio real ($0,00012/ítem, no el peor caso del red team) |
| GEO | 20 preguntas × 3 modelos × semanal = 260 respuestas | 260 × ($0,0002 × 1,2 + prepago/tarifa LLM ≈ $0,01–0,03) ≈ **$3,1–8,3** | La tarifa del LLM es la incógnita; el peor caso plausible del red team ($0,05/respuesta) daría ~$15,6 |
| **Total caso completo** | | **≈ $20–27** (peor caso GEO del red team: ≈ $33) | |

**Conclusión: 40 USD/mes (D-i) cubren el caso completo con holgura**, incluso en el peor caso plausible del red
team. Con 15 USD, en cambio, las posiciones al tope dejan 0,12–3,00 USD y las funciones nuevas nacen muertas: la
decisión D-i se confirma con números. Una web con 50 palabras seguidas (7,20–7,44 USD de posiciones) tiene margen
de sobra incluso con el defecto de 15 USD.

## Esquemas de respuesta

Pendientes de verificación real (P1): la documentación está renderizada en el cliente y sin cuenta no se pueden
ejercitar los endpoints. La implementación (tramo 2) usará esquemas Zod laxos (`z.looseObject`, como ya hace
`serp.ts` con los ítems de la SERP) y se ajustarán con la primera pasada real (D-h).

## Veredicto del tramo 0

- Precios: verificados en fuentes oficiales con fecha. ✔
- Inventario: corregido (`ai_optimization`, no `llm_tracking`); endpoints existentes confirmados por documentación. ✔
- Cuenta de coste: 40 USD alcanzan; GEO encaja (tope de 3 modelos). ✔
- Tráfico estimado de competidores: fuera (R6), con endpoints y precio documentados para el futuro. ✔
- Condición de no partir la fase: cumplida (GEO encaja en presupuesto).