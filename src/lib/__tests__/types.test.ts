import { describe, it, expect } from "vitest";
import {
  CAUSAL_GRAVE_LABELS,
  PROBLEMA_ESTADO_LABELS,
  REPORT_REASON_LABELS,
  TIPO_CONTENIDO_LABELS,
  ultimoDiaDelPlazo,
  type CausalGrave,
  type ProblemaEstado,
  type ReportReason,
  type TipoContenido,
} from "../types";

const ALL_REASONS: ReportReason[] = [
  "informacion_incorrecta",
  "negocio_cerrado",
  "contenido_inapropiado",
  "spam_falso",
  "fraude",
  "discriminatoria",
  "cobro_postulacion",
  "vacante_falsa",
  "comentario_falso",
  "ofensivo",
  "datos_personales",
  "enganoso",
  "contenido_ajeno",
  "otro",
];

const ALL_ESTADOS: ProblemaEstado[] = ["pendiente", "descartado", "solucionado"];

describe("REPORT_REASON_LABELS", () => {
  it("tiene una etiqueta no vacía para cada motivo de ReportReason", () => {
    for (const reason of ALL_REASONS) {
      expect(REPORT_REASON_LABELS[reason]).toBeTruthy();
    }
  });

  it("no tiene claves huérfanas fuera de ReportReason", () => {
    expect(Object.keys(REPORT_REASON_LABELS).sort()).toEqual([...ALL_REASONS].sort());
  });
});

describe("PROBLEMA_ESTADO_LABELS", () => {
  it("tiene una etiqueta no vacía para cada ProblemaEstado", () => {
    for (const estado of ALL_ESTADOS) {
      expect(PROBLEMA_ESTADO_LABELS[estado]).toBeTruthy();
    }
  });

  it("no tiene claves huérfanas fuera de ProblemaEstado", () => {
    expect(Object.keys(PROBLEMA_ESTADO_LABELS).sort()).toEqual(
      [...ALL_ESTADOS].sort(),
    );
  });
});

describe("CAUSAL_GRAVE_LABELS y TIPO_CONTENIDO_LABELS", () => {
  it("cubren exactamente sus uniones", () => {
    const causales: CausalGrave[] = [
      "contenido_ilegal",
      "riesgo_personas",
      "fraude",
      "orden_autoridad",
    ];
    const tipos: TipoContenido[] = ["vacante", "comentario", "post"];
    expect(Object.keys(CAUSAL_GRAVE_LABELS).sort()).toEqual([...causales].sort());
    expect(Object.keys(TIPO_CONTENIDO_LABELS).sort()).toEqual([...tipos].sort());
  });
});

describe("ultimoDiaDelPlazo", () => {
  it("es el día anterior a la medianoche de Colombia en que vence", () => {
    // fin_dias_habiles('2026-12-08', 5) = 2026-12-16 05:00 UTC.
    expect(ultimoDiaDelPlazo("2026-12-16T05:00:00+00:00")).toBe("15/12/2026");
  });
});
