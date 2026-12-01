import { getEnv } from "../env";

/** Llavero de claves maestras con versión: la activa cifra, todas descifran. */
export class Keyring {
  readonly activeVersion: number;
  readonly #keys: Map<number, Buffer>;

  constructor(keys: ReadonlyMap<number, Buffer>, activeVersion: number) {
    for (const [version, key] of keys) {
      if (!Number.isInteger(version) || version < 1) throw new Error("La versión de una clave maestra debe ser un entero mayor que 0.");
      if (key.length !== 32) throw new Error(`La clave maestra de la versión ${version} debe tener 32 bytes.`);
    }
    if (!keys.has(activeVersion)) throw new Error(`La versión activa ${activeVersion} no existe en el llavero.`);
    this.#keys = new Map(keys);
    this.activeVersion = activeVersion;
  }

  /** Construye el llavero desde `ATALAYA_MASTER_KEYS` y `ATALAYA_MASTER_KEY_ACTIVE`. */
  static fromEnv(env = getEnv()): Keyring {
    const claves = new Map<number, Buffer>();
    for (const [version, base64] of env.ATALAYA_MASTER_KEYS) claves.set(version, Buffer.from(base64, "base64"));
    return new Keyring(claves, env.ATALAYA_MASTER_KEY_ACTIVE);
  }

  /** Clave con la que se cifran los datos nuevos. */
  get active(): { version: number; key: Buffer } {
    return { version: this.activeVersion, key: this.#keys.get(this.activeVersion)! };
  }

  get(version: number): Buffer | undefined {
    return this.#keys.get(version);
  }

  // Evita que la clave aparezca si alguien vuelca el objeto en un log.
  toJSON(): { activeVersion: number } {
    return { activeVersion: this.activeVersion };
  }
}
