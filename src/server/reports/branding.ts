import { z } from "zod";
import {
  BRANDING_LOGO_MAX_BYTES,
  BRANDING_LOGO_MAX_PX,
  brandingInputSchema,
  type BrandingInput,
} from "../../shared/report-schema";
import type { BrandView } from "../../shared/report-view-schema";
import { organization } from "../db/schema/auth";
import { eq } from "drizzle-orm";
import type { Database, WorkspaceData } from "../db";

export interface LogoInfo {
  mime: "image/png" | "image/jpeg";
  width: number;
  height: number;
}

const PNG_FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

/** Error de validación del logo, con la forma de un error de campo para que la pantalla lo muestre junto al campo. */
export const errorDeLogo = (mensaje: string): z.ZodError => new z.ZodError([{ code: "custom", path: ["logo"], message: mensaje, input: undefined }]);

function medirPng(b: Uint8Array): { width: number; height: number } | undefined {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 24 || dv.getUint32(8) !== 13 || String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!) !== "IHDR") return undefined;
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

function medirJpeg(b: Uint8Array): { width: number; height: number } | undefined {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return undefined;
    const marcador = b[i + 1]!;
    if (marcador === 0xff) {
      i += 1;
      continue;
    }
    if (marcador === 0xd8 || marcador === 0x01 || (marcador >= 0xd0 && marcador <= 0xd7)) {
      i += 2;
      continue;
    }
    const largo = dv.getUint16(i + 2);
    if (SOF.has(marcador)) return i + 9 <= b.length ? { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) } : undefined;
    if (marcador === 0xda) return undefined;
    i += 2 + largo;
  }
  return undefined;
}

/**
 * Comprueba el logo por su firma de bytes, nunca por el tipo que declara el fichero: PNG o JPEG, hasta 256 KB y
 * 1024 px por lado. Un SVG, un HTML o cualquier fichero con otra extensión se rechaza.
 */
export function inspectLogo(bytes: Uint8Array): LogoInfo {
  if (bytes.length === 0) throw errorDeLogo("El logo está vacío.");
  if (bytes.length > BRANDING_LOGO_MAX_BYTES) throw errorDeLogo("El logo pesa más de 256 KB.");
  const esPng = PNG_FIRMA.every((v, i) => bytes[i] === v);
  const esJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!esPng && !esJpeg) throw errorDeLogo("El logo debe ser una imagen PNG o JPEG. No se admiten SVG ni otros formatos.");
  const medidas = esPng ? medirPng(bytes) : medirJpeg(bytes);
  if (!medidas || medidas.width < 1 || medidas.height < 1) throw errorDeLogo("No hemos podido leer las medidas del logo. Prueba con otra imagen.");
  if (medidas.width > BRANDING_LOGO_MAX_PX || medidas.height > BRANDING_LOGO_MAX_PX) {
    throw errorDeLogo(`El logo mide ${medidas.width} × ${medidas.height} px. El máximo es ${BRANDING_LOGO_MAX_PX} × ${BRANDING_LOGO_MAX_PX} px.`);
  }
  return { mime: esPng ? "image/png" : "image/jpeg", ...medidas };
}

function decodificar(base64: string): Buffer {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) throw errorDeLogo("El logo no se ha enviado bien. Vuelve a elegir el fichero.");
  return Buffer.from(base64, "base64");
}

/** Guarda nombre y logo del espacio. Sin `logo` ni `quitarLogo`, el logo actual se conserva. */
export async function saveBranding(data: WorkspaceData, entrada: unknown): Promise<void> {
  const { name, logo, quitarLogo }: BrandingInput = brandingInputSchema.parse(entrada);
  if (logo !== undefined) {
    const bytes = decodificar(logo);
    const info = inspectLogo(bytes);
    await data.reportBranding.upsert({ companyName: name, logo: { bytes, mime: info.mime } });
    return;
  }
  await data.reportBranding.upsert({ companyName: name, logo: quitarLogo ? null : undefined });
}

export const logoComoDataUri = (bytes: Uint8Array, mime: string): string => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;

/** Marca que ven los clientes: la del espacio si existe; si no, solo el nombre del espacio. Siempre del espacio indicado. */
export async function resolveBranding(db: Database, data: WorkspaceData, workspaceId: string): Promise<BrandView> {
  const marca = await data.reportBranding.get();
  if (marca) return { nombre: marca.companyName, logo: marca.logo && marca.logoMime ? logoComoDataUri(marca.logo, marca.logoMime) : null };
  const [espacio] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, workspaceId));
  return { nombre: (espacio?.name ?? "").slice(0, 80), logo: null };
}
