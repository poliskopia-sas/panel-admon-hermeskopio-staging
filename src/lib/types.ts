export interface Business {
  id: string;
  nombre: string;
  ciudad: string | null;
  departamento: string | null;
  bloqueado: boolean;
  motivo_bloqueo: string | null;
  bloqueado_en: string | null;
}

// Motivos de cada tipo de reporte: CHECK reports_motivo_por_tipo
// (supabase/migrations/20261227120000_retiro_vacantes.sql).
export type ReportReason =
  | "informacion_incorrecta"
  | "negocio_cerrado"
  | "contenido_inapropiado"
  | "spam_falso"
  | "fraude"
  | "comentario_falso"
  | "ofensivo"
  | "datos_personales"
  | "enganoso"
  | "contenido_ajeno"
  | "otro";

// Qué señala un reporte (R63). Un reporte de contenido trae además el id de
// ese contenido en su columna.
export type ReportTipo = "negocio" | "comentario" | "post";
export type TipoContenido = Exclude<ReportTipo, "negocio">;

export type ReportStatus = "pendiente" | "accionado" | "descartado";

export interface Report {
  id: string;
  id_negocio: string;
  id_persona: string;
  tipo?: ReportTipo;
  id_comentario?: string | null;
  id_post_publicitario?: string | null;
  reason: ReportReason;
  comment: string | null;
  status: ReportStatus;
  fecha_creacion: string;
  businesses: Business | null;
}

export type BloqueoAccion = "bloqueo" | "desbloqueo";

// Las causales que permiten bloquear sin aviso previo (términos, sección 7;
// block_negocio las valida).
export type CausalGrave =
  | "contenido_ilegal"
  | "riesgo_personas"
  | "fraude"
  | "orden_autoridad";

export const CAUSAL_GRAVE_LABELS: Record<CausalGrave, string> = {
  contenido_ilegal: "Contenido ilegal",
  riesgo_personas: "Riesgo para otras personas",
  fraude: "Fraude",
  orden_autoridad: "Orden de una autoridad",
};

export interface BloqueoHistorialRow {
  id: string;
  id_negocio: string;
  id_admin: string;
  accion: BloqueoAccion;
  motivo: string | null;
  fecha: string;
  email_enviado: boolean;
  email_enviado_en: string | null;
  causal_grave?: CausalGrave | null;
  id_aviso?: string | null;
}

// Aviso antes del bloqueo (R65), tabla avisos_bloqueo. vence_en es la
// medianoche (Colombia) que sigue al quinto día hábil.
export type AvisoEstado = "abierto" | "corregido" | "descartado" | "bloqueado";

export interface AvisoBloqueo {
  id: string;
  id_negocio: string;
  motivo: string;
  creado_en: string;
  vence_en: string;
  estado: AvisoEstado;
  cerrado_en: string | null;
  email_enviado: boolean;
  businesses?: { nombre: string } | null;
}

// Filas de admin_list_contenido_reportado (R63/R64): una por cosa reportada.
export interface ContenidoReportado {
  tipo: TipoContenido;
  id_contenido: string;
  id_negocio: string;
  negocio_nombre: string;
  titulo: string | null;
  texto: string | null;
  imagen: string | null;
  id_autor: string | null;
  autor_username: string | null;
  oculto_en: string | null;
  motivo_ocultamiento: string | null;
  total_reportes: number;
  reportes_pendientes: number;
  ultimo_reporte: string;
  total_count: number;
}

export const TIPO_CONTENIDO_LABELS: Record<TipoContenido, string> = {
  comentario: "Comentario",
  post: "Post",
};

// Columna de reports que señala cada tipo de contenido.
export const COLUMNA_CONTENIDO: Record<TipoContenido, keyof Report> = {
  comentario: "id_comentario",
  post: "id_post_publicitario",
};

// Filas de admin_buscar_cuentas (R66).
export interface CuentaAdmin {
  id_persona: string;
  email_cuenta: string | null;
  username: string | null;
  nombre_completo: string | null;
  fecha_creacion: string;
  suspendida: boolean;
  motivo_suspension: string | null;
  suspendida_en: string | null;
  email_suspension_enviado: boolean | null;
  id_suspension: string | null;
  total_count: number;
}

/** "15/12/2026": el último día para corregir, en hora de Colombia. */
export function ultimoDiaDelPlazo(venceEn: string): string {
  const ultimo = new Date(new Date(venceEn).getTime() - 24 * 3600 * 1000);
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(ultimo);
}

// Filas devueltas por los RPCs admin_list_negocios_reportados_pendientes /
// admin_list_negocios_bloqueados (supabase/migrations/20260817221541_...,
// paginación agregada en 20260817223310_...) — ya vienen con el email del
// dueño resuelto server-side, ya que ni `personas` ni `persona_negocio`
// tienen policy admin-read directa. `total_count` es el total de negocios
// que matchean el filtro (antes de aplicar limit/offset), no el tamaño de
// la página actual — se repite en cada fila vía `count(*) over()`.
export interface NegocioReportadoPendiente {
  id_negocio: string;
  nombre: string;
  ciudad: string | null;
  departamento: string | null;
  owner_email: string | null;
  total_reportes: number;
  reportes_pendientes: number;
  ultimo_motivo: ReportReason | null;
  total_count: number;
}

export interface NegocioBloqueado {
  id_negocio: string;
  nombre: string;
  ciudad: string | null;
  departamento: string | null;
  owner_email: string | null;
  motivo_bloqueo: string | null;
  bloqueado_en: string | null;
  total_count: number;
}

// Filas de `necesidades_reportadas`/`problemas_reportados`, leídas directo
// (sin RPC) bajo las policies "necesidades_reportadas_select_admin" /
// "problemas_reportados_select_admin" (20260818030004_...) — no hay ningún
// join involucrado, a diferencia de los negocios reportados/bloqueados.
export interface NecesidadReportada {
  id: string;
  id_persona: string;
  descripcion_necesidad: string;
  fecha_creacion: string;
}

// CHECK problemas_reportados_estado_justificacion_consistency
// (20260818031409_...): 'pendiente' siempre trae justificacion=null;
// 'descartado'/'solucionado' siempre traen una justificacion no vacía.
export type ProblemaEstado = "pendiente" | "descartado" | "solucionado";

export interface ProblemaReportado {
  id: string;
  id_persona: string;
  descripcion_problema: string;
  fecha_creacion: string;
  estado: ProblemaEstado;
  justificacion: string | null;
}

export const PROBLEMA_ESTADO_LABELS: Record<ProblemaEstado, string> = {
  pendiente: "Pendiente",
  descartado: "Descartado",
  solucionado: "Solucionado",
};

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  informacion_incorrecta: "Información incorrecta",
  negocio_cerrado: "Negocio cerrado",
  contenido_inapropiado: "Contenido inapropiado",
  spam_falso: "Spam / falso",
  fraude: "Fraude",
  comentario_falso: "No es una experiencia real",
  ofensivo: "Ofensivo",
  datos_personales: "Datos personales de alguien",
  enganoso: "Publicidad engañosa",
  contenido_ajeno: "Contenido ajeno sin permiso",
  otro: "Otro",
};

// A.14.4: desde cuándo cada función exige el plan premium. Sin fecha, gratis.
export interface FuncionPremium {
  funcion: string;
  premium_desde: string | null;
  actualizado_en: string;
  actualizado_por: string | null;
}

export const FUNCION_PREMIUM_LABELS: Record<string, string> = {
  publicar_post: "Publicar posts",
  mas_delegados: "Más de un delegado por negocio",
};

// A.14.7: un aviso de cambio en las condiciones, con sus envíos.
export interface AvisoCondiciones {
  id: string;
  funcion: string;
  premium_desde: string;
  version_terminos: number;
  asunto: string;
  creado_en: string;
  destinatarios: number;
  enviados: number;
  fallidos: number;
}

/** Fecha corta en hora de Colombia: "15/03/2027". */
export function fechaColombia(iso: string): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));
}

/** "2027-03-15" (un día del calendario) → la medianoche de ese día en
 * Colombia, que es UTC-5 todo el año. */
export function inicioDelDiaColombia(dia: string): string {
  return `${dia}T05:00:00.000Z`;
}

/** El primer día que se puede programar: 31 días después de hoy, para que
 * la medianoche de ese día quede al menos 30 días adelante. */
export function primerDiaProgramable(hoy: Date = new Date()): string {
  const d = new Date(hoy.getTime() + 31 * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

/** Una versión publicada de un documento legal (`versiones_legales`, R60). */
export interface VersionLegal {
  documento: string;
  version: number;
  publicada_en: string;
}

/** Los documentos que acepta cada usuario, y la página de su versión vigente. */
export const DOCUMENTO_LEGAL: Record<string, { nombre: string; url: string }> = {
  terminos: {
    nombre: "Términos y condiciones",
    url: "hermeskopio.com/terminos",
  },
  privacidad: {
    nombre: "Política de tratamiento de datos",
    url: "hermeskopio.com/privacidad",
  },
  autorizacion: {
    nombre: "Autorización de datos personales",
    url: "hermeskopio.com/autorizacion",
  },
};

// R68: programa de referidos (admin_referidores y admin_referidos).
export interface ContratoReferidor {
  id: string;
  /** Días del calendario ("2027-03-01"), los dos incluidos. */
  desde: string;
  hasta: string;
  tope: number;
  /** Pesos por negocio. */
  tarifa: number;
  pagados: number;
  por_pagar: number;
}

export interface MesReferidos {
  /** "2027-03", en hora de Colombia. */
  mes: string;
  total: number;
  por_pagar: number;
  pagados: number;
  sobre_tope: number;
  sin_contrato: number;
  descartados: number;
  valor_por_pagar: number;
  valor_pagado: number;
}

export interface Referidor {
  id: string;
  nombre: string;
  activo: boolean;
  contratos: ContratoReferidor[];
  meses: MesReferidos[];
}

export type EstadoReferido =
  | "por_pagar"
  | "pagado"
  | "sobre_tope"
  | "sin_contrato"
  | "descartado";

export const ESTADO_REFERIDO_LABELS: Record<EstadoReferido, string> = {
  por_pagar: "Por pagar",
  pagado: "Pagado",
  sobre_tope: "Pasa del tope",
  sin_contrato: "Fuera de contrato",
  descartado: "No cuenta",
};

export interface Referido {
  id: string;
  /** null si el negocio se eliminó: cuenta igual. */
  id_negocio: string | null;
  negocio: string | null;
  bloqueado: boolean;
  ciudad: string | null;
  dia: string;
  estado: EstadoReferido;
  motivo_descarte: string | null;
  tarifa: number | null;
  valor_pagado: number | null;
  pagado_en: string | null;
  dueno_email: string | null;
}

/** 1000000 → "$1.000.000". */
export function pesos(valor: number): string {
  return `$${String(valor).replace(/\B(?=(\d{3})+$)/g, ".")}`;
}

/** El mes de hoy en Colombia: "2027-03". */
export function mesActualColombia(hoy: Date = new Date()): string {
  return new Date(hoy.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 7);
}

/** Lo que se paga al cerrar `mes`: lo de ese mes más lo que quedó pendiente de
 * los anteriores, que es lo que marca admin_pagar_referidos. */
export function porPagarHasta(
  meses: MesReferidos[],
  mes: string,
): { negocios: number; valor: number } {
  return meses
    .filter((m) => m.mes <= mes)
    .reduce(
      (t, m) => ({
        negocios: t.negocios + m.por_pagar,
        valor: t.valor + m.valor_por_pagar,
      }),
      { negocios: 0, valor: 0 },
    );
}
