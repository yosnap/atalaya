import type { ConnectorRequest, ConnectorResponse, ConnectorTransport } from "./connector";

export interface RecordedFixture {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
}
type Fixture = RecordedFixture | ((peticion: ConnectorRequest) => RecordedFixture);

/** Clave de ruta: `METODO host/ruta` (sin consulta). */
export function routeKey(peticion: Pick<ConnectorRequest, "url" | "method">): string {
  const url = new URL(peticion.url);
  return `${peticion.method ?? "GET"} ${url.hostname}${url.pathname}`;
}

/**
 * Doble del transporte para pruebas: cuenta las salidas por ruta, guarda cada petición (con cuerpo
 * y cabeceras) y responde fixtures, con estado, cabeceras y cuerpo de respuesta.
 */
export function createRecordingTransport(fixtures: Record<string, Fixture> = {}) {
  const calls: ConnectorRequest[] = [];
  const counts = new Map<string, number>();
  const transport: ConnectorTransport = async (peticion) => {
    const clave = routeKey(peticion);
    calls.push(peticion);
    counts.set(clave, (counts.get(clave) ?? 0) + 1);
    const fixture = fixtures[clave];
    if (!fixture) return { status: 404, headers: {}, body: "" };
    const r = typeof fixture === "function" ? fixture(peticion) : fixture;
    return { status: r.status ?? 200, headers: r.headers ?? {}, body: r.body ?? "" } satisfies ConnectorResponse;
  };
  return {
    transport,
    calls,
    count: (clave?: string) => (clave ? (counts.get(clave) ?? 0) : calls.length),
  };
}
