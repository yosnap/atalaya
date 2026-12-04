import { describe, expect, it } from "vitest";
import { buildAccessCodeEmail, buildReportEmail } from "./email-template";

const PERIODO = { desde: "2026-11-03", hasta: "2026-12-02" };

describe("correo del informe", () => {
  const correo = buildReportEmail({ marca: "Atalaya", informe: "Informe mensual", periodo: PERIODO, enlace: "https://atalaya.ejemplo.com/informe/abc" });

  it("lleva asunto, texto plano y HTML con el enlace", () => {
    expect(correo.subject).toBe("Informe mensual · Atalaya");
    expect(correo.text).toContain("https://atalaya.ejemplo.com/informe/abc");
    expect(correo.html).toContain('href="https://atalaya.ejemplo.com/informe/abc"');
    expect(correo.html).toContain("del 2026-11-03 al 2026-12-02");
  });

  it("no cita datos del informe ni el código de acceso", () => {
    expect(correo.text).not.toMatch(/sesiones|clics|código de acceso es/i);
    // El código va en su propio correo: aquí solo se avisa de que se pedirá.
    expect(correo.text).toContain("código de un solo uso");
    expect(correo.html).not.toMatch(/[0-9]{6}/);
  });

  it("escapa el texto que viene de fuera y aplana el asunto", () => {
    const malicioso = buildReportEmail({ marca: "Marca <script>alert(1)</script>", informe: "Informe\r\nBcc: otro@ejemplo.com", periodo: PERIODO, enlace: "https://atalaya.ejemplo.com/informe/abc" });
    expect(malicioso.subject).not.toContain("\n");
    expect(malicioso.subject).not.toContain("\r");
    expect(malicioso.html).not.toContain("<script>");
    expect(malicioso.html).toContain("&lt;script&gt;");
  });

  it("no carga ninguna imagen externa: el logo va adjunto en línea", () => {
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==";
    const conLogo = buildReportEmail({ marca: "Marca", informe: "Informe", periodo: PERIODO, enlace: "https://x.ejemplo.com/i/a", logo: png });
    expect(conLogo.html).toContain('src="cid:logo-marca"');
    expect(conLogo.html).not.toMatch(/src="https?:/);
    expect(conLogo.attachments?.[0]).toMatchObject({ contentId: "logo-marca", contentType: "image/png" });
    // Una URL que no sea un data: de imagen se ignora: nunca se enlaza fuera.
    const urlExterna = buildReportEmail({ marca: "Marca", informe: "Informe", periodo: PERIODO, enlace: "https://x.ejemplo.com/i/a", logo: "https://ejemplo.com/logo.png" });
    expect(urlExterna.html).not.toContain("<img");
    expect(urlExterna.attachments).toBeUndefined();
  });
});

describe("correo del código de acceso", () => {
  const correo = buildAccessCodeEmail({ marca: "Atalaya", codigo: "482913", minutos: 10 });

  it("pone el código en el asunto y en el cuerpo, y dice cuándo caduca", () => {
    expect(correo.subject).toContain("482913");
    expect(correo.text).toContain("482913");
    expect(correo.text).toContain("10 minutos");
    expect(correo.html).toContain("482913");
    expect(correo.html).toContain("10 minutos");
  });

  it("solo admite dígitos en el código: nada de marcado", () => {
    const raro = buildAccessCodeEmail({ marca: "Atalaya", codigo: "<b>48</b>29", minutos: 5 });
    expect(raro.text).toContain("4829");
    expect(raro.html).not.toContain("<b>");
  });
});
