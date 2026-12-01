# Auditoría antislop (modo after): ficha de web y conexiones

Alcance: `src/components/conexiones/`, `src/routes/_panel/webs/`, `src/server/ui/ficha-functions.ts`.

## Comprobado sin incumplimientos
- Sin raya (—), sin `border-l-*`, sin emoticonos, sin `alert`, `confirm`, `prompt`, `<select>` nativo ni `useEffect`.
- Ningún fichero supera las 1000 líneas (máximo 244).
- Cifras solo de lecturas reales; sin datos, estado vacío que remite a Conexiones.
- Errores junto al campo; el 401 lo gestiona el punto único del panel.

## Corregido
- Los errores de validación de Cloudflare y Clarity salían como error general; ahora se validan dentro de `runUi` y vuelven junto al campo y registrados.

## Pendiente (listado, sin corregir)
- El ámbar de «alta/cambio sin ver» en la lista se mantiene por las pruebas existentes; solo debería ser para alertas nuevas sin ver.
- Sin transporte doble inyectable en el servidor de pruebas: el flujo de vincular con Google, Cloudflare o Clarity no se prueba de extremo a extremo (sí el estado, desvincular y la validación).
- Las alertas no se siembran en e2e: solo se prueba su estado vacío (depende del tramo de alertas).
