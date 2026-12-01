import type * as React from "react";
import { Toaster as SonnerToaster } from "sonner";

/** Avisos temporales con los colores del tema. El nivel se distingue por el icono y el texto, no por una franja. */
export function Toaster() {
  return (
    <SonnerToaster
      theme="system"
      style={
        {
          "--normal-bg": "var(--panel)",
          "--normal-text": "var(--texto)",
          "--normal-border": "var(--linea-fuerte)",
          "--success-bg": "var(--panel)",
          "--success-text": "var(--texto)",
          "--success-border": "var(--linea-fuerte)",
          "--error-bg": "var(--panel)",
          "--error-text": "var(--texto)",
          "--error-border": "var(--linea-fuerte)",
        } as React.CSSProperties
      }
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--panel)",
          color: "var(--texto)",
          border: "1px solid var(--linea-fuerte)",
          borderRadius: "4px",
          boxShadow: "none",
          fontFamily: "var(--font-sans)",
        },
      }}
    />
  );
}
