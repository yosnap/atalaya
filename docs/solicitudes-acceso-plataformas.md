# Solicitudes de acceso a plataformas

Guía para pedir cuanto antes el acceso a las APIs de Google, Meta y TikTok. Todas las solicitudes van **a nombre de la empresa del titular**, no a título personal. Fecha de consulta de todas las fuentes: 01/12/2026. Lo que no se pudo comprobar está marcado como **sin verificar**; las plataformas cambian estos requisitos a menudo, así que se revisa la página oficial al enviar.

## Alcance pedido

| Fase | Qué se pide |
|------|-------------|
| v1 (fase 1, lectura) | Solo lectura: informes, métricas y configuración. |
| Fase 5 (más adelante) | Pausa y cambios de presupuesto, siempre con preview y apply. Se pedirá entonces un permiso de escritura distinto; no se solicita ahora. |

Pedir solo lo necesario acorta la revisión: Meta indica que se envíen únicamente los permisos que la app necesita.

## Requisito previo común: política de privacidad publicada

- Debe estar en una URL pública y estable, a nombre de la empresa, antes de enviar nada. **Bloquea la solicitud a Meta** (prerrequisito P2b del plan).
- Debe describir: qué datos de plataformas se leen, que se almacenan cifrados, que no se venden ni se comparten, cuánto se conservan y cómo se borran, y un contacto de la empresa.
- Los requisitos exactos del contenido por plataforma no se pudieron comprobar en la documentación consultada: **sin verificar**. Se redacta con los puntos anteriores y se ajusta si una revisión lo pide.
- Prepara también: nombre legal de la empresa, dominio propio, página web pública del producto y un correo de contacto de la empresa.

## 1. Cliente OAuth de Google (GA4, GTM y Search Console)

Una sola aplicación OAuth en un proyecto de Google Cloud, distinta de la del acceso a Atalaya, con consentimiento de solo lectura.

**Alcances previstos** (solo lectura)
- GA4: `https://www.googleapis.com/auth/analytics.readonly` (comprobado en la lista oficial de alcances).
- Tag Manager (`tagmanager.readonly`) y Search Console (`webmasters.readonly`): **sin verificar** en la lista oficial (la consulta no llegó a esas secciones); confirmar en la pantalla de acceso a datos de Cloud Console al configurarlos.
- Google Ads (`adwords`) va en la fase 3, con consentimiento incremental; no se pide ahora.

**Modo «En producción» sin verificar**
- Un proyecto de tipo externo en estado «Testing» recibe tokens de refresco que caducan a los 7 días (salvo que solo se pidan name, email y profile). Por eso se pasa a «En producción». Fuente: https://developers.google.com/identity/protocols/oauth2
- Hay un límite de 100 tokens de refresco por cuenta de Google y por ID de cliente OAuth (misma fuente). Para un uso de una sola persona sobra.
- Los alcances sensibles o restringidos exigen verificación de Google antes de ofrecerse a usuarios en general; la consola los clasifica automáticamente. Fuente: https://support.google.com/cloud/answer/13463073
- **Sin verificar**: el comportamiento exacto de una app «En producción» sin verificar (pantalla de aviso «Google no ha verificado esta aplicación», tope de usuarios). La página oficial consultada no lo cubre. Se asume que el titular podrá continuar por la pantalla de aviso al ser el propio desarrollador; se comprueba en el primer consentimiento real.
- Las marcas de verificación de nombre y logotipo son un proceso aparte y opcional (misma fuente).

**Pasos**
1. Crear un proyecto de Cloud a nombre de la empresa y activar las APIs: Analytics Data, Analytics Admin, Tag Manager y Search Console.
2. Configurar la pantalla de consentimiento: tipo externo, nombre de la app, correo de contacto de la empresa, URL de la política de privacidad y dominio autorizado.
3. Añadir los alcances de solo lectura.
4. Crear un ID de cliente OAuth de tipo «Aplicación web» con las URI de redirección de Atalaya (local en 3060 y, tras desplegar, la de producción).
5. Publicar la app («En producción»).

URL: https://console.cloud.google.com/apis/credentials
Plazo: inmediato (sin revisión mientras no se solicite verificación).

## 2. Google Ads API

**Qué se pide:** lectura de informes de campañas. La pausa y el presupuesto llegan en la fase 5 con las mismas credenciales.

**Requisitos vigentes** (fuente: https://developers.google.com/google-ads/api/docs/api-policy/developer-token)
- El acceso se concede ahora **al proyecto de Cloud** que posee el ID de cliente OAuth, no a un token de desarrollador suelto.
- Niveles: Test (15.000 operaciones al día, solo cuentas de prueba, sin revisión), Explorer (hasta 2.880 operaciones al día en cuentas de producción, revisión automática, normalmente aprobado), Basic y Standard (límites no indicados en la página; Basic se revisa en minutos tras la verificación de marca; Standard lo revisa a mano el equipo de cumplimiento).
- La verificación de marca es obligatoria para Basic y Standard nuevos.
- Se necesita rol con permiso de gestión de cuota (Owner, Editor, Quota Administrator o Service Usage Admin).
- Los proyectos con prueba gratuita o facturación suspendida han sido rechazados aun con marca verificada: el proyecto debe tener facturación activa.
- Errores conocidos tras el cambio de septiembre de 2026 (`AUTHORIZATION_ERROR` en proyectos mejorados): la página propone solicitar Explorer desde un proyecto nuevo.

**Recomendación:** empezar por Explorer (suficiente para lectura de una cuenta propia y de pocos clientes) y pedir Basic si el volumen lo exige.

**Pasos**
1. Usar el proyecto de Cloud de la empresa con facturación activa y activar la Google Ads API.
2. Verificar la marca del proyecto.
3. Solicitar el nivel desde la página «Google Ads API Overview» del proyecto.
4. Si no hay cuentas de cliente, se necesita al menos una cuenta de administrador (MCC) de la empresa para vincular las de los clientes: **sin verificar** en esta consulta.

URL: https://developers.google.com/google-ads/api/docs/api-policy/developer-token
Plazo: Explorer y Basic, minutos u horas (según la documentación); Standard, **sin verificar** (la página no da plazo).

## 3. Meta Marketing API

**Qué se pide:** `ads_read` (lectura de anuncios e informes). `ads_management` se pedirá en la fase 5.

**Requisitos vigentes** (fuentes: https://developers.facebook.com/docs/marketing-api/overview/authorization, https://developers.facebook.com/docs/development/release/business-verification, https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review)
- Con permisos sobre cuentas **propias** basta el acceso estándar, que se concede de forma automática.
- Para leer cuentas **de otras personas** (clientes) hace falta acceso avanzado, que exige revisión de la app, permiso por permiso.
- Los niveles de la API de Marketing se han renombrado: Estándar es ahora «Limitado» y Avanzado es «Completo». El acceso limitado tiene límites de uso muy bajos, «solo para desarrollo». Para pasar al completo se pulsa «+Upgrade» en «Marketing API Access Tier» del panel de la app.
- Para mantener el acceso completo se exigen al menos 500 llamadas correctas en 15 días, con menos de un 15 % de error en las últimas 500.
- La **verificación de empresa** (Business Verification) es necesaria para pedir acceso avanzado y para que clientes de otras empresas concedan permisos. La app debe estar conectada a una empresa verificada. Solo un administrador de la empresa puede completar la verificación.
- Revisión de la app: la usan las apps con usuarios sin rol en la app. Límites: 3 envíos en curso a la vez y 15 envíos por desarrollador en 30 días.
- **Sin verificar:** documentos exigidos para la verificación de empresa y plazo (la página remite a un centro de ayuda que no se consultó); requisitos del vídeo de demostración, de la URL de política de privacidad y de la descripción del caso de uso (la página de revisión consultada no los detalla). En la práctica Meta pide un vídeo que muestre el flujo de inicio de sesión y el uso del permiso, instrucciones de prueba y la URL de la política de privacidad; se confirma al abrir el envío.

**Pasos**
1. Publicar la política de privacidad (bloquea todo lo siguiente).
2. Crear la cuenta de Meta Business de la empresa y verificarla.
3. Crear la app de tipo Business en developers.facebook.com y conectarla a esa empresa.
4. Configurar el inicio de sesión de Facebook y los campos de privacidad de la app.
5. Pedir acceso avanzado a `ads_read` y subir el vídeo, el caso de uso y las instrucciones de prueba.
6. Pedir el «Marketing API Access Tier» completo.

URL: https://developers.facebook.com/apps
Plazo: **sin verificar** (no figura en la documentación consultada). Reserva de varias semanas para la verificación de empresa y la revisión; no hay cifra oficial.

## 4. TikTok Marketing API

**Qué se pide:** lectura de informes (Reporting) y de la estructura de campañas; escritura más adelante.

**Requisitos vigentes:** la consulta no pudo leer la documentación oficial del portal de TikTok for Business (la página devolvió solo el índice). Lo comprobado:
- La API de marketing pertenece a **TikTok for Business**, no al programa «TikTok for Developers»; este último no incluye funciones de marketing ni de campañas. Fuente: https://developers.tiktok.com/docs/en/getting-started-faq
- La revisión de apps es manual y el plazo varía; se aconseja contar con ese tiempo. Fuente: https://developers.tiktok.com/docs/en/app-review-guidelines
- **Sin verificar:** pasos de alta como desarrollador del portal de negocio, alcances disponibles, datos exigidos (caso de uso, política de privacidad, verificación de empresa) y plazo de aprobación.

**Pasos propuestos (confirmar en el portal)**
1. Tener una cuenta de TikTok for Business de la empresa con una cuenta de anuncios.
2. Registrarse como desarrollador en el portal de la API de marketing.
3. Crear la app, indicar el caso de uso (lectura de informes de las cuentas de anuncios autorizadas por el cliente), la política de privacidad y la URI de redirección.
4. Pedir solo los alcances de lectura y enviar a revisión.

URL: https://business-api.tiktok.com/portal/docs?id=1738855176671234
Plazo: **sin verificar**.

## Orden recomendado

1. Publicar la política de privacidad (días).
2. Proyecto de Cloud y cliente OAuth de Google (mismo día).
3. Explorer de Google Ads y verificación de marca de Cloud.
4. Verificación de empresa de Meta (la más lenta; se lanza cuanto antes).
5. Alta de TikTok for Business.
6. Envío de Meta (acceso avanzado y nivel completo) cuando la empresa esté verificada.

El estado de cada solicitud se anota en «Seguimiento» de la fase.

## Estado y ajustes para la fase 3 (02/12/2026)

Decisiones de Paulo del 02/12/2026 que cambian lo que hay que pedir. Los requisitos de arriba se consultaron el 01/12/2026 y no se han vuelto a comprobar: se revisan al enviar cada solicitud.

| Plataforma | Qué hace falta ahora | Estado |
|---|---|---|
| Google Ads | Token de desarrollador (Explorer o Basic), cuenta de administrador (MCC) y la API de Google Ads habilitada en el proyecto de Cloud del OAuth existente. El proyecto de Google no se verifica por ahora: Paulo entra como usuario de prueba y, mientras la app esté en modo de prueba, el token de refresco del alcance `adwords` caduca a los 7 días y hay que reconectar | Sin solicitar |
| Meta | Un usuario del sistema del Business Manager de la empresa con permiso `ads_read` sobre la cuenta publicitaria y su token. No hay OAuth de usuario ni revisión de app para `ads_read` en cuentas propias (acceso estándar, que se concede de forma automática según la documentación del 01/12/2026). El token de usuario del sistema no caduca. La empresa debe estar en Business Manager; la verificación de empresa solo hace falta para leer cuentas de otras empresas (**sin verificar** en la práctica) | Sin solicitar |
| TikTok | Alta como desarrollador de la API de marketing de TikTok for Business, app con permisos de lectura de informes y de cuentas, y autorización del anunciante. Pasos, alcances y plazo **sin verificar** (el portal exige sesión) | Sin solicitar |

Ninguna de las tres bloquea el código de la fase: los conectores se construyen con fixtures y la aceptación con datos reales (tramo final de la fase) espera a los accesos. Las variables de entorno que usará la fase son opcionales: `GOOGLE_ADS_DEVELOPER_TOKEN`, `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, `META_APP_ID`, `META_APP_SECRET`, `TIKTOK_APP_ID` y `TIKTOK_APP_SECRET`.

## Fuentes y fecha

Consultadas el 01/12/2026:
- https://developers.google.com/google-ads/api/docs/api-policy/developer-token
- https://developers.google.com/identity/protocols/oauth2
- https://developers.google.com/identity/protocols/oauth2/scopes (primeros 100.000 caracteres)
- https://support.google.com/cloud/answer/13463073
- https://developers.facebook.com/docs/marketing-api/overview/authorization
- https://developers.facebook.com/docs/development/release/business-verification
- https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review
- https://developers.tiktok.com/docs/en/getting-started-faq y https://developers.tiktok.com/docs/en/app-review-guidelines (por resultado de búsqueda, no leídas en completo)
